export interface SystemControls {
  play(): void;
  pause(): void;
  stop(): void;
  step(delta: 1 | -1): void;
  seek(seconds: number): void;
}

let artwork = '';

/** Медіаклавіші, віджет програвача в панелі, екран блокування: Chromium веде їх через MPRIS. */
export function connectSystem(controls: SystemControls): void {
  const on = (action: MediaSessionAction, handler: MediaSessionActionHandler) =>
    navigator.mediaSession.setActionHandler(action, handler);
  on('play', controls.play);
  on('pause', controls.pause);
  on('stop', controls.stop);
  on('nexttrack', () => controls.step(1));
  on('previoustrack', () => controls.step(-1));
  on('seekto', ({ seekTime }) => { if (seekTime !== undefined) controls.seek(seekTime); });
}

export function describeSong(title: string, artist: string, album: string, art: Blob | null): void {
  URL.revokeObjectURL(artwork);
  artwork = art ? URL.createObjectURL(art) : '';
  navigator.mediaSession.metadata = new MediaMetadata({
    title, artist, album, artwork: artwork ? [{ src: artwork }] : [],
  });
}
