import type {GameSnapshot,StarterCoreId} from '../game/types';
import {STARTER_CORES} from '../game/perks';
import {drawEmblem} from '../render/emblems';
import {drawHeroPortrait} from '../render/heroArt';
import {cutLight} from '../render/cohesionArt';
import {body,compactDeck,DECK,fit,primary,quiet,rule,stage,text,type Deck} from './wxPanelKit';
import {box} from './wxViews';
import {icon,surface} from './wxChrome';
import {coreSample} from './wxFirstRun';
import {district,type MotionFrame} from './wxSkyline';

const cores:Record<StarterCoreId,{line:string;color:string}>={
 thunder_core:{line:'暴击时闪电跳到旁边的怪',color:'#a0e7ff'},
 phantom_core:{line:'击碎后穿过，接着打后排',color:'#cec0ff'},
 fusion_core:{line:'弹珠更重，开局多 15% 超载',color:'#ffb290'},
};
type StarterOptions={motion:MotionFrame;detail:StarterCoreId|null;recommend:StarterCoreId|null;learned:StarterCoreId|null;
 explain:(id:StarterCoreId|null)=>void;choose:(id:StarterCoreId)=>void;skip?:()=>void;
 passive:(id:StarterCoreId)=>string;ultimate:(id:StarterCoreId)=>string;reward:(id:StarterCoreId)=>string;};
export function drawStarterStage(outer:Deck,s:GameSnapshot,o:StarterOptions){
 const skin=s.protocol?'protocol':'crisis';
 const accent=s.protocol?DECK.orange:DECK.pink;
 const beat=o.motion.quiet ? .78 : Math.min(1,(o.motion.time*.46%1)*1.4);
 if(o.detail){
  const id=o.detail,a=cores[id],core=STARTER_CORES[id];
  compactDeck(outer,388,d=>{
   const {c,w,h}=d;stage(d,a.color,()=>o.explain(null));cutLight(c,1,1,w-2,106,skin);
   drawEmblem(c,id,15,21,53);
   text(c,core.name,78,40,22);
   text(c,core.subtitle,78,68,13,a.color);
   // On narrow phones the choice rows have no room for the animated sample.
   // Keep it alongside the passive description on every detail sheet.
   const compact=w<326, scale=compact ? .64 : .89, right=compact?99:132;
   const boxH=Math.min(112,h-267);
   surface(c,13,93,w-26,boxH,14,'#09152f',a.color+'59');
   text(c,'开局特性',25,114,13,a.color);
   body(c,o.passive(id),25,138,w-25-right,compact?12:13,DECK.text,4);
   c.save();c.translate(w-right+5,93+boxH/2);c.scale(scale,scale);
   coreSample(c,id,0,0,beat);
   c.restore();
   icon(c,'bolt',25,120+boxH,18,a.color,true);
   text(c,core.ultimateName,43,120+boxH,15,a.color);
   body(c,o.ultimate(id),17,145+boxH,w-34,13,DECK.muted,3);
   const reward=o.reward(id);if(reward)fit(c,reward,16,h-75,w-32,12,DECK.gold);
   primary(d,16,h-60,w-32,'选择'+core.name,()=>o.choose(id),a.color);
  });
  return;
 }
 compactDeck(outer,471,d=>{
  const {c,w,h}=d;stage(d,accent);
  district(c,skin,1,1,w-2,77,17);
  text(c,'选择初始流派',16,27,w<320?18:21);
  fit(c,'三种打法都从 +1 球起步',16,55,w*.56,12.5,DECK.text);
  if(o.skip){
    surface(c,w-86,14,75,30,15,'#071327de','#527197');
    quiet(d,w-92,7,87,'跳过引导',o.skip,DECK.text,'center',12);
  }
  const top=86,stride=Math.floor((h-top-48)/3);
  s.starterChoices.forEach((choice,i)=>{
   const id=choice.id,a=cores[id],y=top+i*stride, recommend=id===o.recommend;
   const roomy=stride>=91, mid=y+(stride-8)/2, title=roomy?mid-14:mid-11;
   const bg=c.createLinearGradient(13,y,w-12,y+stride);
   bg.addColorStop(0,a.color+(recommend?'33':'21'));bg.addColorStop(1,'#162343');
   surface(c,12,y,w-24,stride-8,13,bg,recommend?a.color:'#3b4c6d');
   const size=roomy?43:36, left=22+size+5;
   drawEmblem(c,id,19,title-size/2+1,size);
   const right=w-74, end=w-19;
   const tag=id===o.learned?'六波同款':recommend?'推荐':'', tw=tag?tag.length*11+12:0;
   const showSample=roomy&&w-left-105-tw>=74;
   const tagX=showSample?w-105-tw:end-tw;
   fit(c,choice.name,left,title,tagX-left-5,roomy?17:15,DECK.text);
   fit(c,a.line,roomy?23:left,roomy?mid+22:mid+11,right-(roomy?23:left)-2,roomy?13:12,a.color);
   if(showSample){
     c.save();c.translate(w-97,title);c.scale(.60,.60);
     coreSample(c,id,0,0,beat);
     c.restore();
   }
   if(tag){
     surface(c,tagX,title-10,tw,20,9,a.color);
     text(c,tag,tagX+tw/2,title,10.5,DECK.ink,'center');
   }
   const yDetail=y+stride-52;
   icon(c,'next',end-5,yDetail+22,13,DECK.muted);
   d.add(13,y,right-14,stride-8,()=>o.choose(id));
   text(c,'详情',right+22,yDetail+22,12,DECK.muted,'center');
   d.add(right,y,61,stride-8,()=>o.explain(id));
  });
  const summary=o.learned?'六波练过的打法，可带入这局':s.protocol?
    s.protocol.config.practice?'试玩不计榜、不领奖':'流派有独立热力悬赏，可点详情查看':
    '第 15 波后可继续无尽';
  rule(c,16,h-52,w-32);
  fit(c,summary,16,h-26,w-32,12.5,DECK.muted);
 },{width:382});
}
export type ZenReportSpec={
 score:string;status:string;wave:number;chain:number;reward:string;inkCount:number;inkTruncated:boolean;newMark?:string;
 reduced:boolean;drawInk:(x:number,y:number,w:number,h:number)=>boolean;
 replay:()=>void;gallery:()=>void;practice:()=>void;rank:()=>void;collection:()=>void;workshop:()=>void;sound:()=>void;close:()=>void;
};
export function drawZenReport(outer:Deck,s:GameSnapshot,o:ZenReportSpec){
 compactDeck(outer,480,d=>{
  const {c,w,h}=d,tone='#abffd5';stage(d,tone);
  cutLight(c,1,1,w-2,97,'zen');
  text(c,'禅意泼墨',16,25,22);
  fit(c,o.status,16,54,w*.50,12.5,DECK.muted);
  fit(c,o.score,w-16,40,w*.54-15,36,DECK.text,'right');
  fit(c,'第 '+o.wave+' 波 · 连击 ×'+o.chain,w-16,73,w-32,13,DECK.muted,'right');
  rule(c,16,84,w-32);
  const inkH=Math.max(96,h-270),inkY=91;
  box(c,16,inkY,w-32,inkH,'#101e2a',undefined,9);
  const drawn=o.inkCount>0&&o.drawInk(19,inkY+3,w-38,inkH-6);
  if(drawn){
   text(c,(o.inkTruncated?'近 ':'')+o.inkCount+' 笔',28,inkY+15,11.5,tone);
   text(c,'看本局墨画',w-26,inkY+inkH-17,13,tone,'right');
   d.add(16,inkY,w-32,inkH,o.gallery);
  }else{
   const icon=Math.min(76,inkH-42);
   drawHeroPortrait(c,s.heroId,(w-icon)/2,inkY+8,icon,{mood:'proud',reduced:o.reduced,closeUp:true});
   text(c,'这局还没有留下墨迹',w/2,inkY+inkH-16,12.5,DECK.muted,'center');
  }
  const receipt=inkY+inkH+16;
  fit(c,o.reward,16,receipt,o.newMark?w*.50-18:w-32,13,DECK.gold);
  if(o.newMark)fit(c,'新纪念 · '+o.newMark,w-16,receipt,w*.50-18,11.5,tone,'right');
  const yy=receipt+12;
  const across=(w-39)*.61;
  primary(d,16,yy,across,'再开整局',o.replay,tone,44);
  quiet(d,24+across,yy,w-40-across,'练下一杆',o.practice,DECK.muted);
  rule(c,16,yy+50,w-32);
  const rows=[['排行榜',o.rank],['收藏成就',o.collection],['潮玩工坊',o.workshop],['声音设置',o.sound]] as const;
  const width=(w-32)/4;
  rows.forEach(([name,fn],i)=>quiet(d,16+i*width,yy+53,width,name,fn,DECK.muted,'center',12));
  quiet(d,16,yy+99,w-32,'返回大厅',o.close,DECK.muted);
 },{width:394});
}
