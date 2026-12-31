import { cleanSettings, DEFAULTS, LIMITS, type Settings } from '../settings.ts';
import type { Bridge } from '../shared.ts';

const nx = (window as unknown as { nx: Bridge }).nx;
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const SLIDERS = Object.keys(LIMITS) as (keyof typeof LIMITS)[];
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
  $('resume').checked = next.resume;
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
$('resume').onchange = () => change({ resume: $('resume').checked });
$('pinned').onchange = () => nx.setPinned($('pinned').checked);
$('reset').onclick = () => { change(DEFAULTS); nx.setPinned(true); };
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });

nx.onSettings(show);
nx.onPinned((pinned) => { $('pinned').checked = pinned; });
nx.settingsReady();
