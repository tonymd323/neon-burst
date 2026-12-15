import type { GameSnapshot } from '../game/types';
import { protocolHeat, type ProtocolConfig } from '../game/protocol';
import { readWxText, writeWxText } from './wxCheckpoint';
import { COMBAT_RULESET } from '../game/ruleset';
import { isRunOrigin, WX_BUILD_POLICY, type WxRecordScope, type WxRunOrigin } from './wxRunPolicy';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// 2026-12-13 00:00 Shanghai, a Sunday boundary shared with the season clock.
const WEEK_EPOCH = Date.UTC(2026, 11, 12, 16);
const LEGACY_WEEKLY_PREFIX = 'neon_burst_wx_weekly_v1_';
// Opening rotation verified with all three cores, followed by generated weeks.
const OPENING_SEEDS = [
  1459, 3300, 3263, 3339,
  3305, 3523, 3328, 3533,
];
const HERO = 'inkling_ace';
const WEAPON = 'splat_nozzle';

const HEAT_8: ProtocolConfig = {
  levels: { armor: 1, elite: 1, revenge: 1, rush: 1, wall: 1, ration: 1 },
  buffs: [], hero: HERO, weapon: WEAPON,
};
const HEAT_16: ProtocolConfig = {
  levels: { extreme: 2, clock: 2, traps: 2, elite: 1, armor: 1, wall: 1 },
  buffs: [], hero: HERO, weapon: WEAPON,
};

function weekIndex(now: number): number {
  return Math.floor((now - WEEK_EPOCH) / WEEK_MS);
}

function configFor(index: number): ProtocolConfig {
  const base = (index & 1) === 0 ? HEAT_8 : HEAT_16;
  const seed = OPENING_SEEDS[index] ?? ((0x6d2b79f5 ^ Math.imul(index, 0x9e3779b1)) >>> 0);
  return { ...base, levels: { ...base.levels }, buffs: [...base.buffs], seed };
}

export function getWeeklyConfig(now: number = Date.now()): ProtocolConfig {
  return configFor(weekIndex(now));
}

export function weeklyTitle(now: number = Date.now()): string {
  const config = getWeeklyConfig(now);
  return `本周逆火·${protocolHeat(config)}热`;
}

function sameConfig(actual: ProtocolConfig, expected: ProtocolConfig): boolean {
  const stable = (value: Record<string, number>) => JSON.stringify(
    Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))),
  );
  return actual.seed === expected.seed && actual.hero === expected.hero &&
    actual.weapon === expected.weapon && stable(actual.levels) === stable(expected.levels) &&
    JSON.stringify(actual.buffs) === JSON.stringify(expected.buffs);
}

export function isWeeklyConfig(config: ProtocolConfig, now: number = Date.now()): boolean {
  return sameConfig(config, configFor(weekIndex(now)));
}

export function weeklyRecordKey(index: number, scope: WxRecordScope): string {
  return 'neon_burst_wx_weekly_v2:' + COMBAT_RULESET + ':' + scope + ':' + index;
}

function readTurns(key: string): number | null {
  const raw = readWxText(key);
  const value = raw === null ? NaN : Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Match the exact weekly seed and its settings to the recorded start time. */
export function isWeeklyRun(config: ProtocolConfig, origin: unknown): origin is WxRunOrigin {
  return isRunOrigin(origin) && !config.practice && isWeeklyConfig(config, origin.startedAt);
}

/** Finish time never chooses the course. Neither the old archive nor new-week
 * scores are touched by a late finish. Weekly records here are local only. */
export function recordWeekly(snapshot: GameSnapshot, origin: unknown, finishedAt = Date.now()): boolean {
  const protocol = snapshot.protocol;
  if (snapshot.mode !== 'roguelite' || snapshot.phase !== 'GAME_OVER' || snapshot.assisted ||
      !snapshot.victoryAchieved || snapshot.defeatReason === 'manual_settle' ||
      snapshot.wave !== 15 || snapshot.coreHealth <= 0 || !protocol ||
      !Number.isSafeInteger(protocol.turns) || protocol.turns < 1 ||
      !isWeeklyRun(protocol.config, origin) || origin.startedAt > finishedAt) return false;

  const key = weeklyRecordKey(weekIndex(origin.startedAt), origin.scope);
  const best = readTurns(key);
  if (best !== null && best <= protocol.turns) return false;
  return writeWxText(key, String(protocol.turns));
}

/** Prior weeks remain inspectable by date; formats and scopes never fall back. */
export function weeklyBest(now = Date.now(), scope: WxRecordScope = WX_BUILD_POLICY.scope): number | null {
  return readTurns(weeklyRecordKey(weekIndex(now), scope));
}

export function legacyWeeklyBest(when = Date.now()): number | null {
  return readTurns(LEGACY_WEEKLY_PREFIX + weekIndex(when));
}
