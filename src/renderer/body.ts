import type { Levels } from './bands.ts';

const STEP = 1 / 120;

export class Spring {
  value: number;
  speed = 0;
  goal: number;
  private readonly stiffness: number;
  private readonly damping: number;

  constructor(value: number, stiffness: number, damping: number) {
    this.value = this.goal = value;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  /** Дрібні кроки тримають пружину стійкою навіть після пропущених кадрів. */
  step(dt: number): void {
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= STEP) {
      const h = Math.min(left, STEP);
      this.speed += ((this.goal - this.value) * this.stiffness - this.speed * this.damping) * h;
      this.value += this.speed * h;
    }
  }

  still(tolerance: number): boolean {
    return Math.abs(this.goal - this.value) < tolerance && Math.abs(this.speed) < tolerance * 10;
  }
}

/** Рух краплі як цілого: на удар вона підстрибує, хилиться в бік і сплющується. */
export class Body {
  readonly x = new Spring(0, 210, 13);
  readonly y = new Spring(0, 260, 15);
  /** Більше нуля — витягнута вгору, менше — сплющена. */
  readonly stretch = new Spring(0, 330, 13);
  readonly size = new Spring(1, 300, 20);
  private side = 1;

  hit(strength: number): void {
    this.y.speed -= 190 * strength;
    this.x.speed += 105 * strength * this.side;
    this.stretch.speed += 3.1 * strength;
    this.side = -this.side;
  }

  step(dt: number, l: Levels): void {
    this.size.goal = 1 + 0.09 * l.bass;
    for (const s of [this.x, this.y, this.stretch, this.size]) s.step(dt);
  }

  get still(): boolean {
    return this.x.still(0.05) && this.y.still(0.05) && this.stretch.still(0.002) && this.size.still(0.002);
  }
}
