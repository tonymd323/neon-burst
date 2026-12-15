import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameSnapshot } from '../src/game/types';
import { createProtocol } from '../src/game/protocol';
import { REWARDED_AD_SLOTS, WxRewardedAdManager } from '../src/minigame/wxAd';
import { clearCheckpoint, loadCheckpoint, saveCheckpoint } from '../src/minigame/wxCheckpoint';
import { friendRankKey, WxLeaderboardManager } from '../src/minigame/wxRank';
import { createRunOrigin } from '../src/minigame/wxRunPolicy';
import type { WxApi } from '../src/minigame/wxShim';

const storage = new Map<string, string>();
const upload = vi.fn();
const postMessage = vi.fn();
const shared = { width: 680, height: 780 } as HTMLCanvasElement;
const wx: Partial<WxApi> = {
  getStorageSync: k => storage.get(k),
  setStorageSync: (k, v) => { storage.set(k, v); },
  removeStorageSync: k => { storage.delete(k); },
  getSetting({ success }) { success?.({ authSetting: { 'scope.WxFriendInteraction': true } }); },
  getOpenDataContext: () => ({ canvas: shared, postMessage }),
  setUserCloudStorage({ KVDataList, success }) {
    upload(KVDataList[0].key, JSON.parse(KVDataList[0].value));
    success?.();
  },
};
beforeEach(() => {
  storage.clear();
  upload.mockClear();
  postMessage.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T05:00:00Z'));
  vi.stubGlobal('wx', { ...wx });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const snapshot = (fields: Partial<GameSnapshot> = {}) => ({
  phase: 'GAME_OVER', mode: 'roguelite', heroId: 'inkling_ace', starterCore: 'thunder_core',
  wave: 15, victoryAchieved: true, crisisTier: 5, score: 100, maxCombo: 20, coreHealth: 2,
  bestRogueliteScore: 9000, assisted: false, protocol: null, ...fields,
}) as GameSnapshot;
function heat(value: number, turns = 20, practice = false) {
  const presets: Record<number, Record<string, number>> = {
    0: {}, 2: { elite: 1 }, 8: { elite: 1, extreme: 3 }, 10: { elite: 2, traps: 2 },
  };
  const state = createProtocol({ levels: presets[value], buffs: [], seed: 3, practice }, 'inkling_ace', 'splat_nozzle');
  return { ...state, turns };
}

let seq = 0;
function save(rank: WxLeaderboardManager, s: GameSnapshot, id = 'run-' + (++seq)) {
  return rank.recordRun(s, createRunOrigin('private'), id);
}

describe('WeChat challenge records', () => {
  it('requires a single unassisted crisis V victory and persists the unlock after it drops out of the top ten', () => {
    const ranksKey = 'neon_burst_wx_local_rank_v1';
    const row = { mode: 'roguelite', score: 30, crisisTier: 5, wave: 16, victory: true };
    const rows = [
      { ...row, victory: false }, { ...row, crisisTier: 4 }, { ...row, assisted: true },
      { ...row, wave: 14 }, { ...row, mode: 'zen' }, { ...row, heat: 4 },
    ];
    storage.set(ranksKey, JSON.stringify({ roguelite: rows }));
    expect(new WxLeaderboardManager().isProtocolUnlocked()).toBe(false);
    storage.set(ranksKey, JSON.stringify({ roguelite: [...rows, row] }));
    const manager = new WxLeaderboardManager();
    expect(manager.isProtocolUnlocked()).toBe(true);
    for (let i = 0; i < 11; i++) save(manager, snapshot({ score: 100 + i, victoryAchieved: false }));
    expect(new WxLeaderboardManager().isProtocolUnlocked()).toBe(true);
  });

  it('does not combine protocol, practice, assisted or ordinary records', () => {
    const rank = new WxLeaderboardManager();
    save(rank, snapshot({ protocol: { ...heat(8), heat: 9 } }));
    save(rank, snapshot({ protocol: heat(8), victoryAchieved: false }));
    save(rank, snapshot({ protocol: heat(8), coreHealth: 0 }));
    save(rank, snapshot({ protocol: heat(8, 20, true) }));
    save(rank, snapshot({ protocol: heat(10), assisted: true }));
    save(rank, snapshot({ assisted: true }));
    expect(rank.getLocalEntries('assisted')).toHaveLength(2);
    expect(rank.getLocalEntries('protocol')).toEqual([]);
    expect(rank.getLocalEntries('roguelite')).toEqual([]);
    expect(rank.getBestHeat()).toBeNull();
    expect(upload).not.toHaveBeenCalled();
    save(rank, snapshot({ protocol: heat(0) }));
    expect(rank.getBestHeat()).toBe(0);
    expect(rank.isProtocolUnlocked()).toBe(false);
    expect(upload).not.toHaveBeenCalled();
    save(rank, snapshot(), 'normal');
    save(rank, snapshot(), 'normal');
    expect(rank.isProtocolUnlocked()).toBe(true);
    expect(rank.getLocalEntries('roguelite')).toHaveLength(1);
    expect(upload).not.toHaveBeenCalled();
  });

  it('breaks heat ties by lives, turns and score; keeps per-core records after eviction', () => {
    const rank = new WxLeaderboardManager();
    save(rank, snapshot({ protocol: heat(2), starterCore: 'phantom_core' }));
    for (let i = 0; i < 10; i++) save(rank, snapshot({ protocol: heat(8), score: i + 1 }));
    save(rank, snapshot({ protocol: heat(8, 21), score: 800 }));
    save(rank, snapshot({ protocol: heat(8, 19), score: 9 }));
    save(rank, snapshot({ protocol: heat(8, 18), coreHealth: 1 }));
    save(rank, snapshot({ protocol: heat(8, 24), coreHealth: 3 }));
    const reloaded = new WxLeaderboardManager();
    expect(reloaded.getLocalEntries('protocol').map(e => e.score).slice(0, 4)).toEqual([100, 9, 10, 9]);
    expect(reloaded.getLocalEntries('protocol')).toHaveLength(10);
    expect(reloaded.getBestHeat('phantom_core')).toBe(2);
    expect(reloaded.getBestHeat('thunder_core')).toBe(8);
    expect(reloaded.getBestHeat('fusion_core')).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('WeChat rank version, season and explicit consent', () => {
  it('keeps the 281-point S1 result in S1; only explicitly shares the 157-point S2 record', () => {
    const rank = new WxLeaderboardManager({ scope: 'ranked', friendSync: true });
    const old = JSON.stringify({ roguelite: [{ ...snapshot({ score: 10000 }), mode: 'roguelite' }] });
    storage.set('neon_burst_wx_local_rank_v1', old);
    const newRank = new WxLeaderboardManager({ scope: 'ranked', friendSync: true });
    const startedS1 = createRunOrigin('ranked');
    vi.setSystemTime(new Date('2026-12-21T05:00:00Z'));
    expect(rank.recordRun(snapshot({ score: 281 }), startedS1, 'started-s1')).toBe(true);
    expect(rank.getLocalEntries('roguelite', 'current', 's1')[0]?.score).toBe(281);
    expect(rank.getLocalEntries('roguelite')).toEqual([]);
    expect(newRank.getLocalEntries('roguelite', 'legacy')[0]?.score).toBe(10000);
    expect(storage.get('neon_burst_wx_local_rank_v1')).toBe(old);
    expect(rank.recordRun(snapshot(), null, 'unproven')).toBe(false);
    expect(rank.recordRun(snapshot({ defeatReason: 'manual_settle' }), startedS1, 'quit')).toBe(false);
    expect(rank.requestFriendRender('roguelite', 680, 780)).toBeNull();
    expect(upload).not.toHaveBeenCalled();

    expect(rank.recordRun(snapshot({ score: 157 }), createRunOrigin('ranked'), 'new-s2')).toBe(true);
    expect(rank.getLocalEntries('roguelite')[0]?.score).toBe(157);
    expect(rank.setFriendSyncEnabled(true)).toBe(true);
    expect(upload).not.toHaveBeenCalled();
    expect(rank.requestFriendRender('roguelite', 680, 780)).not.toBeNull();
    expect(upload).toHaveBeenCalledWith(friendRankKey('s2', 'roguelite'),
      expect.objectContaining({ ruleset: 'fixed-step-v2', seasonId: 's2', wxgame: expect.objectContaining({ score: 157 }) }));
    expect(upload.mock.calls[0]?.[1]).not.toHaveProperty('runId');
    expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'render_friends', key: friendRankKey('s2', 'roguelite'),
    }));
    expect(rank.setFriendSyncEnabled(false)).toBe(true);
    expect(new WxLeaderboardManager({ scope: 'ranked', friendSync: true }).isFriendSyncEnabled()).toBe(false);
    expect(rank.requestFriendRender('roguelite', 680, 780)).toBeNull();
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('withdrawal and rollover cancel delayed authorization before any upload', () => {
    const rank = new WxLeaderboardManager({ scope: 'ranked', friendSync: true });
    let setting: (() => void) | undefined;
    vi.stubGlobal('wx', { ...wx, getSetting: ({ success }: { success?: (result: unknown) => void }) => {
      setting = () => success?.({ authSetting: { 'scope.WxFriendInteraction': true } });
    } });
    rank.recordRun(snapshot({ score: 300 }), createRunOrigin('ranked'), 'result');
    rank.setFriendSyncEnabled(true);
    rank.requestFriendRender('roguelite', 680, 780);
    rank.setFriendSyncEnabled(false);
    setting?.();
    expect(upload).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenLastCalledWith({ type: 'rank_stop' });

    rank.setFriendSyncEnabled(true);
    rank.requestFriendRender('roguelite', 680, 780);
    vi.setSystemTime(new Date('2026-12-21T05:00:00Z'));
    setting?.();
    expect(upload).not.toHaveBeenCalled();
    expect(postMessage.mock.calls.some(([m]) => m.type === 'render_friends')).toBe(false);
  });

  it('disallows cloud calls in a private build even if API methods and a ranked origin are present', () => {
    const rank = new WxLeaderboardManager({ scope: 'private', friendSync: true });
    expect(rank.recordRun(snapshot(), createRunOrigin('ranked'), 'wrong-scope')).toBe(false);
    expect(rank.setFriendSyncEnabled(true)).toBe(false);
    expect(rank.requestFriendRender('roguelite', 680, 780)).toBeNull();
    expect(upload).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });
});

describe('WeChat checkpoints', () => {
  it('keeps previous state after a failed write and ignores unreadable data', () => {
    const data = { runId: 'first', rng: 8, choices: [{ id: 'hole' }] };
    expect(saveCheckpoint(data)).toBe(true);
    data.rng = 9;
    vi.stubGlobal('wx', { ...wx, setStorageSync: () => { throw Error('full'); } });
    expect(saveCheckpoint(data)).toBe(false);
    expect(loadCheckpoint<typeof data>()).toEqual({ ...data, rng: 8 });
    clearCheckpoint();
    expect(loadCheckpoint()).toBeNull();
    vi.stubGlobal('wx', { ...wx, getStorageSync: () => '{' });
    expect(loadCheckpoint()).toBeNull();
  });
});

const configured = {
  extra_reroll: { ...REWARDED_AD_SLOTS.extra_reroll, enabled: true, unitId: 'mock-roll' },
  revive_shield: { ...REWARDED_AD_SLOTS.revive_shield, enabled: true, unitId: 'mock-life' },
  double_coins: { ...REWARDED_AD_SLOTS.double_coins, enabled: true, unitId: 'mock-coins' },
  protocol_loot: { ...REWARDED_AD_SLOTS.protocol_loot, enabled: true, unitId: 'mock-loot' },
  skin_trial: { ...REWARDED_AD_SLOTS.skin_trial, enabled: true, unitId: 'mock-skin' },
};
function sdk() {
  type Close = (r?: { isEnded?: boolean }) => void;
  const shown = vi.fn(async () => {});
  const load = vi.fn(async () => {});
  const listeners = new Set<Close>();
  const errors = new Set<() => void>();
  const createRewardedVideoAd = vi.fn(() => ({
    load, show: shown,
    onClose: (f: Close) => listeners.add(f), offClose: (f: Close) => listeners.delete(f),
    onError: (f: () => void) => errors.add(f), offError: (f: () => void) => errors.delete(f),
  }));
  vi.stubGlobal('wx', { ...wx, createRewardedVideoAd });
  return {
    shown, load, createRewardedVideoAd, listeners, errors,
    close: (flag?: boolean) => [...listeners].forEach(f => f(flag === undefined ? undefined : { isEnded: flag })),
    fail: () => [...errors].forEach(f => f()),
  };
}

function veteran() {
  const manager = new WxRewardedAdManager(configured);
  for (let i = 0; i < 3; i++) {
    manager.resetRunCaps('initial' + i);
    manager.finishRun();
    manager.finishRun();
    expect(manager.canShow('extra_reroll')).toBe(false);
  }
  manager.resetRunCaps('current');
  return manager;
}

describe('WeChat rewarded video', () => {
  it('hides unconfigured and disabled placements regardless of API availability', () => {
    const { createRewardedVideoAd } = sdk();
    veteran();
    const manager = new WxRewardedAdManager();
    expect(manager.isAvailable()).toBe(false);
    expect(manager.canShow('extra_reroll')).toBe(false);
    expect(createRewardedVideoAd).not.toHaveBeenCalled();
  });

  it('requires explicit completion, rejects simultaneous taps and duplicate callbacks, and restores per-run limits', async () => {
    const video = sdk();
    const manager = veteran();
    const grant = vi.fn(() => true);
    const result = manager.show('extra_reroll', grant);
    expect(await manager.show('extra_reroll', grant)).toBe(false);
    const callback = [...video.listeners][0];
    video.close(true);
    callback({ isEnded: true });
    expect(await result).toBe(true);
    expect(grant).toHaveBeenCalledTimes(1);
    expect(video.listeners.size + video.errors.size).toBe(0);
    const restored = new WxRewardedAdManager(configured);
    restored.resetRunCaps('current');
    expect(restored.canShow('double_coins')).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(restored.canShow('extra_reroll')).toBe(false);
    expect(restored.getStats('extra_reroll')).toMatchObject({ shown: 1, completed: 1, granted: 1 });
    const coins = restored.show('double_coins', grant);
    video.close(true);
    expect(await coins).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(restored.canShow('protocol_loot')).toBe(false);
    expect(restored.canShow('revive_shield')).toBe(true);
    expect(video.createRewardedVideoAd).toHaveBeenLastCalledWith({ adUnitId: 'mock-coins' });
  });

  it('never grants on cancel, missing completion data, SDK error or run replacement', async () => {
    const video = sdk();
    const manager = veteran();
    const grant = vi.fn(() => true);
    for (const flag of [false, undefined]) {
      const result = manager.show('revive_shield', grant);
      video.close(flag);
      expect(await result).toBe(false);
      vi.advanceTimersByTime(60_000);
    }
    const error = manager.show('revive_shield', grant);
    video.fail();
    expect(await error).toBe(false);
    const stale = manager.show('revive_shield', grant);
    manager.resetRunCaps('other');
    video.close(true);
    expect(await stale).toBe(false);
    expect(grant).not.toHaveBeenCalled();
    expect(manager.isShowing()).toBe(false);
    expect(manager.getStats('revive_shield')).toMatchObject({ cancelled: 2, failed: 2, granted: 0 });
  });

  it('retries SDK loading once, expires a missing callback, and accepts only three views per run', async () => {
    const video = sdk();
    const manager = veteran();
    video.shown.mockRejectedValueOnce(Error('load first'));
    const result = manager.show('revive_shield', () => true);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(await result).toBe(false);
    expect(video.load).toHaveBeenCalledOnce();
    expect(video.shown).toHaveBeenCalledTimes(2);
    expect(manager.isShowing()).toBe(false);
    for (let i = 0; i < 2; i++) {
      const watched = manager.show('revive_shield', () => true);
      video.close(false);
      expect(await watched).toBe(false);
      vi.advanceTimersByTime(60_000);
    }
    expect(manager.canShow('extra_reroll')).toBe(false);
  });

  it('retries a declined award without a second view, even on restart', async () => {
    const video = sdk();
    const manager = veteran();
    const result = manager.show('double_coins', () => false);
    video.close(true);
    expect(await result).toBe(false);
    const restored = new WxRewardedAdManager(configured);
    restored.resetRunCaps('current');
    expect(await restored.show('double_coins', () => true)).toBe(true);
    expect(video.shown).toHaveBeenCalledOnce();
    expect(restored.canShow('double_coins')).toBe(false);
    expect(restored.getStats('double_coins')).toMatchObject({ granted: 1, grantFailed: 1, completed: 1 });
  });

  it('enforces daily caps across launches and rolls over at Shanghai midnight', async () => {
    const video = sdk();
    let manager = veteran();
    for (let i = 0; i < 12; i++) {
      manager = new WxRewardedAdManager(configured);
      manager.resetRunCaps('test' + i);
      const result = manager.show(i < 2 ? 'skin_trial' : 'double_coins', () => true);
      video.close(true);
      expect(await result).toBe(true);
      vi.advanceTimersByTime(60_000);
      if (i >= 1) expect(manager.canShow('skin_trial')).toBe(false);
    }
    expect(manager.canShow('revive_shield')).toBe(false);
    vi.setSystemTime(new Date('2026-12-14T16:00:00Z'));
    expect(manager.canShow('revive_shield')).toBe(true);
    expect(manager.canShow('skin_trial')).toBe(true);
  });
});
