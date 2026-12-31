import { cleanSettings, DEFAULTS, LIMITS, type Settings } from '../settings.ts';
import type { Bridge } from '../shared.ts';
import { accentOf, backdropOf } from './palette.ts';

const nx = (window as unknown as { nx: Bridge }).nx;
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const SLIDERS = Object.keys(LIMITS) as (keyof typeof LIMITS)[];
const root = document.querySelector<HTMLElement>('.player')!;
const press = (id: string, on: boolean) => $(id).setAttribute('aria-pressed', String(on));
let now: Settings = DEFAULTS;

function show(next: Settings): void {
  now = next;
  for (const key of SLIDERS) {
    const input = $(key);
    const [low, high] = LIMITS[key];
    input.value = String(next[key]);
    input.style.setProperty('--at', `${((next[key] - low) / (high - low)) * 100}%`);
    const text = key === 'jumps' && next[key] === 0 ? 'вимкнено' : `${Math.round(next[key] * 100)}%`;
    document.querySelector(`output[for=${key}]`)!.textContent = text;
    input.setAttribute('aria-valuetext', text);
  }
  press('resume', next.resume);
}

function change(part: Partial<Settings>): void {
  show(cleanSettings({ ...now, ...part }));
  nx.changeSettings(now);
}

for (const key of SLIDERS) {
  const input = $(key);
  [input.min, input.max] = LIMITS[key].map(String);
  input.oninput = () => change({ [key]: Number(input.value) });
}
$('resume').onclick = () => change({ resume: !now.resume });
$('pinned').onclick = () => nx.setPinned($('pinned').getAttribute('aria-pressed') !== 'true');
$('reset').onclick = () => { change(DEFAULTS); nx.setPinned(true); };

if (location.hash === '#left') root.style.setProperty('--from', '0%');

function close(): void {
  root.classList.add('out');
  setTimeout(() => window.close(), 160);
}
$('close').onclick = close;
addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

let artUrl = '';
nx.onLook(({ art, tones }) => {
  URL.revokeObjectURL(artUrl);
  artUrl = art ? URL.createObjectURL(new Blob([art])) : '';
  root.style.setProperty('--accent', accentOf(tones));
  root.querySelector<HTMLElement>('.art')!.style.background = backdropOf(tones, artUrl);
});
nx.onSettings(show);
nx.onPinned((pinned) => press('pinned', pinned));
nx.settingsReady();
