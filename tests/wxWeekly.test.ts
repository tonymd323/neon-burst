import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProtocol, protocolHeat, type ProtocolConfig } from '../src/game/protocol';
import type { GameSnapshot } from '../src/game/types';
import { getWeeklyConfig, isWeeklyConfig, legacyWeeklyBest, recordWeekly, weeklyBest, weeklyTitle } from '../src/minigame/wxWeekly';

import { createRunOrigin } from '../src/minigame/wxRunPolicy';

const memory = new Map<string, string>();
const wx = {
  getStorageSync: (key: string) => memory.get(key),
  setStorageSync: (key: string, value: string) => { memory.set(key, value); },
};
const SUNDAY = Date.UTC(2026, 11, 12, 16); // Sunday 00:00 Shanghai
const WEEK = 7 * 24 * 60 * 60 * 1000;
const record = (s: GameSnapshot, started: number, finished = started) =>
  recordWeekly(s, createRunOrigin('private', started), finished);

function snapshot(config: ProtocolConfig = getWeeklyConfig(SUNDAY), turns = 20, extra: Partial<GameSnapshot> = {}): GameSnapshot {
  const protocol = createProtocol(config, 'inkling_ace', 'splat_nozzle');
  protocol.turns = turns;
  return {
    mode: 'roguelite', phase: 'GAME_OVER', wave: 15, coreHealth: 1,
    victoryAchieved: true, assisted: false, protocol, ...extra,
  } as GameSnapshot;
}

beforeEach(() => {
  memory.clear();
  vi.stubGlobal('wx', wx);
});
afterEach(() => vi.unstubAllGlobals());

describe('WeChat weekly challenge', () => {
  it('switches on Shanghai Sunday midnight and returns fixed non-practice presets', () => {
    const prior = getWeeklyConfig(SUNDAY - 1);
    const current = getWeeklyConfig(SUNDAY);
    const next = getWeeklyConfig(SUNDAY + WEEK);
    expect(weeklyTitle(SUNDAY - 1)).toBe('本周逆火·16热');
    expect(weeklyTitle(SUNDAY)).toBe('本周逆火·8热');
    expect(weeklyTitle(SUNDAY + WEEK)).toBe('本周逆火·16热');
    expect(prior.seed).not.toBe(current.seed);
    expect(current).toMatchObject({ hero: 'inkling_ace', weapon: 'splat_nozzle', seed: expect.any(Number), buffs: [] });
    expect(current.practice).toBeUndefined();
    expect(protocolHeat(current)).toBe(8);
    expect(next.levels).toEqual({ extreme: 2, clock: 2, traps: 2, elite: 1, armor: 1, wall: 1 });
    expect(protocolHeat(next)).toBe(16);
    expect(isWeeklyConfig({ ...current, practice: true }, SUNDAY)).toBe(true);
    expect(isWeeklyConfig(current, SUNDAY + WEEK)).toBe(false);
    expect(getWeeklyConfig(SUNDAY)).toEqual(current);
    current.levels.wall = 99;
    expect(getWeeklyConfig(SUNDAY).levels.wall).toBe(1);
  });

  it('stores only the best valid surviving weekly clear in independent local storage', () => {
    expect(weeklyBest(SUNDAY)).toBeNull();
    expect(record(snapshot(getWeeklyConfig(SUNDAY), 21), SUNDAY)).toBe(true);
    expect(record(snapshot(getWeeklyConfig(SUNDAY), 21), SUNDAY)).toBe(false);
    expect(record(snapshot(getWeeklyConfig(SUNDAY), 18), SUNDAY)).toBe(true);
    expect(record(snapshot(getWeeklyConfig(SUNDAY), 25), SUNDAY)).toBe(false);
    expect(weeklyBest(SUNDAY)).toBe(18);
    expect(weeklyBest(SUNDAY + WEEK)).toBeNull();
    expect(record(snapshot(getWeeklyConfig(SUNDAY + WEEK), 12), SUNDAY + WEEK)).toBe(true);
    expect(weeklyBest(SUNDAY)).toBe(18);
    expect(weeklyBest(SUNDAY + WEEK)).toBe(12);
  });

  it('accepts practice:false as the formal weekly config while still excluding practice runs', () => {
    const config = { ...getWeeklyConfig(SUNDAY), practice: false };
    expect(isWeeklyConfig(config, SUNDAY)).toBe(true);
    expect(record(snapshot(config), SUNDAY)).toBe(true);
    const practice = { ...getWeeklyConfig(SUNDAY), practice: true };
    expect(isWeeklyConfig(practice, SUNDAY)).toBe(true);
    expect(record(snapshot(practice), SUNDAY)).toBe(false);
  });

  it('rejects practice, assisted, mismatched, dead, non-victory and unfinished runs', () => {
    const config = getWeeklyConfig(SUNDAY);
    const practice = { ...config, practice: true };
    const wrongSeed = { ...config, seed: (config.seed! + 1) >>> 0 };
    const wrongLevels = { ...config, levels: { ...config.levels, armor: 2 } };
    for (const run of [
      snapshot(practice), snapshot(config, 20, { assisted: true }), snapshot(wrongSeed),
      snapshot(wrongLevels), snapshot(config, 20, { coreHealth: 0 }),
      snapshot(config, 20, { victoryAchieved: false }), snapshot(config, 20, { wave: 14 }),
      snapshot(config, 20, { phase: 'AIMING' }), snapshot(config, 20, { protocol: null }),
    ]) expect(record(run, SUNDAY)).toBe(false);
    expect(weeklyBest(SUNDAY)).toBeNull();
  });

  it('writes the resumed 20-shot result only to the opening week', () => {
    memory.set('neon_burst_wx_weekly_v1_0', '40');
    const old = snapshot(getWeeklyConfig(SUNDAY), 20);
    expect(record(old, SUNDAY, SUNDAY + WEEK)).toBe(true);
    expect(weeklyBest(SUNDAY)).toBe(20);
    expect(weeklyBest(SUNDAY + WEEK)).toBeNull();
    expect(legacyWeeklyBest(SUNDAY)).toBe(40);
    expect(weeklyBest(SUNDAY, 'ranked')).toBeNull();
    expect(record(old, SUNDAY + WEEK)).toBe(false);
    expect(recordWeekly(old, null, SUNDAY + WEEK)).toBe(false);
    expect(record(snapshot(getWeeklyConfig(SUNDAY), 15, { defeatReason: 'manual_settle' }), SUNDAY)).toBe(false);
  });

  it('leaves the record unchanged when WeChat storage writes fail', () => {
    vi.stubGlobal('wx', { ...wx, setStorageSync: () => { throw new Error('quota'); } });
    expect(record(snapshot(getWeeklyConfig(SUNDAY)), SUNDAY)).toBe(false);
    expect(weeklyBest(SUNDAY)).toBeNull();
  });
});
