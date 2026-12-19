/** Opt-in Reverse Fire rules. None of this rewrites ordinary/weekly runs.
 * "Siege" picks existing tiles, never adds HP, enemies or random draws. */
import { BOARD_WIDTH, LAUNCH_Y, BALL_RADIUS, GRID_OFFSET_X, GRID_OFFSET_Y, CELL_SIZE, type Tile } from './types';
import type { ProtocolState } from './protocol';

declare const __WX_SIEGE__: boolean;
export const WX_SIEGE = typeof __WX_SIEGE__ !== 'undefined' && __WX_SIEGE__;
export const SIEGE_EDITION = 'siege-v1' as const;
type Side=-1|0|1;
export type SiegeLink={target:number;relay:number;bank:Side;opened?:boolean};
export type SiegePlan={wave:number;links:SiegeLink[];pressure:boolean;leadTag?:boolean;heldMask?:number};
type Point={x:number;y:number};

const enemy=(t:Tile)=>t.hp>0&&(t.kind==='square'||t.kind.startsWith('tri_'));
const solid=(t:Tile)=>enemy(t)||t.hp>0&&(t.kind==='boss_core'||t.kind==='bomb'||t.kind==='black_hole'||t.kind==='bumper');
function center(t:Tile,dx=0):Point{
 return {x:GRID_OFFSET_X+(t.col+t.widthCells/2)*CELL_SIZE+dx,y:GRID_OFFSET_Y+(t.row+t.heightCells/2)*CELL_SIZE};
}
const occupied=(tiles:readonly Tile[],id:number)=>tiles.some(t=>t.id===id&&t.hp>0);
export function siegeLinkLive(link:SiegeLink,tiles:readonly Tile[]):boolean{
 return !link.opened&&occupied(tiles,link.target)&&occupied(tiles,link.relay);
}
function first(a:Point,b:Point,tiles:readonly Tile[],radius:number):Tile|undefined {
 // Conservative AABB expansion reserves clearance near triangles, heavy
 // barrels and blocking devices. This verifies opportunities, not shot results.
 let t0=Infinity,pick:Tile|undefined;
 for(const tile of tiles){
  if(!solid(tile))continue;
  const left=GRID_OFFSET_X+tile.col*CELL_SIZE-radius,right=left+tile.widthCells*CELL_SIZE+2*radius;
  const top=GRID_OFFSET_Y+tile.row*CELL_SIZE-radius,bottom=top+tile.heightCells*CELL_SIZE+2*radius;
  let lo=0,hi=1;
  for(const [x,d,near,far] of [[a.x,b.x-a.x,left,right],[a.y,b.y-a.y,top,bottom]]){
   if(Math.abs(d)<.000001){if(x<near||x>far){lo=1;hi=-1;}continue;}
   const p=(near-x)/d, q=(far-x)/d;
   lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
  }
  if(lo<=hi&&lo<t0){pick=tile;t0=lo;}
 }
 return pick;
}
/** The solver only permits normal launch angles and one side bank. It never
 * suggests a sealed side, depends on a grid RNG or says the shot will kill. */
export function siegeApproach(tile:Tile,tiles:readonly Tile[],launchX:number,side:Side,radius=BALL_RADIUS+1.5):boolean{
 const a={x:launchX,y:LAUNCH_Y};
 for(const dx of [0,-8,8]){
  const b=center(tile,dx);
  if(b.y>=a.y-18)continue;
  const wall=side<0?radius:BOARD_WIDTH-radius;
  const targetX=side?2*wall-b.x:b.x;
  const tilt=Math.abs(Math.atan2(targetX-a.x,a.y-b.y));
  if(tilt>1.22)continue;
  if(!side){if(first(a,b,tiles,radius)?.id===tile.id)return true;continue;}
  const t=(wall-a.x)/(targetX-a.x);
  if(!(t>0&&t<1))continue;
  const at={x:wall,y:a.y+(b.y-a.y)*t};
  if(!first(a,at,tiles,radius)&&first(at,b,tiles,radius)?.id===tile.id)return true;
 }
 return false;
}
/** Select a reachable front relay for every lock. The linked target also
 * requires either a bank or a direct ray behind a *reachable* relay. Empty
 * or crowded boards deliberately fall back to classical rules. */
export function makeSiegePlan(p:ProtocolState,wave:number,tiles:readonly Tile[],launchX:number):SiegePlan|undefined {
 if(p.config.edition!==SIEGE_EDITION||wave<3)return;
 const enemies=tiles.filter(enemy);
 if(!enemies.length)return;
 const candidates=new Map(enemies.map(t=>[t.id,t]));
 const radius=BALL_RADIUS*(p.config.weapon==='heavy_roller'?1.16:1)+1.75;
 const origin= Math.max(radius+1,Math.min(BOARD_WIDTH-radius-1,launchX-(p.config.weapon==='dual_squelcher'?7:0)));
 const direct=new Set(enemies.filter(t=>siegeApproach(t,tiles,origin,0,radius)).map(t=>t.id));
 const reserved=new Set(p.nodes.filter(n=>n.friendly&&!n.broken).map(n=>n.tileId));
 const orange=p.nodes.filter(n=>!n.friendly&&!n.broken).map(n=>candidates.get(n.tileId)).filter((t):t is Tile=>!!t);
 const boss=tiles.find(t=>t.kind==='boss_core'&&t.hp>0);
 // Normal waves only link existing traps; boss missing orange host can link
 // a normal sentinel instead of spawning a hidden unit.
 const tails=enemies.filter(t=>!reserved.has(t.id)).slice()
  .sort((a,b)=>Math.abs(b.col-3.5)-Math.abs(a.col-3.5)||a.row-b.row||a.id-b.id);
 const targets=boss||wave>=6?[...new Set([...orange,...tails])]:[...new Set(orange)];
 const leftFirst=((p.seed^wave)&1)===0;
 const sideOrder:Side[]=leftFirst?[-1,1]:[1,-1];
 const seen=new Set<number>();
 const links:SiegeLink[]=[];
 for(const t of targets){
  if(seen.has(t.id)||reserved.has(t.id))continue;
  const goodSide=sideOrder.find(s=>Math.sign(p.wall)!==s&&siegeApproach(t,tiles,origin,s,radius))??0;
  const spread=(r:Tile)=>wave>=8?Math.min(3,Math.abs(r.col-t.col)):
    Number(r.col===t.col)*3-Math.abs(r.col-t.col);
  const options=enemies.filter(relay=>relay.id!==t.id&&!seen.has(relay.id)&&!reserved.has(relay.id)&&
    !orange.some(n=>n.id===relay.id)&&direct.has(relay.id)&&relay.row>=t.row-1)
   .sort((a,b)=>spread(b)-spread(a)||Number(p.armor.includes(a.id))-Number(p.armor.includes(b.id))||b.row-a.row||a.id-b.id);
  const spreadFromPrevious=(r:Tile)=>!links.some(l=>Math.abs((candidates.get(l.relay)?.col??0)-r.col)<2);
  const relay=options.find(r=>spreadFromPrevious(r)&&(goodSide||direct.has(t.id)||siegeApproach(t,tiles.filter(u=>u!==r),origin,0,radius)))
    ?? (boss&&wave>=10?options.find(spreadFromPrevious):undefined);
  if(!relay)continue;
  links.push({target:t.id,relay:relay.id,bank:goodSide});seen.add(t.id);seen.add(relay.id);
  if(links.length >= (wave>=11?2:1))break;
 }
 if(boss&&(wave===10||wave===15)&&links.length<(wave===15?2:1)){
  const exposed=enemies.filter(t=>!reserved.has(t.id)&&!seen.has(t.id)&&direct.has(t.id)&&
    !links.some(l=>Math.abs((candidates.get(l.relay)?.col??0)-t.col)<2));
  const relay=exposed.find(t=>!orange.some(n=>n.id===t.id))??exposed[0];
  if(relay)links.push({target:boss.id,relay:relay.id,bank:0});
 }
 if(!links.length)return;
 // Stage 1 harmless. Frontline pressure begins only after the first boss;
 // the late waves offer two independent counters rather than forcing both.
 return {wave,links,pressure:[6,7,8,9,11,12,13,14].includes(wave)};
}
export function siegeFloor(plan:SiegePlan|undefined,boss:Tile,tiles:readonly Tile[]):number{
 if(!plan||boss.kind!=='boss_core')return 0;
 const steps=plan.wave===15?[.70,.35]:plan.wave===10?[.45]:[];
 for(let i=0;i<steps.length;i++){
  const link=plan.links[i];
  if(link&&!link.opened&&(siegeLinkLive(link,tiles)||!!((plan.heldMask??0)&(1<<i)))){
   const floor=Math.floor(boss.maxHp*steps[i]!);
   // Don't heal or re-lock a threshold a saved boss already reached.
   if(boss.hp>=floor)return floor;
  }
 }
 return 0;
}
export function siegeLimit(plan:SiegePlan|undefined,tile:Tile,tiles:readonly Tile[],damage:number):number{
 const floor=siegeFloor(plan,tile,tiles);
 return floor>0?Math.max(0,Math.min(damage,tile.hp-floor)):damage;
}
export function validSiegePlan(value:unknown,wave:number):boolean{
 if(value===undefined)return true;
 if(!value||typeof value!=='object')return false;
 const p=value as Partial<SiegePlan>;
 if(p.wave!==wave||wave<3||typeof p.pressure!=='boolean'||(p.leadTag!==undefined&&typeof p.leadTag!=='boolean')||(p.heldMask!==undefined&&p.heldMask!==0)||!Array.isArray(p.links)||p.links.length<1||p.links.length>2)return false;
 const all=new Set<number>();
 return p.links.every(l=>{
  if(!l||!Number.isSafeInteger(l.target)||l.target<=0||!Number.isSafeInteger(l.relay)||l.relay<=0||
     l.target===l.relay||all.has(l.target)||all.has(l.relay)||![-1,0,1].includes(l.bank)||
     (l.opened!==undefined&&typeof l.opened!=='boolean'))return false;
  all.add(l.target);all.add(l.relay);return true;
 });
}
