import { body,compactDeck,cssDeck,deckFrame,DECK,fit,hitButton,panel,shotDock,text as deckText } from './wxPanelKit';
import { AdaptiveRank, AdaptiveShop, drawHub, drawMode, drawReplace, drawSoundDeck, hubMode, hubGeometry, type HubMode } from './wxAdaptiveMenus';
import {drawStarterStage,drawZenReport} from './wxStageMenus';
import type { WxPlaythrough } from './wxPlaythrough';
import type { LobbyMusicState } from './wxLobbyPolish';
import { aimBearing, visibleWave } from './wxRunDisplay';
import { COHESION, privateSampleActive } from './cohesionPolicy';
import { buttonKey } from './wxGuestPress';
import { sheetSurface, icon, segments, keycap, surface } from './wxChrome';
import { MenuMotion, skyline } from './wxSkyline';
import type { WxMilestones } from './wxMilestones';
import { sealResult } from './firstRun';
import { FirstRunView } from './wxFirstRun';
import { coreCopy, eventCopy } from './wxCardHints';
import { WxBuildShelf } from './wxBuildShelf';
import { coachSheet } from './wxCoachFrame';
import { drawPause, pauseHeight, type PausePrompt } from './wxPause';
import { coreLight } from '../render/overdriveArt';
const impactText: Record<string,string> = {
  thunder_core:'从主球击中处放电，最多连跳 3 次',
  fusion_core:'在主球击中处引爆，炸开周围一圈',
  phantom_core:'重击主球打中的敌人，先导球增加穿透',
};
import { isWeeklyConfig } from './wxWeekly';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  type BossEventId,
  type CircuitSlotIndex,
  type EquipId,
  type GameMode,
  type GameSnapshot,
  type HeroId,
  type MetaState,
  type PerkId,
  type StarterCoreId,
  type SynergyId,
  type WeaponRemodelId,
} from '../game/types';
import {
  ABYSS_POWERS,
  PERK_DEFS,
  SCHOOL_LABELS,
  STARTER_CORES,
  SYNERGY_DEFS,
} from '../game/perks';
import {
  coreAdvice,
  recommendEvent,
  recommendPerk,
  recommendRemodel,
} from '../game/recommend';
import {
  TUTORIAL_ITEMS,
  type TutorialItemId,
} from '../game/tutorial';
import { drawEmblem } from '../render/emblems';
import {
  createTutorialSampleTile,
  drawTileArtwork,
  traceRoundedRect,
} from '../render/tileArt';
import {
  PERK_TEXT,
  REMODEL_TEXT,
} from '../ui/choiceText';
import { drawHeroPortrait } from '../render/heroArt';
import type { WxRewardedAdManager } from './wxAd';
import { wxCollection } from './wxCollection';
import { wxCareer } from './wxCareer';
import { OATHS, TRAPS, WX_TRIAL, type ProtocolConfig } from '../game/protocol';
import { WX_SIEGE,siegeFloor,siegeLinkLive } from '../game/protocolSiege';
import { HeroHud } from './wxHeroHud';
import { BoardInspector, drawProtocolTutorialBanner } from './wxInspect';
import { UnifiedCodexView, type CodexCategory } from './wxCodex';
import { ProtocolTutorialManager } from '../game/protocolTutorial';
import { getPerkSynergyHint } from '../game/mechanics';
import { action, box, label, ProtocolSetup, ShotStudio, drawNodes, drawSiegeLinks, drawProtocolInfo, drawTurnReview, drawProtocolChoices, drawResponsiveProtocolChoices, drawResponsiveReview, type AddHit } from './wxViews';
import type { LocalRankEntry, RankedMode } from './wxRank';
import type { ScreenRect, WxPlayerProfile } from './wxProfile';
import type { Tile } from '../game/types';
import { isSolidTile } from '../game/board';

export interface WxHudCallbacks {
  onPark?:()=>boolean;
  onOpenDrill?: (route:'zen'|'crisis')=>void;
  canTryLastVolley?:()=>boolean;
  onTryLastVolley?:()=>void;
  milestones?: WxMilestones;
  bridge?:WxPlaythrough;
  getTiles?: () => readonly Tile[];
  getBalls?: () => readonly Readonly<import('../game/types').Ball>[];
  trialStats?: import('./wxTrialStats').WxTrialStats;

  onTryLockedProtocol?: (seed?:number) => boolean;
  onStartProtocol: (config: ProtocolConfig) => boolean;
  onChooseProtocol: (id: string) => void;
  bgmMuted?: () => boolean;
  musicState?:()=>LobbyMusicState;
  soundtrackTitle?:()=>string|null;
  onActivateSound?:()=>void;
  onSoundUnavailable?:()=>void;
  heldPress?:()=>{x:number;y:number}|null;
  printZenInk?: (ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,full?:boolean)=>boolean;
  zenInkSheet?: ()=>{count:number;truncated:boolean};
  toggleBgm?: () => void;
  adManager: WxRewardedAdManager;
  runId: () => string;
  getBestHeat: (core?: StarterCoreId) => number | null;
  reduced: () => boolean;
  toggleEffects: () => void;
  reduceFlashes: () => boolean;
  toggleFlashes: () => void;
  canAdvertise: (placement: 'revive_shield' | 'double_coins') => boolean;
  onAdvertise: (placement: 'revive_shield' | 'double_coins') => void;
  onStartMode: (mode: GameMode, crisisTier: number) => void;
  onSelectStarter: (id: StarterCoreId) => void;
  onSelectPerk: (id: PerkId) => void;
  onRerollPerks: () => void;
  onSelectRemodel: (id: WeaponRemodelId) => void;
  onSelectBossEvent: (id: BossEventId) => void;
  onContinueEndless: () => void;
  onSettleVictory: () => void;
  onSettleRun: () => void;
  onReturnMenu: () => void;
  onToggleMute: () => void;
  onToggleFastForward: () => void;
  onQuickFinish: () => void;
  onRecall: () => void;
  onOverdrive: () => void;
  onSetCircuitSlot: (slotIndex: CircuitSlotIndex, perkId: PerkId | null) => boolean;
  onSelectHero: (id: HeroId) => boolean;
  onUpgradeHero: (id: HeroId) => boolean;
  onEquipItem: (id: EquipId) => boolean;
  onUpgradeEquip: (id: EquipId) => boolean;
  onWatchAdReroll?: () => void;
  isRewardedAdAvailable?: () => boolean;
  getLocalRanks: (mode: RankedMode | 'assisted') => LocalRankEntry[];
  hasFriendRankSupport: () => boolean;
  requestFriendRank: (mode: RankedMode, width: number, height: number) => HTMLCanvasElement | null;
  getFriendRankCanvas: () => HTMLCanvasElement | null;
  wechat?:{status:()=>import('./wxSocial').SocialView; login:()=>void; settings:()=>void;
    display:(mode:RankedMode,width:number,height:number,sync:boolean)=>void;
    canSync:(mode:RankedMode)=>boolean; canvas:()=>HTMLCanvasElement|null;close:()=>void};
  getMetaState: () => MetaState;
  getAffinityPerks: () => PerkId[];
  getPlayerProfile: () => WxPlayerProfile;
  getPlayerAvatarImage: () => HTMLImageElement | null;
  syncAuthButtonRect: (rect: ScreenRect | null) => void;
  onShareScore?: (snapshot: GameSnapshot) => void;
}

export interface WxHudLayout {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  paintX?: number;
  paintY?: number;
  safeTop: number;
  safeBottom: number;
  menuBottom: number;
}

interface HitBox {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
  lesson?: string;
}

const FONT_UI = 'sans-serif';
const INK_BORDER = '#0b0e1c';
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu;

function cleanText(text: string): string {
  return text.replace(EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim();
}

function romanTier(tier: number): string {
  return ['I', 'II', 'III', 'IV', 'V'][Math.max(0, Math.min(4, tier - 1))] ?? 'I';
}

function formatNum(n: number): string {
  const v = Math.max(0, Math.floor(n));
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (v >= 100_000) return `${(v / 10_000).toFixed(1).replace(/\.0$/, '')}万`;
  return String(v);
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2,
): number {
  let line = '';
  let drawn = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      drawn++;
      if (drawn >= maxLines) {
        ctx.fillText(
          line.slice(0, Math.max(1, line.length - 1)) + '…',
          x,
          y + (drawn - 1) * lineHeight,
        );
        return drawn;
      }
      ctx.fillText(line, x, y + (drawn - 1) * lineHeight);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) {
    drawn++;
    ctx.fillText(line, x, y + (drawn - 1) * lineHeight);
  }
  return drawn;
}

// When a detailed card wraps, keep the amount with its unit and prefer the
// break between effects. Do not silently truncate the end of a trade-off.
function drawChoiceCopy(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,width:number) {
  if (ctx.measureText(text).width<=width) { ctx.fillText(text,x,y,width); return; }
  let cut=Math.ceil(text.length/2), cost=Infinity;
  for(let n=Math.max(1,Math.floor(text.length*.27));n<=text.length*.73;n++) {
    const left=text.slice(0,n), right=text.slice(n);
    if (/^[，。；：…、%）】]/.test(right) || /[（【+×·-]$/.test(left) ||
        (/\d$/.test(left) && /^[\d.×%次点颗层波秒]/.test(right))) continue;
    const size=Math.max(ctx.measureText(left).width,ctx.measureText(right).width);
    const score=size+Math.max(0,size-width)*3-(/[。；，：]$/.test(left)?28:0);
    if (score<cost) {cut=n;cost=score;}
  }
  ctx.fillText(text.slice(0,cut).trim(),x,y,width);
  ctx.fillText(text.slice(cut).trim(),x,y+19,width);
}

function fitSingleLineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (!text || ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  const ellW = ctx.measureText(ellipsis).width;
  let out = '';
  for (const ch of Array.from(text)) {
    if (ctx.measureText(out + ch).width + ellW > maxWidth) break;
    out += ch;
  }
  return out ? `${out}${ellipsis}` : ellipsis;
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  fill: string,
  textColor = '#ffffff',
  border = INK_BORDER,
  fontSize = 13,
  radius = 11,
): void {
  ctx.save();
  keycap(ctx,x,y,w,h,fill,border===INK_BORDER?'#43547a':border,radius,textColor===INK_BORDER);
  if (label) {
    ctx.fillStyle = textColor;
    ctx.font = `800 ${fontSize}px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
  }
  ctx.restore();
}

/** Pure Canvas 2D UI overlay for WeChat Minigame (full-screen responsive, zero DOM). */
export class WxCanvasHud {
  private readonly callbacks: WxHudCallbacks;
  private hitBoxes: HitBox[] = [];
  // The boss clock is retired only when the engine settles the volley. Use
  // a real destruction event, not an empty board or a missing countdown.
  private bossDefeat: { runId: string; wave: number } | null = null;
  markBossDefeat(wave: number): void {
    this.bossDefeat = { runId: this.callbacks.runId(), wave };
  }
  private selectedTier = 1;
  get preferredCrisis(){return this.selectedTier;}
  readonly hero = new HeroHud();
  readonly inspector = new BoardInspector();
  readonly tutorial = new ProtocolTutorialManager();
  readonly coach = new FirstRunView();
  private recovering = false;
  private pausePrompt:PausePrompt = null;
  private bookOrigin:'none'|'pause'|'nodes'|'mode'|'settings'|'milestones'='none';
  private guideParent:'build'|'codex'|null=null;
  private readonly shelf=new WxBuildShelf();
  private get bookBack() {
    return this.bookOrigin==='pause'?'返回暂停页':this.bookOrigin==='nodes'?'返回机关':this.bookOrigin==='mode'?'返回模式':this.bookOrigin==='settings'?'返回设置':this.bookOrigin==='milestones'?'返回挑战纪念':'返回战斗';
  }
  private closeBook() {
    if (this.overlay==='guide' && this.guideParent) {
      this.overlay=this.guideParent;
      this.guideParent=null;
      return;
    }
    if (this.shelf.visible) { this.shelf.dismiss(); return; }
    this.overlay = this.bookOrigin;
    this.bookOrigin='none';
  }
  private seenProtocol() {
    return this.tutorial.isDisabled() || this.tutorial.getSeenCount()>0 ||
      this.callbacks.getBestHeat()!==null || this.callbacks.getLocalRanks('protocol').length>0;
  }
  coachButtonAt(x:number,y:number) {
    for (let i=this.hitBoxes.length-1;i>=0;i--) {
      const b=this.hitBoxes[i]!;
      if (x>=b.x && y>=b.y && x<=b.x+b.w && y<=b.y+b.h) return b.lesson ?? null;
    }
    return null;
  }
  private readonly guide = new UnifiedCodexView();
  private setup = new ProtocolSetup();
  private studio = new ShotStudio();
  private setupReturn:'none'|'collection'|'mode'='none';
  private forceSetup=false;
  private readonly shop=new AdaptiveShop();
  private readonly rankDeck=new AdaptiveRank();
  private readonly motion=new MenuMotion();
  private parked=false;
  private modeDetail:HubMode='crisis';
  private modeNotice='';
  private starterDetail:StarterCoreId|null=null;
  private proposal:{back:'none'|'mode'|'protocol';start:()=>boolean}|null=null;
  get onHub(){return this.parked;}
  get browsingCollection(){
    return this.overlay==='workshop'||this.overlay==='studio'||this.overlay==='collection'||
      this.overlay==='career'||this.overlay==='milestones';
  }
  confirmFreshStart(start:()=>boolean){
    if(!this.parked)return start();
    const back=this.overlay==='mode'||this.overlay==='protocol'?this.overlay:'none';
    this.proposal={back,start};
    this.overlay='replace';
    return false;
  }
  private openModeBook(from:'mode'|'settings'){
    this.bookOrigin=from;this.buildTab='monsters';this.codexPage=0;this.overlay='codex';
  }
  private openModeBookFromMarks(){this.bookOrigin='milestones';this.buildTab='monsters';this.codexPage=0;this.overlay='codex';}
  private playHub(kind:HubMode,s:GameSnapshot){
    if(this.parked&&kind===hubMode(s)){this.parked=false;this.recovering=false;this.overlay='none';return;}
    if(kind==='protocol'){
      if(!COHESION){
        if(s.protocolUnlocked||WX_TRIAL)this.showSetup();
        else this.lockedUntil=Date.now()+2200;
        return;
      }
      if(!s.protocolUnlocked){
        // The card and its padlock open the same disclosure. Only its explicit
        // trial button can start the isolated run, never a tap on the lock.
        if(this.overlay!=='mode'){
          this.modeDetail=kind;this.modeNotice='';this.overlay='mode';
        }else if(!this.parked&&!this.callbacks.onTryLockedProtocol?.()){
          this.modeNotice='试玩暂时无法开始，请返回大厅重试。';
        }
        return;
      }
      this.showSetup(undefined,this.overlay==='mode'?'mode':'none',this.overlay==='mode');
      return;
    }
    this.confirmFreshStart(()=>{this.callbacks.onStartMode(kind==='crisis'?'roguelite':'zen',kind==='crisis'?this.selectedTier:1);return true;});
  }
  private setupStart(cfg:ProtocolConfig,s:GameSnapshot){
    const deferred=this.parked;
    return this.confirmFreshStart(()=>{
      const ok=this.callbacks.onStartProtocol({...cfg, practice:Boolean(cfg.practice||(WX_TRIAL&&!s.protocolUnlocked))});
      if(ok&&deferred&&cfg.seed==null)this.setup.remember(cfg);
      return ok;
    });
  }
  private studioReturn:'none'|'workshop'='workshop';
  private rankReturn:'none'|'milestones'='none';
  private showAssisted = false;
  private reviewPage=0;
  private lockedUntil = 0;
  private trapFlight: {at:number;mine:string;theirs:string} | null = null;
  private lastOwned = 0;
  private openStudio(meta:MetaState,returnTo:'none'|'workshop') {
    this.studioReturn=COHESION?returnTo:'workshop';
    this.studio.open(meta);
    this.overlay='studio';
  }
  private showSetup(from?: ProtocolConfig,returnTo:'none'|'collection'|'mode'='none',force=false) {
    this.setupReturn=returnTo;this.forceSetup=force;
    this.coach.openSetup();
    this.setup.open(this.callbacks.getMetaState(), from);
    this.overlay = 'protocol';
  }
  openGuide(category: CodexCategory = 'traps') {
    this.guideParent = this.overlay==='build' || this.overlay==='codex' ? this.overlay : null;
    this.guide.setCategory(category);
    this.overlay = 'guide';
  }
  resetRun() {
    this.parked=false;this.proposal=null;this.forceSetup=false;
    this.recovering=false;
    this.pausePrompt=null;
    this.bookOrigin='none';
    this.guideParent=null;
    this.shelf.dismiss();
    this.coach.resetPage();
    this.starterDetail=null;
    this.overlay = 'none';
    this.setupReturn='none';this.studioReturn='workshop';this.rankReturn='none';
    this.hero.reset();
    this.inspector.close();
    this.lastOwned = 0;
    this.trapFlight = null;
  }
  get collectionVisible() { return this.overlay==='collection'; }
  pauseOnRecovery() {
    this.recovering=true;
    this.pausePrompt=null;
    this.bookOrigin='none';
    this.guideParent=null;
    this.shelf.dismiss();
    this.inspector.close();
    this.overlay='pause';
  }

  private overlay: 'none' | 'mode' | 'settings' | 'replace' | 'protocol-lock' | 'pause' | 'workshop' | 'build' | 'codex' | 'guide' | 'career' | 'rank' | 'protocol' | 'studio' | 'nodes' | 'review' | 'ink-sheet' | 'collection' | 'milestones' = 'none';
  private buildTab: 'build' | 'monsters' | 'synergies' = 'build';
  private codexPage = 0;
  private rankSource: 'local' | 'friends' = 'local';
  private rankMode: RankedMode = 'roguelite';

  constructor(callbacks: WxHudCallbacks) {
    this.callbacks = callbacks;
  }

  isBlockingPlayfield(snapshot: GameSnapshot): boolean {
    return (
      this.parked || this.overlay !== 'none' ||
      this.inspector.isOpen ||
      (snapshot.phase !== 'AIMING' && snapshot.phase !== 'FIRING')
    );
  }

  buttonAt(x:number,y:number) {
    const key=buttonKey([...this.hitBoxes].reverse(),x,y);
    return key && this.overlay+':'+key;
  }

  /** Hit-tests against screen CSS pixel coordinates (clientX, clientY). */
  handleTapScreen(clientX: number, clientY: number): boolean {
    for (let i = this.hitBoxes.length - 1; i >= 0; i--) {
      const b = this.hitBoxes[i]!;
      if (clientX >= b.x && clientX <= b.x + b.w && clientY >= b.y && clientY <= b.y + b.h) {
        this.hitBoxes = [];
        b.action();
        return true;
      }
    }
    return false;
  }

  render(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    layout: WxHudLayout,
  ): void {
    this.hitBoxes = [];
    if (this.bossDefeat && (snapshot.wave !== this.bossDefeat.wave || snapshot.bossHpRatio !== null ||
        snapshot.bossTurnsLeft === null || snapshot.phase === 'MENU')) this.bossDefeat = null;
    this.hero.beginFrame();
    const coach=this.coach;
    coach.observe(snapshot,this.callbacks.runId(),this.recovering,mode=>mode==='protocol'?this.seenProtocol():
      this.callbacks.getLocalRanks(mode).length>0 || (mode==='zen' ? snapshot.bestZenScore>0 :
          snapshot.bestRogueliteScore>0 || snapshot.unlockedTier>1),privateSampleActive());
    const linked=!!this.callbacks.bridge?.active(snapshot)&&!coach.lesson?.review;
    const shortCards=coach.useCards(snapshot)&&!linked;
    if (this.selectedTier > snapshot.unlockedTier) {
      this.selectedTier = snapshot.unlockedTier;
    }

    const toScreenX = (lx: number): number => layout.offsetX + lx * layout.scale;
    const toScreenY = (ly: number): number => layout.offsetY + ly * layout.scale;
    const addLogicalHit = (
      x: number,
      y: number,
      w: number,
      h: number,
      action: () => void,
    ): void => {
      this.hitBoxes.push({
        x: toScreenX(x),
        y: toScreenY(y),
        w: w * layout.scale,
        h: h * layout.scale,
        action,
      });
    };
    // Match the original control *and* screen state on release. A finger held
    // through the end of a volley must not trigger the next turn's controls.
    const guarded=(area:'coach'|'screen'):AddHit=>(x,y,w,h,action)=>{
      const lesson=[area,this.overlay,this.pausePrompt,snapshot.phase,snapshot.wave,
        snapshot.finishingVolley,layout.cssWidth,layout.cssHeight,this.buildTab,this.codexPage,this.shelf.key,x,y,w,h].join(':');
      this.hitBoxes.push({x,y,w,h,action,lesson});
    };
    const addScreenHit=guarded('screen'), addGuideHit=guarded('coach');
    const addCoach:AddHit=(x,y,w,h,fn)=>addGuideHit(
      toScreenX(x),toScreenY(y),w*layout.scale,h*layout.scale,fn);
    // The lobby already guards every button. Its book/reward/replay panels
    // must behave identically when opened from a run or its result screen.
    const addHub=COHESION&&snapshot.phase!=='MENU'?addCoach:addLogicalHit;
    const referenceSheet=(draw:(hit:AddHit)=>void)=>coachSheet(ctx,layout,640,false,addScreenHit,draw);
    // A route can advance into a shop without leaving PROTOCOL_SELECT. Save it
    // through the same release-only path as the regular route card.
    const quickChoice=(draw:(hit:AddHit)=>void)=>coachSheet(ctx,layout,534,true,
      snapshot.phase==='PROTOCOL_SELECT'?addScreenHit:addGuideHit,draw);
    const choiceHeight=coach.detailsVisible && !linked?640:586;
    const fullChoice=(draw:(hit:AddHit)=>void)=>coachSheet(ctx,layout,choiceHeight,true,addScreenHit,hit=>{
      draw(hit);
      if (coach.active && !linked) coach.detailControls(ctx,hit);
    });
    let authRect: ScreenRect | null = null;
    const setLogicalAuthRect = (x: number, y: number, w: number, h: number): void => {
      authRect = {
        left: toScreenX(x),
        top: toScreenY(y),
        width: w * layout.scale,
        height: h * layout.scale,
      };
    };

    // Draw subtle ambient top/bottom deck frame outside the 400x640 playfield
    ctx.save();
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    const onHome=snapshot.phase==='MENU'||this.parked;
    const held=this.callbacks.heldPress?.();
    const still=this.callbacks.reduced()||this.callbacks.reduceFlashes();
    const motion=this.motion.sample(Date.now(),(onHome?'home':snapshot.phase)+this.overlay,
      still,held?.x,layout.cssWidth);
    const sceneDeck=(draw:Parameters<typeof cssDeck>[3],topRoom=0)=>
      cssDeck(ctx,layout,addScreenHit,draw,topRoom,onHome&&this.overlay==='none'?1:motion.enter);
    if (onHome) {
      if (snapshot.phase==='MENU'&&(this.overlay === 'pause' || this.overlay === 'build')) {
        this.overlay = 'none';
      }
      const frame=deckFrame(layout);
      skyline(ctx,layout.cssWidth,layout.cssHeight,frame.y+hubGeometry(frame.w,frame.h).first,motion,this.overlay!=='none');
    } else {
      const needsBackdrop =
        this.overlay !== 'none' ||
        (snapshot.phase !== 'AIMING' && snapshot.phase !== 'FIRING');
      if (needsBackdrop) {
        ctx.fillStyle = 'rgba(7, 10, 22, 0.84)';
        ctx.fillRect(0, 0, layout.cssWidth, layout.cssHeight);
      }
    }
    ctx.restore();

    if(onHome&&(this.overlay==='none'||this.overlay==='mode'||this.overlay==='settings'||this.overlay==='replace')){
      const close=()=>{this.overlay='none';};
      sceneDeck(d=>{
        switch(this.overlay){
          case 'mode':drawMode(d,{kind:this.modeDetail,s:snapshot,tier:this.selectedTier,notice:this.modeNotice,
             parked:this.parked&&this.modeDetail===hubMode(snapshot),sampleBlocked:this.parked,close,play:()=>this.playHub(this.modeDetail,snapshot),
             select:n=>{if(n>snapshot.unlockedTier)this.modeNotice='先通过危机 '+romanTier(n-1)+' 解锁';else{this.selectedTier=n;this.modeNotice='';}},
             setup:()=>this.showSetup(undefined,'mode',true),book:()=>this.openModeBook('mode'),
             drill:this.callbacks.onOpenDrill});break;
          case 'settings':{
            const state=this.callbacks.musicState?.(),pref=!(this.callbacks.bgmMuted?.()??false);
            const missing=pref&&!snapshot.muted&&state==='blocked';
            drawSoundDeck(d,{muted:snapshot.muted,bgm:pref,
             notice:state==='unavailable'?'当前设备暂时无法播放配乐。':
               state==='starting'?'正在准备背景音乐…':
               this.callbacks.soundtrackTitle?.()?'正在播放：'+this.callbacks.soundtrackTitle():'',
             trySound:missing?this.callbacks.onActivateSound:undefined,
             reduced:this.callbacks.reduced(),weak:this.callbacks.reduceFlashes(),close,
             master:this.callbacks.onToggleMute,music:()=>this.callbacks.toggleBgm?.(),effects:this.callbacks.toggleEffects,
             flashes:this.callbacks.toggleFlashes,book:()=>this.openModeBook('settings'),
             wechat:this.callbacks.wechat?.status().login?{
               state:this.callbacks.wechat.status().session,connect:this.callbacks.wechat.login,
             }:undefined});
            break;
          }
          case 'replace':{
            const cancel=()=>{this.overlay=this.proposal?.back??'none';this.proposal=null;};
            drawReplace(d,cancel,()=>{
              const p=this.proposal;if(!p)return;
              this.proposal=null;this.overlay=p.back; p.start();
            });
            break;
          }
          default:{
            const rtc=this.callbacks.wechat, frame=deckFrame(layout);
            const play=(kind:HubMode)=>this.playHub(kind,snapshot);
            drawHub(d,{snapshot,tier:this.selectedTier,parked:this.parked,meta:this.callbacks.getMetaState(),motion,
              session:rtc?.status().session, login:()=>rtc?.login(),
              profile:this.callbacks.getPlayerProfile(), avatar:this.callbacks.getPlayerAvatarImage(),
              nativeLogin:(x,y,width,height)=>{authRect={left:frame.x+x,top:frame.y+y,width,height};},
              bestHeat:this.callbacks.getBestHeat(),lockedNotice:Date.now()<this.lockedUntil,
              play, details:kind=>{
                if(!COHESION&&kind!=='crisis'){play(kind);return;}
                this.modeDetail=kind;this.modeNotice='';this.overlay='mode';
              },
              utility:key=>{
                if(key==='rank'||key==='friends'){
                  this.openRank(this.parked?(snapshot.protocol?'protocol':snapshot.mode):'roguelite');
                  if(key==='friends')this.rankSource='friends';
                }else if(key==='codex'){
                  this.bookOrigin='none';this.buildTab='monsters';this.codexPage=0;this.overlay='codex';
                }else {if(key==='workshop')this.shop.open();this.overlay=key;}
              }});
          }
        }
      });
    } else {
      // Draw logical-space (400x640) choice & overlay modals
      ctx.save();
      ctx.setTransform(
        layout.scale * layout.dpr,
        0,
        0,
        layout.scale * layout.dpr,
        layout.offsetX * layout.dpr,
        layout.offsetY * layout.dpr,
      );

      if(this.overlay==='workshop'){
        sceneDeck(d=>this.shop.draw(d,{
          meta:this.callbacks.getMetaState(),reduced:still,time:motion.time,parked:this.parked,close:()=>{this.overlay='none';},
          studio:()=>this.openStudio(this.callbacks.getMetaState(),'workshop'),demo:m=>this.openStudio(m,'workshop'),
          buyHero:this.callbacks.onUpgradeHero,pickHero:this.callbacks.onSelectHero,
          buyEquip:this.callbacks.onUpgradeEquip,pickEquip:this.callbacks.onEquipItem,
        }));
      } else if(COHESION&&this.overlay==='rank'){
        const rtc=this.callbacks.wechat;
        sceneDeck(d=>this.rankDeck.draw(d,{
          mode:this.showAssisted&&this.rankSource==='local'?'assisted':this.rankMode,source:this.rankSource,
          close:()=>{rtc?.close();this.overlay=this.rankReturn;this.rankReturn='none';},
          setSource:source=>{
             if(source===this.rankSource)return;
             rtc?.close();this.rankSource=source;
             if(source==='friends'){this.showAssisted=false;if(!rtc&&this.callbacks.hasFriendRankSupport())this.callbacks.requestFriendRank(this.rankMode,680,780);}
          },
          setMode:mode=>{
            this.showAssisted=mode==='assisted';if(mode!=='assisted'&&mode!==this.rankMode){
              rtc?.close();this.rankMode=mode;
              if(!rtc&&this.rankSource==='friends'&&this.callbacks.hasFriendRankSupport())this.callbacks.requestFriendRank(mode,680,780);
            }
          },
          entries:this.callbacks.getLocalRanks,friend:rtc?.canvas()??(this.callbacks.hasFriendRankSupport()?this.callbacks.getFriendRankCanvas():null),
          social:rtc&&{view:rtc.status(),canSync:rtc.canSync(this.rankMode),settings:rtc.settings,
            display:(w,h,sync)=>rtc.display(this.rankMode,w,h,sync)},
        }));
      } else if (this.overlay === 'collection' && COHESION) {
        sceneDeck(outer=>compactDeck(outer,540,d=>wxCollection.drawResponsive(
          d,()=>{this.overlay='none';},this.callbacks.adManager,this.callbacks.getMetaState().selectedHero,still,
          ()=>{this.overlay='career';},wxCareer.getUnclaimedCount(),
          this.callbacks.milestones?()=>{this.overlay='milestones';}:undefined,
          snapshot.protocolUnlocked?()=>this.showSetup(snapshot.protocol?.config,'collection',true):undefined,motion.time,
        )));
      } else if (this.overlay === 'collection') {
        wxCollection.drawCollection(
          ctx,
          addHub,
          () => { this.overlay = 'none'; },
          this.callbacks.adManager,
          snapshot.heroId,
          this.callbacks.reduced(),
          () => { this.overlay = 'career'; },
          wxCareer.getUnclaimedCount(),
          this.callbacks.milestones ? () => {this.overlay='milestones';} : undefined,
          COHESION&&snapshot.protocolUnlocked ? ()=>this.showSetup(snapshot.protocol?.config,'collection') : undefined,
        );
      } else if (this.overlay==='milestones' && this.callbacks.milestones) {
        if(COHESION)sceneDeck(d=>this.callbacks.milestones!.drawResponsive(d,()=>{this.overlay='collection';},
          ()=>{this.shop.open();this.overlay='workshop';},()=>this.openModeBookFromMarks(),()=>this.openRank('roguelite','milestones')));
        else this.callbacks.milestones.draw(ctx,addHub,()=>{this.overlay='collection';},
          ()=>{this.overlay='workshop';},
          ()=>{this.buildTab='monsters';this.codexPage=0;this.overlay='codex';},
          ()=>this.openRank('roguelite','milestones'));
      } else if (this.overlay === 'career') {
        if(COHESION)sceneDeck(outer=>compactDeck(outer,600,d=>wxCareer.drawResponsive(d,()=>{this.overlay='collection';},
          (amount,id)=>wxCollection.grantCareerCrystals(id,amount))));
        else wxCareer.draw(
          ctx,
          addHub,
          () => { this.overlay = 'collection'; },
          (amount,id) => COHESION?wxCollection.grantCareerCrystals(id,amount):wxCollection.grantBonusCrystals(amount),
        );
      } else if (this.overlay === 'protocol-lock') {
        referenceSheet(hit=>{
          sheetSurface(ctx,18,142,364,321,DECK.orange);
          icon(ctx,'lock',58,179,24,DECK.orange);
          label(ctx,'逆火协议尚未解锁',200,180,24,'#ffd6b7','center',326);
          label(ctx,'正式挑战：击败危机 V 第 15 波首领',200,228,16,'#e8eeff','center',326);
          label(ctx,WX_SIEGE?'可先体验破阵进阶，第三波起新布阵':'可先体验原版「初燃」协议',200,266,16,'#c3d8ed','center',326);
          label(ctx,'不计榜、不领奖，退出不保留试玩进度',200,293,13,'#adbad8','center',326);
          action(ctx,hit,39,317,322,58,'随机再练 · 不计榜',()=>this.callbacks.onTryLockedProtocol?.(),
            '#c4ff17',INK_BORDER,18);
          action(ctx,hit,39,386,322,52,'返回试玩战报',()=>{this.overlay='none';},
            '#273452','#d7e6ff',16);
        });
      } else if (this.overlay === 'protocol') {
        const close=()=>{this.overlay=this.setupReturn;this.setupReturn='none';};
        const start=(cfg:ProtocolConfig)=>this.setupStart(cfg,snapshot);
        const quick=this.setup.unchangedZeroHeat;
        if (snapshot.protocolUnlocked && quick && !this.forceSetup && !coach.customSetup && coach.newProtocol && !this.seenProtocol()) {
          coachSheet(ctx,layout,640,false,addGuideHit,hit=>
            coach.intro(ctx,hit,quick.hero,quick.weapon,()=>this.setup.commit(start),close,
              this.callbacks.reduced()||this.callbacks.reduceFlashes()));
        } else if(COHESION) sceneDeck(d=>this.setup.drawResponsive(d,this.callbacks.getBestHeat(),close,start,this.callbacks.reduced()));
        else this.setup.draw(ctx, addHub, this.callbacks.getBestHeat(), close, start, this.callbacks.reduced());
      } else if (this.overlay === 'studio') {
        this.studio.draw(ctx,addHub,()=>{
          this.overlay=this.studioReturn;this.studioReturn='workshop';
        },this.callbacks.reduced(),this.callbacks.toggleEffects,this.studioReturn==='workshop'?'返回工坊':'返回大厅');
      } else if (COHESION&&this.overlay==='ink-sheet'&&snapshot.phase==='GAME_OVER'&&
          snapshot.mode==='zen'&&!snapshot.protocol) {
        coachSheet(ctx,layout,548,false,addGuideHit,hit=>this.drawInkSheet(ctx,hit));
      } else if (this.overlay === 'review' && snapshot.protocol) {
        const p=snapshot.protocol;
        const finishReview=()=>{this.overlay='none';};
        const sameSeed=()=>!snapshot.protocolUnlocked&&p.config.practice&&this.callbacks.onTryLockedProtocol
          ? this.callbacks.onTryLockedProtocol(p.seed)
          : this.callbacks.onStartProtocol({...p.config,seed:p.seed,practice:true});
        if(COHESION)sceneDeck(d=>drawResponsiveReview(d,snapshot,finishReview,sameSeed,this.reviewPage,page=>{this.reviewPage=page;}));
        else drawTurnReview(ctx,snapshot,addLogicalHit,finishReview,sameSeed);
      } else if (this.overlay === 'guide') {
        referenceSheet(hit=>this.guide.draw(
          ctx, snapshot, hit,
          () => this.closeBook(),
          () => {
            this.guideParent=null;
            this.shelf.dismiss();
            this.buildTab = 'monsters';
            this.codexPage = 0;
            this.overlay = 'codex';
          },
        ));
      } else if (this.overlay === 'nodes' && snapshot.protocol) {
        referenceSheet(hit=>drawProtocolInfo(ctx,snapshot,hit,()=>{this.overlay='none';},()=>{
          this.bookOrigin='nodes';
          this.openGuide('traps');
        }));
      } else if (snapshot.phase === 'MENU') {
        if (this.overlay === 'rank') {
          this.drawRankModal(ctx, addHub, setLogicalAuthRect);
        } else if (this.overlay === 'codex') {
          referenceSheet(hit=>this.drawBuildModal(ctx, snapshot, hit));
        }
      } else {
        if (this.overlay === 'none' && (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING')) {
          drawNodes(ctx,snapshot,this.callbacks.reduced()||this.callbacks.reduceFlashes());
          if(snapshot.protocol?.siege)drawSiegeLinks(ctx,snapshot,this.callbacks.getTiles?.()??[]);
        }
        if (this.overlay === 'none' && snapshot.phase === 'AIMING' && this.inspector.isOpen) {
          this.inspector.draw(ctx, addCoach, () => this.openGuide(snapshot.protocol ? 'traps' : 'bosses'));
        }
        if (this.overlay === 'rank') {
          this.drawRankModal(ctx, addHub, setLogicalAuthRect);
        } else if (this.overlay === 'pause') {
          const height=pauseHeight(snapshot)+(this.callbacks.trialStats ? 48 : 0);
          coachSheet(ctx,layout,height,false,addGuideHit,hit=>this.drawPauseModal(ctx,snapshot,hit));
        } else if (this.overlay === 'build' || this.overlay === 'codex') {
          referenceSheet(hit=>this.drawBuildModal(ctx,snapshot,hit));
        } else if (snapshot.phase === 'PROTOCOL_SELECT' && snapshot.protocol) {
          let shown=false;
          if(COHESION)sceneDeck(d=>drawResponsiveProtocolChoices(d,snapshot,this.callbacks.onChooseProtocol,
            snapshot.wave===1&&snapshot.protocol?.choices.some(v=>v.id==='oath')?sealResult(snapshot):undefined,
            coach.active&&snapshot.wave===1?()=>coach.close('skip'):undefined));
          else {
            if (shortCards) quickChoice(hit=>{shown=coach.route(ctx,snapshot,hit,this.callbacks);});
            if (!shown) fullChoice(hit=>drawProtocolChoices(ctx,snapshot,hit,this.callbacks.onChooseProtocol));
          }
        } else if (snapshot.phase === 'STARTER_SELECT') {
          if(COHESION){
            const cb=this.callbacks,learned=(linked?cb.bridge!.recommendation:undefined)??null;
            sceneDeck(d=>drawStarterStage(d,snapshot,{
              motion,detail:this.starterDetail,recommend:learned??coreAdvice(snapshot.equippedWeapon)??null,learned,
              explain:id=>{this.starterDetail=id;},
              choose:id=>{this.starterDetail=null;cb.onSelectStarter(id);},
              skip:shortCards?()=>coach.close('skip'):undefined,
              passive:id=>snapshot.protocol&&id==='thunder_core'?
                '暴击连锁跳电。打死橙标怪后，本轮弹珠对首领伤害 +35%。':coreCopy(id),
              ultimate:id=>snapshot.protocol?impactText[id]:STARTER_CORES[id].ultimateDesc,
              reward:id=>{
                if (!snapshot.protocol || snapshot.protocol.config.practice || snapshot.assisted) return '';
                const best=cb.getBestHeat(id),next=wxCollection.getNextBounty(id);
                return [best===null?'':'最高 '+best+' 热',next===null?'已集齐':next+' 热悬赏'].filter(Boolean).join(' · ');
              },
            }),38);
          }else if(shortCards)quickChoice(hit=>coach.starter(ctx,snapshot,hit,this.callbacks));
          else fullChoice(hit=>this.drawStarterModal(ctx,snapshot,hit));
        } else if (snapshot.phase === 'PERK_SELECT') {
          if (shortCards) {
            const rec=recommendPerk(snapshot,snapshot.protocol?.bonuses.affinityPerks ?? this.callbacks.getAffinityPerks());
            quickChoice(hit=>coach.perk(ctx,snapshot,hit,this.callbacks,rec?.id));
          } else fullChoice(hit=>this.drawPerkModal(ctx,snapshot,hit));
        } else if (snapshot.phase === 'REMODEL_SELECT') {
          fullChoice(hit=>this.drawRemodelModal(ctx,snapshot,hit));
        } else if (snapshot.phase === 'EVENT_SELECT') {
          fullChoice(hit=>this.drawEventModal(ctx,snapshot,hit));
        } else if (snapshot.phase === 'VICTORY_PROMPT') {
          if(COHESION)coachSheet(ctx,layout,372,false,addGuideHit,hit=>this.drawPrivateVictory(ctx,snapshot,hit));
          else this.drawVictoryModal(ctx,snapshot,addLogicalHit);
        } else if (snapshot.phase === 'GAME_OVER') {
          if(COHESION&&snapshot.mode==='zen'&&!snapshot.protocol){
            const cb=this.callbacks, ink=cb.zenInkSheet?.();
            const fresh=!snapshot.assisted?cb.milestones?.newFormalMark(cb.runId()):null;
            sceneDeck(d=>drawZenReport(d,snapshot,{
              score:formatNum(snapshot.score),status:snapshot.defeatReason==='manual_settle'?'主动结算':'本局结算',
              wave:visibleWave(snapshot),chain:snapshot.maxCombo,reward:'喷墨币 +'+snapshot.lastRunCoinsEarned,
              inkCount:ink?.count??0,inkTruncated:!!ink?.truncated,newMark:fresh?.name,reduced:cb.reduced(),
              drawInk:(x,y,w,h)=>cb.printZenInk?.(ctx,x,y,w,h,true)??false,
              replay:()=>cb.onStartMode('zen',1),gallery:()=>{this.overlay='ink-sheet';},
              practice:()=>{cb.onReturnMenu();this.modeDetail='zen';this.overlay='mode';cb.onOpenDrill?.('zen');},
              rank:()=>this.openRank('zen'),collection:()=>{this.overlay=fresh?'milestones':'collection';},
              workshop:()=>{this.shop.open('weapons');this.overlay='workshop';},
              sound:()=>{this.pausePrompt=null;this.overlay='pause';},close:cb.onReturnMenu,
            }));
          }else if(COHESION){
            const short=snapshot.protocol?.config.practice&&!snapshot.protocolUnlocked;
            coachSheet(ctx,layout,short?485:552,false,addGuideHit,hit=>this.drawGameOverModal(ctx,snapshot,hit));
          }
          else this.drawGameOverModal(ctx,snapshot,addLogicalHit);
        }
        const free=this.overlay==='none' && !this.inspector.isOpen;
        if(free && linked && (snapshot.phase==='AIMING'||snapshot.phase==='FIRING')) {
          const link=this.callbacks.bridge!, cue=link.marker;
          if(cue){
            ctx.beginPath();ctx.arc(cue.x,cue.y,12,0,Math.PI*2);
            ctx.strokeStyle='#ecffc7';ctx.lineWidth=2;ctx.stroke();
          }
          const color=snapshot.mode==='zen'?'#c4ff90':'#ffa8d2';
          box(ctx,55,616,290,22,'#172036','#3e4966',7);
          label(ctx,link.note(snapshot),200,627,12,color,'center',276);
        }
        if (free && !linked && coach.active && snapshot.phase==='AIMING') {
          coach.aimCoach(ctx,snapshot,addCoach,this.callbacks);
        } else if (snapshot.phase==='FIRING' && this.tutorial.getActiveTip()) {
          // Firing acknowledges a legacy hint. Never carry it to the next
          // board (in particular, from an orange seal into a boss wave).
          this.tutorial.dismissCurrent();
        } else if (free && !linked && snapshot.protocol && snapshot.phase==='AIMING' &&
            !snapshot.protocol.config.practice && snapshot.protocol.config.seed == null && !coach.protocolIntroduced) {
          const tip = this.tutorial.evaluate(snapshot, this.callbacks.getTiles?.() ?? []);
          if (tip) {
            drawProtocolTutorialBanner(
              ctx,
              tip.id==='protocol_intro'
                ? {...tip, title:'逆火协议 · 先拆机关', body:'打碎橙标怪，阻止机关发动'}
                : tip,
              addCoach,
              () => this.tutorial.dismissCurrent(),
              () => this.tutorial.skipAll(),
              this.callbacks.reduced()||this.callbacks.reduceFlashes(),
            );
          }
        }
      }
      ctx.restore();
    }

    // A stopped run has its own full-height result surface. Don't paint
    // (or register invisible touches for) the old live rail over the headline.
    const endSheet=COHESION&&(snapshot.phase==='GAME_OVER'||snapshot.phase==='VICTORY_PROMPT');
    if (!onHome && this.overlay === 'none' && !endSheet && !(COHESION&&snapshot.phase==='PROTOCOL_SELECT')) {
      ctx.save();
      ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
      this.drawScreenTopBar(ctx, snapshot, layout, addScreenHit);
      // Reading a tile is modal. A tap below the card may dismiss it,
      // never spend a charged ultimate or change the following shot.
      if (!this.inspector.isOpen && (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING')) {
        this.drawScreenBottomBar(ctx, snapshot, layout, addScreenHit);
        this.hero.detail(ctx,snapshot,layout.cssWidth,layout.offsetY,this.callbacks.reduced());
      }
      ctx.restore();
    }

    const p = snapshot.protocol;
    if (p && p.owned.length > this.lastOwned && !this.callbacks.reduced() && !this.callbacks.reduceFlashes()) {
      this.trapFlight = {at:Date.now(),mine:p.owned[p.owned.length-1]!,theirs:p.inherited[p.inherited.length-1]!};
    }
    this.lastOwned=p?.owned.length ?? 0;
    if (endSheet || this.callbacks.reduced() || this.callbacks.reduceFlashes()) this.trapFlight=null;
    if (p && this.trapFlight && !onHome && this.overlay==='none') {
      const f=this.trapFlight, t=Math.min(1,(Date.now()-f.at)/800);
      ctx.save(); ctx.setTransform(layout.dpr,0,0,layout.dpr,0,0);
      ctx.globalAlpha=Math.min(1,(1-t)*4);
      for (const [i,id] of [f.mine,f.theirs].entries()) {
        const edge=Math.max(8,(layout.cssWidth-Math.max(368,BOARD_WIDTH*layout.scale))*.5);
        const x=layout.cssWidth/2+(i===0?-1:1)*(27+(layout.cssWidth/2-edge-44)*t);
        const y=layout.offsetY+(1-t)*layout.scale*37-21;
        const accent=i===0?'#6dfae4':'#ff8f78';
        box(ctx,x-12,y-12,24,24,'#111833',accent);
        label(ctx,TRAPS[id]?.icon ?? '',x,y,16,accent,'center',20);
      }
      ctx.restore();
      if (t===1) this.trapFlight=null;
    }
    if(motion.enter<1 && (onHome||this.overlay!=='none'||(snapshot.phase!=='AIMING'&&snapshot.phase!=='FIRING'))){
      ctx.save();ctx.setTransform(layout.dpr,0,0,layout.dpr,0,0);
      ctx.fillStyle='#060d2a';ctx.globalAlpha=(1-motion.enter)*.28;
      ctx.fillRect(0,0,layout.cssWidth,layout.cssHeight);ctx.restore();
    }
    if(held)for(let i=this.hitBoxes.length-1;i>=0;i--){
      const target=this.hitBoxes[i]!;
      if(held.x<target.x||held.x>=target.x+target.w||held.y<target.y||held.y>=target.y+target.h)continue;
      const w=target.w-5,h=target.h-5;
      if(w>4&&h>4){
        ctx.save();ctx.setTransform(layout.dpr,0,0,layout.dpr,0,0);
        traceRoundedRect(ctx,target.x+2.5,target.y+2.5,w,h,Math.min(8,h/2));
        ctx.strokeStyle=this.callbacks.reduced()?'rgba(225,242,252,.55)':'rgba(221,255,238,.82)';
        ctx.fillStyle=still?'#ebffff12':'#b1fffb27';ctx.fill();
        ctx.lineWidth=1.4;ctx.stroke();
        if(!still){
          ctx.clip();
          const ripple=ctx.createRadialGradient(held.x,held.y,0,held.x,held.y,Math.min(85,target.w*.6));
          ripple.addColorStop(0,'#d2ffff50');ripple.addColorStop(1,'#d2ffff00');
          ctx.fillStyle=ripple;ctx.fillRect(target.x,target.y,target.w,target.h);
        }
        ctx.restore();
      }
      break;
    }
    this.callbacks.syncAuthButtonRect(authRect);
  }

  private drawScreenTopBar(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    layout: WxHudLayout,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    // Anchor HUD centered above playfield so iPad / foldable screens stay aligned without pill collisions!
    const barW = Math.min(layout.cssWidth - 16, Math.max(368, BOARD_WIDTH * layout.scale));
    const barLeft = Math.max(8, (layout.cssWidth - barW) * 0.5);
    const barRight = barLeft + barW;
    // Always position top HUD strictly below the WeChat capsule & status bar!
    const topFloor = Math.max(layout.safeTop + 6, layout.menuBottom + 6);
    const barH = 30;
    const barY =
      layout.offsetY >= topFloor + barH + 6
        ? Math.max(topFloor, layout.offsetY - barH - 6)
        : topFloor;

    const tight = barW < 360;
    const gap = 4, btnW = tight ? 35 : 38;
    const pauseX = barRight-btnW, muteX=pauseX-btnW-gap, buildW=tight?37:52, buildX=muteX-buildW-gap;
    const heroSize=34, hpX=barLeft+heroSize+gap, hpW=tight?50:64;
    const waveX=hpX+hpW+gap, waveW=buildX-waveX-gap;
    this.hero.draw(ctx,snapshot,barLeft,barY-2,heroSize,this.callbacks.reduced());
    wxCollection.drawFrame(ctx,snapshot.heroId,barLeft,barY-2,heroSize,this.callbacks.reduced());
    const critical=snapshot.coreHealth<=1 && !snapshot.coreShield && snapshot.mode!=='zen';
    surface(ctx,hpX,barY,hpW,barH,9,critical?'#4c1730':'#15213c',critical?'#ff627d':DECK.border);
    if(snapshot.mode==='zen'){
      icon(ctx,'shield',hpX+hpW*.31,barY+15,17,DECK.aqua,true);
      label(ctx,'∞',hpX+hpW*.69,barY+15,20,DECK.aqua,'center');
    }else{
      const half=hpW/2;
      icon(ctx,'heart',hpX+half*.32,barY+15,tight?12:15,'#ff749a',true);
      icon(ctx,'shield',hpX+half*1.32,barY+15,tight?13:16,'#74e9ff',true);
      label(ctx,String(snapshot.coreHealth),hpX+half*.77,barY+15,13,'#ffe4ed','center',half*.46);
      label(ctx,String(snapshot.coreShield),hpX+half*1.77,barY+15,13,'#d4f7ff','center',half*.46);
    }
    const zen=snapshot.mode==='zen', wave=COHESION?visibleWave(snapshot):snapshot.wave;
    const accent=snapshot.protocol?DECK.orange:zen?DECK.aqua:DECK.pink;
    surface(ctx,waveX,barY,waveW,barH,9,'#111b34',DECK.border);
    const topLine='第 '+wave+' 波'+(snapshot.protocol?' · '+snapshot.protocol.heat+' 热':'');
    label(ctx,topLine,waveX+waveW/2,barY+7.5,11,accent,'center',waveW-7);
    label(ctx,formatNum(snapshot.score),waveX+waveW/2,barY+21,12.5,'#fff','center',waveW-7);
    if(!zen&&!snapshot.endlessAbyss&&wave<=15){
      segments(ctx,waveX+9,barY+barH-1.5,waveW-18,2,15,wave,accent);
    }

    keycap(ctx,buildX,barY,buildW,barH,'#1c2b4a',DECK.border,9);
    if(!tight)icon(ctx,zen?'book':'build',buildX+13,barY+15,17,DECK.aqua);
    label(ctx,zen?'图鉴':'构筑',buildX+(tight?buildW/2:35),barY+15,11.5,DECK.text,'center',buildW-6);
    addHit(buildX-1, barY-5, buildW+2, barH+10, () => {
      this.inspector.close();
      this.shelf.dismiss();
      this.buildTab = snapshot.mode === 'zen' ? 'monsters' : 'build';
      this.codexPage = 0;
      this.overlay = 'build';
    });

    keycap(ctx,muteX,barY,btnW,barH,'#1c2b4a',DECK.border,9);
    icon(ctx,snapshot.muted?'muted':'sound',muteX+btnW/2,barY+15,19,snapshot.muted?DECK.pink:DECK.aqua);
    addHit(muteX-1, barY-5, btnW+2, barH+10, () => this.callbacks.onToggleMute());

    keycap(ctx,pauseX,barY,btnW,barH,'#1c2b4a',DECK.border,9);
    icon(ctx,'pause',pauseX+btnW/2,barY+15,20,DECK.text,true);
    addHit(pauseX-1, barY-5, btnW+4, barH+10, () => {
      this.inspector.close();
      this.pausePrompt=null;
      this.bookOrigin='none';
      this.overlay = 'pause';
    });

    // Sub-bar (Boss alert & Combo) cleanly inside top of playfield
    const playing = snapshot.phase==='AIMING' || snapshot.phase==='FIRING';
    if (!playing) return;
    const subY = layout.offsetY + 2 * layout.scale;
    const statH=snapshot.protocol ? Math.min(22,22*layout.scale) : 22;
    const plateH = Math.min(25, 26 * layout.scale);
    const plateBottom = layout.offsetY + 53 * layout.scale;
    if (snapshot.protocol) {
      const p=snapshot.protocol;
      const h=plateH;
      const ty=plateBottom-h;
      const last = p.oathResult;
      const verdict=last && last.wave===snapshot.wave-1 ? (last.success?'履约 ✓':'失约') : '';
      const status=snapshot.assisted?'辅助':verdict || (p.config.edition?'进阶':p.config.practice?(snapshot.protocolUnlocked?'复盘':'试玩'):p.embers+' 火种');
      box(ctx,barLeft,ty,barW,h,'#231f36','#824752',6);
      label(ctx,status,barLeft+8,ty+h/2,11,'#ffb579','left',60);
      const goal=p.route==='oath' && OATHS[snapshot.wave]?.goal;
      const tiles=p.siege?this.callbacks.getTiles?.()??[]:[];
      const links=p.siege?.links.filter(l=>siegeLinkLive(l,tiles))??[];
      const boss=tiles.find(t=>t.kind==='boss_core');
      const floor=boss?siegeFloor(p.siege,boss,tiles):0;
      const tactical=goal&&!links.length?'险约 · '+goal:floor&&boss?'守 '+Math.round(floor/boss.maxHp*100)+'% 血线 · 首球拆线或借墙':
        p.siege?.pressure&&!p.siege.leadTag?'首球先碰线；否则清场才能避警':
          links.length?'打「线」或借墙撞「锁」':p.siege?'链锁已断 · 可全力进攻':null;
      const edge=p.wall<0?'禁左墙 · ':p.wall>0?'禁右墙 · ':'';
      const oath=p.route==='oath'&&OATHS[snapshot.wave];
      const short=oath&&links.length?(snapshot.wave===8?'双生：橙＋青 · 首球断警':snapshot.wave===12?'静默：不开大 · 首球断警':oath.name+' · '+(p.siege?.pressure?'首球断警':'拆链锁')):tactical;
      label(ctx,(short&&links.length?edge:'')+(short || (goal?'险约 · '+goal:p.hint || '点击查看机关')),barLeft+62,ty+h/2,11,
        links.length?'#ffdf8a':'#ffe2c5','left',barW-108);
      label(ctx,'机关 ›',barRight-6,ty+h/2,11,'#78f5e6','right');
      if (snapshot.phase==='AIMING') {
        // The first board row starts at y=54. Enlarge into the title strip only.
        const touchH=Math.min(38,53*layout.scale);
        addHit(barLeft,ty+h-touchH,barW,touchH,()=>{this.overlay='nodes';});
      }
    } else if (snapshot.assisted) {
      label(ctx,'辅助',barRight-104,subY+10,11,'#ffc46f','right');
    }
    if (snapshot.bossTurnsLeft !== null) {
      const down = COHESION && snapshot.phase === 'FIRING' && snapshot.bossHpRatio === null &&
        snapshot.bossName === null && this.bossDefeat?.wave === snapshot.wave &&
        this.bossDefeat.runId === this.callbacks.runId();
      const warnText = down ? '首领已击破' :
        snapshot.bossTurnsLeft > 1
          ? `${snapshot.bossName ?? '首领'} · ${snapshot.bossTurnsLeft}回合后狂暴`
          : `本轮狂暴 -${snapshot.bossAttack}`;
      traceRoundedRect(ctx, barLeft, subY, Math.min(194,barW-98), statH, statH/2);
      ctx.fillStyle = down ? '#103b3e' : snapshot.bossTurnsLeft <= 2 ? '#c41c50' : 'rgba(74, 20, 50, 0.92)';
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = down ? '#97ffe7' : '#ffe994';
      ctx.font = `800 10.5px ${FONT_UI}`;
      ctx.fillText(warnText, barLeft + 8, subY + statH/2, Math.min(180,barW-110));
    }

    if (snapshot.combo >= 2 && snapshot.phase === 'FIRING') {
      traceRoundedRect(ctx, barRight - 92, subY, 92, statH, statH/2);
      ctx.fillStyle = snapshot.combo >= 20 ? '#ff2474' : '#ffea28';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = snapshot.combo >= 20 ? '#ffffff' : '#120c1a';
      ctx.font = `900 11px ${FONT_UI}`;
      ctx.fillText(`COMBO ×${snapshot.combo}`, barRight - 46, subY + statH/2);
    }

    // Keep a true ball rim visible under the two opaque strips only at the
    // quiet end of a volley. No layout change or copied sprite across the HUD.
    if (COHESION && snapshot.phase === 'FIRING' && !snapshot.finishingVolley &&
        !snapshot.ballsPendingLaunch && snapshot.ballsInFlight > 0 && snapshot.ballsInFlight <= 3 &&
        (snapshot.protocol || snapshot.combo >= 2)) {
      const ox = layout.paintX ?? layout.offsetX;
      const oy = layout.paintY ?? layout.offsetY;
      for (const ball of this.callbacks.getBalls?.() ?? []) {
        if (!ball.active) continue;
        const x = ox + ball.x * layout.scale;
        const y = oy + ball.y * layout.scale;
        const r = ball.radius * layout.scale;
        const overGoal = snapshot.protocol && y + r >= plateBottom - plateH && y - r <= plateBottom;
        const overCombo = snapshot.combo >= 2 && x + r >= barRight - 92 &&
          y + r >= subY && y - r <= subY + statH;
        if (!overGoal && !overCombo) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, BOARD_WIDTH * layout.scale, BOARD_HEIGHT * layout.scale);
        ctx.clip();
        ctx.beginPath();
        if (overGoal) ctx.rect(barLeft, plateBottom - plateH, barW, plateH);
        if (overCombo) ctx.rect(barRight - 92, subY, 92, statH);
        ctx.clip();
        ctx.beginPath();
        // The same recent samples as the field, not a line extrapolated
        // through a wall. A short tail keeps direction clear on small screens.
        ctx.moveTo(x, y);
        for (let i = 0; i < Math.min(5, ball.trailCount); i++)
          ctx.lineTo(ox + ball.trailX[i]! * layout.scale, oy + ball.trailY[i]! * layout.scale);
        ctx.lineWidth = Math.max(2, r * .85);
        ctx.strokeStyle = ball.isOverdrive ? 'rgba(255,192,58,.68)' : 'rgba(42,245,251,.68)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, r * .83, 0, Math.PI * 2);
        ctx.fillStyle = ball.isOverdrive ? '#ffcb47' : '#1ce6f2';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#0a152d';
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = ball.isOverdrive ? '#ffe181' : '#e9fff9';
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawScreenBottomBar(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    layout: WxHudLayout,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const barW = Math.min(layout.cssWidth - 16, Math.max(368, BOARD_WIDTH * layout.scale));
    const barLeft = Math.max(8, (layout.cssWidth - barW) * 0.5);
    const boardBottom = layout.offsetY + BOARD_HEIGHT * layout.scale;
    const availBottom = layout.cssHeight - layout.safeBottom - boardBottom;
    // Place controls BELOW the board whenever margin >= 44px so launcher is 100% unobstructed!
    const dock=COHESION?shotDock(layout):null;
    const ctrlY = dock?.y ?? (
      availBottom >= 44
        ? boardBottom + 8
        : Math.max(boardBottom - 36, layout.cssHeight - layout.safeBottom - 38));
    const ctrlH = dock?.h ?? 34;

    const pct = Math.max(0, Math.min(100, Math.floor(snapshot.overdriveCharge)));
    const ultName =
      snapshot.starterCore && STARTER_CORES[snapshot.starterCore]
        ? STARTER_CORES[snapshot.starterCore].ultimateName
        : '霓虹超载';

    const isFiring = snapshot.phase === 'FIRING';
    const quietZen=COHESION&&snapshot.mode==='zen';
    const cleanBoard=isFiring && this.callbacks.getTiles?.().some(t=>t.hp>0&&isSolidTile(t.kind))===false;
    let odX = dock?.overX ?? barLeft + 36;
    let odW = dock?.overW ?? barW - 72;

    if (!isFiring && dock) {
      const aim=this.coach.trackedAim, x=dock.left+31, y=ctrlY+28;
      if(aim?.valid){
        ctx.save();
        ctx.lineWidth=2;ctx.lineCap='round';ctx.strokeStyle='#527599';
        ctx.beginPath();ctx.arc(x,y,15,Math.PI,Math.PI*2);ctx.stroke();
        ctx.strokeStyle=DECK.aqua;
        ctx.beginPath();ctx.moveTo(x,y);
        ctx.lineTo(x+17*Math.cos(aim.angle),y+17*Math.sin(aim.angle));ctx.stroke();
        ctx.fillStyle=DECK.aqua;
        ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();
        ctx.restore();
      } else icon(ctx,'aim',x,ctrlY+21,20,DECK.aqua);
      const cue=aim?.valid?aimBearing(aim.angle):aim?'向上拖动':'拖动瞄准';
      deckText(ctx,cue,dock.left+86,ctrlY+21,14,aim?.valid?DECK.aqua:DECK.muted,'center');
    }
    if (isFiring) {
      const fw=dock?.utilityWidth??56, qx=dock?fw+dock.gap:61, rw=dock?.utilityWidth??52;
      const rx=dock?dock.recall-barLeft:118, qw=dock?.utilityWidth??52;
      // Stable slots; aiming and flying never trade an action under the pointer. Fast-forward, resolving a volley and
      // discarding its remaining balls must not look like three synonyms.
      const finishing = snapshot.finishingVolley;
      const control = (offset: number, w: number, title: string, detail: string, fill: string, ink: string) => {
        const x = barLeft + offset;
        drawButton(ctx, x, ctrlY, w, ctrlH, '', fill, ink, INK_BORDER, 11.5, 10);
        ctx.save();
        ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 12px ' + FONT_UI;
        ctx.fillText(title, x + w / 2, ctrlY + ctrlH * .34, w - 4);
        ctx.font = '600 10px ' + FONT_UI;
        ctx.fillText(detail, x + w / 2, ctrlY + ctrlH * .73, w - 4);
        ctx.restore();
      };
      if (finishing) {
        control(0, dock?qx+qw:113, '速结中', '正在结算余球', '#ffe596', INK_BORDER);
      } else {
        control(0, fw, snapshot.fastForward ? '2.5×开' : '2.5×', snapshot.fastForward ? '恢复原速' : '快进',
          snapshot.fastForward ? '#c4ff17' : '#1d2542', snapshot.fastForward ? INK_BORDER : '#e4eeff');
        control(qx,qw,'速结',COHESION&&cleanBoard?'提前收尾':'结算余球',
          COHESION&&cleanBoard?'#3d3a51':'#29204a','#ffe596');
        addHit(barLeft, ctrlY, fw, ctrlH, () => this.callbacks.onToggleFastForward());
        addHit(barLeft + qx, ctrlY, qw, ctrlH, () => this.callbacks.onQuickFinish());
      }
      control(rx, rw, '召回', '放弃余球', '#3b1b32', '#ffd6e4');
      addHit(barLeft + rx, ctrlY, rw, ctrlH, () => this.callbacks.onRecall());

      if(!dock){odX = barLeft + 176; odW = Math.max(88, barLeft + barW - odX);}
      // No destructible target remains. Stop urging a wasted cast; the
      // button is still usable. Protocol can tax charge at the wave boundary.
      if (snapshot.overdriveReady && cleanBoard) {
        drawButton(ctx, odX, ctrlY, odW, ctrlH, '已清场 · 点按会消耗', '#14394b', '#adf7eb', '#58cfc5', Math.min(12, (odW - 8) / 9), 10);
        addHit(odX, ctrlY, odW, ctrlH, () => this.callbacks.onOverdrive());
        return;
      }
    }

    if (snapshot.overdriveBoost) {
      const palette=coreLight(snapshot.starterCore);
      const ready=snapshot.overdriveReady;
      const color=ready ? '#fcff47' : palette.light;
      keycap(ctx,odX,ctrlY,odW,ctrlH,ready?'#8b1248':palette.dark,color,11);
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='900 13px '+FONT_UI;ctx.fillStyle='#fff';
      const bonus=snapshot.starterCore==='thunder_core' ? '暴击率 +30%' :
        snapshot.starterCore==='phantom_core' ? '穿透分身' : '聚变重爆';
      const title=ready ? '再放 · 威力 '+snapshot.overdrivePower+'%' :
        '弹伤 ×'+Number(snapshot.overdriveBoost.toFixed(2))+'  '+(snapshot.overdrivePending ? (isFiring?'等待命中':'发射触发') : bonus);
      const meter=isFiring && !ready;
      ctx.fillText(title,odX+(odW-(meter?36:0))/2,ctrlY+ctrlH*.44,odW-(meter?46:12));
      if(meter){
        ctx.fillStyle=color;ctx.font='800 11px '+FONT_UI;
        ctx.fillText(pct+'%',odX+odW-22,ctrlY+ctrlH*.44);
      }
      ctx.fillStyle=color;
      ctx.fillRect(odX+9,ctrlY+ctrlH-5,(odW-18)*(snapshot.overdriveArmed?1:pct/100),3);
      if(ready) addHit(odX,ctrlY,odW,ctrlH,()=>this.callbacks.onOverdrive());
      return;
    }

    const ready=snapshot.overdriveReady&&!snapshot.overdriveArmed;
    const primed=snapshot.overdriveArmed||snapshot.overdrivePending;
    const tone=ready?quietZen?'#84ffd1':DECK.gold:primed?DECK.gold:DECK.aqua;
    const meterY=ctrlY+ctrlH-8, mid=ctrlY+ctrlH*.45;
    keycap(ctx,odX,ctrlY,odW,ctrlH,ready?tone:primed?'#402837':'#11203e',ready||primed?tone:'#42618b',12,ready);
    if(!ready){
      surface(ctx,odX+12,meterY,odW-24,4,2,'#334969');
      const fillW=(odW-24)*(primed?1:pct/100);
      if(fillW>1)surface(ctx,odX+12,meterY,fillW,4,2,tone);
    }
    const pict=odW>=140;
    if(pict)icon(ctx,'bolt',odX+19,ready?ctrlY+ctrlH*.5:mid,19,ready?DECK.ink:tone,true);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillStyle=ready?DECK.ink:DECK.text;
    ctx.font='900 '+(ctrlH===44?13:12)+'px '+FONT_UI;
    const label = snapshot.overdrivePending
      ? (isFiring ? "等待命中" : "已蓄能 · 发射触发")
      : snapshot.overdriveArmed
      ? '黄金火球已蓄能！'
      : snapshot.overdriveReady
        ? snapshot.overdrivePower < 100
          ? `再放 · 威力 ${snapshot.overdrivePower}%`
          : quietZen ? `${ultName} · 点按释放` : `${ultName} · 点我释放！`
        : `${ultName} ${pct}%`;
    ctx.fillText(label,odX+odW*.5+(pict?10:0),ready?ctrlY+ctrlH*.5:mid,odW-(pict?39:12));

    if (snapshot.overdriveReady && !snapshot.overdriveArmed) {
      addHit(odX, ctrlY, odW, ctrlH, () => this.callbacks.onOverdrive());
    }
  }

  private drawChoiceCards(
    ctx: CanvasRenderingContext2D,
    title: string,
    subtitle: string,
    items: Array<{
      id: string;
      name: string;
      tag: string;
      desc: string;
      extra?: string;
      accent: string;
      recommended?: boolean;
      onPick: () => void;
    }>,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
    footer?: { label: string; enabled: boolean; onClick: () => void },
  ): void {
    // All four selection sheets share the coach's 400 × 586 safe frame.
    // The spare 54 units at its foot remain available to tutorial controls.
    const n=items.length,gap=8,width=356,x=22;
    const h=Math.min(142,Math.floor(((footer?402:465)/Math.max(1,n)))-gap);
    const height=98+n*(h+gap)+(footer?70:5);
    const top=Math.max(5,Math.floor((586-height)*.46));
    const start=top+98, hue=footer?DECK.aqua:DECK.gold;
    sheetSurface(ctx,8,top,384,height,hue);
    icon(ctx,footer?'build':'stars',36,top+29,24,hue);
    fit(ctx,cleanText(title),57,top+29,311,20,DECK.text);
    ctx.font='700 14px '+FONT_UI;
    ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle=DECK.muted;
    const explain=cleanText(subtitle);
    drawChoiceCopy(ctx,explain,24,top+(ctx.measureText(explain).width>350?56:63),350);

    items.forEach((item,i)=>{
      const y=start+i*(h+gap), cy=y+26;
      const highlight=item.recommended?DECK.lime:item.accent;
      const gradient=ctx.createLinearGradient(x,y,x+width,y+h);
      gradient.addColorStop(0,item.recommended?'#294259':'#213456');
      gradient.addColorStop(.78,'#162440');gradient.addColorStop(1,'#192845');
      surface(ctx,x,y,width,h,13,gradient,item.recommended?DECK.lime:'#3d567d',item.recommended?1.8:1);
      surface(ctx,x+1,y+17,3,h-34,1.5,item.accent);
      surface(ctx,x+10,cy-17,34,34,10,'#0a142e',item.accent+'88');
      if(!drawEmblem(ctx,item.id,x+12,cy-15,30))icon(ctx,'stars',x+27,cy,22,item.accent);
      const tag=cleanText(item.tag);
      ctx.font='800 14px '+FONT_UI;
      const right=x+width-13,tagWidth=Math.min(ctx.measureText(tag).width,133);
      const name=cleanText(item.name),nameX=x+52;
      const nameLimit=right-tagWidth-nameX-(item.recommended?54:10);
      fit(ctx,name,nameX,cy,nameLimit,18,DECK.text);
      if(item.recommended){
        const bx=nameX+Math.min(nameLimit,ctx.measureText(name).width)+7;
        surface(ctx,bx,cy-11,37,22,8,highlight);
        deckText(ctx,'推荐',bx+18.5,cy,13,DECK.ink,'center');
      }
      if(tagWidth)fit(ctx,tag,right,cy,tagWidth,14,'#9de9ff','right');

      // Keep quantities with their units and preserve both halves of a trade.
      ctx.textAlign='left';ctx.fillStyle='#e0ebff';ctx.font='700 15px '+FONT_UI;
      const copy=cleanText(item.desc), detail=item.extra&&cleanText(item.extra);
      const bodyWidth=width-35;
      const wrap=ctx.measureText(copy).width>bodyWidth;
      const dy=detail?(wrap?53:Math.min(66,h*.48)):(h+42)/2-(wrap?10:0);
      drawChoiceCopy(ctx,copy,x+17,y+dy,bodyWidth);
      if(detail){
        ctx.font='800 14px '+FONT_UI;
        const tint=item.recommended?DECK.lime:DECK.gold;
        const extraWrap=ctx.measureText(detail).width>bodyWidth;
        const baseline=y+h-(extraWrap?33:21);
        const progress=detail.match(/\s(\d)\/(\d)$/);
        ctx.fillStyle=tint;
        drawChoiceCopy(ctx,detail,x+17,baseline,bodyWidth);
        if(progress&&ctx.measureText(detail).width<bodyWidth-64){
          segments(ctx,right-54,baseline-3,51,5,Number(progress[2]),Number(progress[1]),tint);
        }
      }
      addHit(x,y,width,h,item.onPick);
    });
    if(!footer)return;
    const fy=start+n*(h+gap);
    const color=footer.enabled?DECK.aqua:'#8494b2';
    keycap(ctx,x,fy,width,58,footer.enabled?'#173751':'#1d2940',footer.enabled?'#338695':DECK.border,13);
    icon(ctx,'retry',x+38,fy+29,21,color);
    fit(ctx,footer.label,212,fy+29,width-81,16,color,'center');
    if(footer.enabled)addHit(x,fy-3,width,64,footer.onClick);
  }

  private drawStarterModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const bridge=this.callbacks.bridge;
    const learned=bridge?.active(snapshot)?bridge.recommendation:null;
    const advised = learned??coreAdvice(snapshot.equippedWeapon);
    const protocol = snapshot.protocol;
    const showBounty = protocol && !protocol.config.practice && !snapshot.assisted;
    const coreTag = (id: StarterCoreId) => {
      const best = this.callbacks.getBestHeat(id);
      const next = wxCollection.getNextBounty(id);
      return [best === null ? '' : '最高 '+best+'热', next === null ? '已集齐' : next+'热悬赏'].filter(Boolean).join(' · ');
    };
    this.drawChoiceCards(
      ctx,
      '选择初始流派',
      showBounty ? '各流派独立悬赏，每达成一档获得 5 晶核' : bridge?.active(snapshot) ?
        '六波练了「'+bridge.description+'」 · 选原核心，正常成长' : '决定本局核心特性与终极超载大招',
      snapshot.starterChoices.map((c) => ({
        id: c.id,
        name: c.name,
        tag: showBounty ? coreTag(c.id) : c.id===learned?'延续六波打法':c.subtitle,
        desc: snapshot.protocol && c.id==='thunder_core' ? '暴击连锁跳电。打死橙标怪后，本轮弹珠对首领伤害 +35%。'
          : coreCopy(c.id),
        extra: `大招 ${c.ultimateName}：${snapshot.protocol ? impactText[c.id] : c.ultimateDesc}`,
        accent: '#00e8d4',
        recommended: c.id === advised,
        onPick: () => this.callbacks.onSelectStarter(c.id),
      })),
      addHit,
    );
  }

  private drawPerkModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const rec = recommendPerk(snapshot, snapshot.protocol?.bonuses.affinityPerks ?? this.callbacks.getAffinityPerks());
    const learned=(id:PerkId)=>!!this.callbacks.bridge?.active(snapshot)&&this.callbacks.bridge.matchesPerk(id,snapshot);
    const oath = snapshot.protocol?.oathResult;
    const receipt = oath?.wave === snapshot.wave - 1 ? oath : undefined;
    // Aiming modifiers still affect the final volley; explain the cap, not an assumed bonus.
    const chamber=snapshot.chamberTheme;
    const tip=chamber?.id==='circuit_conduit'&&snapshot.perkChoices.length===3?
      '从塑形、触发、载荷中挑一项，补全回路':chamber?.subtitle;
    const subtitle = receipt?.wave === 2 && receipt.success
      ? receipt.text + '，超出 14 的部分转为威力'
      : receipt?.text ?? tip ?? '挑选技能强化本局流派';
    this.drawChoiceCards(
      ctx,
      chamber?.title ?? '词条进化 · '+snapshot.perkChoices.length+'选1',
      subtitle,
      snapshot.perkChoices.map((c) => {
        const nextLvl = Math.min((snapshot.perks[c.id] ?? 0) + 1, c.maxStacks);
        const accent =
          c.rarity === 'cursed'
            ? '#ff3b5c'
            : c.rarity === 'epic'
              ? '#ffea28'
              : c.rarity === 'rare'
                ? '#00e8d4'
                : '#6476a8';
        const synHint = getPerkSynergyHint(snapshot, c.id);
        return {
          id: c.id,
          name: c.name,
          tag: learned(c.id)?'六波同款 · Lv.'+nextLvl:`${SCHOOL_LABELS[c.school]} · Lv.${nextLvl}`,
          desc: COHESION&&c.id==='twin_volley'&&snapshot.weaponRemodels.includes('remodel_pierce_lance')
            ?'贯星已关闭额外侧射；可用于羁绊。':PERK_TEXT[c.id] ?? c.description,
          extra: synHint
            ? synHint
            : rec?.id === c.id
              ? rec.reason
              : c.circuitDesc,
          accent,
          recommended: learned(c.id)||rec?.id === c.id,
          onPick: () => this.callbacks.onSelectPerk(c.id),
        };
      }),
      addHit,
      {
        label:
          snapshot.rerollsLeft > 0
            ? `刷新词条（剩余 ${snapshot.rerollsLeft} 次）`
            : snapshot.canAdReroll && this.callbacks.isRewardedAdAvailable?.()
              ? '看视频刷新 · 转为辅助局，不计正式榜'
              : '刷新次数已用完',
        enabled: snapshot.rerollsLeft > 0 || (snapshot.canAdReroll && Boolean(this.callbacks.isRewardedAdAvailable?.())),
        onClick: () => {
          if (snapshot.rerollsLeft > 0) {
            this.callbacks.onRerollPerks();
          } else {
            this.callbacks.onWatchAdReroll?.();
          }
        },
      },
    );
  }

  private drawRemodelModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const rec = recommendRemodel(snapshot);
    this.drawChoiceCards(
      ctx,
      '武器形态改造 · '+snapshot.remodelChoices.length+'选1',
      '选一种改造，本局内生效',
      snapshot.remodelChoices.map((r) => ({
        id: r.id,
        name: r.name,
        tag: r.tag.replace(/^形态改造\s*·\s*/, ''),
        desc: REMODEL_TEXT[r.id] ?? r.description,
        extra: rec?.id === r.id ? `推荐：${rec.reason} · ${r.tradeoff}` : r.tradeoff,
        accent: '#ffea28',
        recommended: rec?.id === r.id,
        onPick: () => this.callbacks.onSelectRemodel(r.id),
      })),
      addHit,
    );
  }

  private drawEventModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const recId = recommendEvent(snapshot);
    const list = snapshot.eventChoices.length > 0 ? snapshot.eventChoices : ABYSS_POWERS;
    this.drawChoiceCards(
      ctx,
      (snapshot.endlessAbyss?'深渊战术 · ':'战后补给 · ')+list.length+'选1',
      `生命 ${snapshot.coreHealth}/${snapshot.maxCoreHealth}  ·  护盾 ${snapshot.coreShield}/${snapshot.maxCoreShield}`,
      list.map((ev) => ({
        id: ev.id,
        name: ev.name,
        tag: snapshot.endlessAbyss ? '5波生效' : '立即生效',
        desc: eventCopy(snapshot,ev.id),
        accent: ev.id === 'abyss_bargain' ? '#ff3b5c' : '#a864ff',
        recommended: ev.id === recId,
        onPick: () => this.callbacks.onSelectBossEvent(ev.id),
      })),
      addHit,
    );
  }

  private drawBuildModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const inRun = snapshot.phase !== 'MENU';
    if (!inRun && this.buildTab === 'build') {
      this.buildTab = 'monsters';
    }

    traceRoundedRect(ctx, 12, 8, BOARD_WIDTH - 24, BOARD_HEIGHT - 26, 18);
    ctx.fillStyle = '#151b34';
    ctx.fill();
    ctx.strokeStyle = '#00e8d4';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 17px ${FONT_UI}`;
    ctx.fillText(inRun ? '局内构筑 & 图鉴' : '怪物与流派图鉴', 28, 35);

    drawButton(ctx, 224, 17, 108, 37, '逆火百科 ›', '#233056', '#8ef6ff', INK_BORDER, 14, 9);
    addHit(222, 12, 111, 47, () => {
      this.openGuide('traps');
    });

    drawButton(ctx, 338, 15, 41, 40, '×', '#263052', '#ffffff', INK_BORDER, 22, 9);
    addHit(334, 12, 52, 47, () => this.closeBook());

    // Top tabs
    const tabs: Array<{ id: 'build' | 'monsters' | 'synergies'; label: string }> = inRun
      ? [
          { id: 'build', label: '我的构筑' },
          { id: 'monsters', label: '怪物机关' },
          { id: 'synergies', label: '流派羁绊' },
        ]
      : [
          { id: 'monsters', label: '怪物与机关图鉴' },
          { id: 'synergies', label: '流派与羁绊图鉴' },
        ];
    const tabGap = 8;
    const tabW = Math.floor((BOARD_WIDTH - 48 - tabGap * (tabs.length - 1)) / tabs.length);
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i]!;
      const tx = 24 + i * (tabW + tabGap);
      const active = this.buildTab === t.id;
      drawButton(
        ctx,
        tx,
        62,
        tabW,
        36,
        t.label,
        active ? '#00c9b7' : '#202848',
        active ? INK_BORDER : '#c5d4f5',
        INK_BORDER,
        14,
        9,
      );
      addHit(tx, 60, tabW, 41, () => {
        this.shelf.dismiss();
        this.buildTab = t.id;
        this.codexPage = 0;
      });
    }

    if (this.buildTab === 'build') {
      this.drawBuildTabBody(ctx, snapshot, addHit);
    } else if (this.buildTab === 'monsters') {
      this.drawMonsterCodexBody(ctx, addHit);
    } else {
      this.drawSynergyCodexBody(ctx, snapshot, addHit);
    }
  }

  private drawBuildTabBody(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    if (snapshot.mode === 'zen') {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#a8bee8';
      ctx.font = `700 12.5px ${FONT_UI}`;
      ctx.fillText('禅意解压模式不启用词条与连招回路', BOARD_WIDTH * 0.5, 220);
      ctx.fillStyle = '#7bf5ff';
      ctx.fillText('可切换上方「怪物机关」查看所有机关机制', BOARD_WIDTH * 0.5, 248);
      drawButton(ctx, 70, BOARD_HEIGHT - 74, BOARD_WIDTH - 140, 36, this.bookBack, '#c4ff17', INK_BORDER, INK_BORDER, 13.5, 11);
      addHit(70, BOARD_HEIGHT - 74, BOARD_WIDTH - 140, 36, () => this.closeBook());
      return;
    }

    const back = this.bookOrigin==='none' && snapshot.phase==='GAME_OVER' ? '返回结算' : this.bookBack;
    this.shelf.draw(ctx, snapshot, addHit, this.callbacks.onSetCircuitSlot, back, () => this.closeBook());
  }

  private drawMonsterCodexBody(
    ctx: CanvasRenderingContext2D,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const allIds = Object.keys(TUTORIAL_ITEMS) as TutorialItemId[];
    const perPage = 4;
    const totalPages = Math.max(1, Math.ceil(allIds.length / perPage));
    const page = Math.max(0, Math.min(this.codexPage, totalPages - 1));
    const slice = allIds.slice(page * perPage, page * perPage + perPage);
    const animTime = this.callbacks.reduced() || this.callbacks.reduceFlashes() ? 0 : (Date.now() % 100000) / 1000;

    let y = 104;
    const cardH = 104;
    const gap = 8;

    for (const id of slice) {
      const item = TUTORIAL_ITEMS[id];
      const isEnemy = item.category === 'enemy';
      traceRoundedRect(ctx, 22, y, BOARD_WIDTH - 44, cardH, 12);
      ctx.fillStyle = '#1a2240';
      ctx.fill();
      ctx.strokeStyle = isEnemy ? '#ff5488' : '#00e8d4';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Live monster/gadget thumbnail using the exact battlefield renderer
      traceRoundedRect(ctx, 30, y + 18, 58, 58, 12);
      ctx.fillStyle = '#0e1429';
      ctx.fill();
      ctx.save();
      ctx.translate(59, y + 47);
      const sample = createTutorialSampleTile(id);
      const thumbSize = id === 'boss_core' ? 46 : 38;
      drawTileArtwork(ctx, sample, thumbSize, thumbSize, animTime, id === 'boss_core' ? 5 : null, null);
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 13.5px ${FONT_UI}`;
      ctx.fillText(item.name, 98, y + 18);

      ctx.textAlign = 'right';
      ctx.fillStyle = isEnemy ? '#ff9bb8' : '#7bf5ff';
      ctx.font = `800 10.5px ${FONT_UI}`;
      ctx.fillText(`${isEnemy ? '怪物' : '机关'} · ${item.tag}`, BOARD_WIDTH - 32, y + 18);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#d3e1ff';
      ctx.font = `700 11px ${FONT_UI}`;
      drawWrappedText(ctx, item.tip, 98, y + 38, BOARD_WIDTH - 132, 15, 2);

      if (item.counterTip) {
        ctx.fillStyle = '#d4ff66';
        ctx.font = `800 10.5px ${FONT_UI}`;
        drawWrappedText(ctx, `应对：${item.counterTip}`, 98, y + 78, BOARD_WIDTH - 132, 14, 2);
      }
      y += cardH + gap;
    }

    this.drawCodexPager(ctx, page, totalPages, addHit);
  }

  private drawSynergyCodexBody(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const coreEntries = Object.values(STARTER_CORES).map((c) => ({
      icon: c.id,
      title: c.name,
      badge: `大招 · ${c.ultimateName}`,
      desc: cleanText(c.description),
      extra: `大招：${cleanText(snapshot.protocol ? impactText[c.id]! : c.ultimateDesc)}`,
      accent: '#00e8d4',
      active: snapshot.starterCore === c.id,
    }));
    const synEntries = (Object.keys(SYNERGY_DEFS) as SynergyId[]).map((sid) => {
      const s = SYNERGY_DEFS[sid];
      const reqText = `${PERK_DEFS[s.keyPerk].name} + ${s.supportPerks.map((pid) => PERK_DEFS[pid].name).join(' / ')}`;
      const active = snapshot.activeSynergies.includes(sid);
      return {
        icon: sid,
        title: s.name,
        badge: active ? '已觉醒' : '流派羁绊',
        desc: cleanText(s.description),
        extra: `组合公式：${reqText}`,
        accent: active ? '#c4ff17' : '#ffea28',
        active,
      };
    });
    const all = [...coreEntries, ...synEntries];
    const perPage = 3;
    const totalPages = Math.max(1, Math.ceil(all.length / perPage));
    const page = Math.max(0, Math.min(this.codexPage, totalPages - 1));
    const slice = all.slice(page * perPage, page * perPage + perPage);

    let y = 104;
    const cardH = 142;
    const gap = 10;

    for (const row of slice) {
      traceRoundedRect(ctx, 22, y, BOARD_WIDTH - 44, cardH, 12);
      ctx.fillStyle = row.active ? '#222e54' : '#1a2240';
      ctx.fill();
      ctx.strokeStyle = row.accent;
      ctx.lineWidth = row.active ? 2.2 : 1.4;
      ctx.stroke();

      traceRoundedRect(ctx, 32, y + 12, 34, 34, 9);
      ctx.fillStyle = '#0e1429';
      ctx.fill();
      drawEmblem(ctx, row.icon, 35, y + 15, 28);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 14px ${FONT_UI}`;
      ctx.fillText(row.title, 74, y + 29);

      ctx.textAlign = 'right';
      ctx.fillStyle = row.active ? '#c4ff17' : '#8ef6ff';
      ctx.font = `800 11px ${FONT_UI}`;
      ctx.fillText(row.badge, BOARD_WIDTH - 32, y + 29);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#d3e1ff';
      ctx.font = `700 11.5px ${FONT_UI}`;
      drawWrappedText(ctx, row.desc, 32, y + 60, BOARD_WIDTH - 64, 15.5, 3);

      ctx.fillStyle = '#ffd87a';
      ctx.font = `800 11px ${FONT_UI}`;
      drawWrappedText(ctx, row.extra, 32, y + 108, BOARD_WIDTH - 64, 15, 2);

      y += cardH + gap;
    }

    this.drawCodexPager(ctx, page, totalPages, addHit);
  }

  private drawCodexPager(
    ctx: CanvasRenderingContext2D,
    page: number,
    totalPages: number,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const py = BOARD_HEIGHT - 68;
    const hasPrev = page > 0;
    const hasNext = page < totalPages - 1;

    drawButton(
      ctx,
      28,
      py,
      92,
      34,
      '上一页',
      hasPrev ? '#25325c' : '#181e36',
      hasPrev ? '#ffffff' : '#5e6d94',
      INK_BORDER,
      12,
      10,
    );
    if (hasPrev) {
      addHit(28, py, 92, 34, () => {
        this.codexPage = Math.max(0, this.codexPage - 1);
      });
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b9c9eb';
    ctx.font = `800 12.5px ${FONT_UI}`;
    ctx.fillText(`${page + 1} / ${totalPages}`, BOARD_WIDTH * 0.5, py + 17);

    drawButton(
      ctx,
      BOARD_WIDTH - 120,
      py,
      92,
      34,
      '下一页',
      hasNext ? '#25325c' : '#181e36',
      hasNext ? '#ffffff' : '#5e6d94',
      INK_BORDER,
      12,
      10,
    );
    if (hasNext) {
      addHit(BOARD_WIDTH - 120, py, 92, 34, () => {
        this.codexPage = Math.min(totalPages - 1, this.codexPage + 1);
      });
    }
  }

  private drawPrivateVictory(c:CanvasRenderingContext2D,s:GameSnapshot,add:AddHit):void {
    sheetSurface(c,9,6,382,360,DECK.gold);
    icon(c,'trophy',70,48,34,DECK.gold);
    icon(c,'stars',330,48,32,DECK.gold,true);
    label(c,'危机 '+romanTier(s.crisisTier)+' 通关！',200,47,27,'#ffdf74','center',352);
    label(c,formatNum(s.score),200,101,34,'#ffffff','center',350);
    label(c,'击败第 15 波首领 · 喷墨币 +'+s.lastRunCoinsEarned,200,137,16,'#d7e5ff','center',350);
    if(s.crisisTier===5&&s.protocolUnlocked)label(c,'逆火协议已解锁',200,167,14,'#ffb68b','center',350);
    action(c,add,24,189,352,58,'闯入无尽深渊',()=>this.callbacks.onContinueEndless(),'#c4ff17',INK_BORDER,21);
    label(c,'第 16 波继续，最终一起结算',200,263,15,'#cdd7fb','center',352);
    action(c,add,24,278,352,58,'荣耀结算',()=>this.callbacks.onSettleVictory(),'#28345c','#ffffff',20);
  }

  private drawVictoryModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    traceRoundedRect(ctx, 26, 170, BOARD_WIDTH - 52, 268, 18);
    ctx.fillStyle = '#19213f';
    ctx.fill();
    ctx.strokeStyle = '#ffea28';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffea28';
    ctx.font = `900 22px ${FONT_UI}`;
    ctx.fillText(`危机 ${romanTier(snapshot.crisisTier)} 通关！`, BOARD_WIDTH * 0.5, 212);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 26px ${FONT_UI}`;
    ctx.fillText(formatNum(snapshot.score), BOARD_WIDTH * 0.5, 262);
    ctx.fillStyle = '#b9c8e8';
    ctx.font = `700 12px ${FONT_UI}`;
    ctx.fillText(COHESION?`击败第 15 波首领 · 此刻结算 +${snapshot.lastRunCoinsEarned} 喷墨币`
      :`第 15 波征服 · 喷墨币 +${snapshot.lastRunCoinsEarned}`, BOARD_WIDTH * 0.5, 294);

    if (snapshot.crisisTier===5 && snapshot.protocolUnlocked) label(ctx,'逆火协议已解锁',200,312,11,'#ffab63','center');
    if(COHESION)label(ctx,'第 16 波继续 · 最终一起结算',200,373,10,'#b9c8e8','center');
    drawButton(ctx, 48, 326, BOARD_WIDTH - 96, 42, '闯入无尽深渊', '#c4ff17', INK_BORDER, INK_BORDER, 15);
    addHit(48, 326, BOARD_WIDTH - 96, 42, () => this.callbacks.onContinueEndless());

    drawButton(ctx, 48, 380, BOARD_WIDTH - 96, 40, '荣耀结算', '#28345c', '#ffffff', INK_BORDER, 14);
    addHit(48, 380, BOARD_WIDTH - 96, 40, () => this.callbacks.onSettleVictory());
  }

  private drawInkSheet(c:CanvasRenderingContext2D,add:AddHit):void {
    const sheet=this.callbacks.zenInkSheet?.();
    sheetSurface(c,10,5,380,536,DECK.aqua);
    label(c,'这局墨画',200,34,23,'#9ee9bf','center',340);
    if(sheet?.count) {
      this.callbacks.printZenInk?.(c,27,52,346,386,true);
      label(c,(sheet.truncated?'近 ':'')+sheet.count+' 笔 · 仅留在这局',200,459,15,'#d7e5dd','center',340);
    }
    action(c,add,24,477,352,57,'返回战报',()=>{this.overlay='none';},'#273753','#b9f8f4',19);
  }

  private drawPrivateResults(c: CanvasRenderingContext2D,s: GameSnapshot,add:AddHit,copy:{
    tint:string;headline:string;mode:string;status:string;reward:string;weekly:boolean;hasCrystals:boolean;
  }):void {
    const p=s.protocol,cb=this.callbacks;
    const {tint,headline,mode,status,reward,weekly,hasCrystals}=copy;
    const fresh=!s.assisted&&!p?.config.practice?cb.milestones?.newFormalMark(cb.runId()):null;
    const exactMark=Boolean(fresh&&(!p||!hasCrystals));
    const sample=p?.config.practice&&!s.protocolUnlocked;
    sheetSurface(c,10,5,380,sample?475:542,tint);
    label(c,p?.config.practice?mode:[mode,status].filter(Boolean).join('  /  '),26,33,17,tint,'left',243);
    surface(c,277,18,99,33,16,'#192744',DECK.border);
    icon(c,'sound',294,35,18,DECK.aqua);
    label(c,'声音设置',338,35,14,DECK.text,'center',65);
    add(270,7,111,55,()=>{this.pausePrompt=null;this.overlay='pause';});
    const printed=s.mode==='zen'&&!p&&!!cb.printZenInk?.(c,102,56,98,92);
    if(printed&&cb.zenInkSheet) {
      label(c,'本局墨画',151,150,13,'#b4ecc9','center',94);
      add(102,56,98,106,()=>{this.overlay='ink-sheet';});
    }
    const time=cb.reduced()||cb.reduceFlashes()?0:Date.now()/1000;
    drawHeroPortrait(c,s.heroId,printed?24:26,printed?73:50,printed?72:95,
      {mood:s.victoryAchieved?'victory':s.defeatReason==='manual_settle'?'proud':'hurt',time,reduced:!time});
    const stat=printed?288:253, span=printed?164:226, wave=visibleWave(s);
    label(c,headline,stat,78,20,tint,'center',span);
    label(c,formatNum(s.score),stat,112,35,'#fff','center',span);
    if(!printed&&!s.endlessAbyss&&s.mode!=='zen')segments(c,152,138,202,4,15,wave,tint);
    const numbers=[['wave','第 '+wave+' 波',DECK.aqua],['chain','连击 ×'+s.maxCombo,DECK.pink],['aim',(p?.turns??0)+' 次发射',DECK.orange]] as const;
    numbers.slice(0,p?3:2).forEach(([mark,v,color],i)=>{
      const width=350/(p?3:2),x=25+width*i;
      icon(c,mark,x+width*.15,170,20,color);
      label(c,v,x+width*.59,171,15,DECK.text,'center',width*.74);
    });
    surface(c,24,191,352,44,11,'#302b3a','#695542');
    if(!p?.config.practice)icon(c,'coin',48,213,22,DECK.gold,true,'#ad6c24');
    label(c,reward,p?.config.practice?200:213,213,16,DECK.gold,'center',302);
    const linked=!p&&cb.bridge?.active(s)&&cb.bridge.completed;
    const describePerk=(id:PerkId,n:number)=>PERK_DEFS[id].name+(n>1?' Lv.'+n:'');
    const awakened=p?[]:s.activeSynergies.map(id=>SYNERGY_DEFS[id].name);
    const equipped=p?[]:s.circuitSlots.flatMap(id=>id&&s.perks[id]>0?[describePerk(id,s.perks[id])]:[]);
    // Reflect the build that actually fired, not unused ties in owned perks.
    const built=p?null:awakened.length?awakened.slice(0,2):equipped.length?equipped.slice(0,2):
      Object.entries(s.perks).filter(([id,n])=>n>0&&PERK_DEFS[id as PerkId])
        .sort((a,b)=>b[1]-a[1]).slice(0,2).map(([id,n])=>describePerk(id as PerkId,n));
    const note=linked?'这次带进了「'+cb.bridge?.performedDescription+'」':
      fresh&&p&&hasCrystals?'新纪念 · '+fresh.name:p?'种子 '+p.seed:built?.join(' · ');
    if(note||fresh)label(c,note||(fresh?'新纪念 · '+fresh.name:''),200,251,14,linked?'#91ffd9':'#bfcdf3','center',352);
    const replay=()=>{
      if(p?.config.practice&&!s.protocolUnlocked&&cb.onTryLockedProtocol)cb.onTryLockedProtocol(p.seed);
      else if(p)cb.onStartProtocol({...p.config,seed:p.config.practice||weekly?p.seed:undefined,
        practice:Boolean(p.config.practice||(WX_TRIAL&&!s.protocolUnlocked))});
      else cb.onStartMode(s.mode,s.crisisTier);
    };
    const encore=!p&&s.mode==='roguelite'&&cb.canTryLastVolley?.();
    const restart=p?.config.practice?'再练这盘':weekly?'再战本周同局':'再开整局';
    const review=()=>{this.reviewPage=0;this.overlay='review';};
    const split=()=>{this.overlay='ink-sheet';};
    const practice=()=>{
      cb.onReturnMenu();
      this.modeDetail=s.mode==='zen'?'zen':'crisis';this.overlay='mode';
      cb.onOpenDrill?.(s.mode==='zen'?'zen':'crisis');
    };
    const first=encore?'换角度打上一杆':printed?'看本局墨画':p&&!p.config.practice?'战斗复盘':restart;
    const main=encore?()=>cb.onTryLastVolley?.():printed?split:p&&!p.config.practice?review:replay;
    action(c,add,24,268,352,62,first,main,'#c4ff17',INK_BORDER,21);
    if(encore||printed||p&&!p.config.practice){
      action(c,add,24,340,171,57,restart,replay,'#253555','#d7ebff',17);
    }else if(p){
      action(c,add,24,340,171,57,'战斗复盘',review,'#253555','#b8f9ff',17);
    }else{
      action(c,add,24,340,171,57,'去工坊用喷墨币',()=>{this.shop.open('weapons');this.overlay='workshop';},'#283056','#ffe18e',16);
    }
    if(p)action(c,add,205,340,171,57,sample?'正式解锁条件':p.config.practice?'配置正式挑战':'调整协议',()=>{
      if(sample){this.overlay='protocol-lock';}
      else this.showSetup(p.config.edition?{...p.config,practice:false,edition:undefined}:p.config,'none',true);
    },'#322d56','#e9d7ff',16);
    else action(c,add,205,340,171,57,s.mode==='zen'?'练下一杆':'练构筑和破盾',practice,'#273753','#b9f8f4',16);
    if(!sample){
      const n=p||!(encore||printed)?2:3, width=(352-(n-1)*8)/n;
      action(c,add,24,407,width,57,'排行榜',()=>this.openRank(p?'protocol':s.mode),'#243655','#cde3ff',16);
      action(c,add,32+width,407,width,57,exactMark?(n===3?'看新纪念':'新纪念 · '+fresh!.name):p?'收藏与晶核':n===3?'收藏成就':'看收藏与成就',
        ()=>{this.overlay=exactMark?'milestones':'collection';},'#134436','#8efec5',n===3?15:16);
      if(n===3)action(c,add,40+width*2,407,width,57,'潮玩工坊',()=>{this.shop.open('weapons');this.overlay='workshop';},'#283056','#ffe18e',15);
    }
    action(c,add,24,sample?407:474,352,57,'返回大厅',cb.onReturnMenu,'#24304c','#dceaff',18);
  }

  private drawGameOverModal(c: CanvasRenderingContext2D, s: GameSnapshot, add: AddHit): void {
    const p=s.protocol, cb=this.callbacks, win=s.victoryAchieved;
    const tint=win?DECK.gold:s.defeatReason==='manual_settle'?DECK.aqua:'#ff8290', runId=cb.runId();
    const why=s.defeatReason==='boss_enrage'?'首领狂暴':s.defeatReason==='boss_breach'?'首领突破':
      s.defeatReason==='manual_settle'?'主动结算':s.defeatReason==='health_depleted'?'核心耗尽':'凯旋结算';
    const weekly=p && isWeeklyConfig(p.config);
    const status=p?.config.edition?'不计榜':p?.config.practice?(s.protocolUnlocked?'复盘':'试玩'):s.assisted?'辅助局':p?'正式挑战':'';
    const mode=p?(p.config.edition?'破阵进阶 · ':weekly?'本周逆火 · ':'逆火协议 · ')+p.heat+' 热':s.mode==='zen'?'禅意泼墨':
      '危机 '+romanTier(s.crisisTier)+(COHESION&&s.endlessAbyss?' · 无尽深渊':'');
    const headline=win ? (p?'逆火征服':'凯旋结算') : why;
    const crystals=s.assisted ? 0 : wxCollection.getRunReward(runId);
    const bounty=s.assisted ? 0 : wxCollection.getRunBounty(runId);
    const reward=p?.config.edition?'不计榜、不领奖':p?.config.practice?status+' · 不计榜、不领奖':'喷墨币 +'+s.lastRunCoinsEarned+(crystals ? '   晶核 +'+crystals : '')+(bounty ? '   悬赏 +'+bounty : '');
    if(COHESION){this.drawPrivateResults(c,s,add,{tint,headline,mode,status,reward,weekly:!!weekly,hasCrystals:crystals>0||bounty>0});return;}
    sheetSurface(c,23,20,354,598,tint);
    label(c,[mode,status].filter(Boolean).join('  /  '),200,48,14,tint,'center');
    drawHeroPortrait(c,s.heroId,139,63,122,{mood:win?'victory':s.defeatReason==='manual_settle'?'proud':'hurt',
      time:Date.now()/1000,reduced:cb.reduced()});
    label(c,headline,200,210,23,tint,'center');
    label(c,formatNum(s.score),200,248,29,'#fff','center');
    label(c,'第 '+s.wave+' 波  ·  连击 ×'+s.maxCombo+(p?'  ·  '+p.turns+' 次发射':''),200,278,13,'#bac8ee','center');
    label(c,reward,200,307,14,'#ffdf74','center');
    if (s.canRevive && cb.canAdvertise('revive_shield')) {
      action(c,add,40,329,320,38,'视频复活 · 转为辅助局，不计正式榜',()=>cb.onAdvertise('revive_shield'),'#583049','#ffc4bc');
    } else if (p && !s.assisted && wxCollection.canBonus(cb.adManager,runId)) {
      action(c,add,40,329,320,38,'观看视频 · 额外晶核 +'+crystals,()=>{void wxCollection.showBonus(cb.adManager,runId);},'#583049','#ffc4bc');
    } else if (s.canDoubleCoins && cb.canAdvertise('double_coins')) {
      action(c,add,40,329,320,38,'观看视频 · 喷墨币再领 '+s.lastRunCoinsEarned,()=>cb.onAdvertise('double_coins'),'#583049','#ffc4bc');
    } else {
      label(c,p ? '种子 '+p.seed : s.topPerksSummary,200,347,12,'#9aaedc','center',310);
    }
    action(c,add,40,382,320,49,weekly?'再战本周同局':'再来一局',()=>{
      if (p) cb.onStartProtocol({...p.config,seed:weekly?p.seed:undefined,practice:WX_TRIAL && !s.protocolUnlocked});
      else cb.onStartMode(s.mode,s.crisisTier);
    },'#c4ff17',INK_BORDER,16);
    if (p) {
      action(c,add,40,442,156,42,'战斗复盘',()=>{this.overlay='review';});
      action(c,add,204,442,156,42,'调整协议',()=>this.showSetup(p.config));
    }
    action(c,add,40,496,156,42,'排行榜',()=>this.openRank(p?'protocol':s.mode));
    action(c,add,204,496,156,42,'分享战绩',()=>cb.onShareScore?.(s),'#134436','#8efec5');
    action(c,add,40,550,320,42,'返回大厅',cb.onReturnMenu);
  }

  private openRank(mode: RankedMode,returnTo:'none'|'milestones'='none'): void {
    this.rankDeck.reset();
    this.rankReturn=returnTo;
    this.showAssisted = false;
    this.rankMode = mode;
    this.overlay = 'rank';
    if(this.callbacks.wechat){this.callbacks.wechat.close();this.rankSource='local';}
    if (this.rankSource === 'friends'&&this.callbacks.hasFriendRankSupport()) {
      this.callbacks.requestFriendRank(this.rankMode, 680, 780);
    }
  }

  private drawRankModal(
    ctx: CanvasRenderingContext2D,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
    setLogicalAuthRect: (x: number, y: number, w: number, h: number) => void,
  ): void {
    const profile = this.callbacks.getPlayerProfile();
    traceRoundedRect(ctx, 14, 24, BOARD_WIDTH - 28, BOARD_HEIGHT - 48, 18);
    ctx.fillStyle = '#151b34';
    ctx.fill();
    ctx.strokeStyle = '#00e8d4';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffea28';
    ctx.font = `900 18px ${FONT_UI}`;
    ctx.fillText('霓虹排行榜', 30, 50);

    if (!profile.authorized) {
      traceRoundedRect(ctx, 214, 36, 114, 28, 10);
      ctx.fillStyle = '#0e3b28';
      ctx.fill();
      ctx.strokeStyle = '#07c160';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7dffb3';
      ctx.font = `800 11.5px ${FONT_UI}`;
      ctx.fillText(COHESION?'游客预览':'微信登录', 271, 50);
      if(!COHESION)setLogicalAuthRect(214, 36, 114, 28);
    } else {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7dffb3';
      ctx.font = `800 11px ${FONT_UI}`;
      ctx.fillText(fitSingleLineText(ctx, `已登录 · ${profile.nickName}`, 186), 328, 50);
    }

    drawButton(ctx, 338, 36, 32, 28, '✕', '#263052', '#ffffff', INK_BORDER, 14, 9);
    addHit(334, 32, 40, 36, () => {
      this.overlay=this.rankReturn;this.rankReturn='none';
    });

    // Source tabs: Local vs WeChat Friends
    const srcW = 166;
    const sources: Array<{ id: 'local' | 'friends'; label: string }> = [
      { id: 'local', label: '本地战绩榜' },
      { id: 'friends', label: '微信好友榜' },
    ];
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i]!;
      const sx = 28 + i * (srcW + 12);
      const active = this.rankSource === s.id;
      drawButton(
        ctx,
        sx,
        74,
        srcW,
        30,
        s.label,
        active ? '#00c9b7' : '#202848',
        active ? INK_BORDER : '#c5d4f5',
        INK_BORDER,
        12.5,
        9,
      );
      addHit(sx, 74, srcW, 30, () => {
        this.rankSource = s.id;
        this.showAssisted=false;
        if (s.id === 'friends') {
          this.callbacks.requestFriendRank(this.rankMode, 680, 780);
        }
      });
    }

    const modes: Array<{id:RankedMode|'assisted';label:string}> = [
      {id:'roguelite',label:'危机'},{id:'zen',label:'禅意'},{id:'protocol',label:'逆火'},
    ];
    if (this.rankSource==='local') modes.push({id:'assisted',label:'辅助'});
    const width=(348+6)/modes.length-6;
    modes.forEach((m,i)=>{
      const active=this.showAssisted ? m.id==='assisted' : m.id===this.rankMode;
      action(ctx,addHit,26+i*(width+6),112,width,30,m.label,()=>{
        this.showAssisted=m.id==='assisted';
        if (m.id==='assisted') return;
        this.rankMode=m.id;
        if(this.rankSource==='friends') this.callbacks.requestFriendRank(m.id,680,780);
      },active?'#433d65':'#19203a',active?'#ffe38b':'#bcc8e5',12);
    });

    const listX = 26;
    const listY = 150;
    const listW = BOARD_WIDTH - 52;
    const listH = 432;

    if (this.rankSource === 'local') {
      const entries = this.callbacks.getLocalRanks(this.showAssisted?'assisted':this.rankMode);
      if (entries.length === 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#9cb0d8';
        ctx.font = `700 13px ${FONT_UI}`;
        ctx.fillText('暂无本地战绩，完成一局即可上榜！', BOARD_WIDTH * 0.5, listY + 140);
      } else {
        const rowH = 44;
        const gap = 7;
        const maxRows = Math.min(entries.length, 8);
        for (let i = 0; i < maxRows; i++) {
          const e = entries[i]!;
          const ry = listY + i * (rowH + gap);
          traceRoundedRect(ctx, listX, ry, listW, rowH, 10);
          ctx.fillStyle = i === 0 ? 'rgba(255, 234, 40, 0.14)' : 'rgba(255, 255, 255, 0.05)';
          ctx.fill();
          ctx.strokeStyle = i === 0 ? '#ffea28' : 'rgba(120, 150, 210, 0.24)';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.fillStyle = i === 0 ? '#ffea28' : i === 1 ? '#dce8ff' : i === 2 ? '#ffb870' : '#8ea3cc';
          ctx.font = `900 13px ${FONT_UI}`;
          ctx.fillText(`#${i + 1}`, listX + 20, ry + rowH * 0.5);

          const scoreStr = e.heat!==undefined ? e.heat+' 热' : formatNum(e.score);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#7bf5ff';
          ctx.font = `900 14.5px ${FONT_UI}`;
          const scoreW = ctx.measureText(scoreStr).width;
          ctx.fillText(scoreStr, listX + listW - 12, ry + rowH * 0.5);

          const maxTitleW = Math.max(100, listW - 40 - 12 - scoreW - 10);
          ctx.textAlign = 'left';
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 12.5px ${FONT_UI}`;
          const suffix =
            e.heat!==undefined ? ' · 逆火'+(e.victory?' 通关':'') :
            e.mode === 'roguelite'
              ? ` · 危机${romanTier(e.crisisTier)}${e.victory ? ' 通关' : ''}`
              : ' · 禅意解压';
          const suffixW = ctx.measureText(suffix).width;
          const rawName = e.playerName || (profile.authorized ? profile.nickName : '游客玩家');
          const displayName = fitSingleLineText(ctx, rawName, Math.max(48, maxTitleW - suffixW));
          ctx.fillText(`${displayName}${suffix}`, listX + 40, ry + 15);

          ctx.fillStyle = '#98add6';
          ctx.font = `700 10.5px ${FONT_UI}`;
          const subLine =
            e.heat !== undefined
              ? `${e.heroName} · ${formatNum(e.score)}分 · 剩${e.health ?? 0}血 · ${e.turns ?? 0}发`
              : `${e.heroName} · 第 ${e.wave} 波 · 连击×${e.maxCombo} · ${e.date}`;
          ctx.fillText(fitSingleLineText(ctx, subLine, maxTitleW), listX + 40, ry + 32);
        }
      }
    } else {
      const shared = this.callbacks.getFriendRankCanvas();
      if (this.callbacks.hasFriendRankSupport() && shared && shared.width > 0 && shared.height > 0) {
        ctx.drawImage(shared, listX, listY, listW, listH);
      } else {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#9cb0d8';
        ctx.font = `700 12.5px ${FONT_UI}`;
        ctx.fillText(COHESION?'本机私测未连接微信好友数据':'请在微信真机或微信开发者工具内', BOARD_WIDTH * 0.5, listY + 124);
        ctx.fillText(COHESION?'正式版的好友榜接口保持不变':'查看微信好友排行榜', BOARD_WIDTH * 0.5, listY + 148);
        ctx.fillStyle = '#7bf5ff';
        ctx.font = `700 11.5px ${FONT_UI}`;
        ctx.fillText('（当前可切换至「本地战绩榜」）', BOARD_WIDTH * 0.5, listY + 180);
      }
    }
  }

  private drawPauseModal(ctx:CanvasRenderingContext2D,snapshot:GameSnapshot,add:AddHit): void {
    const resume=()=>{
      this.recovering=false;
      this.inspector.close();
      this.pausePrompt=null;
      this.bookOrigin='none';
      this.overlay='none';
    };
    drawPause(ctx,snapshot,add,this.callbacks,this.pausePrompt,this.recovering,formatNum(snapshot.score),{
      resume,
      park:this.callbacks.onPark?()=>{
        if(!this.callbacks.onPark?.())return;
        this.pausePrompt=null;this.bookOrigin='none';this.inspector.close();
        this.parked=true;this.overlay='none';
      }:undefined,
      review:()=>{
        this.coach.resetPage();
        this.starterDetail=null;
        this.coach.review(snapshot);
        resume();
      },
      reference:()=>{
        this.bookOrigin='pause';
        if (snapshot.protocol) this.openGuide('traps');
        else {
          this.buildTab='monsters';
          this.codexPage=0;
          this.overlay='codex';
        }
      },
      question:prompt=>{this.pausePrompt=prompt;},
      confirm:choice=>{
        resume();
        if (choice==='settle') this.callbacks.onSettleRun();
        else this.callbacks.onReturnMenu();
      },
    });
  }
}
