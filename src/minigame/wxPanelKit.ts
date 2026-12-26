import type {WxHudLayout} from './wxHud';
import type {AddHit} from './wxViews';
import {icon, keycap, palette, sheetSurface, surface, type Mark} from './wxChrome';

export const DECK=palette;
export type Deck = { c:CanvasRenderingContext2D; add:AddHit; w:number; h:number };
export function deckFrame(l:WxHudLayout,topRoom=0){
 const top=Math.max(l.safeTop,l.menuBottom)+7+topRoom;
 const w=Math.min(440,Math.max(1,l.cssWidth-32));
 return {x:Math.round((l.cssWidth-w)/2),y:top,w,h:Math.max(1,l.cssHeight-l.safeBottom-8-top)};
}
export function cssDeck(c:CanvasRenderingContext2D,l:WxHudLayout,hit:AddHit,draw:(deck:Deck)=>void,topRoom=0,enter=1){
 const f=deckFrame(l,topRoom);
 c.save();c.setTransform(l.dpr,0,0,l.dpr,f.x*l.dpr,f.y*l.dpr);
 // Lift an incoming sheet from just below its centre. The visual inset is
 // capped on tablets. Input uses the resting rect throughout the transition.
 if(enter<1){
   const inset=(1-enter)*Math.min(.019,10/f.h);
   c.translate(f.w*inset*.5,f.h*inset*.78);
   c.scale(1-inset,1-inset);
 }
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
 if(fn)keycap(c,x,y,w,h,fill,tone===DECK.ink?fill:DECK.border,11,tone===DECK.ink);
 else surface(c,x,y,w,h,11,'#121e39','#2c405d');
 text(c,value,x+w/2,y+h/2,size,fn?tone:'#adbad8','center');
 if(fn)add(x,y,w,h,fn);
}
/** Keep the switch direction and label identical in settings and during play.
 * Hit the entire row. The thumb position remains meaningful without colour. */
export function settingSwitch(d:Deck,x:number,y:number,w:number,h:number,mark:Mark,title:string,
 enabled:boolean,fn:(()=>void)|null){
 const {c}=d, mid=y+h/2, end=x+w-8;
 const tone=!fn?'#8ca5c6':enabled?DECK.aqua:DECK.muted;
 icon(c,mark,x+19,mid,22,tone);
 text(c,title,x+(w<200?36:42),mid,w<200?16:15,fn?DECK.text:DECK.muted);
 surface(c,end-46,mid-13,46,26,13,!fn?'#293858':enabled?DECK.aqua:'#425474');
 surface(c,end-(enabled?23:43),mid-10,20,20,10,!fn?'#91a7ca':enabled?DECK.ink:'#e0eefb');
 if(fn)d.add(x,y,w,h,fn);
}
/** Draw a real cross while retaining a text label for canvas/high-contrast hosts. */
export function closeDeck(d:Deck,fn:()=>void,x=d.w-48,y=4){
 const {c,add}=d;surface(c,x+5,y+5,34,34,17,'#0a1734aa','#486082');
 text(c,'×',x+22,y+21,22,DECK.text,'center');
 add(x,y,44,44,fn);
}
export function panel(d:Deck,title:string,close:()=>void,hue=DECK.aqua){
 sheetSurface(d.c,0,0,d.w,d.h,hue);
 text(d.c,title,16,27,20);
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
 sheetSurface(d.c,0,0,d.w,d.h,accent);
 if(close)closeDeck(d,close);
}

export function quiet(d:Deck,x:number,y:number,w:number,label:string,fn:(()=>void)|null,
 tone:string=DECK.muted,align:CanvasTextAlign='center',size=13.5,h=44){
 text(d.c,label,align==='left'?x:align==='right'?x+w:x+w/2,y+h/2,size,fn?tone:'#7d8ba7',align);
 if(fn)d.add(x,y,w,h,fn);
}

export function primary(d:Deck,x:number,y:number,w:number,label:string,fn:(()=>void)|null,
 accent:string=DECK.aqua,h=46){
 if(fn)keycap(d.c,x,y,w,h,accent,accent,12,true);
 else surface(d.c,x,y,w,h,12,'#263149');
 text(d.c,label,x+w/2,y+h/2,15.5,fn?DECK.ink:'#9baac3','center');
 if(fn)d.add(x,y,w,h,fn);
}

/** Fit single-line compact labels by font size, not browser-dependent horizontal squeezing. */
export function fit(c:CanvasRenderingContext2D,s:string,x:number,y:number,width:number,size:number,
 tone:string=DECK.text,align:CanvasTextAlign='left',min=11){
 if(width<=0)return;
 while(size>min){c.font='800 '+size+'px sans-serif';if(c.measureText(s).width<=width)break;size=Math.max(min,size-.5);}
 if(size<=min){
   c.font='800 '+size+'px sans-serif';
   if(c.measureText(s).width>width){
     const chars=Array.from(s);
     do {chars.pop();s=chars.join('')+'…';} while(chars.length && c.measureText(s).width>width);
     if(!chars.length && c.measureText(s).width>width)return;
   }
 }
 text(c,s,x,y,size,tone,align);
}
