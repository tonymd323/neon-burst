import type {
  BossEventDef,
  CrisisTierConfig,
  PerkDef,
  PerkId,
  PerkRarity,
  StarterCoreDef,
  StarterCoreId,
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
    hpMult: 1.25,
    startShield: 3,
    bossTurns: 5,
    eliteChanceBoost: 0.08,
  },
  3: {
    tier: 3,
    label: '危机 III',
    title: '极速狂潮',
    scoreMult: 1.65,
    hpMult: 1.55,
    startShield: 3,
    bossTurns: 5,
    eliteChanceBoost: 0.16,
  },
  4: {
    tier: 4,
    label: '危机 IV',
    title: '梦魇协议',
    scoreMult: 2.1,
    hpMult: 1.95,
    startShield: 3,
    bossTurns: 4,
    eliteChanceBoost: 0.24,
  },
  5: {
    tier: 5,
    label: '危机 V',
    title: '深渊奇点',
    scoreMult: 2.8,
    hpMult: 2.5,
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
    description: '初始携带「暴击雷霆 Lv.1」与「狂暴蓄能 Lv.1」，开局 +1 颗弹珠',
    startingPerks: { thunder_crit: 1, overdrive_surge: 1 },
    bonusBalls: 1,
  },
  phantom_core: {
    id: 'phantom_core',
    name: '幽影穿甲核',
    icon: '👻',
    subtitle: '百球贯通阵地',
    description: '初始携带「穿透幽灵 Lv.1」与「散射双子 Lv.1」，开局 +2 颗弹珠',
    startingPerks: { phase_pierce: 1, twin_volley: 1 },
    bonusBalls: 2,
  },
  fusion_core: {
    id: 'fusion_core',
    name: '聚变重炮核',
    icon: '💣',
    subtitle: '破盾高伤清场',
    description: '初始携带「巨力重锤 Lv.1」与「爆裂余波 Lv.1」，单发重击秒破精英',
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
    description: '每层额外发射 2 颗 ±7° 侧翼弹球',
    maxStacks: 3,
  },
  heavy_impact: {
    id: 'heavy_impact',
    name: '巨力重锤',
    icon: '🔨',
    rarity: 'common',
    description: '所有弹球基础伤害 +1',
    maxStacks: 5,
  },
  overdrive_surge: {
    id: 'overdrive_surge',
    name: '狂暴蓄能',
    icon: '🔥',
    rarity: 'common',
    description: '超载充能 +30%，超载伤害倍率 +0.5×',
    maxStacks: 3,
  },
  thunder_crit: {
    id: 'thunder_crit',
    name: '暴击雷霆',
    icon: '⚡',
    rarity: 'rare',
    description: '每层 +14% 暴击率，暴击造成双倍伤害并释放连锁电弧',
    maxStacks: 4,
  },
  shatter_shrapnel: {
    id: 'shatter_shrapnel',
    name: '爆裂余波',
    icon: '💥',
    rarity: 'rare',
    description: '击碎砖块时飞溅 2 枚霓虹破片冲击相邻砖块',
    maxStacks: 4,
  },
  emp_breaker: {
    id: 'emp_breaker',
    name: '破盾重击',
    icon: '🛡️',
    rarity: 'rare',
    description: '击中能量护盾直接震碎全层护盾并造成 1.5× 穿透伤害',
    maxStacks: 3,
  },
  corrosion: {
    id: 'corrosion',
    name: '腐蚀烙印',
    icon: '🧪',
    rarity: 'rare',
    description: '命中附加腐蚀：禁止再生块回血并受到 +25% 易伤',
    maxStacks: 3,
  },
  phase_pierce: {
    id: 'phase_pierce',
    name: '穿透幽灵',
    icon: '👻',
    rarity: 'epic',
    description: '击碎砖块后保持速度穿透前进（每层 +1 穿透）',
    maxStacks: 3,
  },
  echo_bounce: {
    id: 'echo_bounce',
    name: '磁吸返场',
    icon: '🧲',
    rarity: 'epic',
    description: '每层 +18% 概率触底磁吸反弹一次再次冲锋',
    maxStacks: 3,
  },
  cryo_lock: {
    id: 'cryo_lock',
    name: '极寒冻结',
    icon: '❄️',
    rarity: 'epic',
    description: '暴击或激光命中的疾行块将被冻结，下回合只前进 1 格',
    maxStacks: 1,
  },
  glass_cannon: {
    id: 'glass_cannon',
    name: '玻璃大炮',
    icon: '🩸',
    rarity: 'cursed',
    description: '双刃剑遗物：最终伤害 ×2.0，但核心护盾上限 -1（最低 1）',
    maxStacks: 1,
  },
  blood_overdrive: {
    id: 'blood_overdrive',
    name: '狂热献祭',
    icon: '🩸',
    rarity: 'cursed',
    description: '双刃剑遗物：每回合自动 +35% 超载，普通波次改为精英掉落加球',
    maxStacks: 1,
  },
  chaotic_split: {
    id: 'chaotic_split',
    name: '超频分裂',
    icon: '🩸',
    rarity: 'cursed',
    description: '双刃剑遗物：每轮弹珠总量 +40%，附带 ±6° 狂乱散射角',
    maxStacks: 1,
  },
};

export const BOSS_EVENTS: BossEventDef[] = [
  {
    id: 'nano_repair',
    name: '纳米维修站',
    icon: '🛠️',
    description: '回复 2 点核心护盾（满护盾时 +30% 霓虹超载充能）',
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
    description: '消耗 1 点护盾（保底留 1 点），随机获得高阶词条并蓄满 100% 超载',
  },
];

const ALL_PERK_IDS: PerkId[] = Object.keys(PERK_DEFS) as PerkId[];

const RARITY_WEIGHT: Record<PerkRarity, number> = {
  common: 45,
  rare: 35,
  epic: 20,
  cursed: 16,
};

export interface PerkStats {
  baseDamageBonus: number;
  twinSideBalls: number;
  critChance: number;
  pierceCount: number;
  shrapnelCount: number;
  overdriveGainMult: number;
  overdriveDamageMult: number;
  echoChance: number;
  empBonusMult: number;
  corrosionBonusPerStack: number;
  hasCryoLock: boolean;
  damageMultiplier: number;
  shieldCapPenalty: number;
  autoOverdrivePerTurn: number;
  suppressFreeAddBall: boolean;
  ballCountMultiplier: number;
  jitterRad: number;
}

export interface StageInfo {
  chapter: number;
  name: string;
  mult: number;
}

export function getStageInfo(wave: number): StageInfo {
  if (wave <= 5) {
    return { chapter: 1, name: '阶段 I · 霓虹初醒', mult: 1.0 };
  }
  if (wave <= 10) {
    return { chapter: 2, name: '阶段 II · 装甲矩阵', mult: 1.65 };
  }
  if (wave <= 15) {
    return { chapter: 3, name: '阶段 III · 极速坍缩', mult: 2.6 };
  }
  return {
    chapter: 4,
    name: '阶段 IV · 深渊超频',
    mult: 4.0 * Math.pow(1.12, Math.max(0, wave - 16)),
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
    glass_cannon: 0,
    blood_overdrive: 0,
    chaotic_split: 0,
  };
}

function pickWeightedUnique(
  candidates: PerkDef[],
  count: number,
  rng: () => number,
): PerkDef[] {
  const pool = [...candidates];
  const picked: PerkDef[] = [];

  while (picked.length < count && pool.length > 0) {
    let totalWeight = 0;
    for (const def of pool) {
      totalWeight += RARITY_WEIGHT[def.rarity] ?? 20;
    }
    let roll = rng() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      roll -= RARITY_WEIGHT[pool[i]!.rarity] ?? 20;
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
): PerkDef[] {
  if (count <= 0) {
    return [];
  }

  const belowMax: PerkDef[] = [];
  const maxed: PerkDef[] = [];

  for (const id of ALL_PERK_IDS) {
    const def = PERK_DEFS[id];
    const stacks = current[id] ?? 0;
    if (stacks < def.maxStacks) {
      belowMax.push(def);
    } else {
      maxed.push(def);
    }
  }

  const primary = pickWeightedUnique(belowMax, count, rng);
  if (primary.length >= count) {
    return primary;
  }
  const fallback = pickWeightedUnique(maxed, count - primary.length, rng);
  return [...primary, ...fallback];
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
  const glass = stackOf('glass_cannon');
  const blood = stackOf('blood_overdrive');
  const chaotic = stackOf('chaotic_split');

  return {
    baseDamageBonus: heavy,
    twinSideBalls: twin * 2,
    critChance: Math.min(0.8, thunder * 0.14),
    pierceCount: pierce,
    shrapnelCount: shrapnel * 2,
    overdriveGainMult: 1 + surge * 0.3,
    overdriveDamageMult: 2 + surge * 0.5,
    echoChance: Math.min(0.65, echo * 0.18),
    empBonusMult: emp > 0 ? 1.5 + (emp - 1) * 0.5 : 1,
    corrosionBonusPerStack: corrosion * 0.25,
    hasCryoLock: cryo > 0,
    damageMultiplier: glass > 0 ? 2 : 1,
    shieldCapPenalty: glass,
    autoOverdrivePerTurn: blood * 35,
    suppressFreeAddBall: blood > 0,
    ballCountMultiplier: chaotic > 0 ? 1.4 : 1,
    jitterRad: chaotic > 0 ? (6 * Math.PI) / 180 : 0,
  };
}

export function summarizeTopPerks(
  perks: Record<PerkId, number>,
  maxItems = 3,
): string {
  const ranked = ALL_PERK_IDS
    .map((id) => ({ id, stacks: perks[id] ?? 0, def: PERK_DEFS[id] }))
    .filter((entry) => entry.stacks > 0)
    .sort((a, b) => {
      if (a.def.rarity === 'cursed' && b.def.rarity !== 'cursed') return -1;
      if (b.def.rarity === 'cursed' && a.def.rarity !== 'cursed') return 1;
      return b.stacks - a.stacks;
    });

  return ranked
    .slice(0, maxItems)
    .map((entry) => entry.def.icon)
    .join('');
}
