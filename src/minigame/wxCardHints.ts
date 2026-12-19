import { PERK_DEFS } from '../game/perks';
import type { BossEventId, GameSnapshot, StarterCoreId } from '../game/types';
import { ABYSS_TEXT, CORE_TEXT, EVENT_TEXT } from '../ui/choiceText';

// Use the existing snapshot only. Drawing a preview must not roll a bonus perk.
export function coreCopy(id: StarterCoreId) {
  return id==='fusion_core' ? '多 1 颗球，初始巨力重锤，开局额外获得 15% 超载能量。' : CORE_TEXT[id];
}

function backup(s: GameSnapshot, advanced: boolean) {
  const available=Object.values(PERK_DEFS).some(p =>
    s.perks[p.id]<p.maxStacks && (advanced ? p.rarity!=='common' : p.rarity!=='cursed'));
  return available ? (advanced?'随机高级技能':'随机技能') : '增加 1 次刷新';
}

export function eventCopy(s: GameSnapshot, id: BossEventId) {
  if (s.endlessAbyss) {
    if (id==='nano_repair') {
      const start=s.abyssPower===id ? '续用不补盾' :
        s.coreShield<s.maxCoreShield ? '切换补 1 盾' : '当前护盾已满';
      return start+'。28 连击可回 1 盾，五波限一次，受冷却限制。';
    }
    if (id==='abyss_bargain') {
      return (s.coreHealth>1?'用 1 血':'保留最后 1 血')+'，每波满能量，金球必暴击，无法回盾。';
    }
    return ABYSS_TEXT[id] ?? EVENT_TEXT[id];
  }
  if (id==='nano_repair') {
    const gain=s.coreHealth<s.maxCoreHealth ? '回复 1 生命' :
      s.coreShield<s.maxCoreShield ? '回复 1 护盾' : '生命和护盾已满';
    return gain+'，刷新次数 +1。';
  }
  if (id==='core_expand' && s.perks.heavy_impact>=PERK_DEFS.heavy_impact.maxStacks) {
    return '多 4 颗弹珠。巨力重锤已满级。';
  }
  if (id==='circuit_overclock') {
    const n=s.circuitSlots.filter(p=>p && s.perks[p]<PERK_DEFS[p].maxStacks).length;
    const gain=n ? n+' 项已装技能各升 1 级' : '无可升级项，改为'+backup(s,false);
    const energy=Math.floor(s.overdriveCharge);
    return gain+'。'+(energy>=100?'超载已满。':'超载 '+energy+'% → '+Math.min(100,energy+50)+'%。');
  }
  if (id==='forge_anvil' && s.weaponRemodels.length>=2) {
    return '改造已满，改为主球 +3 和'+backup(s,true)+'。刷新次数 +2。';
  }
  if (id==='abyss_bargain') {
    return (s.coreHealth>1?'消耗 1 生命':'保留最后 1 生命')+'，'+backup(s,true)+'，充满超载。';
  }
  return EVENT_TEXT[id];
}
