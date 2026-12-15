import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WxPassiveAds } from '../src/minigame/wxPassiveAds';

function ad() {
  let load = () => {};
  let close = () => {};
  let error = () => {};
  let resize = (_: { width: number; height: number }) => {};
  return {
    show: vi.fn(async () => {}),
    hide: vi.fn(),
    destroy: vi.fn(),
    onLoad: (cb: typeof load) => { load = cb; },
    onClose: (cb: typeof close) => { close = cb; },
    onError: (cb: typeof error) => { error = cb; },
    onResize: (cb: typeof resize) => { resize = cb; },
    load: () => load(),
    close: () => close(),
    error: () => error(),
    resize: (width: number, height: number) => resize({ width, height }),
  };
}

const settings = {
  collection: { enabled: true, unitId: 'mock-collection' },
  interstitial: { enabled: true, unitId: 'mock-interstitial' },
};
const rect = { left: 20, top: 150, width: 250, height: 80 };
const memory = new Map<string, string>();
const wx = {
  getStorageSync: (key: string) => memory.get(key),
  setStorageSync: (key: string, value: string) => { memory.set(key, value); },
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 650, pixelRatio: 2 }),
  createCustomAd: vi.fn(ad),
  createInterstitialAd: vi.fn(ad),
};

function finish(manager: WxPassiveAds, id: number, eligible = true): void {
  manager.beginRun('run-' + id);
  manager.finishRun(eligible);
  manager.update('results');
}

function exit(manager: WxPassiveAds): void {
  manager.update('other');
  manager.tryInterstitial();
}

beforeEach(() => {
  memory.clear();
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T01:00:00Z'));
  vi.stubGlobal('wx', wx);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('WeChat passive ad experiment', () => {
  it('keeps both placements disabled by default and accepts missing SDK support', () => {
    const disabled = new WxPassiveAds();
    disabled.update('collection', rect);
    for (let i = 1; i <= 4; i++) finish(disabled, i);
    exit(disabled);
    expect(wx.createCustomAd).not.toHaveBeenCalled();
    expect(wx.createInterstitialAd).not.toHaveBeenCalled();
    expect(memory.size).toBe(0);

    vi.stubGlobal('wx', { getWindowInfo: wx.getWindowInfo });
    const unsupported = new WxPassiveAds(settings);
    expect(() => unsupported.update('collection', rect)).not.toThrow();
    for (let i = 1; i <= 4; i++) finish(unsupported, i);
    expect(() => exit(unsupported)).not.toThrow();
  });

  it('checks the reserved area and waits for native dimensions before showing', async () => {
    const manager = new WxPassiveAds(settings);
    manager.update('other', rect);
    manager.update('collection');
    manager.update('collection', { ...rect, top: 600 });
    expect(wx.createCustomAd).not.toHaveBeenCalled();
    manager.update('collection', rect);
    manager.update('collection', rect);
    expect(wx.createCustomAd).toHaveBeenCalledTimes(1);
    expect(wx.createCustomAd.mock.calls[0]).toEqual([
      { adUnitId: settings.collection.unitId, style: { left: 20, top: 150, width: 250 } },
    ]);

    const native = wx.createCustomAd.mock.results[0]!.value;
    native.load();
    expect(native.show).not.toHaveBeenCalled();
    native.resize(250, 80);
    await Promise.resolve();
    expect(native.show).toHaveBeenCalledTimes(1);
    native.close();
    native.close();
    manager.update('collection', rect);
    expect(wx.createCustomAd).toHaveBeenCalledTimes(1);
    expect(new WxPassiveAds(settings).getStats('collection')).toEqual({ shown: 1, closed: 1, failed: 0 });
  });

  it('tears down custom ads on overflow, backgrounding, and stale display callbacks', async () => {
    const manager = new WxPassiveAds(settings);
    manager.update('collection', rect);
    const oversized = wx.createCustomAd.mock.results[0]!.value;
    oversized.load();
    oversized.resize(250, 81);
    expect(oversized.show).not.toHaveBeenCalled();
    expect(oversized.destroy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);
    manager.update('other');
    manager.update('collection', rect);
    const ad = wx.createCustomAd.mock.results[1]!.value;
    ad.resize(250, 80);
    ad.load();
    manager.setHidden(true);
    manager.update('other');
    ad.close();
    await Promise.resolve();
    expect(ad.hide).toHaveBeenCalled();
    expect(ad.destroy).toHaveBeenCalledTimes(1);
    expect(manager.getStats('collection')).toEqual({ shown: 0, closed: 0, failed: 1 });
    manager.setHidden(false);
    manager.update('other', rect);
    expect(wx.createCustomAd).toHaveBeenCalledTimes(2);
  });

  it('discards late loads when a collection slot disappears or moves', () => {
    const manager = new WxPassiveAds(settings);
    manager.update('collection', rect);
    const original = wx.createCustomAd.mock.results[0]!.value;
    manager.update('collection', { ...rect, top: rect.top + 15 });
    original.resize(250, 80);
    original.load();
    expect(original.show).not.toHaveBeenCalled();
    expect(original.destroy).toHaveBeenCalledTimes(1);
    manager.update('collection');

    vi.advanceTimersByTime(60_000);
    manager.update('other');
    manager.update('collection', rect);
    const reopened = wx.createCustomAd.mock.results[1]!.value;
    reopened.load();
    manager.update('collection');
    reopened.resize(250, 80);
    expect(reopened.show).not.toHaveBeenCalled();
    expect(reopened.destroy).toHaveBeenCalledTimes(1);
  });

  it('requires an eligible active exit, avoids rewarded ads, and preserves caps across launches', async () => {
    const first = new WxPassiveAds(settings);
    for (let i = 1; i <= 3; i++) {
      finish(first, i);
      exit(first);
    }
    finish(first, 4, false);
    exit(first);
    expect(wx.createInterstitialAd).not.toHaveBeenCalled();

    finish(first, 5);
    first.rewarded();
    exit(first);
    expect(wx.createInterstitialAd).not.toHaveBeenCalled();

    const resumed = new WxPassiveAds(settings);
    finish(resumed, 5);
    exit(resumed);
    expect(wx.createInterstitialAd).not.toHaveBeenCalled();
    finish(resumed, 6);
    resumed.tryInterstitial();
    expect(wx.createInterstitialAd).not.toHaveBeenCalled();
    exit(resumed);
    exit(resumed);
    expect(wx.createInterstitialAd).toHaveBeenCalledTimes(1);
    expect(resumed.isShowing()).toBe(true);
    const interstitial = wx.createInterstitialAd.mock.results[0]!.value;
    await Promise.resolve();
    interstitial.close();
    interstitial.error();
    expect(resumed.isShowing()).toBe(false);

    const nextLaunch = new WxPassiveAds(settings);
    expect(nextLaunch.getStats('interstitial')).toEqual({ shown: 1, closed: 1, failed: 0 });
    for (let i = 7; i <= 9; i++) {
      finish(nextLaunch, i);
      exit(nextLaunch);
    }
    expect(wx.createInterstitialAd).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(86_400_000);
    finish(nextLaunch, 10);
    exit(nextLaunch);
    expect(wx.createInterstitialAd).toHaveBeenCalledTimes(2);
  });

  it('does not call the SDK when frequency caps cannot be saved, and finishes failed displays', async () => {
    const manager = new WxPassiveAds(settings);
    for (let i = 1; i <= 4; i++) finish(manager, i);
    vi.stubGlobal('wx', { ...wx, setStorageSync: () => { throw Error('quota'); } });
    exit(manager);
    expect(wx.createInterstitialAd).not.toHaveBeenCalled();

    vi.stubGlobal('wx', wx);
    const next = new WxPassiveAds(settings);
    finish(next, 5);
    const failed = ad();
    failed.show.mockRejectedValueOnce(Error('no fill'));
    wx.createInterstitialAd.mockReturnValueOnce(failed);
    exit(next);
    await Promise.resolve();
    expect(next.isShowing()).toBe(false);
    expect(failed.destroy).toHaveBeenCalledTimes(1);
    expect(next.getStats('interstitial')).toEqual({ shown: 0, closed: 0, failed: 1 });
  });

  it('releases the lobby after a foreground return without an interstitial close event', async () => {
    const manager = new WxPassiveAds(settings);
    for (let i = 1; i <= 4; i++) finish(manager, i);
    exit(manager);
    const native = wx.createInterstitialAd.mock.results[0]!.value;
    await Promise.resolve();
    manager.setHidden(true);
    manager.setHidden(false);
    native.close();
    expect(native.destroy).toHaveBeenCalledTimes(1);
    expect(manager.isShowing()).toBe(false);
    expect(manager.getStats('interstitial')).toEqual({ shown: 1, closed: 0, failed: 0 });
  });
});
