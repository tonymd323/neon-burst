import type {
  BoonChamberInfo,
  BossCurse,
  TrialObjective,
  Tile,
  BossEventDef,
  CircuitRole,
  CrisisTierConfig,
  PerkDef,
  PerkId,
  PerkRarity,
  PerkSchool,
  StarterCoreDef,
  StarterCoreId,
  SynergyDef,
  SynergyId,
  WeaponRemodelDef,
  WeaponRemodelId,
} from './types';

export const SCHOOL_LABELS: Record<PerkSchool, string> = {
  thunder: '⚡雷霆',
  frost: '❄️极霜',
  flame: '🔥炽焰',
  acid: '🧪酸蚀',
  kinetic: '⚙️动能',
  chaos: '🕳️虚空',
};

export const CIRCUIT_ROLE_LABELS: Record<CircuitRole, string> = {
  modifier: '弹道',
  trigger: '触发',
  payload: '效果',
  pact: '🩸 契约',
};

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
    ultimateDesc: '前排雷暴冲击 + 瞄准走廊 3 道纵贯高压激光，下轮火球暴击率 +25%',
    description: '初始携带「暴击雷霆 Lv.1」，开局 +1 颗弹珠',
    startingPerks: { thunder_crit: 1 },
    bonusBalls: 1,
  },
  phantom_core: {
    id: 'phantom_core',
    name: '幽影穿甲核',
    icon: '👻',
    subtitle: '贯通折跃阵地',
    ultimateName: '万影裂空',
    ultimateDesc: '前排冲击 + 3 道无遮挡幽影斩击；下轮领头火球 +2 穿透且首击必裂幻影分身',
    description: '穿透幽灵 1 级，开局多 1 颗球。打中无盾精英/首领会消耗穿透，换取高额穿甲伤害。',
    startingPerks: { phase_pierce: 1 },
    bonusBalls: 1,
  },
  fusion_core: {
    id: 'fusion_core',
    name: '聚变重炮核',
    icon: '💣',
    subtitle: '重击破盾爆破',
    ultimateName: '聚变新星',
    ultimateDesc: '前排聚变冲击 + 瞄准走廊 3×3 破盾重爆，引爆场上炸弹并空投 2 枚炸弹。',
    description: '初始携带「巨力重锤 Lv.1」、开局 +1 颗弹珠与 +15% 初始超载能量',
    startingPerks: { heavy_impact: 1 },
    bonusBalls: 1,
  },
};

export const STARTER_CORE_LIST: StarterCoreDef[] = [
  STARTER_CORES.thunder_core,
  STARTER_CORES.phantom_core,
  STARTER_CORES.fusion_core,
];

export const WEAPON_REMODEL_DEFS: Record<WeaponRemodelId, WeaponRemodelDef> = {
  remodel_scatter_fan: {
    id: 'remodel_scatter_fan',
    name: '扇面散射膛',
    icon: '📐',
    tag: '形态改造 · 广域',
    description: '每轮齐射扩展为 0°/±8.5° 三向扇面且总弹量 +20%，横扫多列并快速叠满连击',
    tradeoff: '代价：单发弹球基础伤害 ×0.76',
  },
  remodel_heavy_slug: {
    id: 'remodel_heavy_slug',
    name: '聚能独头炮',
    icon: '💣',
    tag: '形态改造 · 重炮',
    description: '弹径 +25%、单发伤害 ×1.75、破盾倍率额外 +0.35×，硬撼高护甲首领',
    tradeoff: '代价：发射弹珠总数压缩 35%（最低保留 4 颗）',
  },
  remodel_ricochet_fang: {
    id: 'remodel_ricochet_fang',
    name: '锯齿折返膛',
    icon: '🔩',
    tag: '形态改造 · 反弹',
    description: '弹球经墙壁反弹进入锋刃态：后续命中伤害 +45%、暴击率 +15%',
    tradeoff: '代价：未经过墙壁反弹的直射伤害 ×0.88',
  },
  remodel_pierce_lance: {
    id: 'remodel_pierce_lance',
    name: '贯星狙击管',
    icon: '🎯',
    tag: '形态改造 · 穿甲',
    description: '弹速 +22%、全弹穿透 +1，且每次穿透使后续伤害递增 +18%（上限 +54%）',
    tradeoff: '代价：禁用额外斜向侧翼弹（集中纵深贯穿）',
  },
  remodel_orbit_turret: {
    id: 'remodel_orbit_turret',
    name: '浮游副炮环',
    icon: '🛰️',
    tag: '形态改造 · 浮游',
    description: '每发射 4 颗主弹，底座副炮沿瞄准走廊追加 1 枚同向副弹（70% 伤害）',
    tradeoff: '代价：主弹连射间隔延长 18%',
  },
  remodel_sticky_mine: {
    id: 'remodel_sticky_mine',
    name: '磁暴延时栓',
    icon: '🧲',
    tag: '形态改造 · 爆破',
    description: '主弹命中附着磁暴印记，同目标叠满 4 印记引发 1.75× 弹伤 3×3 爆破（首领上限 3% 生命）',
    tradeoff: '代价：弹速 -10%（每目标每轮至多引爆 2 次）',
  },
  remodel_boomerang_arc: {
    id: 'remodel_boomerang_arc',
    name: '回旋引力轨',
    icon: '🌀',
    tag: '形态改造 · 引力',
    description: '触顶后激活向下引力回旋加速，且从上方背击敌阵时伤害 +38%',
    tradeoff: '代价：触底磁吸返场率上限锁定为 30%',
  },
  remodel_gatling_pulse: {
    id: 'remodel_gatling_pulse',
    name: '超频加特林',
    icon: '⚡',
    tag: '形态改造 · 狂暴',
    description: '射速提升 55% 同轨高速钻孔，且每满 12 连击沿瞄准角追射 1 枚 1.35× 过热弹',
    tradeoff: '代价：主弹单发基础伤害 ×0.92',
  },
};

export const WEAPON_REMODEL_LIST: WeaponRemodelDef[] = Object.values(WEAPON_REMODEL_DEFS);

export function rollWeaponRemodels(
  owned: readonly WeaponRemodelId[],
  count = 3,
  rng: () => number = Math.random,
): WeaponRemodelDef[] {
  const pool = WEAPON_REMODEL_LIST.filter((r) => !owned.includes(r.id));
  const picked: WeaponRemodelDef[] = [];
  while (picked.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]!);
  }
  return picked;
}

export const PERK_DEFS: Record<PerkId, PerkDef> = {
  // === Slot ① Modifiers (弹道塑形) ===
  twin_volley: {
    id: 'twin_volley',
    name: '散射双子',
    icon: '💫',
    rarity: 'common',
    school: 'kinetic',
    role: 'modifier',
    description: '每层追加 1 颗侧翼弹 + 主弹仓 6% 斜射齐发',
    circuitDesc: '【槽① 塑形】侧翼/斜射球命中时触发概率与载荷倍率 +12%',
    maxStacks: 3,
  },
  phase_pierce: {
    id: 'phase_pierce',
    name: '穿透幽灵',
    icon: '👻',
    rarity: 'epic',
    school: 'kinetic',
    role: 'modifier',
    description: '击碎怪物继续穿透（每层 +1 穿透，弹速 +7%）',
    circuitDesc: '【槽① 塑形】完成穿透后的弹球触发回路载荷威力 ×1.35',
    maxStacks: 3,
  },
  echo_bounce: {
    id: 'echo_bounce',
    name: '磁吸返场',
    icon: '🧲',
    rarity: 'epic',
    school: 'thunder',
    role: 'modifier',
    description: '每层 +11% 触底返场（上限 33%），返场弹进化为 +20% 紫焰弹',
    circuitDesc: '【槽① 塑形】返场紫焰弹命中必定强化下游触发器与载荷',
    maxStacks: 3,
  },
  prism_split: {
    id: 'prism_split',
    name: '折光棱镜',
    icon: '💎',
    rarity: 'epic',
    school: 'frost',
    role: 'modifier',
    description: '主弹首次撞墙或斜坡时 22%/40% 概率裂变出幻影分身球',
    circuitDesc: '【槽① 塑形】幻影分身球也可继承并触发槽②➔槽③魔导回路',
    maxStacks: 2,
  },
  gravity_well_shot: {
    id: 'gravity_well_shot',
    name: '引力纠缠弹',
    icon: '🔮',
    rarity: 'rare',
    school: 'kinetic',
    role: 'modifier',
    description: '飞掠首领/精英时产生引力偏转吸附，对其伤害每层 +12%',
    circuitDesc: '【槽① 塑形】命中首领或精英时，下游元素载荷伤害额外 +30%',
    maxStacks: 3,
  },
  hover_nova: {
    id: 'hover_nova',
    name: '浮空脉冲环',
    icon: '🌀',
    rarity: 'epic',
    school: 'flame',
    role: 'modifier',
    description: '主弹每飞行 0.45 秒向邻格释放冲击环（42%/70% 弹伤，每球限 2 次）',
    circuitDesc: '【槽① 塑形】脉冲环命中立即为下游触发器注入强化充能',
    maxStacks: 2,
  },

  // === Slot ② Triggers (触发媒介) ===
  thunder_crit: {
    id: 'thunder_crit',
    name: '暴击雷霆',
    icon: '⚡',
    rarity: 'rare',
    school: 'thunder',
    role: 'trigger',
    description: '每层 +9% 暴击率（1.65× 暴伤），暴击释放 55% 伤连锁电弧',
    circuitDesc: '【槽② 触发】每次暴击命中立即激发槽③元素载荷（带防卡冷却）',
    maxStacks: 4,
  },
  emp_breaker: {
    id: 'emp_breaker',
    name: '破盾重击',
    icon: '🛡️',
    rarity: 'rare',
    school: 'kinetic',
    role: 'trigger',
    description: '震碎全层护盾并造成 1.35× 破甲伤，对首领每层额外 +14%',
    circuitDesc: '【槽② 触发】每次破盾或连续命中首领 5 次激发槽③元素载荷',
    maxStacks: 3,
  },
  overdrive_surge: {
    id: 'overdrive_surge',
    name: '狂暴蓄能',
    icon: '🔥',
    rarity: 'common',
    school: 'flame',
    role: 'trigger',
    description: '超载充能速度 +22%/层，超载冲击波威力 +0.25×/层',
    circuitDesc: '【槽② 触发】黄金球命中或充能达到 25%、50%、75%、100% 时触发连招。每档每轮最多触发一次',
    maxStacks: 3,
  },
  combo_overclock: {
    id: 'combo_overclock',
    name: '蓄能连击',
    icon: '🛰️',
    rarity: 'epic',
    school: 'thunder',
    role: 'trigger',
    description: '每满 36/26 连击自动发射贯穿最高血量目标的支援激光',
    circuitDesc: '【槽② 触发】每满 18/14 连击自动在最高血量目标处引爆槽③载荷',
    maxStacks: 2,
  },
  wall_ricochet_trigger: {
    id: 'wall_ricochet_trigger',
    name: '壁面蓄能器',
    icon: '⚡',
    rarity: 'common',
    school: 'kinetic',
    role: 'trigger',
    description: '弹球撞墙反弹后下次命中伤害 +20%/层，并额外 +1 连击',
    circuitDesc: '【槽② 触发】经历撞墙反弹后的首次命中立即激发槽③载荷',
    maxStacks: 3,
  },
  execute_relay: {
    id: 'execute_relay',
    name: '处决传导阵',
    icon: '🧪',
    rarity: 'rare',
    school: 'acid',
    role: 'trigger',
    description: '击破目标向最近敌人跃迁 60%/层 收割电浆并传播 1 层灼烧/腐蚀',
    circuitDesc: '【槽② 触发】每次击杀都在最近敌人位置激发槽③元素载荷',
    maxStacks: 3,
  },

  // === Slot ③ Payloads (元素载荷) ===
  heavy_impact: {
    id: 'heavy_impact',
    name: '巨力重锤',
    icon: '🔨',
    rarity: 'common',
    school: 'kinetic',
    role: 'payload',
    description: '所有弹球基础伤害 +1（稳步抬高单发破防能力）',
    circuitDesc: '【槽③ 载荷】在目标处降下动能震锤，追加 1.45× 弹伤重击',
    maxStacks: 5,
  },
  shatter_shrapnel: {
    id: 'shatter_shrapnel',
    name: '爆裂余波',
    icon: '💥',
    rarity: 'rare',
    school: 'flame',
    role: 'payload',
    description: '击碎怪物飞溅 2~5 枚霓虹破片（45% 弹伤）冲击邻近目标',
    circuitDesc: '【槽③ 载荷】向周围敌群溅射 2 枚 65% 弹伤的高热破片',
    maxStacks: 4,
  },
  corrosion: {
    id: 'corrosion',
    name: '腐蚀烙印',
    icon: '🧪',
    rarity: 'rare',
    school: 'acid',
    role: 'payload',
    description: '永久禁疗再生怪，并附加 +15%/层 易伤烙印',
    circuitDesc: '【槽③ 载荷】扩散酸蚀雾气（85% 弹伤）并感染目标与邻格易伤',
    maxStacks: 3,
  },
  plasma_burn: {
    id: 'plasma_burn',
    name: '炽焰燃烧',
    icon: '☄️',
    rarity: 'rare',
    school: 'flame',
    role: 'payload',
    description: '命中叠加灼烧，回合末造成 5%/层 真伤（首领上限 10.5%）',
    circuitDesc: '【槽③ 载荷】引发炽焰爆燃（95% 弹伤并立即叠加 2 层灼烧）',
    maxStacks: 3,
  },
  cryo_lock: {
    id: 'cryo_lock',
    name: '极寒冻结',
    icon: '❄️',
    rarity: 'epic',
    school: 'frost',
    role: 'payload',
    description: '暴击或激光冻结疾行怪（下回合只进 1 格且易伤 +18%）',
    circuitDesc: '【槽③ 载荷】爆发极寒脉冲（110% 弹伤），冻结并赋予失温易伤',
    maxStacks: 1,
  },
  frost_nova: {
    id: 'frost_nova',
    name: '极霜新星',
    icon: '❄️',
    rarity: 'rare',
    school: 'frost',
    role: 'payload',
    description: '命中 16%/层 概率在 3×3 范围炸开霜环（55% 弹伤并减速易伤）',
    circuitDesc: '【槽③ 载荷】以目标为中心绽放 3×3 极霜新星（80% 弹伤）',
    maxStacks: 3,
  },
  void_implosion: {
    id: 'void_implosion',
    name: '虚空暗爆',
    icon: '🌌',
    rarity: 'epic',
    school: 'chaos',
    role: 'payload',
    description: '同目标每受击 9/6 次引爆暗能量（2.1× 弹伤，首领上限 3% 生命）',
    circuitDesc: '【槽③ 载荷】撕裂小型奇点震波冲击 3×3 范围（75% 弹伤）',
    maxStacks: 2,
  },

  // === Cursed Chaos Pacts (混沌契约) ===
  glass_cannon: {
    id: 'glass_cannon',
    name: '玻璃大炮',
    icon: '🩸',
    rarity: 'cursed',
    school: 'chaos',
    role: 'pact',
    description: '双刃剑遗物：最终伤害 ×1.48，但核心护盾上限 -1（保底 1）',
    maxStacks: 1,
  },
  blood_overdrive: {
    id: 'blood_overdrive',
    name: '狂热献祭',
    icon: '🩸',
    rarity: 'cursed',
    school: 'chaos',
    role: 'pact',
    description: '双刃剑遗物：每回合自动 +22% 超载，不再刷 +1球，击破精英掉 +1 球',
    maxStacks: 1,
  },
  chaotic_split: {
    id: 'chaotic_split',
    name: '超频分裂',
    icon: '🩸',
    rarity: 'cursed',
    school: 'chaos',
    role: 'pact',
    description: '双刃剑遗物：每轮弹珠总量 +25%，主弹分化为 0°/±3.5° 固定三轨弹束',
    maxStacks: 1,
  },
};

export const SYNERGY_DEFS: Record<SynergyId, SynergyDef> = {
  storm_matrix: {
    id: 'storm_matrix',
    name: '雷暴矩阵',
    icon: '🌩️',
    description: '暴击追加 1 次电弧跳电并回能 2%，电弧末端折返打击首个目标（需核心+协同各≥2共4层）',
    keyPerk: 'thunder_crit',
    supportPerks: ['overdrive_surge', 'combo_overclock', 'wall_ricochet_trigger'],
    minKeyStacks: 2,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['thunder', 'kinetic'],
  },
  phantom_swarm: {
    id: 'phantom_swarm',
    name: '幻影洪流',
    icon: '🌌',
    description: '分身继承全额弹伤，主球穿透击杀时向最近敌人射出追击分身（需共4层）',
    keyPerk: 'phase_pierce',
    supportPerks: ['twin_volley', 'prism_split', 'hover_nova'],
    minKeyStacks: 2,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['kinetic', 'frost'],
  },
  fusion_inferno: {
    id: 'fusion_inferno',
    name: '聚变炼狱',
    icon: '🌋',
    description: '击碎燃烧目标引发微爆，破片传火且燃烧灼烧伤害 +45%（需共4层）',
    keyPerk: 'heavy_impact',
    supportPerks: ['shatter_shrapnel', 'plasma_burn'],
    minKeyStacks: 2,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['kinetic', 'flame'],
  },
  tactical_breacher: {
    id: 'tactical_breacher',
    name: '战术破甲',
    icon: '🎯',
    description: '破盾后目标易伤 +38% 并回能 10%；每轮首领周期首次破盾可夺取 +1 护盾（需共4层）',
    keyPerk: 'emp_breaker',
    supportPerks: ['corrosion', 'echo_bounce', 'gravity_well_shot'],
    minKeyStacks: 2,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['kinetic', 'acid'],
  },
  thermal_shock: {
    id: 'thermal_shock',
    name: '冰火崩裂',
    icon: '❄️',
    description: '叠满 3 层灼烧引发剧烈冰爆（普通 18% / 首领 4% 最大生命）并溅射冻结（需冻结+炽焰共4层）',
    keyPerk: 'cryo_lock',
    supportPerks: ['plasma_burn', 'hover_nova'],
    minKeyStacks: 1,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['frost', 'flame'],
  },
  arc_corrosion: {
    id: 'arc_corrosion',
    name: '电蚀连锁',
    icon: '⚡',
    description: '暴击已腐蚀目标引发高压电蚀，额外削去 15%（首领 3.5%）最大生命（每轮每目标1次，需共4层）',
    keyPerk: 'corrosion',
    supportPerks: ['thunder_crit', 'execute_relay'],
    minKeyStacks: 2,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['acid', 'thunder'],
  },
  blizzard_prism: {
    id: 'blizzard_prism',
    name: '极霜棱镜',
    icon: '💎',
    description: '极霜新星绽放时折射 1 道穿透冰锥幻影，且对冻结目标暴击倍率额外 +0.35×（需共4层）',
    keyPerk: 'frost_nova',
    supportPerks: ['prism_split', 'cryo_lock', 'combo_overclock'],
    minKeyStacks: 2,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['frost', 'thunder'],
  },
  siege_hammer: {
    id: 'siege_hammer', name: '破城震锤', icon: '🔨',
    description: '破盾或打中无盾首领时，震伤目标和周围一圈。每轮每个目标一次，最多三次。',
    keyPerk: 'heavy_impact', supportPerks: ['emp_breaker'],
    minKeyStacks: 2, minSupportStacks: 2, minTotalStacks: 4, schools: ['kinetic', 'thunder'],
  },
  glass_strike: {
    id: 'glass_strike', name: '碎晶一击', icon: '💥',
    description: '每轮第一颗打中无盾敌人的主球必定暴击。',
    keyPerk: 'glass_cannon', supportPerks: ['heavy_impact'],
    minKeyStacks: 1, minSupportStacks: 3, minTotalStacks: 4, schools: ['chaos', 'kinetic'],
  },
  blood_lance: {
    id: 'blood_lance', name: '赤焰贯穿', icon: '🔥',
    description: '开大时，场上和待发的主球都多一次穿透。',
    keyPerk: 'blood_overdrive', supportPerks: ['overdrive_surge'],
    minKeyStacks: 1, minSupportStacks: 3, minTotalStacks: 4, schools: ['chaos', 'thunder'],
  },
  chaos_prism: {
    id: 'chaos_prism', name: '乱弹双影', icon: '💫',
    description: '每轮前两颗撞墙的主球必定分身，已分身的球不重复触发。',
    keyPerk: 'chaotic_split', supportPerks: ['wall_ricochet_trigger'],
    minKeyStacks: 1, minSupportStacks: 3, minTotalStacks: 4, schools: ['chaos', 'kinetic'],
  },
  void_plague: {
    id: 'void_plague',
    name: '虚空瘟疫',
    icon: '☢️',
    description: '虚空暗爆扩散 2 层腐蚀并加快处决传导触发；暗爆对精英/首领额外 +25% 伤害（需共4层）',
    keyPerk: 'void_implosion',
    supportPerks: ['execute_relay', 'corrosion', 'gravity_well_shot'],
    minKeyStacks: 1,
    minSupportStacks: 2,
    minTotalStacks: 4,
    schools: ['chaos', 'acid'],
  },
};

export const SYNERGY_LIST: SynergyDef[] = [
  SYNERGY_DEFS.storm_matrix,
  SYNERGY_DEFS.phantom_swarm,
  SYNERGY_DEFS.fusion_inferno,
  SYNERGY_DEFS.tactical_breacher,
  SYNERGY_DEFS.thermal_shock,
  SYNERGY_DEFS.arc_corrosion,
  SYNERGY_DEFS.blizzard_prism,
  SYNERGY_DEFS.void_plague,
  SYNERGY_DEFS.siege_hammer,
  SYNERGY_DEFS.glass_strike,
  SYNERGY_DEFS.blood_lance,
  SYNERGY_DEFS.chaos_prism,
];

export const BOSS_EVENTS: BossEventDef[] = [
  {
    id: 'nano_repair',
    name: '纳米维修站',
    icon: '🛠️',
    description: '缺血时回 1 点生命，满血时改回 1 点护盾。刷新 +1',
  },
  {
    id: 'core_expand',
    name: '弹仓核心扩容',
    icon: '🔮',
    description: '永久 +4 颗弹珠，并额外获得「巨力重锤 Lv.+1」',
  },
  {
    id: 'abyss_bargain',
    name: '深渊能量交易',
    icon: '🩸',
    description: '献出 1 点生命（保底 1），获 1 层高阶词条并蓄满超载',
  },
  {
    id: 'circuit_overclock',
    name: '魔导回路升华',
    icon: '🔌',
    description: '已装配在 3 个回路槽的词条各 +1 级，并额外补充 +50% 超载能量',
  },
  {
    id: 'forge_anvil',
    name: '工匠重铸神砧',
    icon: '⚒️',
    description: '立即开启 1 次「武器形态改造」锻造（已改两次则多 3 颗球和一个高级技能），刷新 +2',
  },
];

export function rollBossEventChoices(
  rng: () => number = Math.random,
  count = 3,
): BossEventDef[] {
  const pool = [...BOSS_EVENTS];
  const picked: BossEventDef[] = [];
  while (picked.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]!);
  }
  return picked;
}

export const BOSS_CURSES = {
  drain: { label: '充能', early: 35, deep: 50 },
  weaken: { label: '弹伤', early: 12, deep: 20 },
  shortage: { label: '主球', early: 15, deep: 22 },
} satisfies Record<BossCurse, {label: string; early: number; deep: number}>;

export function cursePenalty(id: BossCurse, wave: number): number {
  return wave >= 30 ? BOSS_CURSES[id].deep : BOSS_CURSES[id].early;
}

export function rollBossCurse(previous: BossCurse | null, rng = Math.random): BossCurse {
  const choices = (Object.keys(BOSS_CURSES) as BossCurse[]).filter(id => id !== previous);
  return choices[Math.floor(rng() * choices.length)]!;
}

// Freeze the objective when the wave spawns. Destroying targets must never move the goalposts.
export function planTrial(wave: number, tiles: Tile[], balls: number): TrialObjective | null {
  if (wave <= 15 || wave % 5 === 0) return null;
  const enemies = tiles.filter(t => t.hp > 0 && (t.kind === 'square' || t.kind.startsWith('tri_')));
  if (!enemies.length) return null;
  const theme = abyssTrial(wave).id;
  const elites = enemies.filter(t => t.isElite).length;
  if (theme === 'elite' && elites) return {id: 'elite', target: wave >= 41 && elites >= 4 ? 2 : 1};
  if (theme === 'combo' && enemies.length >= 3) {
    return {id: 'combo', target: Math.min(wave >= 36 ? 24 : 18, enemies.length * 3, Math.max(4, balls))};
  }
  return {id: 'hunt', target: Math.min(wave >= 31 ? 4 : 3, Math.ceil(enemies.length / 2))};
}

export const ABYSS_TRIALS = [
  { id: 'hunt' },
  { id: 'combo' },
  { id: 'elite' },
] as const;

export function abyssTrial(wave: number) {
  return ABYSS_TRIALS[Math.floor(Math.max(0, wave - 16) / 5) % ABYSS_TRIALS.length]!;
}

// Rotating Endless Abyss tactical stances (wave 16, 21, 26...)
export const ABYSS_POWERS: BossEventDef[] = [
  {
    id: 'nano_repair',
    name: '反击壁垒',
    icon: '🛡️',
    description: '切换到壁垒补 1 盾，续用不补。28 连击可回 1 盾，每 5 波限一次，与击杀修盾共用两波冷却。护盾承伤 +35% 超载',
  },
  {
    id: 'core_expand',
    name: '轨道齐射',
    icon: '🔮',
    description: '每轮第 16、32 连击锁定血量最高目标纵贯激光，造成目标 12%（首领 3.5%）生命伤害',
  },
  {
    id: 'abyss_bargain',
    name: '燃血引擎',
    icon: '🩸',
    description: '献出 1 生命（保底 1）。每波蓄满超载，黄金弹必定暴击，但护盾无法再回复',
  },
];

const ALL_PERK_IDS: PerkId[] = Object.keys(PERK_DEFS) as PerkId[];

const RARITY_WEIGHT: Record<PerkRarity, number> = {
  common: 42,
  rare: 36,
  epic: 22,
  cursed: 12,
};

export interface RollPerkContext {
  affinityPerks?: ReadonlySet<PerkId>;
  chamber?: BoonChamberInfo | null;
  circuitSlots?: readonly (PerkId | null)[];
}

export function rollBoonChamberTheme(
  wave: number,
  perks: Record<PerkId, number>,
  rng: () => number = Math.random,
): BoonChamberInfo {
  const roll = rng();
  const hasAnyPerks = ALL_PERK_IDS.some((id) => (perks[id] ?? 0) > 0);
  if (roll < 0.28 || (!hasAnyPerks && wave <= 4)) {
    return {
      id: 'circuit_conduit',
      title: '🔌 魔导回路工坊 · 3选1',
      subtitle: '必定呈现「塑形 / 触发 / 载荷」不同槽位组件，快速搭出你的连锁回路',
    };
  }
  if (roll < 0.48 && wave >= 4) {
    return {
      id: 'chaos_gate',
      title: '🩸 混沌试炼门 · 3选1',
      subtitle: '高概率刷新高阶传说词条与「双刃剑混沌契约」，富贵险中求',
    };
  }
  if (roll < 0.72 && hasAnyPerks) {
    return {
      id: 'duo_altar',
      title: '🌟 双重神恩殿 · 3选1',
      subtitle: '神殿共鸣放大流派协同词条权重，冲击觉醒双重羁绊',
    };
  }
  const schools: PerkSchool[] = ['thunder', 'frost', 'flame', 'acid', 'kinetic'];
  const focusSchool = schools[Math.floor(rng() * schools.length)]!;
  return {
    id: 'elemental_shrine',
    title: `${SCHOOL_LABELS[focusSchool]}元素圣殿 · 3选1`,
    subtitle: `圣殿祝祷：优先显现 ${SCHOOL_LABELS[focusSchool]} 流派专精词条`,
    focusSchool,
  };
}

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
  gravityBossBonus: number;
  hoverNovaRatio: number;
  wallRicochetBonus: number;
  executeRelayRatio: number;
  frostNovaChance: number;
  voidImplosionHits: number;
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
  hasBlizzardPrism: boolean;
  hasVoidPlague: boolean;
  siegeHammer: boolean;
  glassStrike: boolean;
  bloodLance: boolean;
  chaosPrism: boolean;
}

export interface StageInfo {
  chapter: number;
  name: string;
  mult: number;
}

/** Steeper Stage I-IV ramp with sustained Endless Abyss escalation while staying inside Supabase anti-cheat bounds. */
export function getStageInfo(wave: number): StageInfo {
  if (wave <= 5) {
    return { chapter: 1, name: '阶段 I · 霓虹初醒', mult: 1.0 + (wave - 1) * 0.11 };
  }
  if (wave <= 10) {
    return { chapter: 2, name: '阶段 II · 装甲矩阵', mult: 1.68 + (wave - 6) * 0.18 };
  }
  if (wave <= 15) {
    return { chapter: 3, name: '阶段 III · 极速坍缩', mult: 2.68 + (wave - 11) * 0.24 };
  }
  const endlessWave = Math.max(0, wave - 16);
  return {
    chapter: 4,
    name: '阶段 IV · 深渊超频',
    mult: 3.85 * Math.pow(1.075, Math.min(35, endlessWave)) + Math.max(0, wave - 51) * 0.65,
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
    gravity_well_shot: 0,
    hover_nova: 0,
    wall_ricochet_trigger: 0,
    execute_relay: 0,
    frost_nova: 0,
    void_implosion: 0,
    glass_cannon: 0,
    blood_overdrive: 0,
    chaotic_split: 0,
  };
}

export function getSynergyProgress(
  perks: Record<PerkId, number>,
  syn: SynergyDef,
): { keyStacks: number; supportTotal: number; bestSupport: number; active: boolean } {
  const keyStacks = perks[syn.keyPerk] ?? 0;
  let supportTotal = 0;
  let bestSupport = 0;
  for (const sp of syn.supportPerks) {
    const val = perks[sp] ?? 0;
    supportTotal += val;
    if (val > bestSupport) bestSupport = val;
  }
  const active =
    keyStacks >= syn.minKeyStacks &&
    bestSupport >= syn.minSupportStacks &&
    keyStacks + supportTotal >= syn.minTotalStacks;
  return { keyStacks, supportTotal, bestSupport, active };
}

export function computeActiveSynergies(perks: Record<PerkId, number>): SynergyId[] {
  const active: SynergyId[] = [];
  for (const syn of SYNERGY_LIST) {
    if (getSynergyProgress(perks, syn).active) {
      active.push(syn.id);
    }
  }
  return active;
}

/** Returns the Duo synergy that picking `candidateId` would immediately awaken (if not yet active). */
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

function getPerkWeight(
  def: PerkDef,
  current: Record<PerkId, number> | undefined,
  context: RollPerkContext | undefined,
): number {
  let w = RARITY_WEIGHT[def.rarity] ?? 20;

  // Affinity from Meta mastery / weapon / Paragon gently tilts draft odds without gifting Wave-1 stacks
  if (context?.affinityPerks?.has(def.id)) {
    w *= 1.3;
  }

  // Missing Circuit slot gets a helpful discovery nudge
  if (context?.circuitSlots && (current?.[def.id] ?? 0) === 0) {
    if (def.role === 'modifier' && context.circuitSlots[0] === null) w *= 1.18;
    else if (def.role === 'trigger' && context.circuitSlots[1] === null) w *= 1.18;
    else if (def.role === 'payload' && context.circuitSlots[2] === null) w *= 1.18;
  }

  // Hades-style Chamber Theme biases
  const chamber = context?.chamber;
  if (chamber) {
    if (chamber.id === 'elemental_shrine' && chamber.focusSchool && def.school === chamber.focusSchool) {
      w *= 2.4;
    } else if (chamber.id === 'chaos_gate') {
      if (def.rarity === 'cursed') w *= 2.4;
      else if (def.rarity === 'epic') w *= 1.65;
    } else if (chamber.id === 'duo_altar' && current && getSynergyHintForPerk(current, def.id)) {
      w *= 1.8;
    }
  }

  if (current && getSynergyHintForPerk(current, def.id)) {
    w *= 1.22;
  }

  return w;
}

function pickWeightedUnique(
  candidates: PerkDef[],
  count: number,
  rng: () => number,
  current?: Record<PerkId, number>,
  context?: RollPerkContext,
): PerkDef[] {
  const pool = [...candidates];
  const picked: PerkDef[] = [];

  while (picked.length < count && pool.length > 0) {
    let totalWeight = 0;
    const weights = pool.map((def) => {
      const w = getPerkWeight(def, current, context);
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
  context?: RollPerkContext,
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

  // Circuit Conduit chamber tries to present one Modifier, one Trigger, and one Payload
  if (context?.chamber?.id === 'circuit_conduit' && count >= 3) {
    const seeded: PerkDef[] = [];
    for (const role of ['modifier', 'trigger', 'payload'] as const) {
      const rolePool = belowMax.filter((d) => d.role === role && !seeded.includes(d));
      if (rolePool.length > 0) {
        seeded.push(...pickWeightedUnique(rolePool, 1, rng, current, context));
      }
    }
    if (seeded.length < count) {
      seeded.push(
        ...pickWeightedUnique(
          belowMax.filter((d) => !seeded.includes(d)),
          count - seeded.length,
          rng,
          current,
          context,
        ),
      );
    }
    if (seeded.length >= count) {
      return seeded.slice(0, count);
    }
    const rem = pickWeightedUnique(belowMaxExcluded, count - seeded.length, rng, current, context);
    return [...seeded, ...rem];
  }

  // Natural weighted drafting across all open slots (no forced finisher in Slot 1)
  const primary = pickWeightedUnique(belowMax, count, rng, current, context);
  if (primary.length >= count) {
    return primary;
  }
  const secondary = pickWeightedUnique(
    belowMaxExcluded,
    count - primary.length,
    rng,
    current,
    context,
  );
  return [...primary, ...secondary];
}

export function computePerkStats(
  perks: Record<PerkId, number>,
  remodels: readonly WeaponRemodelId[] = [],
): PerkStats {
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
  const gravity = stackOf('gravity_well_shot');
  const hover = stackOf('hover_nova');
  const ricochet = stackOf('wall_ricochet_trigger');
  const relay = stackOf('execute_relay');
  const frostNova = stackOf('frost_nova');
  const voidImpl = stackOf('void_implosion');
  const glass = stackOf('glass_cannon');
  const blood = stackOf('blood_overdrive');
  const chaotic = stackOf('chaotic_split');

  const activeSynergies = computeActiveSynergies(perks);
  const hasStormMatrix = activeSynergies.includes('storm_matrix');
  const hasPhantomSwarm = activeSynergies.includes('phantom_swarm');
  const hasFusionInferno = activeSynergies.includes('fusion_inferno');
  const hasTacticalBreacher = activeSynergies.includes('tactical_breacher');
  const thermalShock = activeSynergies.includes('thermal_shock');
  const arcCorrosion = activeSynergies.includes('arc_corrosion');
  const hasBlizzardPrism = activeSynergies.includes('blizzard_prism');
  const hasVoidPlague = activeSynergies.includes('void_plague');

  const hasLance = remodels.includes('remodel_pierce_lance');
  const hasBoomerang = remodels.includes('remodel_boomerang_arc');
  const hasSticky = remodels.includes('remodel_sticky_mine');
  const hasHeavySlug = remodels.includes('remodel_heavy_slug');
  const hasScatter = remodels.includes('remodel_scatter_fan');
  const hasGatling = remodels.includes('remodel_gatling_pulse');

  let echoCap = hasBoomerang ? 0.3 : 0.42;
  const rawEcho = echo * 0.11;

  let speedMult = 1 + pierce * 0.07 + (hasPhantomSwarm ? 0.05 : 0);
  if (hasLance) speedMult *= 1.22;
  if (hasSticky) speedMult *= 0.9;

  let dmgMult = glass > 0 ? 1.48 : 1;
  if (hasHeavySlug) dmgMult *= 1.75;
  if (hasScatter) dmgMult *= 0.76;
  if (hasGatling) dmgMult *= 0.92;

  let ballCountMult = chaotic > 0 ? 1.25 : 1;
  if (hasScatter) ballCountMult *= 1.2;
  if (hasHeavySlug) ballCountMult *= 0.65;

  // Main ball stream never suffers random angular jitter; spread choices use deterministic lanes.
  const jitter = 0;

  return {
    baseDamageBonus: heavy,
    twinSideBalls: hasLance ? 0 : twin,
    twinRatio: hasLance ? 0 : twin * 0.06,
    critChance: Math.min(0.65, thunder * 0.09),
    lightningJumps: (thunder > 0 ? 1 + Math.floor(thunder / 2) : 0) + (hasStormMatrix ? 1 : 0),
    pierceCount: pierce + (hasLance ? 1 : 0),
    speedMultiplier: speedMult,
    shrapnelCount: shrapnel > 0 ? shrapnel + 1 : 0,
    overdriveGainMult: 1 + surge * 0.22,
    overdriveDamageMult: 1.4 + surge * 0.25,
    echoChance: Math.min(echoCap, rawEcho),
    empBonusMult: (emp > 0 ? 1.35 + (emp - 1) * 0.3 : 1) + (hasHeavySlug ? 0.35 : 0),
    bossDamageBonus: emp * 0.14 + gravity * 0.12,
    corrosionBonusPerStack: corrosion * 0.15,
    hasCryoLock: cryo > 0,
    prismSplitChance: prism === 0 ? 0 : prism === 1 ? 0.22 : 0.4,
    burnStacksPerHit: burn,
    comboLaserThreshold: overclock === 0 ? 0 : overclock === 1 ? 36 : 26,
    gravityBossBonus: gravity * 0.12,
    hoverNovaRatio: hover === 0 ? 0 : hover === 1 ? 0.42 : 0.7,
    wallRicochetBonus: ricochet * 0.2,
    executeRelayRatio: relay * 0.6,
    frostNovaChance: Math.min(0.48, frostNova * 0.16),
    voidImplosionHits: voidImpl === 0 ? 0 : voidImpl === 1 ? 9 : 6,
    damageMultiplier: dmgMult,
    shieldCapPenalty: glass,
    autoOverdrivePerTurn: blood * 22,
    suppressFreeAddBall: blood > 0,
    ballCountMultiplier: ballCountMult,
    jitterRad: jitter,
    activeSynergies,
    hasStormMatrix,
    hasPhantomSwarm,
    hasFusionInferno,
    hasTacticalBreacher,
    thermalShock,
    arcCorrosion,
    hasBlizzardPrism,
    hasVoidPlague,
    siegeHammer: activeSynergies.includes('siege_hammer'),
    glassStrike: activeSynergies.includes('glass_strike'),
    bloodLance: activeSynergies.includes('blood_lance'),
    chaosPrism: activeSynergies.includes('chaos_prism'),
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
