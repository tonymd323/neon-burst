import { castAimRay, tileRect } from '../game/physics';
import { BALL_RADIUS, BOARD_WIDTH, CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, LAUNCH_Y,
  type AimPreview, type GameSnapshot, type Tile } from '../game/types';
import { readWxText, writeWxText } from './wxCheckpoint';

export type Lesson = 'zen' | 'roguelite' | 'protocol';
export const guideKey = (mode: Lesson) => 'neon_wx_guide_v1_' + mode;
interface LessonState { run: string; wave: number; balls: number; review: boolean; stayOff?:boolean }
type Memory = 'done' | 'skip' | LessonState;
export const modeOf = (s: GameSnapshot): Lesson => s.protocol ? 'protocol' : s.mode;

// A guide is attached to the existing run; it never owns a checkpoint, board,
// timer, score or RNG. Malformed preferences are ignored rather than repaired.
export class FirstRun {
  private readonly memory = new Map<Lesson, Memory | null>();
  // A locked preview can teach once per app session. Its progress (including
  // a manual replay or a skip) must never mark the real protocol as learned.
  private sampling = false;
  private sampleGuide: Memory | null = null;
  private run = '';
  private mode: Lesson = 'zen';
  private current: LessonState | null = null;
  private read(mode: Lesson): Memory | null {
    if (this.sampling && mode === 'protocol') return this.sampleGuide;
    if (!this.memory.has(mode)) {
      const raw = readWxText(guideKey(mode));
      let value: Memory | null = null;
      if (raw) {
        value = 'done';
        try {
          const m = JSON.parse(raw);
          if (m === 'skip' || m === 'done' || (typeof m?.run === 'string' && m.run &&
            Number.isSafeInteger(m.wave) && m.wave > 0 && Number.isSafeInteger(m.balls) &&
            m.balls >= 0 && typeof m.review === 'boolean')) value = m;
        } catch { /* don't overlay an old run on a broken preference */ }
      }
      this.memory.set(mode, value);
    }
    return this.memory.get(mode) ?? null;
  }
  private remember(mode: Lesson, value: Memory) {
    if (this.sampling && mode === 'protocol') {
      this.sampleGuide = value;
      return;
    }
    this.memory.set(mode, value);
    writeWxText(guideKey(mode), JSON.stringify(value));
  }
  get lesson() { return this.current; }
  get active() { return this.current !== null; }
  get newProtocol() { return !this.read('protocol'); }
  get protocolIntroduced() { return !!this.read('protocol'); }
  get protocolSkipped() { return this.read('protocol') === 'skip'; }
  skipSetup() { this.remember('protocol', 'skip'); }
  close(outcome: 'done'|'skip') {
    if (this.current) this.remember(this.mode, this.current.stayOff ? 'skip' : outcome);
    this.current = null;
  }
  review(s: GameSnapshot) {
    if (!this.run || s.phase === 'GAME_OVER' || s.phase === 'MENU') return;
    this.current = { run:this.run, wave:s.wave, balls:0, review:true,
      stayOff:this.current?.stayOff || this.read(this.mode)==='skip' };
    this.remember(this.mode, this.current);
  }
  observe(s: GameSnapshot, run: string, recovered: boolean, veteran: (mode: Lesson)=>boolean, privateVisit = false) {
    if (!run || s.phase === 'MENU') {
      this.sampling = false;
      this.run = '';
      this.current = null;
      return;
    }
    const mode = modeOf(s);
    const sampling = privateVisit && !s.protocolUnlocked && !!s.protocol?.config.practice;
    if (this.run !== run || this.mode !== mode || this.sampling !== sampling) {
      this.sampling = sampling;
      this.mode = mode;
      this.run = run;
      this.current = null;
      const previous = this.read(mode);
      if (previous && typeof previous === 'object' && previous.run === run && previous.wave <= s.wave) {
        this.current = previous;
      } else if (!previous && !recovered && s.wave === 1 && !veteran(mode) &&
          (sampling || !s.protocol?.config.practice) && s.protocol?.config.seed == null) {
        this.current = { run, wave:s.wave, balls:0, review:false };
        this.remember(mode, this.current);
      }
    }
    const lesson = this.current;
    if (!lesson) return;
    // A replay requested mid-volley must survive to the next chance to aim.
    if (lesson.review && !lesson.balls && s.phase!=='GAME_OVER') {
      if (s.phase!=='AIMING') return;
      lesson.wave=s.wave;
    }
    // Starter cores can change ball count. Measure the volley only after selection.
    if (s.phase === 'AIMING' && s.wave === lesson.wave && !lesson.balls) {
      lesson.balls = s.totalBalls;
      this.remember(mode, lesson);
    }
    const shots = lesson.review ? 1 : mode === 'roguelite' ? 3 : 2;
    const elapsed = s.wave - lesson.wave;
    if (s.phase === 'GAME_OVER' || elapsed >= shots || (s.phase === 'FIRING' && elapsed >= shots - 1)) {
      this.close('done');
    }
  }
}

type Point = {x:number; y:number};
export type TeachingTarget = Point & {
  kind:'extra'|'enemy'|'seal';
  enemyId?:Tile['id'];
  bounce:Point | null;
  blocked:boolean;
  // Aiming slightly off-centre can clear the exposed edge of a guarded seal.
  aim?:Point;
  stop?:Point;
  // A visible prism on the way in, or the sloping side of a real brick.
  split?:Point;
  glance?:boolean;
};
const distance = (a:Point,b:Point) => Math.hypot(a.x - b.x, a.y - b.y);
const center = (t: Tile) => ({
  x: GRID_OFFSET_X + (t.col + t.widthCells / 2) * CELL_SIZE,
  y: GRID_OFFSET_Y + (t.row + t.heightCells / 2) * CELL_SIZE,
});

function onSegment(a:Point,b:Point,p:Point,r:number) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(a.x+dx*t-p.x,a.y+dy*t-p.y) <= r;
}

export function wallLesson(s: GameSnapshot) {
  return s.mode==='roguelite' && !s.protocol && s.wave===3 && s.perks.wall_ricochet_trigger>0;
}

export function sideWall(aim: AimPreview | null) {
  const p=aim?.valid && aim.points[1];
  return !!p && (Math.abs(p.x-BALL_RADIUS)<.01 || Math.abs(p.x-(BOARD_WIDTH-BALL_RADIUS))<.01);
}

// Respond to the route the player is exploring, not just our suggestion.
// The first obstruction ends the hint, even if a pretty pickup lies behind it.
export function freestyleCue(origin:Point, aim:AimPreview, tiles:readonly Tile[]) {
  const hit=aim.valid && aim.points[1];
  if (!hit) return '';
  let nearest=Infinity, text='';
  for (const tile of tiles) {
    if (tile.hp<=0) continue;
    const key=tile.kind;
    if (key!=='add_ball' && key!=='splitter' && key!=='black_hole' && !key.startsWith('laser')) continue;
    const p=center(tile), d=distance(origin,p);
    if (d>=nearest || !onSegment(origin,hit,p,CELL_SIZE*.32)) continue;
    nearest=d;
    text=key==='add_ball'?'瞄到加球了！':key==='splitter'?'试试让球分身':key==='black_hole'?'留意黑洞':'试试这道激光';
  }
  return text || (sideWall(aim)?'试试借墙反弹':'角度由你定');
}

// A bounding box alone gives false positives: neighbouring tiles can touch the
// same ball, and the empty half of a triangle isn't solid. Compare the *first*
// collision on the whole board to a cast against the proposed target alone.
// Only called on a new board/turn, never per animation frame. No engine writes.
export function teachingTarget(s: GameSnapshot, tiles: readonly Tile[], bank=false): TeachingTarget | null {
  const alive=tiles.filter(t=>t.hp>0);
  const orange=s.protocol?.nodes.filter(n=>!n.friendly && !n.broken).map(n=>n.tileId) ?? [];
  const foes=alive.filter(t=>t.kind==='square' || t.kind.startsWith('tri_') || t.kind==='boss_core');
  foes.sort((a,b)=>b.row-a.row || a.hp-b.hp || Math.abs(center(a).x-s.launchX)-Math.abs(center(b).x-s.launchX));
  const holes=alive.filter(t=>t.kind==='black_hole').map(center);
  const origin={x:s.launchX,y:LAUNCH_Y};
  const clear=(a:Point,b:Point)=>!holes.some(h=>onSegment(a,b,h,CELL_SIZE*.28+BALL_RADIUS));
  const cast=(p:Point,list:Tile[])=>castAimRay(origin.x,origin.y,p.x,p.y,list,1000).points;
  function sameContact(tile:Tile, hit:Point, isolated:Point|undefined) {
    // Missing a triangle can also produce two identical *wall* endpoints.
    const r=tileRect(tile), pad=BALL_RADIUS+.01;
    return !!isolated && hit.x>=r.x-pad && hit.x<=r.x+r.w+pad &&
      hit.y>=r.y-pad && hit.y<=r.y+r.h+pad && distance(hit,isolated)<.01;
  }
  function direct(tile:Tile,aim:Point) {
    const hit=cast(aim,alive)[1];
    if (!hit || !clear(origin,aim)) return false;
    if (tile.kind==='add_ball') return distance(origin,hit)>=distance(origin,aim);
    return sameContact(tile,hit,cast(aim,[tile])[1]);
  }
  const wall=wallLesson(s);
  function bankShot(tile:Tile,aim:Point) {
    const sides=[BALL_RADIUS,BOARD_WIDTH-BALL_RADIUS];
    if (wall && origin.x<BOARD_WIDTH/2) sides.reverse();
    for (const wall of sides) {
      const mirror={x:2*wall-aim.x,y:aim.y};
      const [,p,q]=cast(mirror,alive);
      if (!p || !q || Math.abs(p.x-wall)>.01 || distance(origin,p)<90 ||
          !clear(origin,p) || !clear(p,aim)) continue;
      if (sameContact(tile,q,cast(mirror,[tile])[2])) return p;
    }
    return null;
  }
  if (wall || (bank && s.mode==='zen')) {
    for (const t of foes) {
      const point=center(t), bounce=bankShot(t,point);
      if (bounce) return {...point,kind:'enemy',enemyId:t.id,bounce,blocked:false};
    }
  }
  // Never show a straight tutorial line immediately after the player has
  // picked the wall perk. Let them discover an angle if there's no clear bank.
  if (wall) return null;
  if (s.mode==='zen') {
    for (const t of alive) {
      if (t.kind!=='add_ball') continue;
      const point=center(t);
      if (direct(t,point)) return {...point,kind:'extra',bounce:null,blocked:false};
    }
  }
  let guarded:TeachingTarget|null=null;
  for (const t of foes) {
    if (!orange.includes(t.id)) continue;
    const point=center(t);
    const sights=[point,{x:point.x-12,y:point.y},{x:point.x+12,y:point.y}];
    for (const aim of sights) {
      if (direct(t,aim)) return {...point,aim,kind:'seal',bounce:null,blocked:false};
    }
    for (const aim of sights) {
      const bounce=bankShot(t,aim);
      if (bounce) return {...point,aim,kind:'seal',bounce,blocked:false};
    }
    // A fully hidden seal isn't a promise. Show where to open a lane first,
    // unless a second, accessible seal can be taught instead.
    guarded ??= {...point,stop:cast(point,alive)[1],kind:'seal',bounce:null,blocked:true};
  }
  if (guarded) return guarded;
  // Offer one playful opening, not a solved shot. No hidden information,
  // autoplay, random draws or score forecasting: only the visible geometry
  // and the same two segments the player sees while dragging.
  const opening = s.mode==='roguelite' && !s.protocol && s.wave===1;
  const prisms = opening ? alive.filter(t=>t.kind==='splitter').map(center) : [];
  let best:TeachingTarget|null=null, rank=0;
  for (const t of foes) {
    const point=center(t);
    if (!direct(t,point)) continue;
    const plain:TeachingTarget={...point,kind:'enemy',enemyId:t.id,bounce:null,blocked:false};
    if (!opening) return plain;
    const [,first,next]=cast(point,alive);
    if (!first) continue;
    const split=prisms.find(p=>onSegment(origin,first,p,CELL_SIZE*.24));
    if (split) return {...plain,split};
    // Only top triangles present a sloped face from below. Avoid near-
    // vertical entries: they can leave a long, slow horizontal tail.
    const glance=!!next && (t.kind==='tri_tl' || t.kind==='tri_tr') && next.y<first.y+CELL_SIZE*2;
    const offset=Math.abs(point.x-origin.x);
    const score=!glance ? 1 : offset>CELL_SIZE*2 ? 2+offset/BOARD_WIDTH : .5;
    if (score>rank) {best={...plain,glance};rank=score;}
  }
  return best;
}

// The fingertip stays exactly on the suggested ray. Cap the distance, not x;
// a clipped or laterally shifted hand would teach the wrong reflection angle.
export function coachPointer(origin:Point,dest:Point,progress:number) {
  const dx=dest.x-origin.x,dy=dest.y-origin.y,len=distance(origin,dest)||1;
  const inset=16;
  const edge=dx===0?Infinity:len*((dx<0?inset:BOARD_WIDTH-inset)-origin.x)/dx;
  const end=Math.max(0,Math.min(edge,173,Math.max(15,len-48)));
  const start=Math.min(48,end*.63),t=Math.max(0,Math.min(1,progress));
  const d=start+(end-start)*t*(2-t);
  return {x:origin.x+dx*d/len,y:origin.y+dy*d/len,flip:Math.max(origin.x,origin.x+dx*end/len)>376};
}

export function aimCue(origin:Point,target:TeachingTarget|null,aim:AimPreview|null,attempted:boolean) {
  if (!aim?.valid) return attempted
    ? {title:'上拖可重新瞄准',hint:'松手取消',aligned:false,cancel:true}
    : {title:'按住往上拖',hint:'拖出瞄准线',aligned:false,cancel:false};
  const fire=(title:string,aligned=false)=>({title,hint:'松手发射',aligned,cancel:false});
  if (!target) return fire('选好方向');
  const goal=target.aim ?? target;
  const dest=target.bounce ?? goal;
  const delta=aim.angle-Math.atan2(dest.y-origin.y,dest.x-origin.x);
  const length=distance(origin,dest)+(target.bounce ? distance(dest,goal) : 0);
  if (Math.abs(delta)*length>12) return fire(delta<0?'往右调一点':'往左调一点');
  if (target.blocked) return fire('先打开这条路');
  const hit=aim.points[1];
  if (!hit || (target.bounce ? Math.abs(hit.x-dest.x)>.01 : target.kind==='extra'
      ? !onSegment(origin,hit,target,18) : distance(hit,target)>40)) return fire('再调一下方向');
  return fire('方向对了！',true);
}

type Rect=Point & {w:number;h:number};
function crosses(a:Point,b:Point,r:Rect,pad:number) {
  const top=Math.max(r.y-pad,Math.min(a.y,b.y)), bottom=Math.min(r.y+r.h+pad,Math.max(a.y,b.y));
  if (top>bottom) return false;
  const at=(y:number)=>a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y || 1);
  const left=a.y===b.y?a.x:at(top),right=a.y===b.y?b.x:at(bottom);
  return Math.min(left,right)<=r.x+r.w+pad && Math.max(left,right)>=r.x-pad;
}

// Reserve the whole gesture, not one sample of the outgoing ray. On bank
// shots the reflected segment and the moving fingertip also need free space.
export function coachAimLayout(origin:Point,target:TeachingTarget|null,bottom:number,tracking:boolean,aim?:AimPreview|null) {
  const goal=target?.stop ?? target?.aim ?? target ?? {x:200,y:155};
  const live=tracking && aim?.valid;
  const first=live?aim.points[1]:target?.bounce ?? goal;
  const next=live?aim.points[2]:target?.bounce?goal:null;
  const occupied=(r:Rect,pad:number)=>!!first && (crosses(origin,first,r,pad) || (!!next && crosses(first,next,r,pad)));
  const y0=Math.max(288,bottom+15);
  // Pivot only when the player would cover a ray, not on each tiny midline wobble.
  const leftFirst=(target?.bounce ?? goal).x>=200;
  for (const y of [y0,y0+45,390]) {
    if (y<y0 || y>395) continue;
    for (const left of [leftFirst,!leftFirst]) {
      const panel={x:left?10:220,y,w:170,h:88};
      const button={x:left?10:276,y:y+94,w:114,h:72};
      if (!occupied(panel,7) && (tracking || !occupied(button,23))) return {panel,button,tight:false};
    }
  }
  // Keep controls out of the occupied rows on crowded replay boards.
  const left=origin.x>=200;
  const panel={x:left?(tracking?6:76):229,y:565,w:tracking?165:95,h:67};
  const button={x:left?6:328,y:565,w:66,h:67};
  return {panel,button,tight:true};
}

export function sealResult(s:GameSnapshot) {
  const p = s.protocol, turn = p?.history?.[0];
  if (!p || !turn || !turn.totalSeals || turn.wave !== s.wave ||
      p.nodes.some(n=>n.friendly)) return '选一条路，准备下一波';
  return turn.seals === turn.totalSeals ? '机关已拆！选下一条路' :
    turn.seals > 0 ? '拆掉了 ' + turn.seals + ' 个机关' : '这次没拆掉，下波再试';
}
