import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTRACTS, createProtocol } from '../src/game/protocol';
import type { GameSnapshot } from '../src/game/types';
import { WxCollection } from '../src/minigame/wxCollection';
import type { WxRewardedAdManager } from '../src/minigame/wxAd';
import type { StarterCoreId } from '../src/game/types';

const memory = new Map<string, string>();
const wx = {
  getStorageSync: (k: string) => memory.get(k),
  setStorageSync: (k: string, value: string) => { memory.set(k, value); },
};

function snapshot(extra: Partial<GameSnapshot> = {}): GameSnapshot {
  const p = createProtocol({
    levels: { extreme: 3, traps: 2, life: 1, rush: 2 }, buffs: [], seed: 12,
  }, 'inkling_ace', 'splat_nozzle');
  return {
    mode: 'roguelite', phase: 'GAME_OVER', wave: 15, coreHealth: 1, protocol: p,
    victoryAchieved: true, assisted: false, ...extra,
  } as GameSnapshot;
}

function configAtHeat(target: number) {
  const levels: Record<string, number> = {};
  const find = (index: number, total: number): boolean => {
    if (index === CONTRACTS.length) return total === target;
    const contract = CONTRACTS[index]!;
    for (let level = 0; level <= contract.heat.length; level++) {
      const value = level ? contract.heat[level - 1]! : 0;
      if (total + value > target) continue;
      if (level) levels[contract.id] = level;
      else delete levels[contract.id];
      if (find(index + 1, total + value)) return true;
    }
    return false;
  };
  if (!find(0, 0)) throw new Error('No protocol configuration for heat ' + target);
  return levels;
}

function clearAtHeat(heat: number, core: StarterCoreId): GameSnapshot {
  const p = createProtocol({ levels: configAtHeat(heat), buffs: [], seed: 12 }, 'inkling_ace', 'splat_nozzle');
  return snapshot({ protocol: p, starterCore: core });
}

function fakeAd(complete: boolean) {
  return {
    canShow: () => true,
    isShowing: () => false,
    show: async (_: string, grant: () => boolean) => complete && grant(),
  } as unknown as WxRewardedAdManager;
}

beforeEach(() => {
  memory.clear();
  vi.stubGlobal('wx', wx);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('WeChat protocol cosmetics', () => {
  it('grants each formal run once, supports partial clear, never changes combat', () => {
    const c = new WxCollection();
    const gameOver = snapshot();
    const original = JSON.stringify(gameOver);
    expect(c.grantRun(gameOver, 'winner')).toBe(24);
    expect(c.grantRun(gameOver, 'winner')).toBe(0);
    expect(JSON.stringify(gameOver)).toBe(original);
    const fail = { coreHealth: 0, victoryAchieved: false };
    expect(c.grantRun(snapshot({ ...fail, wave: 5 }), 'l0')).toBe(0);
    expect(c.grantRun(snapshot({ ...fail, wave: 6 }), 'l1')).toBe(4);
    expect(c.grantRun(snapshot({ ...fail, wave: 10 }), 'l2')).toBe(4);
    expect(c.grantRun(snapshot({ ...fail, wave: 15 }), 'l3')).toBe(8);
    expect(new WxCollection().grantRun(gameOver, 'winner')).toBe(0);
    expect(c.balance).toBe(40);
  });

  it('ignores practice, assisted and ordinary runs, invalid heat and non-final snapshots', () => {
    const c = new WxCollection();
    const practice = snapshot();
    practice.protocol!.config.practice = true;
    const invalid = snapshot();
    invalid.protocol!.heat = 40;
    for (const s of [
      practice, invalid, snapshot({ assisted: true }), snapshot({ phase: 'AIMING' }), snapshot({ protocol: null }),
    ]) expect(c.grantRun(s, 'trial')).toBe(0);
    expect(c.balance).toBe(0);
  });

  it('does not charge for duplicate equips, failed writes, unaffordable items or invalid indices', () => {
    const c = new WxCollection();
    expect(c.equipped).toBe(0);
    expect(c.equip(1)).toBe(false);
    expect(c.equip(-1)).toBe(false);
    for (let i = 0; i < 4; i++) c.grantRun(snapshot(), 'win' + i);
    expect(c.balance).toBe(96);
    vi.stubGlobal('wx', { ...wx, setStorageSync: () => { throw Error('full'); } });
    expect(c.equip(1)).toBe(false);
    expect(c.balance).toBe(96);
    expect(c.grantRun(snapshot(), 'win4')).toBe(0);
    vi.stubGlobal('wx', wx);
    expect(c.equip(1)).toBe(true);
    expect(c.equip(1)).toBe(true);
    expect(c.equip(0)).toBe(true);
    expect(c.equip(1)).toBe(true);
    expect(new WxCollection().equipped).toBe(1);
    expect(c.balance).toBe(16);
  });

  it('rewards only the most recent settlement once, even if an ad callback repeats', async () => {
    const c = new WxCollection();
    c.grantRun(snapshot(), 'a');
    c.grantRun(snapshot(), 'b');
    expect(await c.showBonus(fakeAd(true), 'a')).toBe(false);
    expect(await c.showBonus(fakeAd(false), 'b')).toBe(false);
    expect(c.balance).toBe(48);
    const ad = fakeAd(true);
    expect(await c.showBonus(ad, 'b')).toBe(true);
    expect(await c.showBonus(ad, 'b')).toBe(false);
    expect(c.balance).toBe(72);
    expect(new WxCollection().getRunReward('b')).toBe(48);
    expect(await new WxCollection().showBonus(ad, 'b')).toBe(false);
  });

  it('restores the purchased frame on trial expiry after relaunch', async () => {
    const c = new WxCollection();
    for (let i = 0; i < 4; i++) c.grantRun(snapshot(), 'win' + i);
    c.equip(1);
    expect(await c.tryFrame(fakeAd(false), 2)).toBe(false);
    expect(c.equipped).toBe(1);
    expect(await c.tryFrame(fakeAd(true), 2)).toBe(true);
    expect(new WxCollection().equipped).toBe(2);
    vi.advanceTimersByTime(86_400_000);
    expect(new WxCollection().equipped).toBe(1);
    expect(c.balance).toBe(16);
  });

  it('claims each crossed heat bounty once per core and preserves the base run reward', () => {
    const c = new WxCollection();
    expect(c.getNextBounty('thunder_core')).toBe(0);
    expect(c.grantRun(clearAtHeat(40, 'thunder_core'), 'thunder-40')).toBe(36);
    expect(c.getRunReward('thunder-40')).toBe(36);
    expect(c.getRunBounty('thunder-40')).toBe(25);
    expect(c.balance).toBe(61);
    expect(c.getNextBounty('thunder_core')).toBeNull();
    expect(c.grantRun(clearAtHeat(40, 'thunder_core'), 'thunder-again')).toBe(36);
    expect(c.getRunBounty('thunder-again')).toBe(0);
    expect(c.getNextBounty('phantom_core')).toBe(0);
    expect(c.grantRun(clearAtHeat(0, 'phantom_core'), 'phantom-0')).toBe(16);
    expect(c.getRunBounty('phantom-0')).toBe(5);
    expect(c.getNextBounty('phantom_core')).toBe(8);
    expect(c.getNextBounty('fusion_core')).toBe(0);
    expect(new WxCollection().getNextBounty('thunder_core')).toBeNull();
    expect(new WxCollection().getNextBounty('phantom_core')).toBe(8);
  });

  it('pays multiple newly crossed tiers, keeps bounty out of video doubling, and excludes practice or assisted clears', async () => {
    const c = new WxCollection();
    expect(c.grantRun(clearAtHeat(16, 'fusion_core'), 'fusion-16')).toBe(24);
    expect(c.getRunBounty('fusion-16')).toBe(15);
    const beforeAd = c.balance;
    expect(await c.showBonus(fakeAd(true), 'fusion-16')).toBe(true);
    expect(c.balance - beforeAd).toBe(24);
    expect(c.getRunReward('fusion-16')).toBe(48);
    expect(c.getRunBounty('fusion-16')).toBe(15);

    const practice = clearAtHeat(40, 'thunder_core');
    practice.protocol!.config.practice = true;
    expect(c.grantRun(practice, 'practice-clear')).toBe(0);
    expect(c.getRunBounty('practice-clear')).toBe(0);
    const assisted = clearAtHeat(40, 'thunder_core');
    assisted.assisted = true;
    expect(c.grantRun(assisted, 'assisted-clear')).toBe(0);
    expect(c.getNextBounty('thunder_core')).toBe(0);
  });

  it('loads legacy collections without bounty fields and upgrades them on the next clear', () => {
    memory.set('neon_burst_wx_frames_v1', JSON.stringify({
      crystals: 7, owned: [0], equipped: 0, rewards: [],
    }));
    const c = new WxCollection();
    expect(c.balance).toBe(7);
    expect(c.getNextBounty('thunder_core')).toBe(0);
    c.grantRun(clearAtHeat(8, 'thunder_core'), 'legacy-upgrade');
    expect(c.getRunBounty('legacy-upgrade')).toBe(10);
    expect(new WxCollection().getNextBounty('thunder_core')).toBe(16);
  });
});

describe('wallet freshness and original receipts', () => {
  const key = 'neon_burst_wx_frames_v1';
  const saved = { crystals: 180, owned: [0, 1], equipped: 1, rewards: [] };
  it('keeps the newer frame and balance when an older instance claims or tries to buy', () => {
    memory.set(key, JSON.stringify(saved));
    const a = new WxCollection(), b = new WxCollection();
    expect(a.balance).toBe(180);
    expect(b.equip(2)).toBe(true);
    expect(a.grantCareerCrystals('combo_150', 5)).toBe(true);
    expect(a.equipped).toBe(2);
    expect(a.balance).toBe(35);
    expect(b.equip(1)).toBe(false);
    expect(b.balance).toBe(35);
    expect(b.equip(1)).toBe(true);
    expect(b.grantCareerCrystals('combo_150', 5)).toBe(true);
    expect(new WxCollection().balance).toBe(35);
  });
  it('does not replace unrecognised or unreadable balances, even on a new run', () => {
    for (const raw of ['{', JSON.stringify({ ...saved, equipped: '1' }), JSON.stringify({ ...saved, careerClaimReceipts: {} })]) {
      memory.set(key, raw);
      const c = new WxCollection();
      expect(c.grantCareerCrystals('combo_150', 5)).toBe(false);
      expect(c.grantRun(snapshot(), 'real')).toBe(0);
      expect(memory.get(key)).toBe(raw);
    }
    memory.set(key, JSON.stringify(saved));
    vi.stubGlobal('wx', { ...wx, getStorageSync: () => { throw Error('unavailable'); } });
    const c = new WxCollection();
    expect(c.grantCareerCrystals('combo_150', 5)).toBe(false);
    expect(memory.get(key)).toBe(JSON.stringify(saved));
    vi.stubGlobal('wx', wx);
    expect(c.grantCareerCrystals('combo_150', 5)).toBe(true);
    expect(c.balance).toBe(185);
  });
});
