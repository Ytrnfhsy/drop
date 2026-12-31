import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Рядок Exec за правилами desktop-файлів: лапки, екрановані особливі знаки, подвоєний відсоток. */
const quote = (path: string) => `"${path.replace(/(["`$\\])/g, '\\$1').replaceAll('\\', '\\\\').replaceAll('%', '%%')}"`;

export const desktopEntry = (program: string) => `[Desktop Entry]
Type=Application
Name=NX Крапля
Exec=${quote(program)}
Icon=nx-player
X-GNOME-Autostart-enabled=true
`;

/** Запуск разом із системою: файл у теці автозапуску, яку читають усі робочі столи. */
export function setAutostart(file: string, program: string, on: boolean): void {
  if (!on) return rmSync(file, { force: true });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, desktopEntry(program));
}

export const hasAutostart = (file: string) => existsSync(file);
