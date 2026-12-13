import type {
  BossEventDef,
  CrisisTierConfig,
  PerkDef,
  PerkId,
  PerkRarity,
  StarterCoreDef,
  StarterCoreId,
  SynergyDef,
  SynergyId,
} from './types';

export const CRISIS_TIERS: Record<number, CrisisTierConfig> = {
  1: {
    tier: 1,
    label: '危机 I',
    title: '标准协议',
    scoreMult: 1.0,
    hpMult: 1.0,
    startShield: 3,
    bossTurns: 5,
    eliteChanceBoost: 0,
  },
  2: {
    tier: 2,
    label: '危机 II',
    title: '高能矩阵',
    scoreMult: 1.3,
    hpMult: 1.2,
    startShield: 3,
    bossTurns: 5,
    eliteChanceBoost: 0.08,
  },
  3: {
    tier: 3,
    label: '危机 III',
    title: '极速狂潮',
    scoreMult: 1.65,
    hpMult: 1.45,
    startShield: 3,
    bossTurns: 5,
    eliteChanceBoost: 0.16,
  },
  4: {
    tier: 4,
    label: '危机 IV',
    title: '梦魇协议',
    scoreMult: 2.1,
    hpMult: 1.75,
    startShield: 3,
    bossTurns: 4,
    eliteChanceBoost: 0.24,
  },
  5: {
    tier: 5,
    label: '危机 V',
    title: '深渊奇点',
    scoreMult: 2.8,
    hpMult: 2.15,
    startShield: 2,
    bossTurns: 4,
    eliteChanceBoost: 0.34,
  },
};

export const STARTER_CORES: Record<StarterCoreId, StarterCoreDef> = {
  thunder_core: {
    id: 'thunder_core',
    name: '雷霆超导核',
    icon: '⚡',
    subtitle: '高频连锁电弧',
    ultimateName: '雷霆天罚',
    ultimateDesc: '全屏雷暴打击 + 召唤 3 道纵贯高压激光，下轮火球暴击率 +25%',
    description: '初始携带「暴击雷霆 Lv.1」与「狂暴蓄能 Lv.1」，开局 +1 颗弹珠',
    startingPerks: { thunder_crit: 1, overdrive_surge: 1 },
    bonusBalls: 1,
  },
  phantom_core: {
    id: 'phantom_core',
    name: '幽影穿甲核',
    icon: '👻',
    subtitle: '百球贯通阵地',
    ultimateName: '万影裂空',
    ultimateDesc: '全屏冲击波 + 下轮黄金火球自带 +2 穿透且首弹必裂幻影分身',
    description: '初始携带「穿透幽灵 Lv.1」与「散射双子 Lv.1」，开局 +2 颗弹珠',
    startingPerks: { phase_pierce: 1, twin_volley: 1 },
    bonusBalls: 2,
  },
  fusion_core: {
    id: 'fusion_core',
    name: '聚变重炮核',
    icon: '💣',
    subtitle: '破盾高伤清场',
    ultimateName: '聚变新星',
    ultimateDesc: '1.28× 聚变重创全场 + 引爆场内炸弹并空投 2 枚高爆聚变核弹',
    description: '初始携带「巨力重锤 Lv.1」与「爆裂余波 Lv.1」，单发重击暴力破阵',
    startingPerks: { heavy_impact: 1, shatter_shrapnel: 1 },
    bonusBalls: 0,
  },
};

export const STARTER_CORE_LIST: StarterCoreDef[] = [
  STARTER_CORES.thunder_core,
  STARTER_CORES.phantom_core,
  STARTER_CORES.fusion_core,
];

export const PERK_DEFS: Record<PerkId, PerkDef> = {
  twin_volley: {
    id: 'twin_volley',
    name: '散射双子',
    icon: '💫',
    rarity: 'common',
    description: '每层追加 1 颗侧翼弹球 + 主弹仓 8% 同步斜射齐发',
    maxStacks: 3,
  },
  heavy_impact: {
    id: 'heavy_impact',
    name: '巨力重锤',
    icon: '🔨',
    rarity: 'common',
    description: '所有弹球基础伤害 +1（稳步抬高单发压制力）',
    maxStacks: 5,
  },
  overdrive_surge: {
    id: 'overdrive_surge',
    name: '狂暴蓄能',
    icon: '🔥',
    rarity: 'common',
    description: '超载充能速度 +25%，超载冲击波威力 +0.3×',
    maxStacks: 3,
  },
  thunder_crit: {
    id: 'thunder_crit',
    name: '暴击雷霆',
    icon: '⚡',
    rarity: 'rare',
    description: '每层 +11% 暴击率，暴击 1.75× 伤害并释放连锁电弧',
    maxStacks: 4,
  },
  shatter_shrapnel: {
    id: 'shatter_shrapnel',
    name: '爆裂余波',
    icon: '💥',
    rarity: 'rare',
    description: '击碎怪物时飞溅霓虹破片（50% 弹伤）冲击周围目标',
    maxStacks: 4,
  },
  emp_breaker: {
    id: 'emp_breaker',
    name: '破盾重击',
    icon: '🛡️',
    rarity: 'rare',
    description: '瞬间震碎目标全层护盾并造成 1.4× 破甲伤害，对首领额外 +18%',
    maxStacks: 3,
  },
  corrosion: {
    id: 'corrosion',
    name: '腐蚀烙印',
    icon: '🧪',
    rarity: 'rare',
    description: '命中永久禁疗再生怪，并附加 +18%/层 易伤烙印',
    maxStacks: 3,
  },
  plasma_burn: {
    id: 'plasma_burn',
    name: '炽焰燃烧',
    icon: '☄️',
    rarity: 'rare',
    description: '命中叠加灼烧，回合末造成 6%/层 生命真伤（首领上限 18%）',
    maxStacks: 3,
  },
  phase_pierce: {
    id: 'phase_pierce',
    name: '穿透幽灵',
    icon: '👻',
    rarity: 'epic',
    description: '击碎怪物不反弹继续穿透（每层 +1 穿透，弹速 +8%）',
    maxStacks: 3,
  },
  echo_bounce: {
    id: 'echo_bounce',
    name: '磁吸返场',
    icon: '🧲',
    rarity: 'epic',
    description: '每层 +15% 概率触底返场，返场弹球进化为 +30% 紫焰强化弹',
    maxStacks: 3,
  },
  cryo_lock: {
    id: 'cryo_lock',
    name: '极寒冻结',
    icon: '❄️',
    rarity: 'epic',
    description: '暴击或激光命中的疾行怪将被冻结，下回合只前进 1 格并易伤',
    maxStacks: 1,
  },
  prism_split: {
    id: 'prism_split',
    name: '折光棱镜',
    icon: '💎',
    rarity: 'epic',
    description: '主弹球首次撞击墙壁或斜坡时 24%/45% 概率裂变出幻影分身球',
    maxStacks: 2,
  },
  combo_overclock: {
    id: 'combo_overclock',
    name: '蓄能连击',
    icon: '🛰️',
    rarity: 'epic',
    description: '单轮每满 34/24 连击，自动发射一道贯穿最高血量目标的支援激光',
    maxStacks: 2,
  },
  glass_cannon: {
    id: 'glass_cannon',
    name: '玻璃大炮',
    icon: '🩸',
    rarity: 'cursed',
    description: '双刃剑遗物：最终伤害 ×1.65，但核心护盾上限 -1（最低保底 1）',
    maxStacks: 1,
  },
  blood_overdrive: {
    id: 'blood_overdrive',
    name: '狂热献祭',
    icon: '🩸',
    rarity: 'cursed',
    description: '双刃剑遗物：每回合自动 +25% 超载，改为击破精英掉落 +1 弹珠',
    maxStacks: 1,
  },
  chaotic_split: {
    id: 'chaotic_split',
    name: '超频分裂',
    icon: '🩸',
    rarity: 'cursed',
    description: '双刃剑遗物：每轮弹珠总量 +35%，附带 ±6° 狂乱散射角',
    maxStacks: 1,
  },
};

export const SYNERGY_DEFS: Record<SynergyId, SynergyDef> = {
  thermal_shock: {
    id: 'thermal_shock', name: '冰火崩裂', icon: '❄️',
    description: '叠满 3 层灼烧引发冰爆，冻结疾行怪并溅射周围。每个目标每轮一次',
    keyPerk: 'cryo_lock', supportPerks: ['plasma_burn'], minTotalStacks: 2,
  },
  arc_corrosion: {
    id: 'arc_corrosion', name: '电蚀连锁', icon: '⚡',
    description: '电弧传播腐蚀，暴击已腐蚀的目标引发放电，削去最大生命的 20%（首领 6%），每个目标每轮一次',
    keyPerk: 'corrosion', supportPerks: ['thunder_crit'], minTotalStacks: 2,
  },
  storm_matrix: {
    id: 'storm_matrix',
    name: '雷暴矩阵',
    icon: '🌩️',
    description: '暴击追加一次跳电并回能，电弧末端折返首个目标',
    keyPerk: 'thunder_crit',
    supportPerks: ['overdrive_surge', 'cryo_lock', 'combo_overclock'],
    minTotalStacks: 3,
  },
  phantom_swarm: {
    id: 'phantom_swarm',
    name: '幻影洪流',
    icon: '🌌',
    description: '分身继承全额弹伤，主球穿透击杀时向最近敌人发射追击分身',
    keyPerk: 'phase_pierce',
    supportPerks: ['twin_volley', 'prism_split', 'chaotic_split'],
    minTotalStacks: 3,
  },
  fusion_inferno: {
    id: 'fusion_inferno',
    name: '聚变炼狱',
    icon: '🌋',
    description: '击碎燃烧目标必定爆破，破片传火，燃烧增伤 50%',
    keyPerk: 'heavy_impact',
    supportPerks: ['shatter_shrapnel', 'plasma_burn', 'glass_cannon'],
    minTotalStacks: 3,
  },
  tactical_breacher: {
    id: 'tactical_breacher',
    name: '战术破甲',
    icon: '🎯',
    description: '破盾使目标易伤 40% 并回能，每轮首次破盾夺取 1 点护盾',
    keyPerk: 'emp_breaker',
    supportPerks: ['corrosion', 'echo_bounce', 'blood_overdrive'],
    minTotalStacks: 2,
  },
};

export const SYNERGY_LIST: SynergyDef[] = [
  SYNERGY_DEFS.storm_matrix,
  SYNERGY_DEFS.phantom_swarm,
  SYNERGY_DEFS.fusion_inferno,
  SYNERGY_DEFS.tactical_breacher,
  SYNERGY_DEFS.thermal_shock,
  SYNERGY_DEFS.arc_corrosion,
];

export const BOSS_EVENTS: BossEventDef[] = [
  {
    id: 'nano_repair',
    name: '纳米维修站',
    icon: '🛠️',
    description: '修复 1 点生命与 2 点护盾，溢盾转为 45% 超载，刷新 +1',
  },
  {
    id: 'core_expand',
    name: '弹仓核心扩容',
    icon: '🔮',
    description: '永久 +5 颗弹珠，并额外获得「巨力重锤 Lv.+1」',
  },
  {
    id: 'abyss_bargain',
    name: '深渊能量交易',
    icon: '🩸',
    description: '献出 1 点生命（最低保留 1），获得高阶词条并蓄满超载',
  },
];

export const ABYSS_TRIALS = [
  { id: 'hunt', goal: '击杀 3 敌' },
  { id: 'combo', goal: '达成 18 连击' },
  { id: 'elite', goal: '清除精英' },
] as const;

export function abyssTrial(wave: number) {
  return ABYSS_TRIALS[Math.floor(Math.max(0, wave - 16) / 5) % ABYSS_TRIALS.length]!;
}

// Reuse the three supply slots. A new choice replaces the previous stance.
export const ABYSS_POWERS: BossEventDef[] = [
  { id: 'nano_repair', name: '反击壁垒', icon: '🛡️',
    description: '立即修复 1 生命并充满护盾。每轮 15 连击回 1 盾，护盾受击后蓄满超载' },
  { id: 'core_expand', name: '轨道齐射', icon: '🔮',
    description: '每轮第 12、24、36 连击锁定血量最高目标，贯穿整列，造成目标最大生命 6% 的伤害' },
  { id: 'abyss_bargain', name: '燃血引擎', icon: '🩸',
    description: '献出 1 生命（最低留 1）。每波蓄满超载，黄金弹必定暴击，护盾无法回复' },
];

const ALL_PERK_IDS: PerkId[] = Object.keys(PERK_DEFS) as PerkId[];

const RARITY_WEIGHT: Record<PerkRarity, number> = {
  common: 44,
  rare: 36,
  epic: 22,
  cursed: 15,
};

export interface PerkStats {
  baseDamageBonus: number;
  twinSideBalls: number;
  twinRatio: number;
  critChance: number;
  lightningJumps: number;
  pierceCount: number;
  speedMultiplier: number;
  shrapnelCount: number;
  overdriveGainMult: number;
  overdriveDamageMult: number;
  echoChance: number;
  empBonusMult: number;
  bossDamageBonus: number;
  corrosionBonusPerStack: number;
  hasCryoLock: boolean;
  prismSplitChance: number;
  burnStacksPerHit: number;
  comboLaserThreshold: number;
  damageMultiplier: number;
  shieldCapPenalty: number;
  autoOverdrivePerTurn: number;
  suppressFreeAddBall: boolean;
  ballCountMultiplier: number;
  jitterRad: number;
  activeSynergies: SynergyId[];
  hasStormMatrix: boolean;
  hasPhantomSwarm: boolean;
  hasFusionInferno: boolean;
  hasTacticalBreacher: boolean;
  thermalShock: boolean;
  arcCorrosion: boolean;
}

export interface StageInfo {
  chapter: number;
  name: string;
  mult: number;
}

/** Smoother stepped progression with intra-stage ramp so difficulty rises without harsh cliffs. */
export function getStageInfo(wave: number): StageInfo {
  if (wave <= 5) {
    return { chapter: 1, name: '阶段 I · 霓虹初醒', mult: 1.0 + (wave - 1) * 0.09 };
  }
  if (wave <= 10) {
    return { chapter: 2, name: '阶段 II · 装甲矩阵', mult: 1.55 + (wave - 6) * 0.14 };
  }
  if (wave <= 15) {
    return { chapter: 3, name: '阶段 III · 极速坍缩', mult: 2.35 + (wave - 11) * 0.18 };
  }
  return {
    chapter: 4,
    name: '阶段 IV · 深渊超频',
    // Base HP already grows with wave and ammo. Keep additional pressure sublinear.
    mult: 3.45 + 1.15 * Math.log1p(Math.max(0, wave - 16) / 10),
  };
}

export function getCrisisTierConfig(tier: number): CrisisTierConfig {
  const clamped = Math.max(1, Math.min(5, Math.floor(tier || 1)));
  return CRISIS_TIERS[clamped] ?? CRISIS_TIERS[1]!;
}

export function createEmptyPerks(): Record<PerkId, number> {
  return {
    twin_volley: 0,
    thunder_crit: 0,
    phase_pierce: 0,
    heavy_impact: 0,
    shatter_shrapnel: 0,
    overdrive_surge: 0,
    echo_bounce: 0,
    emp_breaker: 0,
    corrosion: 0,
    cryo_lock: 0,
    prism_split: 0,
    plasma_burn: 0,
    combo_overclock: 0,
    glass_cannon: 0,
    blood_overdrive: 0,
    chaotic_split: 0,
  };
}

export function computeActiveSynergies(perks: Record<PerkId, number>): SynergyId[] {
  const active: SynergyId[] = [];
  for (const syn of SYNERGY_LIST) {
    const keyStacks = perks[syn.keyPerk] ?? 0;
    if (keyStacks <= 0) continue;
    let supportTotal = 0;
    for (const sp of syn.supportPerks) {
      supportTotal += perks[sp] ?? 0;
    }
    if (supportTotal > 0 && keyStacks + supportTotal >= syn.minTotalStacks) {
      active.push(syn.id);
    }
  }
  return active;
}

/** Returns the synergy that picking `candidateId` would immediately awaken (if not yet active). */
export function getSynergyHintForPerk(
  current: Record<PerkId, number>,
  candidateId: PerkId,
): SynergyDef | null {
  const before = new Set(computeActiveSynergies(current));
  const def = PERK_DEFS[candidateId];
  const simulated = {
    ...current,
    [candidateId]: Math.min(def.maxStacks, (current[candidateId] ?? 0) + 1),
  };
  const after = computeActiveSynergies(simulated);
  for (const id of after) {
    if (!before.has(id)) {
      return SYNERGY_DEFS[id];
    }
  }
  return null;
}

function pickWeightedUnique(
  candidates: PerkDef[],
  count: number,
  rng: () => number,
  current?: Record<PerkId, number>,
): PerkDef[] {
  const pool = [...candidates];
  const picked: PerkDef[] = [];

  while (picked.length < count && pool.length > 0) {
    let totalWeight = 0;
    const weights = pool.map((def) => {
      let w = RARITY_WEIGHT[def.rarity] ?? 20;
      // Gently boost perks that advance or unlock a build synergy for fun build-crafting!
      if (current && getSynergyHintForPerk(current, def.id)) {
        w *= 1.65;
      }
      totalWeight += w;
      return w;
    });
    let roll = rng() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i]!;
      if (roll <= 0) {
        chosenIdx = i;
        break;
      }
    }
    picked.push(pool.splice(chosenIdx, 1)[0]!);
  }
  return picked;
}

export function rollPerkChoices(
  current: Record<PerkId, number>,
  count = 3,
  rng: () => number = Math.random,
  excludeIds?: ReadonlySet<PerkId>,
): PerkDef[] {
  if (count <= 0) {
    return [];
  }

  const belowMax: PerkDef[] = [];
  const belowMaxExcluded: PerkDef[] = [];


  for (const id of ALL_PERK_IDS) {
    const def = PERK_DEFS[id];
    const stacks = current[id] ?? 0;
    if (stacks < def.maxStacks) {
      if (excludeIds?.has(id)) {
        belowMaxExcluded.push(def);
      } else {
        belowMax.push(def);
      }
    }
  }

  // Reserve one slot for a reachable reaction. Other slots stay open to pivots.
  const finishers = belowMax.filter(def => getSynergyHintForPerk(current, def.id));
  const first = pickWeightedUnique(finishers, 1, rng);
  const primary = [...first, ...pickWeightedUnique(
    belowMax.filter(def => def !== first[0]), count - first.length, rng, current,
  )];
  if (primary.length >= count) {
    return primary;
  }
  const secondary = pickWeightedUnique(
    belowMaxExcluded,
    count - primary.length,
    rng,
    current,
  );
  return [...primary, ...secondary];
}

export function computePerkStats(perks: Record<PerkId, number>): PerkStats {
  const stackOf = (id: PerkId): number =>
    Math.max(0, Math.min(PERK_DEFS[id].maxStacks, perks[id] ?? 0));

  const twin = stackOf('twin_volley');
  const thunder = stackOf('thunder_crit');
  const pierce = stackOf('phase_pierce');
  const heavy = stackOf('heavy_impact');
  const shrapnel = stackOf('shatter_shrapnel');
  const surge = stackOf('overdrive_surge');
  const echo = stackOf('echo_bounce');
  const emp = stackOf('emp_breaker');
  const corrosion = stackOf('corrosion');
  const cryo = stackOf('cryo_lock');
  const prism = stackOf('prism_split');
  const burn = stackOf('plasma_burn');
  const overclock = stackOf('combo_overclock');
  const glass = stackOf('glass_cannon');
  const blood = stackOf('blood_overdrive');
  const chaotic = stackOf('chaotic_split');

  const activeSynergies = computeActiveSynergies(perks);
  const hasStormMatrix = activeSynergies.includes('storm_matrix');
  const hasPhantomSwarm = activeSynergies.includes('phantom_swarm');
  const hasFusionInferno = activeSynergies.includes('fusion_inferno');
  const hasTacticalBreacher = activeSynergies.includes('tactical_breacher');

  return {
    baseDamageBonus: heavy,
    twinSideBalls: twin,
    twinRatio: twin * 0.08,
    critChance: Math.min(0.75, thunder * 0.11),
    lightningJumps: (thunder > 0 ? 1 + Math.floor(thunder / 2) : 0) + (hasStormMatrix ? 1 : 0),
    pierceCount: pierce,
    speedMultiplier: 1 + pierce * 0.08 + (hasPhantomSwarm ? 0.06 : 0),
    shrapnelCount: shrapnel > 0 ? shrapnel + 1 : 0,
    overdriveGainMult: 1 + surge * 0.25,
    overdriveDamageMult: 1.45 + surge * 0.3,
    echoChance: Math.min(0.55, echo * 0.15),
    empBonusMult: emp > 0 ? 1.4 + (emp - 1) * 0.35 : 1,
    bossDamageBonus: emp * 0.18,
    corrosionBonusPerStack: corrosion * 0.18,
    hasCryoLock: cryo > 0,
    prismSplitChance: prism === 0 ? 0 : prism === 1 ? 0.24 : 0.45,
    burnStacksPerHit: burn,
    comboLaserThreshold: overclock === 0 ? 0 : overclock === 1 ? 34 : 24,
    damageMultiplier: glass > 0 ? 1.65 : 1,
    shieldCapPenalty: glass,
    autoOverdrivePerTurn: blood * 25,
    suppressFreeAddBall: blood > 0,
    ballCountMultiplier: chaotic > 0 ? 1.35 : 1,
    jitterRad: chaotic > 0 ? (6 * Math.PI) / 180 : 0,
    activeSynergies,
    hasStormMatrix,
    hasPhantomSwarm,
    hasFusionInferno,
    hasTacticalBreacher,
    thermalShock: activeSynergies.includes('thermal_shock'),
    arcCorrosion: activeSynergies.includes('arc_corrosion'),
  };
}

export function summarizeTopPerks(
  perks: Record<PerkId, number>,
  maxItems = 3,
): string {
  const synergies = computeActiveSynergies(perks);
  const synIcons = synergies.slice(0, 1).map((id) => SYNERGY_DEFS[id].icon);
  const ranked = ALL_PERK_IDS
    .map((id) => ({ id, stacks: perks[id] ?? 0, def: PERK_DEFS[id] }))
    .filter((entry) => entry.stacks > 0)
    .sort((a, b) => {
      if (a.def.rarity === 'cursed' && b.def.rarity !== 'cursed') return -1;
      if (b.def.rarity === 'cursed' && a.def.rarity !== 'cursed') return 1;
      return b.stacks - a.stacks;
    });

  const perkIcons = ranked
    .slice(0, Math.max(1, maxItems - synIcons.length))
    .map((entry) => entry.def.icon);

  return [...synIcons, ...perkIcons].join('');
}
