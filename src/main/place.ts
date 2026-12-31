import { PANEL_H, PANEL_W, RADIUS } from '../shared.ts';
import { LIMITS } from '../settings.ts';
import type { Rect } from './shape.ts';

const SNAP = 18;
const MARGIN = 6;

export interface Point { x: number; y: number }
export interface Layout {
  /** Центр краплі на екрані. */
  drop: Point;
  /** Середина вікна на екрані, вона ж середина розкритого програвача. */
  middle: Point;
}

/** Тримає відрізок із піврозміром `half` у межах екрана; за потреби прилипає до краю. */
function keep(at: number, half: number, from: number, length: number, snap: number): number {
  const low = from + MARGIN + half;
  const high = from + length - MARGIN - half;
  if (at < low + snap) return low;
  if (at > high - snap) return high;
  return Math.round(at);
}

/**
 * Розкладка за бажаним місцем краплі. Програвач розкривається вгору від неї,
 * тож середина вікна стоїть над краплею, але біля країв екрана відступає всередину.
 */
export function layoutDrop(wish: Point, area: Rect, radius = RADIUS): Layout {
  const drop = { x: keep(wish.x, radius, area.x, area.width, SNAP), y: keep(wish.y, radius, area.y, area.height, SNAP) };
  return {
    drop,
    middle: {
      x: keep(drop.x, PANEL_W / 2, area.x, area.width, 0),
      y: keep(drop.y + radius - PANEL_H / 2, PANEL_H / 2, area.y, area.height, 0),
    },
  };
}

/** Розкладка за бажаним місцем розкритого програвача; згорнеться він униз посередині. */
export function layoutPanel(wish: Point, area: Rect, radius = RADIUS): Layout {
  const middle = {
    x: keep(wish.x, PANEL_W / 2, area.x, area.width, SNAP),
    y: keep(wish.y, PANEL_H / 2, area.y, area.height, SNAP),
  };
  return { middle, drop: { x: middle.x, y: middle.y + PANEL_H / 2 - radius } };
}

const GAP = 30;
/** Місце віконця налаштувань: збоку від краплі, щоб її було видно, поки вона міняється. */
export function placeBeside(drop: Point, area: Rect): Point {
  const reach = RADIUS * LIMITS.size[1] + GAP;
  const left = drop.x - reach - PANEL_W;
  return {
    x: Math.round(left >= area.x + MARGIN ? left : drop.x + reach),
    y: keep(drop.y + RADIUS - PANEL_H / 2, PANEL_H / 2, area.y, area.height, 0) - PANEL_H / 2,
  };
}
