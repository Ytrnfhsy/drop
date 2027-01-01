import type { BrowserWindow } from 'electron';
import type { Rect } from './shape.ts';

const SHAPE_INPUT = 2;
const SHAPE_SET = 0;
const UNSORTED = 0;

/**
 * Каже X11, де вікно ловить мишу; решта пропускає кліки до вікон під ним.
 * `BrowserWindow.setShape` міняє ще й видиму форму, і щоразу, коли та росте,
 * вікно на кадр зникає з екрана. Форма лише для миші зображення не торкається.
 * Повертає null, якщо системні бібліотеки недоступні.
 */
export function createInputShape(): ((win: BrowserWindow, rects: Rect[], scale: number) => void) | null {
  if (process.platform !== 'linux') return null;
  try {
    const koffi = require('koffi') as typeof import('koffi'); // потрібна лише тут
    const x11 = koffi.load('libX11.so.6');
    const xext = koffi.load('libXext.so.6');
    koffi.struct('XRectangle', { x: 'short', y: 'short', width: 'ushort', height: 'ushort' });
    const open = x11.func('void *XOpenDisplay(const char *name)');
    const flush = x11.func('int XFlush(void *display)');
    const combine = xext.func('void XShapeCombineRectangles(void *display, ulong window, int kind, int x, int y, XRectangle *rects, int count, int op, int ordering)');
    const display = open(null);
    if (!display) return null;
    return (win, rects, scale) => {
      const scaled = rects.map((r) => {
        const x = Math.floor(r.x * scale);
        const y = Math.floor(r.y * scale);
        return { x, y, width: Math.ceil((r.x + r.width) * scale) - x, height: Math.ceil((r.y + r.height) * scale) - y };
      });
      const id = win.getNativeWindowHandle().readUInt32LE(0);
      combine(display, id, SHAPE_INPUT, 0, 0, scaled, scaled.length, SHAPE_SET, UNSORTED);
      flush(display);
    };
  } catch (e) {
    console.error('Форма для миші недоступна, беру звичайну форму вікна:', e);
    return null;
  }
}
