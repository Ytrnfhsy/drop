import assert from 'node:assert/strict';
import { test } from 'node:test';
import { place } from '../src/main/place.ts';
import { Queue } from '../src/main/queue.ts';
import { SILENCE } from '../src/renderer/bands.ts';
import { Beat, Body } from '../src/renderer/body.ts';
import { Gesture } from '../src/renderer/gesture.ts';
import { WINDOW_H, WINDOW_W } from '../src/shared.ts';

function drag(...points: [number, number][]) {
  const g = new Gesture();
  g.press(100, 100);
  for (const [x, y] of points) g.move(100 + x, 100 + y);
  return g.release();
}

test('чотири напрямки та клік', () => {
  assert.equal(drag([60, 5]), 'next');
  assert.equal(drag([-60, 5]), 'previous');
  assert.equal(drag([5, 60]), 'stop');
  assert.equal(drag([5, -60]), 'expand');
  assert.equal(drag(), 'toggle');
  assert.equal(drag([3, 4]), 'toggle', 'тремтіння руки — це ще клік');
});

test('короткий, повернутий і діагональний рух нічого не робить', () => {
  assert.equal(drag([30, 0]), null);
  assert.equal(drag([60, 0], [0, 0]), null, 'передумав і повернувся');
  assert.equal(drag([45, 45]), null);
});

test('утримання пересуває, а не спрацьовує як жест', () => {
  const g = new Gesture();
  g.press(0, 0);
  assert.ok(g.hold());
  g.move(200, 0);
  assert.equal(g.direction, null);
  assert.equal(g.release(), null);
  g.press(0, 0);
  g.move(20, 0);
  assert.ok(!g.hold(), 'уже тягнуть — не відлипає');
});

test('50 випадкових жестів поспіль не плутаються з кліком', () => {
  for (let i = 0; i < 50; i++) {
    const a = (i / 50) * Math.PI * 2;
    const far = drag([Math.cos(a) * 20, Math.sin(a) * 20], [Math.cos(a) * 80, Math.sin(a) * 80]);
    assert.notEqual(far, 'toggle');
    assert.equal(drag([Math.cos(a) * 5, Math.sin(a) * 5]), 'toggle');
  }
});

test('черга гортається по колу, а сама закінчується', () => {
  const q = new Queue();
  assert.equal(q.step(1, false), undefined);
  assert.equal(q.set(['a', 'b', 'c'], 'b'), 'b');
  assert.equal(q.step(1, true), 'c');
  assert.equal(q.step(1, true), undefined);
  assert.equal(q.step(1, false), 'a');
  assert.equal(q.step(-1, false), 'c');
});

test('крапля не тікає за екран і прилипає до краю', () => {
  const area = { x: 0, y: 30, width: 1000, height: 700 };
  const center = (x: number, y: number) => {
    const p = place(x, y, WINDOW_W, WINDOW_H, 36, area);
    return [p.x + WINDOW_W / 2, p.y + WINDOW_H / 2];
  };
  assert.deepEqual(center(-900, -900), [42, 72]);
  assert.deepEqual(center(5000, 5000), [958, 688]);
  assert.deepEqual(center(330, 280), [500, 400]);
  assert.deepEqual(center(-120, 280), [42, 400], 'близько до краю — прилипає');
});

test('на удар крапля підстрибує один раз, далі повертається', () => {
  const beat = new Beat();
  const body = new Body();
  let hits = 0;
  let top = 0;
  for (let i = 0; i < 120; i++) {
    const l = { ...SILENCE, bass: i >= 10 && i < 40 ? 0.9 : 0 };
    const s = beat.read(l, 1 / 60);
    if (s) { hits++; body.hit(s); }
    body.step(1 / 60, l);
    top = Math.min(top, body.y.value);
  }
  assert.equal(hits, 1);
  assert.ok(top < -4 && top > -12, `стрибок ${top}`);
  for (let i = 0; i < 90; i++) body.step(1 / 60, SILENCE);
  assert.ok(body.still);
});

test('без баса такт ведуть середні частоти', () => {
  const beat = new Beat();
  assert.equal(beat.read(SILENCE, 0.1), 0);
  assert.ok(beat.read({ ...SILENCE, lowMid: 0.8 }, 0.1) > 0);
});
