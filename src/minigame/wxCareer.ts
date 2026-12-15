import { COMBAT_RULESET } from '../game/ruleset';
import { WX_BUILD_POLICY, type WxRecordScope } from './wxRunPolicy';
import { EQUIP_DEFS, HERO_DEFS } from '../game/meta';
import { getActiveRelicSynergies, RELIC_SYNERGIES } from '../game/mechanics';
import { STARTER_CORES } from '../game/perks';
import { BOARD_HEIGHT, BOARD_WIDTH, type EquipId, type GameSnapshot, type HeroId, type StarterCoreId } from '../game/types';
import { readWxText, writeWxText } from './wxCheckpoint';
import { action, box, label, type AddHit } from './wxViews';

type Ctx = CanvasRenderingContext2D;

const LEGACY_CAREER_KEY = 'neon_burst_wx_career_v1';
const CAREER_KEY = 'neon_burst_wx_career_v2:' + COMBAT_RULESET;
type CareerScope = WxRecordScope | 'legacy';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  crystals: number;
  hidden?: boolean;
  tag: string;
}

export const CAREER_ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_protocol_clear', name: '逆火初捷', desc: '正式通关任意热力的逆火协议', crystals: 5, tag: '里程碑' },
  { id: 'heat_16_clear', name: '炼狱行者', desc: '无辅助正式通关 16 热及以上逆火协议', crystals: 5, tag: '高热' },
  { id: 'heat_32_clear', name: '奇点征服者', desc: '无辅助正式通关 32 热及以上逆火协议', crystals: 8, tag: '高热' },
  { id: 'heat_40_clear', name: '逆火传说', desc: '无辅助正式通关 40 热荣誉里程碑', crystals: 10, tag: '荣誉' },
  { id: 'hero_inkling_win', name: '阿墨 · 疾风首秀', desc: '使用小鱿阿墨正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_octo_win', name: '霓虹 · 节拍暴击', desc: '使用章鱼霓虹正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_reef_win', name: '珊珊 · 回路超导', desc: '使用珊珊工匠正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_captain_win', name: '船长 · 铁壁护航', desc: '使用黄金船长正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_valkyrie_win', name: '薇拉 · 极光贯通', desc: '使用极光舞姬·薇拉正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_reaper_win', name: '阿烈 · 炽焰涂鸦', desc: '使用炽焰涂鸦王·阿烈正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'relic_resonance_first', name: '共鸣探索者', desc: '在一局逆火协议中激活任意遗物共鸣', crystals: 5, tag: '构筑' },
  { id: 'oath_sweeper', name: '一诺千金', desc: '单局逆火协议达成至少 2 项险约并通关', crystals: 5, tag: '策略' },
  { id: 'combo_150', name: '百球狂潮', desc: '任意正式对局单轮达成 150 连击', crystals: 5, tag: '操作' },
  { id: 'clutch_1hp', name: '绝境反杀', desc: '仅剩 1 点生命且无护盾时正式通关逆火协议', crystals: 8, hidden: true, tag: '隐藏' },
];

export interface CareerState {
  totalRuns: number;
  protocolRuns: number;
  protocolClears: number;
  assistedRuns: number;
  practiceRuns: number;
  privateRuns: number;
  legacyRuns: number;
  zenRuns: number;
  crisisRuns: number;
  manualExits: number;
  bestHeat: number;
  maxCombo: number;
  totalPlaySec: number;
  heroRuns: Partial<Record<HeroId, number>>;
  heroWins: Partial<Record<HeroId, number>>;
  weaponRuns: Partial<Record<EquipId, number>>;
  weaponWins: Partial<Record<EquipId, number>>;
  coreRuns: Partial<Record<StarterCoreId, number>>;
  coreWins: Partial<Record<StarterCoreId, number>>;
  defeatCauses: Record<string, number>;
  discoveredSynergies: string[];
  unlockedAchievements: string[];
  claimedAchievements: string[];
  processedRunIds: string[];
}

function defaultCareer(): CareerState {
  return {
    totalRuns: 0,
    protocolRuns: 0,
    protocolClears: 0,
    assistedRuns: 0,
    practiceRuns: 0,
    privateRuns: 0,
    legacyRuns: 0,
    zenRuns: 0,
    crisisRuns: 0,
    manualExits: 0,
    bestHeat: 0,
    maxCombo: 0,
    totalPlaySec: 0,
    heroRuns: {},
    heroWins: {},
    weaponRuns: {},
    weaponWins: {},
    coreRuns: {},
    coreWins: {},
    defeatCauses: {},
    discoveredSynergies: [],
    unlockedAchievements: [],
    claimedAchievements: [],
    processedRunIds: [],
  };
}

function readCareer(key: string): CareerState {
  try {
    const raw = JSON.parse(readWxText(key) || 'null') as Partial<CareerState> | null;
    if (!raw || typeof raw !== 'object') return defaultCareer();
    return {
      ...defaultCareer(),
      ...raw,
      heroRuns: { ...(raw.heroRuns ?? {}) },
      heroWins: { ...(raw.heroWins ?? {}) },
      weaponRuns: { ...(raw.weaponRuns ?? {}) },
      weaponWins: { ...(raw.weaponWins ?? {}) },
      coreRuns: { ...(raw.coreRuns ?? {}) },
      coreWins: { ...(raw.coreWins ?? {}) },
      defeatCauses: { ...(raw.defeatCauses ?? {}) },
      discoveredSynergies: Array.isArray(raw.discoveredSynergies) ? raw.discoveredSynergies.filter(s => typeof s === 'string') : [],
      unlockedAchievements: Array.isArray(raw.unlockedAchievements) ? raw.unlockedAchievements.filter(s => typeof s === 'string') : [],
      claimedAchievements: Array.isArray(raw.claimedAchievements) ? raw.claimedAchievements.filter(s => typeof s === 'string') : [],
      processedRunIds: Array.isArray(raw.processedRunIds) ? raw.processedRunIds.filter(s => typeof s === 'string').slice(-40) : [],
    };
  } catch {
    return defaultCareer();
  }
}

function mergeAchievementReceipts(state: CareerState, legacy: CareerState): CareerState {
  // Only proven achievements/claims cross the version boundary. The old
  // denominator mixed modes and cannot be reconstructed from aggregates.
  return {
    ...state,
    unlockedAchievements: [...new Set([...legacy.unlockedAchievements, ...state.unlockedAchievements])],
    claimedAchievements: [...new Set([...legacy.claimedAchievements, ...state.claimedAchievements])],
  };
}

const HERO_ACH_MAP: Record<HeroId, string> = {
  inkling_ace: 'hero_inkling_win',
  octo_punk: 'hero_octo_win',
  reef_tech: 'hero_reef_win',
  gold_captain: 'hero_captain_win',
  abyss_valkyrie: 'hero_valkyrie_win',
  inferno_reaper: 'hero_reaper_win',
};

export class WxCareerManager {
  private tab: 'achievements' | 'stats' = 'achievements';
  private page = 0;

  constructor(private readonly scope: WxRecordScope = WX_BUILD_POLICY.scope) {}

  getState(): CareerState {
    return mergeAchievementReceipts(readCareer(this.key), readCareer(LEGACY_CAREER_KEY));
  }

  getLegacyState(): CareerState {
    return readCareer(LEGACY_CAREER_KEY);
  }

  private get key(): string { return CAREER_KEY + ':' + this.scope; }

  private persist(state: CareerState): boolean {
    return writeWxText(this.key, JSON.stringify(state));
  }

  /**
   * Record a finished run and unlock eligible achievements (idempotent by runId).
   * Returns newly unlocked achievement IDs.
   */
  recordRun(snapshot: GameSnapshot, runId: string, source: CareerScope = this.scope): string[] {
    if (!runId || snapshot.phase !== 'GAME_OVER') return [];
    const p = snapshot.protocol;
    const state = this.getState();
    if (state.processedRunIds.includes(runId)) return [];
    state.processedRunIds.push(runId);
    if (state.processedRunIds.length > 40) state.processedRunIds = state.processedRunIds.slice(-40);
    state.totalRuns++;
    if (Number.isFinite(snapshot.runDurationSec)) state.totalPlaySec += Math.max(0, Math.round(snapshot.runDurationSec));

    // Categories are disjoint. Intentional settlement is not a loss, even
    // if it happened in an assisted game. Zen remains a separate activity.
    const eligible = source === 'ranked' && this.scope === 'ranked';
    const counted = !snapshot.assisted && !p?.config.practice && snapshot.defeatReason !== 'manual_settle';
    const formalProtocol = !!p && eligible && counted;
    const formalCrisis = !p && snapshot.mode === 'roguelite' && eligible && counted;
    if (snapshot.defeatReason === 'manual_settle') state.manualExits++;
    else if (snapshot.assisted) state.assistedRuns++;
    else if (p?.config.practice) state.practiceRuns++;
    else if (source === 'legacy') state.legacyRuns++;
    else if (snapshot.mode === 'zen') state.zenRuns++;
    else if (formalProtocol) state.protocolRuns++;
    else if (formalCrisis) state.crisisRuns++;
    else state.privateRuns++;

    const hero = snapshot.heroId;
    const weapon = snapshot.equippedWeapon;
    const core = snapshot.starterCore;
    const formalWin = formalProtocol && snapshot.victoryAchieved && snapshot.wave === 15 && snapshot.coreHealth > 0;
    if (formalProtocol) {
      state.heroRuns[hero] = (state.heroRuns[hero] ?? 0) + 1;
      state.weaponRuns[weapon] = (state.weaponRuns[weapon] ?? 0) + 1;
      if (core) state.coreRuns[core] = (state.coreRuns[core] ?? 0) + 1;
      if (formalWin) {
        state.protocolClears++;
        state.bestHeat = Math.max(state.bestHeat, p.heat);
        state.heroWins[hero] = (state.heroWins[hero] ?? 0) + 1;
        state.weaponWins[weapon] = (state.weaponWins[weapon] ?? 0) + 1;
        if (core) state.coreWins[core] = (state.coreWins[core] ?? 0) + 1;
      }
      for (const syn of getActiveRelicSynergies(p.relics)) {
        if (!state.discoveredSynergies.includes(syn.id)) state.discoveredSynergies.push(syn.id);
      }
    }
    if ((formalProtocol || formalCrisis) && !snapshot.victoryAchieved && snapshot.defeatReason) {
      const key = snapshot.defeatReason;
      state.defeatCauses[key] = (state.defeatCauses[key] ?? 0) + 1;
    }
    if (eligible && counted && Number.isFinite(snapshot.maxCombo)) {
      state.maxCombo = Math.max(state.maxCombo, snapshot.maxCombo);
    }

    const newlyUnlocked: string[] = [];
    const unlock = (id: string) => {
      if (!state.unlockedAchievements.includes(id)) {
        state.unlockedAchievements.push(id);
        newlyUnlocked.push(id);
      }
    };

    if (eligible && counted && snapshot.maxCombo >= 150) unlock('combo_150');
    if (formalProtocol && getActiveRelicSynergies(p.relics).length > 0) unlock('relic_resonance_first');
    if (formalWin) {
      unlock('first_protocol_clear');
      if (p.heat >= 16) unlock('heat_16_clear');
      if (p.heat >= 32) unlock('heat_32_clear');
      if (p.heat >= 40) unlock('heat_40_clear');
      const heroAch = HERO_ACH_MAP[hero];
      if (heroAch) unlock(heroAch);
      if ((p.oathsWon?.length ?? 0) >= 2) unlock('oath_sweeper');
      if (snapshot.coreHealth === 1 && snapshot.coreShield === 0) unlock('clutch_1hp');
    }

    return this.persist(state) ? newlyUnlocked : [];
  }

  getUnclaimedCount(): number {
    if (this.scope !== 'ranked') return 0;
    const state = this.getState();
    return state.unlockedAchievements.filter(id => !state.claimedAchievements.includes(id)).length;
  }

  /**
   * Claim crystal rewards for an unlocked achievement.
   * Uses the provided grantCrystals callback so currency stays unified with wxCollection.
   */
  claimAchievement(id: string, grantCrystals: (amount: number) => boolean): number {
    if (this.scope !== 'ranked') return 0;
    const def = CAREER_ACHIEVEMENTS.find(a => a.id === id);
    if (!def) return 0;
    const state = this.getState();
    if (!state.unlockedAchievements.includes(id) || state.claimedAchievements.includes(id)) return 0;
    if (!grantCrystals(def.crystals)) return 0;
    state.claimedAchievements.push(id);
    this.persist(state);
    return def.crystals;
  }

  draw(
    ctx: Ctx,
    addHit: AddHit,
    close: () => void,
    grantCrystals: (amount: number) => boolean,
  ): void {
    const state = this.getState();
    const bg = ctx.createLinearGradient(8, 10, 390, 620);
    bg.addColorStop(0, '#222848');
    bg.addColorStop(0.5, '#131932');
    bg.addColorStop(1, '#0f142b');
    box(ctx, 8, 10, BOARD_WIDTH - 16, BOARD_HEIGHT - 20, bg, '#46588c', 20);
    box(ctx, 22, 26, 5, 20, '#ffdf6b', undefined, 2);
    label(ctx, '生涯与挑战成就', 36, 36, 19, '#ffffff', 'left', 240);
    label(ctx, `${state.unlockedAchievements.length}/${CAREER_ACHIEVEMENTS.length}`, 328, 36, 13, '#ffdf6b', 'right', 60);
    action(ctx, addHit, 340, 20, 38, 32, '×', close, '#313956', '#ffffff', 19);

    const unclaimed = this.getUnclaimedCount();
    action(
      ctx,
      addHit,
      20,
      62,
      174,
      32,
      unclaimed > 0 ? `挑战成就 (${unclaimed}可领)` : '挑战成就',
      () => { this.tab = 'achievements'; this.page = 0; },
      this.tab === 'achievements' ? '#ffdf6b' : '#212a4b',
      this.tab === 'achievements' ? '#101426' : '#c8d6f6',
      12.5,
    );
    action(
      ctx,
      addHit,
      206,
      62,
      174,
      32,
      '个人生涯统计',
      () => { this.tab = 'stats'; this.page = 0; },
      this.tab === 'stats' ? '#58f8e0' : '#212a4b',
      this.tab === 'stats' ? '#101426' : '#c8d6f6',
      12.5,
    );

    if (this.tab === 'achievements') {
      this.drawAchievements(ctx, state, addHit, grantCrystals);
    } else {
      this.drawStats(ctx, state);
    }
  }

  private drawAchievements(
    ctx: Ctx,
    state: CareerState,
    addHit: AddHit,
    grantCrystals: (amount: number) => boolean,
  ): void {
    const sorted = [...CAREER_ACHIEVEMENTS].sort((a, b) => {
      const aClaimable = state.unlockedAchievements.includes(a.id) && !state.claimedAchievements.includes(a.id) ? 2 : state.unlockedAchievements.includes(a.id) ? 1 : 0;
      const bClaimable = state.unlockedAchievements.includes(b.id) && !state.claimedAchievements.includes(b.id) ? 2 : state.unlockedAchievements.includes(b.id) ? 1 : 0;
      return bClaimable - aClaimable;
    });

    const perPage = 5;
    const totalPages = Math.max(1, Math.ceil(sorted.length / perPage));
    const page = Math.max(0, Math.min(this.page, totalPages - 1));
    this.page = page;
    const slice = sorted.slice(page * perPage, page * perPage + perPage);

    let y = 106;
    for (const ach of slice) {
      const unlocked = state.unlockedAchievements.includes(ach.id);
      const claimed = state.claimedAchievements.includes(ach.id);
      const hiddenLocked = Boolean(ach.hidden && !unlocked);
      const border = unlocked && !claimed ? '#c4ff28' : unlocked ? '#58f8e0' : '#313f68';
      box(ctx, 20, y, 360, 84, unlocked ? '#1b2b46' : '#161e38', border, 11);

      label(ctx, hiddenLocked ? '??? 隐藏成就' : ach.name, 32, y + 22, 14, unlocked ? '#ffffff' : '#b7c7ea', 'left', 210);
      label(ctx, ach.tag, 252, y + 22, 10.5, '#9ab4e8', 'right', 46);
      label(ctx, hiddenLocked ? '在逆火协议中探索特殊通关条件解锁' : ach.desc, 32, y + 50, 11.5, '#ccd9f6', 'left', 236);

      if (unlocked && !claimed) {
        action(ctx, addHit, 276, y + 24, 94, 36, `领 +${ach.crystals} 晶核`, () => {
          this.claimAchievement(ach.id, grantCrystals);
        }, '#c4ff28', '#101426', 11.5);
      } else if (claimed) {
        label(ctx, '已领取', 366, y + 42, 12, '#58f8e0', 'right', 70);
      } else {
        label(ctx, `+${ach.crystals} 晶核`, 366, y + 42, 12, '#ffdf6b', 'right', 70);
      }
      y += 92;
    }

    const py = BOARD_HEIGHT - 54;
    action(ctx, addHit, 22, py, 94, 32, '‹ 上一页', page > 0 ? () => { this.page = page - 1; } : null, '#243054', '#ffffff', 12);
    label(ctx, `${page + 1} / ${totalPages}`, BOARD_WIDTH / 2, py + 16, 12.5, '#b8c9ec', 'center');
    action(ctx, addHit, BOARD_WIDTH - 116, py, 94, 32, '下一页 ›', page < totalPages - 1 ? () => { this.page = page + 1; } : null, '#243054', '#ffffff', 12);
  }

  private drawStats(ctx: Ctx, state: CareerState): void {
    const winRate = state.protocolRuns > 0 ? Math.round((state.protocolClears / state.protocolRuns) * 100) : 0;
    const summaryCards = [
      ['已结束', String(state.totalRuns), '#8ef6ff'],
      ['正式逆火通关', `${state.protocolClears} (${winRate}%)`, '#c4ff28'],
      ['最高正式热力', `${state.bestHeat} 热`, '#ff8362'],
      ['最高正式连击', `${state.maxCombo}`, '#ffdf6b'],
    ] as const;

    summaryCards.forEach(([k, v, color], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 20 + col * 184;
      const y = 108 + row * 72;
      box(ctx, x, y, 176, 62, '#182240', '#334472', 11);
      label(ctx, k, x + 14, y + 20, 11.5, '#a8bce6', 'left', 140);
      label(ctx, v, x + 14, y + 44, 16, color, 'left', 150);
    });

    // Top Hero / Weapon / Core
    const topEntry = <K extends string>(counts: Partial<Record<K, number>>): [K, number] | null => {
      let best: [K, number] | null = null;
      for (const [k, v] of Object.entries(counts) as Array<[K, number]>) {
        if (v > 0 && (!best || v > best[1])) best = [k, v];
      }
      return best;
    };

    const topHero = topEntry(state.heroRuns);
    const topWeapon = topEntry(state.weaponRuns);
    const topCore = topEntry(state.coreRuns);

    box(ctx, 20, 260, 360, 126, '#182240', '#334472', 12);
    label(ctx, '常用正式逆火配装', 32, 280, 13.5, '#ffffff', 'left', 200);
    label(ctx, `最常使用英雄：${topHero ? `${HERO_DEFS[topHero[0]].name} (${topHero[1]} 局 / ${state.heroWins[topHero[0]] ?? 0} 胜)` : '暂无记录'}`, 32, 308, 12, '#d2e2ff', 'left', 336);
    label(ctx, `最常使用武器：${topWeapon ? `${EQUIP_DEFS[topWeapon[0]].name} (${topWeapon[1]} 局 / ${state.weaponWins[topWeapon[0]] ?? 0} 胜)` : '暂无记录'}`, 32, 334, 12, '#d2e2ff', 'left', 336);
    label(ctx, `最常使用核心：${topCore ? `${STARTER_CORES[topCore[0]].name} (${topCore[1]} 局 / ${state.coreWins[topCore[0]] ?? 0} 胜)` : '暂无记录'}`, 32, 360, 12, '#d2e2ff', 'left', 336);

    // Synergy discovery & defeat causes
    box(ctx, 20, 398, 360, 118, '#182240', '#334472', 12);
    label(ctx, `遗物共鸣图鉴收集：${state.discoveredSynergies.length} / ${RELIC_SYNERGIES.length}`, 32, 420, 13, '#ffdf6b', 'left', 336);
    const reasonMap: Record<string, string> = {
      boss_enrage: '首领狂暴',
      boss_breach: '首领撞击',
      health_depleted: '防线失守',
      manual_settle: '主动退出',
    };
    const topDefeat = topEntry(state.defeatCauses);
    label(ctx, `主要失败原因：${topDefeat ? `${reasonMap[topDefeat[0]] ?? topDefeat[0]} (${topDefeat[1]} 次)` : '暂无记录'}`, 32, 450, 12, '#ffb0a0', 'left', 336);
    label(ctx, `禅意 ${state.zenRuns} · 私测 ${state.privateRuns} · 练习 ${state.practiceRuns} · 辅助 ${state.assistedRuns} · 主动退出 ${state.manualExits}`, 32, 480, 11.5, '#a8bce6', 'left', 336);
    const legacy = this.getLegacyState();
    if (legacy.totalRuns > 0) {
      label(ctx, `1.1.9 历史（未混入） · ${legacy.totalRuns} 局 · 逆火通关 ${legacy.protocolClears}`, 32, 500, 11, '#a8bce6', 'left', 336);
    }
    label(ctx, '生涯记录仅保存在本机', BOARD_WIDTH / 2, 558, 11.5, '#8fa6d4', 'center', 340);
  }
}

export const wxCareer = new WxCareerManager();
