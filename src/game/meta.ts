import type {
  CubePowerDef,
  CubePowerId,
  EquipAffixDef,
  EquipAffixId,
  EquipDef,
  EquipId,
  HeroDef,
  HeroId,
  JourneyMilestoneId,
  MetaBonuses,
  MetaState,
  ParagonBranchId,
  PerkId,
  SeasonJourneyProgress,
} from './types';
import { getActiveStorageSeasonId, getSeasonState } from './season';

const META_STORAGE_KEY = 'neon_burst_splat_meta_v1';

export const HERO_MAX_LEVEL = 5;
export const EQUIP_MAX_LEVEL = 3;
export const AFFIX_REFORGE_COST = 35;
export const PARAGON_MAX_LEVEL = 100;
export const PARAGON_BRANCH_MAX = 25;

export const HERO_UPGRADE_COSTS = [0, 80, 140, 220, 320] as const;
export const EQUIP_UPGRADE_COSTS = [0, 70, 140] as const;

export interface SeasonThemeDef {
  seasonNumber: number;
  name: string;
  subtitle: string;
  featuredHero: HeroId;
  featuredWeapon: EquipId;
  accentHex: string;
}

export function getSeasonTheme(seasonNumber: number): SeasonThemeDef {
  if (seasonNumber <= 0) {
    return {
      seasonNumber: 0,
      name: '季前序章',
      subtitle: '历史荣誉封存 · S1 电音雷潮即将开启',
      featuredHero: 'abyss_valkyrie',
      featuredWeapon: 'thunderfury_nozzle',
      accentHex: '#c06cff',
    };
  }
  const cycle = (seasonNumber - 1) % 2;
  if (cycle === 0) {
    return {
      seasonNumber,
      name: '电音雷潮',
      subtitle: 'S1 限定：极光舞姬·薇拉 · 超导雷弧喷枪',
      featuredHero: 'abyss_valkyrie',
      featuredWeapon: 'thunderfury_nozzle',
      accentHex: '#c06cff',
    };
  }
  return {
    seasonNumber,
    name: '熔岩涂鸦',
    subtitle: '赛季限定：炽焰涂鸦王·阿烈 · 热熔高压喷炮',
    featuredHero: 'inferno_reaper',
    featuredWeapon: 'hellfire_cannon',
    accentHex: '#ff5733',
  };
}

export const HERO_DEFS: Record<HeroId, HeroDef> = {
  inkling_ace: {
    id: 'inkling_ace',
    name: '小鱿阿墨',
    title: '涂地新星',
    rarity: 'rare',
    inkHue: 84,
    accentHex: '#c4ff17',
    unlockCost: 0,
    passiveTitle: '百球墨囊',
    passiveDesc: '初始弹珠 +1（Lv.3/Lv.5 再 +1 球，每级基础伤害 +4%）',
  },
  octo_punk: {
    id: 'octo_punk',
    name: '章鱼霓虹',
    title: '暴击潮客',
    rarity: 'epic',
    inkHue: 338,
    accentHex: '#ff2474',
    unlockCost: 150,
    passiveTitle: '霓虹重炮',
    passiveDesc: '暴击率 +9%（每升1级暴击率 +3%，暴击倍率 +0.1×）',
  },
  reef_tech: {
    id: 'reef_tech',
    name: '珊珊工匠',
    title: '超频极客',
    rarity: 'epic',
    inkHue: 174,
    accentHex: '#00e8d4',
    unlockCost: 220,
    passiveTitle: '极速蓄墨',
    passiveDesc: '开局自带 16% 大招能量，充能 +14%（每级能量与充能 +6%）',
  },
  gold_captain: {
    id: 'gold_captain',
    name: '黄金船长',
    title: '铁壁司令',
    rarity: 'legendary',
    inkHue: 50,
    accentHex: '#ffea28',
    unlockCost: 300,
    passiveTitle: '黄金防线',
    passiveDesc: '防线护盾 +1、全伤 +10%（每级伤害 +6%，Lv.3 起刷新 +1）',
  },
  abyss_valkyrie: {
    id: 'abyss_valkyrie',
    name: '极光舞姬 · 薇拉',
    title: '电音领主',
    rarity: 'seasonal',
    seasonTag: '⚡ S1 限定',
    seasonNumber: 1,
    inkHue: 282,
    accentHex: '#c06cff',
    unlockCost: 380,
    passiveTitle: '极光穿透',
    passiveDesc: '穿透 +1、暴击率 +6%（每级全伤 +4%，Lv.4 穿透再 +1）',
    legendaryEffect: '赛季旅程第 IV 阶免费领 · S1 期间喷墨币共鸣 +15%',
  },
  inferno_reaper: {
    id: 'inferno_reaper',
    name: '炽焰涂鸦王 · 阿烈',
    title: '街头破阵王',
    rarity: 'seasonal',
    seasonTag: '🔥 赛季限定',
    seasonNumber: 2,
    inkHue: 14,
    accentHex: '#ff5226',
    unlockCost: 420,
    passiveTitle: '热熔破甲',
    passiveDesc: '首领/精英伤 +12%、充能 +12%（每级首领伤 +5%、全伤 +3%）',
    legendaryEffect: '专克高阶首领护盾与狂暴 · S2 期间喷墨币共鸣 +15%',
  },
};

export const HERO_LIST: HeroDef[] = [
  HERO_DEFS.abyss_valkyrie,
  HERO_DEFS.inferno_reaper,
  HERO_DEFS.inkling_ace,
  HERO_DEFS.octo_punk,
  HERO_DEFS.reef_tech,
  HERO_DEFS.gold_captain,
];

export const EQUIP_DEFS: Record<EquipId, EquipDef> = {
  splat_nozzle: {
    id: 'splat_nozzle',
    slot: 'weapon',
    rarity: 'rare',
    name: '增压宽口喷嘴',
    icon: '🔫',
    unlockCost: 0,
    desc: '开局弹珠 +1（每升1级额外 +1 球）',
  },
  heavy_roller: {
    id: 'heavy_roller',
    slot: 'weapon',
    rarity: 'rare',
    name: '重型滚筒压头',
    icon: '🖌️',
    unlockCost: 100,
    desc: '基础伤害 +12%（每升1级额外 +6% 伤害）',
  },
  dual_squelcher: {
    id: 'dual_squelcher',
    slot: 'weapon',
    rarity: 'epic',
    name: '双枪极速扳机',
    icon: '⚡',
    unlockCost: 160,
    desc: '暴击率 +7%（每升1级暴击 +3%、暴击伤害 +0.08×）',
  },
  thunderfury_nozzle: {
    id: 'thunderfury_nozzle',
    slot: 'weapon',
    rarity: 'seasonal',
    seasonTag: '⚡ S1 限定',
    seasonNumber: 1,
    name: '超导雷弧喷枪',
    icon: '🌩️',
    unlockCost: 260,
    desc: '全伤 +10%、暴击 +5%（每级全伤 +5%、暴击 +2%）',
    legendaryEffect: '专属特效：开局自带 1 层【⚡ 雷霆暴击】· 赛季旅程第 II 阶免费领',
    startingPerk: 'thunder_crit',
  },
  hellfire_cannon: {
    id: 'hellfire_cannon',
    slot: 'weapon',
    rarity: 'seasonal',
    seasonTag: '🔥 赛季限定',
    seasonNumber: 2,
    name: '热熔高压喷炮',
    icon: '🔥',
    unlockCost: 300,
    desc: '开局弹珠 +1、首领伤 +10%（每级首领伤 +5%，Lv.3 弹珠再 +1）',
    legendaryEffect: '专属特效：开局自带 1 层【🔥 等离子灼烧】',
    startingPerk: 'plasma_burn',
  },
  ink_tank_plus: {
    id: 'ink_tank_plus',
    slot: 'charm',
    rarity: 'rare',
    name: '扩容副墨罐',
    icon: '🧪',
    unlockCost: 0,
    desc: '大招充能 +12%、开局能量 +12%（每升1级 +6%）',
  },
  bubbler_badge: {
    id: 'bubbler_badge',
    slot: 'charm',
    rarity: 'epic',
    name: '泡泡防线徽章',
    icon: '🫧',
    unlockCost: 120,
    desc: '肉鸽护盾上限 +1（每升1级额外 +1 词条刷新）',
  },
  golden_egg_charm: {
    id: 'golden_egg_charm',
    slot: 'charm',
    rarity: 'epic',
    name: '黄金鲑鱼卵挂坠',
    icon: '🥚',
    unlockCost: 140,
    desc: '喷墨币收益 +35%、得分 +8%（每级金币 +20%、得分 +5%）',
  },
  soulstone_relic: {
    id: 'soulstone_relic',
    slot: 'charm',
    rarity: 'seasonal',
    seasonTag: '💎 赛季超限',
    seasonNumber: 1,
    name: '霓虹棱镜核心',
    icon: '💎',
    unlockCost: 280,
    desc: '护盾 +1、充能 +10%、金币 +25%（每级充能 +5%、金币 +15%）',
    legendaryEffect: '专属特效：开局自带 1 层【☣️ 酸蚀破甲】· 赛季旅程第 V 阶免费领',
    startingPerk: 'corrosion',
  },
};

export const EQUIP_LIST: EquipDef[] = [
  EQUIP_DEFS.thunderfury_nozzle,
  EQUIP_DEFS.hellfire_cannon,
  EQUIP_DEFS.splat_nozzle,
  EQUIP_DEFS.heavy_roller,
  EQUIP_DEFS.dual_squelcher,
  EQUIP_DEFS.soulstone_relic,
  EQUIP_DEFS.ink_tank_plus,
  EQUIP_DEFS.bubbler_badge,
  EQUIP_DEFS.golden_egg_charm,
];

export const EQUIP_AFFIX_DEFS: Record<EquipAffixId, EquipAffixDef> = {
  affix_dmg_4: { id: 'affix_dmg_4', name: '锋锐涂装', rarity: 'rare', desc: '全伤 +4%' },
  affix_crit_5: { id: 'affix_crit_5', name: '瞄准芯片', rarity: 'rare', desc: '暴击率 +5%' },
  affix_charge_10: { id: 'affix_charge_10', name: '涡轮回流', rarity: 'rare', desc: '超载充能 +10%' },
  affix_dmg_8: { id: 'affix_dmg_8', name: '高压增压', rarity: 'epic', desc: '全伤 +8%' },
  affix_crit_mult: { id: 'affix_crit_mult', name: '致命增幅', rarity: 'epic', desc: '暴击倍率 +0.18×' },
  affix_boss_12: { id: 'affix_boss_12', name: '首领克星', rarity: 'epic', desc: '首领/精英伤 +12%' },
  affix_ball_1: { id: 'affix_ball_1', name: '超限·弹幕扩容', rarity: 'legendary', desc: '开局弹珠 +1、全伤 +5%' },
  affix_coin_25: { id: 'affix_coin_25', name: '超限·爆金芯片', rarity: 'legendary', desc: '喷墨币 +25%、得分 +6%' },
  affix_reroll_1: { id: 'affix_reroll_1', name: '超限·换牌模组', rarity: 'legendary', desc: '词条刷新 +1、充能 +12%' },
};

const AFFIX_POOL: Array<{ id: EquipAffixId; weight: number }> = [
  { id: 'affix_dmg_4', weight: 22 },
  { id: 'affix_crit_5', weight: 20 },
  { id: 'affix_charge_10', weight: 20 },
  { id: 'affix_dmg_8', weight: 11 },
  { id: 'affix_crit_mult', weight: 10 },
  { id: 'affix_boss_12', weight: 9 },
  { id: 'affix_ball_1', weight: 3 },
  { id: 'affix_coin_25', weight: 3 },
  { id: 'affix_reroll_1', weight: 2 },
];

export const CUBE_POWER_DEFS: Record<CubePowerId, CubePowerDef> = {
  cube_chain_spark: {
    id: 'cube_chain_spark',
    slot: 'weapon',
    name: '连击过载插件',
    icon: '⚡',
    unlockCost: 110,
    desc: '每达成 10 连击额外充能 +2% 霓虹超载',
  },
  cube_boss_bane: {
    id: 'cube_boss_bane',
    slot: 'weapon',
    name: '首领破盾插件',
    icon: '🎯',
    unlockCost: 130,
    desc: '对首领与精英方块额外造成 +10% 伤害',
  },
  cube_echo_volley: {
    id: 'cube_echo_volley',
    slot: 'weapon',
    name: '幻影折射插件',
    icon: '🌀',
    unlockCost: 140,
    desc: '每回合首个折射方块额外触发 +1 枚幽灵幻影弹珠',
  },
  cube_greed_ring: {
    id: 'cube_greed_ring',
    slot: 'charm',
    name: '喷墨倍增芯片',
    icon: '🪙',
    unlockCost: 110,
    desc: '单局结算喷墨币收益额外 +25%',
  },
  cube_aegis_pulse: {
    id: 'cube_aegis_pulse',
    slot: 'charm',
    name: '破阵回盾模块',
    icon: '🛡️',
    unlockCost: 140,
    desc: '击败任意波次首领后立即回复 +1 点核心护盾',
  },
  cube_reroll_tome: {
    id: 'cube_reroll_tome',
    slot: 'charm',
    name: '战术刷新芯片',
    icon: '🎲',
    unlockCost: 120,
    desc: '每局肉鸽初始词条刷新次数 +1',
  },
};

export const CUBE_POWER_LIST: CubePowerDef[] = [
  CUBE_POWER_DEFS.cube_chain_spark,
  CUBE_POWER_DEFS.cube_boss_bane,
  CUBE_POWER_DEFS.cube_echo_volley,
  CUBE_POWER_DEFS.cube_greed_ring,
  CUBE_POWER_DEFS.cube_aegis_pulse,
  CUBE_POWER_DEFS.cube_reroll_tome,
];

export interface ParagonBranchDef {
  id: ParagonBranchId;
  name: string;
  icon: string;
  perPointDesc: string;
}

export const PARAGON_BRANCHES: ParagonBranchDef[] = [
  { id: 'offense', name: '火力', icon: '🔥', perPointDesc: '每点全伤 +1%（上限 25）' },
  { id: 'precision', name: '暴击', icon: '🎯', perPointDesc: '每点暴击 +0.4%、暴伤 +0.015×' },
  { id: 'arcane', name: '充能', icon: '⚡', perPointDesc: '每点充能 +1.2%、开局能量 +0.8%' },
  { id: 'fortune', name: '收益', icon: '🪙', perPointDesc: '每点金币 +2.5%、得分 +0.4%' },
];

export interface JourneyMilestoneDef {
  id: JourneyMilestoneId;
  chapter: string;
  title: string;
  requirementText: string;
  rewardText: string;
  rewardCoins: number;
  rewardParagonXp: number;
  unlockHero?: HeroId;
  unlockEquip?: EquipId;
  getProgress: (j: SeasonJourneyProgress) => { current: number; target: number };
}

export const JOURNEY_MILESTONES: JourneyMilestoneDef[] = [
  {
    id: 'j_first_run',
    chapter: '第 I 阶',
    title: '初入霓虹',
    requirementText: '本赛季完成 1 局任意模式',
    rewardText: '🪙 120 喷墨币 + ⚡ 180 超频经验',
    rewardCoins: 120,
    rewardParagonXp: 180,
    getProgress: (j) => ({ current: Math.min(1, j.runsPlayed), target: 1 }),
  },
  {
    id: 'j_boss_slayer',
    chapter: '第 II 阶',
    title: '电音破阵',
    requirementText: '单局抵达第 5 波（迎战首个首领）',
    rewardText: '🌩️ 免费解锁 S1 限定【超导雷弧喷枪】（已拥有返 260 币）',
    rewardCoins: 0,
    rewardParagonXp: 240,
    unlockEquip: 'thunderfury_nozzle',
    getProgress: (j) => ({ current: Math.min(5, j.maxWave), target: 5 }),
  },
  {
    id: 'j_combo_master',
    chapter: '第 III 阶',
    title: '连击节奏王',
    requirementText: '单局达成 25 连击（或累计击碎 60 个目标）',
    rewardText: '🪙 200 喷墨币 + ⚡ 320 超频经验',
    rewardCoins: 200,
    rewardParagonXp: 320,
    getProgress: (j) =>
      j.maxCombo >= 25
        ? { current: 25, target: 25 }
        : j.totalKills >= 60
          ? { current: 60, target: 60 }
          : { current: Math.min(25, j.maxCombo), target: 25 },
  },
  {
    id: 'j_wave_10',
    chapter: '第 IV 阶',
    title: '街头霸主',
    requirementText: '单局抵达第 10 波（或本赛季累计完成 5 局）',
    rewardText: '🦸 免费解锁 S1 限定【极光舞姬·薇拉】（已拥有返 380 币）',
    rewardCoins: 0,
    rewardParagonXp: 420,
    unlockHero: 'abyss_valkyrie',
    getProgress: (j) =>
      j.runsPlayed >= 5
        ? { current: 10, target: 10 }
        : { current: Math.min(10, j.maxWave), target: 10 },
  },
  {
    id: 'j_campaign_clear',
    chapter: '第 V 阶',
    title: '涂地传奇',
    requirementText: '肉鸽模式通关第 15 波',
    rewardText: '💎 免费解锁【霓虹棱镜核心】+ 🪙 300 币 + ⚡ 550 超频经验',
    rewardCoins: 300,
    rewardParagonXp: 550,
    unlockEquip: 'soulstone_relic',
    getProgress: (j) => ({ current: Math.min(1, j.victories), target: 1 }),
  },
];

export function paragonXpForNextLevel(level: number): number {
  return 180 + Math.max(0, Math.floor(level)) * 55;
}

export function getSpentParagonPoints(state: MetaState): number {
  const p = state.paragon.points;
  return p.offense + p.precision + p.arcane + p.fortune;
}

export function getUnspentParagonPoints(state: MetaState): number {
  return Math.max(0, state.paragon.level - getSpentParagonPoints(state));
}

export function createEmptyJourney(seasonId: string = getActiveStorageSeasonId()): SeasonJourneyProgress {
  return {
    seasonId,
    runsPlayed: 0,
    maxWave: 0,
    maxCombo: 0,
    totalKills: 0,
    victories: 0,
    claimed: [],
  };
}

export function createDefaultMetaState(): MetaState {
  return {
    inkCoins: 120,
    selectedHero: 'inkling_ace',
    heroLevels: {
      inkling_ace: 1,
      octo_punk: 0,
      reef_tech: 0,
      gold_captain: 0,
      abyss_valkyrie: 0,
      inferno_reaper: 0,
    },
    equippedWeapon: 'splat_nozzle',
    equippedCharm: 'ink_tank_plus',
    equipLevels: {
      splat_nozzle: 1,
      heavy_roller: 0,
      dual_squelcher: 0,
      thunderfury_nozzle: 0,
      hellfire_cannon: 0,
      ink_tank_plus: 1,
      bubbler_badge: 0,
      golden_egg_charm: 0,
      soulstone_relic: 0,
    },
    equipAffixes: {},
    cubeUnlocked: [],
    cubeWeaponPower: null,
    cubeCharmPower: null,
    paragon: {
      level: 0,
      xp: 0,
      points: {
        offense: 0,
        precision: 0,
        arcane: 0,
        fortune: 0,
      },
    },
    journey: createEmptyJourney(),
  };
}

export function loadMetaState(): MetaState {
  const def = createDefaultMetaState();
  const activeSeasonId = getActiveStorageSeasonId();
  try {
    if (typeof localStorage === 'undefined') return def;
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<MetaState>;

    const heroLevels: Record<HeroId, number> = { ...def.heroLevels };
    if (parsed.heroLevels) {
      for (const h of HERO_LIST) {
        const lvl = Number(parsed.heroLevels[h.id]);
        if (Number.isFinite(lvl) && lvl >= 0) {
          heroLevels[h.id] = Math.min(HERO_MAX_LEVEL, Math.floor(lvl));
        }
      }
    }
    if (heroLevels.inkling_ace < 1) heroLevels.inkling_ace = 1;

    const equipLevels: Record<EquipId, number> = { ...def.equipLevels };
    if (parsed.equipLevels) {
      for (const eq of EQUIP_LIST) {
        const lvl = Number(parsed.equipLevels[eq.id]);
        if (Number.isFinite(lvl) && lvl >= 0) {
          equipLevels[eq.id] = Math.min(EQUIP_MAX_LEVEL, Math.floor(lvl));
        }
      }
    }
    if (equipLevels.splat_nozzle < 1) equipLevels.splat_nozzle = 1;
    if (equipLevels.ink_tank_plus < 1) equipLevels.ink_tank_plus = 1;

    const equipAffixes: Partial<Record<EquipId, EquipAffixId>> = {};
    if (parsed.equipAffixes && typeof parsed.equipAffixes === 'object') {
      for (const eq of EQUIP_LIST) {
        const af = parsed.equipAffixes[eq.id];
        if (af && af in EQUIP_AFFIX_DEFS && equipLevels[eq.id] > 0) {
          equipAffixes[eq.id] = af;
        }
      }
    }

    const cubeUnlocked: CubePowerId[] = [];
    if (Array.isArray(parsed.cubeUnlocked)) {
      for (const id of parsed.cubeUnlocked) {
        if (id in CUBE_POWER_DEFS && !cubeUnlocked.includes(id)) {
          cubeUnlocked.push(id);
        }
      }
    }

    const cubeWeaponPower =
      parsed.cubeWeaponPower &&
      parsed.cubeWeaponPower in CUBE_POWER_DEFS &&
      CUBE_POWER_DEFS[parsed.cubeWeaponPower].slot === 'weapon' &&
      cubeUnlocked.includes(parsed.cubeWeaponPower)
        ? parsed.cubeWeaponPower
        : null;

    const cubeCharmPower =
      parsed.cubeCharmPower &&
      parsed.cubeCharmPower in CUBE_POWER_DEFS &&
      CUBE_POWER_DEFS[parsed.cubeCharmPower].slot === 'charm' &&
      cubeUnlocked.includes(parsed.cubeCharmPower)
        ? parsed.cubeCharmPower
        : null;

    const rawParagon = parsed.paragon;
    const pLevel =
      rawParagon && Number.isFinite(rawParagon.level) && rawParagon.level >= 0
        ? Math.min(PARAGON_MAX_LEVEL, Math.floor(rawParagon.level))
        : 0;
    const pXp =
      rawParagon && Number.isFinite(rawParagon.xp) && rawParagon.xp >= 0
        ? Math.floor(rawParagon.xp)
        : 0;
    const rawPts = rawParagon?.points;
    const points: Record<ParagonBranchId, number> = {
      offense: Math.max(0, Math.min(PARAGON_BRANCH_MAX, Math.floor(rawPts?.offense ?? 0))),
      precision: Math.max(0, Math.min(PARAGON_BRANCH_MAX, Math.floor(rawPts?.precision ?? 0))),
      arcane: Math.max(0, Math.min(PARAGON_BRANCH_MAX, Math.floor(rawPts?.arcane ?? 0))),
      fortune: Math.max(0, Math.min(PARAGON_BRANCH_MAX, Math.floor(rawPts?.fortune ?? 0))),
    };
    if (points.offense + points.precision + points.arcane + points.fortune > pLevel) {
      points.offense = 0;
      points.precision = 0;
      points.arcane = 0;
      points.fortune = 0;
    }

    let journey = createEmptyJourney(activeSeasonId);
    if (parsed.journey && parsed.journey.seasonId === activeSeasonId) {
      const validIds = new Set(JOURNEY_MILESTONES.map((m) => m.id));
      journey = {
        seasonId: activeSeasonId,
        runsPlayed: Math.max(0, Math.floor(parsed.journey.runsPlayed ?? 0)),
        maxWave: Math.max(0, Math.floor(parsed.journey.maxWave ?? 0)),
        maxCombo: Math.max(0, Math.floor(parsed.journey.maxCombo ?? 0)),
        totalKills: Math.max(0, Math.floor(parsed.journey.totalKills ?? 0)),
        victories: Math.max(0, Math.floor(parsed.journey.victories ?? 0)),
        claimed: Array.isArray(parsed.journey.claimed)
          ? parsed.journey.claimed.filter((id): id is JourneyMilestoneId => validIds.has(id))
          : [],
      };
    }

    const selectedHero =
      parsed.selectedHero &&
      parsed.selectedHero in HERO_DEFS &&
      heroLevels[parsed.selectedHero] > 0
        ? parsed.selectedHero
        : 'inkling_ace';

    const equippedWeapon =
      parsed.equippedWeapon &&
      parsed.equippedWeapon in EQUIP_DEFS &&
      EQUIP_DEFS[parsed.equippedWeapon].slot === 'weapon' &&
      equipLevels[parsed.equippedWeapon] > 0
        ? parsed.equippedWeapon
        : 'splat_nozzle';

    const equippedCharm =
      parsed.equippedCharm &&
      parsed.equippedCharm in EQUIP_DEFS &&
      EQUIP_DEFS[parsed.equippedCharm].slot === 'charm' &&
      equipLevels[parsed.equippedCharm] > 0
        ? parsed.equippedCharm
        : 'ink_tank_plus';

    return {
      inkCoins:
        typeof parsed.inkCoins === 'number' && Number.isFinite(parsed.inkCoins) && parsed.inkCoins >= 0
          ? Math.floor(parsed.inkCoins)
          : def.inkCoins,
      selectedHero,
      heroLevels,
      equippedWeapon,
      equippedCharm,
      equipLevels,
      equipAffixes,
      cubeUnlocked,
      cubeWeaponPower,
      cubeCharmPower,
      paragon: {
        level: pLevel,
        xp: pXp,
        points,
      },
      journey,
    };
  } catch {
    return def;
  }
}

export function saveMetaState(state: MetaState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getHeroActionCost(state: MetaState, id: HeroId): number | null {
  const lvl = state.heroLevels[id] ?? 0;
  if (lvl === 0) return HERO_DEFS[id].unlockCost;
  if (lvl >= HERO_MAX_LEVEL) return null;
  return HERO_UPGRADE_COSTS[lvl] ?? null;
}

export function getEquipActionCost(state: MetaState, id: EquipId): number | null {
  const lvl = state.equipLevels[id] ?? 0;
  if (lvl === 0) return EQUIP_DEFS[id].unlockCost;
  if (lvl >= EQUIP_MAX_LEVEL) return null;
  return EQUIP_UPGRADE_COSTS[lvl] ?? null;
}

export function rollEquipmentAffix(
  currentAffix?: EquipAffixId,
  rng: () => number = Math.random,
): EquipAffixId {
  const candidates = AFFIX_POOL.filter((item) => item.id !== currentAffix);
  const totalWeight = candidates.reduce((sum, item) => sum + item.weight, 0);
  let cursor = rng() * totalWeight;
  for (const item of candidates) {
    cursor -= item.weight;
    if (cursor <= 0) {
      return item.id;
    }
  }
  return candidates[0]?.id ?? 'affix_dmg_4';
}

export function grantParagonXp(state: MetaState, amount: number): number {
  const gain = Math.max(0, Math.floor(amount));
  if (gain <= 0) return 0;
  let levelsGained = 0;
  state.paragon.xp += gain;
  while (state.paragon.level < PARAGON_MAX_LEVEL) {
    const need = paragonXpForNextLevel(state.paragon.level);
    if (state.paragon.xp < need) break;
    state.paragon.xp -= need;
    state.paragon.level += 1;
    levelsGained += 1;
  }
  if (state.paragon.level >= PARAGON_MAX_LEVEL) {
    state.paragon.xp = 0;
  }
  return levelsGained;
}

export function isMilestoneCompleted(
  state: MetaState,
  milestoneId: JourneyMilestoneId,
): boolean {
  const def = JOURNEY_MILESTONES.find((m) => m.id === milestoneId);
  if (!def) return false;
  const prog = def.getProgress(state.journey);
  return prog.current >= prog.target;
}

export function isMilestoneClaimable(
  state: MetaState,
  milestoneId: JourneyMilestoneId,
): boolean {
  return (
    !state.journey.claimed.includes(milestoneId) && isMilestoneCompleted(state, milestoneId)
  );
}

export function countPendingMetaBadges(state: MetaState): number {
  let count = 0;
  for (const m of JOURNEY_MILESTONES) {
    if (isMilestoneClaimable(state, m.id)) count += 1;
  }
  if (getUnspentParagonPoints(state) > 0) {
    count += 1;
  }
  return count;
}

export function computeMetaBonuses(state: MetaState): MetaBonuses {
  const hero = HERO_DEFS[state.selectedHero] ?? HERO_DEFS.inkling_ace;
  const hLvl = Math.max(1, state.heroLevels[hero.id] ?? 1);

  let bonusBalls = 0;
  let damageMult = 1;
  let bossDamageMult = 1;
  let bonusCritChance = 0;
  let bonusCritMult = 0;
  let bonusPierce = 0;
  let startOverdriveCharge = 0;
  let overdriveChargeMult = 1;
  let bonusShield = 0;
  let bonusRerolls = 0;
  let coinMult = 1;
  let scoreBonusMult = 1;
  const startingPerks: PerkId[] = [];

  // 1. Hero passive bonuses (tuned carefully so early waves remain engaging)
  switch (hero.id) {
    case 'inkling_ace':
      bonusBalls += Math.ceil(hLvl / 2); // Lv.1-2: +1, Lv.3-4: +2, Lv.5: +3
      damageMult += (hLvl - 1) * 0.04;
      break;
    case 'octo_punk':
      bonusCritChance += 0.09 + (hLvl - 1) * 0.03;
      bonusCritMult += (hLvl - 1) * 0.1;
      break;
    case 'reef_tech':
      startOverdriveCharge += 16 + (hLvl - 1) * 6;
      overdriveChargeMult += 0.14 + (hLvl - 1) * 0.06;
      break;
    case 'gold_captain':
      bonusShield += 1;
      damageMult += 0.1 + (hLvl - 1) * 0.06;
      if (hLvl >= 3) bonusRerolls += 1;
      break;
    case 'abyss_valkyrie':
      bonusPierce += hLvl >= 4 ? 2 : 1;
      bonusCritChance += 0.06 + (hLvl - 1) * 0.02;
      damageMult += (hLvl - 1) * 0.04;
      break;
    case 'inferno_reaper':
      bossDamageMult += 0.12 + (hLvl - 1) * 0.05;
      overdriveChargeMult += 0.12 + (hLvl - 1) * 0.04;
      damageMult += (hLvl - 1) * 0.03;
      break;
  }

  // 2. Weapon slot bonuses
  const weaponDef = EQUIP_DEFS[state.equippedWeapon] ?? EQUIP_DEFS.splat_nozzle;
  const wLvl = Math.max(1, state.equipLevels[weaponDef.id] ?? 1);
  switch (weaponDef.id) {
    case 'splat_nozzle':
      bonusBalls += wLvl; // Lv.1 = +1, Lv.2 = +2, Lv.3 = +3
      break;
    case 'heavy_roller':
      damageMult += 0.12 + (wLvl - 1) * 0.06;
      break;
    case 'dual_squelcher':
      bonusCritChance += 0.07 + (wLvl - 1) * 0.03;
      bonusCritMult += (wLvl - 1) * 0.08;
      break;
    case 'thunderfury_nozzle':
      damageMult += 0.1 + (wLvl - 1) * 0.05;
      bonusCritChance += 0.05 + (wLvl - 1) * 0.02;
      break;
    case 'hellfire_cannon':
      bonusBalls += wLvl >= 3 ? 2 : 1;
      bossDamageMult += 0.1 + (wLvl - 1) * 0.05;
      break;
  }
  if (weaponDef.startingPerk) {
    startingPerks.push(weaponDef.startingPerk);
  }

  // 3. Charm slot bonuses
  const charmDef = EQUIP_DEFS[state.equippedCharm] ?? EQUIP_DEFS.ink_tank_plus;
  const cLvl = Math.max(1, state.equipLevels[charmDef.id] ?? 1);
  switch (charmDef.id) {
    case 'ink_tank_plus':
      overdriveChargeMult += 0.12 + (cLvl - 1) * 0.06;
      startOverdriveCharge += 12 + (cLvl - 1) * 6;
      break;
    case 'bubbler_badge':
      bonusShield += 1;
      bonusRerolls += cLvl - 1;
      break;
    case 'golden_egg_charm':
      coinMult += 0.35 + (cLvl - 1) * 0.2;
      scoreBonusMult += 0.08 + (cLvl - 1) * 0.05;
      break;
    case 'soulstone_relic':
      bonusShield += 1;
      overdriveChargeMult += 0.1 + (cLvl - 1) * 0.05;
      coinMult += 0.25 + (cLvl - 1) * 0.15;
      break;
  }
  if (charmDef.startingPerk && !startingPerks.includes(charmDef.startingPerk)) {
    startingPerks.push(charmDef.startingPerk);
  }

  // 4. Diablo Mystic Enchanted Affixes on equipped Weapon & Charm
  const applyAffix = (affixId?: EquipAffixId): void => {
    if (!affixId) return;
    switch (affixId) {
      case 'affix_dmg_4':
        damageMult += 0.04;
        break;
      case 'affix_dmg_8':
        damageMult += 0.08;
        break;
      case 'affix_crit_5':
        bonusCritChance += 0.05;
        break;
      case 'affix_crit_mult':
        bonusCritMult += 0.18;
        break;
      case 'affix_boss_12':
        bossDamageMult += 0.12;
        break;
      case 'affix_charge_10':
        overdriveChargeMult += 0.1;
        break;
      case 'affix_ball_1':
        bonusBalls += 1;
        damageMult += 0.05;
        break;
      case 'affix_coin_25':
        coinMult += 0.25;
        scoreBonusMult += 0.06;
        break;
      case 'affix_reroll_1':
        bonusRerolls += 1;
        overdriveChargeMult += 0.12;
        break;
    }
  };
  applyAffix(state.equipAffixes[weaponDef.id]);
  applyAffix(state.equipAffixes[charmDef.id]);

  // 5. Kanai's Cube Extracted Powers
  const comboChargePulse = state.cubeWeaponPower === 'cube_chain_spark';
  if (state.cubeWeaponPower === 'cube_boss_bane') {
    bossDamageMult += 0.1;
  }
  const echoVolleyBonus = state.cubeWeaponPower === 'cube_echo_volley';

  if (state.cubeCharmPower === 'cube_greed_ring') {
    coinMult += 0.25;
  }
  const bossKillHealShield = state.cubeCharmPower === 'cube_aegis_pulse';
  if (state.cubeCharmPower === 'cube_reroll_tome') {
    bonusRerolls += 1;
  }

  // 6. Paragon Board Points
  const pts = state.paragon.points;
  damageMult += pts.offense * 0.01;
  bonusCritChance += pts.precision * 0.004;
  bonusCritMult += pts.precision * 0.015;
  overdriveChargeMult += pts.arcane * 0.012;
  startOverdriveCharge += pts.arcane * 0.8;
  coinMult += pts.fortune * 0.025;
  scoreBonusMult += pts.fortune * 0.004;

  // 7. Season Resonance (pure Ink Coin farming bonus — keeps leaderboard score fair!)
  const seasonSt = getSeasonState();
  const activeOrNextSeasonNum = seasonSt.writableSeasonId
    ? seasonSt.seasonNumber
    : seasonSt.nextSeasonNumber;
  const seasonResonanceActive =
    hero.seasonNumber === activeOrNextSeasonNum ||
    weaponDef.seasonNumber === activeOrNextSeasonNum ||
    charmDef.seasonNumber === activeOrNextSeasonNum;
  if (seasonResonanceActive) {
    coinMult += 0.15;
  }

  return {
    heroHue: hero.inkHue,
    bonusBalls,
    damageMult,
    bossDamageMult,
    bonusCritChance,
    bonusCritMult,
    bonusPierce,
    startOverdriveCharge: Math.min(60, Math.round(startOverdriveCharge)),
    overdriveChargeMult,
    bonusShield,
    bonusRerolls,
    coinMult,
    scoreBonusMult,
    startingPerks,
    bossKillHealShield,
    comboChargePulse,
    echoVolleyBonus,
    seasonResonanceActive,
  };
}

export function calculateRunInkCoins(
  wave: number,
  score: number,
  crisisTier: number,
  victory: boolean,
  coinMult: number,
): number {
  const base =
    18 +
    Math.max(0, wave - 1) * 11 +
    Math.floor(Math.max(0, score) / 1400) +
    (victory ? 90 * Math.max(1, crisisTier) : 0);
  return Math.max(15, Math.round(base * Math.max(1, coinMult)));
}

export function calculateRunParagonXp(
  wave: number,
  score: number,
  crisisTier: number,
  victory: boolean,
): number {
  const base =
    45 +
    Math.max(0, wave - 1) * 18 +
    Math.floor(Math.max(0, score) / 900) +
    (victory ? 160 * Math.max(1, crisisTier) : 0);
  return Math.max(40, Math.round(base));
}
