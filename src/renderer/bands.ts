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
const FLOOR = 0.012;
/** Байти спектра — децибели (−100…−30); переводимо в амплітуду, щоб спад після удару було видно. */
const AMPLITUDE = Float32Array.from({ length: 256 }, (_, v) => (v ? 10 ** (((v / 255) * 70 - 70) / 20) : 0));

/**
 * Перетворює спектр (байти AnalyserNode) на силу чотирьох смуг.
 * Кожна смуга міряється між власними недавніми найтихішим і найгучнішим
 * рівнями, тому й тиха, й гучна пісня рухають краплю однаково виразно.
 */
export class Bands {
  private readonly peak: Levels = { ...SILENCE };
  private readonly trough: Levels = { ...SILENCE };

  read(spectrum: Uint8Array, sampleRate: number, dt: number): Levels {
    const hz = sampleRate / 2 / spectrum.length;
    const out = { ...SILENCE };
    for (const k of KEYS) {
      const from = Math.max(1, Math.round(RANGES[k][0] / hz));
      const to = Math.min(spectrum.length - 1, Math.max(from, Math.round(RANGES[k][1] / hz)));
      let sum = 0;
      for (let i = from; i <= to; i++) sum += AMPLITUDE[spectrum[i]];
      const now = sum / (to - from + 1);
      const peak = this.peak[k] = Math.max(FLOOR, now, this.peak[k] * Math.exp(-dt / 4));
      const trough = this.trough[k] = Math.min(now, this.trough[k] + (now - this.trough[k]) * (1 - Math.exp(-dt / 2)));
      // Рівний гул не має смикати краплю, тому розмах не вужчий за третину піка.
      const hit = (now - trough) / Math.max(peak - trough, peak / 3);
      out[k] = Math.min(1, 0.1 * (now / peak) + 0.95 * hit ** 1.3);
    }
    return out;
  }
}
