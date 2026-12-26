import type { GameSnapshot, MetaState } from '../game/types';
import { EQUIP_DEFS, HERO_DEFS, HERO_MAX_LEVEL } from '../game/meta';
import { COHESION, WX_TRIAL } from '../buildFlags';
import { drawHeroPortrait } from '../render/heroArt';
import { drawEmblem } from '../render/emblems';
import { getArtImage } from '../render/artAssets';
import { traceRoundedRect } from '../render/tileArt';
import { DECK, fit, text, type Deck } from './wxPanelKit';
import { icon, keycap, segments, surface } from './wxChrome';
import { district, wordmark, type MotionFrame } from './wxSkyline';
import { formatRankScore } from './wxAdaptiveRankText';
import type { WxSessionState } from './wxSocial';
import type { WxPlayerProfile } from './wxProfile';

export const modes = {
  crisis:{name:'涂地肉鸽挑战',accent:DECK.pink,fill:'#381633',icon:'storm_matrix',banner:'crisis'},
  zen:{name:'禅意泼墨',accent:DECK.aqua,fill:'#0c3949',icon:'prism_rainbow',banner:'zen'},
  protocol:{name:'逆火协议',accent:DECK.orange,fill:'#441e30',icon:'fusion_inferno',banner:'protocol'},
} as const;
export type HubMode = keyof typeof modes;
export const tiers=['I','II','III','IV','V'];
export function hubMode(s:GameSnapshot):HubMode { return s.protocol?'protocol':s.mode==='zen'?'zen':'crisis'; }
export interface HubSpec {
  snapshot:GameSnapshot; tier:number; parked:boolean; meta:MetaState; motion:MotionFrame;
  play:(mode:HubMode)=>void; details:(mode:HubMode)=>void;
  utility:(key:'rank'|'workshop'|'collection'|'settings'|'friends'|'codex')=>void;
  session?:WxSessionState; login:()=>void;
  profile:WxPlayerProfile; avatar:HTMLImageElement|null;
  nativeLogin:(x:number,y:number,w:number,h:number)=>void;
  lockedNotice:boolean; bestHeat:number|null;
}

// Reserve identity and navigation first. The space above the skyline absorbs
// height differences. The mode hit rectangles never breathe with the art.
export function hubGeometry(w:number,h:number) {
  const small=h<550, navH=small?50:64, rowGap=small?7:11;
  const navY=h-navH-Math.max(0,Math.round((h-830)*.28)), crewH=small?52:72;
  const showCrew=h>=406;
  const bottom=navY-(showCrew?crewH+12:0)-(small?7:Math.min(40,Math.round(h*.036)));
  const rowH=Math.min(80,Math.max(48,Math.floor((bottom-(small?100:150)-2*rowGap)/3)));
  const first=Math.max(47,Math.min(bottom-3*rowH-2*rowGap,Math.round(284+Math.max(0,h-716)*.48+Math.max(0,h-823)*.22)));
  const lastEnd=first+3*rowH+2*rowGap;
  return {lead:44,first,rowH,rowGap,lastEnd,showCrew,crewY:lastEnd+12,crewH,navY,navH,
    cta:{x:w-60,w:56,h:44}};
}

export function sessionLabel(state:WxSessionState) {
  switch(state){
    case 'checking':return '连接中…';
    case 'ready':return '微信已连接';
    case 'unverified':return '重试登录';
    default:return '微信登录';
  }
}

function identity(d:Deck,o:HubSpec) {
  const {c,w,add}=d, state=o.session;
  const online=state==='ready', busy=state==='checking', retry=state==='unverified';
  const native=state===undefined&&!COHESION&&!WX_TRIAL, hasProfile=native&&o.profile.authorized;
  const guest=state!==undefined&&!online;
  const width=Math.min(w-105,guest?173:154);
  const color=retry?'#ffcb89':online||guest?'#7fffc5':DECK.aqua;
  surface(c,0,2,width,40,20,'#07132ee6',online?'#51eeb9':'#47659a');
  if(hasProfile&&o.avatar){
    c.save();traceRoundedRect(c,4,6,32,32,16);c.clip();
    c.drawImage(o.avatar,4,6,32,32);c.restore();
  } else {
    surface(c,4,6,32,32,16,'#1b3153');
    icon(c,online?'verified':'profile',20,22,20,color,true);
  }
  if(guest){
    text(c,'游客',41,22,12.5,DECK.muted);
    const fill=busy?'#263e56':retry?'#ffc589':'#63f6b7';
    keycap(c,73,6,width-77,32,fill,busy?'#3b5b73':fill,16,!busy);
    if(busy&&!o.motion.quiet){
      const a=o.motion.time*4;
      c.beginPath();c.arc(84,22,5,a,a+4);c.lineWidth=1.6;c.strokeStyle=color;c.stroke();
    }
    fit(c,sessionLabel(state),73+(width-77)/2+(busy?5:0),22,width-85,13,busy?DECK.text:DECK.ink,'center');
    if(!busy)add(0,0,width,44,o.login);
  }else{
    const name=online?sessionLabel(state):hasProfile?o.profile.nickName:WX_TRIAL?'本机试玩':native?'微信登录':'游客玩家';
    fit(c,name,44,22,width-50,14,color);
    if(native&&!hasProfile)o.nativeLogin(0,0,width,44);
  }
  if(state!==undefined){
    keycap(c,w-98,2,98,40,'#112149ed','#5a78ab',20);
    icon(c,'friends',w-76,22,22,DECK.aqua);
    text(c,'好友榜',w-58,22,14);
    add(w-98,0,98,44,()=>o.utility('friends'));
  }else{
    keycap(c,w-96,2,96,40,'#142444','#526e98',20);
    icon(c,'book',w-73,22,21,DECK.aqua);
    text(c,'图鉴',w-53,22,14);
    add(w-96,0,96,44,()=>o.utility('codex'));
  }
}

function crew(d:Deck,o:HubSpec,y:number,h:number) {
  const {c,w,add}=d, hero=HERO_DEFS[o.meta.selectedHero], gear=EQUIP_DEFS[o.meta.equippedWeapon];
  const level=o.meta.heroLevels[hero.id]??1, size=h+3, left=size+11, split=w-(w<320?92:106);
  const g=c.createLinearGradient(0,y,w,y+h);
  g.addColorStop(0,'#284265');g.addColorStop(.6,'#14233f');g.addColorStop(1,'#172240');
  surface(c,0,y,w,h,14,g,'#40557e');
  c.save();traceRoundedRect(c,0,y-6,w,h+6,14);c.clip();
  drawHeroPortrait(c,hero.id,3,y-3,size,{mood:'idle',time:o.motion.time,lookX:o.motion.lean,reduced:o.motion.quiet,closeUp:true});
  c.restore();
  const mid=y+h*.5, base=mid-h*.16;
  fit(c,hero.name,left,base,split-left-37,h<60?14:16,DECK.text);
  segments(c,split-36,base-2,29,4,HERO_MAX_LEVEL,level,hero.accentHex);
  const im=getArtImage('equip_'+gear.id as `equip_${typeof gear.id}`);
  if(im)c.drawImage(im,left,mid+h*.18-8,16,16);
  fit(c,gear.name,left+20,mid+h*.18,split-left-24,12,DECK.muted);
  c.fillStyle='#455980';c.fillRect(split,y+11,1,h-22);
  icon(c,'coin',split+17,mid,20,DECK.gold,true,'#b66a24');
  fit(c,formatRankScore(o.meta.inkCoins),split+31,mid,w-split-52,15,DECK.gold);
  icon(c,'next',w-13,mid,15,DECK.muted);
  add(0,y,w,h,()=>o.utility('workshop'));
}

const navigation = [
  ['rank','排行榜','trophy','#ffdb6c'], ['workshop','潮玩工坊','workshop','#70eaff'],
  ['collection','收藏','collection','#cf9bff'], ['settings','设置','settings','#99baff'],
] as const;

export function drawHub(d:Deck,o:HubSpec) {
  const {c,w,h,add}=d, p=hubGeometry(w,h), {time,enter,lean}=o.motion;
  const active=o.parked?hubMode(o.snapshot):null;
  identity(d,o);
  wordmark(c,w,p.first-44,o.motion);
  if(COHESION){
    const top=p.first-20;
    surface(c,w-36,top-2,36,17,6,'#0b1035ca');
    text(c,'私测',w-18,top+6.5,10.5,'#c8dcff','center');
  }
  (['crisis','zen','protocol'] as const).forEach((kind,i)=>{
    const sel=modes[kind],y=p.first+i*(p.rowH+p.rowGap),mid=y+p.rowH/2;
    const resume=active===kind,locked=kind==='protocol'&&!o.snapshot.protocolUnlocked&&!WX_TRIAL;
    const detail=resume?'暂存 · 第 '+o.snapshot.wave+' 波':
      kind==='crisis'?'危机 '+tiers[o.tier-1]+(COHESION?' · 六波练习':' · 调整难度'):
      kind==='zen'?(COHESION?'自由绘画 · 本周一杆':'无限护盾 · 自由绘画'):
      locked?'通关危机 V 解锁':WX_TRIAL&&!o.snapshot.protocolUnlocked?'试玩 · 不计排名':
      o.bestHeat!==null?'最高 '+o.bestHeat+' 热':'拆机关 · 选路线';
    const accent=resume?DECK.lime:sel.accent;
    const shift=(1-enter)*(6+3*i);
    c.save();c.translate(0,shift);
    surface(c,0,y+4,w,p.rowH,16,'#040719cc');
    surface(c,0,y,w,p.rowH,15,sel.fill);
    if(!district(c,kind,0,y,w,p.rowH,15,lean*2+Math.sin(time*.8+i)*1.35)){
      drawEmblem(c,sel.icon,w*.68-21,mid-21,42);
    }
    traceRoundedRect(c,0,y,w,p.rowH,15);c.strokeStyle=accent+(resume?'ff':'b8');c.lineWidth=resume?2:1.2;c.stroke();
    const left=w<320?13:18;
    surface(c,left,y,Math.min(64,w*.17),2,1,accent);
    const heading=Math.min(21,Math.floor(w*.059));
    c.save();c.translate(left,mid-p.rowH*.145);
    c.font='900 '+heading+'px sans-serif';c.textAlign='left';c.textBaseline='middle';
    c.lineJoin='round';c.lineWidth=3;c.strokeStyle='#070b24cd';c.strokeText(sel.name,0,0);
    c.fillStyle='#fff';c.fillText(sel.name,0,0);
    if(COHESION||kind==='crisis')icon(c,'next',c.measureText(sel.name).width+11,1,15,accent);
    c.restore();
    fit(c,detail,left,mid+p.rowH*.193,w*.48-left,Math.min(13,w*.042),accent);
    const {x,w:cw}=p.cta, cx=x+cw*.5;
    if(resume){
      keycap(c,x-2,mid-19,cw,38,DECK.lime,'#eeffb1',19,true);
      text(c,'继续',cx-2,mid,14,DECK.ink,'center');
    }else{
      surface(c,cx-21,mid-21,42,42,21,'#060c24ce',locked?'#adb4c8':accent,1.5);
      icon(c,locked?'lock':'play',cx-1,mid,locked?20:23,locked?'#d4dbea':'#fff',true);
    }
    c.restore();
    add(0,y,x-4,p.rowH,()=>o.details(kind));
    add(x-3,y,cw+7,p.rowH,()=>o.play(kind));
  });
  if(p.showCrew)crew(d,o,p.crewY,p.crewH);
  if(o.lockedNotice){
    surface(c,0,p.lastEnd-41,w,40,12,'#1c122afc',DECK.orange);
    text(c,'击败危机 V 第 15 波首领',w/2,p.lastEnd-21,14,DECK.orange,'center');
  }
  const col=w/navigation.length;
  surface(c,0,p.navY,w,p.navH,16,'#111c37ed','#354c71');
  navigation.forEach(([key,name,mark,tone],i)=>{
    const x=col*(i+.5);
    icon(c,mark,x,p.navY+p.navH*.33,p.navH>50?25:21,tone);
    text(c,name,x,p.navY+p.navH*.75,12,DECK.text,'center');
    add(i*col,p.navY,col,p.navH,()=>o.utility(key));
  });
}
