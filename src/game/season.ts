export const CURRENT_SEASON_ID = 's2';
export const CURRENT_SEASON_SHORT = 'S2';
export const CURRENT_SEASON_LABEL = 'S2 新赛季';

const SEASON_MARKER_KEY = 'neon_burst_season_id';

export const SEASON_STORAGE_KEYS = {
  bestScore: `neon_burst_${CURRENT_SEASON_ID}_best_score`,
  bestRoguelite: `neon_burst_${CURRENT_SEASON_ID}_best_roguelite`,
  bestZen: `neon_burst_${CURRENT_SEASON_ID}_best_zen`,
  unlockedTier: `neon_burst_${CURRENT_SEASON_ID}_unlocked_tier`,
  authUser: `neon_burst_${CURRENT_SEASON_ID}_auth_user`,
} as const;

const LEGACY_KEYS_TO_CLEAR = [
  'neon_burst_best_score',
  'neon_burst_best_roguelite',
  'neon_burst_best_zen',
  'neon_burst_unlocked_tier',
  'neon_burst_auth_user',
] as const;

/**
 * Ensures localStorage score/tier keys belong to the current season.
 * - Migrates a cached user identity (id + username) while resetting stale previous-season scores/tier.
 * - Clears legacy score/tier keys so old records cannot leak into the new season leaderboard.
 * - Intentionally preserves login session token, Meta Hero/Equipment progression, mute state, and tutorial history.
 */
export function ensureSeasonStorage(): void {
  try {
    if (typeof localStorage === 'undefined') {
      return;
    }
    if (localStorage.getItem(SEASON_MARKER_KEY) === CURRENT_SEASON_ID) {
      return;
    }

    if (!localStorage.getItem(SEASON_STORAGE_KEYS.authUser)) {
      const legacyUserRaw = localStorage.getItem('neon_burst_auth_user');
      if (legacyUserRaw) {
        try {
          const parsed = JSON.parse(legacyUserRaw) as { id?: unknown; username?: unknown };
          if (typeof parsed.id === 'string' && typeof parsed.username === 'string') {
            localStorage.setItem(
              SEASON_STORAGE_KEYS.authUser,
              JSON.stringify({
                id: parsed.id,
                username: parsed.username,
                unlockedTier: 1,
                bestScores: { roguelite: 0, zen: 0 },
              }),
            );
          }
        } catch {
          // Ignore malformed legacy user JSON
        }
      }
    }

    for (const key of LEGACY_KEYS_TO_CLEAR) {
      localStorage.removeItem(key);
    }

    localStorage.setItem(SEASON_MARKER_KEY, CURRENT_SEASON_ID);
  } catch {
    // Ignore storage errors in restricted environments
  }
}
