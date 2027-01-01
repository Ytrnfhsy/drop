import { app, BrowserWindow, dialog, ipcMain, net, Notification, screen, shell } from 'electron';
import { readdir, readFile, stat } from 'node:fs/promises';
import { autoUpdater } from 'electron-updater';
import { basename, dirname, extname, join } from 'node:path';
import { PANEL_W, RADIUS, SETTINGS_H, WINDOW_H, WINDOW_W, type Place, type Look, type MenuPick, type MenuState, type PlayerState, type QueueInfo, type Reach, type Track, type UpdateState } from '../shared.ts';
import { hasAutostart, setAutostart } from './autostart.ts';
import { localPath } from './paths.ts';
import { layoutDrop, layoutPanel, placeAt, placeBeside, type Layout, type Point } from './place.ts';
import { cleanSettings } from '../settings.ts';
import { installPackage, packageType, startAfterExit } from './installer.ts';
import { inherit, Memory } from './memory.ts';
import { Queue } from './queue.ts';
import { createInputShape } from './input.ts';
import { createPassThrough } from './passthrough.ts';
import { dropRects } from './shape.ts';
import { findUpdate, RELEASES_PAGE } from './updates.ts';

const AUDIO = ['mp3', 'flac', 'wav', 'ogg', 'opus', 'm4a'];
const EDGE = 24;
const MENU = { width: 252, height: 275 };
const MENU_ROW = 43;
const DAY = 24 * 60 * 60 * 1000;
const isAudio = (path: string) => AUDIO.includes(extname(path).slice(1).toLowerCase());
const order = new Intl.Collator('uk', { numeric: true }).compare; // «2» перед «10»

// Чистий Wayland не дає програмі триматися поверх вікон і обирати місце.
// Через XWayland це працює, тож за потреби перезапускаємося в ньому.
const wrongPlatform = process.platform === 'linux'
  && !!process.env.WAYLAND_DISPLAY && !!process.env.DISPLAY
  && app.commandLine.getSwitchValue('ozone-platform') !== 'x11';

if (wrongPlatform) {
  // AppImage розпаковується в тимчасову теку, що зникає разом із процесом, тож запускаємо сам файл.
  app.relaunch({ execPath: process.env.APPIMAGE ?? process.execPath, args: [...process.argv.slice(1), '--ozone-platform=x11'] });
  app.exit(0);
} else if (!app.requestSingleInstanceLock()) {
  app.quit(); // пісню з аргументів відкриє вже запущена крапля
} else {
  run();
}

function run(): void {
  const windows = process.platform === 'win32';
  // Без цього Windows не показує сповіщень; має збігатися з appId пакунка.
  if (windows) app.setAppUserModelId('io.github.ytrnfhsy.drop');
  // Без справної відеокарти воду малює процесор. «Unsafe» стосується чужих сторінок, а тут лише своя.
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  let win: BrowserWindow | null = null;
  let panel: BrowserWindow | null = null; // віконце налаштувань
  let menu: BrowserWindow | null = null;
  let state: PlayerState = { loaded: false, playing: false };
  let onTop = true;
  let big = false;
  let layout: Layout = { drop: { x: 0, y: 0 }, panel: { x: 0, y: 0 }, window: { x: 0, y: 0 } };

  // Раніше плеєр звався інакше: забираємо пам'ять звідти.
  const memoryPath = join(app.getPath('userData'), 'memory.json');
  inherit(join(app.getPath('appData'), 'nx-player', 'memory.json'), memoryPath);
  const memory = new Memory(memoryPath);
  const queue = new Queue();
  let opening = 0;

  /** Файли й папки з командного рядка, без ключів Electron і самої програми. */
  const pathArgs = (argv: string[], cwd: string): string[] => argv.slice(1)
    .filter((a) => !a.startsWith('-'))
    .map((a) => localPath(a, cwd))
    .filter((p) => p !== app.getAppPath());

  async function list(folder: string, recursive: boolean): Promise<string[]> {
    const items = await readdir(folder, { withFileTypes: true, recursive });
    return items.filter((f) => !f.isDirectory() && isAudio(f.name)).map((f) => join(f.parentPath, f.name)).sort(order);
  }

  /** Обкладинка поруч із піснею: cover, folder або front. */
  async function folderArt(folder: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    try {
      const name = (await readdir(folder)).filter((f) => /^(cover|folder|front)\.(jpe?g|png|webp)$/i.test(f)).sort()[0];
      return name ? new Uint8Array(await readFile(join(folder, name))) : undefined;
    } catch { return undefined; }
  }

  async function send(path: string, seconds = 0, paused = false): Promise<void> {
    const id = ++opening;
    const [bytes, art] = await Promise.all([readFile(path), folderArt(dirname(path))]);
    if (id !== opening) return; // поки читали, могли погортати далі
    memory.set({ current: path, seconds });
    const track: Track = { id, name: basename(path), bytes: new Uint8Array(bytes), art, seconds, paused };
    win?.webContents.send('track', track);
    const { names, at } = queue.info;
    const info: QueueInfo = { names: names.map((p) => basename(p, extname(p))), at };
    win?.webContents.send('queue', info);
  }

  /** Одна пісня бере в чергу всю свою папку, кілька файлів чи папка — лише себе. */
  async function collect(paths: string[]): Promise<string[]> {
    if (paths.length === 1 && !(await stat(paths[0])).isDirectory()) {
      const siblings = await list(dirname(paths[0]), false).catch((): string[] => []);
      return siblings.includes(paths[0]) ? siblings : paths;
    }
    const found = await Promise.all(paths.map(async (p) =>
      (await stat(p)).isDirectory() ? list(p, true) : isAudio(p) ? [p] : []));
    if (!found.flat().length) throw new Error('Тут немає музики, яку я вмію грати.');
    return found.flat();
  }

  /** Продовжує з місця, на якому зупинились минулого разу. */
  async function resume(paused: boolean): Promise<void> {
    const { opened, current, seconds } = memory.now;
    const songs = await collect(opened);
    const first = queue.set(songs, current);
    if (first) await send(first, first === current ? seconds : 0, paused); // пісню могли видалити
  }

  async function open(paths: string[]): Promise<void> {
    try {
      const songs = await collect(paths);
      const first = queue.set(songs, paths.length === 1 && songs.includes(paths[0]) ? paths[0] : songs[0]);
      if (first) {
        await send(first);
        memory.set({ opened: paths });
      }
    } catch (e) {
      dialog.showErrorBox('Не вдалося відкрити', `${paths.join('\n')}\n${(e as Error).message}`);
    }
  }

  async function step(delta: 1 | -1, auto: boolean): Promise<void> {
    // Файл могли видалити: пропускаємо його, але не ходимо колами вічно.
    for (let tries = queue.length; tries > 0; tries--) {
      const path = queue.step(delta, auto);
      if (!path) break;
      try { return await send(path); } catch { /* наступна спроба */ }
    }
    if (auto) win?.webContents.send('queue-end');
  }

  async function choose(kind: 'openFile' | 'openDirectory'): Promise<void> {
    const { filePaths } = await dialog.showOpenDialog({
      title: kind === 'openFile' ? 'Відкрити пісню' : 'Відкрити папку',
      properties: kind === 'openFile' ? ['openFile', 'multiSelections'] : ['openDirectory'],
      filters: kind === 'openFile' ? [{ name: 'Музика', extensions: AUDIO }] : [],
    });
    if (filePaths.length) await open(filePaths);
  }

  function setOnTop(value: boolean): void {
    onTop = value;
    memory.set({ pinned: value });
    win?.setAlwaysOnTop(value);
    win?.setVisibleOnAllWorkspaces(value);
    for (const w of [win, panel]) w?.webContents.send('pinned', value);
    panel?.setAlwaysOnTop(value); // інакше крапля накривала б його
    win?.setSkipTaskbar(value); // звичайне вікно мусить бути в панелі, інакше його не знайти
  }

  let look: Look | null = null;
  ipcMain.on('look', (_e, next: Look) => {
    look = next;
    for (const w of [panel, menu]) w?.webContents.send('look', look);
  });

  const radius = () => RADIUS * memory.now.settings.size;

  function openSettings(): void {
    if (panel) return panel.focus();
    const at = placeBeside(layout.drop, areaAt(layout.drop), memory.now.settings.size);
    panel = sheet('settings', 'Налаштування Drop', { ...at, width: PANEL_W, height: SETTINGS_H },
      at.x < layout.drop.x ? 'right' : 'left'); // з якого боку крапля
    panel.on('closed', () => { panel = null; });
  }

  /** Віконце у вигляді плеєра: без рамки, прозоре довкола заокруглень. Показує його сторінка, коли готова. */
  function sheet(page: string, title: string, bounds: Electron.Rectangle, hash = ''): BrowserWindow {
    const w = new BrowserWindow({
      ...bounds, title, show: false, alwaysOnTop: true,
      frame: false, transparent: true, hasShadow: false, resizable: false, maximizable: false, fullscreenable: false,
      webPreferences: { preload: join(__dirname, 'preload.cjs') },
    });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    void w.loadFile(join(__dirname, `${page}.html`), { hash });
    return w;
  }

  /** Меню з'являється під курсором і ховається, щойно клацнути деінде. */
  function openMenu(): void {
    const cursor = screen.getCursorScreenPoint();
    const size = { ...MENU, height: MENU.height + (update ? MENU_ROW : 0) };
    const at = placeAt(cursor, size, areaAt(cursor));
    const bounds = { x: at.x, y: at.y, ...size };
    menuState = { ...state, pinned: onTop, from: at.from, update };
    if (menu) {
      menu.setBounds(bounds);
      menu.webContents.send('menu-open', menuState);
      return;
    }
    menu = sheet('menu', 'Меню Drop', bounds);
    menu.setSkipTaskbar(true);
    menu.on('blur', () => menu?.hide());
    menu.on('closed', () => { menu = null; });
  }
  let menuState: MenuState | null = null;
  ipcMain.on('menu', openMenu);
  ipcMain.on('menu-ready', () => {
    menu?.show();
    menu?.moveTop();
    menu?.focus();
  });
  ipcMain.on('menu-pick', (_e, pick: MenuPick | null) => {
    if (pick === 'update') return void install(); // меню лишається й показує поступ
    menu?.hide();
    if (pick === 'toggle') win?.webContents.send('toggle');
    else if (pick === 'file') void choose('openFile');
    else if (pick === 'folder') void choose('openDirectory');
    else if (pick === 'pin') setOnTop(!onTop);
    else if (pick === 'settings') openSettings();
    else if (pick === 'quit') app.quit();
  });
  ipcMain.on('open-settings', openSettings);
  ipcMain.on('page-ready', (e) => {
    if (look) e.sender.send('look', look);
    if (e.sender === menu?.webContents) return e.sender.send('menu-open', menuState);
    e.sender.send('settings', memory.now.settings);
    e.sender.send('pinned', onTop);
    e.sender.send('autostart', app.isPackaged ? startsAlone() : null);
    panel?.setAlwaysOnTop(onTop);
    panel?.show();
  });
  // Має сенс лише для встановленого плеєра, а не запущеного з теки з кодом.
  const autostart = join(app.getPath('appData'), 'autostart', 'drop.desktop');
  const startsAlone = () => (windows ? app.getLoginItemSettings().openAtLogin : hasAutostart(autostart));
  const oldAutostart = join(app.getPath('appData'), 'autostart', 'nx-player.desktop');
  if (app.isPackaged && hasAutostart(oldAutostart)) {
    try {
      setAutostart(autostart, process.env.APPIMAGE ?? process.execPath, true);
      setAutostart(oldAutostart, '', false);
    } catch { /* не вийшло — автозапуск можна ввімкнути в налаштуваннях */ }
  }
  ipcMain.on('set-autostart', (_e, on: unknown) => {
    if (!app.isPackaged) return;
    if (windows) app.setLoginItemSettings({ openAtLogin: !!on });
    else try { setAutostart(autostart, process.env.APPIMAGE ?? process.execPath, !!on); } catch (e) {
      dialog.showErrorBox('Не вдалося змінити автозапуск', (e as Error).message);
    }
    panel?.webContents.send('autostart', startsAlone());
  });

  ipcMain.on('change-settings', (_e, raw: unknown) => {
    const settings = cleanSettings(raw);
    const resized = settings.size !== memory.now.settings.size;
    const turnedOn = settings.updates && !memory.now.settings.updates;
    memory.set({ settings });
    win?.webContents.send('settings', settings);
    if (resized) settle();
    if (!settings.updates) { if (update?.stage === 'found') update = null; }
    else if (turnedOn) void checkUpdates();
  });

  /** Новіша версія, якщо вийшла. */
  let update: UpdateState | null = null;
  let note: Notification | null = null; // без посилання сповіщення зникло б із пам'яті разом із кліком
  /** Код із теки оновлюють через git, тож питає лише встановлений плеєр. */
  async function checkUpdates(): Promise<void> {
    if (!app.isPackaged || !memory.now.settings.updates || (update && update.stage !== 'found')) return;
    const found = await findUpdate(app.getVersion(), (url, init) => net.fetch(url, init));
    if (!found || !memory.now.settings.updates) return;
    update = { version: found, stage: 'found', percent: 0 };
    if (memory.now.announced === found || !Notification.isSupported()) return;
    memory.set({ announced: found });
    notify(`Вийшов Drop ${found}`, 'Натисни, щоб оновити.', () => {
      notify(`Завантажую Drop ${found}`, 'Плеєр перезапуститься сам.');
      void install();
    });
  }

  function notify(title: string, body: string, click?: () => void): void {
    note = new Notification({ title, body });
    if (click) note.on('click', click);
    note.show();
  }

  function progress(stage: UpdateState['stage'], percent = 0): void {
    if (!update || (update.stage === stage && update.percent === percent)) return;
    update = { ...update, stage, percent };
    menu?.webContents.send('update', update);
  }

  /** Завантажує нову версію, ставить її й перезапускає плеєр. */
  async function install(): Promise<void> {
    if (!update || update.stage !== 'found') return;
    progress('loading');
    try {
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = false;
      autoUpdater.disableDifferentialDownload = true;
      autoUpdater.logger = null;
      // Інакше разом із запитом ішов би постійний номер цієї копії плеєра.
      autoUpdater.requestHeaders = { 'x-user-staging-id': '0' };
      autoUpdater.removeAllListeners();
      autoUpdater.on('error', () => { /* та сама помилка приходить і винятком */ });
      autoUpdater.on('download-progress', ({ percent }) => progress('loading', Math.floor(percent)));
      // AppImage з версією в назві змінює назву, і автозапуск має знати про це.
      autoUpdater.on('appimage-filename-updated', (path) => { if (hasAutostart(autostart)) setAutostart(autostart, path, true); });
      const found = await autoUpdater.checkForUpdates();
      if (!found?.isUpdateAvailable) throw new Error('На сторінці випуску немає файлу для цієї системи.');
      const [file] = await autoUpdater.downloadUpdate(); // контрольну суму звірено
      progress('installing');
      const type = process.platform === 'linux' ? packageType(process.resourcesPath) : null;
      if (type && !(await installPackage(type, file))) return progress('found');
      memory.set({ playOn: state.playing });
      memory.flush();
      if (type) {
        startAfterExit(process.execPath, process.argv.slice(1).filter((a) => a.startsWith('--')));
        return app.quit();
      }
      app.releaseSingleInstanceLock(); // нова версія може стартувати раніше, ніж закриється ця
      autoUpdater.quitAndInstall(true, true);
    } catch (e) {
      progress('found');
      menu?.hide();
      const { response } = await dialog.showMessageBox({
        type: 'warning', title: 'Drop', message: 'Не вдалося оновити плеєр',
        detail: `${(e as Error).message.slice(0, 400)}\n\nНову версію можна завантажити вручну.`,
        buttons: ['Відкрити сторінку', 'Закрити'], defaultId: 0, cancelId: 1,
      });
      if (response === 0) void shell.openExternal(RELEASES_PAGE);
    }
  }

  const setInput = createInputShape();
  let passThrough: ReturnType<typeof createPassThrough> | null = null;
  function setReach(reach: Reach): void {
    // Поза цією формою кліки йдуть у вікно під краплею.
    if (!win) return;
    if (windows) {
      passThrough ??= createPassThrough(win);
      passThrough(dropRects(WINDOW_W, WINDOW_H, { ...reach, columns: [] }), reach.held);
    } else if (setInput) {
      // Маленькі краплі мишу не цікавлять, їхні смуги потрібні лише видимій формі.
      setInput(win, dropRects(WINDOW_W, WINDOW_H, { ...reach, columns: [] }), screen.getDisplayMatching(win.getBounds()).scaleFactor);
    } else win.setShape(dropRects(WINDOW_W, WINDOW_H, reach));
  }

  const areaAt = (p: Point) => screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).workArea;

  /** Ставить вікно й каже сторінці, де в ньому тепер крапля. */
  function arrange(next: Layout): void {
    layout = next;
    memory.set({ drop: next.drop });
    const { drop, panel, window } = next;
    const a = areaAt(drop);
    const place: Place = {
      x: drop.x - window.x, y: drop.y - window.y,
      panel: { x: panel.x - window.x, y: panel.y - window.y },
      left: drop.x - a.x, right: a.x + a.width - drop.x, top: drop.y - a.y,
    };
    win?.setPosition(window.x - WINDOW_W / 2, window.y - WINDOW_H / 2);
    win?.webContents.send('place', place);
  }

  /** Перевіряє місце наново: змінився екран або розмір краплі. */
  function settle(): void {
    arrange(big ? layoutPanel(layout.panel, areaAt(layout.panel), radius()) : layoutDrop(layout.drop, areaAt(layout.drop), radius()));
  }

  app.on('second-instance', (_e, argv, cwd) => {
    const paths = pathArgs(argv, cwd);
    if (paths.length) void open(paths);
    win?.showInactive();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => memory.flush());

  ipcMain.on('remember-place', (_e, id: number, seconds: number) => {
    // Поки нова пісня відкривається, стара ще догравала: її місце вже не потрібне.
    if (id === opening && Number.isFinite(seconds)) memory.set({ seconds });
  });
  ipcMain.on('remember-volume', (_e, volume: number) => { if (Number.isFinite(volume)) memory.set({ volume }); });

  ipcMain.on('reach', (_e, reach: Reach) => {
    if ([reach?.hx, reach?.hy, reach?.x, reach?.y].every(Number.isFinite) && Array.isArray(reach.columns) && reach.hx > 8 && reach.hy > 8) setReach(reach);
  });
  ipcMain.on('open', (_e, paths: string[]) => {
    if (paths.length) void open(paths);
    else dialog.showErrorBox('Не вдалося відкрити', 'Система не передала шлях до файлу. Спробуй «Відкрити пісню…» у меню.');
  });
  ipcMain.on('step', (_e, delta: number, auto: boolean) => void step(delta < 0 ? -1 : 1, !!auto));

  ipcMain.on('jump', (_e, index: number) => {
    const path = queue.jump(index);
    if (path) void send(path).catch((e: Error) => dialog.showErrorBox('Не вдалося відкрити', e.message));
  });
  ipcMain.on('big', (_e, value: unknown) => { big = !!value; });
  ipcMain.on('pin', (_e, pinned: unknown) => setOnTop(!!pinned));

  let start: Layout = layout;
  ipcMain.on('move-start', () => { start = layout; });
  ipcMain.on('move-by', (_e, dx: number, dy: number) => {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const origin = big ? start.panel : start.drop;
    const wish = { x: origin.x + dx, y: origin.y + dy };
    arrange((big ? layoutPanel : layoutDrop)(wish, areaAt(wish), radius()));
  });
  ipcMain.on('state', (_e, next: PlayerState) => { state = next; });
  ipcMain.on('ready', () => {
    const paths = pathArgs(process.argv, process.cwd());
    const { settings, playOn } = memory.now;
    const opened = settings.resume || playOn ? memory.now.opened : [];
    memory.set({ playOn: false });
    win?.webContents.send('settings', settings);
    win?.webContents.send('volume', memory.now.volume);
    // Та сама папка, що й минулого разу, грає далі, а не спочатку.
    const again = paths.length > 0 && paths.join('\n') === opened.join('\n') && !isAudio(paths[0]);
    if (again) void resume(false).catch(() => open(paths));
    else if (paths.length) void open(paths);
    else if (opened.length) void resume(!playOn).catch(() => { /* папку прибрали чи диск не під'єднано */ });
  });

  void app.whenReady().then(async () => {
    const { workArea: a } = screen.getPrimaryDisplay();
    const inset = radius() + EDGE;
    const drop = memory.now.drop ?? { x: a.x + a.width - inset, y: a.y + a.height - inset };
    layout = layoutDrop(drop, areaAt(drop), radius()); // екран могли від'єднати
    win = new BrowserWindow({
      x: layout.window.x - WINDOW_W / 2, y: layout.window.y - WINDOW_H / 2, width: WINDOW_W, height: WINDOW_H,
      title: 'Drop',
      show: false, frame: false, transparent: true, hasShadow: false,
      resizable: false, maximizable: false, fullscreenable: false,
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'),
        autoplayPolicy: 'no-user-gesture-required', // пісня з командного рядка грає одразу
        backgroundThrottling: false, // крапля живе й тоді, коли фокус в іншому вікні
      },
    });
    win.on('closed', () => app.quit()); // без краплі саме віконце налаштувань ні до чого
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    await win.loadFile(join(__dirname, 'index.html'));
    // Спершу показуємо порожню форму: крапля з'явиться одразу на своєму місці.
    setReach({ held: false, hx: 9, hy: 9, x: 0, y: 0, columns: [{ x: 0, y: 0, width: 1, height: 1 }] });
    screen.on('display-metrics-changed', settle);
    screen.on('display-removed', settle);
    setOnTop(memory.now.pinned);
    win.showInactive(); // не забираємо фокус у поточної програми
    // Менеджер вікон під час появи втискає все вікно в екран разом із прозорими
    // полями. Щойно воно з'явилося, ставимо на справжнє місце.
    setTimeout(settle, 150);
    setTimeout(() => void checkUpdates(), 10_000); // спершу хай заграє музика
    setInterval(() => void checkUpdates(), DAY);
  });
}
