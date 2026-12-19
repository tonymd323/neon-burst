import { PERK_DEFS } from '../game/perks';
import { BALL_RADIUS, BOARD_WIDTH, type AimPreview, type GameEvent, type GameSnapshot, type PerkId, type StarterCoreId } from '../game/types';

/** Only a voluntary coaching cue, never a source of game perks, stats or rewards. */
export type AimKind = 'direct'|'left'|'right';
export const DRILL_SKILLS = {
  'hold-line': {name:'守线', perk:'emp_breaker', core:'fusion_core'},
  breach: {name:'开孔', perk:'phase_pierce', core:'phantom_core'},
  splash: {name:'连爆', perk:'shatter_shrapnel', core:null},
  split: {name:'分流', perk:'twin_volley', core:null},
} as const satisfies Record<string,{name:string;perk:PerkId;core:StarterCoreId|null}>;
export type DrillSkill = keyof typeof DRILL_SKILLS;
export function drillPerkName(skill: DrillSkill) {
  return PERK_DEFS[DRILL_SKILLS[skill].perk].name;
}

// 贯星狙击管 removes side balls even if a prior twin stack remains in the save.
function suppressed(s: GameSnapshot, skill: DrillSkill) {
  return skill === 'split' && s.weaponRemodels?.includes('remodel_pierce_lance');
}

function hasPerk(s: GameSnapshot, skill: DrillSkill) {
  const perk = DRILL_SKILLS[skill].perk;
  const count = s.perks[perk];
  return Number.isSafeInteger(count) && count > 0 && count <= PERK_DEFS[perk].maxStacks;
}

type DrillPlan = {mode:'zen';aim:AimKind} | {mode:'roguelite';skills:DrillSkill[]};
// A top rebound or ambiguous graze can open free Zen without minting a link receipt.
export type DrillLink = DrillPlan | {mode:'zen';aim:null};
export type LinkStamp = {plan:DrillPlan;performed:boolean;applied?:DrillSkill[]};
export const AIM_NAME:Readonly<Record<AimKind,string>> = {direct:'直线选靶',left:'左墙折返',right:'右墙折返'};

export function aims(a:AimPreview):AimKind|null {
  const [_,p,end]=a.points;
  if (!a.valid || !Number.isFinite(a.angle) || !p || !end ||
      !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(end.x) || !Number.isFinite(end.y) ||
      Math.hypot(p.x-end.x, p.y-end.y) <= .25) return null;
  if (Math.abs(p.x-BALL_RADIUS)<.5) return 'left';
  if (Math.abs(p.x-BOARD_WIDTH+BALL_RADIUS)<.5) return 'right';
  // The top wall is not a direct hit. The unbounded no-hit ray has no reflected second segment.
  return p.y>BALL_RADIUS+.5 ? 'direct' : null;
}

export function isDrillSkill(v:unknown):v is DrillSkill {
  return typeof v==='string'&&Object.prototype.hasOwnProperty.call(DRILL_SKILLS,v);
}

function verifyPlan(value:unknown):DrillPlan|null {
  if (!value || typeof value!=='object') return null;
  const p=value as Partial<DrillLink>;
  if(p.mode==='zen' && (p.aim==='direct'||p.aim==='left'||p.aim==='right')) return {mode:'zen',aim:p.aim};
  if(p.mode==='roguelite' && Array.isArray(p.skills) && p.skills.length>=1 && p.skills.length<=2 &&
    p.skills.every(isDrillSkill) && new Set(p.skills).size===p.skills.length) return {mode:'roguelite',skills:[...p.skills]};
  return null;
}

export class WxPlaythrough {
  private state:LinkStamp|null=null;
  private pending:true|DrillSkill[]|null=null;
  private matchedAim:AimPreview['points'][number]|null=null;

  get stamp(){return this.state;}
  get plan(){return this.state?.plan;}
  get completed(){return this.state?.performed??false;}
  get performedDescription(){
    return this.plan?.mode==='zen'?this.description:this.state?.applied?.map(m=>DRILL_SKILLS[m].name).join('＋')??'';
  }
  get marker(){return this.matchedAim;}
  get description(){
    const p=this.plan;
    return p?.mode==='zen'?AIM_NAME[p.aim]:p?.mode==='roguelite'?p.skills.map(m=>DRILL_SKILLS[m].name).join('＋'):'';
  }
  get recommendation(){
    const p=this.plan;
    return p?.mode==='roguelite' ? p.skills.map(m=>DRILL_SKILLS[m].core).find(v=>v)??null:null;
  }
  matchesPerk(id: PerkId, snapshot?: GameSnapshot) {
    const p = this.plan;
    return p?.mode === 'roguelite' && p.skills.some(k =>
      DRILL_SKILLS[k].perk === id && (!snapshot || !suppressed(snapshot, k)));
  }
  begin(raw?:DrillLink){
    const plan=verifyPlan(raw);
    this.state=plan ? {plan,performed:false}:null;
    this.pending=null;this.matchedAim=null;
  }
  restore(raw:unknown,s:GameSnapshot){
    if(!raw || typeof raw!=='object'||s.protocol||s.assisted){this.begin();return;}
    const stamp=raw as Partial<LinkStamp>;
    this.begin(stamp.plan);
    if(this.state?.plan.mode!==s.mode||typeof stamp.performed!=='boolean'){this.begin();return;}
    if(this.state){
      const plan=this.state.plan, known=stamp.applied;
      if(plan.mode==='zen')this.state.performed=stamp.performed;
      // A sidecar is only a memory aid; the restored engine owns the perks.
      else if (stamp.performed && Array.isArray(known) && known.length > 0 &&
          known.length <= plan.skills.length && new Set(known).size === known.length &&
          known.every(x => plan.skills.includes(x) && hasPerk(s, x))) {
        this.state.applied = [...known];
        this.state.performed = true;
      }
    }
  }
  active(s:GameSnapshot){
    return !!this.plan && s.mode===this.plan.mode && !s.protocol && !s.assisted;
  }
  equipped(s:GameSnapshot){
    const p=this.plan;
    return this.active(s)&&p?.mode==='roguelite'&&p.skills.some(id=>!suppressed(s,id)&&hasPerk(s,id));
  }
  aim(s:GameSnapshot,a:AimPreview,dragging:boolean) {
    this.matchedAim=this.active(s)&&!this.completed&&s.phase==='AIMING'&&this.plan?.mode==='zen'&&
      dragging&&aims(a)===this.plan.aim?a.points[1]??null:null;
  }
  fired(s:GameSnapshot,a:AimPreview) {
    this.matchedAim=null;
    this.pending=null;
    if(!this.active(s)||s.phase!=='AIMING'||!a.valid||!Number.isFinite(a.angle))return;
    const p=this.plan;
    if(p?.mode==='zen'){
      if(!this.completed&&aims(a)===p.aim)this.pending=true;
    } else if (p?.mode==='roguelite') {
      const cards=p.skills.filter(id=>!suppressed(s,id)&&hasPerk(s,id)&&!this.state?.applied?.includes(id));
      if(cards.length)this.pending=cards;
    }
  }
  event(e:GameEvent) {
    if(this.state&&this.pending&&e.type==='brick_hit'&&Number.isFinite(e.damage)&&e.damage>0){
      if(this.pending!==true)this.state.applied=[...new Set([...(this.state.applied??[]),...this.pending])];
      this.state.performed=true;
      this.pending=null;
    }
    if(e.type==='wave_clear'||e.type==='game_over')this.pending=null;
  }
  note(s:GameSnapshot):string {
    const plan = this.plan;
    if (!plan || !this.active(s)) return '';
    if (plan.mode === 'zen') {
      if (this.completed) return '正式局已复现 · ' + this.performedDescription;
      return this.matchedAim ? '角度对了 · 松手发射' : '试一杆 · ' + this.description;
    }
    // Practice nicknames are not the names players will see in formal drafts.
    // A positive hit with the card is provable; triggering its special effect isn't.
    if (!this.completed) {
      if (this.equipped(s)) return '练习词条已上场 · 击中试试';
      const candidates = plan.skills.filter(id => !suppressed(s, id));
      if (!candidates.length) return '贯星狙击管已关闭侧射';
      const hint = candidates.length < plan.skills.length ? '侧射已关闭 · 留意' : '留意强化 · ';
      return hint + candidates.map(drillPerkName).join(' / ');
    }
    if (this.state?.applied?.includes('split') && suppressed(s, 'split')) {
      return '先前已带分流 · 当前侧射关闭';
    }
    const next = plan.skills.find(id => !this.state?.applied?.includes(id));
    if (next && s.wave >= 3 && s.phase === 'AIMING') {
      if (suppressed(s, next)) return '已带' + this.performedDescription + ' · 狙击管关闭侧射';
      if (hasPerk(s, next)) return drillPerkName(next) + '已上场 · 击中试试';
      return '已带' + this.performedDescription + ' · 留意' + drillPerkName(next);
    }
    return '同款构筑已命中 · ' + this.performedDescription;
  }
}
