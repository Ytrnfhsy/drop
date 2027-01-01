import { Gesture } from '../src/renderer/gesture.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropRects } from '../src/main/shape.ts';
import { Bands, SILENCE, type Levels } from '../src/renderer/bands.ts';
import { contains, Contour, NODES } from '../src/renderer/contour.ts';
import { palette, WATER, type Rgb } from '../src/renderer/palette.ts';
import { loudReference, Rhythm } from '../src/renderer/rhythm.ts';
import { MAX_HEIGHT, Spray, type Host } from '../src/renderer/spray.ts';
import { DROP_H, MAX_SWELL } from '../src/shared.ts';

const RATE = 48000;
const BINS = 1024;
function spectrum(from: number, to: number, value = 200): Uint8Array {
  const hz = RATE / 2 / BINS;
  return Uint8Array.from({ length: BINS }, (_, i) => (i * hz >= from && i * hz <= to ? value : 0));
}
const node = (angle: number) => Math.round((((angle / (Math.PI * 2)) + 1) % 1) * NODES) % NODES;
function settle(levels: Partial<Levels>, seconds = 1): Contour {
  const c = new Contour();
  for (let t = 0; t < seconds; t += 1 / 60) c.step(1 / 60, { ...SILENCE, ...levels });
  return c;
}
const strongest = (c: Contour) => c.offset.indexOf(Math.max(...c.offset));

test('удар баса впізнається як бас', () => {
  const b = new Bands();
  b.read(new Uint8Array(BINS), RATE, 1 / 60);
  const l = b.read(spectrum(30, 150), RATE, 1 / 60);
  assert.ok(l.bass > 0.8, `bass ${l.bass}`);
  assert.equal(l.high, 0);
  assert.equal(l.highMid, 0);
});

test('бас б\'є в такт: між ударами крапля встигає повернутись', () => {
  const b = new Bands();
  const c = new Contour();
  const down: number[] = [];
  for (let i = 0; i < 300; i++) {
    // Удар двічі на секунду, далі спад приблизно на 60 дБ за секунду.
    const v = Math.max(0, Math.round(230 - ((i % 30) / 60) * 60 * (255 / 80)));
    c.step(1 / 60, b.read(spectrum(30, 150, v), RATE, 1 / 60));
    if (i >= 180) down.push(c.offset[node(Math.PI / 2)]);
  }
  const swing = Math.max(...down) - Math.min(...down);
  assert.ok(swing > 0.1, `розмах ${swing}`);
});

test('тиша не дає руху', () => {
  assert.deepEqual(new Bands().read(new Uint8Array(BINS), RATE, 1 / 60), SILENCE);
});

test('кожна смуга штовхає у свій бік', () => {
  assert.equal(strongest(settle({ bass: 1 })), node(Math.PI / 2));
  assert.equal(strongest(settle({ lowMid: 1 })), node(Math.PI));
  assert.equal(strongest(settle({ highMid: 1 })), node(0));
  const up = strongest(settle({ high: 1 }));
  assert.ok(Math.abs(up - node(-Math.PI / 2)) <= NODES / 6, `high ${up}`);
});

test('поверхня стійка, не виходить за межі й заспокоюється', () => {
  const c = new Contour();
  for (let i = 0; i < 6000; i++) {
    const v = i % 20 < 4 ? 1 : 0;
    c.step(i % 97 === 0 ? 5 : 1 / 60, { bass: v, lowMid: v, highMid: 1 - v, high: v });
    for (const o of c.offset) assert.ok(Math.abs(o) <= MAX_SWELL + 1e-6);
  }
  for (let i = 0; i < 180; i++) c.step(1 / 60, SILENCE);
  assert.ok(c.still);
});

test('точка всередині та зовні краплі', () => {
  const c = new Contour();
  const calm = c.outline(0, 0, 0);
  assert.ok(contains(calm, 0, 27, 28, 28));
  assert.ok(!contains(calm, 21, 21, 28, 28));
  const pulled = c.outline(0, 0, 0.85); // носик праворуч
  assert.ok(contains(pulled, 50, 0, 28, 28));
  assert.ok(!contains(pulled, -28, 0, 28, 28));
});

test('палітра бере головні тони обкладинки', () => {
  const colors = [[230, 60, 60], [230, 60, 60], [30, 160, 170], [250, 200, 120]];
  const px = new Uint8ClampedArray(colors.flatMap((c) => Array.from({ length: 100 }, () => [...c, 255]).flat()));
  const tones = palette(px);
  assert.equal(tones.length, 3);
  for (const want of [[230, 60, 60], [30, 160, 170], [250, 200, 120]]) {
    assert.ok(tones.some((t) => t.every((v, i) => Math.abs(v * 255 - want[i]) < 3)), `${want}`);
  }
});

test('чорна, прозора й одноколірна обкладинки не ламають палітру', () => {
  const fill = (c: number[]) => new Uint8ClampedArray(Array.from({ length: 64 }, () => c).flat());
  const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  for (const c of [[0, 0, 0, 255], [0, 0, 90, 255], [255, 255, 255, 255]]) {
    const tones = palette(fill(c));
    assert.equal(tones.length, 3);
    for (const t of tones) assert.ok(luma(t) >= 0.31 && t.every((v) => v >= 0 && v <= 1), `${c} → ${t}`);
  }
  assert.equal(palette(fill([9, 9, 9, 0])), WATER);
});

test('форма вікна — коло, кути вільні для кліків', () => {
  const rects = dropRects(112, 112, { hx: 35, hy: 35, x: 0, y: 0, columns: [] });
  const hit = (x: number, y: number) => rects.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
  assert.ok(hit(56, 56) && hit(56, 22) && hit(90, 56));
  assert.ok(!hit(28, 28) && !hit(2, 56) && !hit(110, 110));
});

test('розкрита форма ширша й зсувається разом із краплею', () => {
  const rects = dropRects(340, 200, { hx: 76, hy: 42, x: -40, y: 0, columns: [{ x: -50, y: -100, width: 30, height: 100 }] });
  const hit = (x: number, y: number) => rects.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
  assert.ok(hit(135, 5), 'смуга для маленької краплі');
  assert.ok(!hit(170, 5));
  assert.ok(hit(130, 100) && hit(58, 100) && hit(204, 100));
  assert.ok(!hit(50, 100) && !hit(212, 100) && !hit(58, 62));
});

const HOST: Host = { hx: 36, hy: 36, up: -1, scale: 1, jumps: 1, swell: () => 0 };

test('маленька крапля відривається, лишається у вікні й зливається назад', () => {
  for (const up of [-1, 1] as const) {
    for (let i = 0; i < 5; i++) {
      const s = new Spray();
      const pokes: number[] = [];
      const poke = (_a: number, f: number) => pokes.push(f);
      s.launch(i, 1, { ...HOST, up }, poke);
      const start = s.drops[i].y * up;
      let far = 0;
      let frames = 0;
      while (!s.still && frames++ < 120) {
        s.step(1 / 60, { ...HOST, up }, poke);
        far = Math.max(far, s.drops[i].y * up);
      }
      assert.ok(far - start > 34 && far - start < 46, `підйом ${i}: ${far - start}`);
      assert.ok(far + s.drops[i].r < DROP_H / 2, `межа вікна ${i}: ${far}`);
      assert.ok(frames > 12 && frames < 26, `політ ${i}: ${frames} кадрів`);
      assert.ok(pokes.length === 2 && pokes[0] > 0 && pokes[1] < 0);
    }
  }
  assert.ok(MAX_HEIGHT < DROP_H / 2);
});

/** Удари двічі на секунду із заданою гучністю та тихі тарілки між ними. */
function play(r: Rhythm, seconds: number, gain: (t: number) => number) {
  const hits: { t: number; strength: number }[] = [];
  for (let f = 0; f < seconds * 60; f++) {
    const t = f / 60;
    const g = gain(t);
    const kick = Math.exp(-(t % 0.5) * 9) * g;
    const hat = 0.25 * Math.exp(-((t + 0.25) % 0.5) * 30) * g;
    const db = (v: number) => Math.max(0, Math.round((1 + (20 * Math.log10(Math.max(v, 1e-6))) / 80) * 255));
    const s = spectrum(35, 120, db(kick * 0.5));
    spectrum(4500, 13000, db(hat * 0.1)).forEach((v, i) => { s[i] = Math.max(s[i], v); });
    const hit = r.read(s, RATE, 0.3 * (kick + 0.1 * hat), 1 / 60);
    if (hit) hits.push({ t, strength: hit.strength });
  }
  return hits;
}

test('стрибають рівно в такт, а не від тарілок між ударами', () => {
  const r = new Rhythm();
  r.calibrate(0.3);
  const hits = play(r, 8, () => 1).filter((h) => h.t > 1);
  assert.equal(hits.length, 14);
  for (const h of hits) assert.ok(h.t % 0.5 < 0.05, `удар о ${h.t}`);
});

test('сила стрибка йде за гучністю: тихо, наростання, гучно', () => {
  const r = new Rhythm();
  r.calibrate(0.3);
  const hits = play(r, 12, (t) => (t < 4 ? 0.1 : t < 8 ? 0.1 + 0.9 * ((t - 4) / 4) : 1));
  const mean = (a: number, b: number) => {
    const part = hits.filter((h) => h.t >= a && h.t < b);
    assert.ok(part.length, `є удари між ${a} і ${b}`);
    return part.reduce((s, h) => s + h.strength, 0) / part.length;
  };
  assert.ok(mean(0, 4) < 0.15, `тихо ${mean(0, 4)}`);
  assert.ok(mean(8, 12) > 0.8, `гучно ${mean(8, 12)}`);
  const grow = hits.filter((h) => h.t >= 4 && h.t < 8).map((h) => h.strength);
  assert.deepEqual(grow, [...grow].sort((a, b) => a - b), `наростання ${grow}`);
});

test('різкий початок не робить решту ударів слабкими', () => {
  const r = new Rhythm();
  r.calibrate(0.1);
  const hits = play(r, 8, (t) => (t < 0.4 ? 1 : 0.34)).filter((h) => h.t > 4);
  assert.ok(hits.length > 4);
  for (const h of hits) assert.ok(h.strength > 0.8, `удар ${h.t}: ${h.strength}`);
});

test('орієнтир гучності не залежить від одного сплеску', () => {
  const x = new Float32Array(80000).fill(0.2);
  x.fill(1, 100, 500);
  assert.ok(Math.abs(loudReference([x, x], 8000) - 0.2) < 1e-3);
  assert.equal(loudReference([new Float32Array(3)], 8000), 0);
});

test('роздута велика крапля не ховає маленькі під собою', () => {
  const s = new Spray();
  const swollen = { ...HOST, swell: () => 11 };
  s.launch(2, 0.9, swollen, () => {});
  let gap = 0;
  while (!s.still) { s.step(1 / 60, swollen, () => {}); gap = Math.max(gap, -s.drops[2].y - s.drops[2].r - 47); }
  assert.ok(gap > 15, `просвіт ${gap}`);
});

test('крапля повертається, навіть якщо велика згорнулась', () => {
  const s = new Spray();
  s.launch(4, 1, { ...HOST, hx: 76, hy: 42 }, () => {});
  for (let i = 0; i < 90; i++) s.step(1 / 60, HOST, () => {});
  assert.ok(s.still);
});

test('велике вікно ловить мишу майже скрізь, але не в заокруглених кутах', () => {
  const rects = dropRects(380, 500, { hx: 170, hy: 230, round: 7, x: 0, y: 0, columns: [] });
  const hit = (x: number, y: number) => rects.some((r) => x >= r.x && x < r.x + r.width && y === r.y);
  assert.ok(hit(190, 250) && hit(45, 60) && hit(335, 440));
  assert.ok(!hit(22, 22) && !hit(5, 250));
});

test('утримання відліплює краплю, навіть якщо рука трохи здригнулась', () => {
  const g = new Gesture();
  g.press(100, 100);
  g.move(109, 106);
  assert.ok(g.hold());
  g.move(300, 100);
  assert.equal(g.release(), null, 'пересування не перемикає пісню');
  g.press(100, 100);
  g.move(130, 100);
  assert.ok(!g.hold(), 'справжній жест лишається жестом');
  g.move(160, 100);
  assert.equal(g.release(), 'next');
});
