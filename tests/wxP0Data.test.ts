import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { permanentCrisisTierKey } from '../src/game/progress';
import { getSeasonStorageKeys, SEASON_MARKER_KEY } from '../src/game/season';
import { LAUNCH_Y } from '../src/game/types';

const S1 = Date.parse('2026-12-14T05:00:00Z');
const S2 = Date.parse('2026-12-21T05:00:00Z');
const mem = new Map<string, string>();
let quota = false;
const storage = {
  getItem: (key: string) => mem.get(key) ?? null,
  setItem: (key: string, val: string) => { mem.set(key, val); },
  removeItem: (key: string) => { mem.delete(key); },
};
const durable = {
  read: storage.getItem,
  write(key: string, value: string) {
    if (quota) return false;
    storage.setItem(key, value);
    return true;
  },
};
const boot = (owner?: string | null) => new GameEngine(undefined, owner, durable);

beforeEach(() => {
  mem.clear();
  quota = false;
  vi.useFakeTimers();
  vi.setSystemTime(S1);
  vi.stubGlobal('localStorage', storage);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WeChat permanent Crisis unlocks', () => {
  it('the real wave-15 victory path persists a new tier across the S1/S2 boundary', () => {
    const engine = boot();
    engine.startGame('roguelite', { crisisTier: 1 });
    for (let wave = 1; wave <= 15; wave++) {
      expect(engine.getSnapshot().wave).toBe(wave);
      // Synthetic empty board removes random difficulty, but the run goes
      // through the real launch, physics, wave resolution and victory branch.
      engine.board.tiles.length = 0;
      engine.updateAim(engine.getSnapshot().launchX, LAUNCH_Y - 240);
      expect(engine.launchAim()).toBe(true);
      for (let i = 0; engine.getSnapshot().phase === 'FIRING' && i < 1500; i++) engine.update(.016);
      const s = engine.getSnapshot();
      if (s.phase === 'PERK_SELECT') engine.selectPerk(s.perkChoices.find(c => c.id !== 'glass_cannon')!.id);
      else if (s.phase === 'REMODEL_SELECT') engine.selectWeaponRemodel(s.remodelChoices[0]!.id);
      else if (s.phase === 'EVENT_SELECT') engine.selectBossEvent('core_expand');
    }
    expect(engine.getSnapshot()).toMatchObject({ phase: 'VICTORY_PROMPT', victoryAchieved: true, unlockedTier: 2 });
    expect(mem.get(permanentCrisisTierKey())).toBe('2');
    expect(mem.get(getSeasonStorageKeys('s1').unlockedTier)).toBeUndefined();
    vi.setSystemTime(S2);
    expect(boot().getSnapshot()).toMatchObject({ unlockedTier: 2, bestRogueliteScore: 0 });
  });

  it('copies a legitimate prior tier before S1 cleanup and does not let another account inherit it', () => {
    const keys = getSeasonStorageKeys('s1');
    mem.set(SEASON_MARKER_KEY, 's1');
    mem.set(keys.unlockedTier + ':A', '4');
    mem.set(keys.bestRoguelite + ':B', '999999');
    mem.set(keys.unlockedTier + ':B', '4bogus');
    vi.setSystemTime(S2);
    expect(boot('A').getSnapshot().unlockedTier).toBe(4);
    expect(boot('B').getSnapshot().unlockedTier).toBe(1);
    expect(mem.get(permanentCrisisTierKey('A'))).toBe('4');
    expect(mem.has(permanentCrisisTierKey('B'))).toBe(false);
  });

  it('does not discard the only old evidence when the permanent store is temporarily unavailable', () => {
    const old = getSeasonStorageKeys('s1').unlockedTier;
    mem.set(SEASON_MARKER_KEY, 's1');
    mem.set(old, '4');
    quota = true;
    vi.setSystemTime(S2);
    expect(boot().getSnapshot().unlockedTier).toBe(4);
    expect(mem.get(old)).toBe('4');
    expect(mem.get(SEASON_MARKER_KEY)).toBe('s1');

    quota = false;
    expect(boot().getSnapshot().unlockedTier).toBe(4);
    expect(mem.get(permanentCrisisTierKey())).toBe('4');
    expect(mem.get(old)).toBeUndefined();
  });
});
