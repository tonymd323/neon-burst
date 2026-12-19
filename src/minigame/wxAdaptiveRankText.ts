import type {LocalRankEntry,RankedMode} from './wxRank';
import {DECK,text} from './wxPanelKit';
export function rankEmpty(m:RankedMode|'assisted'){
 if(m==='protocol')return '暂无逆火战绩。正式挑战无辅助通关 15 波后上榜；试用与复盘不计榜。';
 if(m==='assisted')return '暂无辅助局战绩。辅助局与正式榜分开记录。';
 return '暂无本地战绩。完成一局，成绩会在本机显示。';
}
export function rankSubtitle(r:LocalRankEntry){
 const mode=r.heat!==undefined?'逆火':r.mode==='zen'?'禅意':'危机 '+(['I','II','III','IV','V'][(r.crisisTier??1)-1]??'I');
 if(r.heat!==undefined)return '通关 · '+formatRankScore(r.score)+' 分 · '+(r.health??0)+' 血 · '+(r.turns??0)+' 发';
 return mode+(r.victory?' 通关':'')+' · 第 '+r.wave+' 波 · ×'+r.maxCombo;
}
export function formatRankScore(score:number) {
 if(score>=1_000_000_000_000)return (score/1_000_000_000_000).toFixed(1).replace(/\.0$/,'')+' 万亿';
 if(score>=100_000_000)return (score/100_000_000).toFixed(1).replace(/\.0$/,'')+' 亿';
 return String(score).replace(/\B(?=(\d{3})+(?!\d))/g,',');
}
export function drawRankName(c:CanvasRenderingContext2D,name:string,x:number,y:number,max:number){
 c.font='800 14px sans-serif';let label=name;
 while(label.length>1&&c.measureText(label+(label!==name?'…':'')).width>max)label=Array.from(label).slice(0,-1).join('');
 text(c,label===name?name:label+'…',x,y,14,DECK.text);
}
