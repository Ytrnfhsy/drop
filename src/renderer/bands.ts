/** Сила смуг частот від 0 до 1. */
export interface Levels { bass: number; lowMid: number; highMid: number; high: number }

export const SILENCE: Levels = { bass: 0, lowMid: 0, highMid: 0, high: 0 };

const RANGES: Record<keyof Levels, [number, number]> = {
  bass: [30, 150],
  lowMid: [200, 900],
  highMid: [900, 3500],
  high: [4500, 13000],
};
const KEYS = Object.keys(RANGES) as (keyof Levels)[];
const FLOOR = 0.0012;
/** Межі аналізатора. Верхня висока, щоб гучна музика не впиралася в стелю й лишалася різною. */
export const MIN_DB = -90;
export const MAX_DB = -10;
/** Байти спектра — децибели; переводимо в амплітуду, щоб спад після удару було видно. */
const AMPLITUDE = Float32Array.from({ length: 256 }, (_, v) => (v ? 10 ** (((v / 255 - 1) * (MAX_DB - MIN_DB)) / 20) : 0));

/** Середня амплітуда спектра (байти AnalyserNode) між двома частотами. */
export function average(spectrum: Uint8Array, sampleRate: number, low: number, high: number): number {
  const hz = sampleRate / 2 / spectrum.length;
  const from = Math.max(1, Math.round(low / hz));
  const to = Math.min(spectrum.length - 1, Math.max(from, Math.round(high / hz)));
  let sum = 0;
  for (let i = from; i <= to; i++) sum += AMPLITUDE[spectrum[i]];
  return sum / (to - from + 1);
}

/**
 * Міряє рівень між власними недавніми найтихішим і найгучнішим значеннями,
 * тому й тиха, й гучна пісня рухають краплю однаково виразно.
 */
export class Meter {
  private peak = 0;
  private trough = 0;

  read(now: number, dt: number): number {
    this.peak = Math.max(FLOOR, now, this.peak * Math.exp(-dt / 4));
    this.trough = Math.min(now, this.trough + (now - this.trough) * (1 - Math.exp(-dt / 2)));
    // Рівний гул не має смикати краплю, тому розмах не вужчий за третину піка.
    const hit = (now - this.trough) / Math.max(this.peak - this.trough, this.peak / 3);
    return Math.min(1, 0.1 * (now / this.peak) + 0.95 * hit ** 1.3);
  }
}

/** Сила чотирьох смуг, що деформують велику краплю. */
export class Bands {
  private readonly meters = KEYS.map(() => new Meter());

  read(spectrum: Uint8Array, sampleRate: number, dt: number): Levels {
    const out = { ...SILENCE };
    KEYS.forEach((k, i) => { out[k] = this.meters[i].read(average(spectrum, sampleRate, ...RANGES[k]), dt); });
    return out;
  }
}
