import type { GameMode, MetaState } from '../game/types';
import {
  ensureSeasonStorage,
  getActiveStorageSeasonId,
  getCurrentSeasonStorageKeys,
  getSeasonState,
  getSeasonWindow,
  listVisibleSeasonWindows,
  parseSeasonNumber,
  type SeasonStorageKeys,
} from '../game/season';

// Fill these two after creating a free Supabase project (Tokyo / Singapore region).
// The anon key is a public, client-safe key; data access is protected by RLS + RPC checks.
export const SUPABASE_URL = 'https://nahhzoyvbfkrkdledzsg.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_kCqiul7V1nVAfDNpDKJoLw_aLD0HuAF';

const SESSION_KEY = 'neon_burst_sb_session';
const PASSWORD_SUFFIX = '#nb26';
const EMAIL_DOMAIN = 'neonburst.game';

export interface AccountUser {
  id: string;
  username: string;
  unlockedTier: number;
  bestScores: {
    roguelite: number;
    zen: number;
  };
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  bestScore: number;
  bestWave: number;
  crisisTier: number;
  starterCore: string;
  topPerks: string;
  maxCombo: number;
  victory: boolean;
}

export interface MyLeaderboardRank {
  username: string;
  rank: number;
  bestScore: number;
  bestWave: number;
  crisisTier: number;
  starterCore: string;
  topPerks: string;
  gapToAbove: number | null;
}

export interface LeaderboardSeasonSummary {
  seasonId: string;
  seasonNumber: number;
  isCurrent: boolean;
  isReadOnly: boolean;
  startsAt?: string;
  endsAt?: string;
}

export interface LeaderboardResponse {
  mode: GameMode;
  seasonId: string;
  seasonNumber: number;
  isReadOnly: boolean;
  isSettling: boolean;
  currentSeasonId?: string;
  currentSeasonNumber?: number;
  startsAt?: string;
  endsAt?: string;
  nextStartsAt?: string;
  availableSeasons: LeaderboardSeasonSummary[];
  entries: LeaderboardEntry[];
  myEntry: MyLeaderboardRank | null;
  offline?: boolean;
  error?: string;
}

export interface ProgressResult {
  accountId: string;
  revision: number;
  state: MetaState | null;
  saved: boolean;
  seasonId: string | null;
  unlockedTier: number;
}

export interface ScoreSubmissionPayload {
  seasonId?: string;
  mode: GameMode;
  score: number;
  wave: number;
  crisisTier: number;
  starterCore: string;
  topPerks: string;
  maxCombo: number;
  victory: boolean;
  durationSec: number;
}

export interface ScoreSubmissionResult {
  accepted: boolean;
  newPersonalBest?: boolean;
  bestScore?: number;
  rank?: number | null;
  gapToAbove?: number | null;
  unlockedTier?: number;
  error?: string;
}

interface StoredSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch seconds
}

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function resolveConfig(): { url: string; key: string } {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
  const url = (env.VITE_SUPABASE_URL || SUPABASE_URL).trim().replace(/\/+$/, '');
  const key = (env.VITE_SUPABASE_ANON_KEY || SUPABASE_ANON_KEY).trim();
  return { url, key };
}

function usernameToEmail(username: string): string {
  const bytes = new TextEncoder().encode(username.trim().toLowerCase());
  let hex = '';
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, '0');
  }
  return `u${hex}@${EMAIL_DOMAIN}`;
}

function translateAuthError(message: string | undefined, fallback: string): string {
  const msg = (message ?? '').toLowerCase();
  if (msg.includes('already registered') || msg.includes('already exists')) {
    return '该昵称已被占用，请更换或直接登录';
  }
  if (msg.includes('invalid login') || msg.includes('invalid credentials')) {
    return '昵称或密码错误';
  }
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return '操作过于频繁，请稍后再试';
  }
  if (msg.includes('昵称')) {
    return message ?? fallback;
  }
  if (msg.includes('database error')) {
    return '昵称需为 2~16 位中英文、数字或下划线';
  }
  return message && /[\u4e00-\u9fa5]/.test(message) ? message : fallback;
}

export class AccountClient {
  private readonly baseUrl: string;
  private readonly anonKey: string;
  private session: StoredSession | null = null;
  private user: AccountUser | null = null;
  private refresh: Promise<string | null> | null = null;

  private getStorageKeys(): SeasonStorageKeys {
    return getCurrentSeasonStorageKeys();
  }

  constructor() {
    ensureSeasonStorage();
    const cfg = resolveConfig();
    this.baseUrl = cfg.url;
    this.anonKey = cfg.key;

    const rawSession = readStorage(SESSION_KEY);
    if (rawSession) {
      try {
        this.session = JSON.parse(rawSession) as StoredSession;
      } catch {
        this.session = null;
      }
    }
    const rawUser = readStorage(this.getStorageKeys().authUser);
    if (rawUser && this.session) {
      try {
        this.user = JSON.parse(rawUser) as AccountUser;
      } catch {
        this.user = null;
      }
    }
  }

  isConfigured(): boolean {
    return this.baseUrl.length > 0 && this.anonKey.length > 0;
  }

  getUser(): AccountUser | null {
    return this.user;
  }

  isLoggedIn(): boolean {
    return Boolean(this.session && this.user);
  }

  logout(): void {
    this.refresh = null;
    this.session = null;
    this.user = null;
    removeStorage(SESSION_KEY);
    removeStorage(this.getStorageKeys().authUser);
  }

  private saveSession(raw: { access_token: string; refresh_token: string; expires_in?: number; expires_at?: number }): void {
    const expiresAt = raw.expires_at ?? Math.floor(Date.now() / 1000) + (raw.expires_in ?? 3600);
    this.session = {
      accessToken: raw.access_token,
      refreshToken: raw.refresh_token,
      expiresAt,
    };
    writeStorage(SESSION_KEY, JSON.stringify(this.session));
  }

  private saveUser(user: AccountUser): void {
    this.user = user;
    writeStorage(this.getStorageKeys().authUser, JSON.stringify(user));
  }

  private async ensureAccessToken(): Promise<string | null> {
    if (!this.session) return null;
    const now = Math.floor(Date.now() / 1000);
    if (this.session.expiresAt - 60 > now) {
      return this.session.accessToken;
    }
    if (!this.refresh) {
      const current = this.refreshAccessToken(this.session).finally(() => {
        if (this.refresh === current) this.refresh = null;
      });
      this.refresh = current;
    }
    return this.refresh;
  }

  private async refreshAccessToken(session: StoredSession): Promise<string | null> {
    try {
      const res = await fetch(`${this.baseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.anonKey },
        body: JSON.stringify({ refresh_token: session.refreshToken }),
      });
      if (session !== this.session) return null;
      if (!res.ok) {
        if (res.status === 400 || res.status === 401) {
          this.logout();
        }
        return null;
      }
      const data = await res.json();
      if (session !== this.session) return null;
      this.saveSession(data);
      return this.session?.accessToken ?? null;
    } catch {
      return this.session === session ? session.accessToken : null;
    }
  }

  private async rpc<T>(fn: string, args: Record<string, unknown>, authed: boolean): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: this.anonKey,
    };
    const owner = this.user?.id;
    const token = await this.ensureAccessToken();
    if (owner !== this.user?.id) throw new Error('账号已切换');
    // New-style publishable keys (sb_publishable_...) are not JWTs, so only legacy anon keys go in Authorization.
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (!this.anonKey.startsWith('sb_')) {
      headers.Authorization = `Bearer ${this.anonKey}`;
    }
    if (authed && !token) {
      throw new Error('登录已过期，请重新登录');
    }
    const res = await fetch(`${this.baseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
      keepalive: fn === 'nb_sync_progress' || fn === 'nb_submit_score',
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      let message = `请求失败 (${res.status})`;
      try {
        const err = (await res.json()) as { message?: string };
        if (err.message) message = err.message;
      } catch {
        // ignore
      }
      throw new Error(message);
    }
    return (await res.json()) as T;
  }

  private async finishLogin(): Promise<AccountUser> {
    // Read the authenticated identity before touching any account-scoped data.
    // Legacy high scores have no reliable wave/time and are never fabricated.
    const profile = await this.rpc<AccountUser & { error?: string }>(
      'nb_sync_profile', { p_guest_tier: 1 }, true,
    );
    if (profile.error || !profile.id) throw new Error(profile.error || '账号资料缺失');
    this.saveUser(profile);
    return profile;
  }

  async syncProgress(tier: number, revision?: number, state?: MetaState): Promise<ProgressResult> {
    const owner = this.user;
    if (!owner) throw new Error('未登录');
    const season = getActiveStorageSeasonId();
    const data = await this.rpc<ProgressResult>('nb_sync_progress', {
      p_revision: revision ?? null, p_state: state ?? null, p_season: season, p_tier: tier,
    }, true);
    if (this.user?.id !== owner.id || data.accountId !== owner.id ||
        (data.seasonId !== null && data.seasonId !== season) || !Number.isSafeInteger(data.revision)) {
      throw new Error('账号或赛季已变更');
    }
    if (this.user.unlockedTier !== data.unlockedTier) {
      this.saveUser({ ...this.user, unlockedTier: data.unlockedTier });
    }
    return data;
  }

  async register(
    username: string,
    password: string,
  ): Promise<{ ok: boolean; user?: AccountUser; error?: string }> {
    if (!this.isConfigured()) {
      return { ok: false, error: '云端排行榜尚未配置' };
    }
    try {
      const res = await fetch(`${this.baseUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.anonKey },
        body: JSON.stringify({
          email: usernameToEmail(username),
          password: password + PASSWORD_SUFFIX,
          data: { username: username.trim() },
        }),
      });
      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        msg?: string;
        message?: string;
        error_description?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          error: translateAuthError(data.msg ?? data.message ?? data.error_description, '注册失败'),
        };
      }
      if (!data.access_token || !data.refresh_token) {
        return {
          ok: false,
          error: '云端仍要求邮箱确认，请在 Supabase 后台关闭 Confirm email',
        };
      }
      this.saveSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
      });
      const user = await this.finishLogin();
      return { ok: true, user };
    } catch (err) {
      this.logout();
      return { ok: false, error: err instanceof Error && err.message ? translateAuthError(err.message, '云端服务暂不可达，请检查网络') : '云端服务暂不可达，请检查网络' };
    }
  }

  async login(
    username: string,
    password: string,
  ): Promise<{ ok: boolean; user?: AccountUser; error?: string }> {
    if (!this.isConfigured()) {
      return { ok: false, error: '云端排行榜尚未配置' };
    }
    try {
      const res = await fetch(`${this.baseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.anonKey },
        body: JSON.stringify({
          email: usernameToEmail(username),
          password: password + PASSWORD_SUFFIX,
        }),
      });
      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        msg?: string;
        message?: string;
        error_description?: string;
      };
      if (!res.ok || !data.access_token || !data.refresh_token) {
        return {
          ok: false,
          error: translateAuthError(data.msg ?? data.message ?? data.error_description, '登录失败'),
        };
      }
      this.saveSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
      });
      const user = await this.finishLogin();
      return { ok: true, user };
    } catch {
      this.logout();
      return { ok: false, error: '云端服务暂不可达，请检查网络' };
    }
  }

  async syncProfile(): Promise<AccountUser | null> {
    if (!this.session || !this.isConfigured()) return null;
    const session = this.session;
    const id = this.user?.id;
    try {
      const profile = await this.rpc<AccountUser & { error?: string }>(
        'nb_sync_profile',
        { p_guest_tier: 1 },
        true,
      );
      if (!this.session || id !== this.user?.id || (this.session !== session && profile.id !== id) || profile.error) {
        return this.user;
      }
      this.saveUser(profile);
      return profile;
    } catch {
      return this.user;
    }
  }

  private scoreKey(id: string, mode: GameMode): string {
    return 'neon_burst_pending:' + id + ':' + getActiveStorageSeasonId() + ':' + mode;
  }

  private pendingScore(key: string): ScoreSubmissionPayload | null {
    try { return JSON.parse(readStorage(key) ?? 'null'); } catch { return null; }
  }

  async retryScores(): Promise<void> {
    const id = this.user?.id;
    if (!id || !getSeasonState().writableSeasonId) return;
    for (const mode of ['roguelite', 'zen'] as const) {
      if (this.user?.id !== id) return;
      const pending = this.pendingScore(this.scoreKey(id, mode));
      if (pending?.seasonId === getActiveStorageSeasonId() && pending.mode === mode) await this.submitScore(pending);
    }
  }

  async submitScore(payload: ScoreSubmissionPayload): Promise<ScoreSubmissionResult> {
    if (!this.session || !this.isConfigured()) {
      return { accepted: false, error: '未登录' };
    }
    const localSeason = getSeasonState();
    if (localSeason.isSettling || !localSeason.writableSeasonId) {
      return {
        accepted: false,
        error: `当前为休赛结算期，${localSeason.nextSeasonId.toUpperCase()} 赛季将于周日 00:00 正式开启（${localSeason.shortLabel} 榜单已封榜只读）`,
      };
    }
    const id = this.user?.id;
    const seasonId = localSeason.writableSeasonId;
    if (!id || (payload.seasonId && payload.seasonId !== seasonId)) {
      return { accepted: false, error: '该局所属赛季已结束' };
    }
    const key = this.scoreKey(id, payload.mode);
    const previous = this.pendingScore(key);
    const attempt = { ...payload, seasonId };
    if (!previous || previous.score < attempt.score ||
        (previous.score === attempt.score && previous.wave <= attempt.wave)) {
      writeStorage(key, JSON.stringify(attempt));
    }
    try {
      const data = await this.rpc<ScoreSubmissionResult>('nb_submit_score', { p: attempt }, true);
      if (this.user?.id !== id || seasonId !== getActiveStorageSeasonId()) return data;
      const pending = this.pendingScore(key);
      if (data.accepted && pending && (data.bestScore ?? payload.score) >= pending.score &&
          (pending.score < (data.bestScore ?? payload.score) || pending.wave <= payload.wave)) removeStorage(key);
      if (data.accepted && this.user) {
        if (typeof data.unlockedTier === 'number') {
          this.user.unlockedTier = Math.max(this.user.unlockedTier, data.unlockedTier);
        }
        if (typeof data.bestScore === 'number') {
          this.user.bestScores[payload.mode] = Math.max(
            this.user.bestScores[payload.mode] ?? 0,
            data.bestScore,
          );
        }
        writeStorage(this.getStorageKeys().authUser, JSON.stringify(this.user));
      }
      return data;
    } catch (err) {
      return {
        accepted: false,
        error: err instanceof Error && err.message ? err.message : '网络波动，暂未同步至云端',
      };
    }
  }

  private buildFallbackSeasons(selectedSeasonId?: string): {
    seasonId: string;
    seasonNumber: number;
    isReadOnly: boolean;
    isSettling: boolean;
    availableSeasons: LeaderboardSeasonSummary[];
  } {
    const st = getSeasonState();
    const reqNum = selectedSeasonId ? parseSeasonNumber(selectedSeasonId) : null;
    const seasonNumber =
      reqNum !== null ? Math.max(0, Math.min(st.seasonNumber, reqNum)) : st.seasonNumber;
    const win = getSeasonWindow(seasonNumber);
    const availableSeasons: LeaderboardSeasonSummary[] = listVisibleSeasonWindows().map((w) => ({
      seasonId: w.seasonId,
      seasonNumber: w.seasonNumber,
      isCurrent: w.seasonNumber === st.seasonNumber && !st.isSettling,
      isReadOnly: !st.writableSeasonId || w.seasonId !== st.writableSeasonId,
      startsAt: new Date(w.startsAtMs).toISOString(),
      endsAt: new Date(w.endsAtMs).toISOString(),
    }));
    return {
      seasonId: win.seasonId,
      seasonNumber: win.seasonNumber,
      isReadOnly: !st.writableSeasonId || win.seasonId !== st.writableSeasonId,
      isSettling: st.isSettling,
      availableSeasons,
    };
  }

  async getLeaderboard(mode: GameMode, seasonId?: string): Promise<LeaderboardResponse> {
    const fallback = this.buildFallbackSeasons(seasonId);
    if (!this.isConfigured()) {
      return {
        mode,
        ...fallback,
        entries: [],
        myEntry: null,
        offline: true,
        error: '云端排行榜尚未配置',
      };
    }
    try {
      const rpcArgs: Record<string, unknown> = { p_mode: mode, p_limit: 50 };
      if (seasonId) {
        rpcArgs.p_season_id = seasonId;
      }
      let raw: Partial<LeaderboardResponse>;
      try {
        raw = await this.rpc<Partial<LeaderboardResponse>>('nb_get_leaderboard', rpcArgs, false);
      } catch {
        // Fallback for pre-migration Supabase RPC signature (2 args only) — preserves S0 historical view!
        raw = await this.rpc<Partial<LeaderboardResponse>>(
          'nb_get_leaderboard',
          { p_mode: mode, p_limit: 50 },
          false,
        );
        const isViewingS0 = !seasonId || seasonId === 's0';
        return {
          mode,
          seasonId: isViewingS0 ? 's0' : fallback.seasonId,
          seasonNumber: isViewingS0 ? 0 : fallback.seasonNumber,
          isReadOnly: true,
          isSettling: fallback.isSettling,
          availableSeasons: fallback.availableSeasons,
          entries: isViewingS0 ? (raw.entries ?? []) : [],
          myEntry: isViewingS0 ? (raw.myEntry ?? null) : null,
        };
      }

      return {
        mode: raw.mode ?? mode,
        seasonId: raw.seasonId ?? fallback.seasonId,
        seasonNumber: typeof raw.seasonNumber === 'number' ? raw.seasonNumber : fallback.seasonNumber,
        isReadOnly: typeof raw.isReadOnly === 'boolean' ? raw.isReadOnly : fallback.isReadOnly,
        isSettling: typeof raw.isSettling === 'boolean' ? raw.isSettling : fallback.isSettling,
        currentSeasonId: raw.currentSeasonId,
        currentSeasonNumber: raw.currentSeasonNumber,
        startsAt: raw.startsAt,
        endsAt: raw.endsAt,
        nextStartsAt: raw.nextStartsAt,
        availableSeasons:
          Array.isArray(raw.availableSeasons) && raw.availableSeasons.length > 0
            ? raw.availableSeasons
            : fallback.availableSeasons,
        entries: raw.entries ?? [],
        myEntry: raw.myEntry ?? null,
      };
    } catch {
      return {
        mode,
        ...fallback,
        entries: [],
        myEntry: null,
        offline: true,
        error: '无法连接排行榜服务器，请稍后重试',
      };
    }
  }
}
