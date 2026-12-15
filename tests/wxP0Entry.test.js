import { readFileSync } from 'node:fs';
import { buildSync } from "esbuild";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { CHECKPOINT_KEY, CHECKPOINT_RECOVERY_KEY } from "../src/minigame/wxCheckpoint";
import { WX_PRIVATE_STORAGE_PREFIX as PREFIX } from "../src/minigame/wxStorage";
let gameCode;
beforeAll(() => {
  gameCode = buildSync({
    entryPoints: ["src/minigame/main.ts"],
    bundle: true,
    format: "iife",
    target: ["es2018"],
    platform: "browser",
    write: false,
    define: { __WX_TRIAL__: "false" }
  }).outputFiles[0].text;
});
const PRIVATE_KEY = PREFIX + CHECKPOINT_KEY;
const PRIVATE_BACKUP = PREFIX + CHECKPOINT_RECOVERY_KEY;
function miniHost(seed, opts = {}) {
  const storage = new Map(Object.entries(seed));
  const touchedKeys = [], sdkCalls = [], toasts = [];
  const labels = [];
  const frames = [];
  const inputs = {};
  let now = Date.parse("2026-12-21T05:00:00Z");
  const identity = () => [1, 0, 0, 1, 0, 0];
  let canvasCount = 0;
  function canvas() {
    const c = { width: 390, height: 844, getContext: () => ctx };
    const isScreen = canvasCount++ === 0;
    let transform = identity();
    const stack = [];
    const gradient = { addColorStop() {
    } };
    const methods = {
      canvas: c,
      save() {
        stack.push(transform.slice());
      },
      restore() {
        transform = stack.pop() ?? identity();
      },
      setTransform(...values) {
        transform = values;
      },
      translate(x, y) {
        transform = [
          transform[0],
          0,
          0,
          transform[3],
          transform[4] + x * transform[0],
          transform[5] + y * transform[3]
        ];
      },
      scale(x, y) {
        transform = [transform[0] * x, 0, 0, transform[3] * y, transform[4], transform[5]];
      },
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      measureText: (s) => ({ width: String(s).length * 10 }),
      fillText(s, x, y) {
        if (isScreen) labels.push({ text: String(s), x: transform[0] * x + transform[4], y: transform[3] * y + transform[5] });
      }
    };
    const ctx = new Proxy(methods, { get(target, prop) {
      return prop in target ? Reflect.get(target, prop) : () => {
      };
    } });
    return c;
  }
  const wxFake = {
    getWindowInfo: () => ({
      windowWidth: 390,
      windowHeight: 844,
      pixelRatio: 1,
      safeArea: { top: 22, bottom: 813, left: 0, right: 390 }
    }),
    getMenuButtonBoundingClientRect: () => ({ top: 29, bottom: 57 }),
    createCanvas: canvas,
    createImage: () => ({ width: 96, height: 96, onload: null, onerror: null }),
    getStorageSync(key) {
      touchedKeys.push(key);
      if (key === PRIVATE_KEY && opts.checkpointUnreadable) throw Error("read blocked");
      return storage.get(key);
    },
    setStorageSync(key, val) {
      touchedKeys.push(key);
      if (key === PRIVATE_BACKUP && opts.backupFull) throw Error("quota");
      storage.set(key, val);
    },
    removeStorageSync(key) {
      touchedKeys.push(key);
      storage.delete(key);
    },
    showToast: ({ title }) => toasts.push(title)
  };
  for (const event of ["onTouchStart", "onTouchMove", "onTouchEnd", "onTouchCancel", "onHide", "onShow", "onWindowResize"]) {
    wxFake[event] = (fn) => {
      inputs[event] = fn;
    };
  }
  for (const api of [
    "request",
    "login",
    "getUserInfo",
    "getSetting",
    "authorize",
    "createUserInfoButton",
    "getOpenDataContext",
    "setUserCloudStorage",
    "getFriendCloudStorage",
    "createRewardedVideoAd",
    "createInterstitialAd",
    "showShareMenu",
    "shareAppMessage"
  ]) {
    wxFake[api] = () => {
      sdkCalls.push(api);
      throw Error("unavailable in private test");
    };
  }
  class MockDate extends Date {
    static now() {
      return now;
    }
  }
  const vm = createContext({
    wx: wxFake,
    Date: MockDate,
    performance: { now: () => now },
    requestAnimationFrame: (fn) => frames.push(fn),
    setTimeout: () => 0,
    clearTimeout: () => {
    },
    console
  });
  runInContext(gameCode, vm);
  function pump() {
    labels.length = 0;
    now += 64;
    const next = frames.shift();
    expect(next).toBeTypeOf("function");
    next();
  }
  function tapText(text) {
    const label = labels.find((e) => e.text === text);
    expect(label, "HUD labels: " + labels.map((e) => e.text).join(" / ")).toBeTruthy();
    const touch = { identifier: 1, clientX: label.x + 1, clientY: label.y };
    inputs.onTouchStart?.({ changedTouches: [touch], touches: [touch] });
    inputs.onTouchEnd?.({ changedTouches: [touch], touches: [] });
  }
  return { storage, touchedKeys, sdkCalls, toasts, labels, inputs, pump, tapText };
}
function expectPrivate(host) {
  expect(host.touchedKeys.length).toBeGreaterThan(0);
  expect(host.touchedKeys.every((k) => k.startsWith(PREFIX))).toBe(true);
  expect(host.sdkCalls).toEqual([]);
}
describe("Private WeChat game.js entry", () => {
  it("cold-starts with only scoped state, migrates synthetic private tier and avoids profile/cloud APIs", () => {
    const host = miniHost({
      neon_burst_s1_unlocked_tier: "5",
      neon_burst_season_id: "s1",
      [CHECKPOINT_KEY]: "official-untouched",
      [PREFIX + "neon_burst_s1_unlocked_tier"]: "4",
      [PREFIX + "neon_burst_season_id"]: "s1"
    });
    host.pump();
    expect(host.labels.some((l) => l.text === "\u5FAE\u4FE1\u767B\u5F55")).toBe(false);
    expect(host.labels.some((l) => l.text === "\u7985\u610F\u6CFC\u58A8")).toBe(true);
    expect(host.storage.get(PREFIX + "neon_burst_permanent_crisis_tier_v1")).toBe("4");
    expect(host.storage.get("neon_burst_s1_unlocked_tier")).toBe("5");
    expect(host.storage.get(CHECKPOINT_KEY)).toBe("official-untouched");
    expectPrivate(host);
  });
  it("recovers a sealed synthetic 1.1.9 v1 save via actual boot without consuming its raw copy", () => {
    const raw = readFileSync(new URL("./fixtures/wx119-synthetic-zen.json", import.meta.url), "utf8");
    const host = miniHost({ [PRIVATE_KEY]: raw, [CHECKPOINT_KEY]: "official-untouched" });
    host.pump();
    expect(host.labels.some(l => l.text === "游戏暂停")).toBe(true);
    // The current slot may canonicalize a valid resume; the recovery slot
    // must preserve the original byte-for-byte and the run stays legacy.
    expect(host.storage.get(PRIVATE_BACKUP)).toBe(raw);
    const resumed = JSON.parse(host.storage.get(PRIVATE_KEY)).data;
    expect(resumed.runId).toBe("synthetic-v119-zen");
    expect(resumed.origin ?? null).toBeNull();
    const payload = JSON.parse(resumed.payload);
    if (payload.version === 2) expect(payload.originRuleset).toBe("legacy-v1.1.9");
    expect(host.storage.get(CHECKPOINT_KEY)).toBe("official-untouched");
    expectPrivate(host);
  });

  it("reads S2, archived S1 and the original 1.1.9 board separately in the real HUD", () => {
    const row = score => ({ mode: "roguelite", score, wave: 4, maxCombo: 7, crisisTier: 1,
      victory: false, assisted: false, heroName: "小鱿阿墨", date: "12-20" });
    const host = miniHost({
      [PREFIX + "neon_burst_wx_local_rank_v2:fixed-step-v2:private:s1"]: JSON.stringify({ roguelite: [row(281)] }),
      [PREFIX + "neon_burst_wx_local_rank_v2:fixed-step-v2:private:s2"]: JSON.stringify({ roguelite: [row(157)] }),
      [PREFIX + "neon_burst_wx_local_rank_v1"]: JSON.stringify({ roguelite: [row(989)] }),
      [PREFIX + "neon_burst_wx_weekly_v2:fixed-step-v2:private:0"]: "20",
    });
    const seen = s => host.labels.some(l => l.text === s);
    host.pump();
    host.tapText("本机记录");
    host.pump();
    expect(seen("157")).toBe(true);
    expect(seen("281") || seen("989") || seen("微信好友榜")).toBe(false);
    host.tapText("旧周归档");
    host.pump();
    expect(seen("281")).toBe(true);
    expect(seen("S1 本机归档 · 逆火 20 发")).toBe(true);
    expect(seen("157") || seen("989")).toBe(false);
    host.tapText("1.1.9 原版历史");
    host.pump();
    expect(seen("989")).toBe(true);
    expect(seen("157") || seen("281")).toBe(false);
    expectPrivate(host);
  });
  it.each(["{broken json", '{"version":999,"data":{}}', '{"version":1,"data":{"runId":"invalid","payload":"{}"}}'])(
    "preserves an invalid old checkpoint on boot/show and archives the exact original before new play (%s)",
    (raw) => {
      const host = miniHost({ [PRIVATE_KEY]: raw, [CHECKPOINT_KEY]: "real-sentinel" });
      host.pump();
      host.inputs.onHide?.();
      host.inputs.onShow?.();
      host.pump();
      expect(host.storage.get(PRIVATE_KEY)).toBe(raw);
      expect(host.storage.has(PRIVATE_BACKUP)).toBe(false);
      expect(host.toasts).toContain("\u65E7\u5B58\u6863\u6682\u4E0D\u80FD\u6062\u590D\uFF0C\u539F\u4EF6\u5DF2\u4FDD\u7559");
      host.tapText("\u7985\u610F\u6CFC\u58A8");
      host.pump();
      expect(host.storage.get(PRIVATE_BACKUP)).toBe(raw);
      expect(host.storage.get(PRIVATE_KEY)).not.toBe(raw);
      const active = JSON.parse(host.storage.get(PRIVATE_KEY));
      expect(active.data.runId).toBeTypeOf("string");
      expect(host.storage.get(CHECKPOINT_KEY)).toBe("real-sentinel");
      expectPrivate(host);
    }
  );
  it.each([
    { seedBackup: "different-old-backup", backupFull: false, checkpointUnreadable: false },
    { seedBackup: void 0, backupFull: true, checkpointUnreadable: false },
    { seedBackup: void 0, backupFull: false, checkpointUnreadable: true }
  ])("starts an in-memory run without overwriting protected originals when recovery storage is blocked", (opts) => {
    const raw = "original to preserve";
    const seed = { [PRIVATE_KEY]: raw, [CHECKPOINT_KEY]: "untouched" };
    if (opts.seedBackup) seed[PRIVATE_BACKUP] = opts.seedBackup;
    const host = miniHost(seed, opts);
    host.pump();
    host.tapText("\u7985\u610F\u6CFC\u58A8");
    host.pump();
    expect(host.toasts).toContain("\u65E7\u5B58\u6863\u4FDD\u7559\uFF0C\u65B0\u5C40\u6682\u4E0D\u4FDD\u5B58");
    expect(host.storage.get(PRIVATE_KEY)).toBe(raw);
    expect(host.storage.get(PRIVATE_BACKUP)).toBe(opts.seedBackup);
    expect(host.storage.get(CHECKPOINT_KEY)).toBe("untouched");
    expect(host.labels.some((l) => l.text.includes("\u7B2C 1 \u6CE2"))).toBe(true);
    expectPrivate(host);
  });
});
