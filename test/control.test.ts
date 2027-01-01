import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanSettings, DEFAULTS } from '../src/settings.ts';
import { desktopEntry, hasAutostart, setAutostart } from '../src/main/autostart.ts';
import { installCommand } from '../src/main/installer.ts';
import { localPath } from '../src/main/paths.ts';
import { inherit, Memory, sanitize } from '../src/main/memory.ts';
import { layoutDrop, layoutPanel, placeAt, placeBeside } from '../src/main/place.ts';
import { findUpdate, isNewer } from '../src/main/updates.ts';
import { fadeCurve, fadeFor, nearEnd } from '../src/renderer/decks.ts';
import { Queue } from '../src/main/queue.ts';
import { SILENCE } from '../src/renderer/bands.ts';
import { Body } from '../src/renderer/body.ts';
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
  assert.equal(q.jump(1), 'b');
  assert.equal(q.jump(9), undefined);
  assert.equal(q.info.at, 1);
});

test('крапля не тікає за екран, а програвач і вікно завжди вміщаються', () => {
  const area = { x: 0, y: 30, width: 1000, height: 700 };
  const at = (x: number, y: number) => layoutDrop({ x, y }, area);
  assert.deepEqual(at(-900, -900).drop, { x: 50, y: 80 });
  assert.deepEqual(at(5000, 5000).drop, { x: 950, y: 680 });
  assert.deepEqual(at(500, 600), { drop: { x: 500, y: 600 }, panel: { x: 500, y: 406 }, window: { x: 500, y: 406 } });
  assert.deepEqual(at(60, 400).drop, { x: 50, y: 400 }, 'близько до краю — прилипає');
  for (const [x, y] of [[0, 0], [999, 0], [0, 999], [999, 999], [500, 80]]) {
    const { panel, window } = at(x, y);
    assert.ok(panel.x - 170 >= 0 && panel.x + 170 <= 1000 && panel.y - 230 >= 30 && panel.y + 230 <= 730);
    assert.ok(inside(window, area));
  }
});

const inside = (w: { x: number; y: number }, a: { x: number; y: number; width: number; height: number }) =>
  w.x - WINDOW_W / 2 >= a.x && w.x + WINDOW_W / 2 <= a.x + a.width && w.y - WINDOW_H / 2 >= a.y && w.y + WINDOW_H / 2 <= a.y + a.height;

test('програвач доходить до самих країв екрана, а вікно за них не виходить', () => {
  const area = { x: 0, y: 30, width: 1000, height: 700 };
  const low = layoutPanel({ x: -500, y: -500 }, area);
  assert.deepEqual([low.panel.x - 170, low.panel.y - 230], [0, 30]);
  const high = layoutPanel({ x: 5000, y: 5000 }, area);
  assert.deepEqual([high.panel.x + 170, high.panel.y + 230], [1000, 730]);
  assert.ok(inside(low.window, area) && inside(high.window, area));
});

test('на удар крапля підстрибує й повертається', () => {
  const body = new Body();
  let top = 0;
  body.hit(1);
  for (let i = 0; i < 90; i++) {
    body.step(1 / 60, SILENCE);
    top = Math.min(top, body.y.value);
  }
  assert.ok(top < -4 && top > -12, `стрибок ${top}`);
  assert.ok(body.still);
});

test('пам\'ять переживає перезапуск і зіпсований файл', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'nx-')), 'тека', 'memory.json');
  const first = new Memory(path);
  assert.equal(first.now.volume, 0.8);
  first.set({ opened: ['/Музика'], current: '/Музика/а.mp3', seconds: 12.5, volume: 0, pinned: false, drop: { x: -40, y: 7 }, settings: { ...DEFAULTS, size: 1.2, resume: false }, announced: '0.9.0', playOn: true });
  first.flush();
  assert.deepEqual(new Memory(path).now, first.now);

  const before = readFileSync(path, 'utf8');
  first.set({ seconds: 12.5 }); // нічого нового — нічого писати
  writeFileSync(path, 'не json');
  first.flush();
  assert.equal(readFileSync(path, 'utf8'), 'не json');
  assert.notEqual(before, 'не json');
  assert.deepEqual(new Memory(path).now, sanitize(null));
});

test('дивні значення в пам\'яті замінюються звичайними', () => {
  const m = sanitize({ opened: ['/а', 5], current: 1, seconds: -3, volume: 7, pinned: 'так', drop: { x: 'ні', y: 1 } });
  assert.deepEqual(m, { opened: ['/а'], current: '', seconds: 0, volume: 1, pinned: true, drop: null, settings: DEFAULTS, announced: '', playOn: false });
});

test('налаштування тримаються меж', () => {
  assert.deepEqual(cleanSettings({ size: 9, clarity: -1, pulse: 'сильно', jumps: 0, fade: 99, resume: false, updates: 0, зайве: 1 }),
    { size: 1.4, clarity: 0, pulse: 1, jumps: 0, fade: 8, resume: false, updates: true });
});

test('найбільша крапля теж не виходить за вікно', () => {
  const area = { x: 0, y: 30, width: 1000, height: 700 };
  const radius = 36 * 1.4;
  for (const [x, y] of [[0, 0], [999, 0], [0, 999], [999, 999], [500, 80], [500, 400]]) {
    const { drop, window } = layoutDrop({ x, y }, area, radius);
    assert.ok(drop.x - radius >= 0 && drop.x + radius <= 1000 && drop.y - radius >= 30 && drop.y + radius <= 730);
    // Роздута крапля (з округленням до пікселя) не обрізається краєм вікна.
    assert.ok(Math.abs(drop.x - window.x) + radius * 1.4 <= WINDOW_W / 2 + 1 && Math.abs(drop.y - window.y) + radius * 1.4 <= WINDOW_H / 2 + 1);
  }
});

test('налаштування стають поруч із краплею й на екрані', () => {
  const area = { x: 0, y: 30, width: 1000, height: 700 };
  for (const [x, y] of [[42, 72], [958, 72], [42, 688], [958, 688], [430, 300], [500, 400]]) {
    const at = placeBeside({ x, y }, area);
    assert.ok(at.x >= 0 && at.x + 340 <= 1000 && at.y >= 30 && at.y + 512 <= 730, `${x},${y}: ${at.x},${at.y}`);
    assert.ok(at.x + 340 < x - 50 || at.x > x + 50);
  }
});

test('меню розкривається від курсора вглиб екрана', () => {
  const area = { x: 0, y: 30, width: 1000, height: 700 };
  const size = { width: 250, height: 270 };
  assert.deepEqual(placeAt({ x: 100, y: 100 }, size, area), { x: 100, y: 100, from: 'left top' });
  assert.deepEqual(placeAt({ x: 960, y: 690 }, size, area), { x: 710, y: 420, from: 'right bottom' });
});

test('автозапуск вмикається й вимикається', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'nx-')), 'autostart', 'drop.desktop');
  setAutostart(file, '/opt/drop/drop', true);
  assert.ok(hasAutostart(file) && readFileSync(file, 'utf8').includes('Exec="/opt/drop/drop"\n'));
  setAutostart(file, '', false);
  setAutostart(file, '', false);
  assert.ok(!hasAutostart(file));
  assert.ok(desktopEntry('/дім/мої $програми/100%.AppImage').includes('Exec="/дім/мої \\\\$програми/100%%.AppImage"'));
});

test('пісню можна відкрити і шляхом, і адресою з файлового менеджера', () => {
  assert.equal(localPath('file:///home/u/%D0%9F%D1%96%D1%81%D0%BD%D1%8F%20100%25.mp3', '/'), '/home/u/Пісня 100%.mp3');
  assert.equal(localPath('пісня.mp3', '/home/u'), '/home/u/пісня.mp3');
});

test('пам\'ять переходить від старої назви, але не затирає нову', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drop-'));
  const [old, own] = [join(dir, 'old.json'), join(dir, 'нова', 'memory.json')];
  inherit(old, own);
  assert.equal(new Memory(own).now.volume, 0.8);
  writeFileSync(old, '{"volume":0.3}');
  inherit(old, own);
  assert.equal(new Memory(own).now.volume, 0.3);
  writeFileSync(old, '{"volume":0.9}');
  inherit(old, own);
  assert.equal(new Memory(own).now.volume, 0.3);
});

test('новішу версію видно, а збій мережі не заважає', async () => {
  assert.ok(isNewer('v0.10.0', '0.9.9') && isNewer('1.0.0', '0.9.9'));
  for (const v of ['v0.3.0', 'v0.2.9', 'v0.4.0-beta', 'казна-що']) assert.ok(!isNewer(v, '0.3.0'), v);
  const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
  assert.equal(await findUpdate('0.3.0', answer({ tag_name: 'v0.4.0' })), '0.4.0');
  assert.equal(await findUpdate('0.3.0', answer({ tag_name: 'v0.3.0' })), null);
  assert.equal(await findUpdate('0.3.0', answer({}, 403)), null);
  assert.equal(await findUpdate('0.3.0', async () => { throw new Error('немає мережі'); }), null);
});

test('перехід починається вчасно й не провалює гучність', () => {
  assert.ok(nearEnd(177, 180, 3) && !nearEnd(170, 180, 3));
  assert.ok(!nearEnd(180, 180, 0), 'вимкнений перехід чекає кінця');
  assert.ok(!nearEnd(5, Infinity, 3));
  assert.equal(fadeFor(8, 12), 3);
  const [up, down] = [fadeCurve(0, true), fadeCurve(1, false)];
  up.forEach((v, i) => assert.ok(Math.abs(v * v + down[i] * down[i] - 1) < 1e-5));
  assert.ok(down.at(-1)! < 1e-6 && up.at(-1) === 1);
});

test('оновлення ставиться засобами системи', () => {
  const only = (...names: string[]) => (n: string) => names.includes(n);
  assert.deepEqual(installCommand('rpm', '/т/drop.rpm', false, only('dnf')), ['pkexec', 'dnf', 'install', '-y', '--nogpgcheck', '/т/drop.rpm']);
  assert.equal(installCommand('rpm', '/т/drop.rpm', true, only('zypper'))[0], 'zypper');
  assert.deepEqual(installCommand('deb', '/т/drop.deb', true), ['apt-get', 'install', '-y', '/т/drop.deb']);
});
