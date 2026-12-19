import { COMBAT_RULESET } from '../practice/p2/game/ruleset';
import {
  readWeeklyShotClock,
  weeklyShotIssueIdentity,
  type WeeklyShotIssue,
  type WeeklyShotPuzzleIdentity,
} from '../practice/p2/game/weeklyShotRotation';
import { getWx, type WxApi } from './wxShim';
import { isPrivateWxStorage, wxNativeStorageKey } from './wxStorage';

export const WEEKLY_SHOT_BEST_KEY_PREFIX = 'neon_burst_wx_weekly_shot_best_v1:';

export interface WeeklyShotAttempt {
  readonly issueId: string;
}

export interface WeeklyShotFinish extends WeeklyShotPuzzleIdentity {
  readonly shotsUsed: number;
  readonly targetHp: number;
  readonly outcome: 'cleared' | 'failed' | 'abandoned' | null;
  readonly failureReason: 'shots-exhausted' | 'target-unavailable' | null;
}

export type WeeklyShotWriteResult =
  'saved' | 'unchanged' | 'ignored' | 'invalid-clock' | 'unavailable' | 'protected';

type IssueIdentity = NonNullable<ReturnType<typeof weeklyShotIssueIdentity>>;
type StorageRead =
  { kind: 'missing' | 'unavailable' | 'protected' } |
  { kind: 'best'; shots: number };

const attempts = new WeakMap<WeeklyShotAttempt, { issue: IssueIdentity; openedAtMs: number }>();

function nativeKey(issue: IssueIdentity): string {
  return wxNativeStorageKey(WEEKLY_SHOT_BEST_KEY_PREFIX +
    COMBAT_RULESET + ':' + issue.issueId + ':' + issue.id + ':v' + issue.version);
}

function privateWx(): WxApi | null {
  // No Web fallback, unprefixed storage, or attempt to enable an account.
  return isPrivateWxStorage() ? getWx() : null;
}

function readBest(wx: WxApi, key: string, limit: number): StorageRead {
  if (typeof wx.getStorageSync !== 'function') return { kind: 'unavailable' };
  try {
    const raw = wx.getStorageSync(key);
    // WeChat reports a missing slot as ''. Do not enumerate old keys to
    // distinguish that native sentinel from a pre-existing zero-byte value.
    if (raw === '' || raw === undefined) return { kind: 'missing' };
    if (typeof raw === 'string' && /^[1-3]$/.test(raw) && Number(raw) <= limit) {
      return { kind: 'best', shots: Number(raw) };
    }
    return { kind: 'protected' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export function readWeeklyShotBest(issue: WeeklyShotIssue): number | null {
  const identity = weeklyShotIssueIdentity(issue);
  const wx = privateWx();
  if (!identity || !wx) return null;
  const entry = readBest(wx, nativeKey(identity), identity.shotLimit);
  return entry.kind === 'best' ? entry.shots : null;
}

/** Capture the selected issue before gameplay, and use a fresh attempt for
 * each replay of that same entry. An already selected issue remains valid
 * even if a rollover makes it disappear from the three-entry picker. */
export function openWeeklyShotAttempt(issue: WeeklyShotIssue, nowMs?: number): WeeklyShotAttempt | null {
  const identity = weeklyShotIssueIdentity(issue);
  const now = readWeeklyShotClock(nowMs);
  if (!identity || now === null || now < identity.startsAtMs) return null;
  const attempt = Object.freeze({ issueId: identity.issueId });
  attempts.set(attempt, { issue: identity, openedAtMs: now });
  return attempt;
}

export function recordWeeklyShotResult(
  attempt: WeeklyShotAttempt | null,
  finish: WeeklyShotFinish | null | undefined,
  nowMs?: number,
): WeeklyShotWriteResult {
  if (!attempt || !finish) return 'ignored';
  const opened = attempts.get(attempt);
  if (!opened) return 'ignored';
  const { issue, openedAtMs } = opened;
  if (finish.id !== issue.id || finish.version !== issue.version ||
    finish.seed !== issue.seed || finish.shotLimit !== issue.shotLimit) return 'ignored';
  if (finish.outcome !== 'cleared' && finish.outcome !== 'failed' && finish.outcome !== 'abandoned') return 'ignored';

  // Consume this attempt once, including on a failed or abandoned terminal
  // result. Repeated paints/callbacks can neither retry a write nor amend it.
  attempts.delete(attempt);
  if (finish.outcome !== 'cleared' || finish.targetHp !== 0 || finish.failureReason !== null ||
    !Number.isSafeInteger(finish.shotsUsed) || finish.shotsUsed < 1 || finish.shotsUsed > issue.shotLimit) return 'ignored';
  const now = readWeeklyShotClock(nowMs);
  if (now === null || now < openedAtMs) return 'invalid-clock';
  const wx = privateWx();
  if (!wx || typeof wx.setStorageSync !== 'function') return 'unavailable';
  const key = nativeKey(issue);
  const previous = readBest(wx, key, issue.shotLimit);
  if (previous.kind === 'protected' || previous.kind === 'unavailable') return previous.kind;
  if (previous.kind === 'best' && previous.shots <= finish.shotsUsed) return 'unchanged';
  try {
    // One small number per issue/puzzle/ruleset; no profile, timestamp,
    // attempt IDs, completion history, migration, or synchronization.
    wx.setStorageSync(key, String(finish.shotsUsed));
    const checked = readBest(wx, key, issue.shotLimit);
    return checked.kind === 'best' && checked.shots === finish.shotsUsed ? 'saved' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}
