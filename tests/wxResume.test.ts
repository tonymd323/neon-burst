import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { clearCheckpoint, loadCheckpoint, saveCheckpoint } from '../src/minigame/wxCheckpoint';

describe('WeChat engine resume checkpoints', () => {
  it.each([
    ['ordinary crisis', 'roguelite' as const],
    ['zen', 'zen' as const],
    ['backfire', 'roguelite' as const],
  ])('restores %s run without replacing account progress', (name, mode) => {
    const source = new GameEngine();
    if (name==='backfire') {
      source.unlockProtocol();
      expect(source.startProtocol({levels:{armor:1},buffs:[],seed:42})).toBe(true);
      source.selectStarterCore('phantom_core');
    } else source.startGame(mode);
    const payload = source.saveCheckpoint();
    expect(payload).toBeTruthy();
    const target = new GameEngine();
    target.setUnlockedTier(4);
    if (name==='backfire') target.unlockProtocol();
    target.restoreProgress({...target.getMetaState(),inkCoins:777});
    const before = target.getSnapshot();
    expect(target.restoreCheckpoint(payload!)).toBe(true);
    expect(target.getSnapshot().mode).toBe(mode);
    expect(target.getSnapshot().wave).toBe(1);
    expect(target.getSnapshot().inkCoins).toBe(777);
    expect(target.getSnapshot().protocol?.seed).toBe(name==='backfire'?42:undefined);
    expect(target.getSnapshot().unlockedTier).toBe(before.unlockedTier);
  });

  it('rejects a pre-settlement checkpoint after the payout is persisted', () => {
    const source = new GameEngine();
    source.startGame('roguelite');
    source.bindRun('receipt-1');
    Object.assign(source, { score: 238 });
    const old = source.saveCheckpoint()!;
    expect(source.settleCurrentRun()).toBe(true);
    const target = new GameEngine();
    target.restoreProgress(source.getMetaState());
    expect(target.getMetaState().wxSettlement).toBe('receipt-1:final');
    expect(target.restoreCheckpoint(old)).toBe(false);
    source.startGame('roguelite');
    source.bindRun('receipt-2');
    expect(target.restoreCheckpoint(source.saveCheckpoint()!)).toBe(true);
  });

  it('refuses to save during firing', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    engine.updateAim(210,90);
    expect(engine.launchAim()).toBe(true);
    expect(engine.saveCheckpoint()).toBeNull();
  });

  it('rejects malformed engine data and preserves a prior durable checkpoint on write failure', () => {
    const values = new Map<string, string>();
    const oldWx = (globalThis as { wx?: unknown }).wx;
    (globalThis as { wx?: unknown }).wx = {
      getStorageSync(key: string) { return values.get(key); },
      setStorageSync(key: string, value: string) { values.set(key, value); },
      removeStorageSync(key: string) { values.delete(key); },
    };
    const engine = new GameEngine();
    engine.startGame('zen');
    const payload = engine.saveCheckpoint()!;
    expect(engine.restoreCheckpoint('{')).toBe(false);
    expect(engine.restoreCheckpoint(JSON.stringify({ version: 1, state: {} }))).toBe(false);

    const prior = { runId: 'ok', payload };
    expect(saveCheckpoint(prior)).toBe(true);
    (globalThis as { wx?: unknown }).wx = { setStorageSync() { throw Error('full'); }, getStorageSync() { return null; } };
    expect(saveCheckpoint({ runId: 'bad', payload: '{' })).toBe(false);
    (globalThis as { wx?: unknown }).wx = {
      getStorageSync(key: string) { return values.get(key); },
      setStorageSync(key: string, value: string) { values.set(key, value); },
      removeStorageSync(key: string) { values.delete(key); },
    };
    expect(loadCheckpoint()).toEqual(prior);
    clearCheckpoint();
    (globalThis as { wx?: unknown }).wx = oldWx;
  });
});
