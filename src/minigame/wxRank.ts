import { COMBAT_RULESET } from '../game/ruleset';
import { getActiveStorageSeasonId, getSeasonState } from '../game/season';
import { isRunOrigin, WX_BUILD_POLICY, type WxRecordScope, type WxRunOrigin } from './wxRunPolicy';
import type { GameMode, GameSnapshot, StarterCoreId } from '../game/types';
import { readWxText, writeWxText } from './wxCheckpoint';
import { HERO_DEFS } from '../game/meta';
import { CONTRACTS, protocolError, protocolHeat } from '../game/protocol';
import { getWx, type WxOpenDataContext } from './wxShim';

export const LEGACY_LOCAL_RANK_KEY = 'neon_burst_wx_local_rank_v1';
const CRISIS_V_PROOF_KEY = 'neon_burst_wx_crisis_v_clear_v2';
const MAX_LOCAL_ENTRIES = 10;
const MAX_HEAT = CONTRACTS.reduce((total, c) => total + Math.max(...c.heat), 0);

export type RankedMode = GameMode | 'protocol';
type LocalMode = RankedMode | 'assisted';
export type LocalRankSource = 'current' | 'legacy';
export interface WxRankPolicy { scope: WxRecordScope; friendSync: boolean }

export function localRankKey(seasonId: string, scope: WxRecordScope): string {
  return 'neon_burst_wx_local_rank_v2:' + COMBAT_RULESET + ':' + scope + ':' + seasonId;
}
export function friendRankKey(seasonId: string, mode: RankedMode): string {
  return 'nb_best_v2_' + COMBAT_RULESET + '_' + seasonId + '_' + mode;
}

export interface LocalRankEntry {
  runId?: string;
  heat?: number;
  health?: number;
  turns?: number;
  assisted?: boolean;
  core?: StarterCoreId;
  mode: GameMode;
  score: number;
  wave: number;
  maxCombo: number;
  crisisTier: number;
  victory: boolean;
  heroName: string;
  playerName?: string;
  avatarUrl?: string;
  date: string;
}

interface StoredLocalRanks {
  roguelite: LocalRankEntry[];
  zen: LocalRankEntry[];
  protocol: LocalRankEntry[];
  assisted: LocalRankEntry[];
  crisisVCleared: boolean;
  bestHeat: Partial<Record<StarterCoreId, number>>;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}-${dd}`;
}

function compareHeat(a: LocalRankEntry, b: LocalRankEntry): number {
  return (b.heat ?? -1) - (a.heat ?? -1) || (b.health ?? 0) - (a.health ?? 0)
    || (a.turns ?? Infinity) - (b.turns ?? Infinity) || b.score - a.score;
}

function loadLocalRanks(key: string): StoredLocalRanks {
  const empty: StoredLocalRanks = {
    roguelite: [], zen: [], protocol: [], assisted: [], crisisVCleared: false, bestHeat: {},
  };
  try {
    const raw = readWxText(key);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredLocalRanks>;
    const list = (mode: LocalMode): LocalRankEntry[] => {
      const rows = parsed[mode];
      return Array.isArray(rows)
        ? rows.filter(row => row && Number.isFinite(row.score) && Number.isInteger(row.wave)).slice(0, MAX_LOCAL_ENTRIES)
        : [];
    };
    const roguelite = list('roguelite').filter(r => !r.assisted && r.heat == null);
    // Local history stores each individual run. Never combine a high tier
    // from one attempt with a victory (or a best score) from another.
    const confirmed = roguelite.some(row => row.mode === 'roguelite' && row.crisisTier === 5 &&
      row.victory === true && row.wave >= 15 && row.score > 0);
    const ranks: StoredLocalRanks = {
      roguelite,
      zen: list('zen').filter(r => !r.assisted && r.heat == null),
      protocol: list('protocol').filter(r => !r.assisted && r.victory && r.wave === 15 && validHeat(r.heat)).sort(compareHeat),
      assisted: list('assisted'),
      crisisVCleared: parsed.crisisVCleared === true || confirmed,
      bestHeat: {},
    };
    for (const core of ['thunder_core', 'phantom_core', 'fusion_core'] as const) {
      const best = parsed.bestHeat?.[core] ?? ranks.protocol.find(r => r.core === core)?.heat;
      if (validHeat(best)) ranks.bestHeat[core] = best;
    }
    return ranks;
  } catch {
    return empty;
  }
}

function validHeat(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_HEAT;
}

export class WxLeaderboardManager {
  private readonly legacy = loadLocalRanks(LEGACY_LOCAL_RANK_KEY);
  private readonly viewedRecords = new Map<string, StoredLocalRanks>();
  private openCtx: WxOpenDataContext | null = null;
  private friendRequest = 0;
  private friendConsent = false;

  constructor(private readonly policy: WxRankPolicy = WX_BUILD_POLICY) {}

  isProtocolUnlocked(): boolean {
    return this.legacy.crisisVCleared || readWxText(CRISIS_V_PROOF_KEY) === '1';
  }

  markVictory(s: GameSnapshot): void {
    if (this.isProtocolUnlocked() || s.protocol || s.assisted || !s.victoryAchieved ||
        s.crisisTier !== 5 || s.wave < 15 || s.mode !== 'roguelite' ||
        s.coreHealth <= 0 || s.defeatReason === 'manual_settle') return;
    writeWxText(CRISIS_V_PROOF_KEY, '1');
  }

  private records(seasonId = getActiveStorageSeasonId()): StoredLocalRanks {
    const key = localRankKey(seasonId, this.policy.scope);
    const viewed = this.viewedRecords.get(key);
    if (viewed) return viewed;
    const rows = loadLocalRanks(key);
    this.rememberRecords(key, rows);
    return rows;
  }

  private rememberRecords(key: string, rows: StoredLocalRanks): void {
    // The HUD renders often; don't synchronously read WeChat storage per frame.
    if (this.viewedRecords.size >= 24 && !this.viewedRecords.has(key)) {
      const oldest = this.viewedRecords.keys().next().value;
      if (oldest !== undefined) this.viewedRecords.delete(oldest);
    }
    this.viewedRecords.set(key, rows);
  }

  getBestHeat(core?: StarterCoreId): number | null {
    const ranks = this.records();
    return (core ? ranks.bestHeat[core] : ranks.protocol[0]?.heat) ?? null;
  }

  getLocalEntries(mode: LocalMode, source: LocalRankSource = 'current', seasonId?: string): LocalRankEntry[] {
    return (source === 'legacy' ? this.legacy : this.records(seasonId))[mode];
  }

  /** A result never sends data. Only an explicit friend-board view can sync. */
  recordRun(s: GameSnapshot, origin: WxRunOrigin | null, runId: string): boolean {
    if (!runId || s.phase !== 'GAME_OVER' || s.defeatReason === 'manual_settle' ||
        !isRunOrigin(origin) || origin.scope !== this.policy.scope ||
        origin.startedAt > Date.now() || s.protocol?.config.practice) return false;
    const { assisted, protocol } = s;
    const bucket: LocalMode = assisted ? 'assisted' : protocol ? 'protocol' : s.mode;
    if (protocol) {
      if (!validHeat(protocol.heat) || protocolError(protocol.config) || protocol.heat !== protocolHeat(protocol.config)) return false;
      if (!assisted && (!s.victoryAchieved || s.wave !== 15 || s.coreHealth <= 0 ||
          !Number.isSafeInteger(protocol.turns) || protocol.turns < 1)) return false;
    }
    const key = localRankKey(origin.seasonId, this.policy.scope);
    const ranks = loadLocalRanks(key);
    if (ranks[bucket].some(r => r.runId === runId)) return false;
    const score = Math.max(0, Math.floor(s.score));
    if (!Number.isFinite(score) || score <= 0) return false;
    this.markVictory(s);
    const entry: LocalRankEntry = {
      runId, assisted, core: s.starterCore ?? undefined, heat: protocol?.heat,
      turns: protocol?.turns, health: s.coreHealth, mode: s.mode, score,
      wave: Math.max(1, Math.floor(s.wave)), maxCombo: Math.max(0, Math.floor(s.maxCombo)),
      crisisTier: s.crisisTier, victory: s.victoryAchieved,
      heroName: HERO_DEFS[s.heroId]?.name ?? '小鱿阿墨',
      date: formatDate(Date.now()),
    };
    const rows = [...ranks[bucket], entry];
    if (bucket === 'protocol' && protocol) {
      rows.sort(compareHeat);
      if (entry.core) ranks.bestHeat[entry.core] = Math.max(ranks.bestHeat[entry.core] ?? 0, protocol.heat);
    } else {
      rows.sort((a, b) => b.score - a.score || b.wave - a.wave);
    }
    ranks[bucket] = rows.slice(0, MAX_LOCAL_ENTRIES);
    if (!writeWxText(key, JSON.stringify(ranks))) return false;
    this.rememberRecords(key, ranks);
    return true;
  }

  hasFriendRankSupport(): boolean {
    if (this.policy.scope !== 'ranked' || !this.policy.friendSync) return false;
    const wx = getWx();
    return Boolean(wx && typeof wx.getOpenDataContext === 'function' && typeof wx.getSetting === 'function');
  }

  isFriendSyncEnabled(): boolean {
    // Session consent avoids reviving a withdrawn opt-in after a failed disk
    // write or a cold start. Nothing is sent simply because the game opened.
    return this.friendConsent && this.hasFriendRankSupport();
  }

  setFriendSyncEnabled(enabled: boolean): boolean {
    if (!enabled) {
      // Invalidate asynchronous authorization and uploads before persistence.
      // This cannot unsend a score already given to the platform.
      this.friendConsent = false;
      this.friendRequest++;
      try { this.openCtx?.postMessage({ type: 'rank_stop' }); } catch { /* local cleanup */ }
      this.openCtx = null;
      return true;
    }
    if (!this.hasFriendRankSupport()) return false;
    this.friendConsent = true;
    return true;
  }

  private postToOpenData(msg: Record<string, unknown>, width: number, height: number): HTMLCanvasElement | null {
    if (!this.isFriendSyncEnabled()) return null;
    const wx = getWx();
    if (!wx?.getOpenDataContext) return null;
    try {
      this.openCtx ??= wx.getOpenDataContext();
      const shared = this.openCtx.canvas;
      if (shared.width !== width) shared.width = width;
      if (shared.height !== height) shared.height = height;
      this.openCtx.postMessage(msg);
      return shared;
    } catch {
      return null;
    }
  }

  requestFriendRender(mode: RankedMode, width: number, height: number): HTMLCanvasElement | null {
    if (!this.isFriendSyncEnabled()) return null;
    const id = ++this.friendRequest;
    const seasonId = getSeasonState().writableSeasonId;
    const status = (text: string) => this.postToOpenData({ type: 'render_status', text, width, height }, width, height);
    if (!seasonId) return status('赛季结算期间，好友榜暂停同步');
    const active = () => id === this.friendRequest && this.isFriendSyncEnabled() &&
      seasonId === getSeasonState().writableSeasonId;
    const shared = status('正在检查好友榜授权…');
    if (!shared) return null;

    const wx = getWx();
    const key = friendRankKey(seasonId, mode);
    let began = false;
    let drew = false;
    const render = () => {
      if (drew || !active()) return;
      drew = true;
      this.postToOpenData({
        type: 'render_friends', mode, key, seasonId, ruleset: COMBAT_RULESET, width, height,
      }, width, height);
    };
    const proceed = () => {
      if (began || !active()) return;
      began = true;
      const best = this.records(seasonId)[mode][0];
      if (!best || !wx?.setUserCloudStorage) { render(); return; }
      const payload = JSON.stringify({
        ruleset: COMBAT_RULESET, seasonId,
        wxgame: { score: mode === 'protocol' ? best.heat : best.score, update_time: Math.floor(Date.now() / 1000) },
        wave: best.wave,
        ...(mode === 'protocol' ? { cleared: true, health: best.health, turns: best.turns, points: best.score } : {}),
      });
      try {
        wx.setUserCloudStorage({ KVDataList: [{ key, value: payload }], success: render, fail: render });
      } catch { render(); }
    };
    const unavailable = () => { if (active()) status('未授权好友信息，本机记录可正常使用'); };
    try {
      wx?.getSetting?.({
        success: res => {
          if (!active()) return;
          const granted = res?.authSetting?.['scope.WxFriendInteraction'];
          if (granted === true) proceed();
          else if (granted === undefined && wx.authorize) {
            wx.authorize({ scope: 'scope.WxFriendInteraction', success: proceed, fail: unavailable });
          } else unavailable();
        },
        fail: unavailable,
      });
    } catch { unavailable(); }
    return shared;
  }

  getSharedCanvas(): HTMLCanvasElement | null {
    return this.isFriendSyncEnabled() ? this.openCtx?.canvas ?? null : null;
  }
}
