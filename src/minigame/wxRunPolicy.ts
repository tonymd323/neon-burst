import { COMBAT_RULESET } from '../game/ruleset';
import { getActiveStorageSeasonId } from '../game/season';

export type WxRecordScope = 'private' | 'ranked';

// Internal P0/P1 builds must not publish a score or read friend data, even on
// real WeChat. An explicit future release decision must change this policy.
export const WX_BUILD_POLICY: Readonly<{ scope: WxRecordScope; friendSync: boolean }> =
  Object.freeze({ scope: 'private', friendSync: false });

export interface WxRunOrigin {
  ruleset: typeof COMBAT_RULESET;
  scope: WxRecordScope;
  startedAt: number;
  seasonId: string;
}

export function createRunOrigin(scope: WxRecordScope, startedAt = Date.now()): WxRunOrigin {
  return { ruleset: COMBAT_RULESET, scope, startedAt, seasonId: getActiveStorageSeasonId(startedAt) };
}

export function isRunOrigin(input: unknown): input is WxRunOrigin {
  if (!input || typeof input !== 'object') return false;
  const p = input as Partial<WxRunOrigin>;
  return p.ruleset === COMBAT_RULESET && (p.scope === 'private' || p.scope === 'ranked') &&
    Number.isSafeInteger(p.startedAt) && p.startedAt! >= 0 && p.startedAt! <= 8.64e15 &&
    p.seasonId === getActiveStorageSeasonId(p.startedAt);
}
