export interface Rect { x: number; y: number; width: number; height: number }

/** Коло з рядків-прямокутників: саме так X11 описує форму вікна. */
export function circleRects(size: number, radius: number): Rect[] {
  const c = size / 2;
  const r = Math.min(radius, c);
  const rects: Rect[] = [];
  for (let y = Math.floor(c - r); y < Math.ceil(c + r); y++) {
    const dy = y + 0.5 - c;
    const half = Math.sqrt(Math.max(0, r * r - dy * dy));
    const x = Math.floor(c - half);
    const width = Math.ceil(c + half) - x;
    if (width > 0) rects.push({ x, y, width, height: 1 });
  }
  return rects;
}
