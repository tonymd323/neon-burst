import type {WxHudLayout} from './wxHud';
import type {AddHit} from './wxViews';
import {box} from './wxViews';

export const DECK={bg:'#11182e',panel:'#19213e',tile:'#222e50',border:'#465981',text:'#f6f8ff',
 muted:'#c2d0ed',aqua:'#70ffe4',lime:'#c4ff28',pink:'#ff94bd',orange:'#ffa07a',gold:'#ffdf7c',ink:'#101627'};
export type Deck = { c:CanvasRenderingContext2D; add:AddHit; w:number; h:number };
export function deckFrame(l:WxHudLayout,topRoom=0){
 const top=Math.max(l.safeTop,l.menuBottom)+7+topRoom;
 const w=Math.min(440,Math.max(1,l.cssWidth-32));
 return {x:Math.round((l.cssWidth-w)/2),y:top,w,h:Math.max(1,l.cssHeight-l.safeBottom-8-top)};
}
export function cssDeck(c:CanvasRenderingContext2D,l:WxHudLayout,hit:AddHit,draw:(deck:Deck)=>void,topRoom=0){
 const f=deckFrame(l,topRoom);
 c.save();c.setTransform(l.dpr,0,0,l.dpr,f.x*l.dpr,f.y*l.dpr);
 draw({c,w:f.w,h:f.h,add:(x,y,w,h,fn)=>hit(f.x+x,f.y+y,w,h,fn)});
 c.restore();
}
export function text(c:CanvasRenderingContext2D,value:string,x:number,y:number,size=14,tone=DECK.text,align:CanvasTextAlign='left',bold=true){
 c.font=(bold?'800 ':'600 ')+size+'px sans-serif';c.textBaseline='middle';c.textAlign=align;c.fillStyle=tone;
 c.fillText(value,x,y);
}
export function tokens(value:string):string[]{
 // Keep signed decimals, their suffixes, and compact Lv. units together.
 return value.match(/Lv\.\d+(?:\/\d+)?|[+−-]?\d+(?:(?:,\d{3})|(?:\.\d+))*[ \t]*(?:[×x%％倍热波币球伤盾帧发点级]|晶核|生命)?|[A-Za-z]+(?:[.-][A-Za-z]+)*|[^\s]|\s+/gu)??[];
}
export function lines(value:string,max:number,measure:(s:string)=>number):string[]{
 const out:string[]=[];let line='';
 for(const word of tokens(value)){
   if(word.includes('\n')) { if(line.trim())out.push(line.trimEnd());line='';continue; }
   if(line && measure(line+word)>max && !/^[，、。！；：）》]/u.test(word)){
     out.push(line.trimEnd());line=word.trimStart();
   } else line+=word;
 }
 if(line.trim())out.push(line.trimEnd());
 return out;
}
export function body(c:CanvasRenderingContext2D,value:string,x:number,y:number,w:number,size=13,tone=DECK.muted,maxLines=10){
 c.font='600 '+size+'px sans-serif';
 const row=lines(value,w,t=>c.measureText(t).width);
 row.slice(0,maxLines).forEach((t,i)=>text(c,t,x,y+i*(size+5),size,tone,'left',false));
 return row;
}
export function hitButton(d:Deck,x:number,y:number,w:number,h:number,value:string,fn:(()=>void)|null,
 fill=DECK.tile,tone=DECK.text,size=14){
 const {c,add}=d;
 box(c,x,y,w,h,fn?fill:'#182139',fn?DECK.border:'#303951',10);
 text(c,value,x+w/2,y+h/2,size,fn?tone:'#adbad8','center');
 if(fn)add(x,y,w,h,fn);
}
/** Draw a real cross while retaining a text label for canvas/high-contrast hosts. */
export function closeDeck(d:Deck,fn:()=>void,x=d.w-48,y=4){
 const {c,add}=d;box(c,x,y,44,44,DECK.tile,DECK.border,10);
 text(c,'×',x+22,y+22,22,DECK.text,'center');
 add(x,y,44,44,fn);
}
export function panel(d:Deck,title:string,close:()=>void,hue=DECK.aqua){
 box(d.c,0,0,d.w,d.h,DECK.panel,DECK.border,16);
 box(d.c,12,13,3,24,hue,undefined,2);
 text(d.c,title,23,26,19);
 closeDeck(d,close);
}
export function paging(d:Deck,y:number,page:number,pages:number,select:(page:number)=>void){
 hitButton(d,8,y,70,44,'上一页',page?()=>select(page-1):null);
 hitButton(d,d.w-78,y,70,44,'下一页',page+1<pages?()=>select(page+1):null);
 text(d.c,(page+1)+' / '+Math.max(1,pages),d.w/2,y+22,13,DECK.muted,'center');
}

/** The release guard protects a held pointer. This protects a fresh touch aimed at
 * a previously visible button: no historic aim-bar center can ever discard balls. */
export function shotDock(l:WxHudLayout){
 const barW=Math.min(l.cssWidth-16,Math.max(368,400*l.scale));
 const left=(l.cssWidth-barW)/2;
 const boardBottom=l.offsetY+640*l.scale;
 const bottom=l.cssHeight-l.safeBottom;
 const y=Math.min(boardBottom+2,bottom-44);
 const right=left+barW;
 const utilityWidth=Math.min(46,Math.floor(((l.cssWidth/2)-left-16)/3));
 const gap=4;
 const recall=left+2*(utilityWidth+gap);
 const overX=Math.max(recall+utilityWidth+12,left+154);
 return { y,h:44,left,right,utilityWidth,gap,recall,overX,overW:right-overX };
}

/** Content-sized scenic sheet. Cut from the same slate as the game's court;
 * it never stretches whitespace merely because the phone is taller. */
export function compactDeck(d:Deck,height:number,draw:(d:Deck)=>void,options:{align?:'start'|'middle';width?:number}={}){
 const w=Math.min(d.w,options.width??d.w),h=Math.min(d.h,height);
 const x=Math.round((d.w-w)/2);
 const extra=Math.max(0,d.h-h);
 const y=options.align==='start'?Math.min(18,Math.floor(extra*.12)):Math.round(extra*.47);
 d.c.save();d.c.translate(x,y);
 draw({c:d.c,w,h,add:(a,b,c,e,f)=>d.add(x+a,y+b,c,e,f)});
 d.c.restore();
}

export function rule(c:CanvasRenderingContext2D,x:number,y:number,w:number,color='#33445b'){
 c.fillStyle=color;c.fillRect(x,Math.round(y)+.5,w,1);
}

export function stage(d:Deck,accent:string,close?:()=>void){
 const {c,w,h}=d, g=c.createLinearGradient(0,0,w,h);
 g.addColorStop(0,'#1b2943');g.addColorStop(.52,'#111b2f');g.addColorStop(1,'#12192c');
 box(c,0,0,w,h,g,'#384968',17);
 c.save();c.strokeStyle=accent+'99';c.lineWidth=1.2;c.beginPath();
 c.moveTo(19,1);c.lineTo(Math.min(71,w*.27),1);
 c.moveTo(w-28,h-2);c.lineTo(w-19,h-2);c.lineTo(w-2,h-19);c.stroke();c.restore();
 if(close){
  c.save();c.strokeStyle='#d7e5fe';c.lineWidth=2;c.lineCap='round';c.beginPath();
  c.moveTo(w-31,16);c.lineTo(w-21,26);c.moveTo(w-21,16);c.lineTo(w-31,26);c.stroke();c.restore();
  // Keep the familiar accessibility/touch locator without drawing two crosses.
  c.save();c.globalAlpha=0;text(c,'×',w-26,21,16,DECK.text,'center');c.restore();
  d.add(w-48,0,44,44,close);
 }
}

export function quiet(d:Deck,x:number,y:number,w:number,label:string,fn:(()=>void)|null,
 tone:string=DECK.muted,align:CanvasTextAlign='center',size=13.5,h=44){
 text(d.c,label,align==='left'?x:align==='right'?x+w:x+w/2,y+h/2,size,fn?tone:'#7d8ba7',align);
 if(fn)d.add(x,y,w,h,fn);
}

export function primary(d:Deck,x:number,y:number,w:number,label:string,fn:(()=>void)|null,
 accent:string=DECK.aqua,h=46){
 box(d.c,x,y,w,h,fn?accent:'#263149',undefined,9);
 text(d.c,label,x+w/2,y+h/2,15.5,fn?DECK.ink:'#9baac3','center');
 if(fn)d.add(x,y,w,h,fn);
}

/** Fit single-line compact labels by font size, not browser-dependent horizontal squeezing. */
export function fit(c:CanvasRenderingContext2D,s:string,x:number,y:number,width:number,size:number,
 tone:string=DECK.text,align:CanvasTextAlign='left',min=11){
 while(size>min){c.font='800 '+size+'px sans-serif';if(c.measureText(s).width<=width)break;size-=.5;}
 text(c,s,x,y,size,tone,align);
}
