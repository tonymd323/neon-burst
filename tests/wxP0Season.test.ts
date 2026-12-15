import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { progressKeys } from '../src/game/progress';
import { getSeasonStorageKeys } from '../src/game/season';
import type { GameMode, MetaState } from '../src/game/types';

const S1 = Date.parse('2026-12-18T08:00:00Z');
const S2 = Date.parse('2026-12-20T08:00:00Z');
const mem = new Map<string, string>();
const S1KEYS = getSeasonStorageKeys('s1');
const S2KEYS = getSeasonStorageKeys('s2');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(S1);
  mem.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => mem.get(key) ?? null,
    setItem: (key: string, value: string) => { mem.set(key, value); },
    removeItem: (key: string) => { mem.delete(key); },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Exact scoring callback, independent of board and RNG. The integrated
// package gets additional actual-touch natural-loss tests.
function addPoints(engine: GameEngine, points: number): void {
  (engine as unknown as { addScore(delta: number): void }).addScore(points);
}
function seedS2(mode: GameMode, score: number): void {
  mem.set(S2KEYS.bestScore, String(score));
  mem.set(S2KEYS.bestRoguelite, String(mode === 'roguelite' ? score : 0));
  mem.set(S2KEYS.bestZen, String(mode === 'zen' ? score : 0));
}
function getJourney(): MetaState['journey'] {
  return JSON.parse(mem.get(progressKeys(undefined).meta)!).journey;
}

describe('Private WeChat per-season best and season journey', () => {
  it.each(['roguelite', 'zen'] as const)('preserves existing S2 scores for a live S1 %s run and still records fresh S2 play', mode => {
    mem.set(S1KEYS.bestScore, '9000');
    mem.set(mode === 'zen' ? S1KEYS.bestZen : S1KEYS.bestRoguelite, '9000');
    let origin: string | null = 's1';
    const engine = new GameEngine(undefined, undefined, undefined, () => origin);
    engine.startGame(mode);
    addPoints(engine, 181);
    expect(engine.getSnapshot().bestScore).toBe(9000);
    const initials = engine.getMetaState();
    expect(initials.journey.seasonId).toBe('s1');

    vi.setSystemTime(S2);
    seedS2(mode, 58);
    const preserved = new Map(Object.values(S2KEYS).map(key => [key, mem.get(key)]));
    addPoints(engine, 900);
    expect(engine.getSnapshot()).toMatchObject({ bestScore: 58, score: 1081 });
    expect(engine.settleCurrentRun()).toBe(true);
    expect(engine.getSnapshot().lastRunParagonXp).toBeGreaterThan(0);
    expect(engine.getMetaState().inkCoins).toBeGreaterThan(initials.inkCoins);
    expect(engine.getMetaState().journey).toMatchObject({ seasonId: 's2', runsPlayed: 0, maxWave: 0 });
    expect(getJourney()).toEqual(initials.journey);
    engine.returnToMenu();
    origin = null;
    expect(engine.getSnapshot()).toMatchObject({ phase: 'MENU', bestScore: 58 });
    for (const [k, v] of preserved) expect(mem.get(k)).toBe(v);

    origin = 's2';
    engine.startGame(mode);
    addPoints(engine, 88);
    expect(engine.settleCurrentRun()).toBe(true);
    expect(mem.get(mode === 'zen' ? S2KEYS.bestZen : S2KEYS.bestRoguelite)).toBe('88');
    expect(mem.get(S2KEYS.bestScore)).toBe('88');
    expect(getJourney()).toMatchObject({ seasonId: 's2', runsPlayed: 1, maxWave: 1 });
  });

  it.each([0, 43])('does not overwrite or zero a current S2 value of %s when provenance is unknown', existing => {
    vi.setSystemTime(S2);
    if (existing > 0) seedS2('roguelite', existing);
    const before = new Map(Object.values(S2KEYS).map(k => [k, mem.get(k)]));
    const engine = new GameEngine(undefined, undefined, undefined, () => null);
    engine.startGame('roguelite');
    addPoints(engine, 777);
    expect(engine.getSnapshot()).toMatchObject({ score: 777, bestScore: existing });
    engine.settleCurrentRun();
    engine.returnToMenu();
    expect(engine.getSnapshot().bestRogueliteScore).toBe(existing);
    expect(getJourney()).toMatchObject({ seasonId: 's2', runsPlayed: 0 });
    for (const [k, v] of before) expect(mem.get(k)).toBe(v);
  });

  it('keeps the non-private engine score and journey behavior unchanged', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    vi.setSystemTime(S2);
    addPoints(engine, 181);
    engine.settleCurrentRun();
    expect(mem.get(S2KEYS.bestRoguelite)).toBe('181');
    expect(getJourney()).toMatchObject({ seasonId: 's2', runsPlayed: 1 });
  });
});
