import { scratchStorage as localStorage } from '../scratch';
/**
 * Weekly Season Clock (Asia/Shanghai, UTC+8)
 *
 * - S0 (Pre-Season Archive): all records before 2026-12-13 00:00:00 +08:00 are preserved READ-ONLY.
 * - S1 launches officially at 2026-12-13 00:00:00 +08:00 (Sunday 00:00) with scores starting from 0.
 * - Every season S1, S2, S3... lasts 1 week:
 *     - Active window: Every Sunday 00:00:00 -> Saturday 23:00:00 (UTC+8)
 *     - Settlement window: Saturday 23:00:00 -> Sunday 00:00:00 (UTC+8, 1 hour read-only)
 * - Every ended season remains permanently viewable as a READ-ONLY historical leaderboard.
 */

export const S1_START_UTC_MS = Date.UTC(2026, 11, 12, 16, 0, 0); // 2026-12-13 00:00:00 +08:00 (Sunday)
export const SEASON_WEEK_MS = 7 * 24 * 60 * 60 * 1000; // 168 hours
export const SEASON_ACTIVE_MS = (6 * 24 + 23) * 60 * 60 * 1000; // 167 hours (Sun 00:00 -> Sat 23:00)
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface SeasonWindow {
  seasonNumber: number; // 0 = S0 Pre-Season, 1 = S1, 2 = S2, ...
  seasonId: string; // 's0', 's1', 's2', ...
  shortLabel: string; // 'S0', 'S1', ...
  titleLabel: string; // 'S0 季前赛', 'S1 赛季', ...
  startsAtMs: number;
  endsAtMs: number;
  nextStartsAtMs: number;
  rangeLabel: string;
}

export interface SeasonState extends SeasonWindow {
  isSettling: boolean;
  isCurrentReadOnly: boolean;
  writableSeasonId: string | null;
  nextSeasonNumber: number;
  nextSeasonId: string;
  msUntilTransition: number;
}

export interface SeasonStorageKeys {
  bestScore: string;
  bestRoguelite: string;
  bestZen: string;
  unlockedTier: string;
  authUser: string;
}

export const SEASON_MARKER_KEY = 'neon_burst_season_id';

const LEGACY_KEYS_TO_CLEAR = [
  'neon_burst_best_score',
  'neon_burst_best_roguelite',
  'neon_burst_best_zen',
  'neon_burst_unlocked_tier',
  'neon_burst_auth_user',
] as const;

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function formatShanghaiDateTime(utcMs: number): string {
  const shifted = new Date(utcMs + SHANGHAI_OFFSET_MS);
  const m = pad2(shifted.getUTCMonth() + 1);
  const d = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  return `${m}/${d} ${hh}:${mm}`;
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) {
    return `${days}天${hours}小时`;
  }
  if (hours > 0) {
    return `${hours}小时${pad2(mins)}分`;
  }
  return `${mins}分${pad2(secs)}秒`;
}

export function getSeasonWindow(seasonNumber: number): SeasonWindow {
  const n = Math.max(0, Math.floor(seasonNumber));
  if (n === 0) {
    const startsAtMs = S1_START_UTC_MS - SEASON_WEEK_MS;
    const endsAtMs = startsAtMs + SEASON_ACTIVE_MS;
    return {
      seasonNumber: 0,
      seasonId: 's0',
      shortLabel: 'S0',
      titleLabel: 'S0 季前赛',
      startsAtMs,
      endsAtMs,
      nextStartsAtMs: S1_START_UTC_MS,
      rangeLabel: '季前历史存档（已封榜）',
    };
  }
  const startsAtMs = S1_START_UTC_MS + (n - 1) * SEASON_WEEK_MS;
  const endsAtMs = startsAtMs + SEASON_ACTIVE_MS;
  const nextStartsAtMs = startsAtMs + SEASON_WEEK_MS;
  return {
    seasonNumber: n,
    seasonId: `s${n}`,
    shortLabel: `S${n}`,
    titleLabel: `S${n} 赛季`,
    startsAtMs,
    endsAtMs,
    nextStartsAtMs,
    rangeLabel: `${formatShanghaiDateTime(startsAtMs)} ~ ${formatShanghaiDateTime(endsAtMs)}`,
  };
}

export function getSeasonState(nowMs: number = Date.now()): SeasonState {
  if (nowMs < S1_START_UTC_MS) {
    const win = getSeasonWindow(0);
    return {
      ...win,
      isSettling: true,
      isCurrentReadOnly: true,
      writableSeasonId: null,
      nextSeasonNumber: 1,
      nextSeasonId: 's1',
      msUntilTransition: Math.max(0, S1_START_UTC_MS - nowMs),
    };
  }

  const elapsed = nowMs - S1_START_UTC_MS;
  const weekIdx = Math.floor(elapsed / SEASON_WEEK_MS);
  const seasonNumber = weekIdx + 1;
  const offsetInWeek = elapsed - weekIdx * SEASON_WEEK_MS;
  const win = getSeasonWindow(seasonNumber);

  const isSettling = offsetInWeek >= SEASON_ACTIVE_MS;
  const writableSeasonId = isSettling ? null : win.seasonId;
  const nextSeasonNumber = seasonNumber + 1;
  const msUntilTransition = isSettling
    ? Math.max(0, win.nextStartsAtMs - nowMs)
    : Math.max(0, win.endsAtMs - nowMs);

  return {
    ...win,
    isSettling,
    isCurrentReadOnly: isSettling,
    writableSeasonId,
    nextSeasonNumber,
    nextSeasonId: `s${nextSeasonNumber}`,
    msUntilTransition,
  };
}

export function parseSeasonNumber(seasonId: string): number | null {
  const m = /^s(0|[1-9][0-9]*)$/.exec(seasonId.trim().toLowerCase());
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function listVisibleSeasonWindows(nowMs: number = Date.now()): SeasonWindow[] {
  const st = getSeasonState(nowMs);
  const list: SeasonWindow[] = [];
  for (let n = st.seasonNumber; n >= 0; n--) {
    list.push(getSeasonWindow(n));
  }
  return list;
}

export function getSeasonStorageKeys(seasonId: string): SeasonStorageKeys {
  const safeId = /^s(0|[1-9][0-9]*)$/.test(seasonId) ? seasonId : 's1';
  return {
    bestScore: `neon_burst_${safeId}_best_score`,
    bestRoguelite: `neon_burst_${safeId}_best_roguelite`,
    bestZen: `neon_burst_${safeId}_best_zen`,
    unlockedTier: `neon_burst_${safeId}_unlocked_tier`,
    authUser: `neon_burst_${safeId}_auth_user`,
  };
}

export function getActiveStorageSeasonId(nowMs: number = Date.now()): string {
  const st = getSeasonState(nowMs);
  // Before S1 launches (S0 archive) or during Sat 23:00-Sun 00:00 settlement,
  // isolate local storage under the upcoming season so prior scores never leak forward.
  return st.writableSeasonId ?? st.nextSeasonId;
}

export function getCurrentSeasonStorageKeys(nowMs: number = Date.now()): SeasonStorageKeys {
  return getSeasonStorageKeys(getActiveStorageSeasonId(nowMs));
}

/**
 * Ensures localStorage score/tier keys match the active weekly season.
 * - Migrates a cached user identity (id + username) while resetting stale previous-season scores/tier.
 * - Removes previous-season score/tier keys so old records cannot leak into a fresh season.
 * - Preserves login session token, Meta Hero/Equipment progression, mute state, and tutorial history.
 */
export function ensureSeasonStorage(nowMs: number = Date.now()): string {
  const targetSeasonId = getActiveStorageSeasonId(nowMs);
  const targetKeys = getSeasonStorageKeys(targetSeasonId);

  try {
    if (typeof localStorage === 'undefined') {
      return targetSeasonId;
    }

    const prevSeasonId = localStorage.getItem(SEASON_MARKER_KEY);
    if (prevSeasonId === targetSeasonId) {
      return targetSeasonId;
    }

    // Preserve logged-in player identity (id + username) across season rollovers without carrying over old scores/tier.
    if (!localStorage.getItem(targetKeys.authUser)) {
      const prevAuthKey =
        prevSeasonId && /^s(0|[1-9][0-9]*)$/.test(prevSeasonId)
          ? getSeasonStorageKeys(prevSeasonId).authUser
          : 'neon_burst_auth_user';
      const prevUserRaw =
        localStorage.getItem(prevAuthKey) ?? localStorage.getItem('neon_burst_auth_user');
      if (prevUserRaw) {
        try {
          const parsed = JSON.parse(prevUserRaw) as { id?: unknown; username?: unknown };
          if (typeof parsed.id === 'string' && typeof parsed.username === 'string') {
            localStorage.setItem(
              targetKeys.authUser,
              JSON.stringify({
                id: parsed.id,
                username: parsed.username,
                unlockedTier: 1,
                bestScores: { roguelite: 0, zen: 0 },
              }),
            );
          }
        } catch {
          // Ignore malformed cached user JSON
        }
      }
    }

    for (const key of LEGACY_KEYS_TO_CLEAR) {
      localStorage.removeItem(key);
    }
    if (
      prevSeasonId &&
      prevSeasonId !== targetSeasonId &&
      /^s(0|[1-9][0-9]*)$/.test(prevSeasonId)
    ) {
      const oldKeys = getSeasonStorageKeys(prevSeasonId);
      localStorage.removeItem(oldKeys.bestScore);
      localStorage.removeItem(oldKeys.bestRoguelite);
      localStorage.removeItem(oldKeys.bestZen);
      localStorage.removeItem(oldKeys.unlockedTier);
      localStorage.removeItem(oldKeys.authUser);
    }

    localStorage.setItem(SEASON_MARKER_KEY, targetSeasonId);
  } catch {
    // Ignore storage errors in restricted environments
  }

  return targetSeasonId;
}
