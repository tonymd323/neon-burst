import {district} from './wxSkyline';
import {body,compactDeck,DECK,fit,hitButton,lines,paging,panel,primary,quiet,rule,stage,text,type Deck} from './wxPanelKit';
import { icon, keycap, segments, sheetSurface, surface } from './wxChrome';
import { getWeeklyConfig, weeklyBest, weeklyTitle } from './wxWeekly';
import { BALL_SKIN_LIST, EQUIP_LIST, HERO_LIST, HERO_DEFS, EQUIP_DEFS } from '../game/meta';
import { analyzeDefeat, getActiveRelicSynergies, getRelicSynergyHint, TRAP_DETAILS } from '../game/mechanics';
import { OATHS, BUFFS, CONTRACTS, PRESETS, TRAPS, RELICS, protocolError, protocolHeat, protocolIncome, type ProtocolChoice, type ProtocolConfig } from '../game/protocol';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type GameSnapshot, type MetaState, type Tile } from '../game/types';
import { WX_SIEGE,SIEGE_EDITION,siegeLinkLive } from '../game/protocolSiege';
import { readLocal, writeLocal } from '../game/progress';
import { drawEmblem } from '../render/emblems';
import { drawHeroPortrait } from '../render/heroArt';
import { getArtImage } from '../render/artAssets';
import { drawShotPreview } from '../render/shotArt';
import { traceRoundedRect } from '../render/tileArt';

type Ctx = CanvasRenderingContext2D;
export type AddHit = (x: number, y: number, w: number, h: number, action: () => void) => void;
const weapons = EQUIP_LIST.filter(e => e.slot === 'weapon');
const lastKey = 'nb_wx_protocol_loadout_1';
const siegeLastKey = 'nb_wx_protocol_siege_loadout_1';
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
  if(fn)keycap(c,x,y,w,h,fill,'#41557b',Math.min(12,h/3),color.startsWith('#1')||color.startsWith('#0'));
  else surface(c,x,y,w,h,10,'#151e35','#343f5b');
  label(c, value, x + w / 2, y + h / 2, size, fn ? color : '#8894b4', 'center', w - 8);
  if (fn) add(x, y, w, h, fn);
}

function sheet(c: Ctx, add: AddHit, title: string, close: () => void, accent: string) {
  sheetSurface(c,7,8,386,624,accent);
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
  private advanced=WX_SIEGE;
  private tab = 0;
  private page = 0;
  private weeklyRecord: number | null = null;
  private note = '';
  private until = 0;
  private expanded: { name:string; desc:string } | null = null;
  private expandedPage=0;

  open(meta: MetaState, from?: ProtocolConfig) {
    this.tab = this.page = this.until = 0;this.expanded=null;this.expandedPage=0;
    this.weeklyRecord = weeklyBest();
    this.advanced=WX_SIEGE&&(from===undefined||from.edition===SIEGE_EDITION);
    let last = from;
    try { last ??= JSON.parse((this.advanced?readLocal(siegeLastKey):null) ?? readLocal(lastKey) ?? 'null'); } catch { /* discard obsolete preset */ }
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

  get unchangedZeroHeat() {
    const cfg=this.config;
    return !this.advanced && !protocolError(cfg) && !Object.keys(cfg.levels).length && !cfg.buffs.length && cfg.hero && cfg.weapon
      ? {hero:cfg.hero,weapon:cfg.weapon} : null;
  }
  commit(start:(v:ProtocolConfig)=>boolean) {
    const cfg=this.config;
    const chosen={...cfg,levels:{...cfg.levels},buffs:[...cfg.buffs],
      ...(this.advanced&&{edition:SIEGE_EDITION,practice:true})};
    if (!protocolError(chosen) && start(chosen)) {
      this.remember(chosen);
    }
  }

  remember(cfg:ProtocolConfig){writeLocal(cfg.edition===SIEGE_EDITION?siegeLastKey:lastKey,JSON.stringify(cfg));}

  drawResponsive(outer:Deck,best:number|null,close:()=>void,start:(v:ProtocolConfig)=>boolean,reduced:boolean){
    const cfg=this.config,heat=protocolHeat(cfg),warn=protocolError(cfg);
    const hero=HERO_DEFS[cfg.hero!],weapon=EQUIP_DEFS[cfg.weapon!];
    const explain=(name:string,desc:string)=>{this.expanded={name,desc};this.expandedPage=0;};
    if(this.expanded){
      const data=this.expanded;
      const back=()=>{this.expanded=null;this.expandedPage=0;};
      compactDeck(outer,262,d=>{
        const {c,w,h}=d;stage(d,DECK.orange,back);
        text(c,'契约详情',16,24,13,DECK.muted);
        text(c,data.name,16,59,22,DECK.orange);
        rule(c,16,80,w-32);
        c.font='600 14px sans-serif';
        const copy=lines(data.desc,w-32,v=>c.measureText(v).width);
        const count=Math.max(2,Math.floor((h-158)/20)),pages=Math.max(1,Math.ceil(copy.length/count));
        const page=Math.min(this.expandedPage,pages-1);
        copy.slice(page*count,(page+1)*count).forEach((t,i)=>text(c,t,16,105+i*20,14,DECK.muted,'left',false));
        if(pages>1)paging(d,h-106,page,pages,v=>{this.expandedPage=v;});
        quiet(d,16,h-55,w-32,'返回契约',back,DECK.orange);
      });
      return;
    }
    const extras=WX_SIEGE?44:0;
    const listY=162+extras, stride=52, foot=115;
    const per=Math.max(1,Math.min(5,Math.floor((outer.h-listY-foot)/stride)));
    const listLen=this.tab===0?CONTRACTS.length:this.tab===1?BUFFS.length:PRESETS.length+1;
    const pages=Math.max(1,Math.ceil(listLen/per));
    this.page=Math.max(0,Math.min(pages-1,this.page));
    const drawn=Math.min(per,listLen-this.page*per);
    compactDeck(outer,listY+drawn*stride+foot,d=>{
      const {c,w,h}=d;stage(d,DECK.orange,close);
      text(c,'逆火协议',16,25,21);
      const deckX=w-16, hot=heat>=32?'#f0a7ff':DECK.orange;
      icon(c,'fire',25,55,22,hot,true);
      fit(c,heat+' 热 · 15 波',42,56,w*.53-45,18,hot);
      fit(c,this.advanced?'第 3 波起新布阵':best===null?'尚未征服':'最高 '+best+' 热',deckX,56,w*.47,12,DECK.muted,'right');
      // Actual portrait and gun lead the small loadout strip; 44px row hits.
      rule(c,16,77,w-32);
      drawHeroPortrait(c,hero.id,15,83,31,{reduced,closeUp:true});
      const mid=Math.floor(w/2), im=getArtImage(`equip_${weapon.id}`);
      if(im)c.drawImage(im,mid+4,83,31,31);
      fit(c,(w<320?hero.name.split(' · ').at(-1):hero.name)+' ›',49,100,mid-56,12.5,hero.accentHex);
      fit(c,weapon.name+' ›',mid+39,100,w-mid-54,12,DECK.text);
      d.add(15,78,mid-18,44,()=>{cfg.hero=cycle(HERO_LIST,hero.id).id;});
      d.add(mid+3,78,w-mid-18,44,()=>{cfg.weapon=cycle(weapons,weapon.id).id;});
      if(WX_SIEGE){
        const ox=16,hw=(w-40)/2;
        hitButton(d,ox,122,hw,44,'进阶 · 不计榜',()=>{this.advanced=true;},this.advanced?'#553241':DECK.tile,DECK.orange,13);
        hitButton(d,ox+hw+8,122,hw,44,'原版 · 计榜',()=>{this.advanced=false;},this.advanced?DECK.tile:'#21484a',DECK.aqua,13);
      }
      const col=(w-32)/3;
      ['契约','增益 '+cfg.buffs.length+'/3','预设'].forEach((title,i)=>{
        const x=16+i*col;
        quiet(d,x,122+extras,col,title,()=>{this.tab=i;this.page=0;this.until=0;},this.tab===i?DECK.orange:DECK.muted,'center',13.5);
        if(this.tab===i)rule(c,x+9,153+extras,col-18,DECK.orange);
      });
      // The tabs have a full hit height. Their background doesn't need a box.
      for(let i=0;i<drawn;i++){
        const y=listY+i*stride,j=this.page*per+i,midY=y+30;
        const rowTop=y+13;
        rule(c,16,y+5,w-32);
        if(this.tab===0){
          const row=CONTRACTS[j]!,v=cfg.levels[row.id]??0,rx=w-122;
          text(c,row.name,16,midY-6,14);
          fit(c,(v?'当前 +'+row.heat[v-1]:'+ '+row.heat.join('/'))+' 热 · 详情 ›',16,midY+13,rx-22,12,v?DECK.orange:DECK.muted);
          d.add(16,rowTop-4,rx-20,44,()=>explain(row.name,row.desc));
          box(c,rx,midY-20,106,40,'#202d42',undefined,8);
          segments(c,rx+40,midY+12,26,3,row.heat.length,v,DECK.orange);
          quiet(d,rx,midY-22,44,'−',v?()=>{if(v>1)cfg.levels[row.id]=v-1;else delete cfg.levels[row.id];}:null,DECK.muted,'center',18);
          text(c,String(v),rx+53,midY,13,v?DECK.orange:DECK.text,'center');
          quiet(d,rx+62,midY-22,44,'+',v<row.heat.length?()=>{cfg.levels[row.id]=v+1;}:null,DECK.orange,'center',18);
        }else if(this.tab===1){
          const row=BUFFS[j]!,selected=cfg.buffs.includes(row.id);
          text(c,row.name,16,midY-6,14);
          text(c,'减 '+row.cost+' 热 · 详情 ›',16,midY+13,12,DECK.muted);
          d.add(16,rowTop-4,w-113,44,()=>explain(row.name,row.desc));
          quiet(d,w-91,midY-22,75,selected?'已选':'选用',()=>{
            if(selected)cfg.buffs=cfg.buffs.filter(id=>id!==row.id);
            else if(cfg.buffs.length<3)cfg.buffs.push(row.id);
            else {this.note='最多携带 3 个增益';this.until=Date.now()+1600;}
          },selected?DECK.aqua:DECK.text);
        }else if(j<PRESETS.length){
          const pre=PRESETS[j]!;
          text(c,pre.name,16,midY,15);
          text(c,protocolHeat(pre.config)+' 热  ›',w-16,midY,13,DECK.orange,'right');
          d.add(16,rowTop-4,w-32,44,()=>{
            cfg.levels={...pre.config.levels};cfg.buffs=[...pre.config.buffs];this.tab=this.page=0;
          });
        }else{
          const week=getWeeklyConfig();
          text(c,weeklyTitle(),16,midY-5,14,DECK.aqua);
          text(c,this.weeklyRecord?'最佳 '+this.weeklyRecord+' 发 · 同局挑战':'同局挑战 ›',16,midY+13,12,DECK.muted);
          d.add(16,rowTop-4,w-32,44,()=>{start(week);});
        }
      }
      const cy=h-95;
      rule(c,16,cy,w-32);
      quiet(d,16,cy,52,'清空',()=>{cfg.levels={};cfg.buffs=[];this.until=0;});
      if(pages>1){
        quiet(d,w-160,cy,44,'‹',this.page?()=>{this.page--;}:null,DECK.text,'center',21);
        text(c,(this.page+1)+' / '+pages,w-93,cy+22,12,DECK.muted,'center');
        quiet(d,w-62,cy,44,'›',this.page+1<pages?()=>{this.page++;}:null,DECK.text,'center',21);
      }
      if(warn||this.until>Date.now()){
        // The status line never overlaps the live controls below.
        box(c,16,cy-17,w-32,18,'#352737',undefined,4);
        fit(c,warn||this.note,w/2,cy-8,w-42,12,DECK.orange,'center');
      }
      primary(d,16,h-50,w-32,(this.advanced?'开始进阶 · ':'开始挑战 · ')+heat+' 热',warn?null:()=>this.commit(start),DECK.orange,44);
    });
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
      label(c,this.weeklyRecord ? '最佳 '+this.weeklyRecord+' 发  ›' : '同局挑战  ›',366,y+27,14,aqua,'right');
      add(20,y,360,54,()=>start(getWeeklyConfig()));
    }
    action(c,add,20,510,86,35,'清空',()=>{config.levels={};config.buffs=[];this.until=0;});
    if (pages > 1) {
      action(c,add,181,510,56,35,'‹',() => { this.page=(this.page+pages-1)%pages; });
      label(c,(this.page+1)+' / '+pages,281,528,13,'#c3cfed','center');
      action(c,add,324,510,56,35,'›',() => { this.page=(this.page+1)%pages; });
    }
    label(c,warn || (this.until>Date.now() ? this.note : '15 波决战  ·  英雄与武器统一 Lv.3'),200,560,12,warn ? '#ff9273' : '#b2c4e8','center',350);
    action(c,add,20,578,360,41,'开始挑战   ·   '+heat+' 热',warn ? null : () => this.commit(start),hot,ink,16);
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
  draw(c: Ctx, add: AddHit, close: () => void, reduced: boolean, toggle: () => void, closeLabel='返回工坊') {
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
    action(c,add,200,575,178,41,closeLabel,close,aqua,ink);
  }
}

export function drawNodes(c: Ctx, s: GameSnapshot, quiet=false) {
  const p = s.protocol;
  if (!p) return;
  const invertedHint = p.hint.includes('反转');
  const pulse = quiet ? 1 : 0.55 + 0.45 * Math.sin(Date.now() / 160);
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

export function drawSiegeLinks(c:Ctx,s:GameSnapshot,tiles:readonly Tile[]):void{
  const plan=s.protocol?.siege;
  if(!plan)return;
  for(const [i,link] of plan.links.entries()){
    if(!siegeLinkLive(link,tiles))continue;
    const hull=tiles.find(t=>t.id===link.target), fuse=tiles.find(t=>t.id===link.relay);
    if(!hull||!fuse)continue;
    const tint=i===0?'#ffd86d':'#e0a2ff', letter=i===0?'A':'B';
    const at=(t:Tile)=>({x:GRID_OFFSET_X+t.col*CELL_SIZE+15,y:GRID_OFFSET_Y+(t.row+t.heightCells)*CELL_SIZE+2});
    const source=at(hull), relay=at(fuse);
    c.save();c.strokeStyle=tint;c.lineWidth=1.25;c.globalAlpha=.42;
    c.beginPath();c.moveTo(source.x,source.y);c.lineTo(relay.x,relay.y);c.stroke();
    c.restore();
    box(c,source.x-13,source.y-5,26,11,'#262035',tint,3);
    label(c,'锁 '+letter,source.x,source.y+.5,9,tint,'center',23);
    box(c,relay.x-13,relay.y-5,26,11,'#262035',tint,7);
    label(c,'线 '+letter,relay.x,relay.y+.5,9,tint,'center',23);
  }
}

export function drawProtocolInfo(c: Ctx, s: GameSnapshot, add: AddHit, close: () => void, openGuide?: () => void) {
  const p = s.protocol!;
  sheet(c,(x,y,w,h,fn)=>add(x-7,y-8,w+14,h+16,fn),'逆火协议',close,hot);
  label(c,p.heat+' 热 · '+p.embers+' 火种(夜市花)',322,38,14.5,hot,'right',193);
  const active = p.nodes.filter(n => !n.broken);
  const siege=p.siege;
  label(c,siege?'破阵进阶 · 链锁':'本轮机关',24,78,15);
  label(c,'长按棋盘格子可查详情',374,78,14,'#8ef6ff','right');
  let y=96;
  if(siege){
    const staged=siege.wave===10||siege.wave===15;
    label(c,staged?'首球碰「线」，可当杆破首领锁':siege.pressure?'首球碰「线」或借墙撞「锁」，可断警':'击破「线」解锁，或借墙撞「锁」',25,106,15,'#ffd86d');
    label(c,staged?'也可首球借墙撞外侧「锁」；连带清除则下杆解锁。':siege.pressure?'没断警且未清场：扣 25 超载，可能再受 1 伤。':'正门减伤，拆线或借墙都能打开。',25,129,13,'#cde1fa','left',347);
    if(siege.pressure)label(c,'先断警才触发击杀回盾；清场可以避伤。',25,148,12,'#cde1fa');
    y=siege.pressure?162:145;
  }
  const unique = active.filter((n,i) => active.findIndex(other => other.id===n.id && other.friendly===n.friendly)===i);
  for (const node of unique.slice(0, 4)) {
    const trap = TRAPS[node.id]!;
    const count = active.filter(n=>n.id===node.id && n.friendly===node.friendly).length;
    const inverted = !node.friendly && p.hint.includes('反转') && p.owned.includes(node.id);
    const tint = inverted ? '#e879ff' : node.friendly ? aqua : hot;
    box(c,21,y,358,34,'#202a48', inverted ? '#e879ff' : undefined);
    label(c,(trap.icon+' ')+trap.name+(count>1?' ×'+count:''),31,y+17,14,tint,'left',108);
    label(c,(inverted?'[反转] ':'')+(node.friendly ? trap.friendly : trap.desc),144,y+17,14,'#f0f5ff','left',224);
    y+=37;
  }
  if (!unique.length) label(c,'本轮机关已清除',30,y+16,13,aqua);
  y=Math.max(y+18,176);
  for (const [title,ids,tint] of [['我方收编',p.owned,aqua],['首领继承',p.inherited,hot]] as const) {
    label(c,title,26,y,15,tint);
    label(c,ids.map(id=>TRAPS[id]!.name).join('  +  ') || '待选择',371,y,14,'#e2e7ff','right',269);
    y+=26;
  }
  const relicSyns = getActiveRelicSynergies(p.relics);
  label(c,relicSyns.length ? `遗物 · 已激活 ${relicSyns.length} 项共鸣` : '遗物',26,y+12,14, relicSyns.length ? '#ffdf85' : '#fff');
  y+=28;
  for(const relic of p.relics) {
    box(c,21,y,358,32,'#202a48');
    label(c,relic,31,y+16,14,'#ffdf85');
    label(c,RELICS[relic]!,119,y+16,14,'#fff','left',247);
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
    action(c,add,22,566,132,54,'逆火百科',openGuide,'#26345c','#8ef6ff',17);
    action(c,add,164,566,214,54,'继续瞄准',close,aqua,ink,17);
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

// Derive the actual net award with the engine's rounding, without mutating
// embers, the offer itself, or a restored offer from an older checkpoint.
export function emberPreview(s:GameSnapshot,gross:number) {
  const preview={...s.protocol!,embers:0};
  protocolIncome(preview,gross);
  return preview.embers;
}

export function protocolChoiceLines(s:GameSnapshot,item:ProtocolChoice):[string,string] {
  switch (item.id) {
    case 'market': return ['先领 '+emberPreview(s,20)+' 火种','再进夜市挑选强化'];
    case 'supply': return ['本局主球 +2，刷新次数 +1',''];
    case 'chaos': return ['用 1 盾换一项高级技能','同时充满超载'];
    case 'buy:blood_pact': {
      const now=Math.floor(s.overdriveCharge);
      return ['用 1 盾换 '+emberPreview(s,65)+' 火种',
        now>=100?'超载已满，不再增加':'超载 '+now+'% → '+Math.min(100,now+40)+'%'];
    }
  }
  // Keep each effect together (including quantities and their units).
  const line=item.desc.replace(/。$/,'');
  if (line.length>16) {
    const at=line.search(/[。，；]/);
    if (at>0 && at<line.length-1) return [line.slice(0,at),line.slice(at+1)];
  }
  return [line,''];
}

type RouteFact={left:string;right:string;risk?:string;plain?:boolean};
/** Read-only copy of the rules already resolved by the engine for this offer. */
export function routeFact(s:GameSnapshot,item:ProtocolChoice):RouteFact {
  const p=s.protocol!;
  if(item.id==='oath'){
    const oath=OATHS[s.wave+1];
    if(oath)return {left:oath.goal,right:oath.reward,risk:item.tag};
  }
  switch(item.id){
    case 'elite':return {left:'本波增派精英',right:'守住后可选遗物'};
    case 'forge':return {left:'直接进入组件三选一',right:'塑形、触发或载荷'};
    case 'market':return {left:'先领 '+emberPreview(s,20)+' 火种',right:'夜市兑换强化'};
    case 'supply':return {left:'无额外代价',right:'主球 +2 · 刷新 +1'};
    case 'chaos':return {left:'消耗 1 护盾',right:'高级技能＋满超载'};
    case 'buy:blood_pact':{
      const [left,right]=protocolChoiceLines(s,item);
      return {left,right};
    }
    case 'twin_volley':
    case 'perk:twin_volley':
    case 'choose:twin_volley':
      if(s.weaponRemodels.includes('remodel_pierce_lance'))return {
        left:'贯星已关闭额外侧射',right:'仍可用于羁绊'};
  }
  if(item.id.startsWith('buy:'))return {left:'花费 '+item.tag,right:item.desc};
  if(item.id.startsWith('take:')){
    const mine=TRAPS[item.id.slice(5)],foe=TRAPS[p.choices.find(i=>i!==item)?.id.slice(5)??''];
    if(mine&&foe)return {left:mine.friendly,right:'首领继承 '+foe.name,risk:foe.desc};
  }
  const [left,right]=protocolChoiceLines(s,item);
  return {left,right,plain:true,
     risk:item.id.startsWith('relic:')?(getRelicSynergyHint(p.relics,item.id.slice(6))??undefined):undefined};
}

export function drawResponsiveProtocolChoices(outer:Deck,s:GameSnapshot,choose:(id:string)=>void,status?:string,skip?:()=>void) {
  const p=s.protocol!,choices=p.choices;
  if(!choices.length)return;
  const taking=choices[0]?.id.startsWith('take:');
  const start=outer.h<470?75:88,gap=8,n=choices.length;
  const natural=taking?142:n===4?100:112;
  compactDeck(outer,start+n*natural+(n-1)*gap+13,d=>{
    const {c,w,h,add}=d;
    sheetSurface(c,0,0,w,h,DECK.orange);
    district(c,'protocol',1,1,w-2,start-10,16);
    const title=taking?'收编机关':p.title;
    fit(c,title,16,start*.30,w-(skip?125:40),19,DECK.text);
    if(skip)hitButton(d,w-99,6,87,44,'跳过引导',skip,'#111d3ee8',DECK.text,12);
    const seal=p.oathResult?.text;
    const note=taking?'另一枚由终章首领继承':status||(seal&&s.wave===2?seal:
      p.heat+' 热 · '+p.embers+' 火种 · '+s.coreHealth+' 生命 · '+s.coreShield+' 护盾');
    fit(c,note,16,start*.64,w-32,12,DECK.text);
    const rowH=Math.floor((h-start-13-gap*(n-1))/n);
    choices.forEach((item,i)=>{
      const f=routeFact(s,item), y=start+i*(rowH+gap);
      const oath=item.id==='oath',cost=item.id==='chaos'||item.id==='buy:blood_pact';
      const danger=oath||cost||item.id==='elite', color=danger?DECK.orange:DECK.aqua;
      const narrow=w<326, x=narrow?59:74, budget=w-24-x;
      const size=narrow?30:38, cx=x-(narrow?24:31), cy=y+rowH/2;
      const fill=c.createLinearGradient(11,y,w-11,cy);
      fill.addColorStop(0,danger?'#4b3045':'#21465e');
      fill.addColorStop(.5,danger?'#30243f':'#182947');fill.addColorStop(1,'#14203b');
      surface(c,11,y,w-22,rowH,13,fill,danger?'#93596b':'#36567b');
      const ico=(oath?OATHS[s.wave+1]?.icon:choiceIcon[item.id])??(taking?TRAPS[item.id.slice(5)]?.icon:'spark');
      surface(c,cx-size/2-3,cy-size/2-3,size+6,size+6,12,'#09152fb0',color+'6b');
      drawEmblem(c,ico??'spark',cx-size/2,cy-size/2,size);

      // Centre the actual line count. Keep the price, condition and failure
      // rule visible before tapping, even on a four-route, 320 px phone.
      const rows:{copy:string;tone:string}[]=[];
      const wrap=(value:string,tone:string)=>{
        c.font='800 12.5px sans-serif';
        for(const copy of lines(value,budget,t=>c.measureText(t).width))rows.push({copy,tone});
      };
      if(f.plain)wrap([f.left,f.right].filter(Boolean).join('，'),DECK.muted);
      else {
        const head=oath?'条件：':taking?'我方：':cost?'代价：':'';
        if(taking)wrap(head+f.left,DECK.muted);
        else rows.push({copy:head+f.left,tone:danger?DECK.orange:DECK.muted});
        rows.push({copy:(oath?'成功：':'')+f.right,tone:DECK.aqua});
      }
      if(f.risk)wrap(f.risk,f.plain?DECK.gold:DECK.orange);
      const step=Math.min(20,(rowH-27)/Math.max(1,rows.length));
      const base=cy-(step*rows.length+3)/2;
      fit(c,item.name,x,base,budget-17,16,DECK.text);
      icon(c,'next',w-29,base,14,color);
      rows.forEach(({copy,tone},j)=>fit(c,copy,x,base+3+(j+1)*step,budget,12.5,tone));
      add(11,y,w-22,rowH,()=>choose(item.id));
    });
  },{width:390});
}

export function drawProtocolChoices(c:Ctx,s:GameSnapshot,add:AddHit,choose:(id:string)=>void) {
  const p=s.protocol!, choices=p.choices;
  const taking=choices[0]?.id.startsWith('take:');
  const gap=choices.length===4?10:14, height=taking ? 155 : choices.length===4 ? 103 : 115;
  let y=320-(choices.length*(height+gap)-gap)/2+19;
  label(c,taking?'收编机关':p.title,200,y-71,23,'#fff','center',350);
  label(c,taking?'另一枚将由终章首领继承':p.heat+' 热   ·   '+p.embers+' 火种   ·   '+s.coreHealth+' 生命   ·   '+s.coreShield+' 护盾',200,y-39,15,'#c4d9ff','center',356);
  for (const item of choices) {
    const tint=item.id==='oath' ? '#ffb951' : item.tag==='高危' || item.id==='chaos' || item.id==='buy:blood_pact' ? hot : item.tag==='遗物' ? '#ffcf76' : aqua;
    const bg=c.createLinearGradient(20,y,380,y+height);
    bg.addColorStop(0,'#283357'); bg.addColorStop(1,'#141a35');
    box(c,18,y,364,height,bg,tint,16);
    box(c,33,y+20,62,62,'#111736','#43517b',16);
    drawEmblem(c,(item.id==='oath' ? OATHS[s.wave+1]?.icon : choiceIcon[item.id]) ?? 'spark',38,y+25,52);
    label(c,item.name,110,y+32,19,'#fff','left',149);
    label(c,item.tag+'  ›',360,y+32,15,tint,'right',98);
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
      const [first,second]=protocolChoiceLines(s,item);
      label(c,oath ? oath.goal : first,110,y+61,15.5,'#dbe7ff','left',251);
      if (oath || second) label(c,oath ? oath.reward : second,110,y+82,15.5,oath ? aqua : '#dbe7ff','left',251);
      if (relicHint) {
        const activates = relicHint.startsWith('激活共鸣');
        label(c,relicHint,110,y+(second ? 101 : 85),11,activates ? '#c4ff28' : '#ffd87a','left',254);
      }
    }
    add(18,y,364,height,()=>choose(item.id));
    y+=height+gap;
  }
}


export function drawResponsiveReview(d:Deck,s:GameSnapshot,close:()=>void,replay:()=>void,pg:number,go:(n:number)=>void){
  const {c,w,h}=d,p=s.protocol!,summary=analyzeDefeat(s),rows=(p.history??[]).slice(0,4);
  panel(d,'战斗复盘',close,DECK.orange);
  text(c,'种子 '+p.seed,16,63,13,DECK.muted);
  box(c,12,78,w-24,75,s.victoryAchieved?'#19444b':'#34273f',s.victoryAchieved?DECK.aqua:DECK.orange,12);
  text(c,summary.headline,21,95,15,s.victoryAchieved?DECK.aqua:DECK.orange);
  body(c,summary.cause,21,115,w-42,12,DECK.text,1);
  if(summary.tips[0])body(c,summary.tips[0],21,135,w-42,12,DECK.muted,1);
  const base=162,stride=73,per=Math.max(1,Math.floor((h-278)/stride));
  const pages=Math.max(1,Math.ceil(rows.length/per)),page=Math.max(0,Math.min(pages-1,pg));
  if(!rows.length)body(c,'本局还没有完成发射。',18,196,w-36,14);
  rows.slice(page*per,(page+1)*per).forEach((r,i)=>{
    const y=base+i*stride, losses=r.sources.length>0,tone=losses?DECK.orange:DECK.aqua;
    box(c,12,y,w-24,68,losses?'#34243a':DECK.tile,DECK.border,10);
    text(c,'第 '+r.wave+' 波 · 第 '+r.turn+' 发',21,y+14,13);
    text(c,(r.rescued?'急救 · ':'')+r.health+' 生命 · '+r.shield+' 护盾',w-21,y+14,12,tone,'right');
    body(c,'击破 '+r.kills+' · 清陷阱 '+r.seals+'/'+r.totalSeals+' · 大招 '+r.casts+' 次',21,y+33,w-42,12,DECK.text,1);
    const cause=[...r.sources];
    if(r.oath&&!cause.includes('失约 −1'))cause.push(r.oath);
    body(c,cause.join(' · ')||'防线完好',21,y+51,w-42,12,tone,1);
  });
  if(pages>1)paging(d,h-110,page,pages,go);
  text(c,'重打不计正式榜、不领奖励',w/2,h-58,12,DECK.muted,'center');
  hitButton(d,13,h-48,w-26,44,'重打同一种子',replay,DECK.aqua,DECK.ink,16);
}

export function drawTurnReview(c:Ctx,s:GameSnapshot,add:AddHit,close:()=>void,replay:()=>void,enlarged=false) {
  const p=s.protocol!, rows=p.history ?? [];
  const diagnosis = analyzeDefeat(s);
  sheet(c,add,'战斗复盘',close,hot);
  label(c,'种子 '+p.seed,316,38,12,'#b7c9ea','right',157);

  box(c,20,66,360,enlarged?72:64,s.victoryAchieved ? '#143844' : '#351f38',s.victoryAchieved ? aqua : hot,12);
  label(c,diagnosis.headline,32,87,enlarged?16:14.5,s.victoryAchieved ? aqua : '#ff9f86','left',210);
  label(c,diagnosis.cause,368,87,enlarged?14:11.5,'#dce6ff','right',140);
  if (diagnosis.tips[0]) label(c,'✓ '+diagnosis.tips[0],32,114,enlarged?15:12,'#d2ff85','left',336);

  if (!rows.length) label(c,'本局还没有完成发射',200,310,enlarged?18:16,'#b7c9ea','center');
  for (const [i,row] of rows.slice(0,4).entries()) {
    const y=enlarged?151+i*89:142+i*101;
    const losses=row.sources.length>0;
    const tint=losses?'#ffad8e':aqua;
    box(c,20,y,360,enlarged?80:92,losses?'#34213b':'#192b44',i===0?tint:undefined,10);
    label(c,'第 '+row.wave+' 波  ·  第 '+row.turn+' 发',33,y+18,enlarged?16:13.5,'#fff');
    label(c,(row.rescued?'急救  ':'')+row.health+' 生命  '+row.shield+' 护盾',366,y+18,enlarged?14.5:12.5,tint,'right');
    label(c,'击破 '+row.kills+'  ·  清陷阱 '+row.seals+'/'+row.totalSeals+'  ·  大招 '+row.casts+' 次',33,y+(enlarged?42:44),enlarged?14:12,'#c9d6f2','left',334);
    const cause=[...row.sources];
    if(row.oath && !cause.includes('失约 −1')) cause.push(row.oath);
    label(c,cause.join('  ·  ') || '防线完好',33,y+(enlarged?64:69),enlarged?14.5:12.5,tint,'left',334);
  }
  label(c,'复盘不计排名和奖励',200,enlarged?529:557,enlarged?15.5:12,'#b2c4e8','center');
  action(c,add,20,enlarged?551:578,360,enlarged?64:41,'重打同一种子',replay,aqua,ink,enlarged?21:16);
}
