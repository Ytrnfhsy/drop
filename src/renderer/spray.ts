import { edgeAt } from '../shared.ts';
import { average, Meter } from './bands.ts';

/** Маленькі краплі стоять, як стовпчики еквалайзера: ліворуч баси, праворуч високі. */
const RANGES: [number, number][] = [[35, 120], [150, 450], [450, 1400], [1400, 4500], [4500, 13000]];
export const DROPLETS = RANGES.length;
/** Відхилення від вертикалі, радіани, і розмір: басова найбільша. */
const TILT = [-0.8, -0.4, 0, 0.4, 0.8];
const SIZE = [7, 6, 5.5, 5, 4.5];

const GRAVITY = 1000;
const MIN_HEIGHT = 16;
export const MAX_HEIGHT = 50;
/** Пауза між будь-якими двома стрибками: кілька крапель, а не фонтан. */
const GAP = 0.08;
const STEP = 1 / 120;

/** Велика крапля, від якої відриваються маленькі; координати від середини вікна. */
export interface Host { x: number; y: number; hx: number; hy: number; up: 1 | -1 }
export interface Droplet { flying: boolean; x: number; y: number; vx: number; vy: number; r: number }
/** Крапля торкнулася великої: кут місця та сила, додатна — відрив, від'ємна — падіння. */
export type Poke = (angle: number, force: number) => void;

export class Spray {
  readonly drops: Droplet[] = SIZE.map((r) => ({ flying: false, x: 0, y: 0, vx: 0, vy: 0, r }));
  private readonly meters = RANGES.map(() => new Meter());
  private readonly armed = RANGES.map(() => true);
  private since = 1;

  /** Слухає спектр і запускає краплі на удари у своїх смугах. */
  listen(spectrum: Uint8Array, sampleRate: number, dt: number, host: Host, poke: Poke): void {
    this.since += dt;
    RANGES.forEach(([from, to], i) => {
      const level = this.meters[i].read(average(spectrum, sampleRate, from, to), dt);
      if (level < 0.35) this.armed[i] = true;
      if (level < 0.6 || !this.armed[i] || this.drops[i].flying || this.since < GAP) return;
      this.armed[i] = false;
      this.launch(i, level, host, poke);
    });
  }

  launch(i: number, strength: number, host: Host, poke: Poke): void {
    this.since = 0;
    const d = this.drops[i];
    const angle = host.up * (Math.PI / 2 - TILT[i]);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const edge = edgeAt(cos, sin, host.hx, host.hy) - d.r; // народжується під самою поверхнею
    const height = MIN_HEIGHT + (MAX_HEIGHT - MIN_HEIGHT) * Math.min(1, strength) + d.r * 2;
    d.flying = true;
    d.x = host.x + cos * edge;
    d.y = host.y + sin * edge;
    d.vx = cos * 22;
    d.vy = host.up * Math.sqrt(2 * GRAVITY * height);
    poke(angle, 1);
  }

  step(dt: number, host: Host, poke: Poke): void {
    for (const d of this.drops) {
      for (let left = Math.min(dt, 0.1); d.flying && left > 1e-6; left -= STEP) {
        const h = Math.min(left, STEP);
        // Легке тяжіння до великої краплі: вона могла відскочити чи розкритися.
        const out = Math.max(0, Math.abs(d.x - host.x) - host.hx * 0.7) * Math.sign(d.x - host.x);
        d.vx -= out * 60 * h;
        d.vy -= host.up * GRAVITY * h;
        d.x += d.vx * h;
        d.y += d.vy * h;
        if (d.vy * host.up > 0) continue; // ще летить угору
        const x = d.x - host.x;
        const y = d.y - host.y;
        const far = Math.hypot(x, y) || 1;
        if (far < edgeAt(x / far, y / far, host.hx, host.hy) - d.r || y * host.up < 0) {
          d.flying = false;
          poke(Math.atan2(y, x), -1);
        }
      }
    }
  }

  get still(): boolean { return this.drops.every((d) => !d.flying); }
}
