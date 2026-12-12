import { PerkDef, PerkId } from './types';

export const PERK_DEFS: Record<PerkId, PerkDef> = {
  twin_volley: {
    id: 'twin_volley',
    name: '散射双子',
    icon: '💫',
    description: '每层额外发射 2 颗 ±7° 侧翼弹球',
    maxStacks: 3,
  },
  thunder_crit: {
    id: 'thunder_crit',
    name: '暴击雷霆',
    icon: '⚡',
    description: '每层 +14% 暴击率，暴击造成双倍伤害并释放连锁电弧',
    maxStacks: 4,
  },
  phase_pierce: {
    id: 'phase_pierce',
    name: '穿透幽灵',
    icon: '👻',
    description: '击碎砖块后保持速度穿透前进（每层 +1 穿透）',
    maxStacks: 3,
  },
  heavy_impact: {
    id: 'heavy_impact',
    name: '巨力重锤',
    icon: '🔨',
    description: '所有弹球基础伤害 +1',
    maxStacks: 5,
  },
  shatter_shrapnel: {
    id: 'shatter_shrapnel',
    name: '爆裂余波',
    icon: '💥',
    description: '击碎砖块时飞溅 2 枚霓虹破片冲击相邻砖块',
    maxStacks: 4,
  },
  overdrive_surge: {
    id: 'overdrive_surge',
    name: '狂暴蓄能',
    icon: '🔥',
    description: '超载充能 +30%，超载伤害倍率 +0.5×',
    maxStacks: 3,
  },
  echo_bounce: {
    id: 'echo_bounce',
    name: '磁吸返场',
    icon: '🧲',
    description: '每层 +18% 概率触底磁吸反弹一次再次冲锋',
    maxStacks: 3,
  },
};

const ALL_PERK_IDS: PerkId[] = [
  'twin_volley',
  'thunder_crit',
  'phase_pierce',
  'heavy_impact',
  'shatter_shrapnel',
  'overdrive_surge',
  'echo_bounce',
];

export interface PerkStats {
  baseDamageBonus: number;
  twinSideBalls: number;
  critChance: number;
  pierceCount: number;
  shrapnelCount: number;
  overdriveGainMult: number;
  overdriveDamageMult: number;
  echoChance: number;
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
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const clamped = Math.max(0, Math.min(i, j));
    const tmp = items[i]!;
    items[i] = items[clamped]!;
    items[clamped] = tmp;
  }
  return items;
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

  shuffleInPlace(belowMax, rng);
  shuffleInPlace(maxed, rng);

  const combined = [...belowMax, ...maxed];
  return combined.slice(0, Math.min(count, combined.length));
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

  return {
    baseDamageBonus: heavy,
    twinSideBalls: twin * 2,
    critChance: Math.min(0.8, thunder * 0.14),
    pierceCount: pierce,
    shrapnelCount: shrapnel * 2,
    overdriveGainMult: 1 + surge * 0.3,
    overdriveDamageMult: 2 + surge * 0.5,
    echoChance: Math.min(0.65, echo * 0.18),
  };
}
