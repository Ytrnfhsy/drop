import type { Rect } from './shape.ts';

const SNAP = 18;
const MARGIN = 6;

/**
 * Місце вікна, за якого крапля лишається на екрані й прилипає до краю.
 * Саме вікно більше за краплю, тому його прозорі поля можуть виходити за екран.
 */
export function place(x: number, y: number, w: number, h: number, radius: number, area: Rect): { x: number; y: number } {
  const axis = (at: number, size: number, from: number, length: number) => {
    const low = from + MARGIN + radius - size / 2;
    const high = from + length - MARGIN - radius - size / 2;
    if (at < low + SNAP) return low;
    if (at > high - SNAP) return high;
    return at;
  };
  return { x: Math.round(axis(x, w, area.x, area.width)), y: Math.round(axis(y, h, area.y, area.height)) };
}
