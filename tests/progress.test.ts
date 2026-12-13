import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { createDefaultMetaState, META_STORAGE_KEY, TACTICAL_DRINK_DEFS } from '../src/game/meta';
import { getActiveStorageSeasonId, getCurrentSeasonStorageKeys } from '../src/game/season';
import { mergeProgress, progressKeys } from '../src/game/progress';
import type { MetaState } from '../src/game/types';
import { AccountClient, type AccountUser, type ProgressResult } from '../src/net/api';
import { ProgressSync } from '../src/net/progress';
import { maxPlausibleScore, validateScorePayload } from '../worker/src/validation';

const profile = (id: string): AccountUser => ({
  id, username: id, unlockedTier: 1, bestScores: { roguelite: 0, zen: 0 },
});

function browser() {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
  return storage;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T05:00:00Z'));
  browser();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function sample() {
  const meta = createDefaultMetaState();
  meta.inkCoins = 1900;
  meta.heroLevels.inferno_reaper = 4;
  meta.selectedHero = 'inferno_reaper';
  meta.equipLevels.thunderfury_nozzle = 5;
  meta.equippedWeapon = 'thunderfury_nozzle';
  meta.equipAffixes.thunderfury_nozzle = 'affix_crit_5';
  meta.cubeUnlocked = ['cube_echo_volley'];
  meta.cubeWeaponPower = 'cube_echo_volley';
  meta.paragon.level = 27;
  meta.paragon.points.offense = 15;
  meta.drinkInventory.drink_volt_soda = 5;
  meta.armedDrinks = ['drink_volt_soda'];
  meta.unlockedSkins.push('prism_rainbow');
  meta.selectedBallSkin = 'prism_rainbow';
  meta.journey.maxWave = 42;
  meta.journey.claimed = ['j_wave_10'];
  return meta;
}

class Cloud {
  user = profile('a');
  revision = 0;
  state: MetaState | null = null;
  tier = 1;
  offline = false;
  getUser() { return this.user; }
  async syncProgress(tier: number, revision?: number, state?: MetaState): Promise<ProgressResult> {
    if (this.offline) throw new Error('offline');
    const saved = !!state && this.revision === revision;
    this.tier = Math.max(this.tier, tier);
    if (state && saved) {
      this.revision++;
      this.state = structuredClone(state);
    }
    return { accountId: this.user.id, revision: this.revision, state: structuredClone(this.state),
      saved, seasonId: getActiveStorageSeasonId(), unlockedTier: this.tier };
  }
}

function device(cloud: Cloud) {
  const engine = new GameEngine(undefined, null);
  const status = vi.fn();
  const sync = new ProgressSync(engine, cloud, status);
  sync.bind();
  return { engine, sync, status };
}

describe('account progress', () => {
  it('restores the full legacy inventory, then synchronizes spending without refunding it', async () => {
    const cloud = new Cloud();
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(sample()));
    localStorage.setItem(getCurrentSeasonStorageKeys().unlockedTier, '4');
    const first = device(cloud);
    await first.sync.flush();
    expect(cloud.state).toEqual(sample());
    expect(cloud.tier).toBe(4);
    browser();
    const second = device(cloud);
    await second.sync.flush();
    expect(second.engine.getMetaState()).toEqual(sample());
    expect(second.engine.getSnapshot().unlockedTier).toBe(4);
    expect(second.engine.openMysteryCapsules(5)).toHaveLength(5);
    await second.sync.flush();
    expect(cloud.state?.inkCoins).toBe(1540);
    expect(cloud.state?.capsulePulls).toBe(5);
    await first.sync.flush();
    expect(first.engine.getMetaState()).toEqual(second.engine.getMetaState());
    expect(cloud.revision).toBe(2);
  });

  it('does not upload a pristine installation before the old device imports its progress', async () => {
    const cloud = new Cloud();
    const clean = device(cloud);
    await clean.sync.flush();
    expect(cloud.revision).toBe(0);
    browser();
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(sample()));
    await device(cloud).sync.flush();
    await clean.sync.flush();
    expect(clean.engine.getMetaState()).toEqual(sample());
  });

  it('keeps unlocks, records and currency separate across logout and account switches', () => {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(sample()));
    const engine = new GameEngine(undefined, 'a');
    engine.setUnlockedTier(5);
    engine.syncCloudBestScores(37000000, 35);
    engine.useAccount(null);
    expect(engine.getMetaState()).toEqual(createDefaultMetaState());
    engine.useAccount('b');
    expect(engine.getSnapshot()).toMatchObject({ bestScore: 0, unlockedTier: 1 });
    expect(engine.getMetaState()).toEqual(createDefaultMetaState());
    engine.useAccount('a');
    expect(engine.getSnapshot()).toMatchObject({ bestScore: 37000000, unlockedTier: 5 });
    expect(engine.getMetaState()).toEqual(sample());
    expect(localStorage.getItem(META_STORAGE_KEY)).toBe(JSON.stringify(sample()));
  });

  it('discards in-flight downloads when the account changes', async () => {
    const cloud = new Cloud();
    cloud.state = sample();
    const { engine, sync } = device(cloud);
    const pending = sync.flush();
    cloud.user = profile('b');
    sync.bind();
    await pending;
    expect(engine.getMetaState()).toEqual(createDefaultMetaState());
    expect(localStorage.getItem(progressKeys('b').meta)).toBeNull();
  });

  it('persists offline changes and resolves a newer remote revision before writing', async () => {
    const cloud = new Cloud();
    cloud.state = sample();
    cloud.revision = 2;
    const { engine, sync, status } = device(cloud);
    await sync.flush();
    cloud.offline = true;
    engine.buyTacticalDrink('drink_lucky_fizz', 1);
    await sync.flush();
    expect(status).toHaveBeenLastCalledWith('offline');
    cloud.state.inkCoins += 400;
    cloud.state.heroLevels.reef_tech = 3;
    cloud.revision++;
    cloud.offline = false;
    await vi.advanceTimersByTimeAsync(3100);
    expect(status).toHaveBeenLastCalledWith('saved');
    expect(cloud.state.inkCoins).toBe(2300 - TACTICAL_DRINK_DEFS.drink_lucky_fizz.cost);
    expect(cloud.state.drinkInventory.drink_lucky_fizz).toBe(1);
    expect(engine.getMetaState().heroLevels.reef_tech).toBe(3);
    expect(cloud.revision).toBe(4);
  });

  it('keeps a second purchase during a pending upload and never regresses a permanent unlock', async () => {
    const cloud = new Cloud();
    cloud.state = sample();
    cloud.revision = 1;
    const {engine, sync} = device(cloud);
    await sync.flush();
    engine.buyTacticalDrink('drink_volt_soda', 1);
    const first = sync.flush();
    engine.buyTacticalDrink('drink_volt_soda', 1);
    await first;
    expect(cloud.state.drinkInventory.drink_volt_soda).toBe(7);
    expect(cloud.state.inkCoins).toBe(1900 - 2 * TACTICAL_DRINK_DEFS.drink_volt_soda.cost);
    const other = createDefaultMetaState();
    other.heroLevels.octo_punk = 3;
    expect(mergeProgress(other, cloud.state).heroLevels).toMatchObject({ octo_punk: 3, inferno_reaper: 4 });
  });
});

describe('leaderboard validation and retry', () => {
  const score = { mode: 'roguelite' as const, score: 10000000, wave: 30, crisisTier: 1,
    maxCombo: 3300, durationSec: 320, victory: true, starterCore: 'thunder_core', topPerks: '' };

  it('allows genuine late-game growth but rejects outliers, unsafe integers and impossible duration', () => {
    expect(validateScorePayload(score).ok).toBe(true);
    expect(validateScorePayload({ ...score, score: 5800000000, wave: 70, crisisTier: 3 }).ok).toBe(true);
    expect(validateScorePayload({ ...score, wave: 1, victory: false }).ok).toBe(false);
    expect(validateScorePayload({ ...score, durationSec: 1 }).ok).toBe(false);
    expect(validateScorePayload({ ...score, score: 2 ** 53, wave: 999 }).ok).toBe(false);
    expect(validateScorePayload({ ...score, score: maxPlausibleScore('roguelite', 30, 1) + 1 }).ok).toBe(false);
    expect(maxPlausibleScore('zen', 30, 5)).toBe(maxPlausibleScore('zen', 30, 1));
  });

  it('retries only the real run, even after reloading, without inventing guest results', async () => {
    localStorage.setItem(getCurrentSeasonStorageKeys().bestRoguelite, '88888888');
    const submit = vi.fn();
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      if (url.includes('/token?')) return Response.json({ access_token: 'local', refresh_token: 'local', expires_in: 7200 });
      if (url.endsWith('nb_sync_profile')) return Response.json(profile('a'));
      if (url.endsWith('nb_submit_score')) {
        submit(JSON.parse(options.body as string).p);
        if (submit.mock.calls.length === 1) throw new Error('network');
        return Response.json({ accepted: true, bestScore: score.score });
      }
      throw new Error('unexpected request');
    });
    const client = new AccountClient();
    expect((await client.login('tester', 'local')).ok).toBe(true);
    expect(submit).not.toHaveBeenCalled();
    expect((await client.submitScore(score)).accepted).toBe(false);
    const reload = new AccountClient();
    await reload.retryScores();
    await reload.retryScores();
    expect(submit).toHaveBeenCalledTimes(2);
    for (const [s] of submit.mock.calls) expect(s).toEqual({ ...score, seasonId: 's1' });
  });
});
