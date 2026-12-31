import { parseBuffer, selectCover } from 'music-metadata';
import { RADIUS_HOVER, RADIUS_IDLE, type Bridge, type Track } from '../shared.ts';
import { Bands, SILENCE } from './bands.ts';
import { Contour } from './contour.ts';
import { palette, WATER, type Rgb } from './palette.ts';
import { createWater } from './water.ts';

const nx = (window as unknown as { nx: Bridge }).nx;
const canvas = document.querySelector<HTMLCanvasElement>('#drop')!;
const draw = createWater(canvas, () => wake());
const contour = new Contour();

const audio = new Audio();
const context = new AudioContext();
const analyser = context.createAnalyser();
analyser.fftSize = 2048;
analyser.smoothingTimeConstant = 0.4;
context.createMediaElementSource(audio).connect(analyser).connect(context.destination);
const spectrum = new Uint8Array(analyser.frequencyBinCount);
let bands = new Bands();

let title = '';
let hover = false;
let radius = RADIUS_IDLE;
let growth = 0;
let clear = 1;
let targetClear = 1;
let tones: Rgb[] = WATER;
let targetTones: Rgb[] = WATER;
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
  if (!audio.paused) {
    analyser.getByteFrequencyData(spectrum);
    levels = bands.read(spectrum, context.sampleRate, dt);
    if (calm.matches) levels = SILENCE;
  }
  contour.step(dt, levels);

  // Пружне збільшення під курсором.
  const goal = hover ? RADIUS_HOVER : RADIUS_IDLE;
  growth += ((goal - radius) * 320 - growth * 22) * dt;
  radius += growth * dt;

  const k = 1 - Math.exp(-dt * 4);
  clear += (targetClear - clear) * k;
  tones = tones.map((t, i) => t.map((v, c) => v + (targetTones[i][c] - v) * k) as Rgb);
  draw({ radius, clear, tones, offset: contour.offset });

  const settled = audio.paused && contour.still
    && Math.abs(goal - radius) < 0.05 && Math.abs(growth) < 0.5
    && Math.abs(targetClear - clear) < 0.004
    && tones.every((t, i) => t.every((v, c) => Math.abs(v - targetTones[i][c]) < 0.004));
  frame = settled ? 0 : requestAnimationFrame(tick);
}

// --- пісня ---
async function coverTones(bytes: Uint8Array): Promise<{ name?: string; tones?: Rgb[] }> {
  const { common } = await parseBuffer(bytes, undefined, { duration: false });
  const name = [common.artist, common.title].filter(Boolean).join(' — ') || undefined;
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

let loading = 0;
async function load({ name, bytes }: Track): Promise<void> {
  const id = ++loading;
  const info = await coverTones(bytes).catch(() => ({} as { name?: string; tones?: Rgb[] }));
  if (id !== loading) return; // поки читали теги, відкрили іншу пісню
  title = info.name ?? name;
  targetTones = info.tones ?? WATER;
  targetClear = info.tones ? 0 : 1;
  bands = new Bands();
  URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(new Blob([bytes]));
  await play();
}

async function play(): Promise<void> {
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

function report(text = !audio.src ? 'Пісню не відкрито' : `${title}, ${audio.paused ? 'пауза' : 'грає'}`): void {
  canvas.setAttribute('aria-label', text);
  nx.setState({ loaded: !!audio.src, playing: !audio.paused });
  wake();
}
for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, () => report());

// --- миша та клавіатура ---
const inside = (e: MouseEvent) =>
  contour.contains(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2, radius);

function setHover(value: boolean): void {
  if (hover === value) return;
  hover = value;
  canvas.style.cursor = value ? 'pointer' : 'default';
  nx.setRadius(value ? RADIUS_HOVER : RADIUS_IDLE);
  wake();
}
addEventListener('mousemove', (e) => setHover(inside(e)));
document.documentElement.addEventListener('mouseleave', () => setHover(false));
canvas.addEventListener('click', (e) => { if (inside(e)) toggle(); });
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); nx.menu(); });
canvas.addEventListener('keydown', (e) => {
  if (e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return;
  e.preventDefault();
  toggle();
});

// --- перетягнутий на краплю файл ---
addEventListener('dragover', (e) => { e.preventDefault(); setHover(true); });
addEventListener('dragleave', () => setHover(false));
addEventListener('drop', async (e) => {
  e.preventDefault();
  setHover(false);
  const file = e.dataTransfer?.files[0];
  if (file) await load({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
});

addEventListener('resize', wake);
nx.onTrack((track) => void load(track));
nx.onToggle(toggle);
report();
nx.ready();
