import type { Direction } from './gesture.ts';

const PATHS: Record<Direction | 'move', string> = {
  next: 'M8 7l9 8-9 8zM22 7v16',
  previous: 'M22 7l-9 8 9 8zM8 7v16',
  stop: 'M9 9h12v12H9z',
  expand: 'M8 13V8h5M22 17v5h-5M8 8l5 5M22 22l-5-5',
  move: 'M15 5v20M5 15h20M12 8l3-3 3 3M12 22l3 3 3-3M8 12l-3 3 3 3M22 12l3 3-3 3',
};
export type Sign = Direction | 'move' | number;

/** Значок посеред краплі: майбутня дія, пересування або гучність у відсотках. */
export function createSign(root: HTMLElement): (sign: Sign | null, opacity: number, x: number, y: number, scale: number) => void {
  let shown: Sign | null = null;
  let clear = false;
  return (sign, opacity, x, y, scale) => {
    if (sign !== null && sign !== shown) {
      shown = sign;
      root.innerHTML = typeof sign === 'number'
        ? `<b>${sign}%</b>` : `<svg viewBox="0 0 30 30"><path d="${PATHS[sign]}"/></svg>`;
    }
    const hidden = sign === null || opacity < 0.004;
    if (hidden && clear) return;
    clear = hidden;
    root.style.visibility = hidden ? 'hidden' : 'visible';
    root.style.opacity = String(hidden ? 0 : opacity);
    root.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  };
}
