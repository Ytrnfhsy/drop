import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
const node = { bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'koffi'], logLevel: 'warning' };
await Promise.all([
  build({ ...node, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.cjs' }),
  build({ ...node, entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.cjs' }),
  build({
    bundle: true, platform: 'browser', format: 'esm', target: 'chrome140', logLevel: 'warning',
    entryPoints: ['src/renderer/drop.ts'], outfile: 'dist/drop.js',
  }),
  copyFile('src/renderer/index.html', 'dist/index.html'),
]);
