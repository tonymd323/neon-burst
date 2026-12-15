import { readWxText, writeWxText } from './wxCheckpoint';
import { getWindowMetrics, getWx, type WxApi } from './wxShim';

export interface PassiveAdRect { left: number; top: number; width: number; height: number }
type Screen = 'other' | 'collection' | 'results';
type Placement = 'collection' | 'interstitial';
type Metric = 'shown' | 'failed' | 'closed';
type Counts = Record<Metric, number>;
type Slot = { enabled: boolean; unitId: string };
type Settings = Partial<Record<Placement, Slot>>;

interface FullscreenAd {
  show: () => Promise<void>;
  destroy: () => void;
  onClose: (callback: () => void) => void;
  onError: (callback: () => void) => void;
}

interface CustomAd extends FullscreenAd {
  hide: () => void | Promise<void>;
  style?: { realWidth?: number; realHeight?: number };
  onLoad: (callback: () => void) => void;
  onResize?: (callback: (size: { width: number; height: number }) => void) => void;
}

interface PassiveWxApi extends WxApi {
  createCustomAd?: (options: { adUnitId: string; style: Omit<PassiveAdRect, 'height'> }) => CustomAd;
  createInterstitialAd?: (options: { adUnitId: string }) => FullscreenAd;
}

interface Ledger {
  completed: number;
  lastInterstitial: number;
  lastInterstitialRun: number;
  run: { id: string; completed: boolean; rewarded: boolean };
  stats: Record<Placement, Counts>;
}

const KEY = 'neon_burst_wx_passive_ads_v1';
const DEFAULT_SETTINGS: Record<Placement, Slot> = {
  collection: { enabled: false, unitId: '' },
  interstitial: { enabled: false, unitId: '' },
};
const NEW_PLAYER_RUNS = 3;
const INTERSTITIAL_INTERVAL = 86_400_000;
const RUN_INTERVAL = 3;
const COLLECTION_INTERVAL = 60_000;

function emptyCounts(): Counts {
  return { shown: 0, failed: 0, closed: 0 };
}

function counter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validCounts(value: Counts | undefined): boolean {
  return Boolean(value && counter(value.shown) && counter(value.failed) && counter(value.closed));
}

function emptyLedger(): Ledger {
  return {
    completed: 0, lastInterstitial: 0, lastInterstitialRun: 0,
    run: { id: '', completed: false, rewarded: false },
    stats: { collection: emptyCounts(), interstitial: emptyCounts() },
  };
}

function loadLedger(): Ledger {
  try {
    const saved: Ledger | null = JSON.parse(readWxText(KEY) || 'null');
    if (saved && counter(saved.completed) && counter(saved.lastInterstitial) &&
        counter(saved.lastInterstitialRun) && saved.lastInterstitialRun <= saved.completed &&
        typeof saved.run?.id === 'string' && typeof saved.run.completed === 'boolean' &&
        typeof saved.run.rewarded === 'boolean' && validCounts(saved.stats?.collection) &&
        validCounts(saved.stats?.interstitial)) return saved;
  } catch { /* An unreadable ledger starts with new-player protection. */ }
  return emptyLedger();
}

function insideWindow(rect: PassiveAdRect, win: ReturnType<typeof getWindowMetrics>): boolean {
  return [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) &&
    rect.width > 0 && rect.height > 0 &&
    rect.left >= Math.max(0, win.safeArea?.left ?? 0) &&
    rect.top >= Math.max(0, win.safeArea?.top ?? 0) &&
    rect.left + rect.width <= Math.min(win.windowWidth, win.safeArea?.right ?? win.windowWidth) &&
    rect.top + rect.height <= Math.min(win.windowHeight, win.safeArea?.bottom ?? win.windowHeight);
}

function hide(ad: CustomAd): void {
  try { void Promise.resolve(ad.hide()).catch(() => {}); } catch { /* Destroy follows. */ }
}

function destroy(ad: FullscreenAd): void {
  try { ad.destroy(); } catch { /* SDK teardown is best effort. */ }
}

export class WxPassiveAds {
  private readonly collectionId: string;
  private readonly interstitialId: string;
  private readonly ledger: Ledger;
  private screen: Screen = 'other';
  private hidden = false;
  private resultTicket = false;
  private collectionAttempted = false;
  private lastCollection = -Infinity;
  private collection?: { rect: PassiveAdRect; stop: () => void };
  private interstitial?: { stop: () => void; shown: boolean };
  private nonce = 0;

  constructor(settings: Settings = DEFAULT_SETTINGS) {
    this.collectionId = settings.collection?.enabled ? settings.collection.unitId.trim() : '';
    this.interstitialId = settings.interstitial?.enabled ? settings.interstitial.unitId.trim() : '';
    this.ledger = this.collectionId || this.interstitialId ? loadLedger() : emptyLedger();
  }

  private persist(): boolean {
    return writeWxText(KEY, JSON.stringify(this.ledger));
  }

  private count(placement: Placement, metric: Metric): void {
    this.ledger.stats[placement][metric]++;
    this.persist();
  }

  getStats(placement: Placement): Readonly<Counts> {
    return { ...this.ledger.stats[placement] };
  }

  beginRun(runId?: string): void {
    this.collection?.stop();
    if (!this.interstitialId) return;
    const id = runId || Date.now().toString(36) + '-' + (++this.nonce);
    this.interstitial?.stop();
    this.resultTicket = false;
    if (id === this.ledger.run.id) return;
    this.ledger.run = { id, completed: false, rewarded: false };
    this.persist();
  }

  finishRun(eligible: boolean): void {
    const run = this.ledger.run;
    if (!this.interstitialId || !eligible || !run.id || run.completed) return;
    run.completed = true;
    this.ledger.completed++;
    this.resultTicket = this.persist() && this.ledger.completed > NEW_PLAYER_RUNS;
  }

  rewarded(): void {
    this.collectionAttempted = true;
    this.collection?.stop();
    if (!this.interstitialId || !this.ledger.run.id) return;
    this.ledger.run.rewarded = true;
    this.resultTicket = false;
    this.persist();
  }

  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    if (hidden) {
      this.collection?.stop();
      if (this.interstitial && !this.interstitial.shown) this.interstitial.stop();
      this.resultTicket = false;
    } else {
      // Returning from an ad's landing page may omit the native close callback.
      this.interstitial?.stop();
    }
  }

  isShowing(): boolean {
    return Boolean(this.interstitial);
  }

  update(screen: Screen, rect?: PassiveAdRect): void {
    if (screen !== this.screen) {
      this.collection?.stop();
      this.collectionAttempted = false;
      if (screen !== 'other') this.interstitial?.stop();
      if (screen === 'collection') this.resultTicket = false;
      this.screen = screen;
    }

    if (!this.collectionId || this.hidden || screen !== 'collection') return;
    if (!rect || !insideWindow(rect, getWindowMetrics())) {
      this.collection?.stop();
      return;
    }
    if (this.collection) {
      const old = this.collection.rect;
      if (old.left !== rect.left || old.top !== rect.top ||
          old.width !== rect.width || old.height !== rect.height) this.collection.stop();
      return;
    }
    if (this.collectionAttempted || Date.now() - this.lastCollection < COLLECTION_INTERVAL) return;
    const wx = getWx() as PassiveWxApi | null;
    if (typeof wx?.createCustomAd !== 'function') return;
    this.collectionAttempted = true;
    this.lastCollection = Date.now();
    this.showCollection(() => wx.createCustomAd!({
      adUnitId: this.collectionId,
      style: { left: rect.left, top: rect.top, width: rect.width },
    }), { ...rect });
  }

  private showCollection(create: () => CustomAd, rect: PassiveAdRect): void {
    let ad: CustomAd;
    try {
      ad = create();
      if (typeof ad.destroy !== 'function' || typeof ad.hide !== 'function') throw Error('unsupported ad');
    } catch {
      this.count('collection', 'failed');
      return;
    }

    let requested = false;
    let shown = false;
    let loaded = false;
    let size: { width: number; height: number } | undefined;
    const stop = () => {
      if (this.collection !== current) return;
      this.collection = undefined;
      clearTimeout(timeout);
      hide(ad);
      destroy(ad);
    };
    const fail = () => {
      if (this.collection !== current) return;
      this.count('collection', 'failed');
      stop();
    };
    const current = { rect, stop };
    const timeout = setTimeout(fail, 8_000);
    const markShown = () => {
      if (shown) return;
      shown = true;
      clearTimeout(timeout);
      this.count('collection', 'shown');
    };
    const showWhenReady = () => {
      if (this.collection !== current || !size) return;
      if (!Number.isFinite(size.width) || !Number.isFinite(size.height) ||
          size.width <= 0 || size.height <= 0 || size.width > rect.width || size.height > rect.height ||
          !insideWindow(rect, getWindowMetrics())) {
        fail();
        return;
      }
      if (!loaded || requested) return;
      requested = true;
      try {
        void Promise.resolve(ad.show()).then(() => {
          if (this.collection === current) markShown();
          else hide(ad);
        }, fail);
      } catch { fail(); }
    };

    this.collection = current;
    try {
      ad.onClose(() => {
        if (this.collection !== current || !requested) return;
        markShown();
        this.count('collection', 'closed');
        stop();
      });
      ad.onError(fail);
      ad.onResize?.(nextSize => {
        size = nextSize;
        showWhenReady();
      });
      ad.onLoad(() => {
        loaded = true;
        const width = ad.style?.realWidth;
        const height = ad.style?.realHeight;
        if (!size && typeof width === 'number' && typeof height === 'number') size = { width, height };
        showWhenReady();
      });
    } catch { fail(); }
  }

  tryInterstitial(): void {
    if (this.screen !== 'other' || !this.resultTicket) return;
    this.resultTicket = false;
    const ledger = this.ledger;
    if (this.hidden || this.interstitial || ledger.run.rewarded ||
        (ledger.lastInterstitialRun > 0 && (Date.now() - ledger.lastInterstitial < INTERSTITIAL_INTERVAL ||
          ledger.completed - ledger.lastInterstitialRun < RUN_INTERVAL))) return;
    const wx = getWx() as PassiveWxApi | null;
    if (typeof wx?.createInterstitialAd !== 'function' ||
        typeof wx.getStorageSync !== 'function' || typeof wx.setStorageSync !== 'function') return;
    // Spend the frequency allowance durably before contacting the SDK, including failed attempts.
    ledger.lastInterstitial = Date.now();
    ledger.lastInterstitialRun = ledger.completed;
    if (!this.persist()) return;

    let ad: FullscreenAd;
    try {
      ad = wx.createInterstitialAd({ adUnitId: this.interstitialId });
      if (typeof ad.destroy !== 'function') throw Error('unsupported ad');
    } catch {
      this.count('interstitial', 'failed');
      return;
    }
    const stop = () => {
      if (this.interstitial !== current) return;
      this.interstitial = undefined;
      clearTimeout(timeout);
      destroy(ad);
    };
    const fail = () => {
      if (this.interstitial !== current) return;
      this.count('interstitial', 'failed');
      stop();
    };
    const current = { stop, shown: false };
    const timeout = setTimeout(() => current.shown ? stop() : fail(), 90_000);
    const markShown = () => {
      if (this.interstitial !== current || current.shown) return;
      current.shown = true;
      this.count('interstitial', 'shown');
    };

    this.interstitial = current;
    try {
      ad.onClose(() => {
        if (this.interstitial !== current) return;
        markShown();
        this.count('interstitial', 'closed');
        stop();
      });
      ad.onError(fail);
      if (this.interstitial === current) void Promise.resolve(ad.show()).then(markShown, fail);
    } catch { fail(); }
  }
}
