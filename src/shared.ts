import type { Settings } from './settings.ts';

/** Розміри краплі в пікселях CSS, спільні для вікна та малювання. */
export const RADIUS = 36;
/** Під курсором крапля розтікається: півширина й піввисота. */
export const OPEN_X = 76;
export const OPEN_Y = 42;
/** Найбільше відхилення контуру від кола під музику, частка піввисоти. */
export const MAX_SWELL = 0.3;
/** Велике вікно програвача. */
export const PANEL_W = 340;
export const PANEL_H = 460;
/** Віконце налаштувань трохи вище: там більше рядків. */
export const SETTINGS_H = 512;
export const PANEL_CORNER = 44;
/** Округлість контуру, коли крапля розтеклася у велике вікно. */
export const PANEL_ROUND = 9;
/**
 * Вікно системи завжди має розмір великого плюс запас, а зайве пропускає мишу крізь себе.
 * Якби воно змінювало розмір, крапля блимала б під час розкриття.
 */
export const WINDOW_W = PANEL_W + 120;
export const WINDOW_H = PANEL_H + 120;
/** Полотно згорнутої краплі: є куди тягнутися й підстрибувати. */
export const DROP_W = 340;
export const DROP_H = 240;

/**
 * Відстань від центра до краю в напрямку (cos, sin). Коло, що під час
 * розкриття плавно стає довгастою краплею з м'якими боками.
 */
export function edgeAt(cos: number, sin: number, hx: number, hy: number, n = roundness(hx, hy)): number {
  return (Math.abs(cos / hx) ** n + Math.abs(sin / hy) ** n) ** (-1 / n);
}
export const roundness = (hx: number, hy: number) => 2 + 0.7 * Math.min(1, Math.max(0, (hx - hy) / (OPEN_X - OPEN_Y)));

/** Область вікна, що ловить мишу: півосі та центр відносно середини вікна. */
export interface Reach { hx: number; hy: number; x: number; y: number; columns: Column[]; round?: number; /** Триває жест: миша ще потрібна, хоч би де була. */ held: boolean }
/** Смуга, якою зараз літає маленька крапля. */
export interface Column { x: number; y: number; width: number; height: number }
/** Де крапля стоїть відносно середини вікна та скільки від неї до країв екрана. */
export interface Place {
  x: number;
  y: number;
  /** Середина розкритого програвача відносно середини вікна. */
  panel: { x: number; y: number };
  left: number;
  right: number;
  top: number;
}

export interface Track {
  /** Номер відкриття: за ним видно, про яку пісню прийшло повідомлення. */
  id: number;
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** Обкладинка з файлу поруч, як-от cover.jpg. */
  art?: Uint8Array<ArrayBuffer>;
  /** Звідки почати. */
  seconds: number;
  /** Чекати на паузі, а не грати одразу. */
  paused: boolean;
}

/** Вигляд теперішньої пісні, щоб налаштування були в тих самих барвах. */
export interface Look { art: Uint8Array<ArrayBuffer> | null; tones: [number, number, number][] }

export type MenuPick = 'toggle' | 'file' | 'folder' | 'pin' | 'settings' | 'update' | 'quit';
/** `from` — кут, з якого меню розкривається: там курсор. */
export interface MenuState extends PlayerState { pinned: boolean; from: string; update: UpdateState | null }

/** Новіша версія й те, що з нею зараз робиться. */
export interface UpdateState { version: string; stage: 'found' | 'loading' | 'installing'; percent: number }

export interface QueueInfo { names: string[]; at: number }

export interface PlayerState {
  loaded: boolean;
  playing: boolean;
}

export interface Bridge {
  onSettings(cb: (settings: Settings) => void): void;
  changeSettings(settings: Settings): void;
  /** null — плеєр запущено не зі встановленого пакунка. */
  onAutostart(cb: (on: boolean | null) => void): void;
  setAutostart(on: boolean): void;
  shareLook(look: Look): void;
  onLook(cb: (look: Look) => void): void;
  /** Просить показати віконце налаштувань. */
  openSettings(): void;
  /** Віконце налаштувань чи меню готове отримати теперішні значення. */
  pageReady(): void;
  onMenu(cb: (state: MenuState) => void): void;
  /** Поступ оновлення, поки меню відкрите. */
  onUpdate(cb: (update: UpdateState | null) => void): void;
  menuReady(): void;
  /** Вибір у меню; null — просто закрити. */
  pick(pick: MenuPick | null): void;
  onTrack(cb: (track: Track) => void): void;
  onToggle(cb: () => void): void;
  /** Черга скінчилася сама собою. */
  onQueueEnd(cb: () => void): void;
  /** Повідомляє головному процесу, що сторінка готова приймати пісні. */
  ready(): void;
  openFiles(files: File[]): void;
  onQueue(cb: (queue: QueueInfo) => void): void;
  jump(index: number): void;
  /** Чи показано велике вікно: від цього залежить, що саме пересувається. */
  setBig(big: boolean): void;
  onPinned(cb: (pinned: boolean) => void): void;
  setPinned(pinned: boolean): void;
  /** Сусідня пісня черги; `auto` — попередня дограла сама. */
  step(delta: 1 | -1, auto: boolean): void;
  /** Решта вікна прозора для кліків. */
  setReach(reach: Reach): void;
  /** Курсор пішов у вікно під краплею. */
  onLeft(cb: () => void): void;
  onPlace(cb: (place: Place) => void): void;
  /** Пересування: початок, далі зсув від початку в пікселях екрана. */
  moveStart(): void;
  moveBy(dx: number, dy: number): void;
  setState(state: PlayerState): void;
  /** Гучність із минулого запуску. */
  onVolume(cb: (volume: number) => void): void;
  /** Просить запам'ятати місце в пісні та гучність. */
  rememberPlace(id: number, seconds: number): void;
  rememberVolume(volume: number): void;
  menu(): void;
}
