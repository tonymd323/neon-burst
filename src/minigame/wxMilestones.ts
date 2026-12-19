import { body, DECK, hitButton, panel, text, type Deck } from './wxPanelKit';
import type { GameSnapshot } from '../game/types';
import { drawEmblem } from '../render/emblems';
import { LEGACY_PRACTICE } from './cohesionPolicy';
import { readWxText,writeWxText } from './wxCheckpoint';
import { getWx } from './wxShim';
import { action, box, label, type AddHit } from './wxViews';

const KEY='neon_burst_wx_challenge_marks_v1';
const PREVIOUS='neon_burst_wx_chronicle_v1';
export const MARKS=[
 {id:'zen',name:'流光落墨',title:'禅意泼墨',goal:'正常对局至少守过 3 波，再结算',color:'#c4ff17',icon:'prism_rainbow'},
 {id:'crisis',name:'六波守线',title:'涂地肉鸽',goal:'正赛守过 6 波，或通关六波练习',color:'#ff68ab',icon:'storm_matrix'},
 {id:'protocol',name:'逆火破阵',title:'逆火协议',goal:'无辅助通关原版 15 波逆火协议',color:'#ffad79',icon:'fusion_inferno'},
 {id:'weekly',name:'准星留痕',title:'本周一杆',goal:'任一期在限杆内击破标靶',color:'#77ffe9',icon:'book'},
] as const;
type Id=(typeof MARKS)[number]['id'];
type State={schema:1;earned:Id[];active:Id|null};
type ShortBest={waves:number;score:number};
const ZERO=():State=>({schema:1,earned:[],active:null});
function known(s:unknown):s is Id{return typeof s==='string' && MARKS.some(m=>m.id===s);}
const same=(x:object,n:string)=>!!x && typeof x==='object' && !Array.isArray(x) && Object.keys(x).sort().join(',')===n;
type Ctx=CanvasRenderingContext2D;
export type SixBestReceipt = ShortBest & { updated: boolean };
export interface NewPracticeMark {
  readonly badge: (typeof MARKS)[number];
  readonly status: 'ready' | 'shown' | 'unsaved' | 'locked';
  show(): void;
}

// Missing is distinct from a native read error or a non-text slot. A practice
// result must not replace a malformed record, or announce a write on faith.
function readSlot(key: string): string | null | undefined {
  try {
    const wx = getWx();
    if (!wx) return globalThis.localStorage?.getItem(key);
    if (!wx.getStorageSync) return undefined;
    const raw = wx.getStorageSync(key);
    if (raw === '' || raw === undefined) return null;
    return typeof raw === 'string' ? raw : undefined;
  } catch { return undefined; }
}

function parseBest(raw: string | null | undefined): ShortBest | null {
  if (!raw || raw.length > 70) return null;
  try {
    const v = JSON.parse(raw) as ShortBest;
    return same(v, 'score,waves') && Number.isSafeInteger(v.waves) && v.waves >= 0 && v.waves <= 6 &&
      Number.isSafeInteger(v.score) && v.score >= 0 && v.score <= 1e9 ? v : null;
  } catch { return null; }
}

/** The optional one-tap cosmetic is shown only on first unlock. A best score
 * is not a currency and does not authorize changing the displayed badge. */
export function drawNewPracticeMark(c: Ctx, add: AddHit, receipt: NewPracticeMark | null | undefined,
  right: number, y: number, available: number) {
  if (!receipt || available < 104) return;
  const w = Math.min(144, available), x = right - w;
  const { badge, status } = receipt;
  const ready = status === 'ready', saved = status !== 'unsaved';
  const color = saved ? badge.color : '#ffbf9b';
  box(c, x, y, w, 40, ready ? '#293656' : '#141e35', ready ? color : '#465178', 10);
  const emblem = saved && w >= 122 && drawEmblem(c, badge.icon, x + 6, y + 7, 26);
  const mid = x + (w + (emblem ? 28 : 0)) / 2;
  const fit = w - (emblem ? 37 : 10);
  label(c, saved ? '新纪念 · ' + badge.name : '纪念未保存', mid, y + 12, 11.5, color, 'center', fit);
  label(c, ready ? '在大厅展示' : status === 'shown' ? '已在大厅展示'
    : status === 'locked' ? '暂时无法展示' : '可继续练习',
    mid, y + 28, 11, ready ? '#fff' : '#b9c8ed', 'center', fit);
  if (ready) add(x, y, w, 40, () => receipt.show());
}

export function markForResult(s:GameSnapshot): Id|null {
 if(s.phase!=='GAME_OVER' || s.score<=0 || s.assisted || s.protocol?.config.practice)return null;
 if(s.protocol)return s.victoryAchieved&&s.wave===15?'protocol':null;
 return s.mode==='zen'&&s.wave>=4?'zen':s.mode==='roguelite'&&s.wave>=7?'crisis':null;
}
function oldP4():{stamps:string[];modes:string[]}{
  const t=readWxText(LEGACY_PRACTICE+PREVIOUS),stamps:string[]=[],modes:string[]=[];
  if(t && t.length<190000)try{
    const b=JSON.parse(t);
    if(b.schema===1 && b.pages && typeof b.pages==='object')for(const [key,title] of [
      ['jade-tide-v1','青潮'],['petal-echo-v1','樱影'],['amber-circuit-v1','暖光'],['orbit-ink-v1','星轨'],
    ] as const) {
      const row=b.pages[key];
      if(row && ['zen','crisis','protocol'].some(m=>row[m]?.stage===3))stamps.push(title);
    }
  }catch{ /* old display is not a migration */ }
  for(const [id,name] of [['zen','禅意'],['crisis','肉鸽'],['protocol','逆火']] as const){
    const raw=readWxText(LEGACY_PRACTICE+'neon_burst_wx_remix_v1:'+id);
    if(!raw || raw.length>=24000)continue;
    try{
      const v=JSON.parse(raw);
      if(v.version===1 && Number.isSafeInteger(v.wins) && v.wins>=0 && v.wins<=100000000 &&
         Number.isSafeInteger(v.best) && v.best>=0 && v.best<=15){
        if(v.wins>0 || v.best>0)modes.push(name+' '+(id==='zen'?'作品 '+v.wins:'旧试验达 '+v.best+' 波'));
      }
    }catch{ /* preserve */ }
  }
  return {stamps,modes};
}

export class WxMilestones {
 private record=ZERO();
 private observed:string|null=null;
 private locked=false;
 private archive:ReturnType<typeof oldP4>|undefined;
 // Transient proof for the current result panel only; never part of State.
 private freshFormal: { runId: string; mark: Id } | null = null;
 private bestKey=KEY+':six-best';
 constructor(){
  const raw=readSlot(KEY);
  if(raw===undefined){this.locked=true;return;}
  this.observed=raw;
  if (raw && raw.length > 320) { this.locked = true; return; }
  if(raw)try{
   const r=JSON.parse(raw) as State;
   if(!same(r,'active,earned,schema') || r.schema!==1 || !Array.isArray(r.earned) ||
      r.earned.length>MARKS.length || r.earned.some(x=>!known(x)) ||
      new Set(r.earned).size!==r.earned.length || (r.active!==null && !r.earned.includes(r.active))) {this.locked=true;return;}
   this.record=r;
  }catch{this.locked=true;}
 }
 get selected(){return MARKS.find(m=>m.id===this.record.active);}
 get count(){return this.record.earned.length;}
 get protected(){return this.locked;}
 private put(next:State) {
  if(this.locked)return false;
  if(readSlot(KEY)!==this.observed){this.locked=true;return false;}
  const raw=JSON.stringify(next);
  if(!writeWxText(KEY,raw) || readSlot(KEY)!==raw){this.locked=true;return false;}
  this.observed=raw;this.record=next;return true;
 }
 award(mark: Id, runId?: string): boolean {
   if (this.freshFormal?.runId !== runId) this.freshFormal = null;
   if (this.record.earned.includes(mark)) return true;
   const saved = this.put({ schema: 1, earned: [...this.record.earned, mark], active: this.record.active });
   if (saved && runId && mark !== 'weekly') this.freshFormal = { runId, mark };
   return saved;
 }
 newFormalMark(runId: string): (typeof MARKS)[number] | null {
   const fresh = this.freshFormal;
   if (!fresh || fresh.runId !== runId) return null;
   return MARKS.find(m => m.id === fresh.mark) ?? null;
 }
 setActive(id:Id):boolean {
  if(!this.record.earned.includes(id))return false;
  return this.put({...this.record,active:this.record.active===id?null:id});
 }
 awardPractice(id: 'weekly' | 'crisis'): NewPracticeMark | null {
   if (this.record.earned.includes(id)) return null;
   const saved = this.award(id), owner = this;
   return {
     badge: MARKS.find(mark => mark.id === id)!,
     get status() {
       if (!saved) return 'unsaved' as const;
       if (owner.selected?.id === id) return 'shown' as const;
       return owner.protected ? 'locked' as const : 'ready' as const;
     },
     show() {
       if (saved && !owner.protected && owner.selected?.id !== id) owner.setActive(id);
     },
   };
 }
 get best(): ShortBest | null { return parseBest(readSlot(this.bestKey)); }
 recordSix(waves: number, score: number): SixBestReceipt | null {
  if (!Number.isSafeInteger(waves) || waves < 0 || waves > 6 ||
      !Number.isSafeInteger(score) || score < 0 || score > 1e9) return null;
  const raw = readSlot(this.bestKey), before = parseBest(raw);
  if (raw !== null && !before) return null;
  if (before && (waves < before.waves || (waves === before.waves && score <= before.score))) {
    return { ...before, updated: false };
  }
  const text = JSON.stringify({ waves, score });
  if (readSlot(this.bestKey) !== raw || !writeWxText(this.bestKey, text) || readSlot(this.bestKey) !== text) return null;
  return { waves, score, updated: true };
 }
 ribbon(c:Ctx,x:number,y:number){
   const t=this.selected;
   if(!t)return;
   box(c,x,y,23,23,'#19213b',t.color,7);
   drawEmblem(c,t.icon,x+3,y+3,17);
 }
 drawResponsive(d:Deck,back:()=>void,workshop:()=>void,codex:()=>void,rank:()=>void){
  const {c,w,h,add}=d;
  panel(d,'挑战纪念',back,DECK.gold);
  text(c,this.count+' / '+MARKS.length+' 枚 · 徽章不加战力',16,63,13,DECK.muted);
  const y0=81,stride=Math.min(83,Math.floor((h-192)/4));
  MARKS.forEach((m,i)=>{
    const y=y0+i*stride,owned=this.record.earned.includes(m.id),active=this.record.active===m.id;
    box(c,10,y,w-20,stride-5,DECK.tile,active?m.color:DECK.border,10);
    drawEmblem(c,m.icon,18,y+11,24);
    text(c,m.name,50,y+15,14,owned?m.color:DECK.text);
    body(c,m.goal,50,y+36,w-(owned?140:63),12,DECK.muted,2);
    if(owned)hitButton(d,w-81,y+(stride-49)/2,70,44,active?'已展示':'展示',
       active?null:()=>this.setActive(m.id),DECK.tile,m.color,12);
  });
  const next=y0+stride*4, best=this.best, old=this.archive??=oldP4();
  body(c,best?'练习最佳 '+best.waves+'/6 波 · '+best.score+' 分，不计正式榜':'一杆与六波只记各自练习成绩',
    16,next+8,w-32,12,DECK.aqua,1);
  body(c,this.locked?'无法保存，原纪念保留':old.stamps.length?'旧图鉴留档：'+old.stamps.join('、'):'旧试验成绩不并入正式榜',
    16,next+27,w-32,12,DECK.muted,2);
  if(old.modes.length&&h-next>111)body(c,old.modes.join(' · '),16,next+47,w-32,12,DECK.muted,2);
  const tw=(w-32)/3;
  const tools=[['工坊',workshop],['怪物图鉴',codex],['排行榜',rank]] as const;
  tools.forEach(([label,fn],i)=>hitButton(d,10+i*(tw+6),h-51,tw,44,label,fn));
 }

 draw(c:Ctx,add:AddHit,back:()=>void,workshop:()=>void,codex:()=>void,rank:()=>void) {
  const bg=c.createLinearGradient(0,0,400,640);
  bg.addColorStop(0,'#292c52');bg.addColorStop(.58,'#171b36');bg.addColorStop(1,'#101429');
  box(c,7,8,386,624,bg,'#42507b',20);
  box(c,22,25,4,24,'#ffdf7b',undefined,2);
  label(c,'挑战纪念',34,38,22,'#f8f4ff');
  label(c,this.count+' / '+MARKS.length+' 枚',311,38,13,'#ffdf7b','right',90);
  action(c,add,338,19,40,39,'×',back,'#313956','#fff',20);
  label(c,'用原模式和练习收集，徽章不加战力',24,71,12,'#b9c8e8','left',352);
  for(const [i,v] of MARKS.entries()){
   const owned=this.record.earned.includes(v.id),active=this.record.active===v.id;
   const y=92+i*78;
   box(c,21,y,358,67,owned?'#27334b':'#1a2442',active?v.color:'#465178',11);
   box(c,30,y+11,41,44,'#141e35',owned?v.color:'#414b67',8);
   drawEmblem(c,v.icon,35,y+17,31);
   label(c,v.title+' · '+v.name,82,y+18,15,owned?v.color:'#e1e9ff','left',218);
   label(c,v.goal,82,y+47,11.5,'#b5c7e8','left',282);
   if(owned)action(c,add,294,y+9,76,30,active?'已展示':'展示',()=>this.setActive(v.id),active?v.color:'#344461',active?'#14203a':'#e8f4ff',11);
   else label(c,'未收录',364,y+18,11,'#98a7c2','right',70);
  }
  const s=this.best;
  label(c,s?'六波练习最佳 '+s.waves+'/6 波 · '+s.score+' 分（不入原榜）':'六波练习与每周一杆只记各自成绩',
    24,415,12,'#d4dffc','left',352);
  const prev=this.archive??=oldP4();
  label(c,prev.stamps.length?'旧图鉴留档：'+prev.stamps.join('、'):'旧试验成绩不并入原榜或养成',24,440,11.5,'#9cb1d6','left',352);
  if(prev.modes.length)label(c,prev.modes.join('  ·  '),24,458,10,'#99a9cc','left',352);
  label(c,this.locked?'无法保存，已有纪念不覆盖':'英雄与装备强化在工坊 · 逆火晶核可换原头像框',24,500,11.5,this.locked?'#ffbf9b':'#b9c8ed','left',352);
  const menu=[['潮玩工坊',workshop],['怪物图鉴',codex],['排行榜',rank]] as const;
  menu.forEach(([t,fn],i)=>action(c,add,22+i*120,527,112,39,t,fn,'#28385e','#ddeaff',12));
  action(c,add,22,580,352,38,'返回逆火收藏',back,'#373257','#efd8ff');
 }
}
