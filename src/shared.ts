/** Розміри краплі в пікселях CSS, спільні для вікна та малювання. */
export const RADIUS_IDLE = 28;
export const RADIUS_HOVER = 36;
/** Найбільше відхилення контуру від кола, частка радіуса. */
export const MAX_SWELL = 0.24;
export const WINDOW_SIZE = 112;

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
  /** Повідомляє головному процесу, що сторінка готова приймати пісні. */
  ready(): void;
  setRadius(radius: number): void;
  setState(state: PlayerState): void;
  menu(): void;
}
