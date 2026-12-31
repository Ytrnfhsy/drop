import { edgeAt, PANEL_CORNER, type QueueInfo } from '../shared.ts';
import type { Rgb } from './palette.ts';

export interface Controls {
  toggle(): void;
  stop(): void;
  step(delta: 1 | -1): void;
  seek(seconds: number): void;
  volume(value: number): void;
  jump(index: number): void;
  pin(pinned: boolean): void;
  collapse(): void;
  settings(): void;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PLAY = 'M8 5l11 7-11 7z';
const PAUSE = 'M7 5h3v14H7zM14 5h3v14h-3z';
const css = (c: Rgb, k = 1) => `rgb(${c.map((v) => Math.round(v * k * 255)).join(' ')})`;

function clock(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0:00';
  const s = Math.floor(seconds);
  const mm = Math.floor(s / 60) % 60;
  const tail = String(s % 60).padStart(2, '0');
  return s < 3600 ? `${mm}:${tail}` : `${Math.floor(s / 3600)}:${String(mm).padStart(2, '0')}:${tail}`;
}

/** Відстань від центра до краю прямокутника із заокругленими кутами в напрямку (cos, sin). */
function roundedAt(cos: number, sin: number, hx: number, hy: number, corner: number): number {
  const c = Math.max(1e-6, Math.abs(cos));
  const s = Math.max(1e-6, Math.abs(sin));
  const [qx, qy] = [hx - corner, hy - corner];
  if ((hx / c) * s <= qy) return hx / c;
  if ((hy / s) * c <= qx) return hy / s;
  const b = c * qx + s * qy;
  return b + Math.sqrt(Math.max(0, b * b - (qx * qx + qy * qy - corner * corner)));
}

/** Велике вікно: обкладинка на все тло, круглі кнопки, список пісень. */
export function createPanel(controls: Controls) {
  const root = $('panel');
  const seek = $<HTMLInputElement>('seek');
  const volume = $<HTMLInputElement>('volume');
  const list = $('list');
  const songs = $('songs');
  const pin = $('pin');
  const arts = [...root.querySelectorAll<HTMLElement>('.art')];
  let shown = 0;
  let artUrl = '';
  let seeking = false;

  const fill = (input: HTMLInputElement) =>
    input.style.setProperty('--at', `${(Number(input.value) / (Number(input.max) || 1)) * 100}%`);

  $('play').onclick = controls.toggle;
  $('stop').onclick = controls.stop;
  $('previous').onclick = () => controls.step(-1);
  $('next').onclick = () => controls.step(1);
  $('collapse').onclick = controls.collapse;
  $('settings').onclick = controls.settings;
  pin.onclick = () => controls.pin(pin.getAttribute('aria-pressed') !== 'true');
  seek.oninput = () => { seeking = true; fill(seek); $('now').textContent = clock(Number(seek.value)); };
  seek.onchange = () => { seeking = false; controls.seek(Number(seek.value)); };
  volume.oninput = () => controls.volume(Number(volume.value));

  function showList(open: boolean): void {
    list.hidden = !open;
    songs.setAttribute('aria-expanded', String(open));
    if (open) list.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'center' });
  }
  songs.onclick = () => showList(!!list.hidden);
  list.onclick = (e) => {
    const row = (e.target as Element).closest('button');
    if (row) controls.jump(Number(row.dataset.index));
  };

  return {
    root,
    list,
    get listOpen() { return !list.hidden; },
    closeList: () => showList(false),

    setTrack(name: string, artist: string, art: Blob | null, tones: Rgb[]): void {
      $('name').textContent = name;
      $('artist').textContent = artist;
      // Освітлений, щоб і на темних обкладинках читалося.
      root.style.setProperty('--accent', `color-mix(in srgb, ${css(tones[0])} 60%, white)`);
      const old = artUrl;
      artUrl = art ? URL.createObjectURL(art) : '';
      shown = 1 - shown;
      // Без обкладинки тло складається з кольорів самої краплі.
      arts[shown].style.background = art
        ? `center/cover url("${artUrl}")`
        : `radial-gradient(circle at 25% 20%,${css(tones[2])},transparent 60%),linear-gradient(160deg,${css(tones[0])},${css(tones[1], 0.7)})`;
      arts.forEach((a, i) => a.classList.toggle('on', i === shown));
      if (old) setTimeout(() => URL.revokeObjectURL(old), 800); // дочекатися переходу
    },
    setPlaying(playing: boolean): void {
      $('play').setAttribute('aria-label', playing ? 'Пауза' : 'Грати');
      $('play').querySelector('path')!.setAttribute('d', playing ? PAUSE : PLAY);
    },
    setTime(now: number, total: number): void {
      seek.disabled = !(total > 0) || !Number.isFinite(total);
      if (seeking) return;
      seek.max = String(seek.disabled ? 1 : total);
      seek.value = String(seek.disabled ? 0 : now);
      seek.setAttribute('aria-valuetext', `${clock(now)} з ${clock(total)}`);
      fill(seek);
      $('now').textContent = clock(now);
      $('total').textContent = clock(total);
    },
    setVolume(value: number): void { volume.value = String(value); fill(volume); },
    setPinned(value: boolean): void { pin.setAttribute('aria-pressed', String(value)); },
    setQueue({ names, at }: QueueInfo): void {
      const same = list.childElementCount === names.length
        && names.every((n, i) => list.children[i].firstElementChild!.textContent === n);
      if (!same) {
        list.replaceChildren(...names.map((n, i) => {
          const row = document.createElement('li');
          const button = document.createElement('button');
          button.textContent = n;
          button.dataset.index = String(i);
          row.append(button);
          return row;
        }));
      }
      list.querySelector('[aria-current]')?.removeAttribute('aria-current');
      const current = list.children[at]?.firstElementChild;
      current?.setAttribute('aria-current', 'true');
      if (!list.hidden) current?.scrollIntoView({ block: 'nearest' });
    },
    setActive(active: boolean): void {
      root.inert = !active;
      if (!active) showList(false);
    },
    hide(): void { root.style.opacity = '0'; },
    setBeat(scale: number): void { root.style.setProperty('--beat', scale.toFixed(3)); },

    /** Обрізає вікно тим самим водяним контуром, що й у краплі. */
    draw(opacity: number, x: number, y: number, hx: number, hy: number, round: number, done: number, wobble: (angle: number) => number): void {
      root.style.opacity = String(opacity);
      root.style.transform = `translate(${x}px,${y}px)`;
      if (opacity <= 0) return;
      const { offsetWidth: width, offsetHeight: height } = root;
      const points: string[] = [];
      const n = 300;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const [cos, sin] = [Math.cos(a), Math.sin(a)];
        const liquid = edgeAt(cos, sin, hx, hy, round);
        const r = liquid + (roundedAt(cos, sin, hx, hy, PANEL_CORNER) - liquid) * done + wobble(a);
        points.push(`${(width / 2 + cos * r).toFixed(1)}px ${(height / 2 + sin * r).toFixed(1)}px`);
      }
      root.style.clipPath = `polygon(${points.join()})`;
    },
  };
}
