import type { BossEventId, EquipId, PerkId, StarterCoreId, WeaponRemodelId } from '../game/types';

export const CORE_TEXT: Record<StarterCoreId, string> = {
  thunder_core: '多 1 颗球。暴击时，闪电会跳到旁边的怪物。',
  phantom_core: '多 1 颗球。击碎后能穿透，剩余穿透可重击首领。',
  fusion_core: '每颗球多打 1 点伤害，大招开局就有 20% 能量。',
};

export const PERK_TEXT: Record<PerkId, string> = {
  twin_volley: '两侧多射出弹珠，顺手清掉边角的怪。',
  phase_pierce: '击碎怪物后，弹珠能再穿过一层。',
  echo_bounce: '落到底的球有机会弹回来，威力更大。',
  prism_split: '撞墙或斜坡时，有机会分出一颗影子球。',
  gravity_well_shot: '弹珠会拐向精英和首领，打它们更疼。',
  hover_nova: '弹珠飞行时，会震伤身边的怪。',
  thunder_crit: '更容易暴击，还能放电打附近的怪。',
  emp_breaker: '一下打穿护盾，对首领也更有效。',
  overdrive_surge: '大招充得更快，威力也更大。',
  combo_overclock: '连击够多，就用激光打血量最多的怪。',
  wall_ricochet_trigger: '撞墙后的下一击更重，还多算一次连击。',
  execute_relay: '击碎一只怪，顺势追击最近的另一只。',
  heavy_impact: '每颗球伤害 +1。连招时追加重击。',
  shatter_shrapnel: '怪物碎掉时，飞出的碎片会打到邻居。',
  corrosion: '让怪物无法回血，还会受到更多伤害。',
  plasma_burn: '点燃怪物，回合结束时再烧一次。',
  cryo_lock: '暴击或激光能冻住疾行怪，让它少走一格。',
  frost_nova: '命中时有机会炸出冰环，波及周围的怪。',
  void_implosion: '连续打中同一只怪，就会引发暗爆。',
  glass_cannon: '伤害提高 48%，护盾上限少 1 点。',
  blood_overdrive: '每轮自动充能。加球道具改由精英掉落。',
  chaotic_split: '多射 25% 的球，但方向更难控制。',
};

export const REMODEL_TEXT: Record<WeaponRemodelId, string> = {
  remodel_scatter_fan: '向三面散射，球更多，但单颗伤害降低。',
  remodel_heavy_slug: '球更大、打得更重，但数量少约三分之一。',
  remodel_ricochet_fang: '撞墙后更容易暴击，直接打会弱一些。',
  remodel_pierce_lance: '穿得越远，伤害越高。取消双子的侧射。',
  remodel_orbit_turret: '副炮自动追击，主炮发射稍慢。',
  remodel_sticky_mine: '同一只怪打 4 下就爆炸，弹珠飞得稍慢。',
  remodel_boomerang_arc: '从上往下打更疼，触底返场最多三成。',
  remodel_gatling_pulse: '射得更快，连击能补射，但准头会差些。',
};

export const EVENT_TEXT: Record<BossEventId, string> = {
  nano_repair: '缺血回 1 血，满血回 1 盾。刷新 +1。',
  core_expand: '多 4 颗弹珠，巨力重锤升 1 级。',
  abyss_bargain: '用 1 点生命换高级技能和满能量，至少留 1 点。',
  circuit_overclock: '已装的连招技能各升 1 级，大招充能 50%。',
  forge_anvil: '再改造一次武器，多两次刷新。',
};

export const ABYSS_TEXT: Partial<Record<BossEventId, string>> = {
  nano_repair: '补 1 盾。28 连击可再回 1 盾，限一次。',
  core_expand: '打到 16、32 连击时，激光扫过血量最高的怪。',
  abyss_bargain: '用 1 血换每波满能量，金球必暴击，无法回盾。',
};

export const WEAPON_TEXT: Partial<Record<EquipId, string>> = {
  splat_nozzle: '开局多带球，每 4 颗有 1 颗加强球。',
  heavy_roller: '弹珠更少，但球更大、伤害更高。',
  dual_squelcher: '左右交替快射，容易连击，单颗伤害稍低。',
  thunderfury_nozzle: '每 5 颗球有 1 颗会放电，适合对付成群的怪。',
  hellfire_cannon: '每 5 颗球有 1 颗带火，击碎怪物还会爆炸。',
};
