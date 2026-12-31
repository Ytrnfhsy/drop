import { app, BrowserWindow, dialog, ipcMain, Menu, screen } from 'electron';
import { readFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { MAX_SWELL, RADIUS_HOVER, RADIUS_IDLE, WINDOW_SIZE, type PlayerState, type Track } from '../shared.ts';
import { circleRects } from './shape.ts';

const AUDIO = ['mp3', 'flac', 'wav', 'ogg', 'opus', 'm4a'];
const EDGE = 24;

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

  const audioArg = (argv: string[], cwd: string): string | undefined => {
    const arg = argv.slice(1).find((a) => !a.startsWith('-') && AUDIO.includes(extname(a).slice(1).toLowerCase()));
    return arg && resolve(cwd, arg);
  };

  async function open(path: string): Promise<void> {
    try {
      const track: Track = { name: basename(path), bytes: new Uint8Array(await readFile(path)) };
      win?.webContents.send('track', track);
    } catch (e) {
      dialog.showErrorBox('Не вдалося відкрити файл', `${path}\n${(e as Error).message}`);
    }
  }

  async function choose(): Promise<void> {
    const { filePaths } = await dialog.showOpenDialog({
      title: 'Відкрити пісню',
      properties: ['openFile'],
      filters: [{ name: 'Музика', extensions: AUDIO }],
    });
    if (filePaths[0]) await open(filePaths[0]);
  }

  function setOnTop(value: boolean): void {
    onTop = value;
    win?.setAlwaysOnTop(value);
    win?.setVisibleOnAllWorkspaces(value);
    win?.setSkipTaskbar(value); // звичайне вікно мусить бути в панелі, інакше його не знайти
  }

  function setRadius(radius: number): void {
    // Поза цією формою кліки йдуть у вікно під краплею.
    win?.setShape(circleRects(WINDOW_SIZE, radius * (1 + MAX_SWELL) + 1));
  }

  app.on('second-instance', (_e, argv, cwd) => {
    const path = audioArg(argv, cwd);
    if (path) void open(path);
    win?.show();
  });
  app.on('window-all-closed', () => app.quit());

  ipcMain.on('radius', (_e, radius: unknown) => {
    if (radius === RADIUS_IDLE || radius === RADIUS_HOVER) setRadius(radius);
  });
  ipcMain.on('state', (_e, next: PlayerState) => { state = next; });
  ipcMain.on('ready', () => {
    const path = audioArg(process.argv, process.cwd());
    if (path) void open(path);
  });
  ipcMain.on('menu', () => {
    Menu.buildFromTemplate([
      { label: 'Відкрити пісню…', click: () => void choose() },
      { label: state.playing ? 'Пауза' : 'Грати', enabled: state.loaded, click: () => win?.webContents.send('toggle') },
      { type: 'separator' },
      { label: 'Поверх усіх вікон', type: 'checkbox', checked: onTop, click: (item) => setOnTop(item.checked) },
      { type: 'separator' },
      { label: 'Вийти', click: () => app.quit() },
    ]).popup({ window: win ?? undefined });
  });

  void app.whenReady().then(async () => {
    const { workArea: a } = screen.getPrimaryDisplay();
    const x = a.x + a.width - WINDOW_SIZE - EDGE;
    const y = a.y + a.height - WINDOW_SIZE - EDGE;
    win = new BrowserWindow({
      x, y, width: WINDOW_SIZE, height: WINDOW_SIZE,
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
    setRadius(RADIUS_IDLE);
    setOnTop(true);
    win.showInactive(); // не забираємо фокус у поточної програми
    win.setPosition(x, y);
  });
}
