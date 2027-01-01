export type Action = 'next' | 'previous' | 'stop' | 'expand' | 'toggle';
export type Direction = Exclude<Action, 'toggle'>;

/** Менший рух — це ще клік. */
export const SLOP = 6;
/** Довжина потягування, після якої жест спрацює. */
export const THRESHOLD = 46;
/** Скільки тримати натиск, щоб крапля відлипла. */
export const HOLD_MS = 300;
/** Рука тремтить і починає тягнути трохи зарано: такий зсув за час утримання ще не жест. */
export const HOLD_SLOP = 16;
/** Майже діагональний рух нічого не означає: краще не вгадувати. */
const CLEAR_AXIS = 1.25;

type Phase = 'idle' | 'pressed' | 'pulling' | 'moving';

/** Розрізняє клік, потягування в чотири боки та пересування. */
export class Gesture {
  phase: Phase = 'idle';
  dx = 0;
  dy = 0;
  private x = 0;
  private y = 0;

  press(x: number, y: number): void {
    this.phase = 'pressed';
    this.x = x;
    this.y = y;
    this.dx = this.dy = 0;
  }

  move(x: number, y: number): void {
    if (this.phase === 'idle') return;
    this.dx = x - this.x;
    this.dy = y - this.y;
    if (this.phase === 'pressed' && Math.hypot(this.dx, this.dy) > SLOP) this.phase = 'pulling';
  }

  /** Час утримання вийшов. Повертає true, якщо крапля відлипла. */
  hold(): boolean {
    if (this.phase === 'idle' || this.phase === 'moving' || Math.hypot(this.dx, this.dy) > HOLD_SLOP) return false;
    this.phase = 'moving';
    return true;
  }

  /** Від 0 до 1: наскільки близько жест до спрацювання. */
  get progress(): number {
    return this.phase === 'pulling' ? Math.min(1, Math.hypot(this.dx, this.dy) / THRESHOLD) : 0;
  }

  get direction(): Direction | null {
    if (this.phase !== 'pulling') return null;
    const ax = Math.abs(this.dx);
    const ay = Math.abs(this.dy);
    if (ax > ay * CLEAR_AXIS) return this.dx > 0 ? 'next' : 'previous';
    if (ay > ax * CLEAR_AXIS) return this.dy > 0 ? 'stop' : 'expand';
    return null;
  }

  release(): Action | null {
    const action = this.phase === 'pressed' ? 'toggle' : this.progress >= 1 ? this.direction : null;
    this.cancel();
    return action;
  }

  cancel(): void {
    this.phase = 'idle';
    this.dx = this.dy = 0;
  }
}
