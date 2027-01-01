// Чи оновлює себе встановлений плеєр: node test/update.mjs <drop> <тека з новою версією 9.9.9> <знімок>
// Адресу http://127.0.0.1:8765 треба заздалегідь записати в resources/app-update.yml плеєра.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';

const [exe, feed, shot] = process.argv.slice(2);
const windows = process.platform === 'win32';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (name, value, good) => {
  const fine = typeof good === 'function' ? good(value) : value === good;
  if (!fine) bad++;
  console.log(fine ? 'OK ' : 'BAD', name, JSON.stringify(value));
};
const until = async (check, seconds) => {
  for (let i = 0; i < seconds * 4; i++) { const v = await check(); if (v) return v; await wait(250); }
  return false;
};

let broken = true;
createServer((req, res) => {
  const file = join(feed, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (broken || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-length': statSync(file).size });
  // Не миттєво, щоб було видно поступ.
  const data = createReadStream(file, { highWaterMark: 4 << 20 });
  data.on('data', (part) => { data.pause(); res.write(part); setTimeout(() => data.resume(), 80); });
  data.on('end', () => res.end());
}).listen(8765, '127.0.0.1');

const pcm = Buffer.alloc(44 + 44100 * 120);
pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(22050, 24); pcm.writeUInt32LE(44100, 28);
pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(pcm.length - 44, 40);
const song = join(mkdtempSync(join(tmpdir(), 'drop-')), 'Пісня.wav');
writeFileSync(song, pcm);

const app = await _electron.launch({ executablePath: exe, args: ['--disable-audio-output', song] });
const page = await app.firstWindow();
const before = await app.evaluate(({ app: a }) => a.getVersion());
const memory = join(await app.evaluate(({ app: a }) => a.getPath('userData')), 'memory.json');
await app.evaluate(({ net, dialog }) => {
  net.fetch = async () => new Response('{"tag_name":"v9.9.9"}');
  globalThis.asked = [];
  dialog.showMessageBox = async (o) => { asked.push(o.message); return { response: 1 }; };
});
await until(() => page.evaluate(() => document.querySelector('canvas').ariaLabel.includes('грає')), 10);
await wait(10500); // перша перевірка — за 10 секунд після запуску
const opening = app.waitForEvent('window');
await app.evaluate(({ ipcMain }) => { ipcMain.emit('menu'); });
const menu = await opening;
await wait(800);
const row = () => menu.evaluate(() => document.querySelector('[data-pick=update]').textContent.trim());
const press = () => menu.evaluate(() => document.querySelector('[data-pick=update]').click());
ok(`меню ${before} пропонує оновлення`, await row(), 'Оновити до 9.9.9');

await press(); await wait(2500);
ok('немає зв’язку — пояснення', await app.evaluate(() => asked), (v) => v.length === 1);
ok('  і можна спробувати ще', await row(), 'Оновити до 9.9.9');
broken = false;

const gone = new Promise((r) => { app.process().on('exit', () => r(true)); });
await app.evaluate(({ ipcMain }) => { ipcMain.emit('menu'); }); await wait(500);
await press();
ok('видно поступ', await until(async () => { const t = await row(); return /^Завантажую… [1-9]\d?%$/.test(t) && t; }, 20), (v) => !!v);
await menu.screenshot({ path: shot });
if (process.env.PKEXEC_CANCELS) { // першого разу людина закрила вікно з паролем
  ok('пароль не введено — можна ще раз', await until(async () => existsSync(process.env.PKEXEC_CANCELS) && await row() === 'Оновити до 9.9.9', 60), true);
  ok('  і без вікна з помилкою', await app.evaluate(() => asked.length), 1);
  await press();
}
ok('старий плеєр закрився', await Promise.race([gone, wait(90_000).then(() => false)]), true);

const running = () => {
  try {
    return windows ? execFileSync('tasklist', ['/FI', 'IMAGENAME eq drop.exe']).toString().includes('drop.exe')
      : execFileSync('pgrep', ['-f', 'type=renderer.*drop|drop.*type=renderer']).length > 0;
  } catch { return false; }
};
ok('новий запустився сам', await until(running, 60), true);
const read = () => { try { return JSON.parse(readFileSync(memory, 'utf8')); } catch { return {}; } };
await wait(9000);
const first = read();
ok('памʼятає пісню', first.current, song);
ok('оновився один раз, позначку знято', first.playOn, false);
if (!windows) { // на сервері з Windows немає звукової карти, і без неї пісня стоїть
  await wait(7000);
  ok('пісня грає далі', [first.seconds, read().seconds], ([a, b]) => a > 8 && b > a);
}
console.log('погано:', bad);
process.exit(bad ? 1 : 0);
