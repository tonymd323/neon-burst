export type LeaderboardMode = 'roguelite' | 'zen';

export interface ValidatedScorePayload {
  mode: LeaderboardMode;
  score: number;
  wave: number;
  crisisTier: number;
  starterCore: string;
  topPerks: string;
  maxCombo: number;
  victory: boolean;
  durationSec: number;
}

const USERNAME_RE = /^[A-Za-z0-9_\-\u4e00-\u9fa5]{2,16}$/;
const ALLOWED_STARTERS = new Set(['', 'thunder_core', 'phantom_core', 'fusion_core']);

export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!USERNAME_RE.test(trimmed)) return null;
  return trimmed;
}

export function isValidPassword(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 4 && raw.length <= 64;
}

export function maxPlausibleScore(
  mode: LeaderboardMode,
  wave: number,
  crisisTier: number,
): number {
  const safeWave = Math.max(1, Math.min(999, Math.floor(wave)));
  const tier = mode === 'roguelite' ? Math.max(0, Math.min(4, Math.floor(crisisTier) - 1)) : 0;
  const factor = [1, 1.3, 1.65, 2.1, 2.8][tier]! * [1, 1.2, 1.45, 1.75, 2.15][tier]!;
  const stage = mode === 'zen' ? 1
    : safeWave <= 5 ? 1 + (safeWave - 1) * 0.09
    : safeWave <= 10 ? 1.55 + (safeWave - 6) * 0.14
    : safeWave <= 15 ? 2.35 + (safeWave - 11) * 0.18
    : 3.45 * Math.pow(1.13, Math.min(160, safeWave - 16));
  const bound = (6000 + safeWave * safeWave * 500 + safeWave * 4000) * 3.6 * factor * stage;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.round(bound));
}

export function validateScorePayload(
  body: unknown,
): { ok: true; data: ValidatedScorePayload } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: '请求格式无效' };
  }
  const obj = body as Record<string, unknown>;

  const mode = obj.mode;
  if (mode !== 'roguelite' && mode !== 'zen') {
    return { ok: false, error: '无效的游戏模式' };
  }

  const rawScore = Number(obj.score);
  const rawWave = Number(obj.wave);
  const rawTier = obj.crisisTier === undefined ? 1 : Number(obj.crisisTier);
  const rawMaxCombo = obj.maxCombo === undefined ? 0 : Number(obj.maxCombo);
  const rawDuration = obj.durationSec === undefined ? 0 : Number(obj.durationSec);
  const victory = Boolean(obj.victory);

  if (typeof obj.score !== 'number' || !Number.isSafeInteger(rawScore) || rawScore < 0) {
    return { ok: false, error: '分数无效' };
  }
  if (!Number.isFinite(rawWave) || rawWave < 1 || rawWave > 999) {
    return { ok: false, error: '波次超出合法范围' };
  }
  if (!Number.isFinite(rawTier) || rawTier < 1 || rawTier > 5) {
    return { ok: false, error: '危机等级无效' };
  }
  if (!Number.isFinite(rawMaxCombo) || rawMaxCombo < 0 ||
      rawMaxCombo > Math.max(50000, Math.min(5000000, Math.floor(rawWave) * 10000))) {
    return { ok: false, error: '连击数异常' };
  }
  if (!Number.isFinite(rawDuration) || rawDuration < 0 || rawDuration > 86400 * 7) {
    return { ok: false, error: '对局时长无效' };
  }

  const score = Math.floor(rawScore);
  const wave = Math.floor(rawWave);
  const crisisTier = mode === 'roguelite' ? Math.floor(rawTier) : 1;
  const maxCombo = Math.floor(rawMaxCombo);
  const durationSec = Math.floor(rawDuration);

  const minDuration = wave <= 1 ? 0 : Math.min(1800, Math.max(1, Math.floor((wave - 1) * 0.6)));
  if (durationSec < minDuration) {
    return { ok: false, error: '对局时长过短，未通过校验' };
  }

  if (score > maxPlausibleScore(mode, wave, crisisTier)) {
    return { ok: false, error: '得分超出合理阈值，未通过校验' };
  }

  if (victory && mode === 'roguelite' && wave < 15) {
    return { ok: false, error: '通关波次不足 15 波' };
  }

  const starterCore = typeof obj.starterCore === 'string' && ALLOWED_STARTERS.has(obj.starterCore)
    ? obj.starterCore
    : '';
  const topPerks = typeof obj.topPerks === 'string'
    ? obj.topPerks.trim().slice(0, 48)
    : '';

  return {
    ok: true,
    data: {
      mode,
      score,
      wave,
      crisisTier,
      starterCore,
      topPerks,
      maxCombo,
      victory,
      durationSec,
    },
  };
}
