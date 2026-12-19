/**
 * The weekly-shot calendar is independent from the old Sunday season clock.
 * Issue zero starts on Monday 2026-12-14 at 00:00 Beijing time (UTC+8).
 */
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ANCHOR_MS = Date.UTC(2026, 11, 13, 16);
// Offline calendar guardrails: reject epoch/reset, non-finite and implausible
// clocks. There is deliberately no external clock or account dependency.
const MIN_CLOCK_MS = Date.UTC(2020, 0, 1);
const MAX_CLOCK_MS = Date.UTC(2101, 0, 1);

/** Published issue order and versions are immutable. To revise a board,
 * add a future-effective rotation and keep these historical versions intact. */
const ROTATION_V1 = [
  { id: 'clean-hit', version: 1 },
  { id: 'left-wall', version: 1 },
  { id: 'three-stage', version: 1 },
] as const;

export interface WeeklyShotPuzzleIdentity {
  readonly id: string;
  readonly version: number;
  readonly seed: number;
  readonly shotLimit: 1 | 2 | 3;
}

export interface WeeklyShotIssue<P extends WeeklyShotPuzzleIdentity = WeeklyShotPuzzleIdentity> {
  readonly issueId: string; // ISO date of the issue's Beijing Monday.
  readonly puzzle: P;
}

interface IssuedWeeklyShotIdentity extends WeeklyShotPuzzleIdentity {
  readonly issueId: string;
  readonly startsAtMs: number;
}

// Only live local picker entries can name a storage bucket. Saving an ID from
// a surface label or recreating an entry from arbitrary JSON would not suffice.
const issued = new WeakMap<object, IssuedWeeklyShotIdentity>();

export function readWeeklyShotClock(nowMs?: number): number | null {
  try {
    const now = nowMs === undefined ? Date.now() : nowMs;
    return Number.isSafeInteger(now) && now >= MIN_CLOCK_MS && now < MAX_CLOCK_MS ? now : null;
  } catch {
    return null;
  }
}

export function weeklyShotIssueIdentity(issue: unknown): IssuedWeeklyShotIdentity | null {
  return typeof issue === 'object' && issue !== null ? issued.get(issue) ?? null : null;
}

export function listWeeklyShotIssues<P extends WeeklyShotPuzzleIdentity>(
  pool: readonly P[],
  nowMs?: number,
): readonly WeeklyShotIssue<P>[] {
  const now = readWeeklyShotClock(nowMs);
  if (now === null || pool.length !== ROTATION_V1.length) return [];
  for (let i = 0; i < ROTATION_V1.length; i++) {
    const puzzle = pool[i];
    const pinned = ROTATION_V1[i];
    if (!puzzle || puzzle.id !== pinned.id || puzzle.version !== pinned.version ||
      !Number.isSafeInteger(puzzle.seed) || puzzle.seed < 0 || puzzle.seed > 0xffffffff ||
      (puzzle.shotLimit !== 1 && puzzle.shotLimit !== 2 && puzzle.shotLimit !== 3)) return [];
  }
  const current = Math.floor((now - ANCHOR_MS) / WEEK_MS);
  const n = ROTATION_V1.length;
  return Object.freeze([0, 1, 2].map(offset => {
    const week = current - offset;
    const startsAtMs = ANCHOR_MS + week * WEEK_MS;
    const issueId = new Date(startsAtMs + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
    const puzzle = pool[((week % n) + n) % n];
    const issue = Object.freeze({ issueId, puzzle });
    issued.set(issue, Object.freeze({
      issueId, startsAtMs, id: puzzle.id, version: puzzle.version, seed: puzzle.seed, shotLimit: puzzle.shotLimit,
    }));
    return issue;
  }));
}
