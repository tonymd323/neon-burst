import type {GameSnapshot,HeroId,EquipId,MetaState} from '../game/types';
import {HERO_LIST,EQUIP_LIST,EQUIP_MAX_LEVEL,HERO_MAX_LEVEL,getEquipActionCost,getHeroActionCost} from '../game/meta';
import {formatRankScore,rankEmpty,rankSubtitle,drawRankName} from './wxAdaptiveRankText';
import {drawHeroPortrait} from '../render/heroArt';
import {getArtImage} from '../render/artAssets';
import {cutLight} from '../render/cohesionArt';
import {body,closeDeck,compactDeck,DECK,fit,hitButton,lines,paging,panel,primary,quiet,rule,settingSwitch,stage,text,type Deck} from './wxPanelKit';
import type {LocalRankEntry,RankedMode} from './wxRank';
import type {SocialView,WxSessionState} from './wxSocial';
import {WEAPON_TEXT} from '../ui/choiceText';
import {WX_SIEGE} from '../game/protocolSiege';

import {CRISIS_TIERS} from '../game/perks';
import {district} from './wxSkyline';
import {icon,keycap,segments,surface,type Mark} from './wxChrome';
import {modes as configs,sessionLabel,tiers,type HubMode} from './wxHub';
export {drawHub,hubMode,hubGeometry,type HubMode} from './wxHub';

interface ModeSpec {
 kind:HubMode;s:GameSnapshot;tier:number;parked:boolean;sampleBlocked:boolean;select:(n:number)=>void;play:()=>void;close:()=>void;
 drill?:(route:'crisis'|'zen')=>void;book:()=>void; setup:()=>void; notice:string;
}
export function drawMode(outer:Deck,z:ModeSpec){
 const meta=configs[z.kind],route=z.kind,locked=route==='protocol'&&!z.s.protocolUnlocked;
 const target=route==='crisis'?(z.drill?387:320):route==='zen'?333:386;
 compactDeck(outer,target,d=>{
  const {c,w,h}=d,accent=meta.accent;
  stage(d,accent);
  district(c,route,1,1,w-2,85,17);
  text(c,meta.name,16,34,w<320?18:21);
  const purpose=route==='zen'?'弹道就是画笔':route==='crisis'?'守住 15 波，开启无尽':
    WX_SIEGE?'第三波起破阵':'拆机关，选路线';
  fit(c,purpose,16,62,w*.51,13,accent);
  closeDeck(d,z.close);
  let second=0;
  if(route==='crisis'){
   const cfg=CRISIS_TIERS[z.tier]!;
   text(c,'危机难度',16,111,14);
   fit(c,z.notice||cfg.title+' · 得分 ×'+cfg.scoreMult,w-16,111,w-108,12.5,z.notice?DECK.gold:accent,'right');
   const cw=(w-32-20)/5;
   for(let i=0;i<5;i++){
    const t=i+1,x=16+i*(cw+5),selected=t===z.tier,open=t<=z.s.unlockedTier;
    const tone=selected?DECK.ink:open?DECK.text:DECK.muted;
    keycap(c,x,130,cw,53,selected?accent:DECK.tile,selected?accent:DECK.border,10,selected);
    text(c,tiers[i]!,x+cw/2,147,16,tone,'center');
    if(open)segments(c,x+cw*.21,165,cw*.58,4,5,t,tone);
    else icon(c,'lock',x+cw/2,168,13,tone);
    d.add(x,130,cw,53,()=>z.select(t));
   }
   second=198;
  }else if(route==='zen'){
   body(c,'无限护盾，尽管借墙试角度。结算时可以回看整局墨画。',16,107,w-32,13,DECK.muted,2);
   second=150;
  }else{
   body(c,locked?'通关危机 V 第 15 波，解锁正式挑战。':WX_SIEGE?'首球触线，或借墙击锁。选择拆印路线时也要守住防线。':'拆掉橙标，阻止机关生效。战后选择下一条路线。',16,112,w-32,13,DECK.text,2);
   const steps=[['bolt','拆橙标'],['aim','选路线'],['build','收编机关']] as const;
   steps.forEach(([key,name],i)=>{
    const x=16+(w-32)*(i+.5)/3;
    surface(c,x-21,153,42,42,21,'#39263b','#79454c');
    icon(c,key,x,174,23,accent,key==='bolt');
    text(c,name,x,211,12.5,DECK.text,'center');
    if(i!==2)icon(c,'next',x+(w-32)/6,174,15,DECK.muted);
   });
   if(!locked&&z.parked)quiet(d,16,224,w-32,'改协议开新局',z.setup,accent);
   else body(c,locked?(z.notice||'试玩不领奖，退出后不保留进度。'):WX_SIEGE?'进阶不计榜。也可切回原版，参加本周挑战。':'自选契约、使用预设，或参加本周挑战。',16,245,w-32,13,z.notice?DECK.gold:DECK.muted,2);
  }
  if(route!=='protocol'&&z.drill){
   const next=route==='zen'?'本周一杆':'六波练习';
   keycap(c,16,second,w-32,60,DECK.tile,DECK.border);
   icon(c,route==='zen'?'wave':'aim',38,second+30,24,accent);
   text(c,next,60,second+20,15,accent);
   fit(c,route==='zen'?'可补玩前两周，不计正式榜':'练构筑，再带打法进正式局',60,second+41,w-101,12,DECK.muted);
   icon(c,'next',w-34,second+30,15,DECK.text);
   d.add(16,second,w-32,60,()=>z.drill?.(route));
  }
  quiet(d,16,h-113,w-32,'怪物与流派图鉴',z.book,DECK.muted);
  const blocked=locked&&z.sampleBlocked;
  const prompt=blocked?'请先继续或结算暂存局':z.parked?'继续本局':
    locked?'试玩 · 不计榜':route==='protocol'?'配置契约与热力':'开始 '+meta.name;
  primary(d,16,h-61,w-32,prompt,blocked?null:z.play,accent);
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
export function drawSoundDeck(outer:Deck,s:SoundSpec){
 compactDeck(outer,410,d=>{
  const {c,w,h}=d;
  panel(d,'声音与显示',s.close,DECK.aqua);
  if(s.wechat){
   const state=s.wechat.state, canTry=state!=='checking'&&state!=='ready';
   const left=w-148;
   fit(c,sessionLabel(state),left+47,26,94,12.5,canTry?DECK.aqua:DECK.muted,'center');
   if(canTry)d.add(left,4,94,44,s.wechat.connect);
  }
  const toggle=(y:number,mark:Mark,title:string,enabled:boolean,fn:(()=>void)|null)=>
    settingSwitch(d,10,y,w-20,50,mark,title,enabled,fn);
  toggle(53,s.muted?'muted':'sound','游戏声音',!s.muted,s.master);
  toggle(105,'music','背景音乐',s.bgm&&!s.muted,s.muted?null:s.music);
  if(s.trySound)hitButton(d,16,157,w-32,44,'点按恢复背景音乐',s.trySound,DECK.tile,DECK.aqua,13);
  else{
   const playing=!s.muted&&s.bgm&&s.notice.startsWith('正在播放');
   const tone=playing?DECK.aqua:DECK.muted;
   surface(c,16,159,w-32,38,10,'#0b1731');
   if(playing){
    for(let i=0;i<5;i++){
     const bar=8+(s.reduced||s.weak?i%3*3:5*Math.sin(i*1.9+Date.now()*.006)+4);
     c.fillStyle=tone;c.fillRect(29+4*i,178-bar/2,2.5,bar);
    }
   }
   const note=s.muted?'已静音，音乐偏好已保留':!s.bgm?'仅播放音效':s.notice||'音乐会随战况变化';
   fit(c,note,playing?60:28,178,w-(playing?89:56),12.5,tone);
  }
  toggle(209,'stars','精简特效',s.reduced,s.effects);
  toggle(261,'bolt','减弱闪烁',s.weak||s.reduced,s.reduced?null:s.flashes);
  if(s.reduced)text(c,'精简特效已自动减弱闪烁',19,325,12,DECK.muted);
  if(s.book)hitButton(d,16,h-59,w-32,44,'怪物与流派图鉴',s.book,DECK.tile,DECK.aqua,14);
 },{width:378});
}

export type ShopTab='heroes'|'weapons'|'charms';
export class AdaptiveShop {
 private tab:ShopTab='heroes';private page=0;private detail:string|null=null;private detailPage=0;
 open(tab:ShopTab='heroes'){this.tab=tab;this.page=0;this.detail=null;this.detailPage=0;}
 draw(d:Deck,a:{meta:MetaState;reduced:boolean;time:number;parked:boolean;close:()=>void;studio:()=>void;demo:(m:MetaState)=>void;
  buyHero:(id:HeroId)=>boolean;pickHero:(id:HeroId)=>boolean;buyEquip:(id:EquipId)=>boolean;pickEquip:(id:EquipId)=>boolean}){
  const {h}=d,m=a.meta;
  const rows=this.tab==='heroes'?HERO_LIST.map(it=>({
   id:it.id,name:it.name,title:it.passiveTitle,detail:it.passiveDesc,level:m.heroLevels[it.id]??0,max:HERO_MAX_LEVEL,
   cost:getHeroActionCost(m,it.id),active:m.selectedHero===it.id,buyTitle:'解锁',selectTitle:'出战',
   buy:()=>a.buyHero(it.id),pick:()=>a.pickHero(it.id),demo:()=>a.demo({...m,selectedHero:it.id}),
   art:(c:CanvasRenderingContext2D,x:number,y:number,z:number)=>drawHeroPortrait(c,it.id,x,y,z,{time:z>44?a.time:0,reduced:a.reduced||z<=44,closeUp:true})})):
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
      icon(c,'coin',25,26,19,DECK.gold,true,'#b66a24');
      fit(c,'喷墨币 '+coins,42,26,w-100,14,DECK.gold);
      e.art(c,16,52,68);
      fit(c,e.name,96,76,w-113,20,DECK.text);
      text(c,(e.level?'Lv.'+e.level+'/'+e.max:'未解锁')+(e.active?' · 使用中':''),96,102,13,DECK.aqua);
      segments(c,96,116,Math.min(w-116,127),4,e.max,e.level,DECK.aqua);
      rule(c,16,134,w-32);
      text(c,e.title,16,155,15);
      c.font='600 14px sans-serif';
      const paragraph=lines(e.detail,w-32,t=>c.measureText(t).width);
      const pp=Math.max(2,Math.floor((h-318)/20)),pages=Math.max(1,Math.ceil(paragraph.length/pp));
      this.detailPage=Math.max(0,Math.min(pages-1,this.detailPage));
      paragraph.slice(this.detailPage*pp,(this.detailPage+1)*pp).forEach((line,i)=>text(c,line,16,180+i*20,14,DECK.muted,'left',false));
      if(pages>1)paging(f,h-153,this.detailPage,pages,v=>{this.detailPage=v;});
      rule(c,16,h-104,w-32);
      const half=(w-40)/2;
      hitButton(f,16,h-99,half,44,'试射',e.demo,DECK.tile,DECK.aqua);
      if(e.cost!==null)primary(f,24+half,h-99,half,(e.level?'升级':e.buyTitle)+' '+e.cost,payable(e),DECK.gold,44);
      quiet(f,16,h-52,half,'返回工坊',back);
      if(e.level)quiet(f,24+half,h-52,half,e.active?'已装备':e.selectTitle,e.active||a.parked?null:()=>{e.pick();},DECK.aqua);
      else if(!afford(e.cost)&&e.cost!==null)fit(c,'还差 '+(e.cost-m.inkCoins)+' 币',24+half*1.5,h-30,half,12,DECK.muted,'center');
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
  compactDeck(d,listY+Math.max(1,actual.length>per?per:chunk.length)*stride+(max>1?foot:14),f=>{
   const {c,w,h}=f;stage(f,DECK.aqua,a.close);
   text(c,'潮玩工坊',16,24,22);
   icon(c,'coin',25,60,19,DECK.gold,true,'#b66a24');
   fit(c,'喷墨币 '+coins,41,60,w-146,13,DECK.gold);
   icon(c,'aim',w-69,63,18,DECK.aqua);
   quiet(f,w-100,43,84,'试射场',a.studio,DECK.aqua,'right');
   const tabW=(w-32)/3;
   const tabs=[['heroes','英雄'],['weapons','武器'],['charms','护符']] as const;
   tabs.forEach(([key,name],i)=>{
    const x=16+i*tabW,selected=key===this.tab;
    quiet(f,x,77,tabW,name,()=>{this.tab=key;this.page=0;},selected?DECK.aqua:DECK.muted,'center',14);
    if(selected)rule(c,x+9,114,tabW-18,DECK.aqua);
   });
   if(focus){
    const bg=c.createLinearGradient(16,119,w-16,200);bg.addColorStop(0,'#205263');bg.addColorStop(1,'#172544');
    surface(c,16,122,w-32,83,13,bg,'#4aa5b6');
    focus.art(c,22,130,66);
    fit(c,focus.name,99,143,w-141,17);
    const state=focus.active?'使用中':'已解锁';
    text(c,state+' · Lv.'+focus.level+'/'+focus.max,99,168,12.5,DECK.aqua);
    if(a.parked)fit(c,'暂存局结束后可更换',99,189,w-140,11.5,DECK.muted);
    else segments(c,99,186,Math.min(126,w-150),4,focus.max,focus.level,DECK.aqua);
    icon(c,'next',w-33,163,18,DECK.aqua);
    f.add(16,122,w-32,83,()=>show(focus.id));
   }else{
    text(c,'未佩戴护符',16,146,16,DECK.aqua);
    body(c,a.parked?'结束暂存局以后可以更换装备。':'挑一件查看效果，也可以先试射。',16,173,w-32,13,DECK.muted,2);
   }
   chunk.forEach((e,i)=>{
    const y=listY+i*stride, tx=67, right=w-97;
    rule(c,16,y+1,w-32);
    surface(c,16,y+8,43,43,11,'#223858');
    e.art(c,18,y+10,39);
    fit(c,e.name,tx,y+19,right-tx-16,14.5);
    if(e.level){
      text(c,'Lv.'+e.level,tx,y+40,12,DECK.muted);
      segments(c,tx+36,y+38,Math.min(59,right-tx-56),4,e.max,e.level,DECK.aqua);
    }else{
      icon(c,'lock',tx+6,y+40,13,DECK.muted);
      fit(c,this.tab==='heroes'?e.title:'未锻造',tx+17,y+40,right-tx-33,12,DECK.muted);
    }
    icon(c,'next',right-10,y+29,13,DECK.muted);
    f.add(16,y+4,right-19,51,()=>show(e.id));
    if(e.level)hitButton(f,right,y+7,81,44,e.selectTitle,a.parked?null:()=>{e.pick();},DECK.tile,DECK.aqua,13);
    else if(e.cost!==null){
      const buy=payable(e);
      if(buy)hitButton(f,right,y+7,81,44,e.buyTitle+' '+e.cost,buy,DECK.gold,DECK.ink,12.5);
      else {
        icon(c,'coin',right+26,y+29,16,DECK.muted);
        text(c,String(e.cost),right+40,y+29,13,DECK.muted);
        f.add(right,y+7,81,44,()=>show(e.id));
      }
    }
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
function rankMessage(d:Deck,symbol:Mark,title:string,note:string,center:number){
 const {c,w}=d, color=symbol==='trophy'?DECK.gold:DECK.aqua;
 const size=center<260?44:68,y=center-size*.5-10;
 const glow=c.createRadialGradient(w/2,y,0,w/2,y,size*.95);
 glow.addColorStop(0,color+'2a');glow.addColorStop(1,color+'00');
 c.fillStyle=glow;c.fillRect(w/2-size,y-size,size*2,size*2);
 surface(c,w/2-size/2,y-size/2,size,size,size/2,'#132849',color+'64');
 icon(c,symbol,w/2,y,size*.57,color);
 icon(c,'stars',w/2-size*.58,y+4,15,color,true);
 icon(c,'stars',w/2+size*.57,y-size*.27,20,color,true);
 fit(c,title,w/2,center+13,w-35,15,DECK.text,'center');
 fit(c,note,w/2,center+38,w-35,12.5,DECK.muted,'center');
}
function drawFriends(d:Deck,a:SocialRankPane,friend:HTMLCanvasElement|null){
 const {c,w,h}=d,v=a.view;
 if(!v.available){
   rankMessage(d,'friends','请在微信小游戏内查看','游客可继续使用本地战绩榜',(h+145)/2);
   return;
 }
 const actionY=h-60,bottom=actionY-25;
 const listY=156,listH=Math.max(60,bottom-listY-16);
 const drawW=w-24;
 const display=(sync:boolean)=>a.display(Math.round(drawW*2),Math.round(listH*2),sync);
 const hint=v.friends==='checking'?'正在连接微信或等待授权…':
   v.friends==='privacy-config'?'当前版本未开通微信朋友关系':
   v.friends==='privacy-declined'?'未同意隐私指引，可继续游客游玩':
   v.friends==='denied'?'未授权微信朋友信息':
   v.friends==='retry'?'微信暂时不可用，请重试':
   v.friends==='unsupported'?'当前微信环境无法打开好友榜':
   '看看哪些好友也在玩';
 if(v.friends==='surface'&&friend){
   text(c,'等待微信返回，可稍后刷新',w/2,listY+Math.min(60,listH/2),13,DECK.muted,'center');
   try {
    const scale=Math.min(drawW/friend.width,listH/friend.height);
    if(scale>0&&Number.isFinite(scale))c.drawImage(friend,(w-friend.width*scale)/2,listY,friend.width*scale,friend.height*scale);
   }catch{/* Manual refresh remains accessible if the surface was reclaimed. */}
 }else{
   rankMessage(d,v.friends==='denied'?'lock':'friends',hint,
    v.friends==='idle'?'查看榜单需授权微信朋友信息':'本地战绩和存档不受影响',listY+listH*.54);
 }
 rule(c,16,bottom-13,w-32);
 fit(c,a.canSync?'点同步才会分享本模式的本机最佳成绩':'暂无可同步的正式战绩',w/2,bottom+2,w-34,12.5,DECK.muted,'center');
 const half=(w-40)/2,busy=v.friends==='checking',needSettings=v.friends==='denied'&&v.settings;
 const label=busy?'请稍候…':needSettings?'去微信设置':v.friends==='surface'?'刷新好友榜':'授权并查看';
 primary(d,16,actionY,a.canSync?half:w-32,label,busy?null:needSettings?a.settings:()=>display(false),DECK.aqua,44);
 if(a.canSync)hitButton(d,24+half,actionY,half,44,'同步本机成绩',!busy&&!needSettings?()=>display(true):null,
   DECK.tile,DECK.text,13);
}

export class AdaptiveRank {
 private page=0;
 reset(){this.page=0;}
 draw(outer:Deck,a:{mode:RankedMode|'assisted';source:'local'|'friends';close:()=>void;setSource:(source:'local'|'friends')=>void;
   setMode:(m:RankedMode|'assisted')=>void;entries:(m:RankedMode|'assisted')=>LocalRankEntry[];friend:HTMLCanvasElement|null;
   social?:SocialRankPane}){
  const rows=a.source==='local'?a.entries(a.mode):[];
  const height=a.source==='friends'?530:Math.max(382,205+Math.min(6,rows.length)*76);
  compactDeck(outer,height,d=>{
   const {c,w,h}=d;
   panel(d,'霓虹排行榜',a.close,DECK.gold);
   const k=(w-32)/2;
   surface(c,12,56,w-24,46,13,'#09152c');
   (['local','friends'] as const).forEach((s,i)=>{
    const selected=s===a.source, x=16+i*k;
    if(selected)keycap(c,x,60,k,38,'#214863','#418599');
    const tone=selected?DECK.aqua:DECK.muted;
    icon(c,i?'friends':'trophy',x+k/2-39,79,18,tone);
    text(c,i?'微信好友榜':'本地战绩榜',x+k/2+10,79,13.5,tone,'center');
    d.add(x,57,k,44,()=>{this.page=0;a.setSource(s);});
   });
   const tabs:[RankedMode|'assisted',string][]=[['roguelite','危机'],['zen','禅意'],['protocol','逆火']];
   if(a.source==='local')tabs.push(['assisted','辅助']);
   const sub=(w-32)/tabs.length;
   rule(c,16,146,w-32);
   tabs.forEach(([id,n],i)=>{
    const x=16+i*sub;
    quiet(d,x,103,sub,n,()=>{this.page=0;a.setMode(id);},a.mode===id?DECK.gold:DECK.muted,'center',14);
    if(a.mode===id)surface(c,x+sub*.31,145,sub*.38,3,1.5,DECK.gold);
   });
   if(a.source==='friends'){
    if(a.social)drawFriends(d,a.social,a.friend);
    else if(a.friend)c.drawImage(a.friend,12,156,w-24,h-170);
    else rankMessage(d,'friends','本机私测未连接好友数据','可切换至本地战绩榜',(h+145)/2);
    return;
   }
   if(!rows.length){
    const [title,reason]=rankEmpty(a.mode).split('。');
    rankMessage(d,'trophy',title,reason??'',(h+147)/2+6);
    return;
   }
   const stride=76,count=Math.max(1,Math.floor((h-205)/stride)),pages=Math.ceil(rows.length/count);
   this.page=Math.max(0,Math.min(pages-1,this.page));
   const best=Math.max(1,...rows.map(r=>r.heat??r.score));
   rows.slice(this.page*count,(this.page+1)*count).forEach((r,i)=>{
    const y=155+i*stride,j=this.page*count+i+1,medal=[DECK.gold,'#cde5ff','#ffac8a'][j-1]??DECK.muted;
    surface(c,12,y,w-24,70,11,j===1?'#302b46':DECK.tile,j===1?'#735c46':DECK.border);
    text(c,'#'+j,32,y+30,16,medal,'center');
    const key=r.heat===undefined?formatRankScore(r.score):r.heat+' 热';
    c.font='800 14px sans-serif';
    drawRankName(c,r.playerName||'游客玩家',55,y+15,w-89-c.measureText(key).width);
    text(c,key,w-22,y+15,14,DECK.aqua,'right');
    fit(c,rankSubtitle(r),55,y+34,w-78,12,DECK.text);
    fit(c,[r.heroName,r.date].filter(Boolean).join(' · '),55,y+51,w-78,11.5,DECK.muted);
    c.fillStyle=medal;c.fillRect(55,y+63,(w-78)*(r.heat??r.score)/best,2);
   });
   if(pages>1)paging(d,h-49,this.page,pages,v=>{this.page=v;});
  },{width:398});
 }
}
