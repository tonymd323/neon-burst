import { coreAdvice, levelsToAwaken, nextPerks, perkRoutes, recommendEvent, recommendPerk, recommendRemodel } from '../game/recommend';
import { ABYSS_TEXT, CORE_TEXT, EVENT_TEXT, PERK_TEXT, REMODEL_TEXT, WEAPON_TEXT } from './choiceText';
import {
  ABYSS_POWERS,
  BOSS_CURSES,
  cursePenalty,
  BOSS_EVENTS,
  CIRCUIT_ROLE_LABELS,
  CRISIS_TIERS,
  PERK_DEFS,
  SCHOOL_LABELS,
  STARTER_CORES,
  SYNERGY_DEFS,
  SYNERGY_LIST,
  WEAPON_REMODEL_DEFS,
  getSynergyHintForPerk,

} from '../game/perks';
import {
  AFFIX_REFORGE_COST,
  BALL_SKIN_LIST,
  CAPSULE_FIVE_COST,
  CAPSULE_PITY_LIMIT,
  CAPSULE_SINGLE_COST,
  CUBE_POWER_DEFS,
  CUBE_POWER_LIST,
  EQUIP_AFFIX_DEFS,
  EQUIP_DEFS,
  EQUIP_LIST,
  EQUIP_MAX_LEVEL,
  HERO_DEFS,
  HERO_LIST,
  HERO_MAX_LEVEL,
  HERO_MASTERY,
  EQUIP_MASTERY,
  TACTICAL_DRINK_DEFS,
  JOURNEY_MILESTONES,
  MAX_ARMED_DRINKS,
  OVERCLOCK_BOOST_COST,
  OVERCLOCK_BOOST_XP,
  PARAGON_BRANCHES,
  PARAGON_BRANCH_MAX,
  PARAGON_MAX_LEVEL,
  TACTICAL_DRINK_LIST,
  computeMetaBonuses,
  countPendingMetaBadges,
  getEquipActionCost,
  getHeroActionCost,
  getSeasonTheme,
  getUnspentParagonPoints,
  isMilestoneClaimable,
  paragonXpForNextLevel,
} from '../game/meta';
import type {
  BallSkinId,
  BossEventId,
  CapsuleReward,
  CircuitSlotIndex,
  CubePowerId,
  DefeatReason,
  EquipId,
  GameMode,
  GamePhase,
  GameSnapshot,
  GameEvent,
  HeroId,
  JourneyMilestoneId,
  MetaRarity,
  MetaState,
  ParagonBranchId,
  PerkDef,
  PerkId,
  PerkRarity,
  StarterCoreId,
  TacticalDrinkId,

  WeaponRemodelId,
} from '../game/types';
import {
  TUTORIAL_DISPLAY_ORDER,
  TUTORIAL_ITEMS,
  type TutorialItemDef,
  type TutorialItemId,
} from '../game/tutorial';
import {
  formatCountdown,
  getActiveStorageSeasonId,
  getSeasonState,
  getSeasonWindow,
  listVisibleSeasonWindows,
} from '../game/season';
import { renderHeroPortrait, renderTutorialThumbnail } from '../render/tileArt';
import { getEquipArtSrc } from '../render/artAssets';
import { badge, emblem, paintText, setEmblem } from '../render/emblems';
import type {
  AccountUser,
  LeaderboardResponse,
  LeaderboardSeasonSummary,
} from '../net/api';

export interface HudCallbacks {
  onStartMode: (mode: GameMode, crisisTier: number) => void;
  onSelectStarter: (id: StarterCoreId) => void;
  onSelectBossEvent: (id: BossEventId) => void;
  onContinueEndless: () => void;
  onSettleVictory: () => void;
  onSettleRun: () => void;
  onSelectRemodel: (id: WeaponRemodelId) => void;
  onSetCircuitSlot: (slotIndex: CircuitSlotIndex, perkId: PerkId | null) => boolean;
  onReturnMenu: () => void;
  onToggleMute: () => void;
  onToggleFastForward: () => void;
  onRecall: () => void;
  onQuickFinish: () => void;
  onOverdrive: () => void;
  onSelectPerk: (id: PerkId) => void;
  onRerollPerks: () => void;
  onOpenAuth: () => void;
  onAuthRegister: (username: string, password: string) => Promise<string | null>;
  onAuthLogin: (username: string, password: string) => Promise<string | null>;
  onLogout: () => Promise<void>;
  onOpenLeaderboard: (mode?: GameMode) => void;
  onFetchLeaderboard: (mode: GameMode, seasonId?: string) => Promise<LeaderboardResponse>;
  onDismissTutorial: (ids: TutorialItemId[]) => void;
  onResetTutorials: () => void;
  hasSeenTutorial: (id: TutorialItemId) => boolean;
  getMetaState: () => MetaState;
  onSelectHero: (id: HeroId) => boolean;
  onUpgradeHero: (id: HeroId) => boolean;
  onEquipItem: (id: EquipId) => boolean;
  onUpgradeEquip: (id: EquipId) => boolean;
  onReforgeEquip: (id: EquipId) => boolean;
  onToggleCubePower: (id: CubePowerId) => boolean;
  onAllocateParagon: (branch: ParagonBranchId) => boolean;
  onResetParagon: () => boolean;
  onClaimJourney: (id: JourneyMilestoneId) => boolean;
  onBuyOverclockBoost: () => boolean;
  onOpenCapsules: (count: 1 | 5) => CapsuleReward[];
  onBuyOrSelectSkin: (id: BallSkinId) => boolean;
  onBuyDrink: (id: TacticalDrinkId, qty: number) => boolean;
  onToggleArmDrink: (id: TacticalDrinkId) => boolean;
}

interface ChoiceSlotRefs {
  button: HTMLButtonElement;
  icon: HTMLSpanElement;
  name: HTMLSpanElement;
  tag: HTMLSpanElement;
  rarity: HTMLSpanElement;
  desc: HTMLSpanElement;
  extra: HTMLDivElement;
  id: string | null;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    paintText(node, text);
  }
  return node;
}

function equipIcon(id: EquipId): HTMLImageElement {
  const image = el('img', 'equip-art');
  image.alt = '';
  image.draggable = false;
  image.decoding = 'async';
  image.src = getEquipArtSrc(id);
  image.addEventListener('error', () => image.replaceWith(EQUIP_DEFS[id].icon), { once: true });
  return image;
}

const scoreFormat = new Intl.NumberFormat('en-US');
function formatNumber(n: number): string {
  return scoreFormat.format(Math.max(0, Math.floor(n)));
}

function formatCompactHudNumber(n: number): string {
  const v = Math.max(0, Math.floor(n));
  if (v >= 1_000_000) {
    return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (v >= 100_000) {
    return `${(v / 10_000).toFixed(1).replace(/\.0$/, '')}万`;
  }
  return scoreFormat.format(v);
}

function rarityLabel(rarity: PerkRarity): string {
  switch (rarity) {
    case 'rare':
      return '稀有';
    case 'epic':
      return '传说';
    case 'cursed':
      return '契约';
    default:
      return '普通';
  }
}

function defeatReasonText(reason: DefeatReason): string {
  switch (reason) {
    case 'boss_breach':
      return '首领撞破防线';
    case 'boss_enrage':
      return '首领狂暴击破核心';
    case 'health_depleted':
      return '核心生命耗尽';
    case 'manual_settle':
      return '主动收官结算 · 战绩与奖励已统计';
    default:
      return '防线失守';
  }
}

function metaRarityLabel(rarity: MetaRarity): string {
  switch (rarity) {
    case 'seasonal':
      return '赛季限定';
    case 'legendary':
      return '超限';
    case 'epic':
      return '特调';
    default:
      return '精良';
  }
}

function romanTier(tier: number): string {
  return ['I', 'II', 'III', 'IV', 'V'][Math.max(0, Math.min(4, tier - 1))] ?? 'I';
}

export class GameHUD {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private readonly topBar: HTMLDivElement;
  private readonly wavePill: HTMLDivElement;
  private readonly waveValue: HTMLElement;
  private readonly scoreValue: HTMLElement;
  private readonly bestValue: HTMLElement;
  private readonly shieldPill: HTMLDivElement;
  private readonly healthValue: HTMLElement;
  private readonly shieldValue: HTMLElement;
  private readonly buildBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;

  private readonly subBar: HTMLDivElement;
  private readonly stageBadge: HTMLSpanElement;
  private readonly bossAlert: HTMLSpanElement;
  private readonly synergyStrip: HTMLDivElement;

  private readonly comboPill: HTMLDivElement;

  private readonly bottomWrap: HTMLDivElement;
  private readonly firingControls: HTMLDivElement;
  private readonly ffBtn: HTMLButtonElement;
  private readonly finishBtn: HTMLButtonElement;
  private readonly recallBtn: HTMLButtonElement;
  private readonly overdriveBtn: HTMLButtonElement;
  private readonly overdriveFill: HTMLSpanElement;
  private readonly overdriveLabel: HTMLSpanElement;

  // Menu
  private readonly menuModal: HTMLDivElement;
  private readonly accountBtn: HTMLButtonElement;
  private readonly menuCoinBadge: HTMLButtonElement;
  private readonly openRankBtn: HTMLButtonElement;
  private readonly menuSeasonBanner: HTMLDivElement;
  private readonly menuBestBadge: HTMLDivElement;
  private readonly stageCard: HTMLDivElement;
  private readonly stageHeroCanvas: HTMLCanvasElement;
  private readonly stageHeroName: HTMLSpanElement;
  private readonly stageHeroLvl: HTMLSpanElement;
  private readonly stageGearRow: HTMLDivElement;
  private readonly stageBonusEl: HTMLDivElement;
  private readonly armoryBtn: HTMLButtonElement;
  private readonly tierButtons: HTMLButtonElement[] = [];
  private readonly tierFeedback: HTMLDivElement;
  private selectedCrisisTier = 1;
  private unlockedTier = 1;

  // Meta Progression Armory Modal (Diablo-Inspired)
  private readonly metaModal: HTMLDivElement;
  private readonly metaCoinValue: HTMLSpanElement;
  private readonly metaTabHeroes: HTMLButtonElement;
  private readonly metaTabEquip: HTMLButtonElement;
  private readonly metaTabShop: HTMLButtonElement;
  private readonly metaTabCube: HTMLButtonElement;
  private readonly metaTabJourney: HTMLButtonElement;
  private readonly metaBody: HTMLDivElement;
  private readonly metaBonusBar: HTMLDivElement;
  private activeMetaTab: 'heroes' | 'equip' | 'shop' | 'cube' | 'journey' = 'heroes';
  private lastCapsuleRewards: CapsuleReward[] = [];
  private metaHeroCanvases: Array<{ canvas: HTMLCanvasElement; id: HeroId; locked: boolean }> = [];

  // Starter, Perk, Event, Victory, Game Over Modals
  private readonly starterModal: HTMLDivElement;
  private readonly starterSlots: ChoiceSlotRefs[] = [];

  private readonly perkModal: HTMLDivElement;
  private readonly perkSlots: ChoiceSlotRefs[] = [];
  private readonly rerollBtn: HTMLButtonElement;

  private readonly remodelModal: HTMLDivElement;
  private readonly remodelSlots: ChoiceSlotRefs[] = [];

  private readonly buildModal: HTMLDivElement;
  private readonly buildTabBuild: HTMLButtonElement;
  private readonly buildTabGuide: HTMLButtonElement;
  private readonly buildTabCodex: HTMLButtonElement;
  private readonly buildBody: HTMLDivElement;
  private lastSnapshot: GameSnapshot | null = null;

  // Pause Menu Modal
  private readonly pauseModal: HTMLDivElement;
  private readonly pauseMetaEl: HTMLDivElement;
  private readonly pauseMuteBtn: HTMLButtonElement;
  private readonly pauseSettleBtn: HTMLButtonElement;
  private readonly pauseQuitBtn: HTMLButtonElement;
  private pauseSettleArmed = false;
  private pauseQuitArmed = false;

  // First-Encounter Tutorial Modal
  private readonly tutorialModal: HTMLDivElement;
  private readonly tutorialTitle: HTMLElement;
  private readonly tutorialList: HTMLDivElement;
  private pendingTutorialIds: TutorialItemId[] = [];
  private tutorialThumbs: Array<{ canvas: HTMLCanvasElement; id: TutorialItemId; locked: boolean }> = [];
  private codexThumbs: Array<{ canvas: HTMLCanvasElement; id: TutorialItemId; locked: boolean }> = [];

  private readonly eventModal: HTMLDivElement;
  private readonly eventSlots: ChoiceSlotRefs[] = [];

  private readonly victoryModal: HTMLDivElement;
  private readonly victoryTitle: HTMLElement;
  private readonly victorySubtitle: HTMLElement;
  private readonly victoryScoreValue: HTMLElement;
  private readonly victoryCoinBadge: HTMLDivElement;

  private readonly gameOverModal: HTMLDivElement;
  private readonly gameOverPanel: HTMLDivElement;
  private readonly gameOverTitle: HTMLElement;
  private readonly gameOverMode: HTMLDivElement;
  private readonly defeatReasonEl: HTMLDivElement;
  private readonly overWaveValue: HTMLElement;
  private readonly overScoreValue: HTMLElement;
  private readonly overBestValue: HTMLElement;
  private readonly overMaxComboValue: HTMLElement;
  private readonly overCoinBadge: HTMLDivElement;
  private readonly cloudRankText: HTMLSpanElement;
  private readonly cloudLoginBtn: HTMLButtonElement;

  // Auth Modal
  private readonly authModal: HTMLDivElement;
  private readonly authTabReg: HTMLButtonElement;
  private readonly authTabLogin: HTMLButtonElement;
  private readonly authForm: HTMLFormElement;
  private readonly authTabsWrap: HTMLDivElement;
  private readonly authUsernameInput: HTMLInputElement;
  private readonly authPasswordInput: HTMLInputElement;
  private readonly authErrorEl: HTMLDivElement;
  private readonly authSubmitBtn: HTMLButtonElement;
  private readonly syncStatus = el('span', 'auth-note');
  private readonly profileBox: HTMLDivElement;
  private readonly profileNameEl: HTMLElement;
  private readonly profileTierEl: HTMLElement;
  private authMode: 'register' | 'login' = 'register';
  private authPending = false;

  // Leaderboard Modal
  private readonly rankModal: HTMLDivElement;
  private readonly rankSeasonStrip: HTMLDivElement;
  private readonly rankSeasonBanner: HTMLDivElement;
  private readonly rankTabRogue: HTMLButtonElement;
  private readonly rankTabZen: HTMLButtonElement;
  private readonly rankListEl: HTMLDivElement;
  private readonly rankFooterEl: HTMLDivElement;
  private activeRankTab: GameMode = 'roguelite';
  private activeRankSeasonId: string | null = null;
  private rankRequestSeq = 0;

  private currentMode: GameMode = 'roguelite';
  private popFlip = false;
  private lastPopMs = -Infinity;
  private lastPreviewSec = -Infinity;
  private lastBannerSec = -1;

  private prevPhase: GamePhase | null = null;
  private prevMode: GameMode | null = null;
  private prevWave = -1;
  private prevScore = -1;
  private prevBest = -1;
  private prevCombo = -1;
  private prevComboVisible: boolean | null = null;
  private prevMuted: boolean | null = null;
  private prevFastForward: boolean | null = null;
  private prevFinishEmphasized: boolean | null = null;
  private prevOverdrivePct = -1;
  private prevOverdrivePower = 100;
  private prevOverdriveReady: boolean | null = null;
  private prevOverdriveArmed: boolean | null = null;
  private prevDanger: boolean | null = null;
  private prevPerkKey = '';
  private prevRemodelKey = '';
  private prevShieldKey = '';
  private prevStageKey = '';
  private readonly damageNote = el('div', 'damage-note');
  private lastDamageSource = '';
  private prevUnlockedTier = -1;
  private prevVictoryFlag: boolean | null = null;
  private prevDefeatReason: DefeatReason | undefined = undefined;
  private prevMenuBestKey = '';
  private prevMenuMetaKey = '';
  private prevRunCoins = -1;
  private prevSynergyKey = '';
  private prevRerollsLeft = -1;
  private prevStarterCore: StarterCoreId | null | undefined = undefined;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    // 1. Top HUD bar
    this.topBar = el('div', 'hud-top is-hidden');
    const stats = el('div', 'hud-stats');

    this.wavePill = el('div', 'stat-pill is-wave');
    this.wavePill.append(el('span', 'stat-label', '波次'));
    this.waveValue = el('strong', 'stat-value', '1');
    this.wavePill.append(this.waveValue);

    const scorePill = el('div', 'stat-pill is-score');
    scorePill.append(el('span', 'stat-label', '分数'));
    this.scoreValue = el('strong', 'stat-value', '0');
    scorePill.append(this.scoreValue);

    const bestPill = el('div', 'stat-pill is-best');
    bestPill.append(el('span', 'stat-label', '最高'));
    this.bestValue = el('strong', 'stat-value', '0');
    bestPill.append(this.bestValue);

    this.shieldPill = el('div', 'stat-pill is-shield');
    this.healthValue = el('strong', 'stat-value core-health');
    this.shieldPill.append(this.healthValue);
    this.shieldValue = el('strong', 'stat-value');
    this.shieldPill.append(this.shieldValue);

    stats.append(this.wavePill, scorePill, bestPill, this.shieldPill);

    const actions = el('div', 'hud-actions');
    this.buildBtn = el('button', 'icon-btn');
    this.buildBtn.append(emblem('bag'));
    this.buildBtn.type = 'button';
    this.buildBtn.setAttribute('aria-label', '查看背包与图鉴');
    this.buildBtn.addEventListener('click', () => {
      this.buildBtn.blur();
      this.openBuildModal();
    });

    this.muteBtn = el('button', 'icon-btn');
    this.muteBtn.append(emblem('sound'));
    this.muteBtn.type = 'button';
    this.muteBtn.setAttribute('aria-label', '切换静音');
    this.muteBtn.addEventListener('click', () => {
      this.muteBtn.blur();
      this.callbacks.onToggleMute();
    });

    this.menuBtn = el('button', 'icon-btn', '☰');
    this.menuBtn.type = 'button';
    this.menuBtn.setAttribute('aria-label', '打开暂停菜单');
    this.menuBtn.addEventListener('click', () => {
      this.menuBtn.blur();
      this.openPauseModal();
    });

    actions.append(this.buildBtn, this.muteBtn, this.menuBtn);
    this.topBar.append(stats, actions);

    // 1b. Sub-bar (stage badge + Boss alert)
    this.subBar = el('div', 'hud-subbar is-hidden');
    this.stageBadge = el('span', 'stage-badge', '阶段 I · 霓虹初醒');
    this.bossAlert = el('span', 'boss-alert is-hidden', '⚠️ 首领狂暴 5回合');
    this.subBar.append(this.stageBadge, this.bossAlert);

    this.synergyStrip = el('div', 'synergy-strip is-hidden');

    // 2. Floating animated Combo pill
    this.comboPill = el('div', 'combo-pill', 'COMBO ×2');

    // 3. Bottom controls
    this.bottomWrap = el('div', 'hud-bottom is-hidden');
    this.firingControls = el('div', 'firing-controls');

    this.ffBtn = el('button', 'pill-btn ff-btn', '⏩ 2.5× 加速');
    this.ffBtn.type = 'button';
    this.ffBtn.addEventListener('click', () => {
      this.ffBtn.blur();
      this.callbacks.onToggleFastForward();
    });

    this.recallBtn = el('button', 'pill-btn recall-btn', '⏬ 一键召回');
    this.recallBtn.type = 'button';
    this.recallBtn.addEventListener('click', () => {
      this.recallBtn.blur();
      this.callbacks.onRecall();
    });

    this.finishBtn = el('button', 'pill-btn finish-btn', '快速结束本轮');
    this.finishBtn.type = 'button';
    this.finishBtn.title = '快算剩余命中，仍未返回的球会自动召回';
    this.finishBtn.addEventListener('click', () => {
      this.finishBtn.blur();
      this.callbacks.onQuickFinish();
    });
    this.firingControls.append(this.finishBtn, this.ffBtn, this.recallBtn);

    this.overdriveBtn = el('button', 'overdrive-btn');
    this.overdriveBtn.type = 'button';
    this.overdriveBtn.disabled = true;
    this.overdriveFill = el('span', 'overdrive-fill');
    this.overdriveLabel = el('span', 'overdrive-label', '🔥 霓虹超载 0%');
    this.overdriveBtn.append(this.overdriveFill, this.overdriveLabel);
    this.overdriveBtn.addEventListener('click', () => {
      this.overdriveBtn.blur();
      this.callbacks.onOverdrive();
    });

    this.bottomWrap.append(this.firingControls, this.overdriveBtn);

    // 4. Start Menu Modal (Splatoon Graffiti Hero Stage)
    this.menuModal = el('div', 'modal-overlay menu-modal');
    this.menuModal.setAttribute('aria-hidden', 'true');

    const inkBg = el('div', 'menu-ink-bg');
    inkBg.append(
      el('span', 'ink-splat is-lime'),
      el('span', 'ink-splat is-magenta'),
      el('span', 'ink-splat is-cyan'),
      el('span', 'ink-splat is-gold'),
    );
    this.menuModal.append(inkBg);

    const menuCard = el('div', 'modal-card menu-stage-wrap');

    const menuTopBar = el('div', 'menu-top-bar');
    this.accountBtn = el('button', 'menu-top-btn', '👤 游客 · 登录上榜');
    this.accountBtn.type = 'button';
    this.accountBtn.addEventListener('click', () => {
      this.accountBtn.blur();
      this.callbacks.onOpenAuth();
    });

    this.menuCoinBadge = el('button', 'menu-top-btn is-coins', '🪙 120');
    this.menuCoinBadge.type = 'button';
    this.menuCoinBadge.setAttribute('aria-label', '打开英雄与装备养成');
    this.menuCoinBadge.addEventListener('click', () => {
      this.menuCoinBadge.blur();
      this.openMetaModal('heroes');
    });

    this.openRankBtn = el('button', 'menu-top-btn is-rank', '🏆 排行榜');
    this.openRankBtn.type = 'button';
    this.openRankBtn.addEventListener('click', () => {
      this.openRankBtn.blur();
      this.callbacks.onOpenLeaderboard('roguelite');
    });
    menuTopBar.append(this.accountBtn, this.menuCoinBadge, this.openRankBtn);

    const menuHeader = el('div', 'menu-header');
    this.menuSeasonBanner = el('div', 'menu-graffiti-banner', this.formatMenuSeasonBanner());
    menuHeader.append(el('h1', 'menu-title', '《霓虹爆裂》'), this.menuSeasonBanner);
    const activeBadgeSeason = getActiveStorageSeasonId().toUpperCase();
    this.menuBestBadge = el('div', 'menu-best-badge is-hidden', `🏆 ${activeBadgeSeason} 赛季最高 0`);
    menuHeader.append(this.menuBestBadge);

    // Hero Stage Card
    this.stageCard = el('div', 'hero-stage-card');
    const stagePortraitWrap = el('div', 'hero-stage-portrait-wrap');
    this.stageHeroCanvas = document.createElement('canvas');
    this.stageHeroCanvas.className = 'hero-stage-canvas';
    this.stageHeroCanvas.width = 72;
    this.stageHeroCanvas.height = 72;
    stagePortraitWrap.append(this.stageHeroCanvas);

    const stageInfo = el('div', 'hero-stage-info');
    const stageTopRow = el('div', 'hero-stage-top');
    this.stageHeroName = el('span', 'hero-stage-name', '小鱿阿墨 · 涂地新星');
    this.stageHeroLvl = el('span', 'hero-stage-lvl', 'Lv.1');
    stageTopRow.append(this.stageHeroName, this.stageHeroLvl);

    this.stageGearRow = el('div', 'hero-gear-stickers');

    const stageFootRow = el('div', 'hero-stage-foot');
    this.stageBonusEl = el('div', 'hero-stage-bonus', '初始球 +3 · 充能 +18%');
    this.armoryBtn = el('button', 'hero-armory-btn', '🧬 潮玩工坊');
    this.armoryBtn.type = 'button';
    this.armoryBtn.addEventListener('click', () => {
      this.armoryBtn.blur();
      this.openMetaModal('heroes');
    });
    stageFootRow.append(this.stageBonusEl, this.armoryBtn);

    stageInfo.append(stageTopRow, this.stageGearRow, stageFootRow);
    this.stageCard.append(stagePortraitWrap, stageInfo);

    // Crisis Tier selector strip
    const tierStrip = el('div', 'tier-strip');
    const tierHead = el('div', 'tier-strip-head');
    tierHead.append(el('span', undefined, '肉鸽危机阶梯 (15波通关解锁下一级)'), el('span', undefined, '得分倍率'));
    const tierPills = el('div', 'tier-pills');
    for (let t = 1; t <= 5; t++) {
      const cfg = CRISIS_TIERS[t]!;
      const btn = el('button', 'tier-pill');
      btn.type = 'button';
      btn.dataset.tier = String(t);
      const topLine = el('span', undefined, `危机${romanTier(t)}`);
      const subLine = el('small', undefined, `×${cfg.scoreMult}`);
      btn.append(topLine, subLine);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        btn.blur();
        if (t > this.unlockedTier) {
          this.tierFeedback.textContent = `🔒 通关危机 ${romanTier(t - 1)} 第15波后解锁`;
          return;
        }
        this.selectedCrisisTier = t;
        this.tierFeedback.textContent = `已选 ${cfg.label} · ${cfg.title}（${cfg.bossTurns}回合首领狂暴 · ${cfg.startShield}护盾）`;
        this.refreshTierButtons();
      });
      this.tierButtons.push(btn);
      tierPills.append(btn);
    }
    this.tierFeedback = el('div', 'tier-feedback', '已选 危机 I · 标准协议（5回合首领狂暴 · 3护盾）');
    tierStrip.append(tierHead, tierPills, this.tierFeedback);

    const modeList = el('div', 'mode-list');
    const rogueliteCard = this.createModeCard(
      'roguelite',
      'is-roguelite',
      '🔥 涂地肉鸽挑战',
      '阶梯闯关',
      '选技能，改武器，打过 15 波挑战深渊',
    );
    const zenCard = this.createModeCard(
      'zen',
      'is-zen',
      '🫧 禅意泼墨解压',
      '爽快涂地',
      '开局 30 多颗球，怪物触底也能继续',
    );
    modeList.append(rogueliteCard, zenCard);

    const menuHint = el('div', 'menu-hint', '按住拖动瞄准，松手百球倾泻');
    menuCard.append(menuTopBar, menuHeader, this.stageCard, tierStrip, modeList, menuHint);
    this.menuModal.append(menuCard);

    // 5. Starter Core Select Modal
    this.starterModal = this.buildChoiceModal(
      'starter-modal',
      '选择初始流派',
      '',
      this.starterSlots,
      (id) => this.callbacks.onSelectStarter(id as StarterCoreId),
    );

    // 6. Perk Select Modal
    this.perkModal = this.buildChoiceModal(
      'perk-modal',
      '选择技能',
      '',
      this.perkSlots,
      (id) => this.callbacks.onSelectPerk(id as PerkId),
    );
    this.rerollBtn = el('button', 'reroll-btn', '🎲 刷新词条（剩余 3 次）');
    this.rerollBtn.type = 'button';
    this.rerollBtn.addEventListener('click', () => {
      this.rerollBtn.blur();
      this.callbacks.onRerollPerks();
    });
    const perkModalCard = this.perkModal.querySelector('.modal-card');
    if (perkModalCard) {
      perkModalCard.append(this.rerollBtn);
    }

    // 6a. Weapon Remodel Modal (Daedalus-style mid-run forge)
    this.remodelModal = this.buildChoiceModal(
      'remodel-modal',
      '改造武器',
      '',
      this.remodelSlots,
      (id) => this.callbacks.onSelectRemodel(id as WeaponRemodelId),
    );

    // 6b. Build & Object Codex Inspector Modal
    this.buildModal = el('div', 'modal-overlay is-top-layer');
    this.buildModal.setAttribute('aria-hidden', 'true');
    const buildPanel = el('div', 'sheet-panel');
    const buildHead = el('div', 'sheet-head');
    buildHead.append(el('h3', 'sheet-title', '背包与图鉴'));
    const buildClose = el('button', 'sheet-close', '✕');
    buildClose.type = 'button';
    buildClose.addEventListener('click', () => this.closeOverlay(this.buildModal));
    buildHead.append(buildClose);

    const buildTabs = el('div', 'tab-row');
    this.buildTabBuild = el('button', 'tab-btn is-active', '本局');
    this.buildTabBuild.type = 'button';
    this.buildTabCodex = el('button', 'tab-btn', '怪物机关');
    this.buildTabCodex.type = 'button';
    this.buildTabBuild.addEventListener('click', () => this.setBuildTab('build'));
    this.buildTabCodex.addEventListener('click', () => this.setBuildTab('codex'));
    buildTabs.classList.add('guide-tabs');
    this.buildTabGuide = el('button', 'tab-btn', '搭配图鉴');
    this.buildTabGuide.type = 'button';
    this.buildTabGuide.addEventListener('click', () => this.setBuildTab('guide'));
    buildTabs.append(this.buildTabBuild, this.buildTabGuide, this.buildTabCodex);

    this.buildBody = el('div', 'build-scroll');
    buildPanel.append(buildHead, buildTabs, this.buildBody);
    this.buildModal.append(buildPanel);

    // 6c. First-Encounter Tutorial Modal
    this.tutorialModal = el('div', 'modal-overlay is-top-layer');
    this.tutorialModal.setAttribute('aria-hidden', 'true');
    const tutPanel = el('div', 'sheet-panel');
    const tutHead = el('div', 'sheet-head');
    this.tutorialTitle = el('h3', 'sheet-title', '✨ 首次遭遇新物体');
    const tutClose = el('button', 'sheet-close', '✕');
    tutClose.type = 'button';
    tutClose.setAttribute('aria-label', '关闭说明');
    tutClose.addEventListener('click', () => this.dismissTutorial());
    tutHead.append(this.tutorialTitle, tutClose);

    this.tutorialList = el('div', 'tutorial-list');
    const tutFooterNote = el(
      'div',
      'tutorial-footer-note',
      '只在首次遇见时提示，可在 🎒 图鉴中回看',
    );
    const tutOkBtn = el('button', 'action-btn is-primary', '明白了，继续战斗！');
    tutOkBtn.type = 'button';
    tutOkBtn.addEventListener('click', () => {
      tutOkBtn.blur();
      this.dismissTutorial();
    });
    tutPanel.append(tutHead, this.tutorialList, tutFooterNote, tutOkBtn);
    this.tutorialModal.append(tutPanel);

    // 6d. In-Game Pause Menu Modal (prevents accidental exit!)
    this.pauseModal = el('div', 'modal-overlay is-top-layer');
    this.pauseModal.setAttribute('aria-hidden', 'true');
    const pausePanel = el('div', 'sheet-panel');
    const pauseHead = el('div', 'sheet-head');
    pauseHead.append(el('h3', 'sheet-title', '⏸️ 游戏暂停'));
    const pauseClose = el('button', 'sheet-close', '✕');
    pauseClose.type = 'button';
    pauseClose.setAttribute('aria-label', '继续游戏');
    pauseClose.addEventListener('click', () => this.closePauseModal());
    pauseHead.append(pauseClose);

    this.pauseMetaEl = el('div', 'pause-meta', '第 1 波 · 当前得分 0');
    const pauseActions = el('div', 'pause-actions');

    const resumeBtn = el('button', 'action-btn is-primary', '▶️ 继续战斗');
    resumeBtn.type = 'button';
    resumeBtn.addEventListener('click', () => {
      resumeBtn.blur();
      this.closePauseModal();
    });

    this.pauseSettleBtn = el('button', 'action-btn is-accent', '🏁 结束本局并结算上榜');
    this.pauseSettleBtn.type = 'button';
    this.pauseSettleBtn.addEventListener('click', () => {
      this.pauseSettleBtn.blur();
      if (!this.pauseSettleArmed) {
        this.pauseSettleArmed = true;
        this.pauseSettleBtn.textContent = '🏁 再次点击确认结算战绩并上榜';
        this.pauseSettleBtn.classList.add('is-confirm');
        return;
      }
      this.closePauseModal();
      this.callbacks.onSettleRun();
    });

    const pauseCodexBtn = el('button', 'action-btn is-secondary', '背包与图鉴');
    pauseCodexBtn.type = 'button';
    pauseCodexBtn.addEventListener('click', () => {
      pauseCodexBtn.blur();
      this.closePauseModal();
      this.openBuildModal();
    });

    this.pauseMuteBtn = el('button', 'action-btn is-secondary', '🔊 音效：开启');
    this.pauseMuteBtn.type = 'button';
    this.pauseMuteBtn.addEventListener('click', () => {
      this.pauseMuteBtn.blur();
      this.callbacks.onToggleMute();
    });

    const restartBtn = el('button', 'action-btn is-secondary', '🔄 重新开始本局');
    restartBtn.type = 'button';
    restartBtn.addEventListener('click', () => {
      restartBtn.blur();
      this.closePauseModal();
      this.callbacks.onStartMode(this.currentMode, this.selectedCrisisTier);
    });

    this.pauseQuitBtn = el('button', 'action-btn is-danger', '🏠 直接放弃返回主菜单（不结算）');
    this.pauseQuitBtn.type = 'button';
    this.pauseQuitBtn.addEventListener('click', () => {
      this.pauseQuitBtn.blur();
      if (!this.pauseQuitArmed) {
        this.pauseQuitArmed = true;
        this.pauseQuitBtn.textContent = '⚠️ 再次点击确认放弃（不结算不留档）';
        this.pauseQuitBtn.classList.add('is-confirm');
        return;
      }
      this.closePauseModal();
      this.callbacks.onReturnMenu();
    });

    pauseActions.append(
      resumeBtn,
      this.pauseSettleBtn,
      pauseCodexBtn,
      this.pauseMuteBtn,
      restartBtn,
      this.pauseQuitBtn,
    );
    pausePanel.append(pauseHead, this.pauseMetaEl, pauseActions);
    this.pauseModal.append(pausePanel);

    // 7. Post-Boss Supply Event Modal
    this.eventModal = this.buildChoiceModal(
      'event-modal',
      '🛸 击败首领 · 战后补给奇遇',
      '选择一项补给',
      this.eventSlots,
      (id) => this.callbacks.onSelectBossEvent(id as BossEventId),
    );

    // 8. Wave 15 Victory Modal
    this.victoryModal = el('div', 'modal-overlay victory-modal');
    this.victoryModal.setAttribute('aria-hidden', 'true');
    const victoryWrap = el('div', 'modal-card');
    const victoryPanel = el('div', 'gameover-panel is-victory');
    const vHead = el('div', 'gameover-header');
    this.victoryTitle = el('h2', 'gameover-title is-victory', '🎉 危机 I 通关成功！');
    this.victorySubtitle = el('div', 'gameover-mode', '已解锁下一危机阶梯！可携成型神装继续冲榜');
    vHead.append(this.victoryTitle, this.victorySubtitle);
    const vScoreBox = el('div', 'summary-cell is-highlight');
    vScoreBox.style.width = '100%';
    vScoreBox.style.alignItems = 'center';
    this.victoryScoreValue = el('strong', 'summary-value', '0');
    vScoreBox.append(el('span', 'summary-label', '当前得分 (15波征服)'), this.victoryScoreValue);
    this.victoryCoinBadge = el('div', 'coin-reward-badge', '🪙 结算预计可得 +0 喷墨币');
    const vActions = el('div', 'gameover-actions');
    const endlessBtn = el('button', 'action-btn is-primary', '🔥 闯入无尽深渊');
    endlessBtn.type = 'button';
    endlessBtn.addEventListener('click', () => {
      endlessBtn.blur();
      this.callbacks.onContinueEndless();
    });
    const settleBtn = el('button', 'action-btn is-secondary', '🏆 荣耀结算上榜');
    settleBtn.type = 'button';
    settleBtn.addEventListener('click', () => {
      settleBtn.blur();
      this.callbacks.onSettleVictory();
    });
    vActions.append(endlessBtn, settleBtn);
    victoryPanel.append(vHead, vScoreBox, this.victoryCoinBadge, vActions);
    victoryWrap.append(victoryPanel);
    this.victoryModal.append(victoryWrap);

    // 9. Game Over Modal
    this.gameOverModal = el('div', 'modal-overlay gameover-modal');
    this.gameOverModal.setAttribute('aria-hidden', 'true');
    const overWrap = el('div', 'modal-card');
    this.gameOverPanel = el('div', 'gameover-panel');

    const overHeader = el('div', 'gameover-header');
    this.gameOverTitle = el('h2', 'gameover-title', '霓虹崩解');
    this.gameOverMode = el('div', 'gameover-mode', '霓虹肉鸽 · 危机 I');
    this.defeatReasonEl = el('div', 'defeat-reason', '核心生命耗尽');
    overHeader.append(this.gameOverTitle, this.gameOverMode, this.defeatReasonEl);

    const overGrid = el('div', 'gameover-grid');
    this.overWaveValue = this.appendSummaryCell(overGrid, '抵达波次', '1', false);
    this.overScoreValue = this.appendSummaryCell(overGrid, '最终得分', '0', false);
    this.overBestValue = this.appendSummaryCell(overGrid, '历史最高', '0', true);
    this.overMaxComboValue = this.appendSummaryCell(overGrid, '最高连击', '×0', false);

    this.overCoinBadge = el('div', 'coin-reward-badge', '🪙 本局获得 +0 喷墨币');

    const cloudBar = el('div', 'cloud-rank-bar');
    this.cloudRankText = el('span', undefined, '🌍 登录后可上传战绩冲击全球榜');
    this.cloudLoginBtn = el('button', 'cloud-rank-btn', '登录上榜');
    this.cloudLoginBtn.type = 'button';
    this.cloudLoginBtn.addEventListener('click', () => {
      this.cloudLoginBtn.blur();
      this.callbacks.onOpenAuth();
    });
    cloudBar.append(this.cloudRankText, this.cloudLoginBtn);

    const overActions = el('div', 'gameover-actions-grid');
    const retryBtn = el('button', 'action-btn is-primary', '🔥 再来一局');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => {
      retryBtn.blur();
      this.callbacks.onStartMode(this.currentMode, this.selectedCrisisTier);
    });

    const upgradeHeroBtn = el('button', 'action-btn is-accent', '🧬 强化英雄');
    upgradeHeroBtn.type = 'button';
    upgradeHeroBtn.addEventListener('click', () => {
      upgradeHeroBtn.blur();
      this.callbacks.onReturnMenu();
      this.openMetaModal('heroes');
    });

    const rankOverBtn = el('button', 'action-btn is-secondary', '🏆 全球榜单');
    rankOverBtn.type = 'button';
    rankOverBtn.addEventListener('click', () => {
      rankOverBtn.blur();
      this.callbacks.onOpenLeaderboard(this.currentMode);
    });

    const switchBtn = el('button', 'action-btn is-secondary', '🏠 返回主菜单');
    switchBtn.type = 'button';
    switchBtn.addEventListener('click', () => {
      switchBtn.blur();
      this.callbacks.onReturnMenu();
    });

    overActions.append(retryBtn, upgradeHeroBtn, rankOverBtn, switchBtn);
    this.gameOverPanel.append(overHeader, overGrid, this.overCoinBadge, cloudBar, overActions);
    overWrap.append(this.gameOverPanel);
    this.gameOverModal.append(overWrap);

    // 10. Account Auth Modal
    this.authModal = el('div', 'modal-overlay is-top-layer');
    this.authModal.setAttribute('aria-hidden', 'true');
    const authPanel = el('div', 'sheet-panel');
    const authHead = el('div', 'sheet-head');
    authHead.append(el('h3', 'sheet-title', '👤 霓虹账号通行证'));
    const authClose = el('button', 'sheet-close', '✕');
    authClose.type = 'button';
    authClose.addEventListener('click', () => this.closeOverlay(this.authModal));
    authHead.append(authClose);

    this.authTabsWrap = el('div', 'tab-row');
    this.authTabReg = el('button', 'tab-btn is-active', '快速注册');
    this.authTabReg.type = 'button';
    this.authTabLogin = el('button', 'tab-btn', '账号登录');
    this.authTabLogin.type = 'button';
    this.authTabReg.addEventListener('click', () => this.setAuthTab('register'));
    this.authTabLogin.addEventListener('click', () => this.setAuthTab('login'));
    this.authTabsWrap.append(this.authTabReg, this.authTabLogin);

    this.authForm = el('form', 'auth-form');
    this.authUsernameInput = el('input', 'auth-input');
    this.authUsernameInput.type = 'text';
    this.authUsernameInput.placeholder = '昵称（2~16位中英文/数字/下划线）';
    this.authUsernameInput.maxLength = 16;
    this.authUsernameInput.autocomplete = 'username';

    this.authPasswordInput = el('input', 'auth-input');
    this.authPasswordInput.type = 'password';
    this.authPasswordInput.placeholder = '密码（至少4位，跨端同步凭证）';
    this.authPasswordInput.maxLength = 64;
    this.authPasswordInput.autocomplete = 'current-password';

    const authNote = el(
      'p',
      'auth-note',
      '首次迁移请先在保有进度的浏览器登录，云存档同步后即可换设备。',
    );
    this.authErrorEl = el('div', 'auth-error', '');
    this.authSubmitBtn = el('button', 'action-btn is-primary', '立即注册并同步');
    this.authSubmitBtn.type = 'submit';
    this.authForm.append(
      this.authUsernameInput,
      this.authPasswordInput,
      authNote,
      this.authErrorEl,
      this.authSubmitBtn,
    );
    this.authForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void this.submitAuth();
    });

    this.profileBox = el('div', 'profile-box is-hidden-flex');
    this.profileNameEl = el('strong', 'stat-value', '');
    this.profileTierEl = el('span', 'auth-note', '');
    const logoutBtn = el('button', 'action-btn is-secondary', '退出登录');
    logoutBtn.type = 'button';
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      await this.callbacks.onLogout();
      logoutBtn.disabled = false;
      this.closeOverlay(this.authModal);
    });
    this.profileBox.append(this.profileNameEl, this.profileTierEl, this.syncStatus, logoutBtn);

    authPanel.append(authHead, this.authTabsWrap, this.authForm, this.profileBox);
    this.authModal.append(authPanel);

    // 11. Leaderboard Modal
    this.rankModal = el('div', 'modal-overlay is-top-layer');
    this.rankModal.setAttribute('aria-hidden', 'true');
    const rankPanel = el('div', 'sheet-panel');
    const rankHead = el('div', 'sheet-head');
    rankHead.append(el('h3', 'sheet-title', '🏆 全球霓虹排行榜'));
    const rankHeadActions = el('div', 'hud-actions');
    const rankRefreshBtn = el('button', 'sheet-close', '↻');
    rankRefreshBtn.type = 'button';
    rankRefreshBtn.setAttribute('aria-label', '刷新排行榜');
    rankRefreshBtn.addEventListener('click', () =>
      void this.loadLeaderboard(this.activeRankTab, this.activeRankSeasonId ?? undefined),
    );
    const rankClose = el('button', 'sheet-close', '✕');
    rankClose.type = 'button';
    rankClose.addEventListener('click', () => this.closeOverlay(this.rankModal));
    rankHeadActions.append(rankRefreshBtn, rankClose);
    rankHead.append(rankHeadActions);

    this.rankSeasonStrip = el('div', 'rank-season-strip');
    this.rankSeasonBanner = el('div', 'rank-season-banner', '');

    const rankTabs = el('div', 'tab-row');
    this.rankTabRogue = el('button', 'tab-btn is-active', '🔥 肉鸽巅峰榜');
    this.rankTabRogue.type = 'button';
    this.rankTabZen = el('button', 'tab-btn', '🫧 禅意解压榜');
    this.rankTabZen.type = 'button';
    this.rankTabRogue.addEventListener('click', () =>
      void this.loadLeaderboard('roguelite', this.activeRankSeasonId ?? undefined),
    );
    this.rankTabZen.addEventListener('click', () =>
      void this.loadLeaderboard('zen', this.activeRankSeasonId ?? undefined),
    );
    rankTabs.append(this.rankTabRogue, this.rankTabZen);

    this.rankListEl = el('div', 'rank-list');
    this.rankFooterEl = el('div', 'rank-my-footer', '加载中...');

    rankPanel.append(
      rankHead,
      this.rankSeasonStrip,
      this.rankSeasonBanner,
      rankTabs,
      this.rankListEl,
      this.rankFooterEl,
    );
    this.rankModal.append(rankPanel);

    // 12. Seasonal workshop
    this.metaModal = el('div', 'modal-overlay is-top-layer meta-modal');
    this.metaModal.setAttribute('aria-hidden', 'true');
    const metaPanel = el('div', 'sheet-panel meta-sheet-panel');
    const metaHead = el('div', 'sheet-head');
    metaHead.append(el('h3', 'sheet-title', '赛季工坊'));
    const metaHeadRight = el('div', 'hud-actions');
    this.metaCoinValue = el('span', 'meta-wallet-pill', '🪙 120 喷墨币');
    const metaClose = el('button', 'sheet-close', '✕');
    metaClose.type = 'button';
    metaClose.setAttribute('aria-label', '关闭养成工坊');
    metaClose.addEventListener('click', () => this.closeOverlay(this.metaModal));
    metaHeadRight.append(this.metaCoinValue, metaClose);
    metaHead.append(metaHeadRight);

    const metaTabs = el('div', 'tab-row meta-tab-row');
    this.metaTabHeroes = el('button', 'tab-btn is-active', '英雄');
    this.metaTabHeroes.type = 'button';
    this.metaTabEquip = el('button', 'tab-btn', '装备');
    this.metaTabEquip.type = 'button';
    this.metaTabShop = el('button', 'tab-btn', '盲盒');
    this.metaTabShop.type = 'button';
    this.metaTabCube = el('button', 'tab-btn', '超频');
    this.metaTabCube.type = 'button';
    this.metaTabJourney = el('button', 'tab-btn', '旅程');
    this.metaTabJourney.type = 'button';
    this.metaTabHeroes.addEventListener('click', () => this.setMetaTab('heroes'));
    this.metaTabEquip.addEventListener('click', () => this.setMetaTab('equip'));
    this.metaTabShop.addEventListener('click', () => this.setMetaTab('shop'));
    this.metaTabCube.addEventListener('click', () => this.setMetaTab('cube'));
    this.metaTabJourney.addEventListener('click', () => this.setMetaTab('journey'));
    metaTabs.append(
      this.metaTabHeroes,
      this.metaTabEquip,
      this.metaTabShop,
      this.metaTabCube,
      this.metaTabJourney,
    );

    this.metaBonusBar = el('div', 'meta-bonus-bar', '');
    this.metaBody = el('div', 'meta-scroll');
    metaPanel.append(metaHead, metaTabs, this.metaBonusBar, this.metaBody);
    this.metaModal.append(metaPanel);

    this.damageNote.setAttribute('role', 'status');
    this.root.append(
      this.damageNote,
      this.topBar,
      this.subBar,
      this.synergyStrip,
      this.comboPill,
      this.bottomWrap,
      this.menuModal,
      this.starterModal,
      this.perkModal,
      this.remodelModal,
      this.eventModal,
      this.victoryModal,
      this.gameOverModal,
      this.buildModal,
      this.pauseModal,
      this.tutorialModal,
      this.authModal,
      this.rankModal,
      this.metaModal,
    );

    this.refreshTierButtons();
    this.refreshMenuStage();
  }

  private buildChoiceModal(
    className: string,
    title: string,
    subtitle: string,
    slots: ChoiceSlotRefs[],
    onPick: (id: string) => void,
  ): HTMLDivElement {
    const modal = el('div', `modal-overlay ${className}`);
    modal.setAttribute('aria-hidden', 'true');
    const wrap = el('div', 'modal-card');
    const header = el('div', 'perk-header');
    header.append(el('h2', 'perk-title', title));
    if (subtitle) header.append(el('p', 'perk-subtitle', subtitle));

    const list = el('div', 'perk-list');
    for (let i = 0; i < 3; i += 1) {
      const button = el('button', 'perk-card');
      button.type = 'button';
      const icon = el('span', 'perk-icon');
      const body = el('div', 'perk-body');
      const row = el('div', 'perk-row');
      const name = el('span', 'perk-name');
      const rightBadges = el('div', 'hud-actions');
      const rarity = el('span', 'perk-rarity-tag');
      const tag = el('span', 'perk-level');
      rightBadges.append(rarity, tag);
      row.append(name, rightBadges);
      const desc = el('p', 'perk-desc');
      const extra = el('div', 'perk-synergy-hint is-hidden');
      body.append(row, desc, extra);
      button.append(icon, body);

      const slot: ChoiceSlotRefs = { button, icon, name, tag, rarity, desc, extra, id: null };
      button.addEventListener('click', () => {
        button.blur();
        if (slot.id) {
          onPick(slot.id);
        }
      });
      slots.push(slot);
      list.append(button);
    }

    const guide = el('button', 'guide-link', '图鉴');
    guide.type = 'button';
    guide.prepend(emblem('book'));
    guide.addEventListener('click', () => this.openBuildModal('guide'));
    header.append(guide);
    wrap.append(header, list);
    modal.append(wrap);
    return modal;
  }

  private createModeCard(
    mode: GameMode,
    variantClass: string,
    title: string,
    tag: string,
    desc: string,
  ): HTMLButtonElement {
    const btn = el('button', `mode-card ${variantClass}`);
    btn.type = 'button';
    btn.dataset.mode = mode;

    const head = el('div', 'mode-card-head');
    head.append(el('span', 'mode-name', title), el('span', 'mode-tag', tag));
    btn.append(head, el('p', 'mode-desc', desc));
    btn.addEventListener('click', () => {
      btn.blur();
      this.callbacks.onStartMode(mode, this.selectedCrisisTier);
    });
    return btn;
  }

  private appendSummaryCell(
    grid: HTMLElement,
    label: string,
    initialValue: string,
    highlight: boolean,
  ): HTMLElement {
    const cell = el('div', highlight ? 'summary-cell is-highlight' : 'summary-cell');
    const valueEl = el('strong', 'summary-value', initialValue);
    cell.append(el('span', 'summary-label', label), valueEl);
    grid.append(cell);
    return valueEl;
  }

  private refreshTierButtons(): void {
    for (let i = 0; i < this.tierButtons.length; i++) {
      const tier = i + 1;
      const btn = this.tierButtons[i]!;
      const unlocked = tier <= this.unlockedTier;
      const selected = tier === this.selectedCrisisTier;
      btn.classList.toggle('is-locked', !unlocked);
      btn.classList.toggle('is-selected', selected && unlocked);
      const small = btn.querySelector('small');
      if (small) {
        const cfg = CRISIS_TIERS[tier]!;
        small.textContent = unlocked ? `×${cfg.scoreMult}` : '🔒 锁定';
      }
    }
  }

  setSyncStatus(status: 'pending' | 'saved' | 'offline'): void {
    this.syncStatus.textContent = status === 'saved' ? '云存档已同步'
      : status === 'pending' ? '存档同步中…' : '进度已保存在本机，稍后自动重试';
  }

  setAccountUser(user: AccountUser | null): void {
    if (user) {
      this.accountBtn.textContent = `🟢 ${user.username}`;
      this.accountBtn.classList.add('is-online');
      this.authTabsWrap.classList.add('is-hidden-flex');
      this.authForm.classList.add('is-hidden-flex');
      this.profileBox.classList.remove('is-hidden-flex');
      this.profileNameEl.textContent = `已登录账号：${user.username}`;
      this.profileTierEl.textContent = `已解锁危机 ${romanTier(user.unlockedTier)} · 肉鸽最高 ${formatNumber(user.bestScores.roguelite)} · 禅意最高 ${formatNumber(user.bestScores.zen)}`;
      this.cloudLoginBtn.classList.add('is-hidden');
    } else {
      this.lastCapsuleRewards = [];
      this.accountBtn.textContent = '👤 游客 · 登录上榜';
      this.accountBtn.classList.remove('is-online');
      this.authTabsWrap.classList.remove('is-hidden-flex');
      this.authForm.classList.remove('is-hidden-flex');
      this.profileBox.classList.add('is-hidden-flex');
      this.cloudLoginBtn.classList.remove('is-hidden');
      this.cloudRankText.textContent = '🌍 登录后可上传战绩冲击全球榜';
    }
  }

  setCloudRankStatus(text: string, showLoginBtn: boolean): void {
    this.cloudRankText.textContent = text;
    this.cloudLoginBtn.classList.toggle('is-hidden', !showLoginBtn);
  }

  openAuthModal(): void {
    this.authErrorEl.textContent = '';
    this.authPasswordInput.value = '';
    this.setModalOpen(this.authModal, true);
  }

  openLeaderboardModal(mode: GameMode = 'roguelite'): void {
    const st = getSeasonState();
    this.activeRankSeasonId = st.seasonId;
    this.setModalOpen(this.rankModal, true);
    void this.loadLeaderboard(mode, st.seasonId);
  }

  isOverlayOpen(): boolean {
    return (
      this.pauseModal.classList.contains('is-open') ||
      this.tutorialModal.classList.contains('is-open') ||
      this.buildModal.classList.contains('is-open') ||
      this.authModal.classList.contains('is-open') ||
      this.rankModal.classList.contains('is-open') ||
      this.metaModal.classList.contains('is-open')
    );
  }

  closeTopOverlay(): boolean {
    const modals = [
      this.metaModal,
      this.authModal,
      this.rankModal,
      this.buildModal,
      this.tutorialModal,
      this.pauseModal,
    ];
    for (const m of modals) {
      if (m.classList.contains('is-open')) {
        this.setModalOpen(m, false);
        return true;
      }
    }
    return false;
  }

  isGamePaused(): boolean {
    return (
      this.pauseModal.classList.contains('is-open') ||
      this.tutorialModal.classList.contains('is-open') ||
      this.buildModal.classList.contains('is-open')
    );
  }

  openPauseModal(): void {
    const snap = this.lastSnapshot;
    if (snap) {
      const modeLabel =
        snap.mode === 'zen' ? '🫧 禅意无尽' : `🔥 肉鸽 · 危机${romanTier(snap.crisisTier)}`;
      this.pauseMetaEl.textContent = `${modeLabel} · 第 ${snap.wave} 波 · 得分 ${formatNumber(snap.score)}`;
      this.pauseMuteBtn.textContent = snap.muted ? '🔇 音效：静音' : '🔊 音效：开启';
    }
    this.pauseSettleArmed = false;
    this.pauseSettleBtn.textContent = '🏁 结束本局并结算上榜';
    this.pauseSettleBtn.classList.remove('is-confirm');
    this.pauseQuitArmed = false;
    this.pauseQuitBtn.textContent = '🏠 直接放弃返回主菜单（不结算）';
    this.pauseQuitBtn.classList.remove('is-confirm');
    this.setModalOpen(this.pauseModal, true);
  }

  closePauseModal(): void {
    this.pauseSettleArmed = false;
    this.pauseSettleBtn.textContent = '🏁 结束本局并结算上榜';
    this.pauseSettleBtn.classList.remove('is-confirm');
    this.pauseQuitArmed = false;
    this.pauseQuitBtn.textContent = '🏠 直接放弃返回主菜单（不结算）';
    this.pauseQuitBtn.classList.remove('is-confirm');
    this.setModalOpen(this.pauseModal, false);
  }

  togglePauseModal(): void {
    if (this.pauseModal.classList.contains('is-open')) {
      this.closePauseModal();
    } else {
      this.openPauseModal();
    }
  }

  /** Animates live 1:1 Retina canvas previews whenever Menu, Meta Armory, Tutorial, or Codex sheet is visible. */
  tickPreviews(timeSeconds: number): void {
    if (timeSeconds - this.lastPreviewSec < 1 / 30) return;
    this.lastPreviewSec = timeSeconds;
    if (this.lastSnapshot?.phase === 'MENU' && !this.isOverlayOpen()) {
      renderHeroPortrait(this.stageHeroCanvas, this.lastSnapshot.heroId, timeSeconds, false);
    }
    if (
      this.metaModal.classList.contains('is-open') &&
      this.activeMetaTab === 'heroes' &&
      this.metaHeroCanvases.length > 0
    ) {
      for (let i = 0; i < this.metaHeroCanvases.length; i++) {
        const entry = this.metaHeroCanvases[i]!;
        renderHeroPortrait(entry.canvas, entry.id, timeSeconds, entry.locked);
      }
    }
    if (this.tutorialModal.classList.contains('is-open')) {
      for (let i = 0; i < this.tutorialThumbs.length; i++) {
        const t = this.tutorialThumbs[i]!;
        renderTutorialThumbnail(t.canvas, t.id, timeSeconds, t.locked);
      }
    }
    if (this.buildModal.classList.contains('is-open') && this.codexThumbs.length > 0) {
      for (let i = 0; i < this.codexThumbs.length; i++) {
        const t = this.codexThumbs[i]!;
        renderTutorialThumbnail(t.canvas, t.id, timeSeconds, t.locked);
      }
    }
  }

  openMetaModal(
    initialTab: 'heroes' | 'equip' | 'shop' | 'cube' | 'journey' = 'heroes',
  ): void {
    this.setMetaTab(initialTab);
    this.setModalOpen(this.metaModal, true);
  }

  refreshMetaIfOpen(): void {
    this.refreshMenuStage();
    if (this.metaModal.classList.contains('is-open')) {
      const scrollTop = this.metaBody.scrollTop;
      this.renderMetaContents();
      this.metaBody.scrollTop = scrollTop;
    }
  }

  private setMetaTab(tab: 'heroes' | 'equip' | 'shop' | 'cube' | 'journey'): void {
    this.activeMetaTab = tab;
    this.metaTabHeroes.classList.toggle('is-active', tab === 'heroes');
    this.metaTabEquip.classList.toggle('is-active', tab === 'equip');
    this.metaTabShop.classList.toggle('is-active', tab === 'shop');
    this.metaTabCube.classList.toggle('is-active', tab === 'cube');
    this.metaTabJourney.classList.toggle('is-active', tab === 'journey');
    this.renderMetaContents();
  }

  private refreshMenuStage(): void {
    const meta = this.callbacks.getMetaState();
    const hero = HERO_DEFS[meta.selectedHero] ?? HERO_DEFS.inkling_ace;
    const hLvl = Math.max(1, meta.heroLevels[hero.id] ?? 1);
    const weapon = EQUIP_DEFS[meta.equippedWeapon] ?? EQUIP_DEFS.splat_nozzle;
    const wLvl = Math.max(1, meta.equipLevels[weapon.id] ?? 1);
    const charm = EQUIP_DEFS[meta.equippedCharm] ?? EQUIP_DEFS.ink_tank_plus;
    const cLvl = Math.max(1, meta.equipLevels[charm.id] ?? 1);
    const pendingBadges = countPendingMetaBadges(meta);

    const key = [
      hero.id,
      hLvl,
      weapon.id,
      wLvl,
      meta.equipAffixes[weapon.id] ?? '',
      charm.id,
      cLvl,
      meta.equipAffixes[charm.id] ?? '',
      meta.inkCoins,
      meta.paragon.level,
      meta.paragon.points.offense,
      meta.paragon.points.precision,
      meta.paragon.points.arcane,
      meta.paragon.points.fortune,
      meta.cubeWeaponPower ?? '',
      meta.cubeCharmPower ?? '',
      meta.selectedBallSkin,
      meta.armedDrinks.join(','),
      pendingBadges,
    ].join(':');
    if (key === this.prevMenuMetaKey) {
      return;
    }
    this.prevMenuMetaKey = key;

    const bonuses = computeMetaBonuses(meta);
    paintText(this.menuCoinBadge, `🪙 ${formatNumber(meta.inkCoins)}`);
    this.stageCard.style.setProperty('--hero-accent', hero.accentHex);
    this.stageHeroName.replaceChildren(el('span', undefined, hero.name), el('span', 'hero-stage-title', hero.title));
    const paragonSuffix = meta.paragon.level > 0 ? ` · ⚡超频${meta.paragon.level}` : '';
    paintText(this.stageHeroLvl,
      (hLvl >= HERO_MAX_LEVEL ? `Lv.${hLvl} MAX` : `Lv.${hLvl}`) + paragonSuffix);

    this.stageGearRow.innerHTML = '';
    for (const [item, level] of [[weapon, wLvl], [charm, cLvl]] as const) {
      const sticker = el('span', `gear-sticker is-${item.rarity}`);
      const affix = meta.equipAffixes[item.id] ? '✦' : '';
      sticker.append(equipIcon(item.id), `${affix}${item.name} Lv.${level}`);
      this.stageGearRow.append(sticker);
    }
    if (meta.cubeWeaponPower || meta.cubeCharmPower) {
      const sticker = el('span', 'gear-sticker is-legendary');
      for (const power of [meta.cubeWeaponPower, meta.cubeCharmPower]) {
        if (power) sticker.append(emblem(power));
      }
      this.stageGearRow.append(sticker);
    }
    if (meta.armedDrinks.length > 0) {
      this.stageGearRow.append(
        badge(meta.armedDrinks[0]!, `特饮×${meta.armedDrinks.length}`, 'gear-sticker is-seasonal'),
      );
    }

    const bonusParts: string[] = [];
    if (bonuses.bonusBalls > 0) bonusParts.push(`弹珠 +${bonuses.bonusBalls}`);
    if (bonuses.damageMult > 1) bonusParts.push(`伤害 +${Math.round((bonuses.damageMult - 1) * 100)}%`);
    if (bonuses.bossDamageMult > 1)
      bonusParts.push(`首领 +${Math.round((bonuses.bossDamageMult - 1) * 100)}%`);
    if (bonuses.bonusCritChance > 0)
      bonusParts.push(`暴击 +${Math.round(bonuses.bonusCritChance * 100)}%`);
    if (bonuses.bonusPierce > 0) bonusParts.push(`穿透 +${bonuses.bonusPierce}`);
    if (bonuses.bonusShield > 0) bonusParts.push(`护盾 +${bonuses.bonusShield}`);
    this.stageBonusEl.replaceChildren(...bonusParts.slice(0, 3).map(part => el('span', undefined, part)));

    this.armoryBtn.textContent =
      pendingBadges > 0 ? `🧬 潮玩工坊 (${pendingBadges})` : '🧬 潮玩工坊';
    this.armoryBtn.classList.toggle('has-alert', pendingBadges > 0);

    const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;
    renderHeroPortrait(this.stageHeroCanvas, hero.id, nowSec, false);
  }

  private renderMetaContents(): void {
    const meta = this.callbacks.getMetaState();
    const bonuses = computeMetaBonuses(meta);
    paintText(this.metaCoinValue, `🪙 ${formatNumber(meta.inkCoins)} 喷墨币`);

    const unspentPts = getUnspentParagonPoints(meta);
    const claimableJourney = JOURNEY_MILESTONES.filter((m) =>
      isMilestoneClaimable(meta, m.id),
    ).length;
    this.metaTabCube.classList.toggle('has-alert', unspentPts > 0);
    this.metaTabCube.setAttribute('aria-label', `超频，${unspentPts} 点可分配`);
    this.metaTabJourney.classList.toggle('has-alert', claimableJourney > 0);
    this.metaTabJourney.setAttribute('aria-label', `旅程，${claimableJourney} 项可领取`);

    const summaryParts = [
      `弹珠 +${bonuses.bonusBalls}`,
      `全伤 ${Math.round(bonuses.damageMult * 100)}%`,
      `暴击 +${Math.round(bonuses.bonusCritChance * 100)}%`,
      `充能 ${Math.round(bonuses.overdriveChargeMult * 100)}%`,
    ];
    if (bonuses.bossDamageMult > 1) {
      summaryParts.push(`首领伤 +${Math.round((bonuses.bossDamageMult - 1) * 100)}%`);
    }
    if (bonuses.bonusPierce > 0) {
      summaryParts.push(`穿透 +${bonuses.bonusPierce}`);
    }
    if (bonuses.seasonResonanceActive) {
      summaryParts.push('⚡赛季共鸣+15%币');
    }
    this.metaBonusBar.replaceChildren(...summaryParts.map(part => el('span', undefined, part)));

    this.metaBody.innerHTML = '';
    this.metaHeroCanvases = [];
    if (this.activeMetaTab === 'heroes') {
      this.renderHeroesTab(meta);
    } else if (this.activeMetaTab === 'equip') {
      this.renderEquipTab(meta);
    } else if (this.activeMetaTab === 'shop') {
      this.renderShopTab(meta);
    } else if (this.activeMetaTab === 'cube') {
      this.renderCubeAndParagonTab(meta);
    } else {
      this.renderJourneyTab(meta);
    }
  }

  private renderHeroesTab(meta: MetaState): void {
    const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;
    const seasonSt = getSeasonState();
    const theme = getSeasonTheme(
      seasonSt.writableSeasonId ? seasonSt.seasonNumber : seasonSt.nextSeasonNumber,
    );
    const banner = el(
      'div',
      'meta-season-callout',
      `⚡ S${theme.seasonNumber}「${theme.name}」：${theme.subtitle}`,
    );
    this.metaBody.append(banner);

    for (const hero of HERO_LIST) {
      const lvl = meta.heroLevels[hero.id] ?? 0;
      const unlocked = lvl > 0;
      const selected = meta.selectedHero === hero.id;
      const cost = getHeroActionCost(meta, hero.id);

      const card = el(
        'div',
        `meta-card is-rarity-${hero.rarity} ${selected ? 'is-selected' : ''} ${!unlocked ? 'is-locked' : ''}`,
      );
      card.style.setProperty('--hero-accent', hero.accentHex);

      const portraitWrap = el('div', 'meta-portrait-wrap');
      const portraitCanvas = document.createElement('canvas');
      portraitCanvas.className = 'meta-hero-canvas';
      portraitCanvas.width = 64;
      portraitCanvas.height = 64;
      renderHeroPortrait(portraitCanvas, hero.id, nowSec, !unlocked);
      this.metaHeroCanvases.push({ canvas: portraitCanvas, id: hero.id, locked: !unlocked });
      const inkDot = el('span', 'meta-ink-dot');
      inkDot.style.background = hero.accentHex;
      portraitWrap.append(portraitCanvas, inkDot);

      const info = el('div', 'meta-card-info');
      const head = el('div', 'meta-card-head');
      const nameWrap = el('div', 'meta-name-group');
      nameWrap.append(
        el('span', 'meta-card-name', hero.name),
        el('span', `meta-rarity-pill is-${hero.rarity}`, hero.seasonTag ?? metaRarityLabel(hero.rarity)),
      );
      const lvlText = !unlocked
        ? '🔒 未解锁'
        : lvl >= HERO_MAX_LEVEL
          ? `👑 Lv.${lvl} MAX`
          : `Lv.${lvl}/${HERO_MAX_LEVEL}`;
      const lvlBadge = el('span', `meta-lvl-badge ${!unlocked ? 'is-locked' : ''}`, lvlText);
      head.append(nameWrap, lvlBadge);

      const passive = el('div', 'meta-card-desc', `${hero.passiveTitle}：${hero.passiveDesc}`);
      const [first, second] = HERO_MASTERY[hero.id];
      passive.append(el('div', 'mastery-line', '更易遇到 · 3级 ' + PERK_DEFS[first].name + ' · 5级 ' + PERK_DEFS[second].name));
      info.append(head, passive);

      if (hero.legendaryEffect) {
        info.append(el('div', 'meta-legendary-note', `✦ ${hero.legendaryEffect}`));
      }

      const actions = el('div', 'meta-card-actions');
      const upgradeBtn = el('button', 'meta-action-btn is-upgrade');
      upgradeBtn.type = 'button';
      if (cost === null) {
        upgradeBtn.textContent = '✨ 已满级';
        upgradeBtn.disabled = true;
      } else {
        const canAfford = meta.inkCoins >= cost;
        paintText(upgradeBtn, !unlocked ? `锻造 🪙${cost}` : `升级 🪙${cost}`);
        if (!canAfford) {
          upgradeBtn.disabled = true;
          upgradeBtn.classList.add('is-insufficient');
          upgradeBtn.title = '喷墨币不足';
        }
        upgradeBtn.addEventListener('click', () => {
          upgradeBtn.blur();
          if (this.callbacks.onUpgradeHero(hero.id)) {
            this.renderMetaContents();
            this.refreshMenuStage();
          }
        });
      }

      const selectBtn = el('button', 'meta-action-btn is-select');
      selectBtn.type = 'button';
      if (selected) {
        selectBtn.textContent = '✅ 已出战';
        selectBtn.classList.add('is-active');
        selectBtn.disabled = true;
      } else if (unlocked) {
        selectBtn.textContent = '出战';
        selectBtn.addEventListener('click', () => {
          selectBtn.blur();
          if (this.callbacks.onSelectHero(hero.id)) {
            this.renderMetaContents();
            this.refreshMenuStage();
          }
        });
      }

      actions.append(upgradeBtn);
      if (unlocked) actions.append(selectBtn);
      info.append(actions);
      card.append(portraitWrap, info);
      this.metaBody.append(card);
    }
  }

  private renderEquipTab(meta: MetaState): void {
    const groups: Array<{ title: string; items: typeof EQUIP_LIST }> = [
      {
        title: '武器',
        items: EQUIP_LIST.filter((e) => e.slot === 'weapon'),
      },
      {
        title: '护符',
        items: EQUIP_LIST.filter((e) => e.slot === 'charm'),
      },
    ];

    for (const group of groups) {
      const secTitle = el('div', 'meta-group-title', group.title);
      this.metaBody.append(secTitle);

      for (const eq of group.items) {
        const lvl = meta.equipLevels[eq.id] ?? 0;
        const unlocked = lvl > 0;
        const equipped = meta.equippedWeapon === eq.id || meta.equippedCharm === eq.id;
        const cost = getEquipActionCost(meta, eq.id);
        const affixId = meta.equipAffixes[eq.id];
        const affixDef = affixId ? EQUIP_AFFIX_DEFS[affixId] : null;

        const card = el(
          'div',
          `meta-card is-equip is-rarity-${eq.rarity} ${equipped ? 'is-selected' : ''} ${!unlocked ? 'is-locked' : ''}`,
        );
        const iconBox = el('div', `meta-equip-icon is-${eq.rarity}`);
        iconBox.append(equipIcon(eq.id));
        const info = el('div', 'meta-card-info');
        const head = el('div', 'meta-card-head');
        const nameWrap = el('div', 'meta-name-group');
        nameWrap.append(
          el('span', 'meta-card-name', eq.name),
          el('span', `meta-rarity-pill is-${eq.rarity}`, eq.seasonTag ?? metaRarityLabel(eq.rarity)),
        );
        const lvlText = !unlocked
          ? '🔒 未解锁'
          : lvl >= EQUIP_MAX_LEVEL
            ? `👑 Lv.${lvl} MAX`
            : `Lv.${lvl}/${EQUIP_MAX_LEVEL}`;
        head.append(
          nameWrap,
          el('span', `meta-lvl-badge ${!unlocked ? 'is-locked' : ''}`, lvlText),
        );
        const desc = el('div', 'meta-card-desc', WEAPON_TEXT[eq.id] ?? eq.desc);
        desc.append(el('div', 'mastery-line', '3 级更易遇到 ' + PERK_DEFS[EQUIP_MASTERY[eq.id]].name));
        info.append(head, desc);

        if (eq.legendaryEffect) {
          info.append(el('div', 'meta-legendary-note', `✦ ${eq.legendaryEffect}`));
        }

        if (unlocked) {
          const affixRow = el('div', 'meta-affix-row');
          if (affixDef) {
            affixRow.append(badge(affixDef.id, `${affixDef.name} · ${affixDef.desc}`,
              `meta-affix-chip is-${affixDef.rarity}`));
          } else {
            affixRow.append(el('span', 'meta-affix-chip is-empty', '未改装（可随机洗出超限词缀）'));
          }
          const reforgeBtn = el('button', 'meta-reforge-btn', `🎲 重铸 🪙${AFFIX_REFORGE_COST}`);
          reforgeBtn.type = 'button';
          if (meta.inkCoins < AFFIX_REFORGE_COST) {
            reforgeBtn.disabled = true;
          }
          reforgeBtn.addEventListener('click', () => {
            reforgeBtn.blur();
            if (this.callbacks.onReforgeEquip(eq.id)) {
              this.renderMetaContents();
              this.refreshMenuStage();
            }
          });
          affixRow.append(reforgeBtn);
          info.append(affixRow);
        }

        const actions = el('div', 'meta-card-actions');
        const upgradeBtn = el('button', 'meta-action-btn is-upgrade');
        upgradeBtn.type = 'button';
        if (cost === null) {
          upgradeBtn.textContent = '✨ 已满级';
          upgradeBtn.disabled = true;
        } else {
          const canAfford = meta.inkCoins >= cost;
          paintText(upgradeBtn, !unlocked ? `锻造 🪙${cost}` : `升级 🪙${cost}`);
          if (!canAfford) {
            upgradeBtn.disabled = true;
            upgradeBtn.classList.add('is-insufficient');
            upgradeBtn.title = '喷墨币不足';
          }
          upgradeBtn.addEventListener('click', () => {
            upgradeBtn.blur();
            if (this.callbacks.onUpgradeEquip(eq.id)) {
              this.renderMetaContents();
              this.refreshMenuStage();
            }
          });
        }

        const equipBtn = el('button', 'meta-action-btn is-select');
        equipBtn.type = 'button';
        if (equipped) {
          equipBtn.textContent = '✅ 已装备';
          equipBtn.classList.add('is-active');
          equipBtn.disabled = true;
        } else if (unlocked) {
          equipBtn.textContent = '穿戴';
          equipBtn.addEventListener('click', () => {
            equipBtn.blur();
            if (this.callbacks.onEquipItem(eq.id)) {
              this.renderMetaContents();
              this.refreshMenuStage();
            }
          });
        }

        actions.append(upgradeBtn);
        if (unlocked) actions.append(equipBtn);
        info.append(actions);
        card.append(iconBox, info);
        this.metaBody.append(card);
      }
    }
  }

  private renderShopTab(meta: MetaState): void {
    // 1. Neon Blind Box Capsule Machine
    const pityLeft = Math.max(1, CAPSULE_PITY_LIMIT - meta.capsulePity);
    const ownedSkinsCount = meta.unlockedSkins.length;
    const totalSkinsCount = BALL_SKIN_LIST.length;

    const capsulePanel = el('div', 'shop-capsule-panel');
    const cHead = el('div', 'shop-capsule-head');
    cHead.append(
      el('div', 'shop-capsule-title', '🎰 街潮霓虹盲盒机'),
      el(
        'span',
        'shop-pity-pill',
        ownedSkinsCount < totalSkinsCount
          ? `距必出限定涂装还差 ${pityLeft} 抽`
          : `距超限爆箱还差 ${pityLeft} 抽`,
      ),
    );
    const cDesc = el(
      'div',
      'meta-card-desc',
      '随机开出限定炫彩弹珠涂装、战前特饮、高额超频经验包！每 5 抽触发超限保底。',
    );
    const cBtns = el('div', 'shop-capsule-btns');
    const pull1Btn = el(
      'button',
      'meta-action-btn is-upgrade',
      `单抽 🪙${CAPSULE_SINGLE_COST}`,
    );
    pull1Btn.prepend(emblem('capsule'), ' ');
    pull1Btn.type = 'button';
    if (meta.inkCoins < CAPSULE_SINGLE_COST) {
      pull1Btn.disabled = true;
      pull1Btn.classList.add('is-insufficient');
    }
    pull1Btn.addEventListener('click', () => {
      pull1Btn.blur();
      const rewards = this.callbacks.onOpenCapsules(1);
      if (rewards.length > 0) {
        this.lastCapsuleRewards = rewards;
        this.renderMetaContents();
        this.refreshMenuStage();
      }
    });

    const pull5Btn = el(
      'button',
      'meta-action-btn is-select is-active',
      `五连抽 🪙${CAPSULE_FIVE_COST} (9折)`,
    );
    pull5Btn.prepend(emblem('jackpot'), ' ');
    pull5Btn.type = 'button';
    if (meta.inkCoins < CAPSULE_FIVE_COST) {
      pull5Btn.disabled = true;
      pull5Btn.classList.add('is-insufficient');
    }
    pull5Btn.addEventListener('click', () => {
      pull5Btn.blur();
      const rewards = this.callbacks.onOpenCapsules(5);
      if (rewards.length > 0) {
        this.lastCapsuleRewards = rewards;
        this.renderMetaContents();
        this.refreshMenuStage();
      }
    });
    cBtns.append(pull1Btn, pull5Btn);
    capsulePanel.append(cHead, cDesc, cBtns);

    if (this.lastCapsuleRewards.length > 0) {
      const dropList = el('div', 'shop-drop-list');
      for (const r of this.lastCapsuleRewards) {
        const item = el('div', `shop-drop-item is-${r.rarity}`);
        item.append(
          badge(r.art, r.label, 'shop-drop-label'),
          el('span', 'shop-drop-detail', r.detail),
        );
        dropList.append(item);
      }
      capsulePanel.append(dropList);
    }
    this.metaBody.append(capsulePanel);

    // 2. Pre-Run Tactical Drinks Bar (Repeatable Coin Sink)
    this.metaBody.append(
      el(
        'div',
        'meta-group-title',
        `🥤 战前特饮吧（下局肉鸽自动生效 · 已携带 ${meta.armedDrinks.length}/${MAX_ARMED_DRINKS}）`,
      ),
    );
    for (const drink of TACTICAL_DRINK_LIST) {
      const stock = meta.drinkInventory[drink.id] ?? 0;
      const armed = meta.armedDrinks.includes(drink.id);
      const card = el('div', `meta-card is-equip ${armed ? 'is-selected' : ''}`);
      const iconBox = el('div', 'meta-equip-icon is-epic');
      iconBox.append(emblem(drink.id));
      const info = el('div', 'meta-card-info');
      const head = el('div', 'meta-card-head');
      const nameWrap = el('div', 'meta-name-group');
      nameWrap.append(
        el('span', 'meta-card-name', drink.name),
        el('span', 'meta-rarity-pill is-rare', `库存 ×${stock}`),
      );
      head.append(
        nameWrap,
        el('span', `meta-lvl-badge ${armed ? '' : 'is-locked'}`, armed ? '✅ 已携带' : '未携带'),
      );
      const desc = el('div', 'meta-card-desc', drink.desc);

      const actions = el('div', 'meta-card-actions');
      const buy1Btn = el('button', 'meta-action-btn is-upgrade', `买 1 瓶 🪙${drink.cost}`);
      buy1Btn.type = 'button';
      if (meta.inkCoins < drink.cost) {
        buy1Btn.disabled = true;
        buy1Btn.classList.add('is-insufficient');
      }
      buy1Btn.addEventListener('click', () => {
        buy1Btn.blur();
        if (this.callbacks.onBuyDrink(drink.id, 1)) {
          this.renderMetaContents();
          this.refreshMenuStage();
        }
      });

      const buy3Btn = el('button', 'meta-action-btn is-upgrade', `×3 🪙${drink.cost * 3}`);
      buy3Btn.type = 'button';
      if (meta.inkCoins < drink.cost * 3) {
        buy3Btn.disabled = true;
        buy3Btn.classList.add('is-insufficient');
      }
      buy3Btn.addEventListener('click', () => {
        buy3Btn.blur();
        if (this.callbacks.onBuyDrink(drink.id, 3)) {
          this.renderMetaContents();
          this.refreshMenuStage();
        }
      });

      const armBtn = el(
        'button',
        `meta-action-btn is-select ${armed ? 'is-active' : ''}`,
        armed ? '卸下' : '携带',
      );
      armBtn.type = 'button';
      armBtn.disabled = !armed && stock <= 0;
      armBtn.addEventListener('click', () => {
        armBtn.blur();
        if (this.callbacks.onToggleArmDrink(drink.id)) {
          this.renderMetaContents();
          this.refreshMenuStage();
        }
      });

      actions.append(buy1Btn, buy3Btn, armBtn);
      info.append(head, desc, actions);
      card.append(iconBox, info);
      this.metaBody.append(card);
    }

    // 3. Collectible Ball Skins Shelf
    this.metaBody.append(
      el(
        'div',
        'meta-group-title',
        `🎨 弹珠炫彩涂装柜（已收集 ${ownedSkinsCount}/${totalSkinsCount} · 盲盒抽取或直购）`,
      ),
    );
    const skinGrid = el('div', 'skin-grid');
    for (const skin of BALL_SKIN_LIST) {
      const owned = meta.unlockedSkins.includes(skin.id);
      const selected = meta.selectedBallSkin === skin.id;
      const cell = el(
        'div',
        `skin-card is-rarity-${skin.rarity} ${selected ? 'is-selected' : ''} ${!owned ? 'is-locked' : ''}`,
      );
      const swatch = el('div', 'skin-swatch');
      swatch.style.background = skin.previewGradient;
      swatch.append(emblem(skin.id));
      const title = el('div', 'skin-name', skin.name);
      const desc = el('div', 'skin-desc', skin.desc);
      const btn = el(
        'button',
        `paragon-add-btn ${selected ? 'is-equipped' : ''}`,
        selected ? '✅ 使用中' : owned ? '装备涂装' : `🔓 🪙${skin.directCost}`,
      );
      btn.type = 'button';
      btn.disabled = selected || (!owned && meta.inkCoins < skin.directCost);
      btn.addEventListener('click', () => {
        btn.blur();
        if (this.callbacks.onBuyOrSelectSkin(skin.id)) {
          this.renderMetaContents();
          this.refreshMenuStage();
        }
      });
      cell.append(swatch, title, desc, btn);
      skinGrid.append(cell);
    }
    this.metaBody.append(skinGrid);
  }

  private renderCubeAndParagonTab(meta: MetaState): void {
    // Account-wide overclock upgrades
    const unspent = getUnspentParagonPoints(meta);
    const needXp = paragonXpForNextLevel(meta.paragon.level);
    const pct =
      meta.paragon.level >= PARAGON_MAX_LEVEL
        ? 100
        : Math.min(100, Math.round((meta.paragon.xp / needXp) * 100));

    const paragonBox = el('div', 'paragon-panel');
    const pHead = el('div', 'paragon-head');
    pHead.append(
      el(
        'div',
        'paragon-title',
        `超频 Lv.${meta.paragon.level}/${PARAGON_MAX_LEVEL} · 可用 ${unspent} 点`,
      ),
    );
    pHead.firstElementChild!.prepend(emblem('xp'), ' ');
    const pActions = el('div', 'paragon-head-actions');
    const boostBtn = el(
      'button',
      'paragon-boost-btn',
      `⚡ 注能 +${OVERCLOCK_BOOST_XP}XP (🪙${OVERCLOCK_BOOST_COST})`,
    );
    boostBtn.type = 'button';
    boostBtn.disabled =
      meta.paragon.level >= PARAGON_MAX_LEVEL || meta.inkCoins < OVERCLOCK_BOOST_COST;
    boostBtn.addEventListener('click', () => {
      boostBtn.blur();
      if (this.callbacks.onBuyOverclockBoost()) {
        this.renderMetaContents();
        this.refreshMenuStage();
      }
    });

    const resetBtn = el('button', 'paragon-reset-btn', '↺ 洗点');
    resetBtn.type = 'button';
    const spentTotal =
      meta.paragon.points.offense +
      meta.paragon.points.precision +
      meta.paragon.points.arcane +
      meta.paragon.points.fortune;
    resetBtn.disabled = spentTotal <= 0;
    resetBtn.addEventListener('click', () => {
      resetBtn.blur();
      if (this.callbacks.onResetParagon()) {
        this.renderMetaContents();
        this.refreshMenuStage();
      }
    });
    pActions.append(boostBtn, resetBtn);
    pHead.append(pActions);

    const xpWrap = el('div', 'paragon-xp-track');
    const xpFill = el('div', 'paragon-xp-fill');
    xpFill.style.width = `${pct}%`;
    const xpText = el(
      'span',
      'paragon-xp-text',
      meta.paragon.level >= PARAGON_MAX_LEVEL
        ? '已达超频满级'
        : `经验 ${meta.paragon.xp}/${needXp}（每局结算自动获超频经验）`,
    );
    xpWrap.append(xpFill, xpText);

    const branchGrid = el('div', 'paragon-grid');
    for (const br of PARAGON_BRANCHES) {
      const cur = meta.paragon.points[br.id] ?? 0;
      const cell = el('div', 'paragon-cell');
      const cellTop = el('div', 'paragon-cell-top');
      cellTop.append(
        badge(br.id, br.name, 'paragon-cell-name'),
        el('span', 'paragon-cell-val', `${cur}/${PARAGON_BRANCH_MAX}`),
      );
      const cellDesc = el('div', 'paragon-cell-desc', br.perPointDesc);
      const addBtn = el('button', 'paragon-add-btn', '+1 加点');
      addBtn.type = 'button';
      addBtn.disabled = unspent <= 0 || cur >= PARAGON_BRANCH_MAX;
      addBtn.addEventListener('click', () => {
        addBtn.blur();
        if (this.callbacks.onAllocateParagon(br.id)) {
          this.renderMetaContents();
          this.refreshMenuStage();
        }
      });
      cell.append(cellTop, cellDesc, addBtn);
      branchGrid.append(cell);
    }

    paragonBox.append(pHead, xpWrap, branchGrid);
    this.metaBody.append(paragonBox);

    // 2. Core Plugin Chamber (2 Extracted Power Slots)
    const cubeSlots: Array<{ title: string; slot: 'weapon' | 'charm' }> = [
      { title: '🧩 核心插件舱 · 武器插件槽（任选 1 项激活）', slot: 'weapon' },
      { title: '🧩 核心插件舱 · 战术插件槽（任选 1 项激活）', slot: 'charm' },
    ];

    for (const grp of cubeSlots) {
      this.metaBody.append(el('div', 'meta-group-title', grp.title));
      for (const pw of CUBE_POWER_LIST.filter((p) => p.slot === grp.slot)) {
        const unlocked = meta.cubeUnlocked.includes(pw.id);
        const active =
          meta.cubeWeaponPower === pw.id || meta.cubeCharmPower === pw.id;

        const card = el(
          'div',
          `meta-card is-cube ${active ? 'is-selected' : ''} ${!unlocked ? 'is-locked' : ''}`,
        );
        const iconBox = el('div', 'meta-equip-icon is-legendary');
        iconBox.append(emblem(pw.id));
        const info = el('div', 'meta-card-info');
        const head = el('div', 'meta-card-head');
        head.append(
          el('span', 'meta-card-name', pw.name),
          el(
            'span',
            `meta-lvl-badge ${!unlocked ? 'is-locked' : ''}`,
            active ? '⚡ 已插槽生效' : unlocked ? '已解锁' : `🪙 ${pw.unlockCost}`,
          ),
        );
        const desc = el('div', 'meta-card-desc', pw.desc);
        const btn = el(
          'button',
          `meta-action-btn ${active ? 'is-select is-active' : unlocked ? 'is-select' : 'is-upgrade'}`,
          active ? '✅ 已装配（点击卸下）' : unlocked ? '⚡ 装配插件' : `🔓 解锁插件 🪙${pw.unlockCost}`,
        );
        btn.type = 'button';
        if (!unlocked && meta.inkCoins < pw.unlockCost) {
          btn.disabled = true;
          btn.classList.add('is-insufficient');
        }
        btn.addEventListener('click', () => {
          btn.blur();
          if (this.callbacks.onToggleCubePower(pw.id)) {
            this.renderMetaContents();
            this.refreshMenuStage();
          }
        });
        info.append(head, desc, btn);
        card.append(iconBox, info);
        this.metaBody.append(card);
      }
    }
  }

  private renderJourneyTab(meta: MetaState): void {
    const seasonSt = getSeasonState();
    const themeNum = seasonSt.writableSeasonId
      ? seasonSt.seasonNumber
      : seasonSt.nextSeasonNumber;
    const theme = getSeasonTheme(themeNum);

    const headCard = el(
      'div',
      'meta-season-callout is-journey',
      `🏆 S${themeNum}「${theme.name}」赛季旅程 · 完成阶梯里程碑免费领赛季限定武器与英雄！`,
    );
    this.metaBody.append(headCard);

    for (const m of JOURNEY_MILESTONES) {
      const prog = m.getProgress(meta.journey);
      const claimed = meta.journey.claimed.includes(m.id);
      const ready = !claimed && prog.current >= prog.target;
      const pct = Math.min(100, Math.round((prog.current / Math.max(1, prog.target)) * 100));

      const card = el(
        'div',
        `journey-card ${ready ? 'is-ready' : ''} ${claimed ? 'is-claimed' : ''}`,
      );
      const top = el('div', 'journey-top');
      top.append(
        el('span', 'journey-chapter', `${m.chapter} · ${m.title}`),
        el('span', 'journey-prog-num', `${prog.current}/${prog.target}`),
      );
      const req = el('div', 'journey-req', m.requirementText);
      const bar = el('div', 'journey-bar');
      const fill = el('div', 'journey-bar-fill');
      fill.style.width = `${pct}%`;
      bar.append(fill);

      const foot = el('div', 'journey-foot');
      foot.append(el('div', 'journey-reward', `🎁 ${m.rewardText}`));

      const btn = el('button', 'journey-claim-btn');
      btn.type = 'button';
      if (claimed) {
        btn.textContent = '✅ 已领取';
        btn.disabled = true;
      } else if (ready) {
        btn.textContent = '🎁 立即领取';
        btn.classList.add('is-ready');
        btn.addEventListener('click', () => {
          btn.blur();
          if (this.callbacks.onClaimJourney(m.id)) {
            this.renderMetaContents();
            this.refreshMenuStage();
          }
        });
      } else {
        btn.textContent = '进行中';
        btn.disabled = true;
      }
      foot.append(btn);
      card.append(top, req, bar, foot);
      this.metaBody.append(card);
    }
  }

  showTutorialItems(items: TutorialItemDef[]): void {
    if (items.length === 0) return;
    this.pendingTutorialIds = items.map((item) => item.id);
    this.tutorialTitle.textContent = items.length === 1 ? '图鉴新发现' : `图鉴新发现 · ${items.length} 项`;

    this.tutorialList.innerHTML = '';
    this.tutorialThumbs = [];
    const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
    for (const item of items) {
      const { card, canvas } = this.createTutorialCard(item, false, nowSec);
      this.tutorialThumbs.push({ canvas, id: item.id, locked: false });
      this.tutorialList.append(card);
    }
    this.tutorialList.scrollTop = 0;
    this.setModalOpen(this.tutorialModal, true);
  }

  private dismissTutorial(): void {
    const ids = this.pendingTutorialIds.slice();
    this.pendingTutorialIds = [];
    this.tutorialThumbs = [];
    this.setModalOpen(this.tutorialModal, false);
    if (ids.length > 0) {
      this.callbacks.onDismissTutorial(ids);
    }
  }

  private createTutorialCard(
    item: TutorialItemDef,
    locked: boolean,
    nowSec: number,
  ): { card: HTMLDivElement; canvas: HTMLCanvasElement } {
    const catClass = item.category === 'enemy' ? 'is-cat-enemy' : 'is-cat-gadget';
    const card = el(
      'div',
      locked ? `tutorial-item is-locked ${catClass}` : `tutorial-item is-${item.accent} ${catClass}`,
    );
    const thumbWrap = el('div', 'tutorial-thumb-wrap');
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.className = 'tutorial-thumb';
    renderTutorialThumbnail(thumbCanvas, item.id, nowSec, locked);
    thumbWrap.append(thumbCanvas);

    const body = el('div', 'tutorial-body');
    const head = el('div', 'tutorial-head');
    head.append(
      el('span', 'tutorial-name', locked ? '？？？' : item.name),
      el('span', 'tutorial-tag', locked ? '尚未遭遇' : item.tag),
    );
    body.append(
      head,
      el(
        'div',
        'tutorial-tip',
        locked ? '继续推进波次，在战场上首次遇到该物体后自动解锁说明。' : item.tip,
      ),
    );
    if (!locked && item.counterTip) {
      body.append(el('div', 'tutorial-counter', `💡 ${item.counterTip}`));
    }
    card.append(thumbWrap, body);
    return { card, canvas: thumbCanvas };
  }

  openBuildModal(initialTab?: 'build' | 'codex' | 'guide'): void {
    const mode = this.lastSnapshot?.mode ?? this.currentMode;
    const targetTab = initialTab ?? (mode === 'zen' ? 'codex' : 'build');
    this.setBuildTab(targetTab);
    this.setModalOpen(this.buildModal, true);
  }

  private setBuildTab(tab: 'build' | 'codex' | 'guide'): void {
    this.buildBody.scrollTop = 0;
    this.buildTabGuide.classList.toggle('is-active', tab === 'guide');
    this.buildTabBuild.classList.toggle('is-active', tab === 'build');
    this.buildTabCodex.classList.toggle('is-active', tab === 'codex');
    if (tab === 'codex') {
      this.renderCodexContents();
    } else {
      this.codexThumbs = [];
      if (tab === 'guide') this.renderGuide();
      else this.renderBuildContents();
    }
  }

  private renderCodexContents(resetConfirmed = false): void {
    this.buildBody.innerHTML = '';
    this.codexThumbs = [];
    let seenCount = 0;
    for (const id of TUTORIAL_DISPLAY_ORDER) {
      if (this.callbacks.hasSeenTutorial(id)) seenCount++;
    }

    const metaRow = el('div', 'codex-meta-row');
    metaRow.append(
      el(
        'span',
        undefined,
        resetConfirmed
          ? '✅ 已重置，下次遭遇将重新弹窗提示'
          : `📖 已发现 ${seenCount} / ${TUTORIAL_DISPLAY_ORDER.length} 种物体与机制`,
      ),
    );
    const resetBtn = el('button', 'codex-reset-btn', '🔄 重置教程');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      resetBtn.blur();
      this.callbacks.onResetTutorials();
      this.renderCodexContents(true);
    });
    metaRow.append(resetBtn);
    this.buildBody.append(metaRow);

    const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
    const sections: Array<{ cat: 'enemy' | 'gadget'; label: string }> = [
      { cat: 'enemy', label: '👾 敌方怪物与首领（需击破防触底）' },
      { cat: 'gadget', label: '⚙️ 场地机关与道具（战术触发 / 躲避）' },
    ];
    for (const sec of sections) {
      const head = el('div', `codex-group-head is-${sec.cat}`, sec.label);
      this.buildBody.append(head);
      for (const id of TUTORIAL_DISPLAY_ORDER) {
        const def = TUTORIAL_ITEMS[id];
        if (def.category !== sec.cat) continue;
        const unlocked = this.callbacks.hasSeenTutorial(id);
        const { card, canvas } = this.createTutorialCard(def, !unlocked, nowSec);
        this.codexThumbs.push({ canvas, id, locked: !unlocked });
        this.buildBody.append(card);
      }
    }
  }

  private renderGuide(): void {
    const s = this.lastSnapshot;
    this.buildBody.replaceChildren();
    if (!s) return;
    const group = (title: string, open = false) => {
      const box = el('details', 'guide-group');
      box.open = open;
      box.append(el('summary', undefined, title));
      this.buildBody.append(box);
      return box;
    };
    const entry = (box: HTMLElement, label: HTMLElement, lines: string[], active = false) => {
      const row = el('div', active ? 'syn-row is-active' : 'syn-row');
      const head = el('div', 'syn-row-head');
      head.append(label);
      row.append(head);
      for (const line of lines) if (line) row.append(el('div', 'syn-row-desc', line));
      box.append(row);
    };
    const offers = group('本次可选', true);
    for (const p of s.perkChoices) {
      const after = { ...s.perks, [p.id]: s.perks[p.id] + 1 };
      const routes = perkRoutes(after, p.id).map(syn => {
        const left = levelsToAwaken(after, syn);
        if (!left) return syn.name + (levelsToAwaken(s.perks, syn) ? ' · 选后觉醒' : ' · 已觉醒');
        const choices = nextPerks(after, syn).map(id => PERK_DEFS[id].name);
        return syn.name + ' · 还差 ' + left + ' 级，接着选' + choices.join('或');
      });
      entry(offers, badge(p.id, p.name), [p.description, p.circuitDesc ?? '', ...routes]);
    }
    for (const r of s.remodelChoices) entry(offers, badge(r.id, r.name), [r.description, r.tradeoff]);
    for (const e of s.eventChoices) entry(offers, badge(e.id, e.name), [e.description]);
    for (const c of s.starterChoices) entry(offers, badge(c.id, c.name), [c.description, c.ultimateDesc]);
    const choosing = offers.childElementCount > 1;
    if (!choosing) offers.remove();

    const pairs = group('流派搭配', !choosing);
    const ranked = [...SYNERGY_LIST].sort((a, b) => levelsToAwaken(s.perks, a) - levelsToAwaken(s.perks, b));
    for (const syn of ranked) {
      const left = levelsToAwaken(s.perks, syn);
      const level = (id: PerkId) => PERK_DEFS[id].name + ' ' + s.perks[id] + '级';
      const options = syn.supportPerks.map(level).join('、');
      entry(pairs, badge(syn.id, syn.name + (left ? ' · 还差 ' + left + ' 级' : ' · 已觉醒')), [
        level(syn.keyPerk) + '（至少 ' + syn.minKeyStacks + ' 级）',
        options + '，其中一项至少 ' + syn.minSupportStacks + ' 级。',
        '以上合计至少 ' + syn.minTotalStacks + ' 级。' + syn.description.replace(/（需.*$/, ''),
      ], left === 0);
    }
    const combo = group('连招怎么搭');
    combo.append(el('p', 'syn-row-desc', '有「触发」和「效果」就能连招。「弹道」可以再加强它。每类同时用一个，在本局页点图标换。每轮最多触发 14 次，同一个目标最多 2 次。'));
    for (const [a, b, c, tip] of [
      ['prism_split', 'thunder_crit', 'frost_nova', '分身也能在暴击时放出冰环。'],
      ['phase_pierce', 'wall_ricochet_trigger', 'plasma_burn', '先穿透，再撞墙，命中后点火。'],
      ['gravity_well_shot', 'emp_breaker', 'heavy_impact', '瞄准首领，破盾后再补一次重击。'],
    ] as const) {
      entry(combo, badge(c, [a,b,c].map(id => PERK_DEFS[id].name).join(' → ')), [tip]);
    }
    const skills = group('技能与契约');
    for (const p of Object.values(PERK_DEFS)) {
      entry(skills, badge(p.id, p.name + ' · ' + SCHOOL_LABELS[p.school] + ' · ' + rarityLabel(p.rarity)),
        [p.description, p.circuitDesc ?? '', perkRoutes(s.perks, p.id).map(syn => syn.name).join(' · ')], s.perks[p.id] > 0);
    }
    const forge = group('武器与改造');
    for (const w of EQUIP_LIST.filter(w => w.slot === 'weapon')) {
      const title = el('span', undefined, w.name);
      title.prepend(equipIcon(w.id));
      entry(forge, title, [w.desc, '3 级后更容易遇到' + PERK_DEFS[EQUIP_MASTERY[w.id]].name], s.equippedWeapon === w.id);
    }
    for (const r of Object.values(WEAPON_REMODEL_DEFS)) {
      entry(forge, badge(r.id, r.name), [r.description, r.tradeoff], s.weaponRemodels.includes(r.id));
    }
    const basics = group('核心、护盾与深渊');
    for (const c of Object.values(STARTER_CORES)) entry(basics, badge(c.id, c.name), [c.description, c.ultimateDesc]);
    entry(basics, badge('emp_breaker', '首领压制'), [
      '第 10 波起，首领随机削弱充能、弹伤或主球数量，相邻两战不会重复。',
      '第 10、20、30 波起分别持续 1、2、3 轮。第 30 波起减益加强。打到半血，下轮提前解除。',
    ]);
    entry(basics, badge('heavy_impact', '怪物强化'), [
      '甲 · 前 3 次直接受击减伤 40%，精英为 5 次。',
      '盾 · 撑过第一轮就获得 1 层护盾。',
      '怒 · 触底多扣 1 点。每波最多新增一只，不与疾行叠加。',
    ]);
    entry(basics, badge('shield', '生存与充能'), [
      '红色向下箭头表示本轮触底。普通怪扣 1，精英扣 2，首领扣 4。首领撞击当轮不会再狂暴。',
      '第 17 波起，闪电怪会蓄力。黄色数字是剩余轮数，红色闪电是本轮伤害。打碎它就能阻止攻击。',
      '第 25、45 波起，首领狂暴倒计时各缩短一轮，最少 3 轮。',
      '先扣盾再扣血。第 5、10 波击败首领回 1 盾，此后需要装备破阵回盾模块。击杀修盾每两波最多一次。',
      '满能量就能放大招。同轮冲击波威力依次为 100%、50%、25%，之后为 12%。没用的能量留到下轮，威力恢复到 100%。',
      '第二次照常充能。第三次需要 12 倍能量，此后每次需求再乘 4。下轮恢复正常。',
      '连放时雷霆追加一道激光，幽影追加一道穿甲斩，聚变引爆已有炸弹。黄金球强化不叠加。',
      '深渊试炼按场上怪物设目标。清光怪物也算成功，炸弹不计。触底或闪电造成伤害时，试炼不会重复扣血。',
    ]);
    for (const e of [...BOSS_EVENTS, ...ABYSS_POWERS]) entry(basics, badge(e.id, e.name), [e.description]);
  }

  private renderBuildContents(): void {
    const snap = this.lastSnapshot;
    this.buildBody.innerHTML = '';
    if (!snap) return;

    if (snap.mode === 'zen') {
      this.buildBody.append(
        el(
          'div',
          'rank-empty',
          '🫧 禅意无尽模式不启用词条与羁绊构筑，可切换至「怪物机关」查看场上所有机关与方块说明。',
        ),
      );
      return;
    }

    if (snap.starterCore && STARTER_CORES[snap.starterCore]) {
      const core = STARTER_CORES[snap.starterCore];
      const sec = el('div', 'build-section');
      sec.append(el('div', 'build-section-title', '本局核心'));
      const box = el('div', 'syn-row is-active');
      const head = el('div', 'syn-row-head');
      head.append(badge(core.id, core.name), el('span', undefined, core.ultimateName));
      box.append(head, el('div', 'syn-row-desc', CORE_TEXT[core.id]));
      sec.append(box);
      this.buildBody.append(sec);
    }

    // 1. Magicraft 3-Slot Core Circuit (Interactive)
    const circuitSec = el('div', 'build-section');
    circuitSec.append(el('div', 'build-section-title', '我的连招'));
    const ownedPerks = (Object.keys(snap.perks) as PerkId[]).filter((id) => (snap.perks[id] ?? 0) > 0);
    const slotMeta: Array<{ idx: CircuitSlotIndex; role: 'modifier' | 'trigger' | 'payload'; title: string; emptyTip: string }> = [
      { idx: 0, role: 'modifier', title: '弹道', emptyTip: '改变球的走法，加强连招。' },
      { idx: 1, role: 'trigger', title: '触发', emptyTip: '决定何时出招。' },
      { idx: 2, role: 'payload', title: '效果', emptyTip: '决定触发后放什么招。' },
    ];
    for (const sm of slotMeta) {
      const equippedId = snap.circuitSlots[sm.idx];
      const card = el('div', equippedId ? 'circuit-slot-card is-active' : 'circuit-slot-card');
      const head = el('div', 'circuit-slot-head');
      head.append(el('span', 'circuit-slot-role', sm.title));
      if (equippedId) {
        const def = PERK_DEFS[equippedId];
        head.append(badge(def.id, `${def.name} Lv.${snap.perks[equippedId] ?? 1}`));
      } else {
        head.append(el('span', 'auth-note', '未装配'));
      }
      card.append(head);
      card.append(
        el(
          'div',
          'syn-row-desc',
          equippedId ? PERK_TEXT[equippedId] : sm.emptyTip,
        ),
      );
      const candidates = ownedPerks.filter((id) => PERK_DEFS[id].role === sm.role);
      if (candidates.length > 0) {
        const chipRow = el('div', 'circuit-chip-row');
        for (const cid of candidates) {
          const def = PERK_DEFS[cid];
          const btn = el(
            'button',
            cid === equippedId ? 'circuit-chip is-active' : 'circuit-chip',
            `${def.name}`,
          );
          btn.type = 'button';
          btn.prepend(emblem(def.id), ' ');
          btn.addEventListener('click', () => {
            btn.blur();
            const nextId = cid === equippedId ? null : cid;
            if (this.callbacks.onSetCircuitSlot(sm.idx, nextId)) {
              this.renderBuildContents();
            }
          });
          chipRow.append(btn);
        }
        card.append(chipRow);
      }
      circuitSec.append(card);
    }
    this.buildBody.append(circuitSec);

    // 2. Weapon Signature & Daedalus Remodels
    const weaponSec = el('div', 'build-section');
    weaponSec.append(el('div', 'build-section-title', '我的武器'));
    const eqDef = EQUIP_DEFS[snap.equippedWeapon] ?? EQUIP_DEFS.splat_nozzle;
    const wBox = el('div', 'syn-row');
    wBox.append(el('div', 'syn-row-head', eqDef.name), el('div', 'syn-row-desc', WEAPON_TEXT[eqDef.id] ?? eqDef.desc));
    weaponSec.append(wBox);
    if (snap.weaponRemodels.length === 0) {
      weaponSec.append(el('div', 'syn-row-desc', '第 3、9 波过后可以改造。'));
    } else {
      for (const rid of snap.weaponRemodels) {
        const rDef = WEAPON_REMODEL_DEFS[rid];
        const rBox = el('div', 'syn-row is-active');
        const rHead = el('div', 'syn-row-head');
        rHead.append(badge(rDef.id, rDef.name), el('span', undefined, rDef.tag));
        rBox.append(rHead, el('div', 'syn-row-desc', REMODEL_TEXT[rid]));
        weaponSec.append(rBox);
      }
    }
    this.buildBody.append(weaponSec);

    const defense = el('div', 'build-section');
    defense.append(el('div', 'build-section-title',
      '生命 ' + snap.coreHealth + '/' + snap.maxCoreHealth + '　护盾 ' + snap.coreShield + '/' + snap.maxCoreShield));
    defense.append(el('div', 'syn-row-desc',
      `击杀修盾 ${snap.shieldChargeProgress.current}/${snap.shieldChargeProgress.target} · 每两波最多一次`));
    const power = ABYSS_POWERS.find(p => p.id === snap.abyssPower);
    for (const item of [...(power ? [power] : []), ...snap.runDrinks.map(id => TACTICAL_DRINK_DEFS[id])]) {
      const row = el('div', 'syn-row is-active');
      row.append(badge(item.id, item.name), el('div', 'syn-row-desc', 'desc' in item ? item.desc : item.description));
      defense.append(row);
    }
    if (snap.endlessAbyss) defense.append(el('div', 'syn-row-desc',
      '深渊每 5 波更换挑战。超过 120 颗的主弹折算为等量伤害。'));
    this.buildBody.append(defense);

    const synSec = el('div', 'build-section');
    for (const syn of SYNERGY_LIST) {
      const missing = levelsToAwaken(snap.perks, syn);
      if (missing > 1 && !snap.perks[syn.keyPerk]) continue;
      const row = el('button', 'syn-row' + (missing ? '' : ' is-active'));
      row.type = 'button';
      const options = nextPerks(snap.perks, syn);
      row.append(badge(syn.id, syn.name), el('span', 'syn-row-desc',
        missing ? '差 ' + missing + ' 级 · ' + options.map(id => PERK_DEFS[id].name).join(' 或 ') : '已觉醒'));
      row.addEventListener('click', () => this.setBuildTab('guide'));
      synSec.append(row);
    }
    if (synSec.childElementCount) this.buildBody.append(synSec);

    const perkSec = el('div', 'build-section');
    perkSec.append(el('div', 'build-section-title', '已有技能'));
    const grid = el('div', 'build-perk-grid');
    let count = 0;
    for (const [id, stacks] of Object.entries(snap.perks)) {
      if (!stacks || stacks <= 0) continue;
      count++;
      const def = PERK_DEFS[id as PerkId];
      const pill = el(
        'span',
        def.rarity === 'cursed' ? 'build-perk-pill is-cursed' : 'build-perk-pill',
        `${def.name} Lv.${stacks}`,
      );
      pill.prepend(emblem(def.id), ' ');
      grid.append(pill);
    }
    if (count === 0) {
      grid.append(el('span', 'auth-note', '过关后可以选技能'));
    }
    perkSec.append(grid);
    this.buildBody.append(perkSec);
  }

  private closeOverlay(modal: HTMLElement): void {
    this.setModalOpen(modal, false);
  }

  private setAuthTab(mode: 'register' | 'login'): void {
    this.authMode = mode;
    this.authErrorEl.textContent = '';
    this.authTabReg.classList.toggle('is-active', mode === 'register');
    this.authTabLogin.classList.toggle('is-active', mode === 'login');
    this.authSubmitBtn.textContent =
      mode === 'register' ? '立即注册并同步' : '登录并同步进度';
  }

  private async submitAuth(): Promise<void> {
    if (this.authPending) return;
    const username = this.authUsernameInput.value.trim();
    const password = this.authPasswordInput.value;
    if (!username || !password) {
      this.authErrorEl.textContent = '请输入昵称与密码';
      return;
    }

    this.authPending = true;
    this.authSubmitBtn.disabled = true;
    this.authErrorEl.textContent = '正在连接云端...';

    const err =
      this.authMode === 'register'
        ? await this.callbacks.onAuthRegister(username, password)
        : await this.callbacks.onAuthLogin(username, password);

    this.authPending = false;
    this.authSubmitBtn.disabled = false;

    if (err) {
      this.authErrorEl.textContent = err;
      return;
    }

    this.authErrorEl.textContent = '';
    this.authPasswordInput.value = '';
    this.closeOverlay(this.authModal);
  }

  private formatMenuSeasonBanner(): string {
    const st = getSeasonState();
    if (st.seasonNumber === 0) {
      return `⏳ S0已封榜 · S1 周日00:00开赛 (${formatCountdown(st.msUntilTransition)})`;
    }
    if (st.isSettling) {
      return `⏳ ${st.shortLabel}结算中 · S${st.nextSeasonNumber} 周日00:00开赛`;
    }
    return `🔥 ${st.shortLabel}赛季进行中 · 距结榜 ${formatCountdown(st.msUntilTransition)}`;
  }

  private renderSeasonStrip(
    seasons: LeaderboardSeasonSummary[],
    selectedSeasonId: string,
  ): void {
    this.rankSeasonStrip.innerHTML = '';
    const list: LeaderboardSeasonSummary[] =
      seasons.length > 0
        ? seasons
        : listVisibleSeasonWindows().map((w) => {
            const st = getSeasonState();
            return {
              seasonId: w.seasonId,
              seasonNumber: w.seasonNumber,
              isCurrent: w.seasonNumber === st.seasonNumber && !st.isSettling,
              isReadOnly: !st.writableSeasonId || w.seasonId !== st.writableSeasonId,
            };
          });

    for (const item of list) {
      const btn = el('button', 'rank-season-pill');
      btn.type = 'button';
      const label =
        item.seasonNumber === 0
          ? '📜 S0 季前榜'
          : item.isCurrent
            ? `🔥 S${item.seasonNumber} 当前`
            : `📜 S${item.seasonNumber} 历史`;
      btn.textContent = label;
      if (item.seasonId === selectedSeasonId) {
        btn.classList.add('is-active');
      }
      if (item.isReadOnly) {
        btn.classList.add('is-readonly');
      }
      btn.addEventListener('click', () => {
        btn.blur();
        void this.loadLeaderboard(this.activeRankTab, item.seasonId);
      });
      this.rankSeasonStrip.append(btn);
    }
  }

  private renderSeasonBanner(data: LeaderboardResponse): void {
    const st = getSeasonState();
    const win = getSeasonWindow(data.seasonNumber);
    this.rankSeasonBanner.classList.toggle('is-readonly', data.isReadOnly);
    this.rankSeasonBanner.classList.toggle('is-active-season', !data.isReadOnly);

    if (data.seasonNumber === 0) {
      if (st.seasonNumber === 0) {
        this.rankSeasonBanner.textContent = `🔒 S0 季前历史榜（只读）· S1 正式赛季将于周日 00:00 开启（剩 ${formatCountdown(st.msUntilTransition)}）`;
      } else {
        this.rankSeasonBanner.textContent = '🔒 S0 季前历史榜（已封榜只读存档 · 不再计入新分）';
      }
      return;
    }

    if (!data.isReadOnly) {
      this.rankSeasonBanner.textContent = `🟢 ${win.titleLabel}进行中 · ${win.rangeLabel} · 距结榜 ${formatCountdown(st.msUntilTransition)}`;
      return;
    }

    if (data.seasonNumber === st.seasonNumber && st.isSettling) {
      this.rankSeasonBanner.textContent = `⏳ ${win.titleLabel}已于周六 23:00 结榜（只读）· S${st.nextSeasonNumber} 周日 00:00 开赛（剩 ${formatCountdown(st.msUntilTransition)}）`;
      return;
    }

    this.rankSeasonBanner.textContent = `🔒 ${win.titleLabel}（${win.rangeLabel}）· 历史榜单只读存档`;
  }

  private async loadLeaderboard(mode: GameMode, seasonId?: string): Promise<void> {
    const st = getSeasonState();
    const targetSeason = seasonId ?? this.activeRankSeasonId ?? st.seasonId;
    this.activeRankTab = mode;
    this.activeRankSeasonId = targetSeason;
    const reqSeq = ++this.rankRequestSeq;

    this.rankTabRogue.classList.toggle('is-active', mode === 'roguelite');
    this.rankTabZen.classList.toggle('is-active', mode === 'zen');
    this.renderSeasonStrip([], targetSeason);
    this.rankSeasonBanner.textContent = '正在同步赛季榜单状态...';
    this.rankListEl.innerHTML = '<div class="rank-empty">正在拉取全球实时榜单...</div>';
    this.rankFooterEl.textContent = '正在同步我的排名...';

    const data = await this.callbacks.onFetchLeaderboard(mode, targetSeason);
    if (reqSeq !== this.rankRequestSeq) return;

    this.activeRankSeasonId = data.seasonId;
    this.renderSeasonStrip(data.availableSeasons, data.seasonId);
    this.renderSeasonBanner(data);

    this.rankListEl.innerHTML = '';
    if (data.error && data.entries.length === 0) {
      const empty = el('div', 'rank-empty', data.error);
      this.rankListEl.append(empty);
    } else if (data.entries.length === 0) {
      const win = getSeasonWindow(data.seasonNumber);
      const emptyMsg = data.isReadOnly
        ? `${win.titleLabel}暂无历史记录`
        : `${win.titleLabel}虚位以待，快来抢占全球第一名！`;
      const empty = el('div', 'rank-empty', emptyMsg);
      this.rankListEl.append(empty);
    } else {
      for (const entry of data.entries) {
        const row = el('div', 'rank-row');
        const isMine = data.myEntry && data.myEntry.username === entry.username;
        if (isMine) row.classList.add('is-me');

        const left = el('div', 'rank-left');
        const medal =
          entry.rank === 1
            ? '🥇'
            : entry.rank === 2
              ? '🥈'
              : entry.rank === 3
                ? '🥉'
                : `#${entry.rank}`;
        const rankNum = el('span', 'rank-num', medal);
        const userWrap = el('div', 'rank-user-wrap');
        const nameEl = el(
          'span',
          'rank-name',
          `${entry.username}${entry.victory ? ' 👑' : ''}`,
        );
        const core = STARTER_CORES[entry.starterCore as StarterCoreId];
        const metaParts: string[] = [];
        if (mode === 'roguelite') {
          metaParts.push(`危机${romanTier(entry.crisisTier)}`);
        }
        if (entry.topPerks) metaParts.push(entry.topPerks);
        metaParts.push(`连击×${entry.maxCombo}`);
        const metaEl = el('span', 'rank-meta', metaParts.join(' · '));
        if (core?.id) metaEl.prepend(emblem(core.id), ' ');
        userWrap.append(nameEl, metaEl);
        left.append(rankNum, userWrap);

        const right = el('div', 'rank-right');
        right.append(
          el('div', 'rank-score', formatNumber(entry.bestScore)),
          el('div', 'rank-wave', `第 ${entry.bestWave} 波`),
        );

        row.append(left, right);
        this.rankListEl.append(row);
      }
    }

    const seasonShort = `S${data.seasonNumber}`;
    if (data.myEntry) {
      const gapText =
        data.myEntry.gapToAbove === null
          ? '👑 赛季榜首'
          : `距前一名差 ${formatNumber(data.myEntry.gapToAbove)} 分`;
      const prefix = data.isReadOnly ? `📜 ${seasonShort} 历史排名` : `我的 ${seasonShort} 排名`;
      this.rankFooterEl.textContent = `${prefix} #${data.myEntry.rank}（${formatNumber(data.myEntry.bestScore)} 分）· ${gapText}`;
    } else if (data.offline) {
      this.rankFooterEl.textContent = '当前离线，联网后自动刷新全球榜';
    } else if (data.isReadOnly) {
      this.rankFooterEl.textContent = `🔒 ${seasonShort} 榜单已封榜只读 · 您在本赛季暂无上榜记录`;
    } else {
      this.rankFooterEl.textContent = `登录并在本模式完成一局即可冲击 ${seasonShort} 全球榜`;
    }
  }

  showDamage(ev: Extract<GameEvent, {type: 'core_damage'}>): void {
    this.lastDamageSource = ev.source;
    const broken = ev.blocked > 0 && ev.shieldLeft === 0;
    const sources = el('strong');
    for (const source of ev.source.split(' · ')) sources.append(el('span', undefined, source));
    this.damageNote.replaceChildren(sources, el('span', undefined, (broken ? '破盾 · ' : '') + ev.reason));
    this.damageNote.classList.toggle('lost-hp', ev.lost > 0);
    this.damageNote.getAnimations().forEach(anim => anim.cancel());
    this.damageNote.animate([
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)', offset: 0.08 },
      { opacity: 1, offset: 0.82 },
      { opacity: 0, transform: 'translateY(-5px)' },
    ], 2100);
    if (broken) this.shieldPill.animate([
      { boxShadow: '0 0 18px 5px #84faff', transform: 'scale(1.14)' },
      { boxShadow: 'none', transform: 'scale(1)' },
    ], 520);
  }

  sync(snapshot: GameSnapshot): void {
    this.lastSnapshot = snapshot;
    this.currentMode = snapshot.mode;

    if (snapshot.unlockedTier !== this.prevUnlockedTier) {
      this.prevUnlockedTier = snapshot.unlockedTier;
      this.unlockedTier = snapshot.unlockedTier;
      if (this.selectedCrisisTier > this.unlockedTier) {
        this.selectedCrisisTier = this.unlockedTier;
      }
      this.refreshTierButtons();
    }

    const phaseChanged = snapshot.phase !== this.prevPhase;
    if (phaseChanged) {
      this.prevPhase = snapshot.phase;
      this.root.dataset.phase = snapshot.phase;
      if (snapshot.phase === 'GAME_OVER') this.damageNote.getAnimations().forEach(anim => anim.cancel());
      if (snapshot.phase === 'MENU' || snapshot.phase === 'STARTER_SELECT') {
        this.lastDamageSource = '';
        this.damageNote.getAnimations().forEach(anim => anim.cancel());
      }

      const showTop =
        snapshot.phase !== 'MENU' &&
        snapshot.phase !== 'GAME_OVER' &&
        snapshot.phase !== 'VICTORY_PROMPT';
      this.topBar.classList.toggle('is-hidden', !showTop);
      this.subBar.classList.toggle('is-hidden', !showTop);
      this.synergyStrip.classList.toggle(
        'is-hidden',
        !showTop || (snapshot.activeSynergies.length === 0 && snapshot.weaponRemodels.length === 0),
      );

      const showBottom = snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING';
      this.bottomWrap.classList.toggle('is-hidden', !showBottom);

      const isFiring = snapshot.phase === 'FIRING';
      this.firingControls.classList.toggle('is-visible', isFiring);

      this.setModalOpen(this.menuModal, snapshot.phase === 'MENU');
      this.setModalOpen(this.starterModal, snapshot.phase === 'STARTER_SELECT');
      this.setModalOpen(this.perkModal, snapshot.phase === 'PERK_SELECT');
      this.setModalOpen(this.remodelModal, snapshot.phase === 'REMODEL_SELECT');
      this.setModalOpen(this.eventModal, snapshot.phase === 'EVENT_SELECT');
      this.setModalOpen(this.victoryModal, snapshot.phase === 'VICTORY_PROMPT');
      this.setModalOpen(this.gameOverModal, snapshot.phase === 'GAME_OVER');

      if (snapshot.phase === 'STARTER_SELECT') {
        this.syncStarterChoices(snapshot);
      }
      if (snapshot.phase === 'EVENT_SELECT') {
        this.syncEventChoices(snapshot);
      }
      if (snapshot.phase === 'VICTORY_PROMPT') {
        this.victoryTitle.textContent = `🎉 危机 ${romanTier(snapshot.crisisTier)} 通关成功！`;
        this.victorySubtitle.textContent =
          snapshot.crisisTier < 5
            ? `已解锁「危机 ${romanTier(snapshot.unlockedTier)}」高阶挑战，可携神装继续冲榜`
            : '已征服最高危机 V！可继续闯入无尽深渊刷爆全球纪录';
        this.victoryScoreValue.textContent = formatNumber(snapshot.score);
        const estCoins = snapshot.lastRunCoinsEarned;
        const estXp = snapshot.lastRunParagonXp;
        paintText(this.victoryCoinBadge, `🪙 结算 +${formatNumber(estCoins)} 喷墨币 · ⚡ +${formatNumber(estXp)} 超频经验`);
      }
    }

    if (snapshot.phase === 'MENU') {
      this.refreshMenuStage();
    }

    if (snapshot.lastRunCoinsEarned !== this.prevRunCoins || (phaseChanged && snapshot.phase === 'GAME_OVER')) {
      this.prevRunCoins = snapshot.lastRunCoinsEarned;
      paintText(this.overCoinBadge, `🪙 本局 +${formatNumber(snapshot.lastRunCoinsEarned)} 喷墨币 · ⚡ +${formatNumber(snapshot.lastRunParagonXp)} 超频经验`);
    }

    if (snapshot.mode !== this.prevMode) {
      this.prevMode = snapshot.mode;
      this.shieldPill.classList.toggle('is-hidden', snapshot.mode !== 'roguelite');
    }

    const synKey = [...snapshot.activeSynergies, ...snapshot.weaponRemodels].join(',');
    if (synKey !== this.prevSynergyKey) {
      this.prevSynergyKey = synKey;
      this.synergyStrip.innerHTML = '';
      const badgeTotal = snapshot.activeSynergies.length + snapshot.weaponRemodels.length;
      for (const synId of snapshot.activeSynergies) {
        const def = SYNERGY_DEFS[synId];
        this.synergyStrip.append(badge(def.id, badgeTotal > 3 ? '' : def.name, 'synergy-chip'));
      }
      for (const rid of snapshot.weaponRemodels) {
        const def = WEAPON_REMODEL_DEFS[rid];
        this.synergyStrip.append(badge(def.id, badgeTotal > 3 ? '' : def.name, 'synergy-chip'));
      }
      const showTop =
        snapshot.phase !== 'MENU' &&
        snapshot.phase !== 'GAME_OVER' &&
        snapshot.phase !== 'VICTORY_PROMPT';
      this.synergyStrip.classList.toggle(
        'is-hidden',
        !showTop || badgeTotal === 0,
      );
    }

    if (snapshot.rerollsLeft !== this.prevRerollsLeft) {
      this.prevRerollsLeft = snapshot.rerollsLeft;
      this.rerollBtn.disabled = snapshot.rerollsLeft <= 0;
      paintText(this.rerollBtn,
        snapshot.rerollsLeft > 0
          ? `🎲 刷新词条（剩余 ${snapshot.rerollsLeft} 次）`
          : '🎲 本局刷新次数已用完（击败首领 +1）');
    }

    const shieldKey = [snapshot.mode, snapshot.coreHealth, snapshot.coreShield, snapshot.maxCoreShield].join('/');
    if (shieldKey !== this.prevShieldKey) {
      this.prevShieldKey = shieldKey;
      this.healthValue.replaceChildren(emblem('heart'), String(snapshot.coreHealth));
      this.shieldValue.replaceChildren(emblem('shield'), String(snapshot.coreShield));
      this.shieldPill.setAttribute('aria-label', '生命 ' + snapshot.coreHealth + '，护盾 ' + snapshot.coreShield);
      this.shieldPill.classList.toggle('is-critical', snapshot.coreHealth <= 1 && !snapshot.coreShield);
    }

    const progress = Math.min(snapshot.trialProgress, snapshot.trial?.target ?? 0);
    const stageKey = `${snapshot.bossCurse}:${snapshot.curseTurns}:${progress}:${snapshot.wave}:${snapshot.abyssPower}:${!!snapshot.chargeTurns}:${snapshot.mode}:${snapshot.stageName}:${snapshot.crisisTier}:${snapshot.endlessAbyss}`;
    if (stageKey !== this.prevStageKey) {
      this.prevStageKey = stageKey;
      this.stageBadge.classList.toggle('is-curse', !!snapshot.bossCurse);
      if (snapshot.mode === 'zen') {
        this.stageBadge.textContent = '🫧 禅意无尽 · 自由解压';
      } else {
        const stance = ABYSS_POWERS.find(p => p.id === snapshot.abyssPower);
        const trial = snapshot.trial;
        if (snapshot.bossCurse) {
          this.stageBadge.textContent = BOSS_CURSES[snapshot.bossCurse].label + ' −' + cursePenalty(snapshot.bossCurse, snapshot.wave) + '% · ' + snapshot.curseTurns + '轮';
        } else if (trial && snapshot.endlessAbyss) {
          const goal = { hunt: '击杀', combo: '连击', elite: '击杀精英' }[trial.id];
          this.stageBadge.textContent = progress >= trial.target ? '试炼完成 ✓'
            : goal + ' ' + progress + '/' + trial.target + ' 或清场，否则 −1';
        } else {
          this.stageBadge.textContent = stance?.name ?? `${snapshot.stageName} · 危机${romanTier(snapshot.crisisTier)}`;
        }
      }
    }

    const turns = snapshot.bossTurnsLeft;
    const warning = snapshot.chargeTurns
      ? (snapshot.chargeTurns === 1 ? '本轮击碎⚡免' : snapshot.chargeTurns + '轮内击碎⚡免') + snapshot.chargeDamage + '伤'
      : turns === null || snapshot.bossHpRatio === null ? '' : snapshot.bossChargingLine
      ? '本轮撞击 −4' : (turns > 1 ? turns + ' 轮后' : '本轮') + '狂暴 −' + snapshot.bossAttack;
    if (this.bossAlert.textContent !== warning) {
      this.bossAlert.textContent = warning;
      this.bossAlert.classList.toggle('is-hidden', !warning);
      this.bossAlert.classList.toggle('is-urgent', snapshot.chargeTurns === 1 || snapshot.bossChargingLine || (turns !== null && turns <= 1));
    }

    if (snapshot.wave !== this.prevWave) {
      this.prevWave = snapshot.wave;
      const waveText = String(snapshot.wave);
      this.waveValue.textContent = waveText;
      this.overWaveValue.textContent = waveText;
    }

    if (snapshot.score !== this.prevScore) {
      this.prevScore = snapshot.score;
      const scoreText = formatNumber(snapshot.score);
      this.scoreValue.textContent = scoreText;
    }

    if (snapshot.bestScore !== this.prevBest) {
      this.prevBest = snapshot.bestScore;
      this.bestValue.textContent = formatCompactHudNumber(snapshot.bestScore);
    }

    const menuBestKey = `${snapshot.bestRogueliteScore}|${snapshot.bestZenScore}`;
    if (snapshot.phase === 'MENU' && menuBestKey !== this.prevMenuBestKey) {
      this.prevMenuBestKey = menuBestKey;
      const top = Math.max(snapshot.bestRogueliteScore, snapshot.bestZenScore);
      this.menuBestBadge.classList.toggle('is-hidden', top <= 0);
      const activeSeasonTag = getActiveStorageSeasonId().toUpperCase();
      if (top > 0) {
        this.menuBestBadge.textContent = `🏆 ${activeSeasonTag} 肉鸽 ${formatNumber(snapshot.bestRogueliteScore)} · 禅意 ${formatNumber(snapshot.bestZenScore)}`;
      }
    }
    if (snapshot.phase === 'MENU' && (phaseChanged || this.lastBannerSec !== Math.floor(Date.now() / 1000))) {
      this.lastBannerSec = Math.floor(Date.now() / 1000);
      this.menuSeasonBanner.textContent = this.formatMenuSeasonBanner();
    }
    if (phaseChanged && snapshot.phase === 'GAME_OVER') {
      this.overScoreValue.textContent = formatNumber(snapshot.score);
      this.overBestValue.textContent = formatNumber(snapshot.bestScore);
      this.overMaxComboValue.textContent = `×${Math.max(0, Math.floor(snapshot.maxCombo))}`;
    }

    if (
      snapshot.victoryAchieved !== this.prevVictoryFlag ||
      snapshot.defeatReason !== this.prevDefeatReason ||
      (phaseChanged && snapshot.phase === 'GAME_OVER')
    ) {
      this.prevVictoryFlag = snapshot.victoryAchieved;
      this.prevDefeatReason = snapshot.defeatReason;

      const isManualSettle = snapshot.defeatReason === 'manual_settle';
      const isVictory = snapshot.victoryAchieved && (snapshot.defeatReason === null || isManualSettle);
      this.gameOverPanel.classList.toggle('is-victory', isVictory);
      this.gameOverTitle.classList.toggle('is-victory', isVictory);
      this.gameOverTitle.textContent = isManualSettle
        ? (isVictory ? '🏆 深渊凯旋结算' : '🏁 战术主动结算')
        : (isVictory ? '🏆 凯旋荣耀' : '霓虹崩解');
      this.gameOverMode.textContent =
        snapshot.mode === 'zen'
          ? '禅意无尽 (Zen 解压)'
          : `霓虹肉鸽 · 危机 ${romanTier(snapshot.crisisTier)} (×${snapshot.scoreMultiplier})`;
      this.defeatReasonEl.classList.toggle('is-victory', isVictory);
      this.defeatReasonEl.textContent = isVictory
        ? (isManualSettle
            ? `🎉 已征服危机 ${romanTier(snapshot.crisisTier)} 第15波 · 主动收官上传战绩`
            : `🎉 征服危机 ${romanTier(snapshot.crisisTier)} 第15波`)
        : (!isManualSettle && this.lastDamageSource) || defeatReasonText(snapshot.defeatReason);
    }

    if (snapshot.dangerWarning !== this.prevDanger) {
      this.prevDanger = snapshot.dangerWarning;
      this.wavePill.classList.toggle('is-danger', snapshot.dangerWarning);
    }

    if (snapshot.muted !== this.prevMuted) {
      this.prevMuted = snapshot.muted;
      setEmblem(this.muteBtn, snapshot.muted ? 'mute' : 'sound');
      this.muteBtn.classList.toggle('is-muted', snapshot.muted);
      this.pauseMuteBtn.textContent = snapshot.muted ? '🔇 音效：静音' : '🔊 音效：开启';
    }

    const comboVisible =
      (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING') && snapshot.combo >= 2;
    if (comboVisible !== this.prevComboVisible || snapshot.combo !== this.prevCombo) {
      this.prevComboVisible = comboVisible;
      const comboIncreased = snapshot.combo > this.prevCombo;
      this.prevCombo = snapshot.combo;

      this.comboPill.classList.toggle('is-visible', comboVisible);
      if (comboVisible) {
        this.comboPill.textContent = `COMBO ×${snapshot.combo}`;
        this.comboPill.classList.toggle('is-hot', snapshot.combo >= 20);
        const now = performance.now();
        if (comboIncreased && now - this.lastPopMs > 110) {
          this.lastPopMs = now;
          this.popFlip = !this.popFlip;
          this.comboPill.classList.toggle('pop-a', this.popFlip);
          this.comboPill.classList.toggle('pop-b', !this.popFlip);
        }
      }
    }

    if (snapshot.fastForward !== this.prevFastForward) {
      this.prevFastForward = snapshot.fastForward;
      this.ffBtn.classList.toggle('is-active', snapshot.fastForward);
    }

    if (this.finishBtn.disabled !== snapshot.finishingVolley) {
      this.finishBtn.disabled = this.ffBtn.disabled = snapshot.finishingVolley;
      this.finishBtn.textContent = snapshot.finishingVolley ? '正在结算…' : '快速结束本轮';
    }
    const finishEmphasized = snapshot.phase === 'FIRING' && snapshot.firingElapsed >= 1.8;
    if (finishEmphasized !== this.prevFinishEmphasized) {
      this.prevFinishEmphasized = finishEmphasized;
      this.finishBtn.classList.toggle('is-emphasized', finishEmphasized);
    }

    const pct = Math.max(0, Math.min(100, Math.floor(snapshot.overdriveCharge)));
    if (
      pct !== this.prevOverdrivePct ||
      snapshot.overdrivePower !== this.prevOverdrivePower ||
      snapshot.overdriveReady !== this.prevOverdriveReady ||
      snapshot.overdriveArmed !== this.prevOverdriveArmed ||
      snapshot.starterCore !== this.prevStarterCore
    ) {
      this.prevOverdrivePct = pct;
      this.prevOverdrivePower = snapshot.overdrivePower;
      const recast = snapshot.overdrivePower < 100;
      this.prevOverdriveReady = snapshot.overdriveReady;
      this.prevOverdriveArmed = snapshot.overdriveArmed;
      this.prevStarterCore = snapshot.starterCore;

      const ultName =
        snapshot.starterCore && STARTER_CORES[snapshot.starterCore]
          ? STARTER_CORES[snapshot.starterCore].ultimateName
          : '霓虹超载';

      const skillArt = snapshot.starterCore ?? 'overdrive_surge';
      this.overdriveBtn.classList.toggle('is-armed', snapshot.overdriveArmed);
      this.overdriveBtn.classList.toggle(
        'is-ready',
        snapshot.overdriveReady && !snapshot.overdriveArmed,
      );

      if (snapshot.overdriveArmed) {
        this.overdriveFill.style.width = '100%';
        this.overdriveLabel.replaceChildren(emblem('fire'), ' 黄金火球已蓄能！');
        this.overdriveBtn.disabled = true;
      } else if (snapshot.overdriveReady) {
        this.overdriveFill.style.width = '100%';
        this.overdriveLabel.replaceChildren(emblem(skillArt), recast ? ` 再放一次 · 威力 ${snapshot.overdrivePower}%` : ` ${ultName} · 点击释放！`);
        this.overdriveBtn.disabled = false;
      } else {
        this.overdriveFill.style.width = `${pct}%`;
        this.overdriveLabel.replaceChildren(emblem(skillArt), recast ? ` 连放充能 ${pct}%` : ` ${ultName} ${pct}%`);
        this.overdriveBtn.disabled = true;
      }
    }

    const perkKey =
      snapshot.phase === 'PERK_SELECT'
        ? `${snapshot.circuitSlots.join(',')}:${snapshot.chamberTheme?.id ?? ''}:${snapshot.chamberTheme?.focusSchool ?? ''}|` +
          snapshot.perkChoices
            .map((choice) => `${choice.id}:${snapshot.perks[choice.id] ?? 0}`)
            .join('|')
        : '';
    if (perkKey !== this.prevPerkKey) {
      this.prevPerkKey = perkKey;
      if (snapshot.phase === 'PERK_SELECT') this.syncPerks(snapshot);
    }

    const remodelKey =
      snapshot.phase === 'REMODEL_SELECT'
        ? snapshot.remodelChoices.map((r) => r.id).join('|')
        : '';
    if (remodelKey !== this.prevRemodelKey) {
      this.prevRemodelKey = remodelKey;
      if (snapshot.phase === 'REMODEL_SELECT') this.syncRemodels(snapshot);
    }
  }

  private setModalOpen(modal: HTMLElement, open: boolean): void {
    modal.classList.toggle('is-open', open);
    modal.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  private markChoice(slot: ChoiceSlotRefs, recommended: boolean, reason = ''): void {
    slot.button.classList.toggle('is-recommended', recommended);
    slot.rarity.hidden = !recommended;
    slot.rarity.textContent = recommended ? '推荐' : '';
    slot.extra.className = reason ? 'perk-synergy-hint' : 'perk-synergy-hint is-hidden';
    slot.extra.textContent = reason;
  }

  private syncStarterChoices(snapshot: GameSnapshot): void {
    const pick = coreAdvice(snapshot.equippedWeapon);
    this.starterSlots.forEach((slot, i) => {
      const c = snapshot.starterChoices[i]!;
      slot.id = c.id;
      slot.button.classList.add('is-rare');
      setEmblem(slot.icon, c.id);
      slot.name.textContent = c.name;
      slot.tag.hidden = true;
      slot.desc.textContent = CORE_TEXT[c.id];
      this.markChoice(slot, c.id === pick, c.id === pick ? '搭配' + EQUIP_DEFS[snapshot.equippedWeapon].name : '');
    });
  }

  private syncEventChoices(snapshot: GameSnapshot): void {
    const abyss = snapshot.endlessAbyss;
    const pick = recommendEvent(snapshot);
    this.eventModal.querySelector('.perk-title')!.textContent = abyss ? '深渊战术' : '战后补给';
    this.eventModal.querySelector('.perk-subtitle')!.textContent = abyss
      ? '目标随敌人数量调整，清场也算成功'
      : '生命 ' + snapshot.coreHealth + '/' + snapshot.maxCoreHealth + '　护盾 ' + snapshot.coreShield + '/' + snapshot.maxCoreShield;
    this.eventSlots.forEach((slot, i) => {
      const ev = snapshot.eventChoices[i];
      slot.id = ev?.id ?? null;
      slot.button.classList.toggle('is-hidden', !ev);
      if (!ev) return;
      slot.button.classList.toggle('is-cursed', ev.id === 'abyss_bargain');
      slot.button.classList.toggle('is-epic', ev.id !== 'abyss_bargain');
      setEmblem(slot.icon, ev.id);
      slot.name.textContent = ev.name;
      slot.tag.hidden = !abyss;
      slot.tag.textContent = snapshot.abyssPower === ev.id ? '续用' : '5 波';
      slot.desc.textContent = abyss && ev.id === 'nano_repair' && snapshot.abyssPower === ev.id
        ? '续用不立即补盾。28 连击可回 1 盾，限一次。'
        : abyss ? ABYSS_TEXT[ev.id] ?? ev.description :
        ev.id === 'forge_anvil' && snapshot.weaponRemodels.length >= 2 ? '多 3 颗弹珠、一个高级技能和两次刷新。' : EVENT_TEXT[ev.id];
      this.markChoice(slot, ev.id === pick);
    });
  }

  private syncRemodels(s: GameSnapshot): void {
    const pick = recommendRemodel(s);
    this.remodelSlots.forEach((slot, i) => {
      const c = s.remodelChoices[i];
      slot.id = c?.id ?? null;
      slot.button.classList.toggle('is-hidden', !c);
      if (!c) return;
      slot.button.classList.add('is-epic');
      setEmblem(slot.icon, c.id);
      slot.name.textContent = c.name;
      slot.tag.hidden = true;
      slot.desc.textContent = REMODEL_TEXT[c.id];
      this.markChoice(slot, c.id === pick?.id, c.id === pick?.id ? pick.reason : '');
    });
  }

  private syncPerks(s: GameSnapshot): void {
    const pick = recommendPerk(s, computeMetaBonuses(this.callbacks.getMetaState()).affinityPerks);
    const theme = s.chamberTheme;
    this.perkModal.querySelector('.perk-title')!.textContent = theme?.id === 'chaos_gate' ? '混沌试炼'
      : theme?.id === 'circuit_conduit' ? '搭配连招' : theme?.id === 'duo_altar' ? '流派强化'
      : theme?.focusSchool ? SCHOOL_LABELS[theme.focusSchool] + '强化' : '选择技能';
    this.perkSlots.forEach((slot, i) => {
      const c = s.perkChoices[i];
      slot.id = c?.id ?? null;
      slot.button.classList.remove('is-rare', 'is-epic', 'is-cursed');
      slot.button.classList.toggle('is-hidden', !c);
      if (!c) return;
      if (c.rarity !== 'common') slot.button.classList.add('is-' + c.rarity);
      setEmblem(slot.icon, c.id);
      slot.name.textContent = c.name;
      slot.tag.textContent = c.role === 'pact' ? '有代价' : CIRCUIT_ROLE_LABELS[c.role] + ' ' + (s.perks[c.id] + 1) + '级';
      slot.desc.textContent = PERK_TEXT[c.id];
      const awaken = getSynergyHintForPerk(s.perks, c.id);
      const after = { ...s.perks, [c.id]: s.perks[c.id] + 1 };
      const routes = perkRoutes(after, c.id).filter(syn =>
        (PERK_DEFS[syn.keyPerk].role !== 'pact' || after[syn.keyPerk]) &&
        levelsToAwaken(after, syn) < levelsToAwaken(s.perks, syn));
      const route = routes[0];
      const hint = !route ? '' : after[route.keyPerk] ? route.name + '还差 ' + levelsToAwaken(after, route) + ' 级'
        : '可搭配' + PERK_DEFS[route.keyPerk].name;
      this.markChoice(slot, c.id === pick?.id, awaken ? '立即觉醒 · ' + awaken.name :
        c.id === pick?.id && pick.reason !== '适合当前流派' ? pick.reason : hint || (c.id === pick?.id ? pick.reason : ''));
    });
  }
}
