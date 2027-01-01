/** Ручне перемикання не чекає: лише згладжує стик. */
export const QUICK_FADE = 0.6;
/** Запас, щоб наступна пісня встигла прочитатися до початку переходу. */
const LEAD = 0.35;
const STEPS = 32;

/** Довжина переходу; коротку пісню він не має з'їсти. */
export const fadeFor = (wanted: number, duration: number) =>
  (Number.isFinite(duration) ? Math.min(wanted, duration / 4) : 0);

/** Чи час уже кликати наступну пісню. */
export const nearEnd = (at: number, duration: number, wanted: number) => {
  const fade = fadeFor(wanted, duration);
  return fade > 0 && duration - at <= fade + LEAD;
};

/** Криві рівної потужності: посеред переходу гучність не провалюється. */
export const fadeCurve = (from: number, rising: boolean) => Float32Array.from({ length: STEPS + 1 }, (_, i) => {
  const a = (i / STEPS) * (Math.PI / 2);
  return rising ? from + (1 - from) * Math.sin(a) : from * Math.cos(a);
});

interface Deck { audio: HTMLAudioElement; gain: GainNode }

/** Дві деки: на одній грає пісня, на другій догасає попередня. */
export class Decks {
  private decks: [Deck, Deck];
  private at = 0;
  private timer = 0;
  private context: AudioContext;

  constructor(context: AudioContext, target: AudioNode) {
    this.context = context;
    const create = (): Deck => {
      const audio = new Audio();
      const gain = context.createGain();
      context.createMediaElementSource(audio).connect(gain).connect(target);
      return { audio, gain };
    };
    this.decks = [create(), create()];
    for (const d of this.decks) d.audio.addEventListener('ended', () => { if (d !== this.now) this.clear(d); });
  }

  private get now(): Deck { return this.decks[this.at]; }
  private get other(): Deck { return this.decks[1 - this.at]; }
  /** Теперішня пісня. */
  get audio(): HTMLAudioElement { return this.now.audio; }

  /** Події лише теперішньої пісні. */
  on(events: string[], listener: () => void): void {
    for (const d of this.decks) for (const e of events) d.audio.addEventListener(e, () => { if (d === this.now) listener(); });
  }

  /** Ставить нову пісню. Попередня грає далі, якщо `keep`, — тоді слід викликати `fade`. */
  put(url: string, keep: boolean): void {
    this.hush();
    const old = this.now;
    this.at = 1 - this.at;
    if (!keep) this.clear(old);
    const { gain } = this.now.gain;
    gain.cancelScheduledValues(0);
    gain.value = keep ? 0 : 1;
    this.now.audio.src = url;
  }

  fade(seconds: number): void {
    const old = this.other;
    const length = Math.max(0.05, seconds);
    this.ramp(this.now, true, length);
    this.ramp(old, false, length);
    this.timer = window.setTimeout(() => this.clear(old), length * 1000 + 50);
  }

  /** Прибирає попередню пісню, якщо вона ще догасає. */
  hush(): void {
    clearTimeout(this.timer);
    this.clear(this.other);
    const { gain } = this.now.gain;
    gain.cancelScheduledValues(0);
    gain.value = 1;
  }

  private ramp({ gain: { gain } }: Deck, rising: boolean, seconds: number): void {
    const from = gain.value;
    gain.cancelScheduledValues(0);
    gain.setValueCurveAtTime(fadeCurve(from, rising), this.context.currentTime, seconds);
  }

  private clear({ audio }: Deck): void {
    if (!audio.src) return;
    audio.pause();
    URL.revokeObjectURL(audio.src);
    audio.removeAttribute('src');
    audio.load();
  }
}
