import { average } from './bands.ts';

/** Смуги ритму; їм відповідають маленькі краплі зліва направо. */
const RANGES: [number, number][] = [[35, 120], [150, 450], [450, 1400], [1400, 4500], [4500, 13000]];
/** Такт найчастіше тримає бас, тарілки важать найменше. */
const WEIGHT = [1, 0.6, 0.5, 0.3, 0.15];
/** Слабші за цю частку недавнього найсильнішого удару — не такт, а прикраси між ударами. */
const ACCENT = 0.5;
const REFRACTORY = 0.2;
/** За стількома останніми ударами видно, який удар для цієї пісні звичайний. */
const MEMORY = 9;
/** Менший стрибок смуги — радше шум, ніж частина удару. */
const QUIET_RISE = 0.05;
const FLOOR = 0.0004;
/** Орієнтир гучності, доки всю пісню ще не виміряно. */
const DEFAULT_LOUD = 0.12;

export interface Hit {
  /** Від 0 до 1: сила удару з урахуванням гучності цього місця в пісні. */
  strength: number;
  /** Наскільки виразно вдарила кожна смуга проти свого звичайного удару, від 0 до 1. */
  bands: number[];
}

/** Знаходить такт: один спільний удар для всіх крапель. */
export class Rhythm {
  /** Гучність зараз відносно гучних місць усієї пісні, від 0 до 1. */
  loud = 0;
  private measured = 0;
  private heard = DEFAULT_LOUD;
  private readonly recent = RANGES.map(() => 0);
  private readonly top = RANGES.map(() => FLOOR);
  private accent = 0;
  private readonly beats: { onset: number; rises: number[] }[] = [];
  private since = 1;
  private rising: { onset: number; rises: number[] } | null = null;

  /** Задає гучність гучних місць, виміряну наперед по всьому файлу. */
  calibrate(reference: number): void { this.measured = reference; }

  read(spectrum: Uint8Array, sampleRate: number, rms: number, dt: number): Hit | null {
    this.since += dt;
    this.heard = Math.max(this.heard, rms);
    const now = Math.min(1, rms / (this.measured || this.heard));
    // Угору миттєво, вниз плавно: між ударами гучність не провалюється.
    this.loud = Math.max(now, this.loud * Math.exp(-dt / 0.35));

    let onset = 0;
    const rises = RANGES.map(([low, high], i) => {
      const a = average(spectrum, sampleRate, low, high);
      this.top[i] = Math.max(FLOOR, a, this.top[i] * Math.exp(-dt / 40));
      const rise = Math.max(0, a - this.recent[i]) / this.top[i];
      this.recent[i] += (a - this.recent[i]) * (1 - Math.exp(-dt / 0.07));
      onset += rise * WEIGHT[i];
      return rise;
    });
    this.accent *= Math.exp(-dt / 3);

    // Чекаємо вершини сплеску: саме там чути удар.
    const peak = this.rising;
    if (!peak || onset > peak.onset) {
      this.rising = { onset, rises };
      if (onset > 0 && (!peak || onset > peak.onset)) return null;
    }
    this.rising = { onset, rises };
    if (!peak || peak.onset < 0.05 || peak.onset < this.accent * ACCENT || this.since < REFRACTORY) return null;
    this.accent = Math.max(this.accent, peak.onset);
    this.since = 0;
    this.beats.push(peak);
    if (this.beats.length > MEMORY) this.beats.shift();
    // Медіана, а не найсильніший: перший звук після тиші не робить решту ударів слабкими.
    const usual = median(this.beats.map((b) => b.onset));
    return {
      strength: this.loud * Math.min(1, 0.25 + 0.65 * (peak.onset / usual)),
      bands: peak.rises.map((r, i) => Math.min(1, r / Math.max(QUIET_RISE, median(this.beats.map((b) => b.rises[i]))))),
    };
  }
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/**
 * Гучність гучних місць пісні: 95-й відсоток від сили коротких відрізків.
 * Поодинокий сплеск не робить решту пісні «тихою».
 */
export function loudReference(channels: Float32Array[], sampleRate: number): number {
  const size = Math.max(1, Math.round(sampleRate * 0.046));
  const parts: number[] = [];
  for (let at = 0; at + size <= channels[0].length; at += size) {
    let sum = 0;
    for (const c of channels) for (let i = at; i < at + size; i++) sum += c[i] * c[i];
    parts.push(Math.sqrt(sum / size / channels.length));
  }
  parts.sort((a, b) => a - b);
  return parts[Math.floor(parts.length * 0.95)] ?? 0;
}

export function rmsOf(wave: Float32Array): number {
  let sum = 0;
  for (const v of wave) sum += v * v;
  return Math.sqrt(sum / wave.length);
}
