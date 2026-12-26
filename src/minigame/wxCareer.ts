import { body, DECK, fit, hitButton, paging, panel, text, type Deck } from './wxPanelKit';
import { icon, segments, surface } from './wxChrome';
import { EQUIP_DEFS, HERO_DEFS } from '../game/meta';
import { getActiveRelicSynergies, RELIC_SYNERGIES } from '../game/mechanics';
import { STARTER_CORES } from '../game/perks';
import { BOARD_HEIGHT, BOARD_WIDTH, type EquipId, type GameSnapshot, type HeroId, type StarterCoreId } from '../game/types';
import { readWxText, writeWxText } from './wxCheckpoint';
import { COHESION } from './cohesionPolicy';
import { action, box, label, type AddHit } from './wxViews';

type Ctx = CanvasRenderingContext2D;
type GrantCrystals = (amount:number,achievementId:string)=>boolean;
const own=(obj:object,key:string)=>Object.prototype.hasOwnProperty.call(obj,key);
const safeCounter=(n:unknown):number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<Number.MAX_SAFE_INTEGER-1_000_000
  ? n : 0;

function safeCounts<T extends string>(raw:unknown,registry?:Record<T,unknown>):Record<T,number> {
  const entries=raw&&typeof raw==='object'&&!Array.isArray(raw)?Object.entries(raw):[];
  return Object.fromEntries(entries.filter(([id,value])=>safeCounter(value)>0&&
    (registry?own(registry,id):/^[a-z0-9_]{1,48}$/.test(id)))) as Record<T,number>;
}


const CAREER_KEY = 'neon_burst_wx_career_v1';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  crystals: number;
  hidden?: boolean;
  tag: string;
}

export const CAREER_ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_protocol_clear', name: '逆火初捷', desc: '正式通关任意热力的逆火协议', crystals: 5, tag: '里程碑' },
  { id: 'heat_16_clear', name: '炼狱行者', desc: '无辅助正式通关 16 热及以上逆火协议', crystals: 5, tag: '高热' },
  { id: 'heat_32_clear', name: '奇点征服者', desc: '无辅助正式通关 32 热及以上逆火协议', crystals: 8, tag: '高热' },
  { id: 'heat_40_clear', name: '逆火传说', desc: '无辅助正式通关 40 热荣誉里程碑', crystals: 10, tag: '荣誉' },
  { id: 'hero_inkling_win', name: '阿墨 · 疾风首秀', desc: '使用小鱿阿墨正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_octo_win', name: '霓虹 · 节拍暴击', desc: '使用章鱼霓虹正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_reef_win', name: '珊珊 · 回路超导', desc: '使用珊珊工匠正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_captain_win', name: '船长 · 铁壁护航', desc: '使用黄金船长正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_valkyrie_win', name: '薇拉 · 极光贯通', desc: '使用极光舞姬·薇拉正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'hero_reaper_win', name: '阿烈 · 炽焰涂鸦', desc: '使用炽焰涂鸦王·阿烈正式通关逆火协议', crystals: 5, tag: '英雄' },
  { id: 'relic_resonance_first', name: '共鸣探索者', desc: '在一局逆火协议中激活任意遗物共鸣', crystals: 5, tag: '构筑' },
  { id: 'oath_sweeper', name: '一诺千金', desc: '单局逆火协议达成至少 2 项险约并通关', crystals: 5, tag: '策略' },
  { id: 'combo_150', name: '百球狂潮', desc: '任意正式对局单轮达成 150 连击', crystals: 5, tag: '操作' },
  { id: 'clutch_1hp', name: '绝境反杀', desc: '仅剩 1 点生命且无护盾时正式通关逆火协议', crystals: 8, hidden: true, tag: '隐藏' },
];

export interface CareerState {
  totalRuns: number;
  protocolRuns: number;
  protocolClears: number;
  assistedRuns: number;
  bestHeat: number;
  maxCombo: number;
  totalPlaySec: number;
  heroRuns: Partial<Record<HeroId, number>>;
  heroWins: Partial<Record<HeroId, number>>;
  weaponRuns: Partial<Record<EquipId, number>>;
  weaponWins: Partial<Record<EquipId, number>>;
  coreRuns: Partial<Record<StarterCoreId, number>>;
  coreWins: Partial<Record<StarterCoreId, number>>;
  defeatCauses: Record<string, number>;
  discoveredSynergies: string[];
  unlockedAchievements: string[];
  claimedAchievements: string[];
  processedRunIds: string[];
}

function defaultCareer(): CareerState {
  return {
    totalRuns: 0,
    protocolRuns: 0,
    protocolClears: 0,
    assistedRuns: 0,
    bestHeat: 0,
    maxCombo: 0,
    totalPlaySec: 0,
    heroRuns: {},
    heroWins: {},
    weaponRuns: {},
    weaponWins: {},
    coreRuns: {},
    coreWins: {},
    defeatCauses: {},
    discoveredSynergies: [],
    unlockedAchievements: [],
    claimedAchievements: [],
    processedRunIds: [],
  };
}

function safeCareer(data:CareerState):CareerState {
  if(!COHESION)return data;
  const ids=(values:string[])=>[...new Set(values.filter(id=>CAREER_ACHIEVEMENTS.some(known=>known.id===id)))];
  return {...data,
    totalRuns:safeCounter(data.totalRuns),protocolRuns:safeCounter(data.protocolRuns),
    protocolClears:safeCounter(data.protocolClears),assistedRuns:safeCounter(data.assistedRuns),
    bestHeat:safeCounter(data.bestHeat),maxCombo:safeCounter(data.maxCombo),totalPlaySec:safeCounter(data.totalPlaySec),
    heroRuns:safeCounts(data.heroRuns,HERO_DEFS),heroWins:safeCounts(data.heroWins,HERO_DEFS),
    weaponRuns:safeCounts(data.weaponRuns,EQUIP_DEFS),weaponWins:safeCounts(data.weaponWins,EQUIP_DEFS),
    coreRuns:safeCounts(data.coreRuns,STARTER_CORES),coreWins:safeCounts(data.coreWins,STARTER_CORES),
    defeatCauses:safeCounts(data.defeatCauses,undefined),
    unlockedAchievements:ids(data.unlockedAchievements),claimedAchievements:ids(data.claimedAchievements),
  };
}

function readCareer(): CareerState {
  try {
    const raw = JSON.parse(readWxText(CAREER_KEY) || 'null') as Partial<CareerState> | null;
    if (!raw || typeof raw !== 'object') return defaultCareer();
    return safeCareer({
      ...defaultCareer(),
      ...raw,
      heroRuns: { ...(raw.heroRuns ?? {}) },
      heroWins: { ...(raw.heroWins ?? {}) },
      weaponRuns: { ...(raw.weaponRuns ?? {}) },
      weaponWins: { ...(raw.weaponWins ?? {}) },
      coreRuns: { ...(raw.coreRuns ?? {}) },
      coreWins: { ...(raw.coreWins ?? {}) },
      defeatCauses: { ...(raw.defeatCauses ?? {}) },
      discoveredSynergies: Array.isArray(raw.discoveredSynergies) ? raw.discoveredSynergies.filter(s => typeof s === 'string') : [],
      unlockedAchievements: Array.isArray(raw.unlockedAchievements) ? raw.unlockedAchievements.filter(s => typeof s === 'string') : [],
      claimedAchievements: Array.isArray(raw.claimedAchievements) ? raw.claimedAchievements.filter(s => typeof s === 'string') : [],
      processedRunIds: Array.isArray(raw.processedRunIds) ? raw.processedRunIds.filter(s => typeof s === 'string').slice(-40) : [],
    });
  } catch {
    return defaultCareer();
  }
}

function writeCareer(state: CareerState): boolean {
  return writeWxText(CAREER_KEY, JSON.stringify(state));
}

const HERO_ACH_MAP: Record<HeroId, string> = {
  inkling_ace: 'hero_inkling_win',
  octo_punk: 'hero_octo_win',
  reef_tech: 'hero_reef_win',
  gold_captain: 'hero_captain_win',
  abyss_valkyrie: 'hero_valkyrie_win',
  inferno_reaper: 'hero_reaper_win',
};

export class WxCareerManager {
  private tab: 'achievements' | 'stats' = 'achievements';
  private page = 0;
  private claimNote:{text:string;until:number}|null=null;

  getState(): CareerState {
    return readCareer();
  }

  /**
   * Record a finished run and unlock eligible achievements (idempotent by runId).
   * Returns newly unlocked achievement IDs.
   */
  recordRun(snapshot: GameSnapshot, runId: string): string[] {
    if (!runId || snapshot.phase !== 'GAME_OVER') return [];
    const p = snapshot.protocol;
    if (p?.config.practice) return [];

    const state = readCareer();
    if (state.processedRunIds.includes(runId)) return [];
    state.processedRunIds.push(runId);
    if (state.processedRunIds.length > 40) state.processedRunIds = state.processedRunIds.slice(-40);

    state.totalRuns++;
    state.totalPlaySec += Math.max(0, Math.round(snapshot.runDurationSec || 0));
    state.maxCombo = Math.max(state.maxCombo, snapshot.maxCombo || 0);
    if (snapshot.assisted) state.assistedRuns++;

    const hero = snapshot.heroId;
    const weapon = snapshot.equippedWeapon;
    const core = snapshot.starterCore;
    state.heroRuns[hero] = (state.heroRuns[hero] ?? 0) + 1;
    state.weaponRuns[weapon] = (state.weaponRuns[weapon] ?? 0) + 1;
    if (core) state.coreRuns[core] = (state.coreRuns[core] ?? 0) + 1;

    const formalWin = Boolean(snapshot.victoryAchieved && !snapshot.assisted && snapshot.coreHealth > 0);
    if (p) {
      state.protocolRuns++;
      if (formalWin) {
        state.protocolClears++;
        state.bestHeat = Math.max(state.bestHeat, p.heat);
        state.heroWins[hero] = (state.heroWins[hero] ?? 0) + 1;
        state.weaponWins[weapon] = (state.weaponWins[weapon] ?? 0) + 1;
        if (core) state.coreWins[core] = (state.coreWins[core] ?? 0) + 1;
      }
      for (const syn of getActiveRelicSynergies(p.relics)) {
        if (!state.discoveredSynergies.includes(syn.id)) {
          state.discoveredSynergies.push(syn.id);
        }
      }
    }

    if (!snapshot.victoryAchieved && snapshot.defeatReason) {
      const key = snapshot.defeatReason;
      state.defeatCauses[key] = (state.defeatCauses[key] ?? 0) + 1;
    }

    const newlyUnlocked: string[] = [];
    const unlock = (id: string) => {
      if (!state.unlockedAchievements.includes(id)) {
        state.unlockedAchievements.push(id);
        newlyUnlocked.push(id);
      }
    };

    if (!snapshot.assisted && snapshot.maxCombo >= 150) unlock('combo_150');
    if (p && getActiveRelicSynergies(p.relics).length > 0) unlock('relic_resonance_first');
    if (p && formalWin) {
      unlock('first_protocol_clear');
      if (p.heat >= 16) unlock('heat_16_clear');
      if (p.heat >= 32) unlock('heat_32_clear');
      if (p.heat >= 40) unlock('heat_40_clear');
      const heroAch = HERO_ACH_MAP[hero];
      if (heroAch) unlock(heroAch);
      if ((p.oathsWon?.length ?? 0) >= 2) unlock('oath_sweeper');
      if (snapshot.coreHealth === 1 && snapshot.coreShield === 0) unlock('clutch_1hp');
    }

    writeCareer(state);
    return newlyUnlocked;
  }

  getUnclaimedCount(): number {
    const state = readCareer();
    return state.unlockedAchievements.filter(id => !state.claimedAchievements.includes(id)).length;
  }

  /**
   * Claim crystal rewards for an unlocked achievement.
   * Uses the provided grantCrystals callback so currency stays unified with wxCollection.
   */
  claimAchievement(id: string, grantCrystals: GrantCrystals): number {
    const def = CAREER_ACHIEVEMENTS.find(a => a.id === id);
    if (!def) return 0;
    const state = readCareer();
    if (!state.unlockedAchievements.includes(id) || state.claimedAchievements.includes(id)) return 0;
    if (!grantCrystals(def.crystals,id)) {
      if(COHESION)this.claimNote={text:'暂未确认到账，可稍后重试',until:Date.now()+3000};
      return 0;
    }
    state.claimedAchievements.push(id);
    const wrote=writeCareer(state);
    if(COHESION)this.claimNote={text:wrote||readCareer().claimedAchievements.includes(id)?'晶核已到账':'晶核已到账，领取标记可重试补记',
      until:Date.now()+3000};
    return def.crystals;
  }

  drawResponsive(d:Deck,close:()=>void,grantCrystals:GrantCrystals){
    const {c,w,h}=d,state=readCareer(),count=this.getUnclaimedCount();
    panel(d,'生涯与挑战成就',close,DECK.gold);
    const side=(w-30)/2;
    hitButton(d,11,55,side,44,count?'挑战成就 · '+count+' 可领':'挑战成就',()=>{this.tab='achievements';this.page=0;},
      this.tab==='achievements'?DECK.gold:DECK.tile,this.tab==='achievements'?DECK.ink:DECK.text,13);
    hitButton(d,19+side,55,side,44,'个人生涯统计',()=>{this.tab='stats';this.page=0;},
      this.tab==='stats'?DECK.aqua:DECK.tile,this.tab==='stats'?DECK.ink:DECK.text,13);
    if(this.tab==='achievements'){
      const level=(id:string)=>state.unlockedAchievements.includes(id)?state.claimedAchievements.includes(id)?1:2:0;
      const all=[...CAREER_ACHIEVEMENTS].sort((a,b)=>level(b.id)-level(a.id));
      const per=Math.max(2,Math.floor((h-183)/81)),pages=Math.ceil(all.length/per);
      this.page=Math.max(0,Math.min(pages-1,this.page));
      all.slice(this.page*per,(this.page+1)*per).forEach((a,i)=>{
        const k=level(a.id),hidden=a.hidden&&!k,y=111+i*81;
        box(c,11,y,w-22,75,DECK.tile,k===2?DECK.lime:DECK.border,11);
        icon(c,k?'trophy':'lock',31,y+17,17,k===2?DECK.lime:k?DECK.gold:DECK.muted);
        fit(c,hidden?'隐藏成就':a.name,47,y+17,w-70,14,k?DECK.text:DECK.muted);
        body(c,hidden?'探索逆火特殊通关条件':a.desc,22,y+37,w-(k===2?145:44),12,DECK.muted,2);
        if(k===2)hitButton(d,w-113,y+25,90,44,'领 +'+a.crystals+' 晶核',()=>{this.claimAchievement(a.id,grantCrystals);},
          DECK.lime,DECK.ink,12);
        else text(c,k===1?'已领取':'+'+a.crystals+' 晶核',w-22,y+59,12,k===1?DECK.aqua:DECK.gold,'right');
      });
      const note=this.claimNote;
      if(note&&note.until>Date.now())text(c,note.text,w/2,h-61,12,DECK.aqua,'center');
      paging(d,h-51,this.page,pages,n=>{this.page=n;});
      return;
    }
    const rate=state.protocolRuns ? Math.round(100*state.protocolClears/state.protocolRuns):0;
    const value=[['总对局',state.totalRuns+' 局','play',DECK.aqua],['逆火通关',state.protocolClears+' 局 · '+rate+'%','trophy',DECK.gold],
      ['最高热力',state.bestHeat+' 热','fire',DECK.orange],['最高连击','×'+state.maxCombo,'chain',DECK.pink]] as const;
    const stride=Math.max(54,Math.min(79,Math.floor((h-302)/2)));
    value.forEach(([name,val,mark,tone],i)=>{
      const x=11+i%2*(side+8),y=112+Math.floor(i/2)*stride;
      surface(c,x,y,side,stride-6,12,DECK.tile,DECK.border);
      icon(c,mark,x+18,y+15,15,tone);
      text(c,name,x+31,y+15,12,DECK.muted);
      fit(c,val,x+12,y+(stride-6)*.72,side-22,stride>60?20:15,tone);
    });
    const top=(a:object)=>Object.entries(a).sort((x,y)=>y[1]-x[1])[0];
    const lists=[
      {title:'英雄',top:top(state.heroRuns),reg:HERO_DEFS,wins:state.heroWins},
      {title:'武器',top:top(state.weaponRuns),reg:EQUIP_DEFS,wins:state.weaponWins},
      {title:'核心',top:top(state.coreRuns),reg:STARTER_CORES,wins:state.coreWins},
    ];
    const topY=124+2*stride, foot=h-(h>=428?62:12), pitch=Math.max(25,Math.min(63,(foot-topY-82)/3));
    lists.forEach((v,i)=>{
      const reg=v.reg as Record<string,{name:string}>,wins=v.wins as Record<string,number>;
      const p=v.top, y=topY+i*pitch;
      text(c,v.title,16,y,12,DECK.muted);
      const has=p&&reg[p[0]];
      fit(c,has?has.name:'暂无',50,y,w-158,13);
      if(has){
        const cleared=wins[p[0]]??0;
        fit(c,p[1]+' 局 / '+cleared+' 胜',w-16,y,90,12,DECK.aqua,'right');
        if(pitch>=33){
          surface(c,16,y+14,w-32,4,2,'#334966');
          if(cleared)surface(c,16,y+14,(w-32)*Math.min(1,cleared/p[1]),4,2,DECK.aqua);
        }
      }
    });
    const bottom=topY+3*pitch;
    fit(c,'遗物共鸣 '+state.discoveredSynergies.length+' / '+RELIC_SYNERGIES.length,16,bottom,w*.54,13,DECK.gold);
    segments(c,w*.56,bottom-2,w*.44-16,5,RELIC_SYNERGIES.length,state.discoveredSynergies.length,DECK.gold);
    const defeat=top(state.defeatCauses),reasons:Record<string,string>={boss_enrage:'首领狂暴',boss_breach:'首领撞击',health_depleted:'防线失守',manual_settle:'主动结算'};
    fit(c,'主要失败原因  '+(defeat?(reasons[defeat[0]]??defeat[0])+' · '+defeat[1]+' 次':'暂无'),16,bottom+23,w-32,12,DECK.muted);
    fit(c,'战斗 '+Math.floor(state.totalPlaySec/60)+' 分钟 · 辅助 '+state.assistedRuns+' 局 · 仅本机',16,bottom+46,w-32,12,DECK.muted);
    if(h>=428)hitButton(d,12,h-51,w-24,44,'返回逆火收藏',close);
  }

  draw(
    ctx: Ctx,
    addHit: AddHit,
    close: () => void,
    grantCrystals: GrantCrystals,
  ): void {
    const state = readCareer();
    const bg = ctx.createLinearGradient(8, 10, 390, 620);
    bg.addColorStop(0, '#222848');
    bg.addColorStop(0.5, '#131932');
    bg.addColorStop(1, '#0f142b');
    box(ctx, 8, 10, BOARD_WIDTH - 16, BOARD_HEIGHT - 20, bg, '#46588c', 20);
    box(ctx, 22, 26, 5, 20, '#ffdf6b', undefined, 2);
    label(ctx, '生涯与挑战成就', 36, 36, 19, '#ffffff', 'left', 240);
    label(ctx, `${state.unlockedAchievements.length}/${CAREER_ACHIEVEMENTS.length}`, 328, 36, 13, '#ffdf6b', 'right', 60);
    action(ctx, addHit, 340, 20, 38, 32, '×', close, '#313956', '#ffffff', 19);

    const unclaimed = this.getUnclaimedCount();
    action(
      ctx,
      addHit,
      20,
      62,
      174,
      32,
      unclaimed > 0 ? `挑战成就 (${unclaimed}可领)` : '挑战成就',
      () => { this.tab = 'achievements'; this.page = 0; },
      this.tab === 'achievements' ? '#ffdf6b' : '#212a4b',
      this.tab === 'achievements' ? '#101426' : '#c8d6f6',
      12.5,
    );
    action(
      ctx,
      addHit,
      206,
      62,
      174,
      32,
      '个人生涯统计',
      () => { this.tab = 'stats'; this.page = 0; },
      this.tab === 'stats' ? '#58f8e0' : '#212a4b',
      this.tab === 'stats' ? '#101426' : '#c8d6f6',
      12.5,
    );

    if (this.tab === 'achievements') {
      this.drawAchievements(ctx, state, addHit, grantCrystals);
    } else {
      this.drawStats(ctx, state);
    }
  }

  private drawAchievements(
    ctx: Ctx,
    state: CareerState,
    addHit: AddHit,
    grantCrystals: GrantCrystals,
  ): void {
    const sorted = [...CAREER_ACHIEVEMENTS].sort((a, b) => {
      const aClaimable = state.unlockedAchievements.includes(a.id) && !state.claimedAchievements.includes(a.id) ? 2 : state.unlockedAchievements.includes(a.id) ? 1 : 0;
      const bClaimable = state.unlockedAchievements.includes(b.id) && !state.claimedAchievements.includes(b.id) ? 2 : state.unlockedAchievements.includes(b.id) ? 1 : 0;
      return bClaimable - aClaimable;
    });

    const perPage = 5;
    const totalPages = Math.max(1, Math.ceil(sorted.length / perPage));
    const page = Math.max(0, Math.min(this.page, totalPages - 1));
    this.page = page;
    const slice = sorted.slice(page * perPage, page * perPage + perPage);

    let y = 106;
    for (const ach of slice) {
      const unlocked = state.unlockedAchievements.includes(ach.id);
      const claimed = state.claimedAchievements.includes(ach.id);
      const hiddenLocked = Boolean(ach.hidden && !unlocked);
      const border = unlocked && !claimed ? '#c4ff28' : unlocked ? '#58f8e0' : '#313f68';
      box(ctx, 20, y, 360, 84, unlocked ? '#1b2b46' : '#161e38', border, 11);

      label(ctx, hiddenLocked ? '??? 隐藏成就' : ach.name, 32, y + 22, 14, unlocked ? '#ffffff' : '#b7c7ea', 'left', 210);
      label(ctx, ach.tag, 252, y + 22, 10.5, '#9ab4e8', 'right', 46);
      label(ctx, hiddenLocked ? '在逆火协议中探索特殊通关条件解锁' : ach.desc, 32, y + 50, 11.5, '#ccd9f6', 'left', 236);

      if (unlocked && !claimed) {
        action(ctx, addHit, 276, y + 24, 94, 36, `领 +${ach.crystals} 晶核`, () => {
          this.claimAchievement(ach.id, grantCrystals);
        }, '#c4ff28', '#101426', 11.5);
      } else if (claimed) {
        label(ctx, '已领取', 366, y + 42, 12, '#58f8e0', 'right', 70);
      } else {
        label(ctx, `+${ach.crystals} 晶核`, 366, y + 42, 12, '#ffdf6b', 'right', 70);
      }
      y += 92;
    }

    if (this.claimNote && this.claimNote.until>Date.now())
      label(ctx,this.claimNote.text,BOARD_WIDTH/2,572,11.5,'#84f5d7','center',335);
    const py = BOARD_HEIGHT - 54;
    action(ctx, addHit, 22, py, 94, 32, '‹ 上一页', page > 0 ? () => { this.page = page - 1; } : null, '#243054', '#ffffff', 12);
    label(ctx, `${page + 1} / ${totalPages}`, BOARD_WIDTH / 2, py + 16, 12.5, '#b8c9ec', 'center');
    action(ctx, addHit, BOARD_WIDTH - 116, py, 94, 32, '下一页 ›', page < totalPages - 1 ? () => { this.page = page + 1; } : null, '#243054', '#ffffff', 12);
  }

  private drawStats(ctx: Ctx, state: CareerState): void {
    const winRate = state.protocolRuns > 0 ? Math.round((state.protocolClears / state.protocolRuns) * 100) : 0;
    const summaryCards = [
      ['总对局', String(state.totalRuns), '#8ef6ff'],
      ['逆火通关', `${state.protocolClears} (${winRate}%)`, '#c4ff28'],
      ['最高热力', `${state.bestHeat} 热`, '#ff8362'],
      ['最高连击', `${state.maxCombo}`, '#ffdf6b'],
    ] as const;

    summaryCards.forEach(([k, v, color], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 20 + col * 184;
      const y = 108 + row * 72;
      box(ctx, x, y, 176, 62, '#182240', '#334472', 11);
      label(ctx, k, x + 14, y + 20, 11.5, '#a8bce6', 'left', 140);
      label(ctx, v, x + 14, y + 44, 16, color, 'left', 150);
    });

    // Top Hero / Weapon / Core
    const topEntry = <K extends string>(counts: Partial<Record<K, number>>): [K, number] | null => {
      let best: [K, number] | null = null;
      for (const [k, v] of Object.entries(counts) as Array<[K, number]>) {
        if (v > 0 && (!best || v > best[1])) best = [k, v];
      }
      return best;
    };

    const topHero = topEntry(state.heroRuns);
    const topWeapon = topEntry(state.weaponRuns);
    const topCore = topEntry(state.coreRuns);

    box(ctx, 20, 260, 360, 126, '#182240', '#334472', 12);
    label(ctx, '常用出战偏好', 32, 280, 13.5, '#ffffff', 'left', 200);
    label(ctx, `最常使用英雄：${topHero ? `${HERO_DEFS[topHero[0]].name} (${topHero[1]} 局 / ${state.heroWins[topHero[0]] ?? 0} 胜)` : '暂无记录'}`, 32, 308, 12, '#d2e2ff', 'left', 336);
    label(ctx, `最常使用武器：${topWeapon ? `${EQUIP_DEFS[topWeapon[0]].name} (${topWeapon[1]} 局 / ${state.weaponWins[topWeapon[0]] ?? 0} 胜)` : '暂无记录'}`, 32, 334, 12, '#d2e2ff', 'left', 336);
    label(ctx, `最常使用核心：${topCore ? `${STARTER_CORES[topCore[0]].name} (${topCore[1]} 局 / ${state.coreWins[topCore[0]] ?? 0} 胜)` : '暂无记录'}`, 32, 360, 12, '#d2e2ff', 'left', 336);

    // Synergy discovery & defeat causes
    box(ctx, 20, 398, 360, 118, '#182240', '#334472', 12);
    label(ctx, `遗物共鸣图鉴收集：${state.discoveredSynergies.length} / ${RELIC_SYNERGIES.length}`, 32, 420, 13, '#ffdf6b', 'left', 336);
    const reasonMap: Record<string, string> = {
      boss_enrage: '首领狂暴',
      boss_breach: '首领撞击',
      health_depleted: '防线失守',
      manual_settle: '主动结算',
    };
    const topDefeat = topEntry(state.defeatCauses);
    label(ctx, `主要失败原因：${topDefeat ? `${reasonMap[topDefeat[0]] ?? topDefeat[0]} (${topDefeat[1]} 次)` : '暂无记录'}`, 32, 450, 12, '#ffb0a0', 'left', 336);
    const mins = Math.floor(state.totalPlaySec / 60);
    label(ctx, `累计战斗时长：${mins} 分钟  ·  辅助局：${state.assistedRuns} 局`, 32, 480, 11.5, '#a8bce6', 'left', 336);

    label(ctx, '所有统计仅保存在本机，不上传任何隐私数据', BOARD_WIDTH / 2, 558, 11.5, '#8fa6d4', 'center', 340);
  }
}

export const wxCareer = new WxCareerManager();
