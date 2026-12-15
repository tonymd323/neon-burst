import { getWeeklyConfig, legacyWeeklyBest, weeklyBest, weeklyTitle } from './wxWeekly';
import { BALL_SKIN_LIST, EQUIP_LIST, HERO_LIST, HERO_DEFS, EQUIP_DEFS } from '../game/meta';
import { analyzeDefeat, getActiveRelicSynergies, getRelicSynergyHint, TRAP_DETAILS } from '../game/mechanics';
import { OATHS, BUFFS, CONTRACTS, PRESETS, TRAPS, RELICS, protocolError, protocolHeat, type ProtocolConfig } from '../game/protocol';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type GameSnapshot, type MetaState } from '../game/types';
import { readLocal, writeLocal } from '../game/progress';
import { drawEmblem } from '../render/emblems';
import { drawHeroPortrait } from '../render/heroArt';
import { drawShotPreview } from '../render/shotArt';
import { traceRoundedRect } from '../render/tileArt';

type Ctx = CanvasRenderingContext2D;
export type AddHit = (x: number, y: number, w: number, h: number, action: () => void) => void;
const weapons = EQUIP_LIST.filter(e => e.slot === 'weapon');
const lastKey = 'nb_wx_protocol_loadout_1';
const aqua = '#58f8e0', hot = '#ff8362', ink = '#101426', lime = '#c4ff28';

export function box(c: Ctx, x: number, y: number, w: number, h: number, color: string | CanvasGradient, border?: string, radius = 11) {
  traceRoundedRect(c, x, y, w, h, radius);
  c.fillStyle = color;
  c.fill();
  if (border) { c.lineWidth = 1.5; c.strokeStyle = border; c.stroke(); }
}

export function label(c: Ctx, value: string, x: number, y: number, size = 13,
                      color = '#fff', align: CanvasTextAlign = 'left', maxWidth = 365) {
  c.font = '800 ' + size + 'px sans-serif';
  c.textBaseline = 'middle';
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(value, x, y, maxWidth);
}

export function action(c: Ctx, add: AddHit, x: number, y: number, w: number, h: number,
                       value: string, fn: (() => void) | null, fill = '#263154', color = '#f1f6ff', size = 13) {
  box(c, x, y, w, h, fn ? fill : '#1b223b', fn ? '#101528' : '#343b58', 10);
  label(c, value, x + w / 2, y + h / 2, size, fn ? color : '#8894b4', 'center', w - 8);
  if (fn) add(x, y, w, h, fn);
}

function sheet(c: Ctx, add: AddHit, title: string, close: () => void, accent: string) {
  const bg = c.createLinearGradient(8, 10, 390, 620);
  bg.addColorStop(0, '#24294b'); bg.addColorStop(.42, '#141a32'); bg.addColorStop(1, '#10152d');
  box(c, 7, 8, 386, 624, bg, '#42507b', 22);
  box(c, 22, 27, 5, 21, accent, undefined, 2);
  label(c, title, 36, 38, 20);
  action(c, add, 338, 19, 38, 36, '×', close, '#313956', '#fff', 21);
}

function cycle<T extends { id: string }>(items: T[], id: string | undefined, step = 1) {
  const i = items.findIndex(t => t.id === id);
  return items[(i + step + items.length) % items.length]!;
}

export class ProtocolSetup {
  private config: ProtocolConfig = { levels: {}, buffs: [] };
  private tab = 0;
  private page = 0;
  private weeklyRecord: number | null = null;
  private olderWeeklyRecord: number | null = null;
  private note = '';
  private until = 0;

  open(meta: MetaState, from?: ProtocolConfig) {
    this.tab = this.page = this.until = 0;
    this.weeklyRecord = weeklyBest();
    this.olderWeeklyRecord = legacyWeeklyBest();
    let last = from;
    try { last ??= JSON.parse(readLocal(lastKey) ?? 'null'); } catch { /* discard obsolete preset */ }
    this.config = {
      hero: HERO_LIST.find(h => h.id === last?.hero)?.id ?? meta.selectedHero,
      weapon: weapons.find(w => w.id === last?.weapon)?.id ?? meta.equippedWeapon,
      levels: {}, buffs: [],
    };
    for (const c of CONTRACTS) {
      const v = last?.levels?.[c.id] ?? 0;
      if (v && Number.isInteger(v) && v > 0 && v <= c.heat.length) this.config.levels[c.id] = v;
    }
    if (Array.isArray(last?.buffs)) this.config.buffs = BUFFS.filter(b => last!.buffs.includes(b.id)).map(b => b.id).slice(0, 3);
  }

  draw(c: Ctx, add: AddHit, best: number | null, close: () => void, start: (v: ProtocolConfig) => boolean, reduced: boolean) {
    const config = this.config, heat = protocolHeat(config), warn = protocolError(config);
    const hero = HERO_DEFS[config.hero!], weapon = EQUIP_DEFS[config.weapon!];
    sheet(c, add, '逆火协议', close, hot);
    label(c, best === null ? '尚未征服' : '最高 ' + best + ' 热', 321, 38, 12, '#ffc38e', 'right');
    const g = c.createLinearGradient(20, 0, 380, 0);
    g.addColorStop(0, '#4b223d'); g.addColorStop(.65, '#282445'); g.addColorStop(1, '#202944');
    box(c, 20, 65, 360, 91, g, '#7e465a', 15);
    const glow = heat >= 32 ? '#ed93ff' : heat >= 16 ? '#ff665c' : '#ffb272';
    label(c, String(heat), 68, 99, 44, glow, 'center');
    label(c, '热 力', 68, 132, 12, '#ffceb5', 'center');
    drawHeroPortrait(c, hero.id, 110, 70, 80, { time: Date.now()/1000, reduced });
    action(c, add, 195, 72, 176, 34, hero.name + '  ›', () => { config.hero = cycle(HERO_LIST, hero.id).id; }, ink, hero.accentHex);
    action(c, add, 195, 112, 176, 36, weapon.name + '  ›', () => { config.weapon = cycle(weapons, weapon.id).id; }, ink);
    const tabs = ['契约', '增益 ' + config.buffs.length + '/3', '预设'];
    tabs.forEach((title,i) => action(c,add,20+i*122,166,116,36,title,() => {
      this.tab = i; this.page = 0; this.until = 0;
    },this.tab === i ? (i === 1 ? aqua : hot) : '#262e50',this.tab === i ? ink : '#c9d5f6'));
    const pageSize = this.tab === 2 ? PRESETS.length : 5;
    const count = this.tab === 0 ? CONTRACTS.length : this.tab === 1 ? BUFFS.length : PRESETS.length;
    const pages = Math.max(1, Math.ceil(count / pageSize));
    const offset = this.page * pageSize;
    for (let i = 0; i < Math.min(pageSize, count - offset); i++) {
      const y = 212 + i * 59, j = offset + i;
      if (this.tab === 0) {
        const item = CONTRACTS[j]!, lv = config.levels[item.id] ?? 0;
        box(c,20,y,360,54,lv ? '#3c233a' : '#1d2542',lv ? '#a55360' : undefined);
        label(c,item.name,31,y+16,14,'#fff','left',119);
        label(c,lv ? '+'+item.heat[lv-1]+' 热' : '+'+item.heat.join('/'),157,y+16,12,hot);
        label(c,item.desc,31,y+38,11.5,'#c2cee9','left',222);
        const change = (step: number) => {
          if (lv + step > 0) config.levels[item.id] = lv + step;
          else delete config.levels[item.id];
        };
        action(c,add,260,y+6,39,42,'−',lv ? () => change(-1) : null,'#42314b','#fff',19);
        label(c,String(lv),316,y+27,16,'#fff','center');
        action(c,add,334,y+6,39,42,'+',lv < item.heat.length ? () => change(1) : null,'#8d3b4e','#fff',18);
      } else if (this.tab === 1) {
        const item = BUFFS[j]!, on = config.buffs.includes(item.id);
        box(c,20,y,360,54,on ? '#12414a' : '#1d2542',on ? '#299e9e' : undefined);
        label(c,item.name,31,y+16,14);
        label(c,item.desc,31,y+38,11.5,'#c2cee9','left',247);
        label(c,(on ? '✓  ' : '')+'−'+item.cost+' 热',363,y+27,14,aqua,'right');
        add(20,y,360,54,() => {
          if (on) config.buffs = config.buffs.filter(id => id !== item.id);
          else if (config.buffs.length < 3) config.buffs.push(item.id);
          else { this.note = '最多携带 3 个增益'; this.until = Date.now()+1500; }
        });
      } else {
        const preset = PRESETS[j]!;
        const x = 20 + (j % 2) * 184, top = 212 + Math.floor(j / 2) * 76;
        const value = protocolHeat(preset.config);
        const selected = heat === value && CONTRACTS.every(({id}) =>
          (config.levels[id] ?? 0) === (preset.config.levels[id] ?? 0))
          && config.buffs.length === preset.config.buffs.length
          && preset.config.buffs.every(id => config.buffs.includes(id));
        box(c,x,top,176,68,selected ? '#472839' : '#242c4b',selected ? hot : undefined);
        label(c,preset.name,x+14,top+34,16);
        label(c,value+' 热  ›',x+162,top+34,16,hot,'right');
        add(x,top,176,68,() => {
          config.levels = {...preset.config.levels}; config.buffs = [...preset.config.buffs];
          this.tab = this.page = 0;
        });
      }
    }
    if (this.tab === 2 && this.page === 0) {
      const week = getWeeklyConfig();
      const y = 212 + Math.ceil(PRESETS.length / 2) * 76;
      box(c,20,y,360,54,'#143b48','#28888a');
      label(c,weeklyTitle(),34,y+16,14,aqua);
      label(c,HERO_DEFS[week.hero!].name+' · '+EQUIP_DEFS[week.weapon!].name,34,y+37,11,'#c0edea','left',216);
      label(c,this.weeklyRecord ? '本机 '+this.weeklyRecord+' 发  ›'
        : this.olderWeeklyRecord ? '旧版 '+this.olderWeeklyRecord+' 发  ›' : '同局挑战  ›',366,y+27,13,aqua,'right');
      add(20,y,360,54,()=>start(getWeeklyConfig()));
    }
    action(c,add,20,510,86,35,'清空',()=>{config.levels={};config.buffs=[];this.until=0;});
    if (pages > 1) {
      action(c,add,181,510,56,35,'‹',() => { this.page=(this.page+pages-1)%pages; });
      label(c,(this.page+1)+' / '+pages,281,528,13,'#c3cfed','center');
      action(c,add,324,510,56,35,'›',() => { this.page=(this.page+1)%pages; });
    }
    label(c,warn || (this.until>Date.now() ? this.note : '15 波决战  ·  英雄与武器统一 Lv.3'),200,560,12,warn ? '#ff9273' : '#b2c4e8','center',350);
    action(c,add,20,578,360,41,'开始挑战   ·   '+heat+' 热',warn ? null : () => {
      if (start({...config,levels:{...config.levels},buffs:[...config.buffs]})) writeLocal(lastKey,JSON.stringify(config));
    },hot,ink,16);
  }
}

export class ShotStudio {
  private h = HERO_LIST[0]!;
  private w = weapons[0]!;
  private skin = BALL_SKIN_LIST[0]!;
  open(m: MetaState) {
    this.h = HERO_DEFS[m.selectedHero]; this.w = EQUIP_DEFS[m.equippedWeapon];
    this.skin = BALL_SKIN_LIST.find(t=>t.id===m.selectedBallSkin) ?? BALL_SKIN_LIST[0]!;
  }
  draw(c: Ctx, add: AddHit, close: () => void, reduced: boolean, toggle: () => void) {
    sheet(c,add,'试射场',close,aqua);
    const t = Date.now()/1000;
    const g = c.createRadialGradient(200,190,8,200,193,180);
    g.addColorStop(0,this.h.accentHex+'66'); g.addColorStop(1,'#0c1025');
    box(c,21,66,358,289,g);
    drawHeroPortrait(c,this.h.id,92,67,216,{mood:reduced?'proud':(['idle','focus','proud','power','victory','hurt'] as const)[Math.floor(t/2)%6],time:t,reduced});
    drawShotPreview(c,this.h.id,this.w.id,this.skin.id,25,274,350,75,t,reduced);
    const rows = [
      ['英雄',this.h.name,(d:number)=>{this.h=cycle(HERO_LIST,this.h.id,d);}],
      ['武器',this.w.name,(d:number)=>{this.w=cycle(weapons,this.w.id,d);}],
      ['弹珠',this.skin.name,(d:number)=>{this.skin=cycle(BALL_SKIN_LIST,this.skin.id,d);}],
    ] as const;
    rows.forEach(([title,name,move],i) => {
      const y = 369+i*56;
      box(c,21,y,358,48,'#1c2544');
      action(c,add,24,y+3,48,42,'‹',()=>move(-1),'#2b395e','#fff',23);
      label(c,title,88,y+24,12,'#9aadd5');
      label(c,name,222,y+24,14,i===0 ? this.h.accentHex : '#fff','center',180);
      action(c,add,328,y+3,48,42,'›',()=>move(1),'#2b395e','#fff',23);
    });
    label(c,'试射不消耗道具，也不会更换出战装备',200,551,12,'#afbfdf','center');
    action(c,add,22,575,169,41,reduced?'特效 · 精简':'特效 · 完整',toggle);
    action(c,add,200,575,178,41,'返回工坊',close,aqua,ink);
  }
}

export function drawNodes(c: Ctx, s: GameSnapshot) {
  const p = s.protocol;
  if (!p) return;
  const invertedHint = p.hint.includes('反转');
  const pulse = 0.55 + 0.45 * Math.sin(Date.now() / 160);
  for (const n of p.nodes) {
    if (n.broken) continue;
    const x = GRID_OFFSET_X + n.col * CELL_SIZE;
    const y = GRID_OFFSET_Y + n.row * CELL_SIZE;
    const inverted = !n.friendly && invertedHint && p.owned.includes(n.id);
    const tint = inverted ? '#e879ff' : n.friendly ? aqua : hot;
    const detail = TRAP_DETAILS[n.id];
    const icon = detail?.icon ?? TRAPS[n.id]?.icon ?? '!';

    c.save();
    // Distinct shape language (not color-only):
    // - Friendly: rounded shield corner arc
    // - Enemy: sharp hazard corner bracket (+ danger dot for high-danger traps)
    // - Inverted: pulsing double-outline diamond warning
    c.strokeStyle = tint;
    c.lineWidth = inverted ? 2.8 : 2.3;
    if (inverted) {
      c.globalAlpha = 0.65 + 0.35 * pulse;
      c.strokeRect(x + 1.5, y + 1.5, CELL_SIZE - 3, CELL_SIZE - 3);
    } else if (n.friendly) {
      c.beginPath();
      c.moveTo(x + 2, y + 15);
      c.quadraticCurveTo(x + 2, y + 2, x + 15, y + 2);
      c.stroke();
    } else {
      c.beginPath();
      c.moveTo(x + 2, y + 16);
      c.lineTo(x + 2, y + 2);
      c.lineTo(x + 16, y + 2);
      c.stroke();
      if (detail?.danger === 'high') {
        c.fillStyle = '#ff4b6e';
        c.beginPath();
        c.arc(x + 7, y + 7, 3.2, 0, Math.PI * 2);
        c.fill();
      }
    }

    // Top plain-Chinese effect pill directly on the tile (no abstract icons to memorize!)
    const badgeText = inverted
      ? '反转!'
      : n.friendly
        ? (detail?.friendlyBadge ?? '增益')
        : (detail?.enemyBadge ?? '陷阱');
    const pillW = Math.min(CELL_SIZE - 4, 34);
    const pillX = x + CELL_SIZE - pillW - 1;
    box(c, pillX, y + 1, pillW, 15, inverted ? '#3a0e4d' : n.friendly ? '#0a2d36' : '#33121b', tint, n.friendly ? 7 : 3);
    label(c, badgeText, pillX + pillW / 2, y + 8.5, 9.5, inverted ? '#f7b8ff' : n.friendly ? '#8ffff0' : '#ffd0c4', 'center', pillW - 3);
    c.restore();
  }
}

export function drawProtocolInfo(c: Ctx, s: GameSnapshot, add: AddHit, close: () => void, openGuide?: () => void) {
  const p = s.protocol!;
  sheet(c,add,'逆火协议',close,hot);
  label(c,p.heat+' 热 · '+p.embers+' 火种(夜市花)',326,38,12,hot,'right',215);
  const active = p.nodes.filter(n => !n.broken);
  label(c,'本轮机关',24,78,15);
  label(c,'长按棋盘格子可查详情',374,78,11.5,'#8ef6ff','right');
  let y=96;
  const unique = active.filter((n,i) => active.findIndex(other => other.id===n.id && other.friendly===n.friendly)===i);
  for (const node of unique.slice(0, 4)) {
    const trap = TRAPS[node.id]!;
    const count = active.filter(n=>n.id===node.id && n.friendly===node.friendly).length;
    const inverted = !node.friendly && p.hint.includes('反转') && p.owned.includes(node.id);
    const tint = inverted ? '#e879ff' : node.friendly ? aqua : hot;
    box(c,21,y,358,34,'#202a48', inverted ? '#e879ff' : undefined);
    label(c,(trap.icon+' ')+trap.name+(count>1?' ×'+count:''),31,y+17,12,tint,'left',108);
    label(c,(inverted?'[反转] ':'')+(node.friendly ? trap.friendly : trap.desc),144,y+17,11.5,'#f0f5ff','left',224);
    y+=37;
  }
  if (!unique.length) label(c,'本轮机关已清除',30,y+16,13,aqua);
  y=Math.max(y+18,176);
  for (const [title,ids,tint] of [['我方收编',p.owned,aqua],['首领继承',p.inherited,hot]] as const) {
    label(c,title,26,y,13,tint);
    label(c,ids.map(id=>TRAPS[id]!.name).join('  +  ') || '待选择',371,y,13,'#e2e7ff','right');
    y+=26;
  }
  const relicSyns = getActiveRelicSynergies(p.relics);
  label(c,relicSyns.length ? `遗物 · 已激活 ${relicSyns.length} 项共鸣` : '遗物',26,y+12,14, relicSyns.length ? '#ffdf85' : '#fff');
  y+=28;
  for(const relic of p.relics) {
    box(c,21,y,358,32,'#202a48');
    label(c,relic,31,y+16,12,'#ffdf85');
    label(c,RELICS[relic]!,119,y+16,11.5,'#fff','left',247);
    y+=35;
  }
  for (const syn of relicSyns.slice(0, 2)) {
    box(c,21,y,358,30,'#2c2444','#ffcf66',8);
    label(c,`共鸣·${syn.name}`,31,y+15,11.5,'#ffdf78','left',105);
    label(c,syn.desc,140,y+15,11,'#fff','left',228);
    y+=33;
  }
  if (!p.relics.length) label(c,'在精英宝库或守关战后获得',26,y+14,12,'#bac7e6');
  const oath=p.route==='oath' && OATHS[s.wave];
  if (oath) label(c,oath.goal+' · '+oath.reward+' · 失败受 1 伤害',200,550,12.5,'#ffcf76','center',350);
  else if (p.oathsWon?.length) label(c,p.oathsWon.map(w=>OATHS[w]?.reward).join(' · '),200,550,12,'#ffcf76','center',350);
  if (openGuide) {
    action(c,add,22,573,132,41,'逆火百科',openGuide,'#26345c','#8ef6ff',14);
    action(c,add,164,573,214,41,'继续瞄准',close,aqua,ink,15);
  } else {
    action(c,add,22,573,356,41,'继续瞄准',close,aqua,ink);
  }
}

const choiceIcon: Record<string,string> = {
  elite:'trophy', forge:'plugin', market:'coin', chaos:'chaos_prism', supply:'gift',
  'buy:life':'heart', 'buy:shield':'shield', 'buy:relic':'crystal', 'buy:perk':'book',
  'buy:refresh':'dice', 'buy:blood_pact':'blood_overdrive', leave:'bag',
  'relic:折射法则':'prism_split', 'relic:破晓核心':'shield', 'relic:精准主义':'phase_pierce',
  'relic:超导回路':'overdrive_surge', 'relic:孤注一掷':'blood_overdrive',
  'relic:反向工程':'machine','relic:余烬回收':'fire','relic:时间锚点':'cryo_lock',
  'relic:破印长矛':'phantom_core', 'relic:斜角弹匣':'twin_volley',
  'relic:烈火引信':'fusion_inferno', 'relic:应急电容':'lightning',
  'take:hole':'void_implosion','take:volt':'lightning','take:prism':'prism_split',
  'take:lava':'fire','take:frost':'cryo_lock','take:bomb':'fusion_core','take:mirror':'twin_volley',
  'take:magnet':'gravity_well_shot','take:drain':'overdrive_surge','take:gate':'phantom_core',
  'take:ward':'shield','take:time':'crystal',
};

export function drawProtocolChoices(c:Ctx,s:GameSnapshot,add:AddHit,choose:(id:string)=>void) {
  const p=s.protocol!, choices=p.choices;
  const taking=choices[0]?.id.startsWith('take:');
  const gap=choices.length===4?10:14, height=taking ? 155 : choices.length===4 ? 103 : 115;
  let y=320-(choices.length*(height+gap)-gap)/2+19;
  label(c,taking?'收编机关':p.title,200,y-71,23,'#fff','center',350);
  label(c,taking?'另一枚将由终章首领继承':p.heat+' 热   ·   '+p.embers+' 火种   ·   '+s.coreHealth+' 生命   ·   '+s.coreShield+' 护盾',200,y-39,13,'#b5ccf3','center');
  for (const item of choices) {
    const tint=item.id==='oath' ? '#ffb951' : item.tag==='高危' || item.id==='chaos' ? hot : item.tag==='遗物' ? '#ffcf76' : aqua;
    const bg=c.createLinearGradient(20,y,380,y+height);
    bg.addColorStop(0,'#283357'); bg.addColorStop(1,'#141a35');
    box(c,18,y,364,height,bg,tint,16);
    box(c,33,y+20,62,62,'#111736','#43517b',16);
    drawEmblem(c,(item.id==='oath' ? OATHS[s.wave+1]?.icon : choiceIcon[item.id]) ?? 'spark',38,y+25,52);
    label(c,item.name,110,y+32,17,'#fff','left',149);
    label(c,item.tag+'  ›',360,y+32,13,tint,'right',92);
    if (taking) {
      const other=choices.find(i=>i!==item)!;
      const mine=TRAPS[item.id.slice(5)]!, foe=TRAPS[other.id.slice(5)]!;
      label(c,mine.friendly,110,y+65,13,aqua,'left',250);
      box(c,32,y+99,336,40,'#372238');
      label(c,'首领获得 '+foe.name,42,y+119,12,hot,'left',131);
      label(c,foe.desc,355,y+119,12,'#ffe0d6','right',175);
    } else {
      const oath=item.id==='oath' && OATHS[s.wave+1];
      const relicHint = item.id.startsWith('relic:') ? getRelicSynergyHint(p.relics, item.id.slice(6)) : null;
      const chars=Array.from(item.desc);
      const split=chars.length<=21?chars.length:Math.ceil(chars.length/2);
      const first=chars.slice(0,split).join(''), second=chars.slice(split).join('');
      label(c,oath ? oath.goal : first,110,y+61,13,'#d1dffb','left',251);
      if (oath || second) label(c,oath ? oath.reward : second,110,y+82,13,oath ? aqua : '#d1dffb','left',251);
      if (relicHint) {
        const activates = relicHint.startsWith('激活共鸣');
        label(c,relicHint,110,y+(second ? 101 : 85),11,activates ? '#c4ff28' : '#ffd87a','left',254);
      }
    }
    add(18,y,364,height,()=>choose(item.id));
    y+=height+gap;
  }
}


export function drawTurnReview(c:Ctx,s:GameSnapshot,add:AddHit,close:()=>void,replay:()=>void) {
  const p=s.protocol!, rows=p.history ?? [];
  const diagnosis = analyzeDefeat(s);
  sheet(c,add,'战斗复盘',close,hot);
  label(c,'种子 '+p.seed,316,38,12,'#b7c9ea','right',157);

  // Compact 1-second diagnosis strip
  box(c,20,66,360,64,s.victoryAchieved ? '#143844' : '#351f38',s.victoryAchieved ? aqua : hot,12);
  label(c,diagnosis.headline,32,85,14.5,s.victoryAchieved ? aqua : '#ff9f86','left',210);
  label(c,diagnosis.cause,368,85,11.5,'#dce6ff','right',140);
  if (diagnosis.tips[0]) {
    label(c,'✓ '+diagnosis.tips[0],32,110,12,'#d2ff85','left',336);
  }

  if (!rows.length) label(c,'本局还没有完成发射',200,310,16,'#b7c9ea','center');
  for (const [i,row] of rows.slice(0,4).entries()) {
    const y=142+i*101;
    const losses=row.sources.length>0;
    const tint=losses?'#ffad8e':aqua;
    box(c,20,y,360,92,losses?'#34213b':'#192b44',i===0?tint:undefined,10);
    label(c,'第 '+row.wave+' 波  ·  第 '+row.turn+' 发',33,y+19,13.5,'#fff');
    label(c,(row.rescued?'急救  ':'')+row.health+' 生命  '+row.shield+' 护盾',366,y+19,12.5,tint,'right');
    label(c,'击破 '+row.kills+'  ·  清陷阱 '+row.seals+'/'+row.totalSeals+'  ·  大招 '+row.casts+' 次',33,y+44,12,'#c9d6f2');
    const cause=[...row.sources];
    if(row.oath && !cause.includes('失约 −1')) cause.push(row.oath);
    label(c,cause.join('  ·  ') || '防线完好',33,y+69,12.5,tint,'left',334);
  }
  label(c,'复盘不计排名和奖励',200,557,12,'#b2c4e8','center');
  action(c,add,20,578,360,41,'重打同一种子',replay,aqua,ink,16);
}
