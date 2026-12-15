import { readWxText, writeWxText } from './wxCheckpoint';
import { getWx, type WxRewardedVideoAd } from './wxShim';

export interface AdSlot {
  unitId: string;
  enabled: boolean;
  dailyLimit: number;
  oncePerRun: boolean;
  assists: boolean;
}

// Configure each slot separately. A blank unit ID always hides that slot.
// Assistance affects play; the caller must route it through the engine's
// assisted-run action. Cosmetic and settlement grants never change rank.
function slot(dailyLimit: number, oncePerRun = false, assists = false): AdSlot {
  return { unitId: '', enabled: false, dailyLimit, oncePerRun, assists };
}

export const REWARDED_AD_SLOTS = {
  extra_reroll: slot(12, true, true),
  revive_shield: slot(12, true, true),
  double_coins: slot(12, true),
  protocol_loot: slot(12, true),
  skin_trial: slot(2),
  daily_capsule: slot(3),
  daily_chest: slot(3),
  tactical_drink: slot(2),
  equipment_reforge: slot(2),
  seasonal_material: slot(1),
  hero_trial: slot(1),
  protocol_chest: slot(1),
};

export type RewardedAdPlacement = keyof typeof REWARDED_AD_SLOTS;
type AdSettings = Partial<Record<RewardedAdPlacement, AdSlot>>;
type Metric = 'requests' | 'shown' | 'completed' | 'cancelled' | 'failed' | 'granted' | 'grantFailed';
type AdStats = Record<Metric, number>;
type Counts = Partial<Record<RewardedAdPlacement, number>>;
interface AdLedger {
  day: number;
  views: number;
  lastView: number;
  finished: number;
  daily: Counts;
  stats: Partial<Record<RewardedAdPlacement, AdStats>>;
  run: {
    id: string;
    protected: boolean;
    finished: boolean;
    views: number;
    granted: RewardedAdPlacement[];
  };
  // A confirmed completion can be delivered again if the grant rejected
  // before mutating game state. Never start another ad for this receipt.
  pending?: RewardedAdPlacement;
}

const KEY = 'neon_burst_wx_reward_ads_v2';
const MIN_INTERVAL = 60_000;
const DAILY_LIMIT = 12;
const RUN_LIMIT = 3;
const NEW_PLAYER_RUNS = 3;
const dayIndex = () => Math.floor((Date.now() + 8 * 3_600_000) / 86_400_000);

function emptyLedger(): AdLedger {
  return {
    day: dayIndex(), views: 0, lastView: 0, finished: 0, daily: {}, stats: {},
    run: { id: '', protected: true, finished: false, views: 0, granted: [] },
  };
}

function loadLedger(): AdLedger {
  try {
    const val = JSON.parse(readWxText(KEY) || 'null');
    if (typeof val?.run?.id === 'string' && Array.isArray(val.run.granted) &&
        Number.isInteger(val.finished) && Number.isInteger(val.views) &&
        Number.isInteger(val.run.views) && val.daily && val.stats) return val;
  } catch { /* Start with protected runs if local counters cannot be read. */ }
  return emptyLedger();
}

function emptyStats(): AdStats {
  return { requests: 0, shown: 0, completed: 0, cancelled: 0, failed: 0, granted: 0, grantFailed: 0 };
}

export class WxRewardedAdManager {
  private readonly ledger = loadLedger();
  private showing = false;
  private cancel?: () => void;
  private nonce = 0;
  private readonly ads = new Map<string, WxRewardedVideoAd>();

  constructor(private readonly settings: AdSettings = REWARDED_AD_SLOTS, private readonly onRequest?: () => void) {}

  private persist(): boolean {
    return writeWxText(KEY, JSON.stringify(this.ledger));
  }

  private rollDay(): void {
    const day = dayIndex();
    if (this.ledger.day >= day) return;
    this.ledger.day = day;
    this.ledger.daily = {};
    this.ledger.views = 0;
    // A run spanning midnight retains its own cap and cooldown.
  }

  /** Pass the stored ID when resuming a checkpoint. */
  resetRunCaps(runId = Date.now().toString(36) + '-' + (++this.nonce)): void {
    this.rollDay();
    if (runId && runId === this.ledger.run.id) return;
    this.cancel?.();
    this.ledger.run = {
      id: runId, protected: this.ledger.finished < NEW_PLAYER_RUNS,
      finished: false, views: 0, granted: [],
    };
    delete this.ledger.pending;
    this.persist();
  }

  finishRun(): void {
    const run = this.ledger.run;
    if (!run.id || run.finished) return;
    run.finished = true;
    this.ledger.finished++;
    this.persist();
  }

  isShowing(): boolean {
    return this.showing;
  }

  getStats(placement: RewardedAdPlacement): Readonly<AdStats> {
    return { ...(this.ledger.stats[placement] ?? emptyStats()) };
  }

  isAvailable(placement?: RewardedAdPlacement): boolean {
    if (typeof getWx()?.createRewardedVideoAd !== 'function') return false;
    const configured = (cfg?: AdSlot) => Boolean(cfg?.enabled && cfg.unitId.trim());
    return placement ? configured(this.settings[placement]) : Object.values(this.settings).some(configured);
  }

  canShow(placement: RewardedAdPlacement): boolean {
    const l = this.ledger;
    if (this.showing) return false;
    if (l.pending) return l.pending === placement;
    const cfg = this.settings[placement];
    if (!cfg || !this.isAvailable(placement)) return false;
    if (cfg.oncePerRun && (!l.run.id || l.run.granted.includes(placement))) return false;
    if ((placement === 'double_coins' && l.run.granted.includes('protocol_loot')) ||
        (placement === 'protocol_loot' && l.run.granted.includes('double_coins'))) return false;
    if (l.finished < NEW_PLAYER_RUNS || (cfg.oncePerRun && l.run.protected)) return false;
    if (l.lastView && Date.now() - l.lastView < MIN_INTERVAL) return false;
    this.rollDay();
    return l.views < DAILY_LIMIT && (!cfg.oncePerRun || l.run.views < RUN_LIMIT) &&
      (l.daily[placement] ?? 0) < cfg.dailyLimit;
  }

  /**
   * Grant synchronously after explicit completion. The callback returns false
   * only if nothing changed. It must recheck that the relevant choice or run
   * is still current. Simultaneous taps share no pending SDK listeners.
   */
  async show(placement: RewardedAdPlacement, grant: () => boolean): Promise<boolean> {
    if (!this.canShow(placement) || !this.persist()) return false;
    const cfg = this.settings[placement]!;
    const l = this.ledger;
    const run = l.run;
    const stats = l.stats[placement] ?? (l.stats[placement] = emptyStats());
    this.showing = true;
    try {
      if (!l.pending) {
        this.onRequest?.();
        stats.requests++;
        let counted = false;
        const countView = () => {
          if (counted || run !== l.run) return;
          counted = true;
          this.rollDay();
          stats.shown++;
          l.views++;
          l.lastView = Date.now();
          if (cfg.oncePerRun) run.views++;
          this.persist();
        };
        const outcome = await this.play(cfg.unitId.trim(), countView);
        if (outcome !== 'completed' || run !== l.run) {
          if (outcome === 'cancelled') stats.cancelled++;
          else stats.failed++;
          return false;
        }
        stats.completed++;
        l.lastView = Date.now();
        l.pending = placement;
        this.persist();
      }

      // Reserve the receipt before calling external code so an onHide or
      // duplicated completion cannot re-enter the same award.
      delete l.pending;
      if (cfg.oncePerRun) run.granted.push(placement);
      this.rollDay();
      l.daily[placement] = (l.daily[placement] ?? 0) + 1;
      this.persist();
      if (!grant()) {
        stats.grantFailed++;
        if (run === l.run) {
          if (cfg.oncePerRun) run.granted.pop();
          l.daily[placement] = (l.daily[placement] ?? 1) - 1;
          l.pending = placement;
        }
        return false;
      }
      stats.granted++;
      return true;
    } catch {
      // A throwing grant may already have mutated state. Keep it reserved.
      stats.grantFailed++;
      return false;
    } finally {
      this.cancel = undefined;
      this.showing = false;
      this.persist();
    }
  }

  private play(unitId: string, countView: () => void): Promise<'completed' | 'cancelled' | 'failed'> {
    return new Promise(resolve => {
      let ad: WxRewardedVideoAd | undefined;
      let done = false;
      const finish = (outcome: 'completed' | 'cancelled' | 'failed') => {
        if (done) return;
        done = true;
        clearTimeout(timeout);
        try { ad?.offClose?.(close); } catch { /* Listen once even on old clients. */ }
        try { ad?.offError?.(fail); } catch { /* Idempotent callbacks below. */ }
        if (outcome === 'failed') this.ads.delete(unitId);
        else countView();
        resolve(outcome);
      };
      const fail = () => finish('failed');
      const close = (res?: { isEnded?: boolean }) => finish(res?.isEnded === true ? 'completed' : 'cancelled');
      const timeout = setTimeout(fail, 180_000);
      this.cancel = fail;
      try {
        ad = this.ads.get(unitId) ?? getWx()?.createRewardedVideoAd?.({ adUnitId: unitId });
        if (!ad) return fail();
        if (ad.offClose && ad.offError) this.ads.set(unitId, ad);
        ad.onClose(close);
        ad.onError(fail);
        const video = ad;
        const shown = () => { if (!done) countView(); };
        video.show().then(shown, async () => {
          if (done) return;
          try {
            await video.load();
            if (!done) await video.show();
            shown();
          } catch { fail(); }
        });
      } catch { fail(); }
    });
  }
}
