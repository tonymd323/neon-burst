import type {GameSnapshot,HeroId,EquipId,MetaState} from '../game/types';
import {HERO_LIST,HERO_DEFS,EQUIP_LIST,EQUIP_MAX_LEVEL,HERO_MAX_LEVEL,getEquipActionCost,getHeroActionCost} from '../game/meta';
import {formatRankScore,rankEmpty,rankSubtitle,drawRankName} from './wxAdaptiveRankText';
import {drawEmblem} from '../render/emblems';
import {drawHeroPortrait} from '../render/heroArt';
import {getArtImage} from '../render/artAssets';
import {cutLight} from '../render/cohesionArt';
import {box} from './wxViews';
import {body,compactDeck,DECK,fit,hitButton,lines,paging,panel,primary,quiet,rule,stage,text,type Deck} from './wxPanelKit';
import type {LocalRankEntry,RankedMode} from './wxRank';
import type {SocialView,WxSessionState} from './wxSocial';
import {WEAPON_TEXT} from '../ui/choiceText';
import {WX_SIEGE} from '../game/protocolSiege';

export type HubMode='crisis'|'zen'|'protocol';
const configs={
 crisis:{name:'涂地肉鸽挑战',accent:DECK.pink,fill:'#322344',icon:'storm_matrix',banner:'crisis'},
 zen:{name:'禅意泼墨',accent:DECK.lime,fill:'#163644',icon:'prism_rainbow',banner:'zen'},
 protocol:{name:'逆火协议',accent:DECK.orange,fill:'#442638',icon:'fusion_inferno',banner:'protocol'},
} as const;
export const tiers=['I','II','III','IV','V'];
export function hubMode(s:GameSnapshot):HubMode {return s.protocol?'protocol':s.mode==='zen'?'zen':'crisis';}
export interface HubSpec {
 snapshot:GameSnapshot; tier:number; parked:boolean; meta:MetaState;
 play:(mode:HubMode)=>void; details:(mode:HubMode)=>void; utility:(key:'rank'|'workshop'|'collection'|'settings')=>void;
}
export function hubGeometry(w:number,h:number){
 const rowGap=8, header=w<320?65:84, navY=h-46, crewGap=12;
 const crewH=w<320?58:76;
 // Viewport height only limits what fits. It never stretches a row, and a
 // long phone gets at most a small breathing margin above the whole cluster.
 const preferred=w<320?74:80;
 const stacked=Math.floor((navY-header-2*rowGap-crewGap-crewH-11)/3);
 const showCrew=stacked>=65;
 const rowH=Math.min(preferred,showCrew?stacked:Math.max(51,Math.floor((navY-header-2*rowGap-5)/3)));
 const pack=header+3*rowH+2*rowGap+(showCrew?crewGap+crewH:0);
 const lead=Math.min(90,Math.max(0,Math.floor((navY-pack)*.39)));
 const first=lead+header, lastEnd=first+3*rowH+2*rowGap;
 return {lead,first,rowH,rowGap,lastEnd,showCrew,crewY:lastEnd+crewGap,crewH,navY,
   cta:{x:w-72,w:60,h:44}};
}

export function drawHub(d:Deck,o:HubSpec){
 const {c,w,h,add}=d,active=o.parked?hubMode(o.snapshot):null;
 const p=hubGeometry(w,h);
 // The recognizable 1.1.9 wordmark, not another UI header.
 c.save();c.translate(w/2,p.lead+(w<320?22:29));c.rotate(-.035);
 c.font='900 '+(w<320?32:41)+'px sans-serif';c.textBaseline='middle';c.textAlign='center';
 c.lineJoin='round';c.lineWidth=5;c.strokeStyle='#0b1023';
 c.strokeText('霓虹爆裂',0,0);
 const title=c.createLinearGradient(-92,-15,92,15);
 title.addColorStop(0,'#c9ff26');title.addColorStop(.49,'#ffe92d');title.addColorStop(1,'#ff4a98');
 c.fillStyle=title;c.fillText('霓虹爆裂',0,0);
 c.restore();
 text(c,'选择玩法',w/2,p.lead+(w<320?53:65),13,DECK.muted,'center');
 text(c,'私测',w-1,p.lead+8,10.5,DECK.aqua,'right');

 (['crisis','zen','protocol'] as const).forEach((kind,i)=>{
   const sel=configs[kind],y=p.first+i*(p.rowH+p.rowGap),mid=y+p.rowH/2;
   const resume=active===kind,locked=kind==='protocol'&&!o.snapshot.protocolUnlocked;
   const description=resume?'已暂存 · 第 '+o.snapshot.wave+' 波':
    kind==='crisis'?'危机 '+tiers[o.tier-1]+' · 15 波后可续':kind==='zen'?'无限护盾 · 自由画':locked?'危机 V 通关后解锁':'拆机关 · 选路线';
   box(c,0,y,w,p.rowH,sel.fill,resume?DECK.lime:'#41577b',12);
   cutLight(c,0,y,w,p.rowH,sel.banner);
   box(c,0,y+8,3,p.rowH-16,sel.accent,undefined,2);
   // Icon, copy and detail are the row's one compact, center-aligned group.
   drawEmblem(c,sel.icon,14,mid-17,34);
   const ts=p.rowH<65?16:18;
   text(c,sel.name,57,mid-ts,16.5,sel.accent);
   text(c,description,57,mid,12.5,DECK.text);
   const detail=kind==='crisis'?'详情 · 六波练习 ›':kind==='zen'?'详情 · 本周一杆 ›':'模式详情 ›';
   text(c,detail,57,mid+ts,12,DECK.muted);
   add(2,y+1,p.cta.x-9,p.rowH-2,()=>o.details(kind));

   const buttonY=mid-p.cta.h/2;
   const fill=resume?DECK.lime:locked?'#202c45':'#182840';
   const edge=resume?DECK.lime:locked?'#556985':sel.accent;
   box(c,p.cta.x,buttonY,p.cta.w,p.cta.h,fill,edge,10);
   text(c,resume?'继续':locked?'条件':'开始',p.cta.x+p.cta.w/2,mid,14,
     resume?DECK.ink:locked?DECK.muted:sel.accent,'center');
   add(p.cta.x,buttonY,p.cta.w,p.cta.h,()=>o.play(kind));
 });

 if(p.showCrew){
   const y=p.crewY, gear=EQUIP_LIST.find(el=>el.id===o.meta.equippedWeapon);
   const portrait=HERO_DEFS[o.meta.selectedHero];
   // One artwork-led loadout, using the original character and gear assets.
   const bg=c.createLinearGradient(0,y,w,y+p.crewH);
   bg.addColorStop(0,'#24364b');bg.addColorStop(1,'#152037');box(c,0,y,w,p.crewH,bg,undefined,12);
   const portraitSize=p.crewH-9,left=portraitSize+18, big=p.crewH>=70;
   drawHeroPortrait(c,portrait.id,8,y+5,portraitSize,{mood:'proud',reduced:true,closeUp:true});
   text(c,'当前出战',left,y+(big?15:12),11.5,DECK.muted);
   fit(c,portrait.name,left,y+(big?36:28),w-left-103,15,portrait.accentHex);
   if(gear){
    const art=getArtImage(`equip_${gear.id}`);
    const pos=y+(big?58:45);
    if(art)c.drawImage(art,left,pos-7,14,14);
    fit(c,gear.name,left+17,pos,w-left-120,12,DECK.text);
   }
   c.strokeStyle='rgba(131,153,192,.32)';c.lineWidth=1;
   c.beginPath();c.moveTo(w-100,y+10);c.lineTo(w-100,y+p.crewH-10);c.stroke();
   drawEmblem(c,'coin',w-91,y+p.crewH/2-13,17);
   text(c,formatRankScore(o.meta.inkCoins),w-12,y+p.crewH/2-4,14,DECK.gold,'right');
   text(c,'喷墨币',w-12,y+p.crewH/2+15,11,DECK.muted,'right');
   add(0,y,w-103,p.crewH,()=>o.utility('workshop'));

 }

 const entries=[['rank','排行榜','trophy'],['workshop','潮玩工坊','plugin'],
  ['collection','收藏','book'],['settings','设置','gear']] as const;
 const cols=w/4;
 box(c,0,p.navY,w,44,'#182239',undefined,10);
 entries.forEach(([key,name,icon],i)=>{
  const center=cols*(i+.5);
  if(i>0){c.fillStyle='#32435d';c.fillRect(i*cols,p.navY+9,1,26);}
  if(!drawEmblem(c,icon,center-8,p.navY+4,16)){
   c.strokeStyle='#adccc9';c.lineWidth=1.35;c.lineCap='round';
   for(const [i,dx] of [[0,-2],[1,3],[2,-3]] as const){
    const y=p.navY+8+i*4;
    c.beginPath();c.moveTo(center-7,y);c.lineTo(center+7,y);c.stroke();
    c.fillStyle='#b8fff0';c.beginPath();c.arc(center+dx,y,1.7,0,Math.PI*2);c.fill();
   }
  }
  text(c,name,center,p.navY+32,12.5,DECK.text,'center');
  add(i*cols,p.navY,cols,44,()=>o.utility(key));
 });

}
interface ModeSpec {
 kind:HubMode;s:GameSnapshot;tier:number;parked:boolean;select:(n:number)=>void;play:()=>void;close:()=>void;
 drill:(route:'crisis'|'zen')=>void;book:()=>void; setup:()=>void; notice:string;
}
export function drawMode(outer:Deck,z:ModeSpec){
 const meta=configs[z.kind],route=z.kind,locked=route==='protocol'&&!z.s.protocolUnlocked;
 // Modal hierarchy: mode promise, relevant configuration, then one start.
 const target=route==='crisis'?358:route==='zen'?310:350;
 compactDeck(outer,target,d=>{
  const {c,w,h}=d;
  stage(d,meta.accent,z.close);
  cutLight(c,1,1,w-2,100,meta.banner);
  drawEmblem(c,meta.icon,16,24,46);
  text(c,meta.name,72,37,22,DECK.text);
  const purpose=route==='zen'?'把真实弹道画成墨迹':route==='crisis'?'守住 15 波，再决定是否继续无尽':
    WX_SIEGE?'前两波照旧，第三波起破阵':'先拆机关，再挑下一条路线';
  fit(c,purpose,72,66,w-88,13.5,meta.accent);
  rule(c,16,85,w-32);
  let second=0;
  if(route==='crisis'){
   text(c,'危机档',16,108,14);
   const cw=(w-32-16)/5;
   for(let i=0;i<5;i++){
    const t=i+1, x=16+i*(cw+4);
    if(t===z.tier)box(c,x,125,cw,44,'#493151',undefined,8);
    quiet(d,x,125,cw,'危机'+tiers[i],()=>z.select(t),t===z.tier?meta.accent:t<=z.s.unlockedTier?DECK.text:'#8193af','center',11.5);
   }
   fit(c,z.notice||'当前难度：危机 '+tiers[z.tier-1],16,185,w-32,12.5,DECK.muted);
   second=204;
  }else if(route==='zen'){
   body(c,'无限护盾。借墙试新角度，结算后可以回看这局墨画。',16,106,w-32,13,DECK.muted,2);
   second=149;
  }else{
   body(c,locked?'正式挑战：击败危机 V 第 15 波首领。':WX_SIEGE?'断线，或借墙破锁。一个角度能拆印，另一个能保防线。':'先想好下一步：拆橙标能阻止机关，战后再选路线。',16,106,w-32,13,DECK.muted,2);
   const steps=[['lightning','拆橙标'],['plugin','选路线'],['book','收编机关']];
   steps.forEach(([key,name],i)=>{
    const x=16+(w-32)*(i+.5)/3;
    drawEmblem(c,key,x-13,151,26);text(c,name,x,192,12,meta.accent,'center');
   });
   if(!locked&&z.parked)quiet(d,16,198,w-32,'改协议开新局',z.setup,meta.accent);
   else body(c,locked?'可先试打，不计榜、不领奖。':WX_SIEGE?'进阶不计榜；原版契约与本周挑战仍可选。':'可以自选契约、使用预设，或挑战本周同一关卡。',16,221,w-32,13,DECK.muted,2);
  }
  if(route!=='protocol'){
   rule(c,16,second,w-32);
   const next=route==='zen'?'本周一杆':'六波练习';
   drawEmblem(c,route==='zen'?'wall_ricochet_trigger':'spark',17,second+10,24);
   text(c,next,49,second+15,15,meta.accent);
   text(c,route==='zen'?'前两周可补玩，不计正式榜':'练构筑，再带打法进正式局',49,second+35,12,DECK.muted);
   text(c,'›',w-21,second+25,21,meta.accent,'right');
   d.add(16,second+1,w-32,49,()=>z.drill(route));
  }
  rule(c,16,h-105,w-32);
  quiet(d,16,h-103,w-32,'怪物与流派图鉴',z.book,DECK.muted);
  primary(d,16,h-54,w-32,z.parked?'继续本局':route==='protocol'?(locked?'解锁条件与试玩':'配置契约与热力'):'开始 '+meta.name,z.play,meta.accent);
 },{width:384});
}

export function drawReplace(outer:Deck,cancel:()=>void,start:()=>void){
 compactDeck(outer,215,d=>{
  const {c,w}=d;stage(d,DECK.orange,cancel);
  text(c,'开始新的一局？',16,27,21);
  body(c,'已有暂存对局。开始新局会放弃这局，不会结算。',16,70,w-32,14,DECK.muted,2);
  rule(c,16,104,w-32);
  primary(d,16,114,w-32,'保留暂存局',cancel,DECK.aqua);
  quiet(d,16,164,w-32,'确认开始新局',start,DECK.orange);
 },{width:353});
}
export interface SoundSpec {
 muted:boolean; bgm:boolean; notice:string; trySound?:()=>void; reduced:boolean; weak:boolean;close:()=>void;
 master:()=>void;music:()=>void;effects:()=>void;flashes:()=>void;book?:()=>void;
 wechat?:{ state:WxSessionState; connect:()=>void };
}
export function drawSoundDeck(d:Deck,s:SoundSpec){
 panel(d,'声音与显示',s.close,DECK.aqua);
 if(s.wechat){
   const state=s.wechat.state,left=d.w-160;
   const title=state==='checking'?'正在连接…':state==='ready'?'微信已连接':state==='unverified'?'重试微信登录':'微信登录';
   hitButton(d,left,4,104,44,title,state==='checking'?null:s.wechat.connect,DECK.tile,DECK.aqua,12.5);
 }
 text(d.c,'声音',15,72,15,DECK.aqua);
 hitButton(d,14,90,d.w-28,46,s.muted?'总声音：关 · 点按恢复':'总声音：开 · 点按静音',s.master);
 hitButton(d,14,146,d.w-28,46,s.muted?'背景音乐：已随总声关闭':s.bgm?'背景音乐：开':'背景音乐：关（音效保留）',
 s.muted?null:s.music,DECK.tile,DECK.aqua,14);
 if(s.trySound)hitButton(d,14,200,d.w-28,44,'点按恢复背景音乐',s.trySound,DECK.tile,DECK.aqua,13);
 else body(d.c,s.notice||'总静音会记住你的音乐偏好。',15,210,d.w-30,12,DECK.muted,2);
 text(d.c,'显示',15,254,15,DECK.aqua);
 const col=(d.w-36)/2;
 hitButton(d,14,270,col,44,s.reduced?'特效：精简':'特效：完整',s.effects);
 hitButton(d,22+col,270,col,44,s.reduced?'弱闪随特效':s.weak?'闪烁：弱':'闪烁：强',s.reduced?null:s.flashes);
 if(s.book)hitButton(d,14,d.h-53,d.w-28,44,'怪物与流派图鉴',s.book,DECK.tile,DECK.aqua,14);
}

export type ShopTab='heroes'|'weapons'|'charms';
export class AdaptiveShop {
 private tab:ShopTab='heroes';private page=0;private detail:string|null=null;private detailPage=0;
 open(tab:ShopTab='heroes'){this.tab=tab;this.page=0;this.detail=null;this.detailPage=0;}
 draw(d:Deck,a:{meta:MetaState;reduced:boolean;parked:boolean;close:()=>void;studio:()=>void;demo:(m:MetaState)=>void;
  buyHero:(id:HeroId)=>boolean;pickHero:(id:HeroId)=>boolean;buyEquip:(id:EquipId)=>boolean;pickEquip:(id:EquipId)=>boolean}){
  const {h}=d,m=a.meta;
  const rows=this.tab==='heroes'?HERO_LIST.map(it=>({
   id:it.id,name:it.name,title:it.passiveTitle,detail:it.passiveDesc,level:m.heroLevels[it.id]??0,max:HERO_MAX_LEVEL,
   cost:getHeroActionCost(m,it.id),active:m.selectedHero===it.id,buyTitle:'解锁',selectTitle:'出战',
   buy:()=>a.buyHero(it.id),pick:()=>a.pickHero(it.id),demo:()=>a.demo({...m,selectedHero:it.id}),
   art:(c:CanvasRenderingContext2D,x:number,y:number,z:number)=>drawHeroPortrait(c,it.id,x,y,z,{reduced:a.reduced,closeUp:true})})):
   EQUIP_LIST.filter(it=>it.slot===(this.tab==='weapons'?'weapon':'charm')).map(it=>({
    id:it.id,name:it.name,title:'装备效果',detail:WEAPON_TEXT[it.id]??it.desc,level:m.equipLevels[it.id]??0,max:EQUIP_MAX_LEVEL,
    cost:getEquipActionCost(m,it.id),active:m.equippedWeapon===it.id||m.equippedCharm===it.id,buyTitle:'锻造',selectTitle:'穿戴',
    buy:()=>a.buyEquip(it.id),pick:()=>a.pickEquip(it.id),
    demo:()=>a.demo(it.slot==='weapon'?{...m,equippedWeapon:it.id}:{...m,equippedCharm:it.id}),
    art:(c:CanvasRenderingContext2D,x:number,y:number,z:number)=>{const im=getArtImage(`equip_${it.id}`);if(im)c.drawImage(im,x,y,z,z);}}));
  const back=()=>{this.detail=null;this.detailPage=0;};
  const show=(id:string)=>{this.detail=id;this.detailPage=0;};
  const current=rows.find(e=>e.id===this.detail);
  const coins=formatRankScore(m.inkCoins);
  const afford=(n:number|null)=>n!==null&&m.inkCoins>=n;
  const payable=(e:typeof rows[number])=>e.cost!==null&&!a.parked&&afford(e.cost)?()=>{e.buy();}:null;

  if(current){
    compactDeck(d,404,f=>{
      const {c,w,h}=f,e=current;
      stage(f,DECK.aqua,back);cutLight(c,1,1,w-2,146,'zen');
      text(c,'装备与角色详情',16,25,14,DECK.muted);
      e.art(c,16,52,68);
      fit(c,e.name,96,76,w-113,20,DECK.text);
      text(c,(e.level?'Lv.'+e.level+'/'+e.max:'未解锁')+(e.active?' · 使用中':''),96,104,13,DECK.aqua);
      rule(c,16,134,w-32);
      text(c,e.title,16,155,15);
      c.font='600 14px sans-serif';
      const paragraph=lines(e.detail,w-32,t=>c.measureText(t).width);
      const pp=Math.max(2,Math.floor((h-299)/20)),pages=Math.max(1,Math.ceil(paragraph.length/pp));
      this.detailPage=Math.max(0,Math.min(pages-1,this.detailPage));
      paragraph.slice(this.detailPage*pp,(this.detailPage+1)*pp).forEach((line,i)=>text(c,line,16,180+i*20,14,DECK.muted,'left',false));
      if(pages>1)paging(f,h-153,this.detailPage,pages,v=>{this.detailPage=v;});
      rule(c,16,h-104,w-32);
      const half=(w-40)/2;
      quiet(f,16,h-99,half,'试射',e.demo,DECK.aqua);
      if(e.cost!==null)primary(f,24+half,h-99,half,(e.level?'升级':e.buyTitle)+' '+e.cost,payable(e),DECK.gold,44);
      quiet(f,16,h-52,half,'返回工坊',back);
      if(e.level)quiet(f,24+half,h-52,half,e.active?'已装备':e.selectTitle,e.active||a.parked?null:()=>{e.pick();},DECK.aqua);
    });
    return;
  }

  const focus=rows.find(e=>e.active)??rows.find(e=>e.level>0)??null;
  const actual=rows.filter(e=>e!==focus);
  const listY=210,stride=59,foot=54;
  const per=Math.max(1,Math.min(5,Math.floor((h-listY-foot)/stride)));
  const max=Math.max(1,Math.ceil(actual.length/per));
  this.page=Math.max(0,Math.min(max-1,this.page));
  const chunk=actual.slice(this.page*per,(this.page+1)*per);
  compactDeck(d,listY+Math.max(1,chunk.length)*stride+foot,f=>{
   const {c,w,h}=f;stage(f,DECK.aqua,a.close);
   text(c,'潮玩工坊',16,24,22);
   drawEmblem(c,'coin',16,52,15);text(c,'喷墨币 '+coins,37,59,13,DECK.gold);
   quiet(f,w-100,38,84,'试射场',a.studio,DECK.aqua,'right');
   const tabW=(w-32)/3;
   const tabs=[['heroes','英雄'],['weapons','武器'],['charms','护符']] as const;
   tabs.forEach(([key,name],i)=>{
    const x=16+i*tabW,selected=key===this.tab;
    quiet(f,x,77,tabW,name,()=>{this.tab=key;this.page=0;},selected?DECK.aqua:DECK.muted,'center',14);
    if(selected)rule(c,x+9,114,tabW-18,DECK.aqua);
   });
   if(focus){
    const bg=c.createLinearGradient(16,119,w-16,200);bg.addColorStop(0,'#203f49');bg.addColorStop(1,'#182239');
    box(c,16,122,w-32,83,bg,undefined,10);
    focus.art(c,22,132,64);
    fit(c,focus.name,99,148,w-125,17);
    const state=focus.active?'使用中':'已解锁';
    text(c,state+' · Lv.'+focus.level+'/'+focus.max,99,174,12.5,DECK.aqua);
    if(a.parked)fit(c,'暂存局结束后可更换',99,192,w-119,11.5,DECK.muted);
    text(c,'详情 ›',w-23,191,11.5,DECK.aqua,'right');
    f.add(16,122,w-32,83,()=>show(focus.id));
   }else{
    text(c,'未佩戴护符',16,146,16,DECK.aqua);
    body(c,a.parked?'结束暂存局以后可以更换装备。':'挑一件查看效果，也可以先试射。',16,173,w-32,13,DECK.muted,2);
   }
   chunk.forEach((e,i)=>{
    const y=listY+i*stride, tx=65, right=w-97;
    rule(c,16,y+1,w-32);
    e.art(c,17,y+10,37);
    fit(c,e.name,tx,y+18,right-tx-6,14.5);
    const state=e.level?'Lv.'+e.level+'/'+e.max:'未解锁';
    fit(c,state,tx,y+40,53,12,DECK.muted);
    text(c,'详情 ›',right-4,y+40,11.5,DECK.muted,'right');
    f.add(16,y+4,right-19,51,()=>show(e.id));
    if(e.level)quiet(f,right,y+7,81,e.selectTitle,a.parked?null:()=>{e.pick();},DECK.aqua,'right',13);
    else if(e.cost!==null)quiet(f,right,y+7,81,e.buyTitle+' '+e.cost,payable(e),DECK.gold,'right',12.5);
   });
   if(max>1){
    rule(c,16,h-50,w-32);
    quiet(f,16,h-49,68,'上一页',this.page?()=>{this.page--;}:null,DECK.muted,'left');
    quiet(f,w-84,h-49,68,'下一页',this.page+1<max?()=>{this.page++;}:null,DECK.muted,'right');
    text(c,(this.page+1)+' / '+max,w/2,h-27,12,DECK.muted,'center');
   }
  },{width:405});

 }
}

type SocialRankPane={view:SocialView;canSync:boolean;settings:()=>void;
  display:(width:number,height:number,sync:boolean)=>void};
function drawFriends(d:Deck,a:SocialRankPane,friend:HTMLCanvasElement|null){
 const {c,w,h}=d,v=a.view;
 if(!v.available){
   body(c,'此版本需在已绑定的微信小游戏内打开好友榜。\n离线试玩可使用本地战绩榜。',16,195,w-32,14,DECK.muted,4);
   return;
 }
 const actionY=Math.max(251,h-59),bottom=actionY-28;
 const listY=170,listH=Math.max(60,bottom-listY-11);
 const drawW=w-24;
 const display=(sync:boolean)=>a.display(Math.round(drawW*2),Math.round(listH*2),sync);
 const hint=v.friends==='checking'?'正在连接微信或等待授权…':
   v.friends==='privacy-config'?'当前版本未开通微信朋友关系。':
   v.friends==='privacy-declined'?'未同意隐私指引，可以继续游客游玩。':
   v.friends==='denied'?'未授权微信朋友信息。':
   v.friends==='retry'?'微信暂时不可用，请重试。':
   v.friends==='unsupported'?'当前微信环境无法打开好友榜。':
   '只显示同一游戏的微信好友战绩。';
 if(v.friends==='surface'&&friend){
   text(c,'等待微信返回，可稍后刷新',w/2,listY+Math.min(60,listH/2),13,DECK.muted,'center');
   try {
    // Preserve legibility after a resize; only the shared display is drawn.
    const scale=Math.min(drawW/friend.width,listH/friend.height);
    if(scale>0&&Number.isFinite(scale))c.drawImage(friend,(w-friend.width*scale)/2,listY,friend.width*scale,friend.height*scale);
   }catch{/* Native render may recover on a manual refresh. */}
 }else{
   body(c,hint,17,listY+22,w-34,14,DECK.text,2);
   body(c,v.friends==='idle'?'查看需要微信朋友信息授权。可继续查本地榜。':'本地战绩和存档不受影响。',17,listY+58,w-34,12.5,DECK.muted,2);
 }
 rule(c,16,bottom-18,w-32);
 fit(c,'仅在点同步后分享本机本模式最好成绩',17,bottom,w-34,12.5,DECK.muted);
 const half=(w-40)/2,busy=v.friends==='checking',needSettings=v.friends==='denied'&&v.settings;
 const label=busy?'请稍候…':needSettings?'去微信设置':v.friends==='surface'?'刷新好友榜':'授权并查看';
 hitButton(d,16,actionY,half,44,label,busy?null:needSettings?a.settings:()=>display(false),
   '#1b5e59',DECK.aqua,13);
 hitButton(d,24+half,actionY,half,44,'同步本机成绩',!busy&&!needSettings&&a.canSync?()=>display(true):null,
   DECK.tile,DECK.text,13);
}

export class AdaptiveRank {
 private page=0;
 reset(){this.page=0;}
 draw(d:Deck,a:{mode:RankedMode|'assisted';source:'local'|'friends';close:()=>void;setSource:(source:'local'|'friends')=>void;
   setMode:(m:RankedMode|'assisted')=>void;entries:(m:RankedMode|'assisted')=>LocalRankEntry[];friend:HTMLCanvasElement|null;
   social?:SocialRankPane}){
  const {c,w,h}=d;
  panel(d,'霓虹排行榜',a.close,DECK.gold);
  const k=(w-30)/2;
  (['local','friends'] as const).forEach((s,i)=>hitButton(d,11+i*(k+8),56,k,44,s==='local'?'本地战绩榜':'微信好友榜',()=>{
   this.page=0;a.setSource(s);
  },s===a.source?'#1b5e59':DECK.tile,s===a.source?DECK.aqua:DECK.text,14));
  const tabs:[RankedMode|'assisted',string][]=[['roguelite','危机'],['zen','禅意'],['protocol','逆火']];
  if(a.source==='local')tabs.push(['assisted','辅助']);
  const sub=(w-22-6*(tabs.length-1))/tabs.length;
  tabs.forEach(([id,n],i)=>hitButton(d,11+i*(sub+6),109,sub,44,n,()=>{
   this.page=0;a.setMode(id);
  },a.mode===id?'#564163':DECK.tile,a.mode===id?DECK.gold:DECK.text,14));
  if(a.source==='friends'){
   if(a.social) drawFriends(d,a.social,a.friend);
   else if(a.friend)c.drawImage(a.friend,12,171,w-24,h-189);
   else body(c,'本机私测未连接微信好友数据。\n可切换至「本地战绩榜」。',17,199,w-34,14);
   return;
  }
  const rows=a.entries(a.mode);
  if(!rows.length){body(c,rankEmpty(a.mode),17,193,w-34,14);return;}
  // Home and results use the same underlying entries and sorting; only page the view.
  const stride=75,count=Math.max(1,Math.floor((h-222)/stride)),pages=Math.max(1,Math.ceil(rows.length/count));
  this.page=Math.max(0,Math.min(pages-1,this.page));
  rows.slice(this.page*count,(this.page+1)*count).forEach((r,i)=>{
   const y=164+i*stride;const j=this.page*count+i+1;
   box(c,12,y,w-24,68,j===1?'#353753':DECK.tile,DECK.border,11);
   text(c,'#'+j,22,y+19,13,DECK.gold);
   const key=r.heat===undefined?formatRankScore(r.score):r.heat+' 热';
   c.font='800 14px sans-serif';
   drawRankName(c,r.playerName||'游客玩家',58,y+16,w-91-c.measureText(key).width);
   text(c,key,w-22,y+16,14,DECK.aqua,'right');
   text(c,rankSubtitle(r),58,y+38,12,DECK.muted);
   body(c,(r.heroName??'')+' · '+r.date,58,y+56,w-82,11.5,DECK.muted,1);
  });
  if(pages>1)paging(d,h-51,this.page,pages,v=>{this.page=v;});
 }
}
