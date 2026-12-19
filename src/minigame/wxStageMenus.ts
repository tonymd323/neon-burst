import type {GameSnapshot,StarterCoreId} from '../game/types';
import {STARTER_CORES} from '../game/perks';
import {drawEmblem} from '../render/emblems';
import {drawHeroPortrait} from '../render/heroArt';
import {cutLight} from '../render/cohesionArt';
import {body,compactDeck,DECK,fit,primary,quiet,rule,stage,text,type Deck} from './wxPanelKit';
import {box} from './wxViews';

const cores:Record<StarterCoreId,{line:string;color:string;verb:string}>={
 thunder_core:{line:'暴击时闪电跳到旁边的怪',color:'#a0e7ff',verb:'连锁'},
 phantom_core:{line:'击碎后穿过，接着打后排',color:'#cec0ff',verb:'穿透'},
 fusion_core:{line:'弹珠更重，开局多 15% 超载',color:'#ffb290',verb:'重击'},
};
type StarterOptions={detail:StarterCoreId|null;recommend:StarterCoreId|null;learned:StarterCoreId|null;
 explain:(id:StarterCoreId|null)=>void;choose:(id:StarterCoreId)=>void;skip?:()=>void;
 passive:(id:StarterCoreId)=>string;ultimate:(id:StarterCoreId)=>string;reward:(id:StarterCoreId)=>string;};
export function drawStarterStage(outer:Deck,s:GameSnapshot,o:StarterOptions){
 const skin=s.protocol?'protocol':'crisis';
 const accent=s.protocol?DECK.orange:DECK.pink;
 if(o.detail){
  const id=o.detail,a=cores[id],core=STARTER_CORES[id];
  compactDeck(outer,350,d=>{
   const {c,w,h}=d;stage(d,a.color,()=>o.explain(null));cutLight(c,1,1,w-2,106,skin);
   drawEmblem(c,id,15,21,53);
   text(c,core.name,78,40,22);
   text(c,a.verb+' · 开局 +1 球',78,68,13,a.color);
   rule(c,16,87,w-32);
   text(c,'开局特性',16,110,13,a.color);
   body(c,o.passive(id),16,134,w-32,13,DECK.text,3);
   text(c,core.ultimateName,16,199,14,a.color);
   body(c,o.ultimate(id),16,221,w-32,13,DECK.muted,3);
   const reward=o.reward(id);if(reward)fit(c,reward,16,h-67,w-32,12,DECK.gold);
   primary(d,16,h-52,w-32,'选择'+core.name,()=>o.choose(id),a.color);
  });
  return;
 }
 compactDeck(outer,356,d=>{
  const {c,w,h}=d;stage(d,accent);cutLight(c,1,1,w-2,80,skin);
  text(c,'选择初始流派',16,27,22);
  text(c,'三种打法都从 +1 球起步',16,56,13,DECK.muted);
  if(o.skip)quiet(d,w-94,7,78,'跳过引导',o.skip,DECK.muted,'right',12);
  const top=77,stride=70;
  s.starterChoices.forEach((choice,i)=>{
   const id=choice.id,a=cores[id],y=top+i*stride, recommend=id===o.recommend;
   if(recommend)box(c,12,y+1,w-24,stride-3,'#213147',undefined,9);
   else rule(c,16,y+1,w-32);
   drawEmblem(c,id,19,y+15,38);
   fit(c,choice.name,64,y+25,w-140,16,DECK.text);
   fit(c,a.line,64,y+49,w-130,12.5,a.color);
   if(id===o.learned||recommend)
    text(c,id===o.learned?'六波同款':'推荐',w-18,y+14,10.5,a.color,'right');
   // Wide choice hit and separate full-width details hit share no interior.
   d.add(13,y+3,w-81,stride-7,()=>o.choose(id));
   quiet(d,w-65,y+22,51,'详情 ›',()=>o.explain(id),DECK.muted,'center',12);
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
  text(c,o.score,w-16,40,36,DECK.text,'right');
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
  fit(c,o.reward,16,receipt,w*.6,13,DECK.gold);
  if(o.newMark)fit(c,'新纪念 · '+o.newMark,w-16,receipt,w*.49,11.5,tone,'right');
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
