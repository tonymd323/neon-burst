import type { GameMode } from '../game/types';

export const CLOUD_API_URL = 'https://neon-burst-api.tonymd323.workers.dev';

const AUTH_TOKEN_KEY = 'neon_burst_auth_token';
const AUTH_USER_KEY = 'neon_burst_auth_user';
const BEST_ROGUELITE_KEY = 'neon_burst_best_roguelite';
const BEST_ZEN_KEY = 'neon_burst_best_zen';
const UNLOCKED_TIER_KEY = 'neon_burst_unlocked_tier';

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

export interface LeaderboardResponse {
  mode: GameMode;
  entries: LeaderboardEntry[];
  myEntry: MyLeaderboardRank | null;
  offline?: boolean;
  error?: string;
}

export interface ScoreSubmissionPayload {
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

function resolveApiBase(): string {
  const envUrl = (import.meta as { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL;
  const base = envUrl && envUrl.trim().length > 0 ? envUrl.trim() : CLOUD_API_URL;
  return base.replace(/\/+$/, '');
}

export class AccountClient {
  private readonly baseUrl: string;
  private token: string | null;
  private user: AccountUser | null;

  constructor(baseUrl = resolveApiBase()) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = readStorage(AUTH_TOKEN_KEY);
    const rawUser = readStorage(AUTH_USER_KEY);
    if (rawUser) {
      try {
        this.user = JSON.parse(rawUser) as AccountUser;
      } catch {
        this.user = null;
      }
    } else {
      this.user = null;
    }
  }

  getUser(): AccountUser | null {
    return this.user;
  }

  isLoggedIn(): boolean {
    return Boolean(this.token && this.user);
  }

  private saveSession(token: string, user: AccountUser): void {
    this.token = token;
    this.user = user;
    writeStorage(AUTH_TOKEN_KEY, token);
    writeStorage(AUTH_USER_KEY, JSON.stringify(user));
  }

  logout(): void {
    this.token = null;
    this.user = null;
    removeStorage(AUTH_TOKEN_KEY);
    removeStorage(AUTH_USER_KEY);
  }

  private buildGuestSync(): Record<string, unknown> {
    const unlockedTier = Number.parseInt(readStorage(UNLOCKED_TIER_KEY) ?? '1', 10) || 1;
    const rogueBest = Number.parseInt(readStorage(BEST_ROGUELITE_KEY) ?? '0', 10) || 0;
    const zenBest = Number.parseInt(readStorage(BEST_ZEN_KEY) ?? '0', 10) || 0;

    return {
      unlockedTier,
      roguelite:
        rogueBest > 0
          ? {
              mode: 'roguelite',
              score: rogueBest,
              wave: Math.max(1, Math.min(30, Math.ceil(rogueBest / 350))),
              crisisTier: 1,
              durationSec: 180,
            }
          : undefined,
      zen:
        zenBest > 0
          ? {
              mode: 'zen',
              score: zenBest,
              wave: Math.max(1, Math.min(30, Math.ceil(zenBest / 500))),
              crisisTier: 1,
              durationSec: 180,
            }
          : undefined,
    };
  }

  async register(
    username: string,
    password: string,
  ): Promise<{ ok: boolean; user?: AccountUser; error?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          guestSync: this.buildGuestSync(),
        }),
      });
      const data = (await res.json()) as { token?: string; user?: AccountUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        return { ok: false, error: data.error ?? '注册失败' };
      }
      this.saveSession(data.token, data.user);
      return { ok: true, user: data.user };
    } catch {
      return { ok: false, error: '云端服务暂不可达，请检查网络' };
    }
  }

  async login(
    username: string,
    password: string,
  ): Promise<{ ok: boolean; user?: AccountUser; error?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          guestSync: this.buildGuestSync(),
        }),
      });
      const data = (await res.json()) as { token?: string; user?: AccountUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        return { ok: false, error: data.error ?? '登录失败' };
      }
      this.saveSession(data.token, data.user);
      return { ok: true, user: data.user };
    } catch {
      return { ok: false, error: '云端服务暂不可达，请检查网络' };
    }
  }

  async syncProfile(): Promise<AccountUser | null> {
    if (!this.token) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${this.token}` },
      });
      if (res.status === 401) {
        this.logout();
        return null;
      }
      if (!res.ok) return this.user;
      const data = (await res.json()) as { user?: AccountUser };
      if (data.user) {
        this.user = data.user;
        writeStorage(AUTH_USER_KEY, JSON.stringify(data.user));
      }
      return this.user;
    } catch {
      return this.user;
    }
  }

  async submitScore(payload: ScoreSubmissionPayload): Promise<ScoreSubmissionResult> {
    if (!this.token) {
      return { accepted: false, error: '未登录' };
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/scores`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        this.logout();
        return { accepted: false, error: '登录已过期，请重新登录' };
      }
      const data = (await res.json()) as ScoreSubmissionResult;
      if (!res.ok) {
        return { accepted: false, error: data.error ?? '上传失败' };
      }
      if (this.user && typeof data.unlockedTier === 'number') {
        this.user.unlockedTier = Math.max(this.user.unlockedTier, data.unlockedTier);
        if (typeof data.bestScore === 'number') {
          this.user.bestScores[payload.mode] = Math.max(
            this.user.bestScores[payload.mode] ?? 0,
            data.bestScore,
          );
        }
        writeStorage(AUTH_USER_KEY, JSON.stringify(this.user));
      }
      return data;
    } catch {
      return { accepted: false, error: '网络波动，暂未同步至云端' };
    }
  }

  async getLeaderboard(mode: GameMode): Promise<LeaderboardResponse> {
    try {
      const headers: Record<string, string> = {};
      if (this.token) {
        headers.Authorization = `Bearer ${this.token}`;
      }
      const res = await fetch(
        `${this.baseUrl}/api/leaderboard?mode=${encodeURIComponent(mode)}&limit=50`,
        { headers },
      );
      if (!res.ok) {
        return { mode, entries: [], myEntry: null, offline: true, error: '排行榜暂不可用' };
      }
      return (await res.json()) as LeaderboardResponse;
    } catch {
      return {
        mode,
        entries: [],
        myEntry: null,
        offline: true,
        error: '无法连接排行榜服务器，请稍后重试',
      };
    }
  }
}
