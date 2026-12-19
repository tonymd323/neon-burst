import { EQUIP_DEFS } from '../game/meta';
import { PERK_DEFS, STARTER_CORES, SYNERGY_DEFS, WEAPON_REMODEL_DEFS } from '../game/perks';
import type { CircuitSlotIndex, GameSnapshot, PerkId } from '../game/types';
import { getArtImage } from '../render/artAssets';
import { WEAPON_TEXT } from '../ui/choiceText';
import { coreCopy } from './wxCardHints';
import { action, box, label, type AddHit } from './wxViews';

type SetSlot = (slot: CircuitSlotIndex, id: PerkId | null) => boolean;
type Filter = CircuitSlotIndex | 'all';
type Ctx = CanvasRenderingContext2D;
const PAGE = 5;
const INK = '#11172a', SECOND = '#c4d4f4';
const SLOTS = [
  {index:0, role:'modifier', name:'弹道', color:'#64deff', hint:'可选，增强特定弹珠的连招'},
  {index:1, role:'trigger', name:'触发', color:'#ffe354', hint:'决定什么时候发动连招'},
  {index:2, role:'payload', name:'效果', color:'#ff88bd', hint:'决定发动连招时的效果'},
] as const;

// This is a view of the current run, never a second inventory. Order does not
// change on selection, so 'next page' cannot move a perk out from under a tap.
export function ownedPerks(s: GameSnapshot, filter: Filter = 'all') {
  return (Object.keys(s.perks) as PerkId[]).filter(id =>
    s.perks[id] > 0 && PERK_DEFS[id] && (filter === 'all' || PERK_DEFS[id].role === SLOTS[filter].role));
}

// Keep one-tap equipping for small pools. Leave space for an explicit 'all'
// button on overflow, and keep the equipped item visible even if it was #7.
export function quickPerks(ids: PerkId[], equipped: PerkId | null) {
  if (ids.length <= 3) return ids;
  return [ids[0]!, equipped && ids.indexOf(equipped) > 1 ? equipped : ids[1]!];
}

// The passive effect of owning a perk is independent from its circuit role.
// Explain what this particular tap adds, not just its familiar pickup tooltip.
const EFFECT: Record<PerkId, string> = {
  twin_volley: '侧射弹珠触发的连招更强',
  phase_pierce: '穿透后的弹珠触发的连招更强',
  echo_bounce: '返场弹珠触发的连招更强',
  prism_split: '分出的影子球触发的连招更强',
  gravity_well_shot: '打中首领或精英后，这颗球的连招更强',
  hover_nova: '弹珠发出脉冲后，触发的连招更强',
  thunder_crit: '打出暴击时触发连招',
  emp_breaker: '破盾时或每打中首领 5 次触发连招',
  overdrive_surge: '超载弹珠命中时触发连招',
  combo_overclock: '连击达到指定次数时触发连招',
  wall_ricochet_trigger: '撞墙后命中时触发连招',
  execute_relay: '击碎怪物后触发连招',
  heavy_impact: '发动连招时，再重击目标一次',
  shatter_shrapnel: '发动连招时，碎片打向附近最多两个目标',
  corrosion: '发动连招时，附加伤害并扩散腐蚀',
  plasma_burn: '发动连招时，追加伤害和两层燃烧',
  cryo_lock: '发动连招时，追加伤害和冰冻',
  frost_nova: '发动连招时，炸出一圈冰环',
  void_implosion: '发动连招时，在目标处引发暗爆',
  glass_cannon: '伤害多 48%，护盾上限减 1，至少保留 1',
  blood_overdrive: '每轮自动充能，加球改由击破精英获得',
  chaotic_split: '多 25% 的球，但会分散射向三条路线',
};

export function slotEffect(s: GameSnapshot, id: PerkId) {
  if (id === 'twin_volley' && s.weaponRemodels.includes('remodel_pierce_lance')) return '贯星狙击管已关闭侧射，换个弹道试试';
  if (id === 'combo_overclock') return '每累计 ' + (s.perks[id] >= 2 ? 14 : 18) + ' 连击触发一次连招';
  return EFFECT[id];
}

function connection(s: GameSnapshot) {
  const [,trigger,payload] = s.circuitSlots;
  if (trigger && payload) return '连招已接通';
  if (!trigger && !payload) return '连招缺触发和效果';
  return trigger ? '连招缺效果' : '连招缺触发';
}

export class WxBuildShelf {
  private view: {filter: Filter; page: number} | null = null;
  get visible() { return this.view !== null; }
  get key() { return this.view ? [this.view.filter,this.view.page].join('/') : 'overview'; }
  dismiss() { this.view = null; }

  draw(c: Ctx, s: GameSnapshot, add: AddHit, set: SetSlot, backLabel: string, close: () => void) {
    if (this.view) {
      this.list(c, s, add, set, this.view.filter, this.view.page);
      return;
    }
    if (s.starterCore) {
      const core = STARTER_CORES[s.starterCore];
      box(c, 24, 104, 352, 60, '#1d2b50', '#546e9f');
      label(c, core.name, 36, 121, 18, '#fff', 'left', 160);
      label(c, '大招 · ' + core.ultimateName, 364, 121, 15, '#9bf5ff', 'right', 158);
      label(c, coreCopy(s.starterCore), 36, 146, 15, SECOND, 'left', 328);
    } else {
      label(c, '选择起始核心后，可在这里查看大招', 200, 134, 16, SECOND, 'center', 338);
    }
    label(c, connection(s), 26, 183, 17, s.circuitSlots[1] && s.circuitSlots[2] ? '#bfff29' : '#fff');
    label(c, '点词条装上，再点卸下', 374, 183, 14, SECOND, 'right', 178);

    for (const slot of SLOTS) {
      const {index, name, color} = slot;
      const current = s.circuitSlots[index];
      const ids = ownedPerks(s, index);
      const quick = quickPerks(ids, current);
      const top = 201 + index * 81;
      box(c, 24, top, 352, 75, '#101930', current ? color : '#405079');
      label(c, name, 37, top+17, 17, color);
      label(c, current ? '已装 · ' + PERK_DEFS[current].name + '  Lv.' + s.perks[current] : '未装 · ' + slot.hint,
        365, top+17, 15, current ? '#fff' : SECOND, 'right', 268);
      if (!ids.length) {
        label(c, '还没有' + name + '词条', 200, top+50, 15, '#a6badd', 'center');
        continue;
      }
      const count = Math.min(ids.length, 3), width = (338 - (count - 1)*6) / count;
      for (let i=0; i<count; i++) {
        const id = quick[i];
        const x = 31 + i * (width + 6);
        if (!id) {
          action(c, add, x, top+29, width, 41, '全部 ' + ids.length + ' 项 ›',
            () => { this.view = {filter:index,page:0}; }, '#313e63', color, 16);
        } else {
          const active = current === id;
          action(c, add, x, top+29, width, 41, PERK_DEFS[id].name,
            () => set(index, active ? null : id), active ? color : '#273357', active ? INK : '#f4f8ff', 16);
        }
      }
    }

    const weapon = EQUIP_DEFS[s.equippedWeapon] ?? EQUIP_DEFS.splat_nozzle;
    const art = getArtImage(`equip_${weapon.id}`);
    box(c, 24, 446, 352, 66, '#1c2747', '#4d5d83');
    if (art) c.drawImage(art, 32, 454, 28, 28);
    label(c, weapon.name + ' · ' + s.totalBalls + ' 球', art ? 65 : 36, 466, 16, '#fff', 'left', 172);
    label(c, s.weaponRemodels.length ? '已改造 ' + s.weaponRemodels.length + ' 次' : '过第 3、9 波可改造',
      366, 466, 14, '#ffdf76', 'right', 132);
    const weaponInfo = s.weaponRemodels.length
      ? s.weaponRemodels.map(id => WEAPON_REMODEL_DEFS[id].name).join(' / ')
      : WEAPON_TEXT[weapon.id] ?? weapon.desc;
    label(c, weaponInfo, 36, 494, 15, SECOND, 'left', 328);
    const names = s.activeSynergies.map(id => SYNERGY_DEFS[id].name);
    const synergy = !names.length ? '点上方「流派羁绊」查看组合' :
      '已觉醒 · ' + names.slice(0, 2).join('、') + (names.length>2 ? ' 等 ' + names.length + ' 项' : '');
    label(c, synergy, 200, 533, 15, names.length ? '#ffda69' : SECOND, 'center', 342);

    const n = ownedPerks(s).length;
    action(c, add, 24, 555, 171, 54, n ? '全部词条 · ' + n + ' ›' : '还没有词条',
      n ? () => {this.view = {filter:'all',page:0};} : null, '#2c3c65', '#9cf5ff', 17);
    action(c, add, 205, 555, 171, 54, backLabel, close, '#c4ff17', INK, 17);
  }

  private list(c: Ctx, s: GameSnapshot, add: AddHit, set: SetSlot, filter: Filter, page: number) {
    const ids = ownedPerks(s, filter);
    const pages = Math.max(1, Math.ceil(ids.length/PAGE));
    const title = filter === 'all' ? '本局全部词条' : SLOTS[filter].name + '词条';
    label(c, title + ' · ' + ids.length, 27, 119, 18);
    label(c, '第 ' + (page+1) + ' / ' + pages + ' 页', 373, 119, 16, SECOND, 'right');
    label(c, '点整行换装，同槽只装一个。卸下不丢等级。', 27, 143, 15, SECOND, 'left', 346);
    ids.slice(page * PAGE, (page+1) * PAGE).forEach((id,i) => {
      const y = 162 + i * 78;
      const def = PERK_DEFS[id];
      const slot = SLOTS.find(item => item.role === def.role);
      const equipped = !!slot && s.circuitSlots[slot.index] === id;
      const color = slot?.color ?? '#e0aff7';
      const warning = id === 'twin_volley' && s.weaponRemodels.includes('remodel_pierce_lance');
      box(c, 24, y, 352, 70, equipped ? '#223856' : '#111c36', equipped ? color : '#425075', 12);
      label(c, slot?.name ?? '契约', 36, y+21, 15, color);
      label(c, def.name, 85, y+21, 17, '#fff', 'left', 103);
      label(c, 'Lv.' + s.perks[id], 193, y+21, 15, SECOND);
      if (slot) {
        box(c, 259, y+7, 105, 29, equipped ? color : '#2c3c65', undefined, 8);
        label(c, equipped ? '已装 · 卸下' : s.circuitSlots[slot.index] ? '换上' : '装上',
          311, y+21, 15, equipped ? INK : '#fff', 'center', 98);
        add(24, y, 352, 70, () => set(slot.index, equipped ? null : id));
      } else {
        label(c, '常驻生效', 311, y+21, 15, '#e0aff7', 'center', 96);
      }
      label(c, slotEffect(s,id), 36, y+50, 15, warning ? '#ffd871' : SECOND, 'left', 328);
    });
    const move = (next: number) => {this.view = {filter,page:next};};
    action(c,add,24,555,96,54,'上一页', page > 0 ? () => move(page-1) : null, '#273357', '#fff', 16);
    action(c,add,128,555,144,54,'返回构筑', () => this.dismiss(), '#c4ff17', INK, 17);
    action(c,add,280,555,96,54,'下一页', page+1 < pages ? () => move(page+1) : null, '#273357', '#fff', 16);
  }
}
