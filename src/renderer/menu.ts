import type { Bridge, MenuPick, UpdateState } from '../shared.ts';
import { wear } from './look.ts';

const nx = (window as unknown as { nx: Bridge }).nx;
const root = document.querySelector<HTMLElement>('.player')!;
const items = [...root.querySelectorAll<HTMLButtonElement>('[data-pick]')];
const item = (pick: MenuPick) => items.find((i) => i.dataset.pick === pick)!;

const reveal = () => { if (!document.hidden) root.classList.add('open'); };
document.addEventListener('visibilitychange', reveal);

function showUpdate(update: UpdateState | null): void {
  const row = item('update');
  row.hidden = !update;
  if (!update) return;
  row.disabled = update.stage !== 'found';
  row.querySelector('span')!.textContent = update.stage === 'found' ? `Оновити до ${update.version}`
    : update.stage === 'loading' ? `Завантажую… ${update.percent}%` : 'Встановлюю…';
  row.style.setProperty('--done', `${update.stage === 'loading' ? update.percent : 0}%`);
}
nx.onUpdate(showUpdate);

nx.onLook((look) => wear(root, look));
nx.onMenu(({ loaded, playing, pinned, from, update }) => {
  const toggle = item('toggle');
  toggle.disabled = !loaded;
  toggle.querySelector('span')!.textContent = playing ? 'Пауза' : 'Грати';
  toggle.querySelector('path')!.setAttribute('d', playing ? 'M7 5h3v14H7zM14 5h3v14h-3z' : 'M8 5l11 7-11 7z');
  showUpdate(update);
  item('pin').setAttribute('aria-checked', String(pinned));
  root.style.setProperty('--from', from);
  root.classList.remove('open');
  (document.activeElement as HTMLElement | null)?.blur();
  void root.offsetWidth; // щоб поява програлась і вдруге
  reveal();
  nx.menuReady();
});

for (const i of items) {
  i.onclick = () => nx.pick(i.dataset.pick as MenuPick);
  i.onpointermove = () => i.focus(); // один підсвічений рядок і для миші, і для клавіш
  i.onpointerleave = () => i.blur();
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return nx.pick(null);
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const live = items.filter((i) => !i.disabled && !i.hidden);
  const at = live.indexOf(document.activeElement as HTMLButtonElement);
  live[at < 0 ? (step > 0 ? 0 : live.length - 1) : (at + step + live.length) % live.length].focus();
});
nx.pageReady();
