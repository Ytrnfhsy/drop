import { constants, copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cleanSettings, type Settings } from '../settings.ts';
import type { Point } from './place.ts';

/** Те, що плеєр пам'ятає між запусками. */
export interface Remembered {
  /** Що саме відкрили: пісню, кілька пісень чи папку. */
  opened: string[];
  /** Пісня, на якій зупинились, і місце в ній. */
  current: string;
  seconds: number;
  volume: number;
  pinned: boolean;
  drop: Point | null;
  settings: Settings;
  /** Про яку версію вже сповіщали. */
  announced: string;
  /** Плеєр перезапускається після оновлення посеред пісні: вона має грати далі. */
  playOn: boolean;
}

/** Переносить пам'ять від попередньої назви плеєра, якщо своєї ще немає. */
export function inherit(from: string, to: string): void {
  try {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to, constants.COPYFILE_EXCL);
  } catch { /* старої пам'яті немає або нова вже є */ }
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Файл могли зіпсувати чи виправити руками: беремо лише те, що схоже на правду. */
export function sanitize(raw: unknown): Remembered {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const drop = r.drop as Point | null | undefined;
  return {
    opened: Array.isArray(r.opened) ? r.opened.filter((p): p is string => typeof p === 'string') : [],
    current: typeof r.current === 'string' ? r.current : '',
    seconds: isCount(r.seconds) ? r.seconds : 0,
    volume: isCount(r.volume) ? Math.min(1, r.volume) : 0.8,
    pinned: r.pinned !== false,
    drop: drop && Number.isFinite(drop.x) && Number.isFinite(drop.y) ? { x: drop.x, y: drop.y } : null,
    settings: cleanSettings(r.settings),
    announced: typeof r.announced === 'string' ? r.announced : '',
    playOn: r.playOn === true,
  };
}

/** Пам'ять у файлі. Записує не частіше ніж раз на `delay` мс, а під час виходу — одразу. */
export class Memory {
  readonly now: Remembered;
  private readonly path: string;
  private readonly delay: number;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(path: string, delay = 3000) {
    this.path = path;
    this.delay = delay;
    let raw: unknown;
    try { raw = JSON.parse(readFileSync(path, 'utf8')); } catch { /* перший запуск або зіпсований файл */ }
    this.now = sanitize(raw);
  }

  set(change: Partial<Remembered>): void {
    const keys = Object.keys(change) as (keyof Remembered)[];
    if (keys.every((k) => JSON.stringify(this.now[k]) === JSON.stringify(change[k]))) return;
    Object.assign(this.now, change);
    this.timer ??= setTimeout(() => this.flush(), this.delay);
  }

  flush(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      // Через сусідній файл: якщо живлення зникне посеред запису, старий лишиться цілим.
      writeFileSync(`${this.path}.new`, JSON.stringify(this.now, null, 2));
      renameSync(`${this.path}.new`, this.path);
    } catch (e) {
      console.error('Не вдалося зберегти пам\'ять плеєра:', e);
    }
  }
}
