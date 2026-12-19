// The original street-neon court, refined with shallow geometry and better
// contrast. Never substitutes a new character, backdrop illustration or art ID.
import { BOARD_WIDTH,BOARD_HEIGHT, GRID_OFFSET_X,GRID_OFFSET_Y, GRID_COLS,GRID_ROWS,CELL_SIZE } from '../game/types';
import { traceRoundedRect } from './tileArt';
type Ctx=CanvasRenderingContext2D;
export type CourtLook='zen'|'crisis'|'protocol';
export const COURT_LIGHTS={zen:'#c4ff17',crisis:'#ff2474',protocol:'#ff9464'} as const;
export function cutLight(c:Ctx,x:number,y:number,w:number,h:number,look:CourtLook) {
 const hex=COURT_LIGHTS[look];
 c.save();traceRoundedRect(c,x,y,w,h,15);c.clip();
 const edge=c.createLinearGradient(x,y,x+w,y+h);
 edge.addColorStop(0,hex+'22');edge.addColorStop(.5,hex+'00');edge.addColorStop(1,hex+'16');
 c.fillStyle=edge;c.fillRect(x,y,w,h);
 c.lineWidth=1.3;c.strokeStyle=hex+'50';c.beginPath();
 c.moveTo(x+14,y+1);c.lineTo(x+Math.min(w*.45,114),y+1);
 c.moveTo(x+w-27,y+h-1);c.lineTo(x+w-17,y+h-1);c.lineTo(x+w-1,y+h-17);c.lineTo(x+w-1,y+h-30);
 c.stroke();
 c.restore();
}
export function cabinetGrid(c:Ctx,w:number,h:number,quiet:boolean) {
 c.save();
 const den=Math.max(36,Math.min(52,w*.11));
 c.lineWidth=1;c.strokeStyle='#8fb1fe0a';c.beginPath();
 for (let x=-h*.58;x<w;x+=den) {c.moveTo(x,0);c.lineTo(x+h*.58,h);}
 for (let y=den;y<h;y+=den) {c.moveTo(0,y);c.lineTo(w,y);}
 c.stroke();
 if(!quiet) {
  c.fillStyle='#79ffed25';
  for(let i=1;i<16;i++){const x=(i*57.76%169)/169*w,y=(i*91.33%253)/253*h;c.fillRect(x,y,1.3,1.3);}
 }
 c.restore();
}
export function courtLight(c:Ctx,look:CourtLook,quiet:boolean) {
 const color=COURT_LIGHTS[look],left=GRID_OFFSET_X,right=left+GRID_COLS*CELL_SIZE,top=GRID_OFFSET_Y,bottom=top+GRID_ROWS*CELL_SIZE;
 c.save();
 const fog=c.createLinearGradient(0,0,BOARD_WIDTH,BOARD_HEIGHT);
 fog.addColorStop(0,color+'28');fog.addColorStop(.24,'#07152d12');fog.addColorStop(.45,'#06102739');
 fog.addColorStop(.72,'#0b152a12');fog.addColorStop(1,color+'31');
 c.fillStyle=fog;c.fillRect(0,0,BOARD_WIDTH,BOARD_HEIGHT);
 // A thin mode-color bezel is outside the original tile field and launch
 // collision line; its solid geometry stays readable in reduced-FX mode.
 const sides=c.createLinearGradient(0,0,BOARD_WIDTH,0);
 sides.addColorStop(0,color+'59');sides.addColorStop(.039,color+'11');sides.addColorStop(.091,color+'00');
 sides.addColorStop(.909,color+'00');sides.addColorStop(.961,color+'11');sides.addColorStop(1,color+'59');
 c.fillStyle=sides;c.fillRect(0,top-12,BOARD_WIDTH,bottom-top+24);
 c.fillStyle=color+'53';c.fillRect(left-8,top-5,1.6,bottom-top+10);c.fillRect(right+6,top-5,1.6,bottom-top+10);
 // Shape-coded thin marks complement color and leave every tile number clear.
 c.lineWidth=1.45;c.strokeStyle=color+'78';c.beginPath();
 for(const [x,dir] of [[left-4,1],[right+4,-1]] as const) {
  c.moveTo(x+dir*14,top-4);c.lineTo(x,top-4);c.lineTo(x,top+18);
  c.moveTo(x,bottom-17);c.lineTo(x,bottom+2);c.lineTo(x+dir*15,bottom+2);
 }
 if(look==='zen') {
  for(let i=0;i<3;i++){
   const y=21+i*6;
   c.moveTo(24,y);c.quadraticCurveTo(64,y-10,104,y);c.quadraticCurveTo(144,y+10,184,y);
   c.moveTo(270,y+4);c.quadraticCurveTo(325,y-5,375,y+4);
  }
 } else {
  const n=look==='protocol'?3:5;
  for(let i=0;i<n;i++){
   const x=24+i*15;
   c.moveTo(x,31);c.lineTo(x+9,21);c.lineTo(x+13,21);
   c.moveTo(BOARD_WIDTH-x,31);c.lineTo(BOARD_WIDTH-x-9,21);c.lineTo(BOARD_WIDTH-x-13,21);
  }
  if(look==='protocol')for(const x of [149,200,251]){
   c.moveTo(x-7,26);c.lineTo(x-4,20);c.lineTo(x+4,20);c.lineTo(x+7,26);c.lineTo(x+4,32);c.lineTo(x-4,32);c.closePath();
  }
 }
 c.stroke();
 if(!quiet) {
  c.fillStyle=color+'60';
  for(let i=0;i<5;i++){c.fillRect(left-6,top+43+i*82,1.4,4);c.fillRect(right+4,top+43+i*82,1.4,4);}
 }
 c.restore();
}
