import type { GameSnapshot } from '../game/types';
import { protocolHeat, type ProtocolConfig } from '../game/protocol';
import { readWxText, writeWxText } from './wxCheckpoint';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// 2026-12-13 00:00 Shanghai, a Sunday boundary shared with the season clock.
const WEEK_EPOCH = Date.UTC(2026, 11, 12, 16);
const STORAGE_PREFIX = 'neon_burst_wx_weekly_v1_';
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

function storageKey(index: number): string {
  return `${STORAGE_PREFIX}${index}`;
}

export function recordWeekly(snapshot: GameSnapshot, now: number = Date.now()): boolean {
  const index = weekIndex(now);
  const protocol = snapshot.protocol;
  if (snapshot.mode !== 'roguelite' || snapshot.phase !== 'GAME_OVER' || snapshot.assisted ||
      !snapshot.victoryAchieved || snapshot.wave !== 15 || snapshot.coreHealth <= 0 || !protocol ||
      protocol.config.practice === true || !Number.isInteger(protocol.turns) || protocol.turns < 1 ||
      !sameConfig(protocol.config, configFor(index))) {
    return false;
  }

  const key = storageKey(index);
  const current = readWxText(key);
  const best = current === null ? null : Number(current);
  if (best !== null && (!Number.isInteger(best) || best < 1)) return false;
  if (best !== null && best <= protocol.turns) return false;
  return writeWxText(key, String(protocol.turns));
}

export function weeklyBest(now: number = Date.now()): number | null {
  const raw = readWxText(storageKey(weekIndex(now)));
  if (raw === null) return null;
  const best = Number(raw);
  return Number.isInteger(best) && best > 0 ? best : null;
}
