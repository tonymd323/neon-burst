import { getSynergyProgress, PERK_DEFS, SYNERGY_LIST } from './perks';
import type { BossEventId, EquipId, GameSnapshot, PerkId, StarterCoreId, SynergyDef, WeaponRemodelId } from './types';

type Advice<T> = { id: T; reason: string; score: number };
type Perks = GameSnapshot['perks'];

// One support skill must reach the threshold by itself. Surplus levels of
// another skill only count toward the combined requirement.
export function levelsToAwaken(perks: Perks, syn: SynergyDef): number {
  const { keyStacks, bestSupport, supportTotal } = getSynergyProgress(perks, syn);
  return Math.max(
    Math.max(0, syn.minKeyStacks - keyStacks) + Math.max(0, syn.minSupportStacks - bestSupport),
    syn.minTotalStacks - keyStacks - supportTotal,
  );
}

export function nextPerks(perks: Perks, syn: SynergyDef): PerkId[] {
  const left = levelsToAwaken(perks, syn);
  return [syn.keyPerk, ...syn.supportPerks].filter(id =>
    perks[id] < PERK_DEFS[id].maxStacks &&
    levelsToAwaken({ ...perks, [id]: perks[id] + 1 }, syn) < left);
}

export function perkRoutes(perks: Perks, id: PerkId) {
  return SYNERGY_LIST.filter(syn => syn.keyPerk === id || syn.supportPerks.includes(id))
    .sort((a, b) => levelsToAwaken(perks, a) - levelsToAwaken(perks, b));
}

const styles: Partial<Record<EquipId, StarterCoreId>> = {
  splat_nozzle: 'phantom_core', dual_squelcher: 'thunder_core', heavy_roller: 'fusion_core',
  thunderfury_nozzle: 'thunder_core', hellfire_cannon: 'fusion_core',
};
export const coreAdvice = (weapon: EquipId) => styles[weapon];

const focus: Record<StarterCoreId, PerkId[]> = {
  thunder_core: ['thunder_crit','overdrive_surge','combo_overclock','wall_ricochet_trigger','corrosion'],
  phantom_core: ['phase_pierce','twin_volley','prism_split','wall_ricochet_trigger','frost_nova'],
  fusion_core: ['heavy_impact','shatter_shrapnel','plasma_burn','emp_breaker','cryo_lock'],
};

// Only rank the choices already drawn. No new rolls and no additional stacks.
export function recommendPerk(s: GameSnapshot, affinity: PerkId[] = []): Advice<PerkId> | undefined {
  let best: Advice<PerkId> | undefined;
  for (const def of s.perkChoices) {
    const id = def.id;
    if (s.perks[id] >= def.maxStacks || def.role === 'pact') continue;
    if (id === 'twin_volley' && s.weaponRemodels.includes('remodel_pierce_lance')) continue;
    const next = { ...s.perks, [id]: s.perks[id] + 1 };
    const onPath = !!s.starterCore && focus[s.starterCore].includes(id);
    const familiar = affinity.includes(id);
    const slot = def.role === 'modifier' ? 0 : def.role === 'trigger' ? 1 : 2;
    const fills = !s.circuitSlots[slot] && !s.perks[id];
    const connects = fills && (slot === 1 && s.circuitSlots[2] || slot === 2 && s.circuitSlots[1]);
    let score = (onPath ? 10 : 0) + (familiar ? 4 : 0) + (fills ? 6 : 0) + (s.perks[id] ? 3 : 0);
    let reason = onPath ? '适合当前流派' : familiar ? '契合你的装备与专精' :
      fills ? '补上空位' : s.perks[id] ? '强化已有技能' : '';
    if (connects) {
      score += 25;
      reason = '接通连招';
    }
    let bonus = 0;
    for (const syn of SYNERGY_LIST) {
      // Never steer a safe pick toward an unaccepted trade-off.
      if (PERK_DEFS[syn.keyPerk].role === 'pact' && !s.perks[syn.keyPerk]) continue;
      if (syn.keyPerk !== id && !syn.supportPerks.includes(id)) continue;
      const need = levelsToAwaken(next, syn);
      if (need >= levelsToAwaken(s.perks, syn) || need >= 3) continue;
      const weight = need === 0 ? 120 : need === 1 ? 52 : 16;
      if (weight > bonus) {
        bonus = weight;
        if (!connects || need < 2) reason = need ? syn.name + '还差 ' + need + ' 级' : '觉醒' + syn.name;
      }
    }
    score += bonus;
    if (id === 'emp_breaker' && s.bossTurnsLeft !== null && !s.perks[id] && bonus < 52) {
      score += 26;
      reason = '击破首领护盾';
    }
    if (reason && (!best || score > best.score)) best = {id, score, reason};
  }
  return best;
}

export function recommendRemodel(s: GameSnapshot): Advice<WeaponRemodelId> | undefined {
  const p = s.perks;
  const w = s.equippedWeapon;
  const many = w === 'dual_squelcher' || s.weaponRemodels.includes('remodel_scatter_fan');
  const rules: Record<WeaponRemodelId, [number, string]> = {
    remodel_scatter_fan: [3 + p.combo_overclock + p.thunder_crit + p.hover_nova, '多打几排'],
    remodel_heavy_slug: [2 + p.heavy_impact + p.shatter_shrapnel + (w === 'heavy_roller' ? 3 : 0), '集中打首领'],
    remodel_ricochet_fang: [2 + p.wall_ricochet_trigger * 3 + p.prism_split, '撞墙后更强'],
    remodel_pierce_lance: [p.twin_volley ? -1 : 2 + p.phase_pierce * 3, '一口气穿过多排'],
    remodel_orbit_turret: [2 + (many ? 3 : 0) + p.twin_volley, '自动追击'],
    remodel_sticky_mine: [2 + (many ? 3 : 0) + p.void_implosion + p.plasma_burn, '连续命中引爆'],
    remodel_boomerang_arc: [1 + p.phase_pierce + p.prism_split * 2, '从背后追击'],
    remodel_gatling_pulse: [2 + p.combo_overclock * 2 + p.thunder_crit, '连击追加弹珠'],
  };
  let best: Advice<WeaponRemodelId> | undefined;
  for (const {id} of s.remodelChoices) {
    const [score, reason] = rules[id];
    if (score > (best?.score ?? 0)) best = {id, score, reason};
  }
  return best;
}

export function recommendEvent(s: GameSnapshot): BossEventId | undefined {
  const weak = (!s.endlessAbyss && s.coreHealth < s.maxCoreHealth) || s.coreShield <= 1;
  const upgrades = s.circuitSlots.filter(id => id && s.perks[id] < PERK_DEFS[id].maxStacks).length;
  const priorities: BossEventId[] = [];
  if (weak) priorities.push('nano_repair');
  if (upgrades >= 2) priorities.push('circuit_overclock');
  if (s.weaponRemodels.length < 2) priorities.push('forge_anvil');
  priorities.push('core_expand', 'circuit_overclock', 'forge_anvil', 'nano_repair');
  return priorities.find(id => s.eventChoices.some(e => e.id === id));
}
