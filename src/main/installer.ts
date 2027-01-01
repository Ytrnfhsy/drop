import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Чим установлено плеєр: electron-builder лишає про це позначку. */
export function packageType(resources: string): 'rpm' | 'deb' | null {
  try {
    const type = readFileSync(join(resources, 'package-type'), 'utf8').trim();
    return type === 'rpm' || type === 'deb' ? type : null;
  } catch { return null; }
}

const has = (program: string) => ['/usr/bin', '/usr/sbin', '/bin'].some((dir) => existsSync(join(dir, program)));

/** Команда, що ставить завантажений файл засобами системи, разом із залежностями. */
export function installCommand(type: 'rpm' | 'deb', file: string, root: boolean, exists = has): string[] {
  const how = type === 'deb' ? ['apt-get', 'install', '-y', file]
    : exists('dnf') ? ['dnf', 'install', '-y', '--nogpgcheck', file]
      : ['zypper', '--non-interactive', 'install', '--allow-unsigned-rpm', file];
  // pkexec показує звичайне системне вікно з паролем.
  return root ? how : ['pkexec', ...how];
}

/** Повертає false, якщо людина передумала вводити пароль. */
export function installPackage(type: 'rpm' | 'deb', file: string): Promise<boolean> {
  const [program, ...args] = installCommand(type, file, process.getuid?.() === 0);
  return new Promise((done, fail) => {
    execFile(program, args, { maxBuffer: 16e6 }, (error, _out, problems) => {
      if (!error) done(true);
      else if (program === 'pkexec' && error.code === 126) done(false);
      else fail(new Error(problems.trim().split('\n').slice(-4).join('\n') || error.message));
    });
  });
}

/**
 * Запускає плеєр знову, щойно закриється цей. Не app.relaunch: той працює через
 * файли самого плеєра, а їх щойно замінила нова версія.
 */
export function startAfterExit(program: string, args: string[]): void {
  const script = 'while kill -0 "$1" 2>/dev/null; do sleep 0.1; done; shift; exec "$@"';
  spawn('/bin/sh', ['-c', script, 'sh', String(process.pid), program, ...args], { detached: true, stdio: 'ignore', cwd: '/' }).unref();
}
