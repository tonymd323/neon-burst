import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { clearCheckpoint, loadCheckpoint, saveCheckpoint } from '../src/minigame/wxCheckpoint';
import { isWeeklyConfig } from '../src/minigame/wxWeekly';
import previousWeekly from './fixtures/d484d8d-weekly.json';

describe('WeChat engine resume checkpoints', () => {
  it('continues a weekly save produced by d484d8d without bypassing its unlock or rerolling combat', () => {
    // Synthetic opening week, phantom core. The reference shot was played on d484d8d.
    const payload = JSON.stringify(previousWeekly);
    const engine = new GameEngine();
    expect(engine.restoreCheckpoint(payload)).toBe(false);
    engine.unlockProtocol();
    expect(engine.restoreCheckpoint(payload)).toBe(true);
    const before = engine.getSnapshot();
    expect(isWeeklyConfig(before.protocol!.config, Date.UTC(2026, 11, 17))).toBe(true);
    expect(before.protocol!.rng).toBe(3105938910);
    engine.updateAim(179, 241);
    expect(engine.launchAim()).toBe(true);
    for (let i = 0; i < 1800 && engine.getSnapshot().phase === 'FIRING'; i++) engine.update(1 / 60);
    expect(engine.getSnapshot()).toMatchObject({
      phase: 'PROTOCOL_SELECT', wave: 1, score: 269, starterCore: 'phantom_core',
      protocol: { seed: 1459, heat: 8, turns: 1, rng: 3669512178 },
    });
  });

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
