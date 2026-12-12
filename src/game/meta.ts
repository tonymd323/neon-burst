import type {
  EquipDef,
  EquipId,
  HeroDef,
  HeroId,
  MetaBonuses,
  MetaState,
} from './types';

const META_STORAGE_KEY = 'neon_burst_splat_meta_v1';

export const HERO_MAX_LEVEL = 5;
export const EQUIP_MAX_LEVEL = 3;

export const HERO_UPGRADE_COSTS = [0, 80, 140, 220, 320] as const;
export const EQUIP_UPGRADE_COSTS = [0, 70, 140] as const;

export const HERO_DEFS: Record<HeroId, HeroDef> = {
  inkling_ace: {
    id: 'inkling_ace',
    name: '小鱿阿墨',
    title: '涂地新星',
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
    inkHue: 50,
    accentHex: '#ffea28',
    unlockCost: 300,
    passiveTitle: '黄金防线',
    passiveDesc: '防线护盾 +1、全伤 +10%（每级伤害 +6%，Lv.3 起刷新 +1）',
  },
};

export const HERO_LIST: HeroDef[] = [
  HERO_DEFS.inkling_ace,
  HERO_DEFS.octo_punk,
  HERO_DEFS.reef_tech,
  HERO_DEFS.gold_captain,
];

export const EQUIP_DEFS: Record<EquipId, EquipDef> = {
  splat_nozzle: {
    id: 'splat_nozzle',
    slot: 'weapon',
    name: '增压宽口喷嘴',
    icon: '🔫',
    unlockCost: 0,
    desc: '开局弹珠 +1（每升1级额外 +1 球）',
  },
  heavy_roller: {
    id: 'heavy_roller',
    slot: 'weapon',
    name: '重型滚筒压头',
    icon: '🖌️',
    unlockCost: 100,
    desc: '基础伤害 +12%（每升1级额外 +6% 伤害）',
  },
  dual_squelcher: {
    id: 'dual_squelcher',
    slot: 'weapon',
    name: '双枪极速扳机',
    icon: '⚡',
    unlockCost: 160,
    desc: '暴击率 +7%（每升1级暴击 +3%、暴击伤害 +0.08×）',
  },
  ink_tank_plus: {
    id: 'ink_tank_plus',
    slot: 'charm',
    name: '扩容副墨罐',
    icon: '🧪',
    unlockCost: 0,
    desc: '大招充能 +12%、开局能量 +12%（每升1级 +6%）',
  },
  bubbler_badge: {
    id: 'bubbler_badge',
    slot: 'charm',
    name: '泡泡防线徽章',
    icon: '🫧',
    unlockCost: 120,
    desc: '肉鸽护盾上限 +1（每升1级额外 +1 词条刷新）',
  },
  golden_egg_charm: {
    id: 'golden_egg_charm',
    slot: 'charm',
    name: '黄金鲑鱼卵挂坠',
    icon: '🥚',
    unlockCost: 140,
    desc: '喷墨币收益 +35%、得分 +10%（每级金币 +20%、得分 +6%）',
  },
};

export const EQUIP_LIST: EquipDef[] = [
  EQUIP_DEFS.splat_nozzle,
  EQUIP_DEFS.heavy_roller,
  EQUIP_DEFS.dual_squelcher,
  EQUIP_DEFS.ink_tank_plus,
  EQUIP_DEFS.bubbler_badge,
  EQUIP_DEFS.golden_egg_charm,
];

export function createDefaultMetaState(): MetaState {
  return {
    inkCoins: 120,
    selectedHero: 'inkling_ace',
    heroLevels: {
      inkling_ace: 1,
      octo_punk: 0,
      reef_tech: 0,
      gold_captain: 0,
    },
    equippedWeapon: 'splat_nozzle',
    equippedCharm: 'ink_tank_plus',
    equipLevels: {
      splat_nozzle: 1,
      heavy_roller: 0,
      dual_squelcher: 0,
      ink_tank_plus: 1,
      bubbler_badge: 0,
      golden_egg_charm: 0,
    },
  };
}

export function loadMetaState(): MetaState {
  const def = createDefaultMetaState();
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

export function computeMetaBonuses(state: MetaState): MetaBonuses {
  const hero = HERO_DEFS[state.selectedHero] ?? HERO_DEFS.inkling_ace;
  const hLvl = Math.max(1, state.heroLevels[hero.id] ?? 1);

  let bonusBalls = 0;
  let damageMult = 1;
  let bonusCritChance = 0;
  let bonusCritMult = 0;
  let startOverdriveCharge = 0;
  let overdriveChargeMult = 1;
  let bonusShield = 0;
  let bonusRerolls = 0;
  let coinMult = 1;
  let scoreBonusMult = 1;

  // Hero passive bonuses (tuned to feel rewarding without trivializing early waves)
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
  }

  // Weapon slot bonuses
  const wLvl = Math.max(1, state.equipLevels[state.equippedWeapon] ?? 1);
  switch (state.equippedWeapon) {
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
  }

  // Charm slot bonuses
  const cLvl = Math.max(1, state.equipLevels[state.equippedCharm] ?? 1);
  switch (state.equippedCharm) {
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
  }

  return {
    heroHue: hero.inkHue,
    bonusBalls,
    damageMult,
    bonusCritChance,
    bonusCritMult,
    startOverdriveCharge: Math.min(55, startOverdriveCharge),
    overdriveChargeMult,
    bonusShield,
    bonusRerolls,
    coinMult,
    scoreBonusMult,
  };
}

export function calculateRunInkCoins(
  wave: number,
  score: number,
  crisisTier: number,
  victory: boolean,
  coinMult: number,
): number {
  const base = 18 + Math.max(0, wave - 1) * 12 + Math.floor(Math.max(0, score) / 450);
  const victoryBonus = victory ? 75 * Math.max(1, crisisTier) : 0;
  const tierFactor = 1 + Math.max(0, crisisTier - 1) * 0.2;
  return Math.max(15, Math.round((base + victoryBonus) * tierFactor * Math.max(1, coinMult)));
}
