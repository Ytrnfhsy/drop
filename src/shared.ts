/** Розміри краплі в пікселях CSS, спільні для вікна та малювання. */
export const RADIUS = 36;
/** Під курсором крапля розтікається: півширина й піввисота. */
export const OPEN_X = 76;
export const OPEN_Y = 42;
/** Найбільше відхилення контуру від кола під музику, частка піввисоти. */
export const MAX_SWELL = 0.3;
/** Запас навколо краплі потрібен, щоб їй було куди тягнутися за мишею. */
export const WINDOW_W = 340;
export const WINDOW_H = 240;

/**
 * Відстань від центра до краю в напрямку (cos, sin). Коло, що під час
 * розкриття плавно стає довгастою краплею з м'якими боками.
 */
export function edgeAt(cos: number, sin: number, hx: number, hy: number): number {
  const n = roundness(hx, hy);
  return (Math.abs(cos / hx) ** n + Math.abs(sin / hy) ** n) ** (-1 / n);
}
export const roundness = (hx: number, hy: number) => 2 + 0.7 * Math.min(1, Math.max(0, (hx - hy) / (OPEN_X - OPEN_Y)));

/** Область вікна, що ловить мишу: півосі та зсув центра від середини. */
export interface Reach { hx: number; hy: number; shift: number; columns: Column[] }
/** Смуга, якою зараз літає маленька крапля. */
export interface Column { x: number; y: number; width: number; height: number }
/** Скільки пікселів від центра краплі до країв екрана. */
export interface Room { left: number; right: number; top: number }

export interface Track {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface PlayerState {
  loaded: boolean;
  playing: boolean;
}

export interface Bridge {
  onTrack(cb: (track: Track) => void): void;
  onToggle(cb: () => void): void;
  /** Черга скінчилася сама собою. */
  onQueueEnd(cb: () => void): void;
  /** Повідомляє головному процесу, що сторінка готова приймати пісні. */
  ready(): void;
  openFiles(files: File[]): void;
  /** Сусідня пісня черги; `auto` — попередня дограла сама. */
  step(delta: 1 | -1, auto: boolean): void;
  /** Решта вікна прозора для кліків. */
  setReach(reach: Reach): void;
  onRoom(cb: (room: Room) => void): void;
  /** Пересування: початок, далі зсув від початку в пікселях екрана. */
  moveStart(): void;
  moveBy(dx: number, dy: number): void;
  setState(state: PlayerState): void;
  menu(): void;
}
