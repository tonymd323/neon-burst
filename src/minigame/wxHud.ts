import { WX_BUILD_POLICY, type WxRunOrigin } from './wxRunPolicy';
import { isWeeklyRun, weeklyBest } from './wxWeekly';
import { getActiveStorageSeasonId, getSeasonWindow } from '../game/season';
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
  CRISIS_TIERS,
  PERK_DEFS,
  SCHOOL_LABELS,
  STARTER_CORES,
  SYNERGY_DEFS,
  WEAPON_REMODEL_DEFS,
} from '../game/perks';
import {
  computeMetaBonuses,
  EQUIP_DEFS,
  EQUIP_LIST,
  EQUIP_MAX_LEVEL,
  getEquipActionCost,
  getHeroActionCost,
  HERO_DEFS,
  HERO_LIST,
  HERO_MAX_LEVEL,
} from '../game/meta';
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
import { getArtImage } from '../render/artAssets';
import { drawEmblem } from '../render/emblems';
import {
  createTutorialSampleTile,
  drawTileArtwork,
  traceRoundedRect,
} from '../render/tileArt';
import {
  ABYSS_TEXT,
  CORE_TEXT,
  EVENT_TEXT,
  PERK_TEXT,
  REMODEL_TEXT,
  WEAPON_TEXT,
} from '../ui/choiceText';
import { drawHeroPortrait } from '../render/heroArt';
import type { WxRewardedAdManager } from './wxAd';
import { wxCollection } from './wxCollection';
import { wxCareer } from './wxCareer';
import { OATHS, TRAPS, WX_TRIAL, type ProtocolConfig } from '../game/protocol';
import { HeroHud } from './wxHeroHud';
import { BoardInspector, drawProtocolTutorialBanner } from './wxInspect';
import { UnifiedCodexView, type CodexCategory } from './wxCodex';
import { ProtocolTutorialManager } from '../game/protocolTutorial';
import { getPerkSynergyHint } from '../game/mechanics';
import { action, box, label, ProtocolSetup, ShotStudio, drawNodes, drawProtocolInfo, drawTurnReview, drawProtocolChoices, type AddHit } from './wxViews';
import type { LocalRankEntry, RankedMode } from './wxRank';
import type { ScreenRect, WxPlayerProfile } from './wxProfile';
import type { Tile } from '../game/types';

export interface WxHudCallbacks {
  getTiles?: () => readonly Tile[];
  trialStats?: import('./wxTrialStats').WxTrialStats;
  onStartProtocol: (config: ProtocolConfig) => boolean;
  onChooseProtocol: (id: string) => void;
  bgmMuted?: () => boolean;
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
  onOpenSixWaveHome?: () => void;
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
  getLocalRanks: (mode: RankedMode | 'assisted', source?: 'current' | 'legacy', seasonId?: string) => LocalRankEntry[];
  isFriendSyncEnabled?: () => boolean;
  setFriendSyncEnabled?: (enabled: boolean) => boolean;
  canConfirmFriendSync?: () => boolean;
  confirmFriendSync?: (onConfirm: () => void) => void;
  getRunOrigin?: () => WxRunOrigin | null;
  getCombatRulesetLabel?: () => string;
  hasFriendRankSupport: () => boolean;
  requestFriendRank: (mode: RankedMode, width: number, height: number) => HTMLCanvasElement | null;
  getFriendRankCanvas: () => HTMLCanvasElement | null;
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
  traceRoundedRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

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
  private selectedTier = 1;
  readonly hero = new HeroHud();
  readonly inspector = new BoardInspector();
  readonly tutorial = new ProtocolTutorialManager();
  private readonly guide = new UnifiedCodexView();
  private setup = new ProtocolSetup();
  private studio = new ShotStudio();
  private showAssisted = false;
  private lockedUntil = 0;
  private trapFlight: {at:number;mine:string;theirs:string} | null = null;
  private lastOwned = 0;
  private showSetup(from?: ProtocolConfig) {
    this.setup.open(this.callbacks.getMetaState(), from);
    this.overlay = 'protocol';
  }
  openGuide(category: CodexCategory = 'traps') {
    this.guide.setCategory(category);
    this.overlay = 'guide';
  }
  resetRun() {
    this.overlay = 'none';
    this.hero.reset();
    this.inspector.close();
    this.lastOwned = 0;
    this.trapFlight = null;
  }
  get collectionVisible() { return this.overlay==='collection'; }
  pauseOnRecovery() { this.overlay='pause'; }

  private overlay: 'none' | 'pause' | 'workshop' | 'build' | 'codex' | 'guide' | 'career' | 'rank' | 'protocol' | 'studio' | 'nodes' | 'review' | 'collection' = 'none';
  private workshopTab: 'heroes' | 'weapons' | 'charms' = 'heroes';
  private buildTab: 'build' | 'monsters' | 'synergies' = 'build';
  private codexPage = 0;
  private rankSource: 'local' | 'archive' | 'legacy' | 'friends' = 'local';
  private archivedSeason = 0;
  private rankMode: RankedMode = 'roguelite';

  constructor(callbacks: WxHudCallbacks) {
    this.callbacks = callbacks;
  }

  isBlockingPlayfield(snapshot: GameSnapshot): boolean {
    return (
      this.overlay !== 'none' ||
      this.inspector.isOpen ||
      (snapshot.phase !== 'AIMING' && snapshot.phase !== 'FIRING')
    );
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
    this.hero.beginFrame();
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
    const addScreenHit = (
      x: number,
      y: number,
      w: number,
      h: number,
      action: () => void,
    ): void => {
      this.hitBoxes.push({ x, y, w, h, action });
    };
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
    if (snapshot.phase === 'MENU') {
      if (this.overlay === 'pause' || this.overlay === 'build') {
        this.overlay = 'none';
      }
      this.drawFullScreenMenuBackdrop(ctx, layout);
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

    if (snapshot.phase === 'MENU' && this.overlay === 'none') {
      const menuTopCss = Math.max(layout.safeTop + 8, layout.menuBottom + 8);
      const menuBottomCss = Math.max(12, layout.safeBottom + 10);
      const menuAvailH = Math.max(320, layout.cssHeight - menuTopCss - menuBottomCss);
      const minMenuH = 556;
      const maxMenuH = 708;
      const menuScale = Math.min(layout.cssWidth / BOARD_WIDTH, menuAvailH / minMenuH);
      const menuH = Math.min(maxMenuH, Math.max(minMenuH, menuAvailH / menuScale));
      const menuOffsetX = (layout.cssWidth - BOARD_WIDTH * menuScale) * 0.5;
      const menuOffsetY = menuTopCss + (menuAvailH - menuH * menuScale) * 0.25;
      const addMenuHit = (x: number, y: number, w: number, h: number, action: () => void): void => {
        this.hitBoxes.push({
          x: menuOffsetX + x * menuScale,
          y: menuOffsetY + y * menuScale,
          w: w * menuScale,
          h: h * menuScale,
          action,
        });
      };
      const setMenuAuthRect = (x: number, y: number, w: number, h: number): void => {
        authRect = {
          left: menuOffsetX + x * menuScale,
          top: menuOffsetY + y * menuScale,
          width: w * menuScale,
          height: h * menuScale,
        };
      };
      ctx.save();
      ctx.setTransform(
        menuScale * layout.dpr,
        0,
        0,
        menuScale * layout.dpr,
        menuOffsetX * layout.dpr,
        menuOffsetY * layout.dpr,
      );
      this.drawMenu(ctx, snapshot, menuH, addMenuHit, setMenuAuthRect);
      ctx.restore();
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

      if (this.overlay === 'collection') {
        wxCollection.drawCollection(
          ctx,
          addLogicalHit,
          () => { this.overlay = 'none'; },
          this.callbacks.adManager,
          snapshot.heroId,
          this.callbacks.reduced(),
          () => { this.overlay = 'career'; },
          wxCareer.getUnclaimedCount(),
        );
      } else if (this.overlay === 'career') {
        wxCareer.draw(
          ctx,
          addLogicalHit,
          () => { this.overlay = 'collection'; },
          amount => wxCollection.grantBonusCrystals(amount),
        );
      } else if (this.overlay === 'protocol') {
        this.setup.draw(ctx, addLogicalHit, this.callbacks.getBestHeat(), () => { this.overlay='none'; },
          cfg => this.callbacks.onStartProtocol({...cfg, practice:WX_TRIAL && !snapshot.protocolUnlocked}), this.callbacks.reduced());
      } else if (this.overlay === 'studio') {
        this.studio.draw(ctx,addLogicalHit,()=>{this.overlay='workshop';},this.callbacks.reduced(),this.callbacks.toggleEffects);
      } else if (this.overlay === 'review' && snapshot.protocol) {
        const p=snapshot.protocol;
        drawTurnReview(ctx,snapshot,addLogicalHit,()=>{this.overlay='none';},
          ()=>this.callbacks.onStartProtocol({...p.config,seed:p.seed,practice:true}));
      } else if (this.overlay === 'guide') {
        this.guide.draw(
          ctx,
          snapshot,
          addLogicalHit,
          () => { this.overlay = 'none'; },
          () => {
            this.buildTab = 'monsters';
            this.codexPage = 0;
            this.overlay = 'codex';
          },
        );
      } else if (this.overlay === 'nodes' && snapshot.protocol) {
        drawProtocolInfo(ctx,snapshot,addLogicalHit,()=>{this.overlay='none';},()=>{ this.openGuide('traps'); });
      } else if (snapshot.phase === 'MENU') {
        if (this.overlay === 'workshop') {
          this.drawWorkshopModal(ctx, addLogicalHit);
        } else if (this.overlay === 'rank') {
          this.drawRankModal(ctx, addLogicalHit, setLogicalAuthRect);
        } else if (this.overlay === 'codex') {
          this.drawBuildModal(ctx, snapshot, addLogicalHit);
        }
      } else {
        if (this.overlay === 'none' && (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING')) {
          drawNodes(ctx,snapshot);
        }
        if (this.overlay === 'none' && snapshot.phase === 'AIMING' && this.inspector.isOpen) {
          this.inspector.draw(ctx, addLogicalHit, () => this.openGuide(snapshot.protocol ? 'traps' : 'bosses'));
        }
        if (this.overlay === 'rank') {
          this.drawRankModal(ctx, addLogicalHit, setLogicalAuthRect);
        } else if (this.overlay === 'pause') {
          this.drawPauseModal(ctx,snapshot,addLogicalHit);
        } else if (this.overlay === 'build' || this.overlay === 'codex') {
          this.drawBuildModal(ctx,snapshot,addLogicalHit);
        } else if (snapshot.phase === 'PROTOCOL_SELECT' && snapshot.protocol) {
          drawProtocolChoices(ctx,snapshot,addLogicalHit,this.callbacks.onChooseProtocol);
        } else if (snapshot.phase === 'STARTER_SELECT') {
          this.drawStarterModal(ctx, snapshot, addLogicalHit);
        } else if (snapshot.phase === 'PERK_SELECT') {
          this.drawPerkModal(ctx, snapshot, addLogicalHit);
        } else if (snapshot.phase === 'REMODEL_SELECT') {
          this.drawRemodelModal(ctx, snapshot, addLogicalHit);
        } else if (snapshot.phase === 'EVENT_SELECT') {
          this.drawEventModal(ctx, snapshot, addLogicalHit);
        } else if (snapshot.phase === 'VICTORY_PROMPT') {
          this.drawVictoryModal(ctx, snapshot, addLogicalHit);
        } else if (snapshot.phase === 'GAME_OVER') {
          this.drawGameOverModal(ctx, snapshot, addLogicalHit);
        }
        if (
          this.overlay === 'none' &&
          !this.inspector.isOpen &&
          snapshot.protocol &&
          (snapshot.phase === 'AIMING' || snapshot.phase === 'PROTOCOL_SELECT')
        ) {
          const tip = this.tutorial.evaluate(snapshot, this.callbacks.getTiles?.() ?? []);
          if (tip) {
            drawProtocolTutorialBanner(
              ctx,
              tip,
              addLogicalHit,
              () => this.tutorial.dismissCurrent(),
              () => this.tutorial.skipAll(),
            );
          }
        }
      }
      ctx.restore();
    }

    // Draw screen-space Top HUD & Bottom Controls OUTSIDE playfield when margins exist
    if (snapshot.phase !== 'MENU' && this.overlay === 'none') {
      ctx.save();
      ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
      this.drawScreenTopBar(ctx, snapshot, layout, addScreenHit);
      if (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING') {
        this.drawScreenBottomBar(ctx, snapshot, layout, addScreenHit);
        this.hero.detail(ctx,snapshot,layout.cssWidth,layout.offsetY,this.callbacks.reduced());
      }
      ctx.restore();
    }

    const p = snapshot.protocol;
    if (p && p.owned.length > this.lastOwned && !this.callbacks.reduced()) {
      this.trapFlight = {at:Date.now(),mine:p.owned[p.owned.length-1]!,theirs:p.inherited[p.inherited.length-1]!};
    }
    this.lastOwned=p?.owned.length ?? 0;
    if (p && this.trapFlight && this.overlay==='none') {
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
    this.callbacks.syncAuthButtonRect(authRect);
  }

  private drawFullScreenMenuBackdrop(
    ctx: CanvasRenderingContext2D,
    layout: WxHudLayout,
  ): void {
    const grad = ctx.createLinearGradient(0, 0, layout.cssWidth, layout.cssHeight);
    grad.addColorStop(0, '#121836');
    grad.addColorStop(0.5, '#0c1024');
    grad.addColorStop(1, '#16102d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, layout.cssWidth, layout.cssHeight);

    // Soft neon street-pop ambient blobs (scale smoothly for unfolded wide screens)
    const blobBase = Math.max(150, Math.min(280, Math.max(layout.cssWidth, layout.cssHeight) * 0.24));
    const blobs: Array<[number, number, number, string]> = [
      [layout.cssWidth * 0.16, layout.cssHeight * 0.14, blobBase * 0.94, 'rgba(196, 255, 23, 0.10)'],
      [layout.cssWidth * 0.86, layout.cssHeight * 0.28, blobBase * 1.06, 'rgba(255, 36, 116, 0.11)'],
      [layout.cssWidth * 0.22, layout.cssHeight * 0.82, blobBase, 'rgba(0, 232, 212, 0.10)'],
    ];
    for (const [bx, by, r, color] of blobs) {
      const g = ctx.createRadialGradient(bx, by, 4, bx, by, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawMenu(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    menuH: number,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
    setLogicalAuthRect: (x: number, y: number, w: number, h: number) => void,
  ): void {
    const meta = this.callbacks.getMetaState();
    const bonuses = computeMetaBonuses(meta);
    const profile = this.callbacks.getPlayerProfile();
    const hero = HERO_DEFS[meta.selectedHero] ?? HERO_DEFS.inkling_ace;
    const weapon = EQUIP_DEFS[meta.equippedWeapon] ?? EQUIP_DEFS.splat_nozzle;
    const hLvl = Math.max(1, meta.heroLevels[hero.id] ?? 1);
    const wLvl = Math.max(1, meta.equipLevels[weapon.id] ?? 1);
    const extra = Math.max(0, menuH - 556);

    // Top bar: WeChat Login / Profile + Coins + Leaderboard + Mute button
    const topBarY = 4;
    const topBarH = 32;
    const topBarMid = topBarY + topBarH * 0.5;
    if (profile.authorized) {
      traceRoundedRect(ctx, 16, topBarY, 146, topBarH, 15);
      ctx.fillStyle = '#142a3f';
      ctx.fill();
      ctx.strokeStyle = '#00e8d4';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const avatar = this.callbacks.getPlayerAvatarImage();
      if (avatar) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(32, topBarMid, 10, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(avatar, 22, topBarMid - 10, 20, 20);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(32, topBarMid, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#00c9b7';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0b1024';
        ctx.font = `900 10.5px ${FONT_UI}`;
        ctx.fillText(Array.from(profile.nickName)[0] ?? '玩', 32, topBarMid + 0.5);
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 11.5px ${FONT_UI}`;
      ctx.fillText(fitSingleLineText(ctx, profile.nickName, 108), 46, topBarMid + 0.5);
    } else {
      traceRoundedRect(ctx, 16, topBarY, 146, topBarH, 15);
      ctx.fillStyle = '#0e3b28';
      ctx.fill();
      ctx.strokeStyle = '#07c160';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7dffb3';
      ctx.font = `800 12px ${FONT_UI}`;
      if (this.callbacks.onOpenSixWaveHome) {
        ctx.fillText('回六波短局', 89, topBarMid + 0.5);
        addHit(16, topBarY, 146, topBarH, this.callbacks.onOpenSixWaveHome);
      } else {
        ctx.fillText('本机玩家', 89, topBarMid + 0.5);
      }
    }

    traceRoundedRect(ctx, 168, topBarY, 80, topBarH, 15);
    ctx.fillStyle = '#251f12';
    ctx.fill();
    ctx.strokeStyle = '#ffea28';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const drewCoin = drawEmblem(ctx, 'coin', 175, topBarY + 7, 18);
    ctx.textAlign = drewCoin ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffea28';
    ctx.font = `900 11.5px ${FONT_UI}`;
    ctx.fillText(
      drewCoin ? `${formatNum(meta.inkCoins)}` : `币 ${formatNum(meta.inkCoins)}`,
      drewCoin ? 196 : 208,
      topBarMid + 0.5,
    );

    drawButton(ctx, 254, topBarY, 88, topBarH, '', '#1b2c4e', '#8ef6ff', '#00e8d4', 11.5, 15);
    const drewTrophy = drawEmblem(ctx, 'trophy', 263, topBarY + 7, 18);
    ctx.textAlign = drewTrophy ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8ef6ff';
    ctx.font = `800 11.5px ${FONT_UI}`;
    ctx.fillText('本机记录', drewTrophy ? 285 : 298, topBarMid + 0.5);
    addHit(254, topBarY, 88, topBarH, () => {
      this.openRank('roguelite');
    });

    drawButton(
      ctx,
      348,
      topBarY,
      36,
      topBarH,
      '',
      'rgba(24, 31, 56, 0.94)',
      snapshot.muted ? '#ff8aa8' : '#8ef6ff',
      '#4b5c8c',
      11.5,
      15,
    );
    if (!drawEmblem(ctx, snapshot.muted ? 'mute' : 'sound', 356, topBarY + 6, 20)) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = snapshot.muted ? '#ff8aa8' : '#8ef6ff';
      ctx.font = `800 11.5px ${FONT_UI}`;
      ctx.fillText(snapshot.muted ? '静' : '音', 366, topBarMid + 0.5);
    }
    addHit(348, topBarY, 36, topBarH, () => this.callbacks.onToggleMute());

    // Title
    const titleY = Math.round(topBarY + topBarH + 34 + Math.min(8, extra * 0.05));
    const subY = titleY + 32;
    ctx.save();
    ctx.translate(BOARD_WIDTH * 0.5, titleY);
    ctx.rotate(-0.03);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${extra >= 70 ? 40 : 36}px ${FONT_UI}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK_BORDER;
    ctx.strokeText('霓虹爆裂', 0, 0);
    const titleGrad = ctx.createLinearGradient(-90, -16, 90, 16);
    titleGrad.addColorStop(0, '#c4ff17');
    titleGrad.addColorStop(0.45, '#ffea28');
    titleGrad.addColorStop(1, '#ff3a8c');
    ctx.fillStyle = titleGrad;
    ctx.fillText('霓虹爆裂', 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#82f5ff';
    ctx.font = `800 11.5px ${FONT_UI}`;
    ctx.fillText(
      `肉鸽最高 ${formatNum(snapshot.bestRogueliteScore)} · 禅意最高 ${formatNum(snapshot.bestZenScore)}`,
      BOARD_WIDTH * 0.5,
      subY,
    );

    // Hero Stage Card with actual Hero Portrait & Weapon Icon
    const heroY = Math.round(subY + 14 + Math.min(6, extra * 0.04));
    const heroH = Math.round(106 + Math.min(36, extra * 0.24));
    traceRoundedRect(ctx, 20, heroY, BOARD_WIDTH - 40, heroH, 16);
    ctx.fillStyle = '#192140';
    ctx.fill();
    ctx.strokeStyle = hero.accentHex;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Portrait frame
    const portraitSize = Math.min(102, Math.max(76, heroH - 28));
    const portraitX = 32;
    const portraitY = Math.round(heroY + (heroH - portraitSize) * 0.5);
    traceRoundedRect(ctx, portraitX, portraitY, portraitSize, portraitSize, 14);
    ctx.fillStyle = '#0e1326';
    ctx.fill();
    ctx.strokeStyle = INK_BORDER;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    drawHeroPortrait(ctx,hero.id,portraitX,portraitY,portraitSize,
      {time:Date.now()/1000, reduced:this.callbacks.reduced(), closeUp:false});
    wxCollection.drawFrame(ctx,hero.id,portraitX,portraitY,portraitSize,this.callbacks.reduced());
    addHit(portraitX,portraitY,portraitSize,portraitSize,() => {
      this.studio.open(meta); this.overlay='studio';
    });

    // Hero name & level pill
    const infoX = portraitX + portraitSize + 12;
    const infoW = 368 - infoX;
    const heroRow1Y = heroY + Math.round(heroH * 0.22);
    const heroRow2MidY = heroY + Math.round(heroH * 0.5);
    const heroRow3Y = heroY + Math.round(heroH * 0.8);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 15px ${FONT_UI}`;
    ctx.fillText(fitSingleLineText(ctx, hero.name, Math.max(80, 294 - infoX - 6)), infoX, heroRow1Y);

    traceRoundedRect(ctx, 294, heroRow1Y - 10, 74, 20, 10);
    ctx.fillStyle = hero.accentHex;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = INK_BORDER;
    ctx.font = `900 10.5px ${FONT_UI}`;
    ctx.fillText(`Lv.${hLvl} · ${hero.title.slice(0, 2)}`, 331, heroRow1Y + 0.5);

    // Equipped weapon chip with icon
    traceRoundedRect(ctx, infoX, heroRow2MidY - 13, infoW, 26, 9);
    ctx.fillStyle = '#11172d';
    ctx.fill();
    const wepImg = getArtImage(`equip_${weapon.id}`);
    if (wepImg) {
      ctx.drawImage(wepImg, infoX + 5, heroRow2MidY - 11, 22, 22);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#dce8ff';
    ctx.font = `700 11.5px ${FONT_UI}`;
    const wepTextX = wepImg ? infoX + 32 : infoX + 8;
    ctx.fillText(
      fitSingleLineText(ctx, `${weapon.name} Lv.${wLvl}`, Math.max(60, 368 - wepTextX - 6)),
      wepTextX,
      heroRow2MidY + 0.5,
    );

    // Bonus summary + Workshop button
    const bonusParts: string[] = [];
    if (bonuses.bonusBalls > 0) bonusParts.push(`弹珠+${bonuses.bonusBalls}`);
    if (bonuses.damageMult > 1) bonusParts.push(`伤害+${Math.round((bonuses.damageMult - 1) * 100)}%`);
    if (bonuses.bonusCritChance > 0) bonusParts.push(`暴击+${Math.round(bonuses.bonusCritChance * 100)}%`);
    ctx.fillStyle = '#7bf5ff';
    ctx.font = `800 10.5px ${FONT_UI}`;
    ctx.fillText(
      fitSingleLineText(ctx, bonusParts.slice(0, 2).join(' · ') || '基础战力就绪', Math.max(60, 262 - infoX - 6)),
      infoX,
      heroRow3Y,
    );

    drawButton(ctx, 262, heroRow3Y - 12, 106, 24, '', '#c4ff17', INK_BORDER, INK_BORDER, 11.5, 9);
    const drewMach = drawEmblem(ctx, 'machine', 269, heroRow3Y - 9, 18);
    ctx.textAlign = drewMach ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK_BORDER;
    ctx.font = `900 11.5px ${FONT_UI}`;
    ctx.fillText('潮玩工坊', drewMach ? 290 : 315, heroRow3Y + 0.5);
    addHit(260, heroRow3Y - 15, 110, 30, () => {
      this.overlay = 'workshop';
    });

    // Crisis Tier selector (I - V)
    const tierLabelY = Math.round(heroY + heroH + 16 + Math.min(5, extra * 0.035));
    const tierPillY = tierLabelY + 13;
    const tierPillH = Math.round(46 + Math.min(12, extra * 0.08));
    ctx.textAlign = 'left';
    ctx.fillStyle = '#b9c8e8';
    ctx.font = `700 11.5px ${FONT_UI}`;
    ctx.fillText('肉鸽危机阶梯（15波通关解锁下一级）', 22, tierLabelY);

    const pillW = 68;
    const gap = 5;
    const startX = 20;
    for (let t = 1; t <= 5; t++) {
      const cfg = CRISIS_TIERS[t]!;
      const unlocked = t <= snapshot.unlockedTier;
      const selected = t === this.selectedTier;
      const px = startX + (t - 1) * (pillW + gap);
      const py = tierPillY;
      traceRoundedRect(ctx, px, py, pillW, tierPillH, 11);
      ctx.fillStyle = selected ? '#183f52' : unlocked ? '#18203a' : '#121626';
      ctx.fill();
      ctx.strokeStyle = selected ? '#00e8d4' : unlocked ? '#3c4a73' : '#262d47';
      ctx.lineWidth = selected ? 2.2 : 1.4;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = unlocked ? '#ffffff' : '#6c789c';
      ctx.font = `800 12px ${FONT_UI}`;
      ctx.fillText(`危机${romanTier(t)}`, px + pillW * 0.5, py + Math.round(tierPillH * 0.35));
      ctx.fillStyle = selected ? '#8ef6ff' : '#96a8cc';
      ctx.font = `700 10px ${FONT_UI}`;
      ctx.fillText(unlocked ? `×${cfg.scoreMult}` : '未解锁', px + pillW * 0.5, py + Math.round(tierPillH * 0.72));

      if (unlocked) {
        const tierNum = t;
        addHit(px, py, pillW, tierPillH, () => {
          this.selectedTier = tierNum;
        });
      }
    }

    // Mode 1: Roguelite
    const rgY = Math.round(tierPillY + tierPillH + 14 + Math.min(5, extra * 0.035));
    const rgH = Math.round(92 + Math.min(36, extra * 0.24));
    traceRoundedRect(ctx, 20, rgY, BOARD_WIDTH - 40, rgH, 16);
    const rgGrad = ctx.createLinearGradient(20, rgY, 380, rgY + rgH);
    rgGrad.addColorStop(0, '#321c56');
    rgGrad.addColorStop(1, '#1c2042');
    ctx.fillStyle = rgGrad;
    ctx.fill();
    ctx.strokeStyle = '#ff2474';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    traceRoundedRect(ctx, 294, rgY + 14, 72, 22, 11);
    ctx.fillStyle = 'rgba(255, 36, 116, 0.25)';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8bb8';
    ctx.font = `800 11px ${FONT_UI}`;
    ctx.fillText('流派闯关', 330, rgY + 25.5);

    const rgIconSize = extra >= 60 ? 54 : 48;
    const drewRgIcon = drawEmblem(ctx, 'storm_matrix', 32, Math.round(rgY + (rgH - rgIconSize) * 0.5), rgIconSize);
    const rgTextX = drewRgIcon ? 32 + rgIconSize + 10 : 38;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 20px ${FONT_UI}`;
    ctx.fillText('涂地肉鸽挑战', rgTextX, rgY + Math.round(rgH * 0.36));
    ctx.fillStyle = '#d8c8f5';
    ctx.font = `700 11.5px ${FONT_UI}`;
    ctx.fillText(
      `危机 ${romanTier(this.selectedTier)} · 流派觉醒 · 三槽连招 · 武器改造`,
      rgTextX,
      rgY + Math.round(rgH * 0.72),
    );
    addHit(20, rgY, BOARD_WIDTH - 40, rgH, () =>
      this.callbacks.onStartMode('roguelite', this.selectedTier),
    );

    const zenY = Math.round(rgY + rgH + 12 + Math.min(5, extra * 0.035));
    const zenH = Math.round(86 + Math.min(34, extra * 0.23));
    const trial = WX_TRIAL && !snapshot.protocolUnlocked;
    const unlocked = snapshot.protocolUnlocked || trial;
    const best = this.callbacks.getBestHeat();
    const cards = [
      {x:20, tint:'#c4ff17', fill:'#163a42',icon:'prism_rainbow', title:'禅意泼墨',
        sub:'无限护盾', tap:() => this.callbacks.onStartMode('zen',1)},
      {x:204, tint:unlocked?'#ff9464':'#b8a9cf',fill:unlocked?'#462239':'#28223a',icon:'fusion_inferno',title:'逆火协议',
        sub:trial ? '试玩 · 不计排名' : unlocked ? (best===null?'自选热力':'最高 '+best+' 热') : '通关危机 V 解锁',
        tap:()=>{ if (unlocked) this.showSetup(); else this.lockedUntil=Date.now()+2200; }},
    ];
    for (const card of cards) {
      box(ctx,card.x,zenY,176,zenH,card.fill,card.tint,15);
      drawEmblem(ctx,card.icon,card.x+10,zenY+zenH/2-21,42);
      label(ctx,card.title,card.x+59,zenY+zenH/2-11,18,card.tint);
      label(ctx,card.sub,card.x+59,zenY+zenH/2+14,12,'#d9e4fd');
      addHit(card.x,zenY,176,zenH,card.tap);
    }

    // Footer Codex button + concise tip
    const footerH = extra >= 60 ? 38 : 36;
    const footerY = Math.round(zenY + zenH + 12 + Math.min(5, extra * 0.035));
    drawButton(ctx, 20, footerY, 142, footerH, '', '#1b264a', '#ffea8a', '#6480d6', 12, 12);
    const drewBook = drawEmblem(ctx, 'book', 30, footerY + Math.round((footerH - 18) * 0.5), 18);
    ctx.textAlign = drewBook ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffea8a';
    ctx.font = `800 12px ${FONT_UI}`;
    ctx.fillText('怪物与流派图鉴', drewBook ? 53 : 91, footerY + footerH * 0.5 + 0.5);
    addHit(18, footerY - 2, 146, footerH + 4, () => {
      this.buildTab = 'monsters';
      this.codexPage = 0;
      this.overlay = 'codex';
    });

    if (Date.now()<this.lockedUntil) label(ctx,'击败危机 V 第 15 波首领',275,footerY+footerH/2,12,'#ffcf9f','center');
    else {
      action(ctx,addHit,170,footerY,100,footerH,'试射场',()=>{this.studio.open(meta);this.overlay='studio';},'#213052','#99eaff',13);
      action(ctx,addHit,278,footerY,102,footerH,'收藏  '+wxCollection.balance,()=>{this.overlay='collection';},'#33254b','#edc4ff',13);
    }
  }

  private drawWorkshopModal(
    ctx: CanvasRenderingContext2D,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const meta = this.callbacks.getMetaState();

    traceRoundedRect(ctx, 12, 20, BOARD_WIDTH - 24, BOARD_HEIGHT - 40, 18);
    ctx.fillStyle = '#151b34';
    ctx.fill();
    ctx.strokeStyle = '#00e8d4';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Header
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 18px ${FONT_UI}`;
    ctx.fillText('潮玩工坊', 28, 46);
    action(ctx,addHit,118,29,84,34,'试射场',()=>{this.studio.open(meta); this.overlay='studio';},'#243859','#91f5f0');

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffea28';
    ctx.font = `900 12.5px ${FONT_UI}`;
    ctx.fillText(`喷墨币 ${formatNum(meta.inkCoins)}`, 330, 46);

    drawButton(ctx, 342, 32, 32, 28, '✕', '#263052', '#ffffff', INK_BORDER, 14, 9);
    addHit(338, 28, 40, 36, () => {
      this.overlay = 'none';
    });

    // Tabs
    const tabs: Array<{ id: 'heroes' | 'weapons' | 'charms'; label: string }> = [
      { id: 'heroes', label: '英雄' },
      { id: 'weapons', label: '武器' },
      { id: 'charms', label: '护符' },
    ];
    const tabW = 112;
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i]!;
      const tx = 24 + i * (tabW + 8);
      const active = this.workshopTab === t.id;
      drawButton(
        ctx,
        tx,
        68,
        tabW,
        30,
        t.label,
        active ? '#00c9b7' : '#202848',
        active ? INK_BORDER : '#c5d4f5',
        INK_BORDER,
        12.5,
        9,
      );
      addHit(tx, 68, tabW, 30, () => {
        this.workshopTab = t.id;
      });
    }

    // List items (up to 6 visible compact cards)
    const startY = 104;
    if (this.workshopTab === 'heroes') {
      const cardH = 74;
      const gap = 6;
      for (let i = 0; i < HERO_LIST.length; i++) {
        const h = HERO_LIST[i]!;
        const y = startY + i * (cardH + gap);
        const lvl = meta.heroLevels[h.id] ?? 0;
        const unlocked = lvl > 0;
        const selected = meta.selectedHero === h.id;
        const cost = getHeroActionCost(meta, h.id);

        traceRoundedRect(ctx, 22, y, BOARD_WIDTH - 44, cardH, 12);
        ctx.fillStyle = selected ? '#212c52' : '#1a203b';
        ctx.fill();
        ctx.strokeStyle = selected ? h.accentHex : '#323f6b';
        ctx.lineWidth = selected ? 2.2 : 1.2;
        ctx.stroke();

        drawHeroPortrait(ctx,h.id,27,y+7,60,{time:Date.now()/1000,closeUp:true,reduced:this.callbacks.reduced()});
        addHit(24,y+3,64,66,()=>{this.studio.open({...meta,selectedHero:h.id});this.overlay='studio';});

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 13px ${FONT_UI}`;
        ctx.fillText(`${h.name} ${unlocked ? `Lv.${lvl}/${HERO_MAX_LEVEL}` : '未解锁'}`, 92, y + 20);

        ctx.fillStyle = '#b9c9eb';
        ctx.font = `700 10.5px ${FONT_UI}`;
        drawWrappedText(ctx, `${h.passiveTitle}：${h.passiveDesc}`, 92, y + 39, 180, 14, 2);

        // Action buttons
        if (cost !== null) {
          const canAfford = meta.inkCoins >= cost;
          drawButton(
            ctx,
            280,
            y + 12,
            88,
            24,
            `${unlocked ? '升级' : '解锁'} ${cost}`,
            canAfford ? '#ffea28' : '#2a314d',
            canAfford ? INK_BORDER : '#7987ad',
            INK_BORDER,
            10.5,
            8,
          );
          if (canAfford) {
            addHit(280, y + 10, 88, 28, () => {
              this.callbacks.onUpgradeHero(h.id);
            });
          }
        }
        if (unlocked) {
          drawButton(
            ctx,
            280,
            y + 42,
            88,
            24,
            selected ? '已出战' : '出战',
            selected ? '#1d4d48' : '#00e8d4',
            selected ? '#92ffdf' : INK_BORDER,
            INK_BORDER,
            10.5,
            8,
          );
          if (!selected) {
            addHit(280, y + 40, 88, 28, () => {
              this.callbacks.onSelectHero(h.id);
            });
          }
        }
      }
    } else {
      const slot = this.workshopTab === 'weapons' ? 'weapon' : 'charm';
      const list = EQUIP_LIST.filter((e) => e.slot === slot);
      const cardH = 88;
      const gap = 8;
      for (let i = 0; i < list.length; i++) {
        const eq = list[i]!;
        const y = startY + i * (cardH + gap);
        const lvl = meta.equipLevels[eq.id] ?? 0;
        const unlocked = lvl > 0;
        const equipped = meta.equippedWeapon === eq.id || meta.equippedCharm === eq.id;
        const cost = getEquipActionCost(meta, eq.id);

        traceRoundedRect(ctx, 22, y, BOARD_WIDTH - 44, cardH, 12);
        ctx.fillStyle = equipped ? '#212c52' : '#1a203b';
        ctx.fill();
        ctx.strokeStyle = equipped ? '#c4ff17' : '#323f6b';
        ctx.lineWidth = equipped ? 2.2 : 1.2;
        ctx.stroke();

        const img = getArtImage(`equip_${eq.id}`);
        if (img) {
          ctx.drawImage(img, 30, y + 16, 54, 54);
        }

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 13px ${FONT_UI}`;
        ctx.fillText(`${eq.name} ${unlocked ? `Lv.${lvl}/${EQUIP_MAX_LEVEL}` : '未解锁'}`, 92, y + 22);

        ctx.fillStyle = '#b9c9eb';
        ctx.font = `700 10.5px ${FONT_UI}`;
        drawWrappedText(ctx, WEAPON_TEXT[eq.id] ?? eq.desc, 92, y + 44, 180, 15, 2);

        if (cost !== null) {
          const canAfford = meta.inkCoins >= cost;
          drawButton(
            ctx,
            280,
            y + 14,
            88,
            26,
            `${unlocked ? '升级' : '锻造'} ${cost}`,
            canAfford ? '#ffea28' : '#2a314d',
            canAfford ? INK_BORDER : '#7987ad',
            INK_BORDER,
            10.5,
            8,
          );
          if (canAfford) {
            addHit(280, y + 12, 88, 30, () => {
              this.callbacks.onUpgradeEquip(eq.id);
            });
          }
        }
        if (unlocked) {
          drawButton(
            ctx,
            280,
            y + 48,
            88,
            26,
            equipped ? '已装备' : '穿戴',
            equipped ? '#1d4d48' : '#00e8d4',
            equipped ? '#92ffdf' : INK_BORDER,
            INK_BORDER,
            10.5,
            8,
          );
          if (!equipped) {
            addHit(280, y + 46, 88, 30, () => {
              this.callbacks.onEquipItem(eq.id);
            });
          }
        }
      }
    }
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
    const gap = 4, btnW = tight ? 28 : 31;
    const pauseX = barRight-btnW, muteX=pauseX-btnW-gap, buildW=tight?37:52, buildX=muteX-buildW-gap;
    const heroSize=34, hpX=barLeft+heroSize+gap, hpW=tight?50:64;
    const waveX=hpX+hpW+gap, waveW=buildX-waveX-gap;
    this.hero.draw(ctx,snapshot,barLeft,barY-2,heroSize,this.callbacks.reduced());
    wxCollection.drawFrame(ctx,snapshot.heroId,barLeft,barY-2,heroSize,this.callbacks.reduced());
    box(ctx,hpX,barY,hpW,barH,'#192039',snapshot.coreHealth<=1 && !snapshot.coreShield?'#ff627d':'#425181',8);
    if (snapshot.mode==='zen') label(ctx,'盾 ∞',hpX+hpW/2,barY+16,13,'#cdff84','center');
    else {
      const half=hpW/2;
      drawEmblem(ctx,'heart',hpX+2,barY+8,14);
      drawEmblem(ctx,'shield',hpX+half+1,barY+8,14);
      label(ctx,String(snapshot.coreHealth),hpX+half-4,barY+16,12,'#ffb3c6','right',12);
      label(ctx,String(snapshot.coreShield),hpX+hpW-4,barY+16,12,'#a8eeff','right',12);
    }
    box(ctx,waveX,barY,waveW,barH,'#161e37','#3b4771',8);
    const topLine='第 '+snapshot.wave+' 波'+(snapshot.protocol?' · '+snapshot.protocol.heat+' 热':'');
    label(ctx,topLine,waveX+waveW/2,barY+8,11,'#92f3ec','center',waveW-7);
    label(ctx,formatNum(snapshot.score),waveX+waveW/2,barY+22,12,'#fff','center',waveW-7);

    const buildLabel = snapshot.mode === 'zen' ? '图鉴' : '构筑';
    const buildIcon = snapshot.mode === 'zen' ? 'book' : 'bag';
    drawButton(ctx, buildX, barY, buildW, barH, '', 'rgba(24, 31, 56, 0.94)', '#c4ff17', '#4b5c8c', 11, 9);
    const drewBag = !tight && drawEmblem(ctx, buildIcon, buildX + 4, barY + 6, 18);
    ctx.textAlign = drewBag ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c4ff17';
    ctx.font = `800 11px ${FONT_UI}`;
    ctx.fillText(buildLabel, drewBag ? buildX + 24 : buildX + buildW * 0.5, barY + barH * 0.5);
    addHit(buildX, barY, buildW, barH, () => {
      this.buildTab = snapshot.mode === 'zen' ? 'monsters' : 'build';
      this.codexPage = 0;
      this.overlay = 'build';
    });

    drawButton(
      ctx,
      muteX,
      barY,
      btnW,
      barH,
      '',
      'rgba(24, 31, 56, 0.94)',
      snapshot.muted ? '#ff8aa8' : '#8ef6ff',
      '#4b5c8c',
      11.5,
      9,
    );
    if (!drawEmblem(ctx, snapshot.muted ? 'mute' : 'sound', muteX + (btnW - 20) * 0.5, barY + 5, 20)) {
      ctx.textAlign = 'center';
      ctx.fillStyle = snapshot.muted ? '#ff8aa8' : '#8ef6ff';
      ctx.font = `800 11.5px ${FONT_UI}`;
      ctx.fillText(snapshot.muted ? '静' : '音', muteX + btnW * 0.5, barY + barH * 0.5);
    }
    addHit(muteX, barY, btnW, barH, () => this.callbacks.onToggleMute());

    drawButton(ctx, pauseX, barY, btnW, barH, '', 'rgba(24, 31, 56, 0.94)', '#ffffff', '#4b5c8c', 12, 9);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(pauseX + btnW * 0.5 - 5, barY + 9, 3.5, 12);
    ctx.fillRect(pauseX + btnW * 0.5 + 1.5, barY + 9, 3.5, 12);
    addHit(pauseX, barY, btnW, barH, () => {
      this.overlay = 'pause';
    });

    // Sub-bar (Boss alert & Combo) cleanly inside top of playfield
    const playing = snapshot.phase==='AIMING' || snapshot.phase==='FIRING';
    if (!playing) return;
    const subY = layout.offsetY + 2 * layout.scale;
    const statH=snapshot.protocol ? Math.min(22,22*layout.scale) : 22;
    if (snapshot.protocol) {
      const p=snapshot.protocol;
      const h=22*layout.scale;
      const ty=layout.offsetY+27*layout.scale;
      const last = p.oathResult;
      const verdict=last && last.wave===snapshot.wave-1 ? (last.success?'履约 ✓':'失约') : '';
      const status=snapshot.assisted?'辅助':verdict || (p.config.practice?(snapshot.protocolUnlocked?'复盘':'试玩'):p.embers+' 火种');
      box(ctx,barLeft,ty,barW,h,'#231f36','#824752',6);
      label(ctx,status,barLeft+8,ty+h/2,11,'#ffb579','left',60);
      const goal=p.route==='oath' && OATHS[snapshot.wave]?.goal;
      label(ctx,goal ? '险约 · '+goal : p.hint || '点击查看机关',barLeft+72,ty+h/2,11,'#ffe2c5','left',barW-118);
      label(ctx,'机关 ›',barRight-6,ty+h/2,11,'#78f5e6','right');
      if (snapshot.phase==='AIMING') addHit(barLeft,ty,barW,h+2,()=>{this.overlay='nodes';});
    } else if (snapshot.assisted) {
      label(ctx,'辅助',barRight-104,subY+10,11,'#ffc46f','right');
    }
    if (snapshot.bossTurnsLeft !== null) {
      const warnText =
        snapshot.bossTurnsLeft > 1
          ? `${snapshot.bossName ?? '首领'} · ${snapshot.bossTurnsLeft}回合后狂暴`
          : `本轮狂暴 -${snapshot.bossAttack}`;
      traceRoundedRect(ctx, barLeft, subY, Math.min(194,barW-98), statH, statH/2);
      ctx.fillStyle = snapshot.bossTurnsLeft <= 2 ? '#c41c50' : 'rgba(74, 20, 50, 0.92)';
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffe994';
      ctx.font = `800 10.5px ${FONT_UI}`;
      ctx.fillText(warnText, barLeft + 8, subY + statH/2, Math.min(180,barW-110));
    }

    if (snapshot.combo >= 2 && (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING')) {
      traceRoundedRect(ctx, barRight - 92, subY, 92, statH, statH/2);
      ctx.fillStyle = snapshot.combo >= 20 ? '#ff2474' : '#ffea28';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = snapshot.combo >= 20 ? '#ffffff' : '#120c1a';
      ctx.font = `900 11px ${FONT_UI}`;
      ctx.fillText(`COMBO ×${snapshot.combo}`, barRight - 46, subY + statH/2);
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
    const ctrlY =
      availBottom >= 44
        ? boardBottom + 8
        : Math.max(boardBottom - 36, layout.cssHeight - layout.safeBottom - 38);
    const ctrlH = 34;

    const pct = Math.max(0, Math.min(100, Math.floor(snapshot.overdriveCharge)));
    const ultName =
      snapshot.starterCore && STARTER_CORES[snapshot.starterCore]
        ? STARTER_CORES[snapshot.starterCore].ultimateName
        : '霓虹超载';

    const isFiring = snapshot.phase === 'FIRING';
    let odX = barLeft + 36;
    let odW = barW - 72;

    if (isFiring) {
      drawButton(
        ctx,
        barLeft,
        ctrlY,
        56,
        ctrlH,
        snapshot.fastForward ? '2.5×开' : '2.5×',
        snapshot.fastForward ? '#c4ff17' : '#1d2542',
        snapshot.fastForward ? INK_BORDER : '#e4eeff',
        INK_BORDER,
        11.5,
        10,
      );
      addHit(barLeft, ctrlY, 56, ctrlH, () => this.callbacks.onToggleFastForward());

      drawButton(ctx, barLeft + 61, ctrlY, 52, ctrlH, '速结', '#29204a', '#ffe596', INK_BORDER, 11.5, 10);
      addHit(barLeft + 61, ctrlY, 52, ctrlH, () => this.callbacks.onQuickFinish());

      drawButton(ctx, barLeft + 118, ctrlY, 52, ctrlH, '召回', '#3b1b32', '#ffd6e4', INK_BORDER, 11.5, 10);
      addHit(barLeft + 118, ctrlY, 52, ctrlH, () => this.callbacks.onRecall());

      odX = barLeft + 176;
      odW = Math.max(120, barLeft + barW - odX);
    }

    if (snapshot.overdriveBoost) {
      const palette=coreLight(snapshot.starterCore);
      const ready=snapshot.overdriveReady;
      const color=ready ? '#fcff47' : palette.light;
      traceRoundedRect(ctx,odX,ctrlY,odW,ctrlH,10);
      ctx.fillStyle=ready?'#8b1248':palette.dark;ctx.fill();
      ctx.lineWidth=2;ctx.strokeStyle=color;ctx.stroke();
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='900 13px '+FONT_UI;ctx.fillStyle='#fff';
      const bonus=snapshot.starterCore==='thunder_core' ? '暴击率 +30%' :
        snapshot.starterCore==='phantom_core' ? '穿透分身' : '聚变重爆';
      const title=ready ? '再放 · 威力 '+snapshot.overdrivePower+'%' :
        '弹伤 ×'+Number(snapshot.overdriveBoost.toFixed(2))+'  '+(snapshot.overdrivePending ? (isFiring?'等待命中':'发射触发') : bonus);
      const meter=isFiring && !ready;
      ctx.fillText(title,odX+(odW-(meter?36:0))/2,ctrlY+16,odW-(meter?46:12));
      if(meter){
        ctx.fillStyle=color;ctx.font='800 11px '+FONT_UI;
        ctx.fillText(pct+'%',odX+odW-22,ctrlY+16);
      }
      ctx.fillStyle=color;
      ctx.fillRect(odX+9,ctrlY+ctrlH-5,(odW-18)*(snapshot.overdriveArmed?1:pct/100),3);
      if(ready) addHit(odX,ctrlY,odW,ctrlH,()=>this.callbacks.onOverdrive());
      return;
    }

    traceRoundedRect(ctx, odX, ctrlY, odW, ctrlH, 12);
    ctx.fillStyle = '#14192e';
    ctx.fill();

    const fillW = Math.round(((snapshot.overdriveArmed ? 100 : pct) / 100) * odW);
    if (fillW > 2) {
      ctx.save();
      traceRoundedRect(ctx, odX, ctrlY, odW, ctrlH, 12);
      ctx.clip();
      ctx.fillStyle = snapshot.overdriveReady ? '#ff2474' : '#00b8c9';
      ctx.fillRect(odX, ctrlY, fillW, ctrlH);
      ctx.restore();
    }
    traceRoundedRect(ctx, odX, ctrlY, odW, ctrlH, 12);
    ctx.strokeStyle = snapshot.overdriveReady ? '#ffea28' : '#4a5a8a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 12px ${FONT_UI}`;
    const label = snapshot.overdrivePending
      ? (isFiring ? "等待命中" : "已蓄能 · 发射触发")
      : snapshot.overdriveArmed
      ? '黄金火球已蓄能！'
      : snapshot.overdriveReady
        ? snapshot.overdrivePower < 100
          ? `再放 · 威力 ${snapshot.overdrivePower}%`
          : `${ultName} · 点我释放！`
        : `${ultName} ${pct}%`;
    ctx.fillText(label, odX + odW * 0.5, ctrlY + ctrlH * 0.5 + 0.5);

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
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffea28';
    ctx.font = `900 22px ${FONT_UI}`;
    ctx.fillText(cleanText(title), BOARD_WIDTH * 0.5, 54);

    if (subtitle) {
      ctx.fillStyle = '#b4c5e8';
      ctx.font = `700 11.5px ${FONT_UI}`;
      ctx.fillText(cleanText(subtitle), BOARD_WIDTH * 0.5, 78);
    }

    const cardW = BOARD_WIDTH - 32;
    const cardH = Math.min(136,Math.floor(466/Math.max(1,items.length))-10);
    const gap = 10;
    const startY = items.length===2 ? 148 : 98;

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const x = 16;
      const y = startY + i * (cardH + gap);
      traceRoundedRect(ctx, x, y, cardW, cardH, 14);
      ctx.fillStyle = item.recommended ? '#222b4f' : '#18203c';
      ctx.fill();
      ctx.strokeStyle = item.recommended ? '#c4ff17' : item.accent;
      ctx.lineWidth = item.recommended ? 2.8 : 1.8;
      ctx.stroke();

      // Hand-drawn vector emblem badge
      traceRoundedRect(ctx, x + 11, y + 10, 32, 32, 9);
      ctx.fillStyle = 'rgba(11, 16, 34, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      const hasIcon = drawEmblem(ctx, item.id, x + 13, y + 12, 28);
      if (!hasIcon) {
        ctx.beginPath();
        ctx.arc(x + 27, y + 26, 7, 0, Math.PI * 2);
        ctx.fillStyle = item.accent;
        ctx.fill();
      }
      const nameX = x + 50;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 15px ${FONT_UI}`;
      const cleanName = cleanText(item.name);
      ctx.fillText(cleanName, nameX, y + 26);

      if (item.recommended) {
        const nameW = ctx.measureText(cleanName).width;
        const badgeX = Math.min(x + cardW - 134, nameX + nameW + 8);
        traceRoundedRect(ctx, badgeX, y + 16, 44, 19, 9.5);
        ctx.fillStyle = '#c4ff17';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = INK_BORDER;
        ctx.font = `900 10.5px ${FONT_UI}`;
        ctx.fillText('推荐', badgeX + 22, y + 26);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#8ef6ff';
      ctx.font = `800 11px ${FONT_UI}`;
      ctx.fillText(cleanText(item.tag), x + cardW - 14, y + 26);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#d3e1ff';
      ctx.font = `700 12px ${FONT_UI}`;
      drawWrappedText(ctx, cleanText(item.desc), x + 14, y + 50, cardW - 28, 16, 2);

      if (item.extra) {
        ctx.fillStyle = item.recommended ? '#d8ff72' : '#ffd87a';
        ctx.font = `800 11px ${FONT_UI}`;
        drawWrappedText(ctx, cleanText(item.extra), x + 14, y + 92, cardW - 28, 15, 2);
      }

      addHit(x, y, cardW, cardH, item.onPick);
    }

    if (footer) {
      const fy = startY + items.length * (cardH + gap);
      drawButton(
        ctx,
        36,
        fy,
        BOARD_WIDTH - 72,
        40,
        footer.label,
        footer.enabled ? '#1a364d' : '#191f33',
        footer.enabled ? '#d8faff' : '#6c7a9c',
        footer.enabled ? '#00e8d4' : '#354060',
        13,
        12,
      );
      if (footer.enabled) {
        addHit(36, fy, BOARD_WIDTH - 72, 40, footer.onClick);
      }
    }
  }

  private drawStarterModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const advised = coreAdvice(snapshot.equippedWeapon);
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
      showBounty ? '各流派独立悬赏，每达成一档获得 5 晶核' : '决定本局核心特性与终极超载大招',
      snapshot.starterChoices.map((c) => ({
        id: c.id,
        name: c.name,
        tag: showBounty ? coreTag(c.id) : c.subtitle,
        desc: snapshot.protocol && c.id==='thunder_core' ? '暴击连锁跳电。打死橙标怪后，本轮弹珠对首领伤害 +35%。'
          : c.id==='fusion_core' ? '初始巨力重锤，开局额外获得 15% 超载能量。' : CORE_TEXT[c.id] ?? c.description,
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
    this.drawChoiceCards(
      ctx,
      snapshot.chamberTheme?.title ?? '词条进化 · 3选1',
      (snapshot.protocol?.oathResult?.wave===snapshot.wave-1 ? snapshot.protocol.oathResult.text : null)
        ?? snapshot.chamberTheme?.subtitle ?? '挑选技能强化本局流派',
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
          tag: `${SCHOOL_LABELS[c.school]} · Lv.${nextLvl}`,
          desc: PERK_TEXT[c.id] ?? c.description,
          extra: synHint
            ? synHint
            : rec?.id === c.id
              ? `推荐理由：${rec.reason}`
              : c.circuitDesc,
          accent,
          recommended: rec?.id === c.id,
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
      '武器形态改造 · 3选1',
      '重塑武器弹道特性',
      snapshot.remodelChoices.map((r) => ({
        id: r.id,
        name: r.name,
        tag: r.tag,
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
      snapshot.endlessAbyss ? '深渊战术 · 3选1' : '战后补给 · 3选1',
      `生命 ${snapshot.coreHealth}/${snapshot.maxCoreHealth}  ·  护盾 ${snapshot.coreShield}/${snapshot.maxCoreShield}`,
      list.map((ev) => ({
        id: ev.id,
        name: ev.name,
        tag: snapshot.endlessAbyss ? '5波生效' : '立即生效',
        desc: snapshot.endlessAbyss
          ? (ABYSS_TEXT[ev.id] ?? ev.description)
          : (EVENT_TEXT[ev.id] ?? ev.description),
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

    traceRoundedRect(ctx, 12, 18, BOARD_WIDTH - 24, BOARD_HEIGHT - 36, 18);
    ctx.fillStyle = '#151b34';
    ctx.fill();
    ctx.strokeStyle = '#00e8d4';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 17px ${FONT_UI}`;
    ctx.fillText(inRun ? '局内构筑 & 图鉴' : '怪物与流派图鉴', 28, 44);

    drawButton(ctx, 224, 30, 108, 28, '逆火百科 ›', '#233056', '#8ef6ff', INK_BORDER, 11.5, 9);
    addHit(224, 30, 108, 28, () => {
      this.openGuide('traps');
    });

    drawButton(ctx, 342, 30, 32, 28, '✕', '#263052', '#ffffff', INK_BORDER, 14, 9);
    addHit(338, 26, 40, 36, () => {
      this.overlay = 'none';
    });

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
        66,
        tabW,
        28,
        t.label,
        active ? '#00c9b7' : '#202848',
        active ? INK_BORDER : '#c5d4f5',
        INK_BORDER,
        12,
        9,
      );
      addHit(tx, 66, tabW, 28, () => {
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
      drawButton(ctx, 70, BOARD_HEIGHT - 74, BOARD_WIDTH - 140, 36, '返回战斗', '#c4ff17', INK_BORDER, INK_BORDER, 13.5, 11);
      addHit(70, BOARD_HEIGHT - 74, BOARD_WIDTH - 140, 36, () => {
        this.overlay = 'none';
      });
      return;
    }

    let y = 104;
    // 1. Starter Core section (only when selected — zero blank box before starter pick!)
    const core = snapshot.starterCore ? STARTER_CORES[snapshot.starterCore] : null;
    if (core) {
      traceRoundedRect(ctx, 24, y, BOARD_WIDTH - 48, 64, 12);
      ctx.fillStyle = '#1d2647';
      ctx.fill();
      ctx.strokeStyle = '#00e8d4';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawEmblem(ctx, core.id, 32, y + 17, 30);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 13px ${FONT_UI}`;
      ctx.fillText(core.name, 68, y + 16);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffea28';
      ctx.font = `800 11px ${FONT_UI}`;
      ctx.fillText(`大招：${core.ultimateName}`, BOARD_WIDTH - 34, y + 16);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#b9c9eb';
      ctx.font = `700 10.5px ${FONT_UI}`;
      drawWrappedText(
        ctx,
        CORE_TEXT[core.id] ?? cleanText(core.description),
        68,
        y + 34,
        BOARD_WIDTH - 104,
        14,
        2,
      );
      y += 72;
    }

    // 2. Interactive 3-Slot Core Circuit (弹道 -> 触发 -> 效果)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8ef6ff';
    ctx.font = `900 12px ${FONT_UI}`;
    ctx.fillText('我的连招（点击词条可切换装配）', 24, y + 6);
    y += 18;

    const ownedPerks = (Object.keys(snapshot.perks) as PerkId[]).filter((id) => snapshot.perks[id] > 0);
    const slotMeta: Array<{
      idx: CircuitSlotIndex;
      role: 'modifier' | 'trigger' | 'payload';
      title: string;
      emptyTip: string;
      color: string;
    }> = [
      { idx: 0, role: 'modifier', title: '槽① 弹道', emptyTip: '改变弹珠走法，放大连招', color: '#5ce1ff' },
      { idx: 1, role: 'trigger', title: '槽② 触发', emptyTip: '决定何时触发下游技能', color: '#ffea28' },
      { idx: 2, role: 'payload', title: '槽③ 效果', emptyTip: '触发后释放核心载荷', color: '#ff6ea8' },
    ];

    for (const sm of slotMeta) {
      const equippedId = snapshot.circuitSlots[sm.idx];
      const candidates = ownedPerks.filter((id) => PERK_DEFS[id].role === sm.role);
      const cardH = candidates.length > 0 ? 58 : 38;

      traceRoundedRect(ctx, 24, y, BOARD_WIDTH - 48, cardH, 10);
      ctx.fillStyle = equippedId ? '#202b52' : '#18203c';
      ctx.fill();
      ctx.strokeStyle = equippedId ? sm.color : '#2f3c66';
      ctx.lineWidth = equippedId ? 1.8 : 1.1;
      ctx.stroke();

      traceRoundedRect(ctx, 32, y + 8, 58, 20, 6);
      ctx.fillStyle = 'rgba(10, 14, 28, 0.72)';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = sm.color;
      ctx.font = `900 10.5px ${FONT_UI}`;
      ctx.fillText(sm.title, 61, y + 18);

      ctx.textAlign = 'left';
      if (equippedId) {
        const def = PERK_DEFS[equippedId];
        drawEmblem(ctx, def.id, 96, y + 8, 20);
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 12px ${FONT_UI}`;
        ctx.fillText(`${def.name} Lv.${snapshot.perks[equippedId] ?? 1}`, 120, y + 18);
      } else {
        ctx.fillStyle = '#8b9ec4';
        ctx.font = `700 11px ${FONT_UI}`;
        ctx.fillText(`未装配 · ${sm.emptyTip}`, 96, y + 18);
      }

      if (candidates.length > 0) {
        let cx = 32;
        const cy = y + 32;
        for (const cid of candidates.slice(0, 3)) {
          const def = PERK_DEFS[cid];
          const isEq = cid === equippedId;
          const chipW = 104;
          traceRoundedRect(ctx, cx, cy, chipW, 20, 7);
          ctx.fillStyle = isEq ? '#00c9b7' : '#263259';
          ctx.fill();
          drawEmblem(ctx, cid, cx + 4, cy + 2.5, 15);
          ctx.fillStyle = isEq ? INK_BORDER : '#dce8ff';
          ctx.font = `800 10.5px ${FONT_UI}`;
          ctx.fillText(def.name.slice(0, 5), cx + 22, cy + 10);
          const slotIdx = sm.idx;
          const nextPerk = isEq ? null : cid;
          addHit(cx, cy, chipW, 20, () => {
            this.callbacks.onSetCircuitSlot(slotIdx, nextPerk);
          });
          cx += chipW + 6;
        }
      }
      y += cardH + 6;
    }

    // 3. Dedicated Weapon & Remodels section (matching Web layout!)
    const weapon = EQUIP_DEFS[snapshot.equippedWeapon] ?? EQUIP_DEFS.splat_nozzle;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffea8a';
    ctx.font = `900 12px ${FONT_UI}`;
    ctx.fillText('我的武器 & 改造', 24, y + 6);
    y += 18;

    traceRoundedRect(ctx, 24, y, BOARD_WIDTH - 48, 62, 10);
    ctx.fillStyle = '#1b2342';
    ctx.fill();
    ctx.strokeStyle = '#3c5291';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    const wepImg = getArtImage(`equip_${weapon.id}`);
    if (wepImg) ctx.drawImage(wepImg, 32, y + 14, 34, 34);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 12.5px ${FONT_UI}`;
    ctx.fillText(`${weapon.name} · ×${snapshot.totalBalls}球`, wepImg ? 72 : 34, y + 16);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffea8a';
    ctx.font = `800 10.5px ${FONT_UI}`;
    ctx.fillText(
      snapshot.weaponRemodels.length > 0 ? `已改造×${snapshot.weaponRemodels.length}` : '第3/9波可改造',
      BOARD_WIDTH - 34,
      y + 16,
    );

    ctx.textAlign = 'left';
    ctx.fillStyle = '#c2d6f8';
    ctx.font = `700 10.5px ${FONT_UI}`;
    const remodelLine =
      snapshot.weaponRemodels.length > 0
        ? `改造：${snapshot.weaponRemodels.map((id) => WEAPON_REMODEL_DEFS[id].name).join(' / ')}`
        : (WEAPON_TEXT[weapon.id] ?? weapon.desc);
    drawWrappedText(ctx, remodelLine, wepImg ? 72 : 34, y + 34, BOARD_WIDTH - 108, 14, 2);
    y += 70;

    // 4. Active Synergies + Owned Perks
    if (snapshot.activeSynergies.length > 0 && y < 486) {
      ctx.fillStyle = '#ffea28';
      ctx.font = `900 11.5px ${FONT_UI}`;
      ctx.fillText(
        `已觉醒羁绊：${snapshot.activeSynergies.map((id) => SYNERGY_DEFS[id].name).join(' · ')}`,
        24,
        y + 6,
      );
      y += 20;
    }

    ctx.fillStyle = '#b9c9eb';
    ctx.font = `800 11.5px ${FONT_UI}`;
    ctx.fillText(`已获得词条（${ownedPerks.length}）`, 24, y + 6);
    y += 18;

    const maxRows = Math.max(1, Math.floor((560 - y) / 25));
    const maxShow = maxRows * 2;
    for (let i = 0; i < Math.min(ownedPerks.length, maxShow); i++) {
      const id = ownedPerks[i]!;
      const def = PERK_DEFS[id];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const px = 24 + col * 179;
      const py = y + row * 25;
      traceRoundedRect(ctx, px, py, 172, 22, 7);
      ctx.fillStyle = '#1f284a';
      ctx.fill();
      drawEmblem(ctx, id, px + 5, py + 3, 16);
      ctx.fillStyle = '#e6f0ff';
      ctx.font = `700 11px ${FONT_UI}`;
      ctx.fillText(`${def.name} Lv.${snapshot.perks[id]}`, px + 25, py + 11);
    }

    drawButton(ctx, 70, BOARD_HEIGHT - 68, BOARD_WIDTH - 140, 36, '返回战斗', '#c4ff17', INK_BORDER, INK_BORDER, 13.5, 11);
    addHit(70, BOARD_HEIGHT - 68, BOARD_WIDTH - 140, 36, () => {
      this.overlay = 'none';
    });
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
    const animTime = (Date.now() % 100000) / 1000;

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
    ctx.fillText(`第 15 波征服 · 喷墨币 +${snapshot.lastRunCoinsEarned}`, BOARD_WIDTH * 0.5, 294);

    if (snapshot.crisisTier===5 && snapshot.protocolUnlocked) label(ctx,'逆火协议已解锁',200,312,11,'#ffab63','center');
    drawButton(ctx, 48, 326, BOARD_WIDTH - 96, 42, '闯入无尽深渊', '#c4ff17', INK_BORDER, INK_BORDER, 15);
    addHit(48, 326, BOARD_WIDTH - 96, 42, () => this.callbacks.onContinueEndless());

    drawButton(ctx, 48, 380, BOARD_WIDTH - 96, 40, '荣耀结算', '#28345c', '#ffffff', INK_BORDER, 14);
    addHit(48, 380, BOARD_WIDTH - 96, 40, () => this.callbacks.onSettleVictory());
  }

  private drawGameOverModal(c: CanvasRenderingContext2D, s: GameSnapshot, add: AddHit): void {
    const p=s.protocol, cb=this.callbacks, win=s.victoryAchieved;
    const tint=win?'#ffdf74':'#ff8290', runId=cb.runId();
    const why=s.defeatReason==='boss_enrage'?'首领狂暴':s.defeatReason==='boss_breach'?'首领突破':
      s.defeatReason==='manual_settle'?'主动结算':s.defeatReason==='health_depleted'?'核心耗尽':'凯旋结算';
    const weekly = p && isWeeklyRun(p.config, cb.getRunOrigin?.());
    const currentWeek = weekly && isWeeklyConfig(p.config);
    const status=p?.config.practice?(s.protocolUnlocked?'复盘':'试玩'):s.assisted?'辅助局':
      WX_BUILD_POLICY.scope === 'private' ? '私测不入榜' : p?'正式挑战':'';
    const mode=p?(weekly?'本周逆火 · ':'逆火协议 · ')+p.heat+' 热':s.mode==='zen'?'禅意泼墨':'危机 '+romanTier(s.crisisTier);
    box(c,23,20,354,598,'#161d39',tint,20);
    label(c,[mode,status].filter(Boolean).join('  /  '),200,48,14,tint,'center');
    drawHeroPortrait(c,s.heroId,139,63,122,{mood:win?'victory':s.defeatReason==='manual_settle'?'proud':'hurt',
      time:Date.now()/1000,reduced:cb.reduced()});
    label(c,win ? (p?'逆火征服':'凯旋结算') : why,200,210,23,tint,'center');
    label(c,formatNum(s.score),200,248,29,'#fff','center');
    label(c,'第 '+s.wave+' 波  ·  连击 ×'+s.maxCombo+(p?'  ·  '+p.turns+' 次发射':''),200,278,13,'#bac8ee','center');
    const crystals=s.assisted ? 0 : wxCollection.getRunReward(runId);
    const bounty=s.assisted ? 0 : wxCollection.getRunBounty(runId);
    const reward=p?.config.practice?status+'不计榜单和奖励':'喷墨币 +'+s.lastRunCoinsEarned+(crystals ? '   晶核 +'+crystals : '')+(bounty ? '   悬赏 +'+bounty : '');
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
    action(c,add,40,382,320,49,currentWeek?'再战本周同局':weekly?'重打旧周（练习）':'再来一局',()=>{
      if (p) cb.onStartProtocol({
        ...p.config, seed: weekly ? p.seed : undefined,
        practice: p.config.practice || (weekly && !currentWeek) || (WX_TRIAL && !s.protocolUnlocked),
      });
      else cb.onStartMode(s.mode,s.crisisTier);
    },'#c4ff17',INK_BORDER,16);
    if (p) {
      action(c,add,40,442,156,42,'战斗复盘',()=>{this.overlay='review';});
      action(c,add,204,442,156,42,'调整协议',()=>this.showSetup(p.config));
    }
    action(c,add,40,496,cb.onShareScore?156:320,42,'本机记录',()=>this.openRank(p?'protocol':s.mode, cb.getRunOrigin?.()));
    if (cb.onShareScore) action(c,add,204,496,156,42,'分享战绩',()=>cb.onShareScore?.(s),'#134436','#8efec5');
    action(c,add,40,550,320,42,'返回大厅',cb.onReturnMenu);
  }

  private openRank(mode: RankedMode, run?: WxRunOrigin | null): void {
    this.showAssisted = false;
    this.rankMode = mode;
    this.rankSource = 'local';
    this.overlay = 'rank';
    const start = Number(run?.seasonId.slice(1));
    const current = Number(getActiveStorageSeasonId().slice(1));
    if (Number.isSafeInteger(start) && start >= 0 && start < current) {
      this.rankSource = 'archive';
      this.archivedSeason = start;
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
    ctx.fillText('霓虹战绩', 30, 50);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#9ecbd8';
    ctx.font = `700 10.5px ${FONT_UI}`;
    const rule = this.callbacks.getCombatRulesetLabel?.() ?? '本地规则';
    ctx.fillText(fitSingleLineText(ctx, rule + (WX_BUILD_POLICY.scope === 'private' ? ' · 私测不入榜' : ''), 193), 328, 50);

    drawButton(ctx, 338, 36, 32, 28, '✕', '#263052', '#ffffff', INK_BORDER, 14, 9);
    addHit(334, 32, 40, 36, () => {
      this.overlay = 'none';
    });

    // New local records and old history never share a list. Private
    // builds don't render a friend or account permission entry point.
    if (this.rankSource === 'friends' && !this.callbacks.hasFriendRankSupport()) this.rankSource = 'local';
    const lastEnded = Math.max(0, Number(getActiveStorageSeasonId().slice(1)) - 1);
    const sources: Array<{ id: 'local' | 'archive' | 'legacy' | 'friends'; label: string }> = [
      { id: 'local', label: WX_BUILD_POLICY.scope === 'private' ? '本机私测记录' : '当季本机战绩' },
      { id: 'archive', label: '旧周归档' },
      { id: 'legacy', label: '1.1.9 原版历史' },
    ];
    if (this.callbacks.hasFriendRankSupport()) sources.push({ id: 'friends', label: '微信好友榜' });
    const srcW = (344 - (sources.length - 1) * 8) / sources.length;
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i]!;
      const sx = 28 + i * (srcW + 8);
      const active = this.rankSource === s.id;
      drawButton(ctx, sx, 74, srcW, 30, s.label, active ? '#00c9b7' : '#202848',
        active ? INK_BORDER : '#c5d4f5', INK_BORDER, 12.5, 9);
      addHit(sx, 74, srcW, 30, () => {
        const select = () => {
          this.rankSource = s.id;
          if (s.id === 'archive') this.archivedSeason = lastEnded;
          this.showAssisted = false;
          if (s.id === 'friends') this.callbacks.requestFriendRank(this.rankMode, 680, 780);
        };
        if (s.id !== 'friends' || this.callbacks.isFriendSyncEnabled?.()) select();
        else if (this.callbacks.canConfirmFriendSync?.()) {
          this.callbacks.confirmFriendSync?.(() => {
            if (this.overlay === 'rank' && this.callbacks.setFriendSyncEnabled?.(true)) select();
          });
        }
      });
    }

    const modes: Array<{id:RankedMode|'assisted';label:string}> = [
      {id:'roguelite',label:'危机'},{id:'zen',label:'禅意'},{id:'protocol',label:'逆火'},
    ];
    if (this.rankSource!=='friends') modes.push({id:'assisted',label:'辅助'});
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
    const listY = this.rankSource === 'archive' ? 184 : 150;
    const listW = BOARD_WIDTH - 52;
    const listH = 582 - listY;
    if (this.rankSource === 'archive') {
      this.archivedSeason = Math.max(0, Math.min(lastEnded, this.archivedSeason));
      const season = getSeasonWindow(this.archivedSeason);
      const personalBest = this.archivedSeason > 0 && Number.isFinite(season.startsAtMs)
        ? weeklyBest(season.startsAtMs) : null;
      label(ctx, season.shortLabel + ' 本机归档' + (personalBest ? ' · 逆火 ' + personalBest + ' 发' : ''),
        BOARD_WIDTH / 2, 161, 12, '#a7cfe1', 'center', 240);
      action(ctx, addHit, 26, 147, 48, 29, '‹', this.archivedSeason > 0 ? () => { this.archivedSeason--; } : null);
      action(ctx, addHit, 326, 147, 48, 29, '›', this.archivedSeason < lastEnded ? () => { this.archivedSeason++; } : null);
    }

    if (this.rankSource !== 'friends') {
      const entries = this.callbacks.getLocalRanks(
        this.showAssisted?'assisted':this.rankMode, this.rankSource === 'legacy' ? 'legacy' : 'current',
        this.rankSource === 'archive' ? 's' + this.archivedSeason : undefined,
      );
      if (entries.length === 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#9cb0d8';
        ctx.font = `700 13px ${FONT_UI}`;
        ctx.fillText(this.rankSource === 'legacy' ? '无原版历史；旧数据只读' : '暂无本机记录', BOARD_WIDTH * 0.5, listY + 140);
      } else {
        const rowH = 44;
        const gap = 7;
        const maxRows = Math.min(entries.length, Math.floor((listH + gap) / (rowH + gap)));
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
          ctx.fillText(String(i + 1), listX + 20, ry + rowH * 0.5);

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
        ctx.fillText('请在微信真机或微信开发者工具内', BOARD_WIDTH * 0.5, listY + 124);
        ctx.fillText('查看微信好友排行榜', BOARD_WIDTH * 0.5, listY + 148);
        ctx.fillStyle = '#7bf5ff';
        ctx.font = `700 11.5px ${FONT_UI}`;
        ctx.fillText('本机战绩仍可正常查看', BOARD_WIDTH * 0.5, listY + 180);
      }
    }
    if (this.callbacks.isFriendSyncEnabled?.()) {
      action(ctx, addHit, 48, 586, BOARD_WIDTH - 96, 29, '退出好友同步', () => {
        this.callbacks.setFriendSyncEnabled?.(false);
        this.rankSource = 'local';
      }, '#243052', '#b7d4f5', 12);
    }
  }

  private drawPauseModal(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
    addHit: (x: number, y: number, w: number, h: number, action: () => void) => void,
  ): void {
    const stats=this.callbacks.trialStats;
    traceRoundedRect(ctx, 36, 152, BOARD_WIDTH - 72, stats?404:354, 18);
    ctx.fillStyle = '#18203c';
    ctx.fill();
    ctx.strokeStyle = '#00e8d4';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 20px ${FONT_UI}`;
    ctx.fillText('游戏暂停', BOARD_WIDTH * 0.5, 186);
    label(ctx, 'v1.1.9',344,184,11,'#a7b5d0','right');
    if (WX_BUILD_POLICY.scope === 'private') {
      label(ctx, (this.callbacks.getCombatRulesetLabel?.() ?? '私测') + ' · 不入榜', 200, 208, 10.5, '#a7b5d0', 'center', 284);
    }
    stats?.lines().forEach((line,i)=>label(ctx,line,200,508+i*22,12,'#b3c1df','center',288));
    const simple=this.callbacks.reduced();
    const bgmOff = this.callbacks.bgmMuted?.() ?? false;
    action(ctx,addHit,60,396,87,36,'特效 '+(simple?'简':'全'),this.callbacks.toggleEffects,
      simple?'#174945':'#252e52',simple?'#66fadc':'#d1dcff',12);
    action(ctx,addHit,156,396,88,36,'闪烁 '+(simple || this.callbacks.reduceFlashes()?'弱':'强'),
      simple?null:this.callbacks.toggleFlashes,this.callbacks.reduceFlashes()?'#174945':'#252e52','#d1dcff',12);
    action(ctx,addHit,253,396,87,36,'音乐 '+(bgmOff?'关':'开'),this.callbacks.toggleBgm ?? null,
      bgmOff?'#252e52':'#174945',bgmOff?'#99a8cc':'#66fadc',12);
    action(ctx,addHit,60,444,135,38,'逆火百科图鉴',()=>{ this.openGuide('traps'); },'#233258','#8ef6ff',12.5);
    action(ctx,addHit,205,444,135,38,this.tutorial.isDisabled() ? '恢复新手引导' : '重置新手引导',()=>{
      this.tutorial.reset();
      this.overlay = 'none';
    },'#233258','#ffd87a',12.5);

    ctx.fillStyle = '#8ef6ff';
    ctx.font = `700 12px ${FONT_UI}`;
    ctx.fillText(`第 ${snapshot.wave} 波 · 当前得分 ${formatNum(snapshot.score)}`, BOARD_WIDTH * 0.5, 212);

    drawButton(ctx, 60, 236, BOARD_WIDTH - 120, 42, '继续战斗', '#c4ff17', INK_BORDER, INK_BORDER, 15);
    addHit(60, 236, BOARD_WIDTH - 120, 42, () => {
      this.overlay = 'none';
    });

    drawButton(ctx, 60, 288, BOARD_WIDTH - 120, 40, '结束本局并结算', '#ff5468', '#ffffff', INK_BORDER, 14);
    addHit(60, 288, BOARD_WIDTH - 120, 40, () => {
      this.overlay = 'none';
      this.callbacks.onSettleRun();
    });

    drawButton(ctx, 60, 338, BOARD_WIDTH - 120, 40, '放弃本局并返回', '#252e52', '#ffffff', INK_BORDER, 14);
    addHit(60, 338, BOARD_WIDTH - 120, 40, () => {
      this.overlay = 'none';
      this.callbacks.onReturnMenu();
    });
  }
}
