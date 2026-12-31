import { edgeAt } from '../shared.ts';
import type { Hit } from './rhythm.ts';

/** Маленькі краплі стоять, як стовпчики еквалайзера: ліворуч баси, праворуч високі. */
export const DROPLETS = 5;
/** Відхилення від вертикалі, радіани, і розмір: басова найбільша. */
const TILT = [-1.04, -0.5, 0, 0.48, 0.96];
const SIZE = [7, 6, 5.5, 5, 4.5];

/** Політ коротший за проміжок між ударами, тож крапля встигає на кожен такт. */
const GRAVITY = 2400;
/** Найвищий відрив від поверхні, пікселі. */
export const MAX_HEIGHT = 26;
/** Смуга долучається до удару, якщо має в ньому хоча б таку частку. */
const SHARE = 0.4;
const STEP = 1 / 120;

/** Велика крапля, від якої відриваються маленькі; координати від середини вікна. */
export interface Host { x: number; y: number; hx: number; hy: number; up: 1 | -1 }
export interface Droplet { flying: boolean; x: number; y: number; vx: number; vy: number; r: number }
/** Крапля торкнулася великої: кут місця та сила, додатна — відрив, від'ємна — падіння. */
export type Poke = (angle: number, force: number) => void;

export class Spray {
  readonly drops: Droplet[] = SIZE.map((r) => ({ flying: false, x: 0, y: 0, vx: 0, vy: 0, r }));

  /** Усі смуги, що звучать в ударі, підстрибують одночасно. */
  hit({ strength, bands }: Hit, host: Host, poke: Poke): void {
    bands.forEach((share, i) => {
      if (share >= SHARE && !this.drops[i].flying) this.launch(i, strength * (0.6 + 0.4 * share), host, poke);
    });
  }

  launch(i: number, strength: number, host: Host, poke: Poke): void {
    const d = this.drops[i];
    const angle = host.up * (Math.PI / 2 - TILT[i]);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const edge = edgeAt(cos, sin, host.hx, host.hy) - d.r; // народжується під самою поверхнею
    // Слабкий удар лише випинає горбик: на відрив від поверхні не вистачає розгону.
    const force = Math.min(1, strength);
    const height = (MAX_HEIGHT + d.r * 2) * force;
    d.flying = true;
    d.x = host.x + cos * edge;
    d.y = host.y + sin * edge;
    d.vx = cos * 48; // трохи розлітаються, щоб не злипатися
    d.vy = host.up * Math.sqrt(2 * GRAVITY * height);
    poke(angle, force);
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
          poke(Math.atan2(y, x), -Math.min(1, Math.abs(d.vy) / 400));
        }
      }
    }
  }

  get still(): boolean { return this.drops.every((d) => !d.flying); }
}
