import { BOARD_WIDTH, LAUNCH_Y, type Ball, type GameEvent } from '../game/types';
import { hsla } from './color';
import { drawInkSplat } from './tileArt';

type SampleBall=Pick<Ball,'id'|'active'|'isPhantom'|'wallBounced'|'radius'|'x'|'y'|'trailX'|'trailY'|'trailCount'>;
type InkPoint={x:number;y:number;gap?:true;fold?:true};
type Stroke={
 points:InkPoint[]; raw:InkPoint; lead:number|null; hue:number;
 fold:boolean; contact:InkPoint|null; strength:number; complete:boolean;
};
// The playing field only keeps the last three strokes visible. The result
// can look back at a bounded, in-memory sheet, never a persistent gallery.
const HISTORY=3;
const SHEET_LIMIT=24;
const POINTS=40;
const distance=(a:InkPoint,b:InkPoint)=>Math.hypot(a.x-b.x,a.y-b.y);

/** Keeps paint for only the most recent shots in this one session.
 * This never sets a shot, changes an enemy or feeds the scoring board. */
export class ZenInk {
 private dry:Stroke[]=[];
 private stroke:Stroke|null=null;
 private totalStrokes=0;
 reset() {this.dry=[];this.stroke=null;this.totalStrokes=0;}
 get sheetSize():{count:number;truncated:boolean} {
  const count=this.sheet().length;
  return {count,truncated:this.totalStrokes+(this.stroke&&this.stroke.points.length>=3?1:0)>count};
 }
 private sheet():Stroke[] {
  return this.stroke&&this.stroke.points.length>=3?[...this.dry.slice(1-SHEET_LIMIT),this.stroke]:this.dry;
 }
 start(x:number,hue:number) {
  this.settle();
  const from={x,y:LAUNCH_Y};
  this.stroke={points:[from],raw:from,lead:null,hue,fold:false,contact:null,strength:0,complete:false};
 }
 settle() {
  const active=this.stroke;
  if(active&&active.points.length>=3){
   active.complete=true;
   this.dry=[...this.dry.slice(1-SHEET_LIMIT),active];
   this.totalStrokes++;
  }
  this.stroke=null;
 }
 private lead(balls:readonly SampleBall[]):SampleBall|undefined {
  const s=this.stroke;
  if(!s||s.complete)return;
  let lead:SampleBall|undefined;
  if(s.lead!==null) return balls.find(b=>b.active&&b.id===s.lead);
  for(const b of balls)if(b.active&&!b.isPhantom&&(!lead||b.id<lead.id))lead=b;
  if(lead)s.lead=lead.id;
  return lead;
 }
 sample(balls:readonly SampleBall[]) {
  const s=this.stroke,b=this.lead(balls);
  if(!s||!b)return;
  const n=Math.min(12,b.trailCount,b.trailX.length,b.trailY.length);
  let resume=n;
  for(let i=0;i<n;i++){
   if(Math.abs(s.raw.x-b.trailX[i]!)<.25&&Math.abs(s.raw.y-b.trailY[i]!)<.25){resume=i;break;}
  }
  for(let i=resume-1;i>=0;i--)this.tracePoint(s,b.trailX[i]!,b.trailY[i]!,b.radius,b.wallBounced);
  this.tracePoint(s,b.x,b.y,b.radius,b.wallBounced);
 }
 private tracePoint(s:Stroke,x:number,y:number,radius:number,wallBounced:boolean) {
  if(!Number.isFinite(x)||!Number.isFinite(y))return;
  const p={x,y};
  const before=s.points[s.points.length-1]!;
  // Some frames sample just before or after the clamp. Only use that wider
  // edge band when the same real ball confirms that it did bounce.
  const edge=Math.min(x,BOARD_WIDTH-x);
  const atSide=edge<=radius+.85||(wallBounced&&edge<=radius+17);
  const isJump=distance(p,s.raw)>105;
  const newFold=atSide&&!s.fold&&!isJump;
  if(distance(before,p)>=10||(newFold&&distance(before,p)>1.4)){
   if(s.points.length>=POINTS)s.points=s.points.filter((q,i,a)=>i%2===0||q.gap||q.fold||i===a.length-1);
   s.points.push(isJump?{...p,gap:true}:newFold?{...p,fold:true}:p);
   if(newFold)s.fold=true;
  }
  s.raw=p;
 }
 impact(e:GameEvent,balls:readonly SampleBall[]) {
  const s=this.stroke;
  if(!s||s.complete||!(e.type==='brick_hit'||e.type==='brick_destroy'||e.type==='pickup_ball'||e.type==='bumper_hit'))return;
  const lead=this.lead(balls);
  if(!lead||distance(lead,e)>(e.type==='pickup_ball'?28:40))return;
  this.sample(balls);
  if(s.points.length<3)return;
  s.contact={x:lead.x,y:lead.y};
  s.strength=e.type==='pickup_ball'?1.15:e.type==='brick_destroy'?1.3:1;
  // Stop here: don't turn the ink into a noisy web of later hectic hits.
  s.complete=true;
 }
 /** Taper the brush from the launcher into the first mark. Use the
  * observed samples, never project a ray past a jump or a missing frame. */
 private fillStroke(c:CanvasRenderingContext2D,p:Stroke):void {
  const n=p.points.length;
  for(let start=0;start<n;){
   let end=start+1;
   while(end<n&&!p.points[end]!.gap)end++;
   if(end-start>=2){
    c.beginPath();
    for(const sign of [1,-1]){
     for(let k=start;k<end;k++){
      const i=sign>0?k:end-1-(k-start);
      const point=p.points[i]!,a=p.points[Math.max(start,i-1)]!,b=p.points[Math.min(end-1,i+1)]!;
      const dx=b.x-a.x,dy=b.y-a.y,l=Math.max(1,Math.hypot(dx,dy));
      const t=i/Math.max(1,n-1),rough=1+.16*Math.sin(i*1.7+sign*.8);
      const local=(i-start)/Math.max(1,end-1-start);
      // Close a measured fragment like a lifted brush, not an abrupt ruler
      // stroke. A skipped interval stays blank; don't invent that trajectory.
      const taper=Math.min(1,start>0?.17+3.6*local:1,end<n?.17+3.6*(1-local):1);
      const half=(1.15+(p.fold?10.4:8.35)*Math.pow(t,.72))*rough*(1+.19*Math.sin(t*7))*taper;
      const x=point.x+sign*(-dy/l)*half,y=point.y+sign*(dx/l)*half;
      if(sign===1&&k===start)c.moveTo(x,y);else c.lineTo(x,y);
     }
    }
    c.closePath();c.fill();
   }
   start=end;
  }
 }

 /** A quality probe can read this but the game never feeds it into rules. */
 get marks():ReadonlyArray<Readonly<Stroke>> {
  return this.stroke?[...this.dry.slice(-HISTORY),this.stroke]:this.dry.slice(-HISTORY);
 }
 /** A quiet little memory of the actual court, not a scored pattern. */
 print(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,quiet:boolean,full=false):boolean {
  const pieces=full?this.sheet():this.marks;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const row of pieces)for(const p of row.points){
   left=Math.min(left,p.x);right=Math.max(right,p.x);
   top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
  }
  if(!Number.isFinite(left)||right-left+bottom-top<45)return false;
  // Preserve the outer edge of a real pickup splat on the larger viewing
  // paper, instead of cropping a stroke placed at the edge of the court.
  const margin=full?74:48;
  const width=Math.max(margin,right-left+margin),height=Math.max(50,bottom-top+margin);
  const scale=Math.min((w-10)/width,(h-10)/height,full?1.08:.62);
  const bx=x+w/2,by=y+h/2;
  c.save();
  c.beginPath();c.rect(x+4,y+4,w-8,h-8);c.clip();
  c.fillStyle='#0f2a33';c.fillRect(x+4,y+4,w-8,h-8);
  c.translate(bx,by);c.scale(scale,scale);
  c.translate(-(left+right)/2,-(top+bottom)/2);
  if(full)this.drawPieces(c,pieces,quiet,false,1.6,true);
  else this.draw(c,quiet,false,1.32);
  c.restore();
  c.save();c.strokeStyle='#566f57';c.lineWidth=1.35;c.strokeRect(x+4,y+4,w-8,h-8);c.restore();
  return true;
 }
 draw(c:CanvasRenderingContext2D,reduced:boolean,aiming:boolean,paperOpacity=1) {
  const pieces=this.stroke?[...this.dry.slice(1-HISTORY),this.stroke]:this.dry.slice(-HISTORY);
  this.drawPieces(c,pieces,reduced,aiming,paperOpacity,false);
 }
 private drawPieces(c:CanvasRenderingContext2D,pieces:readonly Stroke[],reduced:boolean,aiming:boolean,paperOpacity:number,full:boolean) {
  if(!pieces.length)return;
  c.save();
  c.lineCap='round';c.lineJoin='round';
  for(let i=full||!reduced?0:pieces.length-1;i<pieces.length;i++){
   const p=pieces[i]!;
   if(p.points.length<3)continue;
   const latest=pieces.length-1-i;
   const age=full?(.56+.44*i/Math.max(1,pieces.length-1)):([1,.62,.34][latest]??.25);
   const weight=paperOpacity*(aiming?.51:1)*age;
   const pigment=p.fold?174:p.hue;
   if(!reduced){
    c.fillStyle=hsla(pigment,72,56,(p.complete?.36:.48)*weight);
    this.fillStroke(c,p);
   }else{
    c.beginPath();
    for(let j=0;j<p.points.length;j++){
     const q=p.points[j]!;
     if(j===0||q.gap)c.moveTo(q.x,q.y);else c.lineTo(q.x,q.y);
    }
    c.lineWidth=2;c.strokeStyle=hsla(pigment,62,52,.3*weight);c.stroke();
   }
   if(p.contact){
    const {x,y}=p.contact;
    if(reduced){
     c.beginPath();c.arc(x,y,8,0,Math.PI*2);c.fillStyle=hsla(pigment,60,56,.18*weight);c.fill();
    }else{
     drawInkSplat(c,x,y,(p.fold?14:24)*p.strength,pigment,Math.round(x+y),.43*weight);
     const edge=p.fold?p.points.find(x=>x.fold):null;
     if(edge)drawInkSplat(c,edge.x,edge.y,16,pigment,Math.round(edge.y),.32*weight);
    }
   }
  }
  c.restore();
 }
}
