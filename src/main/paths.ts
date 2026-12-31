import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Файлові менеджери передають пісні адресами file://, а термінал — звичайними шляхами. */
export function localPath(arg: string, cwd: string): string {
  if (/^file:\/\//i.test(arg)) {
    try { return fileURLToPath(arg); } catch { /* зіпсована адреса — хай буде шляхом */ }
  }
  return resolve(cwd, arg);
}
