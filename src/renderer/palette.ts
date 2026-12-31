export type Rgb = [number, number, number];

/** Кольори води, коли обкладинки немає. */
export const WATER: Rgb[] = [[0.72, 0.89, 0.95], [0.42, 0.7, 0.84], [0.88, 0.97, 1]];

const css = (c: Rgb, k = 1) => `rgb(${c.map((v) => Math.round(v * k * 255)).join(' ')})`;
/** Колір повзунків і виділень; освітлений, щоб читався й на темних обкладинках. */
export const accentOf = (tones: Rgb[]) => `color-mix(in srgb, ${css(tones[0])} 60%, white)`;
/** Тло програвача: обкладинка, а без неї — кольори самої краплі. */
export const backdropOf = (tones: Rgb[], artUrl: string) => (artUrl ? `center/cover url("${artUrl}")`
  : `radial-gradient(circle at 25% 20%,${css(tones[2])},transparent 60%),linear-gradient(160deg,${css(tones[0])},${css(tones[1], 0.7)})`);

const MIN_LUMA = 0.32;
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const spread = (c: Rgb) => Math.max(...c) - Math.min(...c);
const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Висвітлює темний тон, зберігаючи відтінок, щоб краплю було видно на темному тлі. */
function lift(c: Rgb): Rgb {
  const l = luma(c);
  if (l >= MIN_LUMA) return c;
  const top = Math.max(...c);
  const k = top > 0 ? Math.min(1 / top, MIN_LUMA / Math.max(l, 1e-4)) : 1;
  const s = c.map((v) => v * k) as Rgb;
  const t = Math.max(0, (MIN_LUMA - luma(s)) / (1 - luma(s)));
  return s.map((v) => v + (1 - v) * t) as Rgb;
}

/** Три головні тони зображення; `rgba` — пікселі з canvas. Перший найпомітніший. */
export function palette(rgba: Uint8ClampedArray): Rgb[] {
  const bins = new Map<number, { sum: Rgb; n: number }>();
  let total = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const key = ((rgba[i] >> 5) << 6) | ((rgba[i + 1] >> 5) << 3) | (rgba[i + 2] >> 5);
    const bin = bins.get(key) ?? { sum: [0, 0, 0], n: 0 };
    for (let c = 0; c < 3; c++) bin.sum[c] += rgba[i + c] / 255;
    bin.n++;
    total++;
    bins.set(key, bin);
  }
  if (!total) return WATER;

  const tones = [...bins.values()].map(({ sum, n }) => {
    const color = sum.map((v) => v / n) as Rgb;
    return { color, weight: Math.sqrt(n / total) * (0.15 + spread(color)) };
  });
  const picked: Rgb[] = [];
  while (picked.length < 3) {
    // Наступний тон має бути і помітним, і несхожим на вже вибрані.
    const score = (t: (typeof tones)[number]) =>
      t.weight * Math.min(1, ...picked.map((p) => distance(p, t.color) / 0.6));
    const best = tones.reduce((a, b) => (score(b) > score(a) ? b : a));
    if (picked.length && score(best) < 1e-3) break;
    picked.push(best.color);
  }
  // Одноколірна обкладинка: доповнюємо світлішим відтінком того самого тону.
  while (picked.length < 3) picked.push(picked[0].map((v) => v + (1 - v) * 0.3 * picked.length) as Rgb);
  return picked.map(lift);
}
