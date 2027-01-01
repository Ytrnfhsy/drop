import { screen, type BrowserWindow } from 'electron';
import type { Rect } from './shape.ts';

const EVERY_MS = 25;

/**
 * Windows не вміє форми лише для миші, а звичайна форма вікна обрізала б краплю.
 * Тому стежимо за курсором: поза краплею вікно пропускає кліки, на ній — ловить.
 */
export function createPassThrough(win: BrowserWindow): (rects: Rect[], held: boolean) => void {
  let rects: Rect[] = [];
  let held = false;
  let catching: boolean | null = null;
  const look = () => {
    if (win.isDestroyed()) return clearInterval(timer);
    const { x, y } = screen.getCursorScreenPoint();
    const b = win.getBounds();
    // Поки триває жест, вікно не можна відпускати, хоч би куди заїхав курсор.
    const wanted = held || rects.some((r) => x >= b.x + r.x && x < b.x + r.x + r.width && y >= b.y + r.y && y < b.y + r.y + r.height);
    if (wanted === catching) return;
    catching = wanted;
    win.setIgnoreMouseEvents(!wanted);
    if (!wanted) win.webContents.send('left');
  };
  const timer = setInterval(look, EVERY_MS);
  return (next, holding) => { rects = next; held = holding; look(); };
}
