import { EQUIP_DEFS, HERO_DEFS } from '../game/meta';
import { coreAdvice } from '../game/recommend';
import { CELL_SIZE, GRID_OFFSET_Y, LAUNCH_Y,
  type AimPreview, type GameSnapshot, type StarterCoreId, type Tile } from '../game/types';
import { drawEmblem } from '../render/emblems';
import type { PerkId } from '../game/types';
import { FirstRun, aimCue, coachAimLayout, coachPointer, freestyleCue, sealResult, sideWall, teachingTarget, wallLesson, type TeachingTarget } from './firstRun';
import { action, box, emberPreview, label, type AddHit } from './wxViews';
import type { WxHudCallbacks } from './wxHud';

type Ctx = CanvasRenderingContext2D;
type Point = {x:number; y:number};
const ink = '#10162b', aqua = '#58f8e0', lime = '#ccff34', orange = '#ff946c';
const coreStyle:Record<StarterCoreId,[string,string]> = {
  thunder_core:['暴击，闪电跳到邻怪','#7adfff'],
  phantom_core:['击碎后穿过去接着打','#bfa6ff'],
  fusion_core:['球更重，超载 +15%','#ffad75'],
};

const perkSummary:Record<PerkId,string>={
  twin_volley:'两边多射球，清理角落', phase_pierce:'击碎后，球能再穿过一层',
  echo_bounce:'触底有机会弹回，威力更大', prism_split:'撞墙或斜坡，可能多出一球',
  gravity_well_shot:'自动拐向精英和首领', hover_nova:'飞过时也能震伤附近的怪',
  thunder_crit:'暴击更频繁，还会连锁放电', emp_breaker:'打穿护盾，打首领更疼',
  overdrive_surge:'大招充得更快，威力更大', combo_overclock:'连击后，激光打血最多的怪',
  wall_ricochet_trigger:'借墙反弹，下一击更重', execute_relay:'击碎一只，追击最近一只',
  heavy_impact:'每球伤害 +1', shatter_shrapnel:'击碎后，碎片能打周围的怪',
  corrosion:'阻止回血，怪物受伤更重', plasma_burn:'点燃怪物，回合末再烧一次',
  cryo_lock:'暴击或激光可冻住疾行怪', frost_nova:'命中时可能冻伤周围的怪',
  void_implosion:'连续打中同一只，引发暗爆', glass_cannon:'伤害 +48%，护盾上限少 1',
  blood_overdrive:'每轮自动充能，改由精英掉球', chaotic_split:'多射 25% 球，分三路射出',
};

function dot(c:Ctx, x:number, y:number, radius:number, color:string) {
  c.fillStyle = color; c.beginPath(); c.arc(x,y,radius,0,Math.PI*2); c.fill();
}

function line(c:Ctx, a:Point, b:Point, color:string, width:number) {
  c.lineWidth=width;
  c.strokeStyle=color; c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(b.x,b.y); c.stroke();
}

function animate(reduced:boolean, period=2150) {
  if (reduced) return .7;
  return Math.min(1, (Date.now()%period)/period * 1.38);
}

// Three micro-illustrations explain the difference before an irreversible pick.
// They are schematic, never fire an engine ball, and use no RNG or external art.
export function coreSample(c:Ctx, id: StarterCoreId, x:number, y:number, t:number) {
  const color = coreStyle[id][1], hit=t>.48, radius=id==='fusion_core' ? 7 : 4;
  c.save();
  c.translate(x,y);
  c.lineJoin='round'; c.lineCap='round';
  function block(x:number,y:number, broken=false) {
    box(c,x-11,y-11,22,22,broken ? '#192241' : color,color,5);
    if (broken) {
      line(c,{x:x-6,y:y-6},{x:x+6,y:y+6},color,2);
      line(c,{x:x+6,y:y-6},{x:x-6,y:y+6},color,2);
    } else {
      dot(c,x-4,y-1,1.7,ink); dot(c,x+4,y-1,1.7,ink);
    }
  }
  if (id==='thunder_core') {
    block(94,-15); block(94,15); block(43,0);
    if (hit) for (const sign of [-1,1]) {
      c.beginPath(); c.moveTo(54,0); c.lineTo(70,sign*12); c.lineTo(66,sign*3); c.lineTo(81,sign*15);
      c.lineWidth=2.6; c.strokeStyle='#fff17e'; c.stroke();
    }
  } else if (id==='phantom_core') {
    block(97,0); block(43,0,hit);
    line(c,{x:0,y:0},{x:84,y:0},color,2);
  } else {
    if (hit) for (let i=0;i<8;i++){
      const a=Math.PI/4*i;
      line(c,{x:70+Math.cos(a)*18,y:Math.sin(a)*18},{x:70+Math.cos(a)*26,y:Math.sin(a)*26},color,2.5);
    }
    block(70,0);
  }
  const pos = id==='phantom_core'? 83*t : (id==='fusion_core' ? 51 : 27)*Math.min(t/.48,1);
  for (let i=2;i>=0;i--) {
    c.globalAlpha=1-i*.31;
    dot(c,pos-i*8,0,radius-i,'#fff');
  }
  c.restore();
}

function pointer(c:Ctx,x:number,y:number,flip:boolean) {
  c.save(); c.translate(x,y);
  if (flip) c.scale(-1,1);
  dot(c,0,0,14,'rgba(104,249,245,.32)'); dot(c,0,0,6,aqua);
  c.lineJoin='round'; c.lineCap='round';
  c.beginPath(); c.moveTo(-4,18); c.lineTo(-4,3);
  c.quadraticCurveTo(0,-4,4,3); c.lineTo(4,13); c.lineTo(17,16);
  c.quadraticCurveTo(23,17,21,25); c.lineTo(18,36); c.lineTo(0,36);
  c.lineTo(-12,22); c.quadraticCurveTo(-14,17,-8,18); c.lineTo(-4,21); c.closePath();
  c.fillStyle='#f0ffff'; c.fill(); c.lineWidth=2.5; c.strokeStyle=ink; c.stroke(); c.restore();
}

function corners(c:Ctx,p:Point,r:number,tint:string) {
  for (const dx of [-1,1]) for (const dy of [-1,1]) {
    const x=p.x+dx*r, y=p.y+dy*r;
    c.beginPath(); c.moveTo(x-dx*9,y); c.lineTo(x,y); c.lineTo(x,y-dy*9);
    c.strokeStyle='#101728'; c.lineWidth=5; c.stroke(); c.strokeStyle=tint; c.lineWidth=2.7; c.stroke();
  }
}

function dots(c:Ctx,a:Point,b:Point,color:string) {
  const n=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/13);
  for(let k=1;k<n;k++) dot(c,a.x+(b.x-a.x)*k/n,a.y+(b.y-a.y)*k/n,1.85,color);
}

function showDrag(c:Ctx,origin:Point,t:TeachingTarget|null,reduced:boolean) {
  const dest = t?.bounce ?? t?.stop ?? t?.aim ?? t ?? { x:200, y:155 };
  // A line stops before the next obstruction. Don't draw a ray through an
  // occluding enemy: in that case only the arrow and the intended seal remain.
  const dx=dest.x-origin.x, dy=dest.y-origin.y, len=Math.hypot(dx,dy)||1;
  const point=(d:number)=>({x:origin.x+dx*d/len,y:origin.y+dy*d/len});
  const end = Math.max(18,Math.min(193,len-28));
  const arrow = point(end);
  dots(c,point(27),t?.bounce ?? point(Math.max(27,len-(t?.blocked?4:27))),aqua);
  if (t?.blocked && t.stop) dot(c,t.stop.x,t.stop.y,5,orange);
  if (t?.bounce) {
    dots(c,t.bounce,t.aim??t,aqua);
    dot(c,t.bounce.x,t.bounce.y,5,lime);
  }
  c.save(); c.translate(arrow.x,arrow.y); c.rotate(Math.atan2(dy,dx));
  c.lineCap='round';
  for(const side of [-1,1])line(c,{x:-11,y:side*7},{x:0,y:0},aqua,3.1);
  c.restore();
  const travel=animate(reduced);
  const p=coachPointer(origin,dest,travel);
  if (!reduced && travel===1) c.globalAlpha=.7;
  pointer(c,p.x,p.y,p.flip);
  c.globalAlpha=1;
}

function card(c:Ctx,add:AddHit,y:number,h:number,icon:string,title:string,desc:string,accent:string,
              pick:()=>void,badge='',mini?:StarterCoreId,reduced=false) {
  const gradient=c.createLinearGradient(18,y,382,y+h);
  gradient.addColorStop(0,'#222f56'); gradient.addColorStop(1,'#161e39');
  box(c,16,y,368,h,gradient,accent,17);
  box(c,29,y+h/2-24,48,48,ink,'#425180',12);
  drawEmblem(c,icon,33,y+h/2-20,40);
  label(c,title,89,y+h/2-15,19,'#fff','left',mini?109:164);
  if (badge) {
    const bx=mini?194:300;
    box(c,bx,y+h/2-28,mini?44:70,23,accent,undefined,7);
    label(c,badge,bx+(mini?22:35),y+h/2-16,14,ink,'center',mini?40:64);
  }
  label(c,desc,89,y+h/2+15,16.5,'#e2eeff','left',mini?158:277);
  if (mini) coreSample(c,mini,256,y+h/2,animate(reduced,1720));
  add(16,y,368,h,pick);
}

export class FirstRunView extends FirstRun {
  private aim: AimPreview | null = null;
  private tracking=false;
  private hadLine=false;
  private targetKey='';
  private target:TeachingTarget|null=null;
  private fullSetup=false;
  private fullChoice='';
  private picked='';
  private page='';
  private wave=0;

  setAim(aim:AimPreview,tracking:boolean) {
    this.aim=aim;
    this.tracking=tracking;
    this.hadLine=tracking && (this.hadLine || aim.valid);
  }
  get trackedAim() { return this.tracking ? this.aim : null; }
  openSetup() { this.fullSetup=false; }
  get customSetup() { return this.fullSetup; }
  resetPage() {
    this.targetKey=''; this.picked=''; this.fullChoice=''; this.page=''; this.wave=0; this.hadLine=false;
  }
  useCards(s:GameSnapshot) {
    if (s.phase!==this.page || s.wave!==this.wave) {
      this.page=s.phase;
      this.wave=s.wave;
      this.fullChoice='';
    }
    return this.active && !this.fullChoice;
  }
  private controls(c:Ctx,add:AddHit) {
    action(c,add,16,461,178,63,'查看详情',()=>{this.fullChoice=this.page;},'#273454','#c5ecff',17);
    action(c,add,206,461,178,63,'跳过引导',()=>this.close('skip'),'#222d4b','#c5d5f6',17);
  }
  get detailsVisible() { return this.active && this.fullChoice===this.page; }
  detailControls(c:Ctx,add:AddHit) {
    if (!this.detailsVisible) return;
    action(c,add,18,580,173,58,'返回简图',()=>{this.fullChoice='';},'#273454','#c5ecff',15);
    action(c,add,209,580,173,58,'跳过引导',()=>this.close('skip'),'#222d4b','#c5d5f6',15);
  }
  intro(c:Ctx,add:AddHit,h:GameSnapshot['heroId'],w:GameSnapshot['equippedWeapon'],
        start:()=>void,close:()=>void,reduced:boolean) {
    box(c,10,14,380,612,'#121a32','#465786',22);
    label(c,'逆火协议',34,55,22);
    action(c,add,314,24,64,64,'×',close,'#283458','#fff',25);
    label(c,'先拆机关，再选路线',200,134,24,'#fff','center');
    const t=animate(reduced,2100);
    const proto='#ff8057';
    box(c,166,188,68,68,t>.78?'#243a45':'#452432',proto,14);
    if (t<=.78) {
      drawEmblem(c,'lightning',181,208,38);
      box(c,175,181,50,25,'#491b24',proto,6);
      label(c,'机关',200,194,14,'#ffd0b8','center');
    } else {
      line(c,{x:186,y:222},{x:196,y:231},aqua,4);
      line(c,{x:196,y:231},{x:216,y:208},aqua,4);
    }
    corners(c,{x:200,y:222},40,orange);
    dots(c,{x:143,y:321},{x:181,y:262},aqua);
    dot(c,143+38*Math.min(t/.78,1),321-59*Math.min(t/.78,1),6,'#fff');
    label(c,'打碎橙标怪，阻止机关发动',200,359,17,'#ffd5bf','center');
    label(c,HERO_DEFS[h].name+'  ·  '+EQUIP_DEFS[w].name+'  ·  15 波',200,410,14,'#aec1e6','center',340);
    action(c,add,26,442,348,74,'开始挑战   ·   0 热',start,orange,ink,19);
    action(c,add,26,535,167,65,'自选契约',()=>{this.fullSetup=true;},'#263454','#fff',15);
    action(c,add,207,535,167,65,'跳过引导',()=>{this.fullSetup=true;this.skipSetup();},'#263454','#c5d5f6',15);
  }
  starter(c:Ctx,s:GameSnapshot,add:AddHit,cb:WxHudCallbacks) {
    label(c,'先选一种打法',200,27,23,'#fff','center');
    label(c,s.protocol?'击碎橙标怪，阻止机关发动':'击败第 15 波首领，可继续无尽',200,60,17,s.protocol?orange:aqua,'center');
    const rec=coreAdvice(s.equippedWeapon);
    s.starterChoices.forEach(({id,name},i)=>{
      const [desc,color]=coreStyle[id], best=id===rec;
      card(c,add,84+i*125,113,id,name,desc,best?lime:color,()=>cb.onSelectStarter(id),
        best?'推荐':'',id,cb.reduced()||cb.reduceFlashes());
    });
    this.controls(c,add);
  }
  perk(c:Ctx,s:GameSnapshot,add:AddHit,cb:WxHudCallbacks,rec?:string) {
    label(c,'选一项强化',200,27,23,'#fff','center');
    label(c,s.protocol?'选好就能继续拆机关':'已守住 '+(s.wave-1)+' 波，下次发射就能用',200,60,17,aqua,'center');
    s.perkChoices.forEach(({id,name,rarity},i)=>{
      const best=id===rec;
      card(c,add,84+(3-s.perkChoices.length)*50+i*102,92,id,name,perkSummary[id],
        rarity==='cursed'?orange:best?lime:aqua,
        ()=>{cb.onSelectPerk(id); this.picked=name;},best?'推荐':rarity==='cursed'?'有代价':'');
    });
    const ad=s.canAdReroll && cb.isRewardedAdAvailable?.();
    action(c,add,16,391,368,59,s.rerollsLeft>0?'刷新词条（剩余 '+s.rerollsLeft+' 次）':
      ad?'看视频刷新 · 转为辅助局，不计正式榜':'刷新次数已用完',
      s.rerollsLeft>0 ? cb.onRerollPerks : ad ? ()=>cb.onWatchAdReroll?.() : null,'#16435a','#adfff1',16.5);
    this.controls(c,add);
  }
  // Keep the original draw, IDs and prices. Only the first ordinary fork gets
  // the short labels; later oaths, relics, purchases and bosses stay untouched.
  route(c:Ctx,s:GameSnapshot,add:AddHit,cb:WxHudCallbacks) {
    const p=s.protocol!;
    const options: Record<string,[string,string,string]> = {
      supply:['gift','本局主球 +2，刷新次数 +1','补给'],
      forge:['plugin','现在就选一项强化','强化'],
      market:['coin','先领 '+emberPreview(s,20)+' 火种，再进夜市','交易'],
      elite:['trophy','多打一只精英，守住后选遗物','高危'],
      chaos:['chaos_prism','用 1 盾换高级技能和满超载','花 1 盾'],
      oath:['twin_volley','击破 2 敌或清场，主球 +3','败受 1 伤'],
    };
    if (s.wave!==1 || !p.choices.length || p.choices.length>4 ||
      p.choices.some(item=>!Object.prototype.hasOwnProperty.call(options,item.id))) return false;
    const rec=['supply','forge','market'].find(id=>p.choices.some(item=>item.id===id));
    label(c,p.title,200,27,23,'#fff','center',360);
    label(c,sealResult(s),200,60,17,aqua,'center');
    p.choices.forEach(({id,name},i)=>{
      const [icon,desc,tag] = options[id]!;
      card(c,add,83+i*94,83,icon,name,desc,
        rec===id ? lime : ['elite','chaos','oath'].includes(id) ? orange : aqua,
        ()=>cb.onChooseProtocol(id),rec===id?'推荐':tag);
    });
    this.controls(c,add);
    return true;
  }
  aimCoach(c:Ctx,s:GameSnapshot,add:AddHit,cb:WxHudCallbacks) {
    const lesson=this.lesson;
    if (!lesson) return;
    const tiles=cb.getTiles?.() ?? [];
    const wall=wallLesson(s);
    // A bonus on the other side is just as good. Only a protocol seal
    // needs directional coaching; zen and standard shots are free choices.
    const free=!s.protocol;
    const k=[lesson.run,s.wave,s.launchX,s.protocol?.turns,wall].join(':');
    if (k!==this.targetKey) {
      this.targetKey=k;
      this.target=teachingTarget(s,tiles,s.wave>lesson.wave && s.totalBalls>lesson.balls);
    }
    const target=this.target;
    // A pre-shot burst can kill the suggested enemy while the wave stays put.
    // Leave this aim to the player; only an actual release advances the lesson.
    if (s.mode==='roguelite' && !s.protocol && s.overdriveArmed && target?.enemyId!=null &&
        !tiles.some(t=>t.id===target.enemyId && t.hp>0)) return;
    const origin={x:s.launchX,y:LAUNCH_Y};
    const cue=this.tracking ? aimCue(origin,target,this.aim,this.hadLine) : null;
    const tone=cue?.cancel ? '#ffb5a7' : target?.kind==='seal' ? orange : target?.kind==='extra' ? lime : aqua;
    const reduced=cb.reduced() || cb.reduceFlashes();
    c.save();
    if (!this.tracking && (!wall || target)) showDrag(c,origin,target,reduced);
    if (target && !cue?.cancel && !(free && this.aim?.valid && this.tracking && !cue?.aligned)) {
      corners(c,target.split ?? target,24,cue?.aligned ? '#fff' : tone);
    }
    if (cue?.cancel) {
      const y=LAUNCH_Y-10;
      if (origin.x>36) line(c,{x:10,y},{x:origin.x-24,y},tone,3);
      if (origin.x<364) line(c,{x:origin.x+24,y},{x:390,y},tone,3);
    }
    const second=s.wave>lesson.wave;
    let title=s.protocol?'打碎橙标，拆掉机关':s.mode==='zen'?
      (target?.kind==='extra'?'碰到「+」就加球':'护盾无限，放心打'):'别让怪冲到底线';
    let hint=s.protocol && target?.kind==='seal' ?
      (target.blocked?'往上拖，先开路':target.bounce?'斜着拖，借墙弹':'往上拖，瞄橙标') :
      s.mode==='zen'?'按住往上拖':'往上拖，打前排';
    if (target?.split || target?.glance) {
      title=target.split?'穿过菱形，球分身':'打斜面，球会拐弯';
      hint='按住往上拖';
    }
    if (s.protocol && target?.kind!=='seal') title='这波先守住底线';
    else if (target?.blocked) title='橙标被挡住了';
    if (this.picked && !lesson.review) {
      title=this.picked+'已选好';
      if (!s.protocol) hint='再打一球试试';
    } else if (second && s.mode==='zen') {
      title=s.totalBalls>lesson.balls?'球数 '+lesson.balls+' → '+s.totalBalls:'没碰到也没关系';
      hint=target?.bounce?'试试借墙反弹':target?.kind==='extra'?'再瞄一次「+」':'瞄准数字块';
    } else if (second && !s.protocol && !lesson.review) {
      title=s.wave===2?(s.combo>=2?'首杆 '+s.combo+' 连击！':'守住第 1 波了！'):'强化已选好';
      hint=s.wave===2?'再打一波选强化':'再打一球试试';
    } else if (second && s.protocol && s.protocol.route==='supply') title='主球 +2，刷新 +1';
    if (wall) {
      title='撞墙后，下一击更重';
      hint=target?.bounce?'试试借墙反弹':'试试蹭侧墙';
    }
    if (cue) {
      title=cue.title; hint=cue.hint;
      // Either wall works. Don't steer someone away from a new bank they
      // found just because it isn't the suggested one.
      if (free && this.aim?.valid && !cue.aligned) title=freestyleCue(origin,this.aim,tiles);
      if (wall && sideWall(this.aim)) title='借到墙了！';
    }
    const bottom=tiles.reduce((b,t)=>t.hp>0 ? Math.max(b,GRID_OFFSET_Y+(t.row+t.heightCells)*CELL_SIZE) : b,0);
    const {panel,button,tight}=coachAimLayout(origin,target,bottom,this.tracking,this.aim);
    const {x,y,w,h}=panel;
    box(c,x,y,w,h,'rgba(16,25,49,.96)',tone,14);
    const firing=!!cue && !!this.aim?.valid && !tight;
    if (!tight) label(c,title,x+w/2,y+(firing?17:24),17.5,'#d0dff9','center',w-12);
    label(c,hint,x+w/2,y+(tight?35:firing?45:59),tight?17:20.5,tone,'center',w-10);
    if (!this.tracking) {
      action(c,add,button.x,button.y,button.w,button.h,tight?'跳过':'跳过引导',
        ()=>this.close('skip'),'#223052','#d4e3ff',17.5);
    } else if (firing) {
      label(c,'拖回底线取消',x+w/2,y+72,15.5,'#d8e3ff','center',w-10);
    }
    c.restore();
  }
}
