import { parseBuffer, selectCover } from 'music-metadata';
import {
  DROP_H, DROP_W, MAX_SWELL, OPEN_X, OPEN_Y, PANEL_H, PANEL_ROUND, PANEL_W, RADIUS, roundness, WINDOW_H, WINDOW_W,
  type Bridge, type Column, type Place, type Reach, type Track,
} from '../shared.ts';
import { Bands, MAX_DB, MIN_DB, SILENCE, type Levels } from './bands.ts';
import { Body, Spring } from './body.ts';
import { contains, Contour, outlineAt } from './contour.ts';
import { Decks, fadeFor, nearEnd, QUICK_FADE } from './decks.ts';
import { Gesture, HOLD_MS, type Action, type Direction } from './gesture.ts';
import { createPanel } from './panel.ts';
import { palette, WATER, type Rgb } from './palette.ts';
import { loudReference, Rhythm, rmsOf } from './rhythm.ts';
import { DEFAULTS, type Settings } from '../settings.ts';
import { createSign, type Sign } from './sign.ts';
import { MAX_HEIGHT, Spray, type Host } from './spray.ts';
import { createTitle } from './title.ts';
import { connectSystem, describeSong } from './system.ts';
import { ART_SIZE, createWater, drawnByProcessor } from './water.ts';

const nx = (window as unknown as { nx: Bridge }).nx;
const canvas = document.querySelector<HTMLCanvasElement>('#drop')!;
const draw = createWater(canvas, () => wake());
/** Без відеокарти кожен кадр малює процесор, тож у спокої їх удвічі менше. */
const sparing = drawnByProcessor(canvas);
const SPARING_MS = 1000 / 30;
const label = createTitle(document.querySelector<HTMLElement>('#title')!);
const drawSign = createSign(document.querySelector<HTMLElement>('#sign')!);

// Гучність стоїть після аналізатора, тому тиха музика рухає краплю так само.
const context = new AudioContext();
const analyser = context.createAnalyser();
analyser.fftSize = 2048;
analyser.smoothingTimeConstant = 0.3;
analyser.minDecibels = MIN_DB;
analyser.maxDecibels = MAX_DB;
const output = context.createGain();
const decks = new Decks(context, analyser);
let { audio } = decks;
analyser.connect(output).connect(context.destination);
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

let settings: Settings = DEFAULTS;
const hx = new Spring(RADIUS, 260, 21);
const hy = new Spring(RADIUS, 320, 22);
/** Зсув усередину екрана, коли розкритій краплі бракує місця біля краю. */
const shift = new Spring(0, 260, 26);
let place: Place | null = null;
/** Велике вікно: чи воно на екрані (разом із рухом туди й назад) і наскільки крапля розтеклася (0..1). */
let big = false;
const expand = new Spring(0, 170, 20);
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
/** Обкладинки, які видно крізь краплю: попередня плавно поступається теперішній. */
let arts: [ImageBitmap | null, ImageBitmap | null] = [null, null];
let blend = 1;
let outline = contour.outline(0, 0, 0);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, v: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));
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
  if (!place) { frame = 0; return; } // місце ще невідоме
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
      body.hit(hit.strength * settings.pulse);
      if (gesture.phase === 'idle' && !big) spray.hit(hit, host(), poke);
    }
    levels = scaled(levels, (0.25 + 0.75 * rhythm.loud) * settings.pulse);
    // Кольори перетікають швидше там, де музика щільніша.
    swirl += (0.12 + 0.9 * (levels.bass + levels.lowMid + levels.highMid) / 3) * dt;
  }
  spray.step(dt, host(), poke);
  contour.step(dt, levels);
  body.step(dt, levels);

  const { phase, progress } = gesture;
  const direction = meaning(gesture.direction);
  const open = !big && phase !== 'moving' && (hover || phase !== 'idle');
  const { size } = settings;
  hx.goal = (open ? OPEN_X : RADIUS) * size;
  hy.goal = (open ? OPEN_Y : RADIUS) * size;
  const need = OPEN_X * size + 16;
  const { left, right } = place;
  shift.goal = !open ? 0 : left < need ? need - left : right < need ? right - need : 0;
  for (const s of [hx, hy, shift]) s.step(dt);
  const openness = Math.min(1, Math.max(0, (hx.value / settings.size - RADIUS) / (OPEN_X - RADIUS)));
  pull.goal = phase === 'pulling' && !big ? 0.85 * progress : 0;
  expand.step(dt);
  if (phase === 'pulling') pullAngle = Math.atan2(gesture.dy, gesture.dx);
  pull.step(dt);

  const k = 1 - Math.exp(-dt * 4);
  const quick = 1 - Math.exp(-dt * 12);
  const volumeOn = now - volumeShownAt < VOLUME_MS;
  show += ((volumeOn ? 1 : 0) - show) * quick;
  dull += ((stopped ? 1 : 0) - dull) * k;
  clear += (targetClear - clear) * k;
  blend += (1 - blend) * k;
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
  const spread = Math.min(1, Math.max(0, expand.value));
  const unit = hy.value * body.size.value;
  const shape = {
    hx: mix(hx.value * body.size.value, PANEL_W / 2, expand.value),
    hy: mix(unit, PANEL_H / 2, expand.value),
    round: mix(roundness(hx.value / size, hy.value / size), PANEL_ROUND, spread),
  };
  if (big) {
    // У розкритому вікні край рівний, а поки воно розтікається — хвилюється, як вода.
    outline = outline.map((o) => o * (1 - spread));
    panel.draw(smooth(0.2, 0.7, spread), x, y, shape.hx, shape.hy, shape.round, spread ** 4,
      (a) => unit * outlineAt(outline, a));
    panel.setBeat(1 + 0.012 * Math.max(0, -body.y.value));
  }
  // Під розкритим вікном вода порожня.
  draw(spread > 0.995 ? null : {
    area: big ? { x: 0, y: 0, hx: WINDOW_W / 2, hy: WINDOW_H / 2 }
      : { x: place.x + shift.value, y: place.y, hx: DROP_W / 2 * size, hy: dropRoom() },
    ...shape, unit, open: openness, x, y, swirl, level: volume, show, dull, clear, tones, arts, blend, outline, clarity: settings.clarity, scale: size, drops: spray.drops,
  });
  label.draw(openness ** 3 * (1 - Math.min(1, signOpacity * 1.6)), x, y, size);
  drawSign(sign, signOpacity, x, y, size);

  const settled = audio.paused && phase === 'idle' && !volumeOn
    && contour.still && body.still && spray.still && expand.still(0.001) && hx.still(0.05) && hy.still(0.05) && shift.still(0.05) && pull.still(0.002)
    && show < 0.004 && signOpacity < 0.004
    && Math.abs((stopped ? 1 : 0) - dull) < 0.004 && Math.abs(targetClear - clear) < 0.004 && blend > 0.996
    && tones.every((t, i) => t.every((v, c) => Math.abs(v - targetTones[i][c]) < 0.004));
  if (big && !expand.goal && expand.still(0.004)) setBig(false);
  updateReach(settled);
  const calmly = sparing && phase === 'idle' && expand.still(0.004) && hx.still(0.5) && shift.still(0.5);
  frame = settled ? 0 : calmly ? window.setTimeout(() => { frame = requestAnimationFrame(tick); }, SPARING_MS - 6)
    : requestAnimationFrame(tick);
}

/** Центр краплі відносно середини вікна. Розкрита стрибає менше, щоб назва читалась. */
function center(): { x: number; y: number } {
  const from = place ?? { x: 0, y: 0, panel: { x: 0, y: 0 } };
  const k = expand.value;
  // Велике вікно трохи піддається за мишею, показуючи, що жест помічено.
  const lean = big && gesture.phase === 'pulling' ? 14 / Math.max(60, Math.hypot(gesture.dx, gesture.dy)) : 0;
  const calmer = 1 - 0.6 * Math.min(1, Math.max(0, (hx.value / settings.size - RADIUS) / (OPEN_X - RADIUS)));
  return {
    x: mix(from.x + shift.value + body.x.value * calmer, from.panel.x + gesture.dx * lean, k),
    y: mix(from.y + body.y.value * calmer, from.panel.y + gesture.dy * lean, k),
  };
}

const scaled = (l: Levels, k: number): Levels =>
  ({ bass: l.bass * k, lowMid: l.lowMid * k, highMid: l.highMid * k, high: l.high * k });

/** Скільки місця над центром краплі треба для найвищого стрибка. */
const dropRoom = () => settings.size * (RADIUS + 34 + (MAX_HEIGHT + 14) * Math.max(1, settings.jumps));
/** Біля верху екрана стрибати нікуди, тому маленькі краплі відриваються донизу. */
function host(): Host {
  return {
    hx: hx.value * body.size.value, hy: hy.value * body.size.value,
    swell: (angle) => hy.value * body.size.value * outlineAt(outline, angle),
    scale: settings.size, jumps: settings.jumps,
    up: place && place.top < dropRoom() - 24 ? 1 : -1,
  };
}

/** Поки крапля нерухома, вікно ловить мишу лише на ній; у русі — з запасом. */
let reach = '';
const lanes: (Column | null)[] = spray.drops.map(() => null);

/** Смуга відкривається на весь політ одразу, щоб не міняти форму вікна щокадру. */
function columns(): Column[] {
  const { up } = host();
  const { x } = center();
  spray.drops.forEach((d, i) => {
    const pad = d.r + 12;
    if (!d.flying) lanes[i] = null;
    else {
      lanes[i] ??= { x: Math.round(x + d.x - pad), y: (place?.y ?? 0) - (up < 0 ? dropRoom() : 0), width: 2 * pad, height: dropRoom() };
    }
  });
  return lanes.filter((l) => l !== null);
}
function updateReach(settled: boolean): void {
  const slack = settled ? 1 : Math.ceil(RADIUS * settings.size * (MAX_SWELL + 0.05)) + 8;
  const from = place!;
  const held = gesture.phase !== 'idle';
  const next: Omit<Reach, 'held'> = big
    ? expand.goal && expand.still(0.01) && gesture.phase === 'idle'
      ? { hx: PANEL_W / 2, hy: PANEL_H / 2, round: 14, ...from.panel, columns: [] }
      : { hx: WINDOW_W, hy: WINDOW_H, x: 0, y: 0, columns: [] }
    : gesture.phase !== 'idle' || Math.abs(pull.value) > 0.02
      ? { hx: DROP_W / 2 * settings.size + Math.abs(shift.goal), hy: DROP_H / 2 * settings.size, x: from.x + shift.goal, y: from.y, columns: [] }
      // Беремо більше з теперішнього й майбутнього розміру, щоб не обрізати краплю дорогою.
      : {
        hx: Math.max(hx.goal, Math.ceil(hx.value / 8) * 8) + slack, hy: Math.max(hy.goal, Math.ceil(hy.value / 4) * 4) + slack,
        x: from.x + Math.round(shift.value / 4) * 4, y: from.y, columns: columns(),
      };
  const key = JSON.stringify([next, held]);
  if (key === reach) return;
  reach = key;
  nx.setReach({ ...next, held });
}

// --- велике вікно ---
function setBig(value: boolean): void {
  big = value;
  hover = false;
  nx.setBig(big);
  if (!big) {
    expand.value = expand.speed = 0;
    panel.hide();
    canvas.focus();
  }
  wake();
}

function open(): void {
  if (!place) return;
  setBig(true);
  expand.goal = 1;
  if (calm.matches) expand.value = 1;
  else for (let a = 0; a < 6; a += 1.1) contour.poke(a, a % 2.2 < 1 ? 1.6 : -1); // хвилі по краю
  panel.setActive(true);
}

function collapse(): void {
  if (!big) return;
  expand.goal = 0;
  if (calm.matches) expand.value = 0;
  panel.setActive(false);
  wake();
}

/** У великому вікні жест униз згортає, а вгору нічого не означає. */
const meaning = (d: Direction | null): Direction | null => (big && d === 'expand' ? null : d);

// --- пісня ---
interface Info { name?: string; artist?: string; album?: string; tones?: Rgb[]; art?: Blob; picture?: ImageBitmap }

async function readInfo(bytes: Uint8Array, nearby?: Uint8Array<ArrayBuffer>): Promise<Info> {
  const common = await parseBuffer(bytes, undefined, { duration: false }).then((m) => m.common, () => undefined);
  const about = { name: common?.title, artist: common?.artist, album: common?.album };
  const cover = selectCover(common?.picture);
  const art = cover ? new Blob([new Uint8Array(cover.data)], { type: cover.format }) : nearby && new Blob([nearby]);
  if (!art) return about;
  try {
    const image = await createImageBitmap(art);
    const small = new OffscreenCanvas(48, 48).getContext('2d')!;
    small.drawImage(image, 0, 0, 48, 48);
    const side = Math.min(image.width, image.height);
    const picture = await createImageBitmap(image, (image.width - side) / 2, (image.height - side) / 2, side, side,
      { resizeWidth: ART_SIZE, resizeHeight: ART_SIZE, resizeQuality: 'high' });
    image.close();
    return { ...about, art, picture, tones: palette(small.getImageData(0, 0, 48, 48).data) };
  } catch {
    return about; // пошкоджена обкладинка не повинна заважати слухати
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

async function shareLook(art: Blob | undefined, tones: Rgb[]): Promise<void> {
  nx.shareLook({ art: art ? new Uint8Array(await art.arrayBuffer()) : null, tones });
}

let loading = 0;
let songId = 0;
async function load(track: Track): Promise<void> {
  const { name, bytes, art, seconds } = track;
  const id = ++loading;
  const info = await readInfo(bytes, art);
  if (id !== loading) return; // поки читали теги, відкрили іншу пісню
  const song = info.name ?? name.replace(/\.[^.]+$/, '');
  title = [song, info.artist].filter(Boolean).join(' — ');
  label.set(title);
  targetTones = info.tones ?? WATER;
  targetClear = info.tones ? 0 : 1;
  arts = [arts[1], info.picture ?? null];
  blend = 0;
  panel.setTrack(song, info.artist ?? '', info.art ?? null, targetTones);
  void shareLook(info.art, targetTones);
  describeSong(song, info.artist ?? '', info.album ?? '', info.art ?? null);
  songId = 0; // до нового джерела місце ще належить старій пісні
  bands = new Bands();
  rhythm = new Rhythm();
  void calibrate(bytes, rhythm);
  spray = new Spray();
  // Пісня, що грає, догасає, поки починається нова; на паузі догасати нічому.
  const old = audio;
  const auto = called;
  // Паузу могли натиснути саме тоді, коли наступна пісня вже читалася.
  const paused = track.paused || (auto && old.paused && !old.ended);
  const keep = !paused && !old.paused && !old.ended && settings.fade > 0;
  called = false;
  decks.put(URL.createObjectURL(new Blob([bytes])), keep);
  ({ audio } = decks);
  audio.currentTime = seconds;
  songId = track.id;
  if (!paused) {
    await play();
    if (keep && id === loading) decks.fade(auto ? Math.min(fadeFor(settings.fade, old.duration), old.duration - old.currentTime) : Math.min(QUICK_FADE, settings.fade));
    return;
  }
  // Система не бачить програвача, що ще не грав, і медіаклавіші його не розбудять.
  // Тож на мить запускаємо пісню, поки звуковий тракт спить: цього не чути.
  await context.suspend();
  await audio.play().catch(() => { /* пошкоджений файл покаже помилку, коли його захочуть слухати */ });
  if (id !== loading) return;
  audio.pause();
  audio.currentTime = seconds;
  stopped = seconds === 0;
  report();
}

async function play(): Promise<void> {
  stopped = false;
  await context.resume();
  const song = title;
  await audio.play().catch((e: Error) => {
    // AbortError означає лише, що одразу відкрили іншу пісню.
    if (e.name !== 'AbortError') report(`Не грається: ${song}`);
  });
}

function pause(): void {
  decks.hush();
  audio.pause();
}

function toggle(): void {
  if (!audio.src) return;
  if (audio.paused) void play();
  else pause();
}

function stop(): void {
  if (!audio.src) return;
  pause();
  audio.currentTime = 0;
  stopped = true;
  report();
}

function run(action: Action): void {
  if (action === 'toggle') toggle();
  else if (action === 'stop') big ? collapse() : stop();
  else if (action === 'next') nx.step(1, false);
  else if (action === 'previous') nx.step(-1, false);
  else if (action === 'expand' && !big) open();
}

function seek(seconds: number): void {
  audio.currentTime = seconds;
  if (stopped && seconds > 0) { stopped = false; report(); }
}

const panel = createPanel({
  toggle, stop, collapse,
  step: (delta) => nx.step(delta, false),
  seek,
  volume: (value) => { setVolume(value); nx.rememberVolume(volume); },
  jump: (index) => nx.jump(index),
  pin: (pinned) => nx.setPinned(pinned),
  settings: () => { collapse(); nx.openSettings(); }, // краплю має бути видно, поки її міняють
});
const showTime = () => panel.setTime(audio.currentTime, audio.duration);
decks.on(['timeupdate', 'durationchange', 'seeked', 'emptied'], showTime);

connectSystem({
  play: () => { if (audio.src) void play(); },
  pause,
  stop,
  step: (delta) => nx.step(delta, false),
  seek,
});
const rememberPlace = () => { if (songId) nx.rememberPlace(songId, audio.currentTime); };
decks.on(['timeupdate', 'pause', 'seeked'], rememberPlace);

function setVolume(value: number): void {
  volume = Math.min(1, Math.max(0, value));
  panel.setVolume(volume);
  // Квадрат ближчий до того, як гучність відчуває вухо; плавно, щоб не клацало.
  output.gain.setTargetAtTime(volume * volume, context.currentTime, 0.015);
}
setVolume(volume);

function changeVolume(delta: number): void {
  setVolume(volume + delta);
  nx.rememberVolume(volume);
  volumeShownAt = performance.now();
  wake();
}

function report(text = !audio.src ? 'Пісню не відкрито'
  : `${title}, ${!audio.paused ? 'грає' : stopped ? 'зупинено' : 'пауза'}`): void {
  canvas.setAttribute('aria-label', text);
  panel.setPlaying(!audio.paused);
  nx.setState({ loaded: !!audio.src, playing: !audio.paused });
  wake();
}
decks.on(['play', 'pause'], () => report());
decks.on(['ended'], () => { if (!called) nx.step(1, true); }); // покликана вже читається
/** Чи є в черзі куди перетікати, і чи наступну пісню вже покликано. */
let more = false;
let called = false;
decks.on(['timeupdate'], () => {
  if (called || !more || audio.paused || !nearEnd(audio.currentTime, audio.duration, settings.fade)) return;
  called = true;
  nx.step(1, true);
});

// --- миша ---
function inside(e: MouseEvent): boolean {
  const slack = hover ? 5 : 0; // край коливається, тому наведення не має блимати
  const { x, y } = center();
  return contains(outline, e.clientX - innerWidth / 2 - x, e.clientY - innerHeight / 2 - y,
    hx.value * body.size.value + slack, hy.value * body.size.value + slack);
}

function setHover(value: boolean): void {
  if (big || hover === value) return;
  hover = value;
  canvas.style.cursor = value ? 'pointer' : 'default';
  wake();
}

let holdTimer = 0;
let grabbed = { x: 0, y: 0 };

function grab(e: PointerEvent, target: HTMLElement, atOnce = false): void {
  target.setPointerCapture(e.pointerId);
  // Координати екрана: вікно під час пересування їде разом із мишею.
  gesture.press(e.screenX, e.screenY);
  grabbed = { x: e.screenX, y: e.screenY };
  clearTimeout(holdTimer);
  const loosen = () => {
    if (!gesture.hold()) return;
    body.stretch.speed += 3; // видно, що крапля відлипла
    canvas.style.cursor = 'grabbing';
    nx.moveStart();
    wake();
  };
  if (atOnce) loosen();
  else holdTimer = window.setTimeout(loosen, HOLD_MS);
  wake();
}
canvas.addEventListener('pointerdown', (e) => { if (e.button === 0 && !big && inside(e)) grab(e, canvas); });
panel.root.addEventListener('pointerdown', (e) => {
  const at = e.target as HTMLElement;
  if (e.button !== 0 || !expand.goal || at.closest('button,input,#list')) return;
  if (panel.listOpen) return panel.closeList(); // клік повз список лише закриває його
  grab(e, panel.root, at.id === 'grip'); // за ручку вгорі вікно тягнеться одразу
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
    const direction = gesture.direction;
    const action = gesture.release();
    if (action && (!direction || meaning(direction))) run(action);
  }
  wake();
}
for (const target of [canvas, panel.root]) {
  target.addEventListener('pointerup', (e) => {
    if (e.button !== 0) return;
    finish(false);
    setHover(inside(e));
  });
  target.addEventListener('pointercancel', () => finish(true));
  target.addEventListener('lostpointercapture', () => finish(true));
}
document.documentElement.addEventListener('mouseleave', () => { if (gesture.phase === 'idle') setHover(false); });

addEventListener('contextmenu', (e) => {
  e.preventDefault();
  finish(true);
  nx.menu();
});
addEventListener('wheel', (e) => {
  if (panel.list.contains(e.target as Node)) return; // список гортається сам
  e.preventDefault();
  if (big || inside(e)) changeVolume(-Math.max(-1, Math.min(1, e.deltaY / 100)) * 0.05);
}, { passive: false });

// --- клавіатура ---
const KEYS: Record<string, () => void> = {
  ' ': toggle,
  Enter: toggle,
  ArrowRight: () => run('next'),
  ArrowLeft: () => run('previous'),
  ArrowDown: () => run('stop'),
  ArrowUp: () => run('expand'),
  Escape: () => {
    if (gesture.phase !== 'idle') finish(true);
    else if (panel.listOpen) panel.closeList();
    else collapse();
  },
};
addEventListener('keydown', (e) => {
  // Повзунки й кнопки у фокусі мають власні стрілки, пробіл та Enter.
  if (e.key !== 'Escape' && (e.target as Element).closest?.('input,button')) return;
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
nx.onLeft(() => { if (gesture.phase === 'idle') setHover(false); });
nx.onPlace((next) => { place = next; wake(); });
label.set('Перетягни сюди пісню');
nx.onTrack((track) => void load(track));
nx.onSettings((next) => { settings = next; wake(); });
nx.onToggle(toggle);
nx.onVolume(setVolume);
nx.onQueue((queue) => {
  more = queue.at + 1 < queue.names.length;
  panel.setQueue(queue);
});
nx.onPinned(panel.setPinned);
panel.setTrack('Пісню не відкрито', 'Перетягни сюди файл або папку', null, WATER);
void shareLook(undefined, WATER);
nx.onQueueEnd(() => {
  if (audio.ended) return stop();
  called = more = false; // наступних немає, тож ця пісня дограє до кінця
});
report();
nx.ready();
