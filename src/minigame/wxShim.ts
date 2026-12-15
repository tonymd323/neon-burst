import { isPrivateWxStorage, wxNativeStorageKey } from './wxStorage';
export interface WxTouch {
  identifier: number;
  clientX: number;
  clientY: number;
  pageX?: number;
  pageY?: number;
}

export interface WxTouchEvent {
  touches: WxTouch[];
  changedTouches: WxTouch[];
}

export interface WxWindowInfo {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  safeArea?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  };
}

export interface WxMenuButtonRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface WxRewardedVideoAd {
  load: () => Promise<void>;
  show: () => Promise<void>;
  onClose: (cb: (res?: { isEnded?: boolean }) => void) => void;
  offClose?: (cb: (res?: { isEnded?: boolean }) => void) => void;
  onError: (cb: (err?: unknown) => void) => void;
  offError?: (cb: (err?: unknown) => void) => void;
}

export interface WxUserInfo {
  nickName: string;
  avatarUrl: string;
}

export interface WxPrivacySettingRes {
  needAuthorization?: boolean;
  privacyContractName?: string;
}

export interface WxUserInfoTapRes {
  userInfo?: WxUserInfo;
  rawData?: string;
  errMsg?: string;
  errno?: number;
}

export interface WxUserInfoButton {
  style: Record<string, unknown>;
  show: () => void;
  hide: () => void;
  destroy: () => void;
  onTap: (cb: (res?: WxUserInfoTapRes) => void) => void;
}

export interface WxOpenDataContext {
  canvas: HTMLCanvasElement;
  postMessage: (msg: Record<string, unknown>) => void;
}

export interface WxInnerAudioContext {
  src: string;
  loop: boolean;
  volume: number;
  obeyMuteSwitch: boolean;
  autoplay: boolean;
  paused?: boolean;
  play: () => void;
  pause: () => void;
  stop: () => void;
  seek: (position: number) => void;
  destroy: () => void;
  onError: (cb: (err?: unknown) => void) => void;
  onCanplay?: (cb: () => void) => void;
  onPlay?: (cb: () => void) => void;
  onPause?: (cb: () => void) => void;
  onStop?: (cb: () => void) => void;
  onEnded?: (cb: () => void) => void;
}

export interface WxApi {
  onMemoryWarning?: (callback: () => void) => void;
  createCanvas: () => HTMLCanvasElement;
  createImage?: () => HTMLImageElement;
  createWebAudioContext?: () => AudioContext;
  createInnerAudioContext?: (opts?: { useWebAudioImplement?: boolean }) => WxInnerAudioContext;
  setInnerAudioOption?: (opts: { mixWithOther?: boolean; obeyMuteSwitch?: boolean }) => void;
  getWindowInfo?: () => WxWindowInfo;
  getSystemInfoSync?: () => WxWindowInfo;
  getMenuButtonBoundingClientRect?: () => WxMenuButtonRect;
  createRewardedVideoAd?: (opts: { adUnitId: string }) => WxRewardedVideoAd;
  createUserInfoButton?: (opts: Record<string, unknown>) => WxUserInfoButton;
  login?: (opts?: {
    success?: (res: { code?: string; errMsg?: string }) => void;
    fail?: (err?: { errMsg?: string; errno?: number }) => void;
  }) => void;
  authorize?: (opts: {
    scope: string;
    success?: () => void;
    fail?: (err?: { errMsg?: string; errno?: number }) => void;
  }) => void;
  getSetting?: (opts: {
    success?: (res: { authSetting?: Record<string, boolean> }) => void;
    fail?: (err?: unknown) => void;
  }) => void;
  getUserInfo?: (opts: {
    withCredentials?: boolean;
    lang?: 'en' | 'zh_CN' | 'zh_TW';
    success?: (res: WxUserInfoTapRes) => void;
    fail?: (err?: { errMsg?: string; errno?: number }) => void;
  }) => void;
  openSetting?: (opts: {
    success?: (res: { authSetting?: Record<string, boolean> }) => void;
    fail?: (err?: unknown) => void;
  }) => void;
  requirePrivacyAuthorize?: (opts: {
    success?: () => void;
    fail?: (err?: { errMsg?: string; errno?: number }) => void;
  }) => void;
  getPrivacySetting?: (opts: {
    success?: (res: WxPrivacySettingRes) => void;
    fail?: (err?: unknown) => void;
  }) => void;
  showModal?: (opts: {
    title?: string;
    content: string;
    showCancel?: boolean;
    confirmText?: string;
    cancelText?: string;
    success?: (res: { confirm?: boolean; cancel?: boolean }) => void;
    fail?: (err?: unknown) => void;
  }) => void;
  showToast?: (opts: { title: string; icon?: 'none' | 'success' | 'loading'; duration?: number }) => void;
  setUserCloudStorage?: (opts: {
    KVDataList: Array<{ key: string; value: string }>;
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
  getOpenDataContext?: () => WxOpenDataContext;
  getStorageSync?: (key: string) => unknown;
  setStorageSync?: (key: string, data: string) => void;
  removeStorageSync?: (key: string) => void;
  onTouchStart?: (cb: (ev: WxTouchEvent) => void) => void;
  onTouchMove?: (cb: (ev: WxTouchEvent) => void) => void;
  onTouchEnd?: (cb: (ev: WxTouchEvent) => void) => void;
  onTouchCancel?: (cb: (ev: WxTouchEvent) => void) => void;
  onShow?: (cb: () => void) => void;
  onHide?: (cb: () => void) => void;
  onAudioInterruptionBegin?: (cb: () => void) => void;
  onAudioInterruptionEnd?: (cb: () => void) => void;
  onWindowResize?: (
    cb: (res?: {
      windowWidth?: number;
      windowHeight?: number;
      size?: { windowWidth?: number; windowHeight?: number };
    }) => void,
  ) => void;
  vibrateShort?: (opts: { type: 'heavy' | 'medium' | 'light' }) => void;
  showShareMenu?: (opts: { withShareTicket?: boolean; menus?: string[] }) => void;
  shareAppMessage?: (opts: { title: string; imageUrl?: string; query?: string }) => void;
  onShareAppMessage?: (cb: () => { title: string; imageUrl?: string }) => void;
  onShareTimeline?: (cb: () => { title: string; imageUrl?: string }) => void;
}

export function getWx(): WxApi | null {
  const g = globalThis as { wx?: WxApi };
  return g.wx ?? null;
}

export function getWindowMetrics(): WxWindowInfo {
  const wx = getWx();
  if (wx) {
    try {
      if (typeof wx.getWindowInfo === 'function') {
        const info = wx.getWindowInfo();
        if (info && info.windowWidth > 0 && info.windowHeight > 0) return info;
      }
      if (typeof wx.getSystemInfoSync === 'function') {
        const info = wx.getSystemInfoSync();
        if (info && info.windowWidth > 0 && info.windowHeight > 0) return info;
      }
    } catch {
      // Fallback below
    }
  }
  return {
    windowWidth: typeof window !== 'undefined' ? window.innerWidth : 375,
    windowHeight: typeof window !== 'undefined' ? window.innerHeight : 667,
    pixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2,
  };
}

export function getSafeLayoutInsets(win: WxWindowInfo): {
  safeTop: number;
  safeBottom: number;
  menuBottom: number;
} {
  const safeTop = win.safeArea ? Math.max(0, win.safeArea.top) : 0;
  const safeBottom = win.safeArea
    ? Math.max(0, win.windowHeight - win.safeArea.bottom)
    : 0;
  let menuBottom = safeTop;
  const wx = getWx();
  if (wx && typeof wx.getMenuButtonBoundingClientRect === 'function') {
    try {
      const rect = wx.getMenuButtonBoundingClientRect();
      if (rect && Number.isFinite(rect.bottom) && rect.bottom > 0) {
        menuBottom = Math.max(safeTop, rect.bottom);
      }
    } catch {
      // Fallback to safeTop
    }
  }
  return { safeTop, safeBottom, menuBottom };
}

/** Install before bootstrapping the engine. Private builds also shadow an
 * available browser localStorage, so a browser preview cannot see live keys. */
export function installWxStorageShim(): boolean {
  const wx = getWx();
  let existing: Storage | undefined;
  try { existing = globalThis.localStorage; } catch { /* file and guest contexts */ }
  const native = wx && typeof wx.getStorageSync === 'function' && typeof wx.setStorageSync === 'function';
  if (!isPrivateWxStorage() && (!native || existing)) return true;

  const memory = new Map<string, string>();
  const storage = {
    getItem(key: string): string | null {
      const scoped = wxNativeStorageKey(key);
      try {
        const val = native ? wx!.getStorageSync!(scoped) : existing?.getItem(scoped);
        if (val !== '' && val != null) return String(val);
      } catch { /* Use only this session's fallback. */ }
      return memory.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      const scoped = wxNativeStorageKey(key);
      memory.set(key, value);
      try {
        if (native) wx!.setStorageSync!(scoped, value);
        else existing?.setItem(scoped, value);
      } catch { /* The game is still playable when persistence is unavailable. */ }
    },
    removeItem(key: string): void {
      const scoped = wxNativeStorageKey(key);
      memory.delete(key);
      try {
        if (native) wx!.removeStorageSync?.(scoped);
        else existing?.removeItem(scoped);
      } catch { /* Never touch an unscoped key. */ }
    },
    clear(): void { memory.clear(); },
    key(index: number): string | null { return Array.from(memory.keys())[index] ?? null; },
    get length(): number { return memory.size; },
  } as Storage;

  try {
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  } catch {
    try { globalThis.localStorage = storage; } catch { /* read-only host global */ }
  }
  try { return globalThis.localStorage === storage; } catch { return false; }
}
