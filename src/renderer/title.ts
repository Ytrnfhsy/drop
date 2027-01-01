/** Пікселів за секунду: устигаєш прочитати, не чекаючи надто довго. */
const SPEED = 34;

/** Назва пісні всередині розкритої краплі; довга їде біжучим рядком. */
export function createTitle(root: HTMLElement) {
  let visible = false;
  let clear = false;
  return {
    set(text: string): void {
      const first = document.createElement('span');
      first.textContent = text;
      root.className = visible ? 'run' : '';
      root.replaceChildren(first);
      if (first.offsetWidth <= root.clientWidth) return;
      // Друга копія йде слідом, тому рядок не має ні кінця, ні стрибка.
      root.classList.add('long');
      root.append(first.cloneNode(true));
      root.style.setProperty('--time', `${(first.offsetWidth / SPEED / 0.85).toFixed(2)}s`);
    },
    draw(opacity: number, x: number, y: number, scale: number): void {
      if (opacity < 0.004) { // невидимий рядок не чіпаємо, інакше його однаково перемальовують
        if (clear) return;
        opacity = 0;
      }
      clear = opacity === 0;
      root.style.visibility = clear ? 'hidden' : 'visible';
      root.style.opacity = String(opacity);
      root.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
      if (visible === opacity > 0.02) return;
      visible = !visible;
      root.classList.toggle('run', visible); // щоразу з початку назви
    },
  };
}
