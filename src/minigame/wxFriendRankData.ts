/** Legacy WeChat leaderboard record wire format. The three existing keys belong
 * to the registered mini game; never create a preview/assisted/group rank key. */
export type FriendMode = 'roguelite' | 'zen' | 'protocol';
export const FRIEND_MODES = ['roguelite', 'zen', 'protocol'] as const;
export const friendKey = (mode: FriendMode) => 'nb_best_' + mode;
export interface FriendRow {
  score: number;
  wave: number;
  health?: number;
  turns?: number;
  points?: number;
}
export function isFriendMode(value: unknown): value is FriendMode {
  return FRIEND_MODES.some(mode => value === mode);
}
function count(value: unknown, min = 0): number | null {
  const n = typeof value === 'string' && /^[0-9]{1,16}$/.test(value) ? Number(value) : value;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min ? n : null;
}
function fields(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
}
/** Read the old score-alone fallback, but enforce the original rule for 0-heat
 * valid victories rather than treating zero heat as an empty or assisted row. */
export function readFriendRow(mode: FriendMode, encoded: unknown): FriendRow | null {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > 1024) return null;
  try {
    const data = fields(JSON.parse(encoded));
    if (!data || (data.assisted !== undefined && data.assisted !== false) ||
        (data.practice !== undefined && data.practice !== false)) return null;
    const wxgame = fields(data.wxgame);
    const wave = count(data.wave) ?? 0;
    if (mode !== 'protocol') {
      const score = count(wxgame?.score ?? data.score, 1);
      return score === null ? null : { score, wave };
    }
    const score = typeof wxgame?.score === 'number' ? count(wxgame.score) : null;
    const health = count(data.health, 1), turns = count(data.turns, 1), points = count(data.points, 1);
    return score !== null && data.cleared === true && wave === 15 &&
      health !== null && turns !== null && points !== null ? { score, wave, health, turns, points } : null;
  } catch { return null; }
}
/** Negative means a should appear ahead of b. Matches existing mode ranks. */
export function compareFriendRows(mode: FriendMode, a: FriendRow, b: FriendRow): number {
  return b.score - a.score || (mode === 'protocol'
    ? (b.health ?? 0) - (a.health ?? 0) || (a.turns ?? Infinity) - (b.turns ?? Infinity) || (b.points ?? 0) - (a.points ?? 0)
    : b.wave - a.wave);
}
export function sealFriendRow(mode: FriendMode, row: FriendRow, now = Date.now()): string | null {
  const text = JSON.stringify({
    wxgame: { score: row.score, update_time: Math.floor(now / 1000) },
    wave: row.wave,
    ...(mode === 'protocol' && { cleared: true, health: row.health, turns: row.turns, points: row.points }),
  });
  return readFriendRow(mode, text) ? text : null;
}
export function existingFriendValue(rows: unknown, key: string): { state: 'missing' | 'invalid' } | {state:'present'; value:string} {
  if (!Array.isArray(rows)) return { state: 'invalid' };
  // A malformed platform reply is not permission to overwrite cloud history.
  let found: string | undefined;
  for (const item of rows) {
    const kv = fields(item);
    if (!kv || typeof kv.key !== 'string' || typeof kv.value !== 'string') return { state: 'invalid' };
    if (kv.key !== key) continue;
    if (found !== undefined) return { state: 'invalid' };
    found = kv.value;
  }
  return found === undefined ? { state: 'missing' } : { state: 'present', value: found };
}
