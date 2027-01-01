import { edgeAt, type Reach } from '../shared.ts';

export interface Rect { x: number; y: number; width: number; height: number }

/** Контур краплі з рядків-прямокутників: саме так X11 описує форму вікна. */
export function dropRects(w: number, h: number, { hx, hy, x: dx, y: dy, columns, round }: Omit<Reach, 'held'>): Rect[] {
  const cx = w / 2 + dx;
  const cy = h / 2 + dy;
  // Без цих смуг маленькі краплі були б обрізані формою вікна.
  const rects: Rect[] = columns.map((c) => {
    const x = Math.max(0, Math.floor(w / 2 + c.x));
    const y = Math.max(0, Math.floor(h / 2 + c.y));
    return { x, y, width: Math.min(w, Math.ceil(w / 2 + c.x + c.width)) - x, height: Math.min(h, Math.ceil(h / 2 + c.y + c.height)) - y };
  }).filter((r) => r.width > 0 && r.height > 0);
  for (let y = Math.max(0, Math.floor(cy - hy)); y < Math.min(h, Math.ceil(cy + hy)); y++) {
    const half = halfWidth(y + 0.5 - cy, hx, hy, round);
    const x = Math.max(0, Math.floor(cx - half));
    const width = Math.min(w, Math.ceil(cx + half)) - x;
    if (half > 0 && width > 0) rects.push({ x, y, width, height: 1 });
  }
  return rects;
}

/** Півширина контуру на висоті `dy`: шукаємо поділом навпіл. */
function halfWidth(dy: number, hx: number, hy: number, round?: number): number {
  let low = 0;
  let high = hx;
  if (Math.abs(dy) >= hy) return 0;
  for (let i = 0; i < 12; i++) {
    const x = (low + high) / 2;
    const d = Math.hypot(x, dy) || 1;
    if (d < edgeAt(x / d, dy / d, hx, hy, round)) low = x; else high = x;
  }
  return high;
}
