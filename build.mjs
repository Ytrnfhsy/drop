import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
const node = { bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'koffi'], logLevel: 'warning' };
await Promise.all([
  build({ ...node, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.cjs' }),
  build({ ...node, entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.cjs' }),
  build({
    bundle: true, platform: 'browser', format: 'esm', target: 'chrome140', logLevel: 'warning',
    entryPoints: ['src/renderer/drop.ts', 'src/renderer/settings.ts', 'src/renderer/menu.ts'], outdir: 'dist',
  }),
  copyFile('src/renderer/index.html', 'dist/index.html'),
  copyFile('src/renderer/player.css', 'dist/player.css'),
  copyFile('src/renderer/menu.html', 'dist/menu.html'),
  copyFile('src/renderer/settings.html', 'dist/settings.html'),
]);
