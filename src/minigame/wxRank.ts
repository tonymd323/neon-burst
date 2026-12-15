import type { GameMode, GameSnapshot, StarterCoreId } from '../game/types';
import { readWxText, writeWxText } from './wxCheckpoint';
import { HERO_DEFS } from '../game/meta';
import { CONTRACTS, protocolError, protocolHeat } from '../game/protocol';
import { getWx, type WxOpenDataContext } from './wxShim';

const LOCAL_RANK_KEY = 'neon_burst_wx_local_rank_v1';
const MAX_LOCAL_ENTRIES = 10;
const MAX_HEAT = CONTRACTS.reduce((total, c) => total + Math.max(...c.heat), 0);

export type RankedMode = GameMode | 'protocol';
type LocalMode = RankedMode | 'assisted';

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

function loadLocalRanks(): StoredLocalRanks {
  const empty: StoredLocalRanks = {
    roguelite: [], zen: [], protocol: [], assisted: [], crisisVCleared: false, bestHeat: {},
  };
  try {
    const raw = readWxText(LOCAL_RANK_KEY);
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
    if (confirmed && !parsed.crisisVCleared) saveLocalRanks(ranks);
    return ranks;
  } catch {
    return empty;
  }
}

function validHeat(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_HEAT;
}

function saveLocalRanks(data: StoredLocalRanks): void {
  writeWxText(LOCAL_RANK_KEY, JSON.stringify(data));
}

export class WxLeaderboardManager {
  private ranks: StoredLocalRanks = loadLocalRanks();
  private openCtx: WxOpenDataContext | null = null;
  private friendRequest = 0;

  isProtocolUnlocked(): boolean {
    return this.ranks.crisisVCleared;
  }

  markVictory(snapshot: GameSnapshot): void {
    if (this.ranks.crisisVCleared || snapshot.protocol || snapshot.assisted || !snapshot.victoryAchieved ||
        snapshot.crisisTier !== 5 || snapshot.wave < 15 || snapshot.mode !== 'roguelite') return;
    this.ranks.crisisVCleared = true;
    saveLocalRanks(this.ranks);
  }

  getBestHeat(core?: StarterCoreId): number | null {
    return (core ? this.ranks.bestHeat[core] : this.ranks.protocol[0]?.heat) ?? null;
  }

  getLocalEntries(mode: LocalMode): LocalRankEntry[] {
    return this.ranks[mode];
  }

  backfillPlayerProfile(nickName: string, avatarUrl?: string): void {
    const cleanNick = nickName.trim();
    if (!cleanNick) return;
    let changed = false;
    for (const mode of ['roguelite', 'zen', 'protocol', 'assisted'] as const) {
      for (const e of this.ranks[mode]) {
        if (!e.playerName) {
          e.playerName = cleanNick;
          if (avatarUrl) e.avatarUrl = avatarUrl;
          changed = true;
        }
      }
    }
    if (changed) saveLocalRanks(this.ranks);
  }

  /** Records a finished run into local top-10 history and uploads best score to WeChat Friend Cloud Storage. */
  recordRun(
    snapshot: GameSnapshot,
    player?: { nickName?: string; avatarUrl?: string },
    runId?: string,
  ): void {
    const { assisted, protocol } = snapshot;
    if (protocol?.config.practice) return;
    this.markVictory(snapshot);
    const bucket: LocalMode = assisted ? 'assisted' : protocol ? 'protocol' : snapshot.mode;
    if (protocol) {
      if (!validHeat(protocol.heat) || protocolError(protocol.config) || protocol.heat !== protocolHeat(protocol.config)) return;
      if (!assisted && (!snapshot.victoryAchieved || snapshot.wave !== 15 || snapshot.coreHealth <= 0 ||
          !Number.isInteger(protocol.turns) || protocol.turns < 1)) return;
    }
    if (runId && this.ranks[bucket].some(r => r.runId === runId)) return;
    const score = Math.max(0, Math.floor(snapshot.score));
    if (!Number.isFinite(score) || score <= 0) return;

    const mode = snapshot.mode;
    const heroName = HERO_DEFS[snapshot.heroId]?.name ?? '小鱿阿墨';
    const playerName = player?.nickName?.trim() || undefined;
    const avatarUrl = player?.avatarUrl?.trim() || undefined;
    const entry: LocalRankEntry = {
      runId,
      assisted,
      core: snapshot.starterCore ?? undefined,
      heat: protocol?.heat,
      turns: protocol?.turns,
      health: snapshot.coreHealth,
      mode,
      score,
      wave: Math.max(1, Math.floor(snapshot.wave)),
      maxCombo: Math.max(0, Math.floor(snapshot.maxCombo)),
      crisisTier: snapshot.crisisTier,
      victory: snapshot.victoryAchieved,
      heroName,
      playerName,
      avatarUrl,
      date: formatDate(Date.now()),
    };

    const entries = [...this.ranks[bucket], entry];
    if (bucket === 'protocol' && protocol) {
      entries.sort(compareHeat);
      if (entry.core) {
        this.ranks.bestHeat[entry.core] = Math.max(this.ranks.bestHeat[entry.core] ?? 0, protocol.heat);
      }
    } else {
      entries.sort((a, b) => b.score - a.score || b.wave - a.wave);
    }
    this.ranks[bucket] = entries.slice(0, MAX_LOCAL_ENTRIES);
    saveLocalRanks(this.ranks);
    // Upload the winning row verbatim. Snapshot bests can belong to an
    // unrelated past run and must never leak an assisted or practice score.
    if (bucket !== 'assisted') this.syncLocalBestToCloud(bucket);
  }

  private uploadFriendCloudScore(
    mode: RankedMode,
    entry: LocalRankEntry,
    onDone?: () => void,
  ): void {
    let finished = false;
    const finish = (): void => {
      if (!finished) {
        finished = true;
        onDone?.();
      }
    };
    const wx = getWx();
    if (!wx || typeof wx.setUserCloudStorage !== 'function') {
      finish();
      return;
    }
    const key = 'nb_best_' + mode;
    const payload = JSON.stringify({
      wxgame: {
        score: mode === 'protocol' ? entry.heat : entry.score,
        update_time: Math.floor(Date.now() / 1000),
      },
      wave: entry.wave,
      ...(mode === 'protocol' && {
        cleared: true, health: entry.health, turns: entry.turns, points: entry.score,
      }),
    });
    try {
      wx.setUserCloudStorage({
        KVDataList: [{ key, value: payload }],
        success: finish,
        fail: finish,
      });
    } catch {
      finish();
    }
  }

  private syncLocalBestToCloud(mode: RankedMode, onDone?: () => void): void {
    const top = this.ranks[mode][0];
    if (top && top.score > 0) {
      this.uploadFriendCloudScore(mode, top, onDone);
      return;
    }
    onDone?.();
  }

  private postToOpenData(
    msg: Record<string, unknown>,
    width: number,
    height: number,
  ): HTMLCanvasElement | null {
    const wx = getWx();
    if (!wx || typeof wx.getOpenDataContext !== 'function') return null;
    try {
      if (!this.openCtx) {
        this.openCtx = wx.getOpenDataContext();
      }
      const shared = this.openCtx.canvas;
      if (shared.width !== width) shared.width = width;
      if (shared.height !== height) shared.height = height;
      this.openCtx.postMessage(msg);
      return shared;
    } catch {
      return null;
    }
  }

  hasFriendRankSupport(): boolean {
    const wx = getWx();
    return Boolean(wx && typeof wx.getOpenDataContext === 'function');
  }

  requestFriendRender(mode: RankedMode, width: number, height: number): HTMLCanvasElement | null {
    const request = ++this.friendRequest;
    const shared = this.postToOpenData(
      {
        type: 'render_status',
        text: '正在读取微信好友战绩…',
        width,
        height,
      },
      width,
      height,
    );
    if (!shared) return null;

    const proceed = (): void => {
      if (request !== this.friendRequest) return;
      this.syncLocalBestToCloud(mode, () => {
        if (request !== this.friendRequest) return;
        this.postToOpenData(
          {
            type: 'render_friends',
            mode,
            width,
            height,
          },
          width,
          height,
        );
      });
    };

    const wx = getWx();
    if (!wx || typeof wx.getSetting !== 'function' || typeof wx.authorize !== 'function') {
      proceed();
      return shared;
    }

    try {
      wx.getSetting({
        success: (res) => {
          if (request !== this.friendRequest) return;
          const scope = res?.authSetting?.['scope.WxFriendInteraction'];
          if (scope === true) {
            proceed();
            return;
          }
          if (scope === false) {
            this.postToOpenData(
              {
                type: 'render_status',
                text: '需要授权「微信朋友信息」才能查看好友榜',
                width,
                height,
              },
              width,
              height,
            );
            if (typeof wx.showModal === 'function' && typeof wx.openSetting === 'function') {
              wx.showModal({
                title: '开启好友榜授权',
                content: '需要授权「微信朋友信息」以查看微信好友排行榜，是否前往设置开启？',
                confirmText: '去开启',
                cancelText: '暂不开启',
                success: (mRes) => {
                  if (mRes?.confirm) {
                    wx.openSetting?.({
                      success: (oRes) => {
                        if (oRes?.authSetting?.['scope.WxFriendInteraction'] === true) {
                          proceed();
                        }
                      },
                    });
                  }
                },
              });
            }
            return;
          }

          wx.authorize?.({
            scope: 'scope.WxFriendInteraction',
            success: proceed,
            fail: (err) => {
              if (request !== this.friendRequest) return;
              const msg = String(err?.errMsg ?? '').toLowerCase();
              const text =
                err?.errno === 112 || msg.includes('privacy')
                  ? '需在后台隐私指引添加“微信朋友关系”'
                  : '未授权好友信息，可切回本地战绩榜';
              this.postToOpenData(
                {
                  type: 'render_status',
                  text,
                  width,
                  height,
                },
                width,
                height,
              );
            },
          });
        },
        fail: proceed,
      });
    } catch {
      proceed();
    }

    return shared;
  }

  getSharedCanvas(): HTMLCanvasElement | null {
    return this.openCtx?.canvas ?? null;
  }
}
