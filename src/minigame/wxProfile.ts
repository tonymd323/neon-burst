import {
  getWx,
  type WxPrivacySettingRes,
  type WxUserInfo,
  type WxUserInfoButton,
  type WxUserInfoTapRes,
} from './wxShim';

const PROFILE_KEY = 'neon_burst_wx_profile_v1';

export interface WxPlayerProfile {
  nickName: string;
  avatarUrl: string;
  authorized: boolean;
}

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function defaultProfile(): WxPlayerProfile {
  return {
    nickName: '游客玩家',
    avatarUrl: '',
    authorized: false,
  };
}

function loadStoredProfile(): WxPlayerProfile {
  try {
    const wx = getWx();
    const raw =
      wx && typeof wx.getStorageSync === 'function'
        ? String(wx.getStorageSync(PROFILE_KEY) || '')
        : typeof localStorage !== 'undefined'
          ? localStorage.getItem(PROFILE_KEY)
          : null;
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw) as Partial<WxPlayerProfile>;
    if (typeof parsed.nickName === 'string' && parsed.nickName.trim()) {
      return {
        nickName: parsed.nickName.trim(),
        avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : '',
        authorized: Boolean(parsed.authorized),
      };
    }
    return defaultProfile();
  } catch {
    return defaultProfile();
  }
}

function saveStoredProfile(profile: WxPlayerProfile): void {
  const serialized = JSON.stringify(profile);
  try {
    const wx = getWx();
    if (wx && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(PROFILE_KEY, serialized);
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PROFILE_KEY, serialized);
    }
  } catch {
    // Ignore storage write failure
  }
}

function extractUserInfo(res?: WxUserInfoTapRes | null): WxUserInfo | null {
  const direct = res?.userInfo;
  if (direct && typeof direct.nickName === 'string' && direct.nickName.trim()) {
    return {
      nickName: direct.nickName.trim(),
      avatarUrl: typeof direct.avatarUrl === 'string' ? direct.avatarUrl.trim() : '',
    };
  }
  if (typeof res?.rawData === 'string' && res.rawData.trim()) {
    try {
      const parsed = JSON.parse(res.rawData) as Partial<WxUserInfo>;
      if (parsed && typeof parsed.nickName === 'string' && parsed.nickName.trim()) {
        return {
          nickName: parsed.nickName.trim(),
          avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl.trim() : '',
        };
      }
    } catch {
      // Ignore malformed rawData
    }
  }
  return null;
}

function isPrivacyError(err?: { errMsg?: string; errno?: number } | null): boolean {
  if (err?.errno === 112 || err?.errno === 104) return true;
  return String(err?.errMsg ?? '').toLowerCase().includes('privacy');
}

function isPrivacyUndeclared(err?: { errMsg?: string; errno?: number } | null): boolean {
  if (err?.errno === 112) return true;
  return String(err?.errMsg ?? '')
    .toLowerCase()
    .includes('not declared in the privacy agreement');
}

function isAuthDenyError(err?: { errMsg?: string; errno?: number } | null): boolean {
  const msg = String(err?.errMsg ?? '').toLowerCase();
  return (
    msg.includes('auth deny') ||
    msg.includes('auth denied') ||
    msg.includes('cancel') ||
    msg.includes('reject')
  );
}

/**
 * Manages optional WeChat user profile login via `wx.createUserInfoButton` and
 * `wx.getSetting` / `wx.getUserInfo`, compliant with WeChat anti-forced-login rules.
 */
export class WxProfileManager {
  private profile: WxPlayerProfile = loadStoredProfile();
  private readonly onAuthorized?: (profile: WxPlayerProfile) => void;
  private authButton: WxUserInfoButton | null = null;
  private buttonVisible = false;
  private lastRect: ScreenRect | null = null;
  private avatarImg: HTMLImageElement | null = null;
  private avatarReady = false;
  private avatarUrlLoaded = '';
  private tapHandling = false;
  private privacyAuthorizeAttempted = false;

  constructor(onAuthorized?: (profile: WxPlayerProfile) => void) {
    this.onAuthorized = onAuthorized;
    if (this.profile.avatarUrl) {
      this.loadAvatar(this.profile.avatarUrl);
    }
    this.hydrateExistingAuth();
  }

  private ensureWxLogin(done: () => void): void {
    const wx = getWx();
    if (!wx || typeof wx.login !== 'function') {
      done();
      return;
    }
    let finished = false;
    const finish = (): void => {
      if (!finished) {
        finished = true;
        done();
      }
    };
    try {
      wx.login({
        success: finish,
        fail: finish,
      });
    } catch {
      finish();
    }
  }

  getProfile(): WxPlayerProfile {
    return { ...this.profile };
  }

  getAvatarImage(): HTMLImageElement | null {
    if (!this.avatarImg) return null;
    if (this.avatarReady) return this.avatarImg;
    const w = 'width' in this.avatarImg ? this.avatarImg.width : 0;
    return w > 0 ? this.avatarImg : null;
  }

  private loadAvatar(url: string): void {
    const clean = url.trim();
    if (!clean || clean === this.avatarUrlLoaded) return;
    this.avatarUrlLoaded = clean;
    this.avatarReady = false;

    const wx = getWx();
    let img: HTMLImageElement | null = null;
    if (wx && typeof wx.createImage === 'function') {
      img = wx.createImage();
    } else if (typeof Image !== 'undefined') {
      img = new Image();
    }
    if (!img) return;
    img.onload = () => {
      this.avatarReady = true;
    };
    img.onerror = () => {
      // Fail silently; HUD falls back to initial badge cleanly without ART ERR
      this.avatarReady = false;
      this.avatarImg = null;
    };
    img.src = clean;
    this.avatarImg = img;
  }

  private applyUserInfo(info: WxUserInfo): void {
    const nick = info.nickName ? String(info.nickName).trim() : '';
    const avatar = info.avatarUrl ? String(info.avatarUrl).trim() : '';
    if (!nick) return;

    this.profile = {
      nickName: nick,
      avatarUrl: avatar,
      authorized: true,
    };
    saveStoredProfile(this.profile);
    if (avatar) this.loadAvatar(avatar);
    this.destroyButton();
    this.onAuthorized?.(this.getProfile());
  }

  private readPrivacySetting(done: (res: WxPrivacySettingRes | null) => void): void {
    const wx = getWx();
    if (!wx || typeof wx.getPrivacySetting !== 'function') {
      done(null);
      return;
    }
    let called = false;
    const finish = (res: WxPrivacySettingRes | null): void => {
      if (!called) {
        called = true;
        done(res);
      }
    };
    try {
      wx.getPrivacySetting({
        success: (r) => finish(r ?? null),
        fail: () => finish(null),
      });
    } catch {
      finish(null);
    }
  }

  private hydrateExistingAuth(): void {
    this.ensureWxLogin(() => {
      const wx = getWx();
      if (!wx || typeof wx.getSetting !== 'function' || typeof wx.getUserInfo !== 'function') {
        return;
      }
      try {
        wx.getSetting({
          success: (res) => {
            if (res?.authSetting?.['scope.userInfo'] === true) {
              this.readPrivacySetting((pRes) => {
                if (pRes?.needAuthorization) return;
                wx.getUserInfo?.({
                  withCredentials: false,
                  lang: 'zh_CN',
                  success: (userRes) => {
                    const info = extractUserInfo(userRes);
                    if (info) {
                      this.applyUserInfo(info);
                    }
                  },
                });
              });
            }
          },
        });
      } catch {
        // Ignore outside real WeChat runtime
      }
    });
  }

  private reportPrivacyBlocked(
    err?: { errMsg?: string; errno?: number } | null,
    pRes?: WxPrivacySettingRes | null,
  ): void {
    const wx = getWx();
    if (!wx) return;
    const errText = `${err?.errMsg ?? 'privacy_blocked'}${err?.errno !== undefined ? ` (errno:${err.errno})` : ''}`;
    const privInfo = pRes
      ? `needAuth=${String(pRes.needAuthorization)}, contract=${pRes.privacyContractName || '空'}`
      : 'getPrivacySetting不可用';
    const content = `微信拦截了头像昵称获取，请确认在微信公众平台「设置 → 服务内容声明 → 用户隐私保护指引」中已添加“收集你的微信昵称、头像”并审核生效。\n\n诊断：${errText}\n隐私状态：${privInfo}\n（当前可继续游客游玩）`;
    if (typeof wx.showModal === 'function') {
      wx.showModal({ title: '需配置用户隐私指引', content, showCancel: false });
    } else {
      wx.showToast?.({ title: '请在后台配置隐私指引后重试', icon: 'none' });
    }
  }

  private handlePrivacyError(
    err: { errMsg?: string; errno?: number } | undefined,
    afterConsent: () => void,
    finish: () => void,
  ): void {
    const wx = getWx();
    if (isPrivacyUndeclared(err)) {
      this.readPrivacySetting((pRes) => {
        this.reportPrivacyBlocked(err, pRes);
        finish();
      });
      return;
    }
    this.readPrivacySetting((pRes) => {
      if (
        pRes?.needAuthorization === true &&
        !this.privacyAuthorizeAttempted &&
        typeof wx?.requirePrivacyAuthorize === 'function'
      ) {
        this.privacyAuthorizeAttempted = true;
        try {
          wx.requirePrivacyAuthorize({
            success: () => {
              this.destroyButton();
              afterConsent();
            },
            fail: (pErr) => {
              if (isAuthDenyError(pErr)) {
                wx.showToast?.({ title: '未同意隐私协议，可继续游客游玩', icon: 'none' });
              } else {
                this.reportPrivacyBlocked(pErr ?? err, pRes);
              }
              finish();
            },
          });
        } catch {
          this.reportPrivacyBlocked(err, pRes);
          finish();
        }
        return;
      }
      this.reportPrivacyBlocked(err, pRes);
      finish();
    });
  }

  private reportLoginFailure(err?: { errMsg?: string; errno?: number } | null): void {
    const wx = getWx();
    if (!wx) return;
    if (isPrivacyUndeclared(err)) {
      const content =
        '微信拦截了头像昵称获取：请在公众平台「设置 → 用户隐私保护指引」添加“收集你的微信昵称、头像”后再试。当前可继续游客游玩。';
      if (typeof wx.showModal === 'function') {
        wx.showModal({ title: '需配置隐私指引', content, showCancel: false });
      } else {
        wx.showToast?.({ title: '请在后台配置隐私指引后重试', icon: 'none' });
      }
      return;
    }
    if (isAuthDenyError(err)) {
      wx.showToast?.({ title: '已取消授权，可继续游客游玩', icon: 'none' });
      return;
    }
    if (err?.errMsg || err?.errno !== undefined) {
      const detail = `${err.errMsg ?? ''}${err.errno !== undefined ? ` (errno:${err.errno})` : ''}`.trim();
      if (typeof wx.showModal === 'function') {
        wx.showModal({
          title: '微信登录未完成',
          content: `${detail}\n你仍可先继续游客游玩。`,
          showCancel: false,
        });
      } else {
        wx.showToast?.({ title: '微信登录未完成，可继续游客游玩', icon: 'none' });
      }
      return;
    }
    wx.showToast?.({ title: '可继续游客游玩', icon: 'none' });
  }

  private handleButtonTap(res?: WxUserInfoTapRes): void {
    if (this.tapHandling) return;
    this.tapHandling = true;
    const finish = (): void => {
      this.tapHandling = false;
    };

    const wx = getWx();
    const direct = extractUserInfo(res);
    if (direct) {
      this.applyUserInfo(direct);
      wx?.showToast?.({ title: `已登录：${this.profile.nickName}`, icon: 'none' });
      finish();
      return;
    }

    const fetchViaGetUserInfo = (afterPrivacyRetry: boolean): void => {
      if (!wx || typeof wx.getUserInfo !== 'function') {
        this.reportLoginFailure(res);
        finish();
        return;
      }
      try {
        wx.getUserInfo({
          withCredentials: false,
          lang: 'zh_CN',
          success: (uRes) => {
            const info = extractUserInfo(uRes);
            if (info) {
              this.applyUserInfo(info);
              wx.showToast?.({ title: `已登录：${this.profile.nickName}`, icon: 'none' });
              finish();
            } else {
              this.reportLoginFailure(uRes);
              finish();
            }
          },
          fail: (err) => {
            if (!afterPrivacyRetry && isPrivacyError(err)) {
              this.handlePrivacyError(err, () => fetchViaGetUserInfo(true), finish);
              return;
            }
            this.reportLoginFailure(err ?? res);
            finish();
          },
        });
      } catch {
        this.reportLoginFailure(res);
        finish();
      }
    };

    if (wx && typeof wx.getSetting === 'function') {
      try {
        wx.getSetting({
          success: (sRes) => {
            const scope = sRes?.authSetting?.['scope.userInfo'];
            if (scope === true) {
              this.ensureWxLogin(() => fetchViaGetUserInfo(false));
              return;
            }
            if (scope === false) {
              if (typeof wx.showModal === 'function' && typeof wx.openSetting === 'function') {
                wx.showModal({
                  title: '开启微信授权',
                  content: '需要开启用户信息授权以显示微信昵称与头像，是否前往设置开启？',
                  confirmText: '去设置',
                  cancelText: '游客游玩',
                  success: (mRes) => {
                    if (mRes?.confirm) {
                      wx.openSetting?.({
                        success: (oRes) => {
                          if (oRes?.authSetting?.['scope.userInfo'] === true) {
                            fetchViaGetUserInfo(false);
                          } else {
                            wx.showToast?.({ title: '可继续游客游玩', icon: 'none' });
                            finish();
                          }
                        },
                        fail: () => {
                          wx.showToast?.({ title: '可继续游客游玩', icon: 'none' });
                          finish();
                        },
                      });
                    } else {
                      wx.showToast?.({ title: '可继续游客游玩', icon: 'none' });
                      finish();
                    }
                  },
                  fail: () => {
                    this.reportLoginFailure(res);
                    finish();
                  },
                });
                return;
              }
              this.reportLoginFailure(res);
              finish();
              return;
            }

            if (isPrivacyError(res)) {
              this.handlePrivacyError(
                res,
                () => {
                  wx.getSetting?.({
                    success: (s2) => {
                      if (s2?.authSetting?.['scope.userInfo'] === true) {
                        fetchViaGetUserInfo(true);
                      } else {
                        wx.showToast?.({
                          title: '已同意隐私协议，请再点一次微信登录',
                          icon: 'none',
                        });
                        finish();
                      }
                    },
                    fail: () => {
                      wx.showToast?.({
                        title: '已同意隐私协议，请再点一次微信登录',
                        icon: 'none',
                      });
                      finish();
                    },
                  });
                },
                finish,
              );
              return;
            }
            if (isAuthDenyError(res)) {
              wx.showToast?.({ title: '已取消授权，可继续游客游玩', icon: 'none' });
              finish();
              return;
            }
            this.reportLoginFailure(res);
            finish();
          },
          fail: () => {
            this.reportLoginFailure(res);
            finish();
          },
        });
      } catch {
        this.reportLoginFailure(res);
        finish();
      }
      return;
    }

    this.reportLoginFailure(res);
    finish();
  }

  private destroyButton(): void {
    if (this.authButton) {
      try {
        this.authButton.destroy();
      } catch {
        // Ignore destroy failure
      }
      this.authButton = null;
      this.buttonVisible = false;
      this.lastRect = null;
    }
  }

  syncAuthButton(rect: ScreenRect | null): void {
    if (this.profile.authorized) {
      this.destroyButton();
      return;
    }

    const wx = getWx();
    if (!wx || typeof wx.createUserInfoButton !== 'function') {
      return;
    }

    if (!rect) {
      if (this.authButton && this.buttonVisible) {
        try {
          this.authButton.hide();
        } catch {
          // Ignore hide error
        }
        this.buttonVisible = false;
      }
      return;
    }

    const left = Math.round(rect.left);
    const top = Math.round(rect.top);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));

    if (!this.authButton) {
      try {
        const btn = wx.createUserInfoButton({
          type: 'text',
          text: '',
          withCredentials: false,
          lang: 'zh_CN',
          style: {
            left,
            top,
            width,
            height,
            lineHeight: height,
            backgroundColor: 'rgba(0, 0, 0, 0)',
            borderColor: 'rgba(0, 0, 0, 0)',
            borderWidth: 0,
            borderRadius: 15,
            textAlign: 'center',
            fontSize: 12,
            color: 'rgba(0, 0, 0, 0)',
          },
        });
        btn.onTap((res) => this.handleButtonTap(res));
        this.authButton = btn;
        this.buttonVisible = true;
        this.lastRect = { left, top, width, height };
        btn.show();
      } catch {
        this.authButton = null;
      }
      return;
    }

    const prev = this.lastRect;
    const moved =
      !prev ||
      Math.abs(prev.left - left) > 1 ||
      Math.abs(prev.top - top) > 1 ||
      Math.abs(prev.width - width) > 1 ||
      Math.abs(prev.height - height) > 1;
    if (moved) {
      this.authButton.style.left = left;
      this.authButton.style.top = top;
      this.authButton.style.width = width;
      this.authButton.style.height = height;
      this.authButton.style.lineHeight = height;
      this.lastRect = { left, top, width, height };
    }
    if (!this.buttonVisible) {
      try {
        this.authButton.show();
      } catch {
        // Ignore show error
      }
      this.buttonVisible = true;
    }
  }
}
