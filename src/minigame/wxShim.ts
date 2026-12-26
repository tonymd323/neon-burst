import { ISOLATED_STORAGE, WX_TRIAL } from '../buildFlags';
import { previewStore, privateSampleActive } from './cohesionPolicy';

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
  currentTime?: number;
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

let previewSource: WxApi | null = null, previewFacade: WxApi | null = null;
const localApi = [
  'createCanvas','createOffscreenCanvas','createImage','createWebAudioContext','createInnerAudioContext','setInnerAudioOption',
  'getWindowInfo','getSystemInfoSync','getMenuButtonBoundingClientRect','showToast','vibrateShort','onMemoryWarning',
  'onTouchStart','onTouchMove','onTouchEnd','onTouchCancel','onShow','onHide','onWindowResize',
  'onAudioInterruptionBegin','onAudioInterruptionEnd','getDeviceInfo',
] as const;
export function getWx(): WxApi | null {
  const raw = (globalThis as { wx?: WxApi }).wx ?? null;
  if (!ISOLATED_STORAGE || !raw) return raw;
  if (raw===previewSource && previewFacade) return previewFacade;
  const target: Record<string,unknown>={};
  const src=raw as unknown as Record<string,unknown>;
  for (const key of localApi) {
    const value=src[key];
    if (typeof value==='function') target[key]=value.bind(raw);
  }
  if (raw.getStorageSync && raw.setStorageSync) Object.assign(target,
    previewStore(raw.getStorageSync.bind(raw),raw.setStorageSync.bind(raw), WX_TRIAL ? 'trial' : 'preview'));
  previewSource=raw;
  previewFacade=Object.freeze(target) as unknown as WxApi;
  return previewFacade;
}

/** Read only a bundled musical cue. Do not add a general file-system API to
 * the private playtest facade or give it authority over user files. */
export function readPackagedScore(id:string,success:(data:ArrayBuffer)=>void,fail:()=>void):void{
  if(!/^(0[1-9]|1[0-3])$/.test(id)){fail();return;}
  const raw=(globalThis as unknown as {wx?:{getFileSystemManager?:()=>{readFile:(o:{
    filePath:string; success:(r:{data:unknown})=>void; fail:()=>void;
  })=>void}}}).wx;
  try{
    const fs=raw?.getFileSystemManager?.();
    if(!fs?.readFile){fail();return;}
    fs.readFile({filePath:'assets/audio/nb-'+id+'.m4a',
      success:({data})=>{
        if(Object.prototype.toString.call(data)==='[object ArrayBuffer]')success(data as ArrayBuffer);
        else fail();
      },fail});
  }catch{fail();}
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

/** Bridges globalThis.localStorage to wx.*StorageSync when running in WeChat Minigame. */
export function installWxStorageShim(): boolean {
  const wx = getWx();
  if (!wx || typeof wx.getStorageSync !== 'function' || typeof wx.setStorageSync !== 'function') return !ISOLATED_STORAGE;
  if (!ISOLATED_STORAGE && typeof globalThis.localStorage !== 'undefined') return true;

  const memory = new Map<string, string>();
  const storage = {
    getItem(key: string): string | null {
      try {
        const val = wx.getStorageSync!(key);
        if (val === '' || val === undefined || val === null) {
          return privateSampleActive() ? null : memory.get(key) ?? null;
        }
        return String(val);
      } catch {
        return privateSampleActive() ? null : memory.get(key) ?? null;
      }
    },
    setItem(key: string, value: string): void {
      if(!privateSampleActive())memory.set(key, value);
      try {
        wx.setStorageSync!(key, value);
      } catch {
        // Keep in-memory fallback
      }
    },
    removeItem(key: string): void {
      if(!privateSampleActive())memory.delete(key);
      try {
        if (typeof wx.removeStorageSync === 'function') {
          wx.removeStorageSync(key);
        }
      } catch {
        // Ignore removal errors
      }
    },
    clear(): void {
      memory.clear();
    },
    key(index: number): string | null {
      return Array.from(memory.keys())[index] ?? null;
    },
    get length(): number {
      return memory.size;
    },
  };

  try {
    if(ISOLATED_STORAGE){
      // Window.localStorage is normally a getter with no setter. A plain
      // assignment silently leaves the formal engine writing raw storage on
      // that host. Preserve the adapter's captured native Storage and expose
      // our scope-checked bridge only inside this private package.
      Object.defineProperty(globalThis,'localStorage',{
        configurable:true,enumerable:false,writable:true,value:storage as Storage,
      });
    }else (globalThis as { localStorage?: Storage }).localStorage = storage as Storage;
  } catch {
    // Some native hosts seal the global but still permit replacing its value.
    try{(globalThis as { localStorage?: Storage }).localStorage=storage as Storage;}catch{/* unsupported host */}
  }
  if(!ISOLATED_STORAGE)return true;
  try{return globalThis.localStorage===(storage as Storage);}
  catch{return false;}
}
