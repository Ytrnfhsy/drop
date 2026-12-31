import { edgeAt, MAX_SWELL } from '../shared.ts';
import type { Levels } from './bands.ts';

export const NODES = 64;
const STEP = 1 / 120;
const STIFFNESS = 620;
const TENSION = 1500;
const DAMPING = 21;
const LIMIT = 0.36;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Плавний горб навколо напрямку `at`; кути ростуть за годинниковою, вниз — π/2. */
const lobe = (a: number, at: number, width: number) => Math.exp(-((wrap(a - at) / width) ** 2));

const ANGLES = Array.from({ length: NODES }, (_, i) => (i / NODES) * Math.PI * 2);
const DOWN = ANGLES.map((a) => lobe(a, Math.PI / 2, 0.85));
const LEFT = ANGLES.map((a) => lobe(a, Math.PI, 0.6));
const RIGHT = ANGLES.map((a) => lobe(a, 0, 0.6));
const UP = ANGLES.map((a) => lobe(a, -Math.PI / 2, 0.9));

/** Пружна поверхня краплі: кожна точка тягнеться до кола та до сусідів. */
export class Contour {
  /** Відхилення від кола в частках радіуса. */
  readonly offset = new Float32Array(NODES);
  private readonly speed = new Float32Array(NODES);
  private time = 0;
  private rest = 0;

  step(dt: number, l: Levels): void {
    this.rest += Math.min(dt, 0.1); // після довгої паузи не надолужуємо
    while (this.rest >= STEP) {
      this.rest -= STEP;
      this.tick(l);
    }
  }

  /** Чи поверхня вже заспокоїлась, тобто малювати далі нема чого. */
  get still(): boolean {
    return this.offset.every((o) => Math.abs(o) < 0.002) && this.speed.every((v) => Math.abs(v) < 0.01);
  }

  /** Поштовх у місці відриву чи падіння маленької краплі. */
  poke(angle: number, force: number): void {
    for (let i = 0; i < NODES; i++) this.speed[i] += 2.4 * force * lobe(ANGLES[i], angle, 0.22);
  }

  private tick(l: Levels): void {
    this.time += STEP;
    const { offset, speed } = this;
    const pull = new Float32Array(NODES);
    let mean = 0;
    // Сильні удари м'яко впираються в межу, а форма горба лишається округлою.
    const soft = (v: number) => LIMIT * Math.tanh(v / LIMIT);
    const bass = soft(1.1 * l.bass), left = soft(l.lowMid), right = soft(l.highMid), high = soft(0.6 * l.high);
    for (let i = 0; i < NODES; i++) {
      const ripple = Math.cos(ANGLES[i] * 9 + this.time * 11);
      pull[i] = bass * DOWN[i] + left * LEFT[i] + right * RIGHT[i] + high * UP[i] * (0.5 + 0.7 * ripple);
      mean += pull[i] / NODES;
    }
    for (let i = 0; i < NODES; i++) {
      const near = (offset[(i + 1) % NODES] + offset[(i + NODES - 1) % NODES]) / 2 - offset[i];
      // Випнулось в один бік — трохи стислось з інших: води більше не стає.
      const force = STIFFNESS * (pull[i] - mean * 0.6 - offset[i]) + TENSION * near - DAMPING * speed[i];
      speed[i] += force * STEP;
    }
    for (let i = 0; i < NODES; i++) {
      const next = offset[i] + speed[i] * STEP;
      offset[i] = Math.max(-MAX_SWELL, Math.min(MAX_SWELL, next));
      if (offset[i] !== next) speed[i] = 0;
    }
  }

  /**
   * Повна форма: музика, розтяг удару та потягування за мишею.
   * `pull` — довжина витягнутого «носика» в частках піввисоти.
   */
  outline(stretch: number, angle: number, pull: number): Float32Array {
    return this.offset.map((o, i) => {
      const nose = pull * (1.12 * lobe(ANGLES[i], angle, 0.52) - 0.12);
      return Math.max(-0.45, o - stretch * Math.cos(2 * ANGLES[i]) + nose);
    });
  }
}

/** Відхилення контуру в напрямку `angle`, частка піввисоти. */
export const outlineAt = (outline: Float32Array, angle: number): number =>
  outline[Math.round(((angle / (Math.PI * 2) + 1) % 1) * NODES) % NODES];

/** Чи лежить точка (відносно центра краплі) всередині контуру. */
export function contains(outline: Float32Array, x: number, y: number, hx: number, hy: number, unit = hy): boolean {
  const d = Math.hypot(x, y);
  return d === 0 || d <= edgeAt(x / d, y / d, hx, hy) + unit * outlineAt(outline, Math.atan2(y, x));
}
