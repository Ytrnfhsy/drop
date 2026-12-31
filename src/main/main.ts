import { app, BrowserWindow, dialog, ipcMain, Menu, screen } from 'electron';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { RADIUS, WINDOW_H, WINDOW_W, type PlayerState, type Reach, type Room, type Track } from '../shared.ts';
import { place } from './place.ts';
import { Queue } from './queue.ts';
import { dropRects } from './shape.ts';

const AUDIO = ['mp3', 'flac', 'wav', 'ogg', 'opus', 'm4a'];
const EDGE = 24;
const isAudio = (path: string) => AUDIO.includes(extname(path).slice(1).toLowerCase());
const order = new Intl.Collator('uk', { numeric: true }).compare; // «2» перед «10»

// Чистий Wayland не дає програмі триматися поверх вікон і обирати місце.
// Через XWayland це працює, тож за потреби перезапускаємося в ньому.
const wrongPlatform = process.platform === 'linux'
  && !!process.env.WAYLAND_DISPLAY && !!process.env.DISPLAY
  && app.commandLine.getSwitchValue('ozone-platform') !== 'x11';

if (wrongPlatform) {
  app.relaunch({ args: [...process.argv.slice(1), '--ozone-platform=x11'] });
  app.exit(0);
} else if (!app.requestSingleInstanceLock()) {
  app.quit(); // пісню з аргументів відкриє вже запущена крапля
} else {
  run();
}

function run(): void {
  let win: BrowserWindow | null = null;
  let state: PlayerState = { loaded: false, playing: false };
  let onTop = true;

  const queue = new Queue();
  let opening = 0;

  /** Файли й папки з командного рядка, без ключів Electron і самої програми. */
  const pathArgs = (argv: string[], cwd: string): string[] => argv.slice(1)
    .filter((a) => !a.startsWith('-'))
    .map((a) => resolve(cwd, a))
    .filter((p) => p !== app.getAppPath());

  async function list(folder: string, recursive: boolean): Promise<string[]> {
    const items = await readdir(folder, { withFileTypes: true, recursive });
    return items.filter((f) => !f.isDirectory() && isAudio(f.name)).map((f) => join(f.parentPath, f.name)).sort(order);
  }

  async function send(path: string): Promise<void> {
    const id = ++opening;
    const track: Track = { name: basename(path), bytes: new Uint8Array(await readFile(path)) };
    if (id === opening) win?.webContents.send('track', track); // поки читали, могли погортати далі
  }

  /** Одна пісня бере в чергу всю свою папку, кілька файлів чи папка — лише себе. */
  async function open(paths: string[]): Promise<void> {
    try {
      let first: string | undefined;
      if (paths.length === 1 && !(await stat(paths[0])).isDirectory()) {
        const siblings = await list(dirname(paths[0]), false).catch((): string[] => []);
        first = queue.set(siblings.includes(paths[0]) ? siblings : paths, paths[0]);
      } else {
        const found = await Promise.all(paths.map(async (p) =>
          (await stat(p)).isDirectory() ? list(p, true) : isAudio(p) ? [p] : []));
        if (!found.flat().length) throw new Error('Тут немає музики, яку я вмію грати.');
        first = queue.set(found.flat());
      }
      if (first) await send(first);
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
    win?.setAlwaysOnTop(value);
    win?.setVisibleOnAllWorkspaces(value);
    win?.setSkipTaskbar(value); // звичайне вікно мусить бути в панелі, інакше його не знайти
  }

  function setReach(reach: Reach): void {
    // Поза цією формою кліки йдуть у вікно під краплею.
    win?.setShape(dropRects(WINDOW_W, WINDOW_H, reach));
  }

  const areaAt = (x: number, y: number) => screen.getDisplayNearestPoint({
    x: Math.round(x + WINDOW_W / 2), y: Math.round(y + WINDOW_H / 2),
  }).workArea;

  /** Біля краю екрана крапля має розкриватися всередину. */
  function sendRoom(): void {
    if (!win) return;
    const { x, y } = win.getBounds();
    const a = areaAt(x, y);
    const center = x + WINDOW_W / 2;
    const room: Room = { left: center - a.x, right: a.x + a.width - center, top: y + WINDOW_H / 2 - a.y };
    win.webContents.send('room', room);
  }

  app.on('second-instance', (_e, argv, cwd) => {
    const paths = pathArgs(argv, cwd);
    if (paths.length) void open(paths);
    win?.showInactive();
  });
  app.on('window-all-closed', () => app.quit());

  ipcMain.on('reach', (_e, reach: Reach) => {
    if ([reach?.hx, reach?.hy, reach?.shift].every(Number.isFinite) && Array.isArray(reach.columns) && reach.hx > 8 && reach.hy > 8) setReach(reach);
  });
  ipcMain.on('open', (_e, paths: string[]) => {
    if (paths.length) void open(paths);
    else dialog.showErrorBox('Не вдалося відкрити', 'Система не передала шлях до файлу. Спробуй «Відкрити пісню…» у меню.');
  });
  ipcMain.on('step', (_e, delta: number, auto: boolean) => void step(delta < 0 ? -1 : 1, !!auto));

  let from = { x: 0, y: 0 };
  ipcMain.on('move-start', () => { if (win) from = win.getBounds(); });
  ipcMain.on('move-by', (_e, dx: number, dy: number) => {
    if (!win || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const to = place(from.x + dx, from.y + dy, WINDOW_W, WINDOW_H, RADIUS, areaAt(from.x + dx, from.y + dy));
    win.setPosition(to.x, to.y);
  });
  ipcMain.on('state', (_e, next: PlayerState) => { state = next; });
  ipcMain.on('ready', () => {
    const paths = pathArgs(process.argv, process.cwd());
    if (paths.length) void open(paths);
  });
  ipcMain.on('menu', () => {
    Menu.buildFromTemplate([
      { label: 'Відкрити пісню…', click: () => void choose('openFile') },
      { label: 'Відкрити папку…', click: () => void choose('openDirectory') },
      { label: state.playing ? 'Пауза' : 'Грати', enabled: state.loaded, click: () => win?.webContents.send('toggle') },
      { type: 'separator' },
      { label: 'Поверх усіх вікон', type: 'checkbox', checked: onTop, click: (item) => setOnTop(item.checked) },
      { type: 'separator' },
      { label: 'Вийти', click: () => app.quit() },
    ]).popup({ window: win ?? undefined });
  });

  void app.whenReady().then(async () => {
    const { workArea: a } = screen.getPrimaryDisplay();
    const inset = RADIUS + EDGE; // відступ до краплі, а не до прозорих полів
    const x = a.x + a.width - inset - WINDOW_W / 2;
    const y = a.y + a.height - inset - WINDOW_H / 2;
    win = new BrowserWindow({
      x, y, width: WINDOW_W, height: WINDOW_H,
      title: 'NX Крапля',
      show: false, frame: false, transparent: true, hasShadow: false,
      resizable: false, maximizable: false, fullscreenable: false,
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'),
        autoplayPolicy: 'no-user-gesture-required', // пісня з командного рядка грає одразу
        backgroundThrottling: false, // крапля живе й тоді, коли фокус в іншому вікні
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    await win.loadFile(join(__dirname, 'index.html'));
    setReach({ hx: RADIUS, hy: RADIUS, shift: 0, columns: [] });
    win.on('move', sendRoom);
    screen.on('display-metrics-changed', sendRoom);
    setOnTop(true);
    win.showInactive(); // не забираємо фокус у поточної програми
    // Менеджер вікон під час появи втискає все вікно в екран разом із прозорими
    // полями. Щойно воно з'явилося, ставимо на справжнє місце.
    setTimeout(() => {
      win?.setPosition(x, y);
      sendRoom();
    }, 150);
  });
}
