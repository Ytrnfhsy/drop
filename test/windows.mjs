// Водить справжньою мишею по встановленому плеєру у Windows: node test/windows.mjs <drop.exe> <тека для знімків>
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import koffi from 'koffi';
import { _electron } from 'playwright-core';

const [exe, shots] = process.argv.slice(2);
mkdirSync(shots, { recursive: true });
const user32 = koffi.load('user32.dll');
const aware = user32.func('bool SetProcessDPIAware()');
const setCursor = user32.func('bool SetCursorPos(int x, int y)');
const button = user32.func('void mouse_event(uint32 flags, uint32 dx, uint32 dy, uint32 data, uintptr extra)');
aware();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (name, value, good) => {
  const fine = typeof good === 'function' ? good(value) : value === good;
  if (!fine) bad++;
  console.log(fine ? 'OK ' : 'BAD', name, JSON.stringify(value));
};
const shot = (name) => execFileSync('powershell', ['-NoProfile', '-Command', `
  Add-Type -AssemblyName System.Windows.Forms,System.Drawing
  $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i=New-Object Drawing.Bitmap $b.Width,$b.Height
  [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size)
  $i.Save('${join(shots, `${name}.png`)}')`]);
const glide = async (ax, ay, bx, by, steps = 8) => {
  for (let i = 1; i <= steps; i++) { setCursor(Math.round(ax + (bx - ax) * i / steps), Math.round(ay + (by - ay) * i / steps)); await wait(16); }
};
const click = async (x, y, right = false) => {
  setCursor(x, y); await wait(150);
  button(right ? 8 : 2, 0, 0, 0, 0); await wait(50); button(right ? 16 : 4, 0, 0, 0, 0); await wait(450);
};
const drag = async (x, y, dx, dy, hold = 0) => {
  setCursor(x, y); await wait(300); button(2, 0, 0, 0, 0); await wait(40 + hold);
  await glide(x, y, x + dx, y + dy, hold ? 20 : 6); await wait(100); button(4, 0, 0, 0, 0); await wait(600);
};

// Дві пісні з биттям, щоб крапля стрибала.
const music = join(mkdtempSync(join(tmpdir(), 'drop-')), 'Моя музика');
mkdirSync(music);
for (const n of [1, 2]) {
  const rate = 44100; const pcm = Buffer.alloc(44 + rate * 30 * 2);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28);
  pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(pcm.length - 44, 40);
  for (let i = 0; i < rate * 30; i++) {
    const t = i / rate; const beat = Math.exp(-(t % 0.5) * 14);
    pcm.writeInt16LE(Math.round(26000 * beat * (0.6 * Math.sin(2 * Math.PI * 60 * n * t) + 0.3 * (Math.random() * 2 - 1))), 44 + i * 2);
  }
  writeFileSync(join(music, `Пісня ${n}.wav`), pcm);
}

const flags = ['--disable-audio-output', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'drop-'))}`]; // на сервері немає звукової карти
const app = await _electron.launch({ executablePath: exe, args: [...flags, join(music, 'Пісня 1.wav')] });
const page = await app.firstWindow();
page.on('pageerror', (e) => { bad++; console.log('BAD помилка сторінки', e.message); });
await wait(5000);
const state = () => page.getAttribute('canvas', 'aria-label');
await page.evaluate(() => nx.onPlace((v) => { window.at = v; }));
const places = () => app.evaluate(({ BrowserWindow, screen }) => {
  const w = BrowserWindow.getAllWindows().find((b) => b.getTitle() === 'Drop');
  screen.emit('display-metrics-changed');
  return { b: w.getBounds(), area: screen.getPrimaryDisplay().workArea, scale: screen.getPrimaryDisplay().scaleFactor };
});
const center = async (key) => {
  const { b } = await places(); await wait(200);
  const v = await page.evaluate((k) => (k ? window.at[k] : window.at), key);
  return [Math.round(b.x + b.width / 2 + v.x), Math.round(b.y + b.height / 2 + v.y)];
};
console.log('екран', JSON.stringify(await places()));
ok('грає файл із командного рядка', await state(), 'Пісня 1, грає');
shot('1-kraplia');

// Вікно під краплею рахує кліки.
await app.evaluate(async ({ BrowserWindow, screen }) => {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  const w = new BrowserWindow({ x, y, width, height, frame: false, title: 'під краплею', backgroundColor: '#c8d8e0', show: false });
  await w.loadURL('data:text/html,<title>під краплею</title><script>n=0;onmousedown=()=>n++</script>');
  w.showInactive(); globalThis.under = w;
});
await wait(800);
const through = () => app.evaluate(() => under.webContents.executeJavaScript('n'));
let [x, y] = await center();
await click(x - 120, y - 200);
ok('клік повз краплю йде у вікно під нею', await through(), 1);
ok('  а крапля грає далі', await state(), 'Пісня 1, грає');
await click(x, y);
ok('клік по краплі — пауза', await state(), 'Пісня 1, пауза');
ok('  у вікно під нею не потрапив', await through(), 1);
shot('2-nazva');
await glide(x, y, x - 250, y - 250); await wait(700);
ok('курсор пішов — назва сховалась', await page.evaluate(() => Number(document.querySelector('#title').style.opacity)), (v) => v < 0.05);
await click(x, y);
await drag(x, y, 70, 0);
ok('праворуч — наступна', await state(), 'Пісня 2, грає');
await drag(x, y, -70, 0);
ok('ліворуч — попередня', await state(), 'Пісня 1, грає');
await drag(x, y, -350, -250, 400);
const moved = await center();
ok('притримати — пересунути', [moved[0] - x, moved[1] - y], (v) => Math.hypot(v[0] + 350, v[1] + 250) < 6);
[x, y] = moved;

await drag(x, y, 0, -70); await wait(900);
shot('3-velyke');
ok('угору — велике вікно', await page.evaluate(() => document.querySelector('#panel').inert), false);
for (const [name, dx, dy] of [['ліворуч угору', -2000, -2000], ['праворуч униз', 2000, 2000]]) {
  const [px, py] = await center('panel');
  await drag(px, py - 192, dx, dy);
  const [qx, qy] = await center('panel');
  const { area: a } = await places();
  ok(`до краю ${name}`, dx < 0 ? [qx - 170 - a.x, qy - 230 - a.y] : [a.x + a.width - qx - 170, a.y + a.height - qy - 230], (v) => Math.abs(v[0]) <= 1 && Math.abs(v[1]) <= 1);
}
await page.keyboard.press('Escape'); await wait(1300);

[x, y] = await center();
let opening = app.waitForEvent('window');
await click(x, y, true);
const menu = await opening; await wait(700);
shot('4-meniu');
opening = app.waitForEvent('window');
await menu.click('[data-pick=settings]');
const settings = await opening; await wait(1200);
shot('5-nalashtuvannia');
const run = () => { try { return execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run']).toString(); } catch { return ''; } };
await settings.click('#autostart'); await wait(500);
ok('автозапуск увімкнено', [await settings.getAttribute('#autostart', 'aria-pressed'), run().includes('io.github.ytrnfhsy.drop')], (v) => v[0] === 'true' && v[1]);
await settings.click('#autostart'); await wait(500);
ok('автозапуск вимкнено', [await settings.getAttribute('#autostart', 'aria-pressed'), run().includes('io.github.ytrnfhsy.drop')], (v) => v[0] === 'false' && !v[1]);
await settings.keyboard.press('Escape');

spawn(exe, [...flags, join(music, 'Пісня 2.wav')], { stdio: 'ignore' }); await wait(3500);
ok('друга пісня з Провідника — у тому самому плеєрі', await state(), 'Пісня 2, грає');
await app.evaluate(() => under.destroy());
const closed = new Promise((r) => { app.process().on('exit', () => r(true)); });
await click(...await center(), true);
await menu.click('[data-pick=quit]').catch(() => {});
ok('вийти', await Promise.race([closed, wait(5000).then(() => false)]), true);
console.log('погано:', bad);
process.exit(bad ? 1 : 0);
