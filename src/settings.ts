/** Те, що можна змінити у віконці налаштувань. */
export interface Settings {
  /** Розмір краплі відносно звичайного. */
  size: number;
  /** 0 — видно лише обкладинку, 1 — крізь краплю добре видно й вікна під нею. */
  clarity: number;
  /** Сила пульсації великої краплі. */
  pulse: number;
  /** Висота стрибків маленьких крапель; 0 — без них. */
  jumps: number;
  /** Після запуску продовжувати останню пісню. */
  resume: boolean;
}

export const DEFAULTS: Settings = { size: 1, clarity: 0, pulse: 1, jumps: 1, resume: true };
export const LIMITS = { size: [0.75, 1.4], clarity: [0, 1], pulse: [0, 1.5], jumps: [0, 1.5] } as const;

/** Бере з чужих даних лише те, що схоже на налаштування. */
export function cleanSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULTS };
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const [low, high] = LIMITS[key];
    const v = r[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(high, Math.max(low, v));
  }
  if (typeof r.resume === 'boolean') out.resume = r.resume;
  return out;
}
