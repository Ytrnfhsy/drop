import type { Look } from '../shared.ts';
import { accentOf, backdropOf } from './palette.ts';

let artUrl = '';

/** Одягає віконце в барви теперішньої пісні. */
export function wear(root: HTMLElement, { art, tones }: Look): void {
  URL.revokeObjectURL(artUrl);
  artUrl = art ? URL.createObjectURL(new Blob([art])) : '';
  root.style.setProperty('--accent', accentOf(tones));
  root.querySelector<HTMLElement>('.art')!.style.background = backdropOf(tones, artUrl);
}
