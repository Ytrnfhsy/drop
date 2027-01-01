export const RELEASES_PAGE = 'https://github.com/Ytrnfhsy/drop/releases/latest';
const LATEST = 'https://api.github.com/repos/Ytrnfhsy/drop/releases/latest';

const parse = (version: string) => /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(version)?.slice(1).map(Number);

/** Чи `next` новіша за `current`; незрозумілі й пробні версії не рахуються. */
export function isNewer(next: string, current: string): boolean {
  const [a, b] = [parse(next), parse(current)];
  if (!a || !b) return false;
  const i = a.findIndex((v, k) => v !== b[k]);
  return i >= 0 && a[i] > b[i];
}

/** Номер новішої версії або null. Без мережі чи відповіді просто мовчить. */
export async function findUpdate(current: string, get: (url: string, init: RequestInit) => Promise<Response>): Promise<string | null> {
  try {
    const answer = await get(LATEST, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000) });
    if (!answer.ok) return null;
    const tag = String(((await answer.json()) as { tag_name?: unknown }).tag_name);
    return isNewer(tag, current) ? tag.replace(/^v/, '') : null;
  } catch { return null; }
}
