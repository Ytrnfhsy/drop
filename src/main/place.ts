import { OPEN_X, PANEL_H, PANEL_W, RADIUS, SETTINGS_H, WINDOW_H, WINDOW_W } from '../shared.ts';
import type { Rect } from './shape.ts';

const SNAP = 18;

export interface Point { x: number; y: number }
export interface Layout {
  /** Центр краплі на екрані. */
  drop: Point;
  /** Середина розкритого програвача на екрані. */
  panel: Point;
  /** Середина самого вікна з прозорими полями. */
  window: Point;
}

/** Тримає відрізок із піврозміром `half` у межах екрана; за потреби прилипає до краю. */
function keep(at: number, half: number, from: number, length: number, snap: number, margin = 0): number {
  const low = from + margin + half;
  const high = from + length - margin - half;
  if (at < low + snap) return Math.round(low);
  if (at > high - snap) return Math.round(high);
  return Math.round(at);
}

/** Крапля на ударі роздувається, тож до краю екрана їй треба трохи місця. */
const breath = (radius: number) => radius * 0.4;

/**
 * Багато робочих столів не пускають вікно за край екрана, і прозорі поля не давали б
 * програвачу до нього дійти. Тому вікно завжди в межах екрана, а міняється місце в ньому.
 */
function windowFor(panel: Point, area: Rect): Point {
  return {
    x: keep(panel.x, WINDOW_W / 2, area.x, area.width, 0),
    y: keep(panel.y, WINDOW_H / 2, area.y, area.height, 0),
  };
}

/**
 * Розкладка за бажаним місцем краплі. Програвач розкривається вгору від неї,
 * але біля країв екрана відступає всередину.
 */
export function layoutDrop(wish: Point, area: Rect, radius = RADIUS): Layout {
  const drop = {
    x: keep(wish.x, radius, area.x, area.width, SNAP, breath(radius)),
    y: keep(wish.y, radius, area.y, area.height, SNAP, breath(radius)),
  };
  const panel = {
    x: keep(drop.x, PANEL_W / 2, area.x, area.width, 0),
    y: keep(drop.y + radius - PANEL_H / 2, PANEL_H / 2, area.y, area.height, 0),
  };
  return { drop, panel, window: windowFor(panel, area) };
}

/** Розкладка за бажаним місцем розкритого програвача; згорнеться він униз посередині. */
export function layoutPanel(wish: Point, area: Rect, radius = RADIUS): Layout {
  const panel = {
    x: keep(wish.x, PANEL_W / 2, area.x, area.width, SNAP),
    y: keep(wish.y, PANEL_H / 2, area.y, area.height, SNAP),
  };
  const y = keep(panel.y + PANEL_H / 2 - radius, radius, area.y, area.height, 0, breath(radius));
  return { panel, drop: { x: panel.x, y }, window: windowFor(panel, area) };
}

/** Місце віконця налаштувань: збоку від краплі, так щоб і розкрита під курсором крапля його не торкалась. */
export function placeBeside(drop: Point, area: Rect, size = 1): Point {
  const half = OPEN_X * size + 16;
  // Біля краю екрана крапля розкривається всередину, тож з того боку займає більше.
  const toLeft = half + Math.max(0, half - (area.x + area.width - drop.x));
  const toRight = half + Math.max(0, half - (drop.x - area.x));
  const left = drop.x - toLeft - PANEL_W;
  return {
    x: Math.round(left >= area.x ? left : drop.x + toRight),
    y: keep(drop.y + RADIUS - SETTINGS_H / 2, SETTINGS_H / 2, area.y, area.height, 0) - SETTINGS_H / 2,
  };
}

/** Меню під курсором; біля країв екрана розкривається в інший бік. */
export function placeAt(cursor: Point, size: { width: number; height: number }, area: Rect): Point & { from: string } {
  const right = cursor.x + size.width <= area.x + area.width;
  const down = cursor.y + size.height <= area.y + area.height;
  return {
    x: Math.max(area.x, right ? cursor.x : cursor.x - size.width),
    y: Math.max(area.y, down ? cursor.y : cursor.y - size.height),
    from: `${right ? 'left' : 'right'} ${down ? 'top' : 'bottom'}`,
  };
}
