import { parseBuffer, selectCover } from 'music-metadata';
import { MAX_SWELL, OPEN_X, OPEN_Y, RADIUS, WINDOW_H, WINDOW_W, type Bridge, type Column, type Reach, type Room, type Track } from '../shared.ts';
import { Bands, MAX_DB, MIN_DB, SILENCE, type Levels } from './bands.ts';
import { Body, Spring } from './body.ts';
import { contains, Contour } from './contour.ts';
import { Gesture, HOLD_MS, type Action } from './gesture.ts';
import { palette, WATER, type Rgb } from './palette.ts';
import { loudReference, Rhythm, rmsOf } from './rhythm.ts';
import { createSign, type Sign } from './sign.ts';
import { MAX_HEIGHT, Spray, type Host } from './spray.ts';
import { createTitle } from './title.ts';
import { createWater } from './water.ts';

const nx = (window as unknown as { nx: Bridge }).nx;
const canvas = document.querySelector<HTMLCanvasElement>('#drop')!;
const draw = createWater(canvas, () => wake());
const label = createTitle(document.querySelector<HTMLElement>('#title')!);
const drawSign = createSign(document.querySelector<HTMLElement>('#sign')!);

// Гучність стоїть після аналізатора, тому тиха музика рухає краплю так само.
const audio = new Audio();
const context = new AudioContext();
const analyser = context.createAnalyser();
analyser.fftSize = 2048;
analyser.smoothingTimeConstant = 0.3;
analyser.minDecibels = MIN_DB;
analyser.maxDecibels = MAX_DB;
const output = context.createGain();
context.createMediaElementSource(audio).connect(analyser).connect(output).connect(context.destination);
const spectrum = new Uint8Array(analyser.frequencyBinCount);
const wave = new Float32Array(analyser.fftSize);

const contour = new Contour();
const body = new Body();
const gesture = new Gesture();
let bands = new Bands();
let rhythm = new Rhythm();
let spray = new Spray();

let title = '';
let hover = false;
let stopped = false;
let volume = 0.8;
let volumeShownAt = -Infinity;
const VOLUME_MS = 1000;

const hx = new Spring(RADIUS, 260, 21);
const hy = new Spring(RADIUS, 320, 22);
/** Зсув усередину екрана, коли розкритій краплі бракує місця біля краю. */
const shift = new Spring(0, 260, 26);
let room: Room = { left: Infinity, right: Infinity, top: Infinity };
const pull = new Spring(0, 420, 19);
let pullAngle = 0;
let sign: Sign | null = null;
let signOpacity = 0;
let show = 0;
let dull = 0;
let swirl = 0;
let clear = 1;
let targetClear = 1;
let tones: Rgb[] = WATER;
let targetTones: Rgb[] = WATER;
let outline = contour.outline(0, 0, 0);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// --- малювання: цикл працює, лише поки щось рухається ---
let frame = 0;
let last = 0;

function wake(): void {
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

function tick(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  let levels = SILENCE;
  const poke = (angle: number, force: number) => contour.poke(angle, force);
  if (!audio.paused && !calm.matches) {
    analyser.getByteFrequencyData(spectrum);
    levels = bands.read(spectrum, context.sampleRate, dt);
    analyser.getFloatTimeDomainData(wave);
    const hit = rhythm.read(spectrum, context.sampleRate, rmsOf(wave), dt);
    // Один удар рухає все разом: і велику краплю, і маленькі.
    if (hit) {
      body.hit(hit.strength);
      if (gesture.phase === 'idle') spray.hit(hit, host(), poke);
    }
    levels = scaled(levels, 0.25 + 0.75 * rhythm.loud);
    // Кольори перетікають швидше там, де музика щільніша.
    swirl += (0.12 + 0.9 * (levels.bass + levels.lowMid + levels.highMid) / 3) * dt;
  }
  spray.step(dt, host(), poke);
  contour.step(dt, levels);
  body.step(dt, levels);

  const { phase, progress, direction } = gesture;
  const open = phase !== 'moving' && (hover || phase !== 'idle');
  hx.goal = open ? OPEN_X : RADIUS;
  hy.goal = open ? OPEN_Y : RADIUS;
  const need = OPEN_X + 16;
  shift.goal = !open ? 0 : room.left < need ? need - room.left : room.right < need ? room.right - need : 0;
  for (const s of [hx, hy, shift]) s.step(dt);
  const openness = Math.min(1, Math.max(0, (hx.value - RADIUS) / (OPEN_X - RADIUS)));
  pull.goal = phase === 'pulling' ? 0.85 * progress : 0;
  if (phase === 'pulling') pullAngle = Math.atan2(gesture.dy, gesture.dx);
  pull.step(dt);

  const k = 1 - Math.exp(-dt * 4);
  const quick = 1 - Math.exp(-dt * 12);
  const volumeOn = now - volumeShownAt < VOLUME_MS;
  show += ((volumeOn ? 1 : 0) - show) * quick;
  dull += ((stopped ? 1 : 0) - dull) * k;
  clear += (targetClear - clear) * k;
  tones = tones.map((t, i) => t.map((v, c) => v + (targetTones[i][c] - v) * k) as Rgb);

  // Значок проступає під час потягування й стає яскравим, коли жест спрацює.
  let nextSign: Sign | null = null;
  let opacity = 0;
  if (phase === 'moving') [nextSign, opacity] = ['move', 1];
  else if (direction) [nextSign, opacity] = [direction, progress >= 1 ? 1 : progress * 0.55];
  else if (volumeOn) [nextSign, opacity] = [Math.round(volume * 100), 1];
  if (nextSign !== null) sign = nextSign;
  signOpacity += (opacity - signOpacity) * quick;

  const { x, y } = center();
  outline = contour.outline(body.stretch.value, pullAngle, pull.value);
  draw({
    hx: hx.value * body.size.value, hy: hy.value * body.size.value, open: openness, x, y, swirl, level: volume, show, dull, clear, tones, outline, drops: spray.drops,
  });
  label.draw(openness ** 3 * (1 - Math.min(1, signOpacity * 1.6)), x, y);
  drawSign(sign, signOpacity, x, y);

  const settled = audio.paused && phase === 'idle' && !volumeOn
    && contour.still && body.still && spray.still && hx.still(0.05) && hy.still(0.05) && shift.still(0.05) && pull.still(0.002)
    && show < 0.004 && signOpacity < 0.004
    && Math.abs((stopped ? 1 : 0) - dull) < 0.004 && Math.abs(targetClear - clear) < 0.004
    && tones.every((t, i) => t.every((v, c) => Math.abs(v - targetTones[i][c]) < 0.004));
  updateReach(settled);
  frame = settled ? 0 : requestAnimationFrame(tick);
}

/** Центр краплі відносно середини вікна. Розкрита стрибає менше, щоб назва читалась. */
function center(): { x: number; y: number } {
  const calmer = 1 - 0.6 * Math.min(1, Math.max(0, (hx.value - RADIUS) / (OPEN_X - RADIUS)));
  return { x: shift.value + body.x.value * calmer, y: body.y.value * calmer };
}

const scaled = (l: Levels, k: number): Levels =>
  ({ bass: l.bass * k, lowMid: l.lowMid * k, highMid: l.highMid * k, high: l.high * k });

/** Біля верху екрана стрибати нікуди, тому маленькі краплі відриваються донизу. */
function host(): Host {
  return {
    ...center(), hx: hx.value * body.size.value, hy: hy.value * body.size.value,
    up: room.top < RADIUS + MAX_HEIGHT + 20 ? 1 : -1,
  };
}

/** Поки крапля нерухома, вікно ловить мишу лише на ній; у русі — з запасом. */
let reach = '';
const lanes: (Column | null)[] = spray.drops.map(() => null);

/** Смуга відкривається на весь політ одразу, щоб не міняти форму вікна щокадру. */
function columns(): Column[] {
  const { up } = host();
  spray.drops.forEach((d, i) => {
    const pad = d.r + 12;
    if (!d.flying) lanes[i] = null;
    else {
      lanes[i] ??= { x: Math.round(d.x - pad), y: up < 0 ? -WINDOW_H / 2 : 0, width: 2 * pad, height: WINDOW_H / 2 };
    }
  });
  return lanes.filter((l) => l !== null);
}
function updateReach(settled: boolean): void {
  const slack = settled ? 1 : Math.ceil(RADIUS * (MAX_SWELL + 0.05)) + 8;
  const next: Reach = gesture.phase !== 'idle' || Math.abs(pull.value) > 0.02
    ? { hx: WINDOW_W / 2 + Math.abs(shift.goal), hy: WINDOW_H / 2, shift: shift.goal, columns: [] }
    // Беремо більше з теперішнього й майбутнього розміру, щоб не обрізати краплю дорогою.
    : { hx: Math.max(hx.goal, Math.ceil(hx.value / 8) * 8) + slack, hy: Math.max(hy.goal, Math.ceil(hy.value / 4) * 4) + slack, shift: Math.round(shift.value / 4) * 4, columns: columns() };
  const key = JSON.stringify(next);
  if (key === reach) return;
  reach = key;
  nx.setReach(next);
}

// --- пісня ---
async function coverTones(bytes: Uint8Array): Promise<{ name?: string; tones?: Rgb[] }> {
  const { common } = await parseBuffer(bytes, undefined, { duration: false });
  const name = [common.title, common.artist].filter(Boolean).join(' — ') || undefined;
  const cover = selectCover(common.picture);
  if (!cover) return { name };
  try {
    const image = await createImageBitmap(new Blob([new Uint8Array(cover.data)], { type: cover.format }));
    const small = new OffscreenCanvas(48, 48).getContext('2d')!;
    small.drawImage(image, 0, 0, 48, 48);
    return { name, tones: palette(small.getImageData(0, 0, 48, 48).data) };
  } catch {
    return { name }; // пошкоджена обкладинка не повинна заважати слухати
  }
}

/** Довші записи (мікси, аудіокниги) забрали б забагато пам'яті: там орієнтир набирається на ходу. */
const MAX_MEASURED_BYTES = 80e6;

/** Наперед міряє всю пісню, щоб тихий вступ не здавався гучним. */
async function calibrate(bytes: Uint8Array<ArrayBuffer>, target: Rhythm): Promise<void> {
  if (bytes.length > MAX_MEASURED_BYTES) return;
  try {
    // 8 кГц досить для гучності й у шість разів менше пам'яті.
    const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes.slice().buffer);
    target.calibrate(loudReference(Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i)), 8000));
  } catch { /* лишиться орієнтир, набраний під час гри */ }
}

let loading = 0;
async function load({ name, bytes }: Track): Promise<void> {
  const id = ++loading;
  const info = await coverTones(bytes).catch(() => ({} as { name?: string; tones?: Rgb[] }));
  if (id !== loading) return; // поки читали теги, відкрили іншу пісню
  title = info.name ?? name.replace(/\.[^.]+$/, '');
  label.set(title);
  targetTones = info.tones ?? WATER;
  targetClear = info.tones ? 0 : 1;
  bands = new Bands();
  rhythm = new Rhythm();
  void calibrate(bytes, rhythm);
  spray = new Spray();
  URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(new Blob([bytes]));
  await play();
}

async function play(): Promise<void> {
  stopped = false;
  await context.resume();
  await audio.play().catch((e: Error) => {
    // AbortError означає лише, що одразу відкрили іншу пісню.
    if (e.name !== 'AbortError') report(`Не грається: ${title}`);
  });
}

function toggle(): void {
  if (!audio.src) return;
  if (audio.paused) void play();
  else audio.pause();
}

function stop(): void {
  if (!audio.src) return;
  audio.pause();
  audio.currentTime = 0;
  stopped = true;
  report();
}

function run(action: Action): void {
  if (action === 'toggle') toggle();
  else if (action === 'stop') stop();
  else if (action === 'next') nx.step(1, false);
  else if (action === 'previous') nx.step(-1, false);
  // 'expand' чекає на велике вікно: поки що крапля лише тягнеться й повертається.
}

function setVolume(value: number): void {
  volume = Math.min(1, Math.max(0, value));
  // Квадрат ближчий до того, як гучність відчуває вухо; плавно, щоб не клацало.
  output.gain.setTargetAtTime(volume * volume, context.currentTime, 0.015);
}
setVolume(volume);

function changeVolume(delta: number): void {
  setVolume(volume + delta);
  volumeShownAt = performance.now();
  wake();
}

function report(text = !audio.src ? 'Пісню не відкрито'
  : `${title}, ${!audio.paused ? 'грає' : stopped ? 'зупинено' : 'пауза'}`): void {
  canvas.setAttribute('aria-label', text);
  nx.setState({ loaded: !!audio.src, playing: !audio.paused });
  wake();
}
for (const event of ['play', 'pause']) audio.addEventListener(event, () => report());
audio.addEventListener('ended', () => nx.step(1, true));

// --- миша ---
function inside(e: MouseEvent): boolean {
  const slack = hover ? 5 : 0; // край коливається, тому наведення не має блимати
  const { x, y } = center();
  return contains(outline, e.clientX - innerWidth / 2 - x, e.clientY - innerHeight / 2 - y,
    hx.value * body.size.value + slack, hy.value * body.size.value + slack);
}

function setHover(value: boolean): void {
  if (hover === value) return;
  hover = value;
  canvas.style.cursor = value ? 'pointer' : 'default';
  wake();
}

let holdTimer = 0;
let grabbed = { x: 0, y: 0 };

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !inside(e)) return;
  canvas.setPointerCapture(e.pointerId);
  // Координати екрана: вікно під час пересування їде разом із мишею.
  gesture.press(e.screenX, e.screenY);
  grabbed = { x: e.screenX, y: e.screenY };
  clearTimeout(holdTimer);
  holdTimer = window.setTimeout(() => {
    if (!gesture.hold()) return;
    body.stretch.speed += 3; // видно, що крапля відлипла
    canvas.style.cursor = 'grabbing';
    nx.moveStart();
    wake();
  }, HOLD_MS);
  wake();
});

addEventListener('pointermove', (e) => {
  if (gesture.phase === 'idle') return setHover(inside(e));
  gesture.move(e.screenX, e.screenY);
  if (gesture.phase === 'moving') nx.moveBy(e.screenX - grabbed.x, e.screenY - grabbed.y);
  wake();
});

function finish(cancelled: boolean): void {
  if (gesture.phase === 'idle') return;
  clearTimeout(holdTimer);
  canvas.style.cursor = hover ? 'pointer' : 'default';
  if (cancelled) gesture.cancel();
  else {
    const action = gesture.release();
    if (action) run(action);
  }
  wake();
}
canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;
  finish(false);
  setHover(inside(e));
});
canvas.addEventListener('pointercancel', () => finish(true));
canvas.addEventListener('lostpointercapture', () => finish(true));
document.documentElement.addEventListener('mouseleave', () => { if (gesture.phase === 'idle') setHover(false); });

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  finish(true);
  nx.menu();
});
addEventListener('wheel', (e) => {
  e.preventDefault();
  if (inside(e)) changeVolume(-Math.max(-1, Math.min(1, e.deltaY / 100)) * 0.05);
}, { passive: false });

// --- клавіатура ---
const KEYS: Record<string, () => void> = {
  ' ': toggle,
  Enter: toggle,
  ArrowRight: () => run('next'),
  ArrowLeft: () => run('previous'),
  ArrowDown: () => run('stop'),
  Escape: () => finish(true),
};
canvas.addEventListener('keydown', (e) => {
  if (e.key === '+' || e.key === '=') return changeVolume(0.05);
  if (e.key === '-') return changeVolume(-0.05);
  if (e.repeat || !KEYS[e.key]) return;
  e.preventDefault();
  KEYS[e.key]();
});

// --- перетягнуті на краплю файли й папки ---
addEventListener('dragover', (e) => { e.preventDefault(); setHover(true); });
addEventListener('dragleave', () => setHover(false));
addEventListener('drop', (e) => {
  e.preventDefault();
  setHover(false);
  nx.openFiles([...(e.dataTransfer?.files ?? [])]);
});

addEventListener('resize', wake);
nx.onRoom((r) => { room = r; wake(); });
label.set('Перетягни сюди пісню');
nx.onTrack((track) => void load(track));
nx.onToggle(toggle);
nx.onQueueEnd(stop);
report();
nx.ready();
