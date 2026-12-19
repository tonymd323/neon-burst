import { scratchStorage as localStorage } from '../scratch';
import {
  AimPreview,
  BALL_RADIUS,
  BASE_BALL_SPEED,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  Ball,
  BallSkinId,
  BoonChamberInfo,
  BossEventDef,
  BossCurse,
  TrialObjective,
  BossEventId,
  CELL_SIZE,
  GRID_COLS,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GRID_ROWS,
  CapsuleReward,
  CircuitRole,
  CircuitSlotIndex,
  CubePowerId,
  DefeatReason,
  EquipAffixId,
  EquipId,
  FloatingText,
  GameEvent,
  GameMode,
  GamePhase,
  GameSnapshot,
  HeroId,
  JourneyMilestoneId,
  LAUNCH_Y,
  LaserBeam,
  MetaBonuses,
  MetaState,
  ParagonBranchId,
  PerkDef,
  PerkId,
  StarterCoreId,
  SynergyId,
  type SixWavePracticeFailure,
  type SixWavePracticeOutcome,
  type WeeklyShotFailure,
  type WeeklyShotOutcome,
  TacticalDrinkId,
  Tile,
  WeaponRemodelDef,
  WeaponRemodelId,
} from './types';
import { ObjectPool } from './pool';
import { COMBAT_RULESET, LEGACY_COMBAT_RULESET, type CombatRuleset } from './ruleset';
import {
  CollisionHit,
  BASE_REFLECTION_EMPHASIS,
  BLACK_HOLE_RADIUS,
  BOARD_DEVICE_RADIUS,
  BUMPER_RADIUS,
  getAimAngle,
  launchBallCenterX,
  traceAimTrack,
  collideCircleAABB,
  collideCircleCircle,
  collideCircleTriangle,
  enforceMinVerticalVelocity,
  reflectVelocity,
  tileRect,
} from './physics';
import {
  BOSS_EVENTS,
  ABYSS_POWERS,
  planTrial,
  rollBossCurse,
  cursePenalty,
  PERK_DEFS,
  STARTER_CORES,
  STARTER_CORE_LIST,
  SYNERGY_DEFS,
  WEAPON_REMODEL_DEFS,
  computeActiveSynergies,
  computePerkStats,
  createEmptyPerks,
  getCrisisTierConfig,
  getStageInfo,
  rollBoonChamberTheme,
  rollBossEventChoices,
  rollPerkChoices,
  rollWeaponRemodels,
  summarizeTopPerks,
} from './perks';
import { BoardManager, isSolidTile, pendingBreach } from './board';
import {
  migrateLocalSave, progressKeys, migratePermanentCrisisTier, writePermanentCrisisTier,
  type DurableProgressStore,
} from './progress';
import {
  AFFIX_REFORGE_COST,
  BALL_SKIN_DEFS,
  CAPSULE_FIVE_COST,
  CAPSULE_SINGLE_COST,
  CUBE_POWER_DEFS,
  EQUIP_DEFS,
  HERO_DEFS,
  JOURNEY_MILESTONES,
  MAX_ARMED_DRINKS,
  OVERCLOCK_BOOST_COST,
  OVERCLOCK_BOOST_XP,
  PARAGON_BRANCH_MAX,
  PARAGON_MAX_LEVEL,
  TACTICAL_DRINK_DEFS,
  calculateRunInkCoins,
  calculateRunParagonXp,
  computeMetaBonuses,
  createEmptyJourney,
  createDefaultMetaState,
  getEquipActionCost,
  getHeroActionCost,
  getUnspentParagonPoints,
  grantParagonXp,
  isMilestoneClaimable,
  loadMetaState,
  rollEquipmentAffix,
  rollMysteryCapsule,
  saveMetaState,
} from './meta';

import {
  ensureSeasonStorage,
  getActiveStorageSeasonId,
  type SeasonStorageKeys,
} from './season';

import {
  type ProtocolConfig, type ProtocolChoice, type ProtocolState, createProtocol, protocolError,
  WX_TRIAL, protocolRoll, protocolHeat, protocolIncome, protocolEnemies, sampleProtocol, setupProtocolWave,
  setupProtocolNodes, routeChoices, TRAPS, RELICS, OATHS,
} from './protocol';

import {
  SIX_WAVE_PRACTICE_RULES, SIX_WAVE_PRACTICE_SEED, SIX_WAVE_PRACTICE_WAVES,
  type SixWavePracticeRule, type SixWavePracticeRuleId,
} from './sixWavePractice';
import { createMulberry32 } from './waveGenerator';
import type { WeeklyShotPuzzle } from './weeklyShotPuzzles';
import { copyWeeklyShotPuzzle } from './weeklyShotSession';

const MUTED_STORAGE_KEY = 'neon_burst_muted';
const SIX_WAVE_TOTAL = 6;
const SIX_WAVE_BOSS_TURNS = 3;
const LOCAL_PRACTICE_START_BALLS = 9;

interface LocalPracticeCombat {
  readonly seed: number;
  readonly random: () => number;
  readonly loadout: MetaState;
  readonly bonuses: MetaBonuses;
}

interface SixWaveRun extends LocalPracticeCombat {
  readonly kind: 'six-wave';
  turns: number;
  bossTurnsUsed: number;
  target: Tile | null;
  choices: readonly SixWavePracticeRule[];
  selectedRuleIds: SixWavePracticeRuleId[];
  outcome: SixWavePracticeOutcome | null;
  failureReason: SixWavePracticeFailure | null;
  breaches: number;
}

interface WeeklyShotRun extends LocalPracticeCombat {
  readonly kind: 'weekly-shot';
  readonly puzzle: WeeklyShotPuzzle;
  shotsUsed: number;
  target: Tile | null;
  outcome: WeeklyShotOutcome | null;
  failureReason: WeeklyShotFailure | null;
}

type LocalPracticeRun = SixWaveRun | WeeklyShotRun;

const LAUNCH_INTERVAL_SEC = 0.026;
export const COMBAT_TICK_HZ = 60;
export const COMBAT_TICK_SEC = 1 / COMBAT_TICK_HZ;
const MAX_QUICK_TICKS_PER_UPDATE = 120;
const MAX_QUICK_CPU_MS = 6;
const MAX_VOLLEY_TICKS = 60 * COMBAT_TICK_HZ;
// At 60 Hz, the v1.1.9 laser gate opened on tick seven: after six floating-point
// decrements from 1 the visual flash was still slightly above the 0.4 threshold.
const LASER_COOLDOWN_TICKS = 7;
const MAX_SPLITTER_CLONES_PER_TURN = 18;
const MAX_PRISM_CLONES_PER_TURN = 24;
const OVERDRIVE_POWER = [100, 50, 25] as const;
const DEG_7_RAD = (7 * Math.PI) / 180;
const DEG_24_RAD = (24 * Math.PI) / 180;

interface QueuedLaunchBall {
  angle: number;
  isPhantom: boolean;
  isOverdrive: boolean;
  damage: number;
  speed: number;
  hue: number;
  pierceLeft: number;
  radius: number;
  spawnOffsetX: number;
  circuitBoosted: boolean;
  isHeavySlug: boolean;
  isVoltOrb: boolean;
  isMagmaShell: boolean;
  isSplatEmpower?: boolean;
}

export interface StartGameOptions {
  crisisTier?: number;
  promptStarter?: boolean;
}

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Ignore storage access failures in headless/Node environments
  }
  return null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage access failures in headless/Node environments
  }
}

function clampLaunchAngle(angle: number): number {
  return Math.min(-0.12, Math.max(-Math.PI + 0.12, angle));
}

function tileCenter(tile: Tile): { x: number; y: number } {
  const rect = tileRect(tile);
  return {
    x: rect.x + rect.w * 0.5,
    y: rect.y + rect.h * 0.5,
  };
}

export class GameEngine {
  readonly board = new BoardManager();
  readonly ballPool: ObjectPool<Ball>;
  readonly laserPool: ObjectPool<LaserBeam>;
  readonly textPool: ObjectPool<FloatingText>;

  aimPreview: AimPreview = { valid: false, angle: -Math.PI / 2, points: [] };

  private readonly onEvent?: (ev: GameEvent) => void;
  private mode: GameMode = 'roguelite';
  private phase: GamePhase = 'MENU';
  private wave = 1;
  private score = 0;
  private bestScore = 0;
  private bestRogueliteScore = 0;
  private bestZenScore = 0;
  private privateBestSeason: string | null = null;
  private privateBestCheckedSecond = NaN;
  private crisisTier = 1;
  private unlockedTier = 1;
  private scoreMultiplier = 1;
  private baseMaxShield = 3;
  private coreShield = 3;
  private readonly maxCoreHealth = 3;
  private coreHealth = this.maxCoreHealth;
  private runDrinks = new Set<TacticalDrinkId>();
  private rescueReady = false;
  private abyssPower: BossEventId | null = null;
  private barrierUsed = false;
  private enrageDamage = 2;
  private turnKills = 0;
  private eliteKills = 0;
  private trial: TrialObjective | null = null;
  private lastCurse: BossCurse | null = null;
  private curseTurns = 0;

  private get trialProgress(): number {
    if (!this.trial) return 0;
    if (this.trial.id === 'elite') return this.eliteKills;
    if (this.trial.id === 'combo') return this.phase === 'FIRING' ? this.combo : 0;
    return this.turnKills;
  }
  private stolenShield = false;
  private stolenShieldThisCycle = false;
  private shieldChargeKills = 0;
  private lastShieldHealWave = -99;
  private readonly hammered = new Set<number>();
  private glassStrikeUsed = false;
  private chaosClones = 0;
  private readonly shocked = new Set<number>();
  private readonly shattered = new Set<number>();
  private pursuitCount = 0;
  private circuitCastsThisTurn = 0;
  private readonly circuitTargetCooldown = new Map<number, number>();
  private readonly stickyMineHits = new Map<number, number>();
  private readonly stickyMineCasts = new Map<number, number>();
  private readonly voidHitCounts = new Map<number, number>();
  private readonly voidImplosionCasts = new Map<number, number>();
  private bossHitCounterThisTurn = 0;
  private overdriveTriggerQuarter = 0;
  private gatlingNextMark = 12;
  private lastLaunchAngle = -Math.PI / 2;
  private surgeFirstCastArmed = 0;
  private soulstoneBrokenThisTurn = false;
  private orbitTurretLaunched = 0;
  private frostNovaCastsThisTurn = 0;
  private activeLaunchInterval = LAUNCH_INTERVAL_SEC;
  private weaponRemodels: WeaponRemodelId[] = [];
  private remodelChoices: WeaponRemodelDef[] = [];
  private circuitSlots: [PerkId | null, PerkId | null, PerkId | null] = [null, null, null];
  private chamberTheme: BoonChamberInfo | null = null;
  private bossTurnsLeft: number | null = null;
  private starterCore: StarterCoreId | null = null;
  private eventChoices: BossEventDef[] = [];
  private defeatReason: DefeatReason = null;
  private victoryAchieved = false;
  private endlessAbyss = false;
  private runDurationSec = 0;
  private rerollsLeft = 3;
  private knownSynergies = new Set<SynergyId>();

  private totalBalls = 6;
  private pendingBallsGained = 0;
  private combo = 0;
  private maxCombo = 0;
  private lastComboLaserMark = 0;
  private overdriveCharge = 0;
  private overdriveArmed = false;
  private pendingImpact = 0;
  private volleyBoost = 0;
  private lastMainHit: {tile:Tile; scale:number} | null = null;
  private volleyCasts = 0;

  private get nextOverdrivePower(): number {
    return OVERDRIVE_POWER[this.volleyCasts] ?? 12;
  }
  private overdriveCritBonusThisTurn = 0;
  private overdrivePhantomSplitThisTurn = false;
  private fastForward = false;
  private firingElapsed = 0;
  private simulationRuleset: CombatRuleset = LEGACY_COMBAT_RULESET;
  private runOriginRuleset: CombatRuleset = LEGACY_COMBAT_RULESET;
  private quickFinishSteps = 0;
  private quickFinishingVolley = false;
  private combatTickBudget = 0;
  private volleyTick = 0;
  private readonly laserReadyAtTick = new Map<number, number>();

  /** Keep the legacy rules by default. The private Mini Game entry opts in before opening a run. */
  useCombatRuleset(ruleset: CombatRuleset): boolean {
    if (this.phase !== 'MENU' || (ruleset !== COMBAT_RULESET && ruleset !== LEGACY_COMBAT_RULESET)) {
      return false;
    }
    this.simulationRuleset = this.runOriginRuleset = ruleset;
    return true;
  }

  /** The rules provenance of this run, which does not change when a legacy run is resumed. */
  get checkpointRuleset(): CombatRuleset {
    return this.runOriginRuleset;
  }

  get checkpointIsLegacy(): boolean {
    return this.runOriginRuleset === LEGACY_COMBAT_RULESET;
  }

  /** Number of authoritative fixed ticks advanced this volley. */
  get combatTick(): number {
    return this.volleyTick;
  }

  get finishingVolley(): boolean {
    return this.phase === 'FIRING' && (this.simulationRuleset === COMBAT_RULESET
      ? this.quickFinishingVolley : this.quickFinishSteps > 0);
  }

  quickFinishVolley(): void {
    if (this.phase !== 'FIRING' || this.finishingVolley) return;
    if (this.simulationRuleset === COMBAT_RULESET) {
      // In v2, drain the same fixed ticks sooner without doing a manual recall.
      this.quickFinishingVolley = true;
    } else {
      this.quickFinishSteps = this.fastForward ? 720 : 1800;
    }
  }

  private endVolleyClock(): void {
    this.quickFinishSteps = 0;
    this.quickFinishingVolley = false;
    this.combatTickBudget = 0;
    this.laserReadyAtTick.clear();
  }

  private resetVolleyClock(): void {
    this.endVolleyClock();
    this.volleyTick = this.firingElapsed = 0;
  }
  private launchX = BOARD_WIDTH / 2;
  private nextLaunchX: number | null = null;
  private perks: Record<PerkId, number> = createEmptyPerks();
  private perkChoices: PerkDef[] = [];
  private muted = false;

  private launchQueue: QueuedLaunchBall[] = [];
  private launchQueueIndex = 0;
  private spawnAccumulator = 0;
  private splitterClonesThisTurn = new Map<number, number>();
  private prismClonesThisTurn = 0;
  private blackHoleSwallowedThisTurn = 0;
  private readonly spatialGrid: Array<Tile | null> = new Array<Tile | null>(GRID_COLS * GRID_ROWS).fill(null);
  private frameBonuses: MetaBonuses | null = null;
  private heroReactions = false;
  enableHeroReactions(): void { this.heroReactions = true; }
  private showHeroAction(hero: HeroId, action: 'wall_chain' | 'pierce' | 'elite_hit', ball: Ball): void {
    if (this.heroReactions && (this.protocol?.config.hero ?? this.combatLoadout.selectedHero)===hero) {
      this.emit({type:'hero_action', action, x:ball.x, y:ball.y});
    }
  }
  private activePerkStats: ReturnType<typeof computePerkStats> | null = null;
  private hitTextsThisFrame = 0;
  private suppressingOverdriveCharge = false;
  private meta!: MetaState;
  private owner?: string | null;
  onProgressChange?: () => void;
  private lastRunCoinsEarned = 0;
  private lastRunParagonXp = 0;
  private runCoinsAwarded = false;
  private runReceipt = '';

  bindRun(id: string): void {
    if (this.localPractice) return;
    this.runReceipt = id;
  }
  private runKills = 0;
  private runCoinDrinkMult = 1;
  private runXpDrinkMult = 1;
  private cubeEchoUsedThisTurn = false;
  private damageRemainder = 0.5;

  constructor(
    onEvent?: (ev: GameEvent) => void,
    owner?: string | null,
    private readonly permanentProgress?: DurableProgressStore,
    // Only the private WeChat entry supplies a verified opening-season reader.
    // null means an unproven/restored old run, never today's season by default.
    private readonly privateRunSeason?: () => string | null,
  ) {
    this.onEvent = onEvent;

    this.ballPool = new ObjectPool<Ball>(420, (index) => ({
      active: false,
      id: index + 1,
      x: BOARD_WIDTH / 2,
      y: LAUNCH_Y,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      damage: 1,
      isPhantom: false,
      isOverdrive: false,
      pierceLeft: 0,
      echoed: false,
      prismUsed: false,
      wallBounced: false,
      circuitBoosted: false,
      hoverTimer: 0,
      hoverCastsLeft: 2,
      pierceBonusMult: 0,
      isHeavySlug: false,
      isVoltOrb: false,
      isMagmaShell: false,
      hue: 185,
      trailX: new Float32Array(12),
      trailY: new Float32Array(12),
      trailCount: 0,
      horizontalBounces: 0,
      lastSplitterId: 0,
    }));

    this.laserPool = new ObjectPool<LaserBeam>(64, () => ({
      active: false,
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
      hue: 270,
      life: 0,
      maxLife: 0.24,
      width: 8,
    }));

    this.textPool = new ObjectPool<FloatingText>(160, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -38,
      text: '',
      hue: 185,
      scale: 1,
      life: 0,
      maxLife: 0.65,
    }));

    const permanent = permanentProgress ? migratePermanentCrisisTier(permanentProgress, owner) : null;
    // A failed write must not erase the old seasonal evidence on rollover.
    if (!permanent || permanent.persisted) ensureSeasonStorage();
    this.useAccount(owner, permanent?.tier);
    const storedMuted = readStorage(MUTED_STORAGE_KEY);
    if (storedMuted === 'true') {
      this.muted = true;
    }
  }

  useAccount(owner?: string | null, provenTierAtStartup?: number): void {
    if (this.localPractice) return;
    if (owner !== undefined) migrateLocalSave(owner);
    this.owner = owner;
    this.protocolUnlocked = readStorage(progressKeys(owner).meta + ':protocol') === '1';
    this.meta = loadMetaState(progressKeys(owner).meta);
    const keys = this.getStorageKeys();
    this.loadBestScores(keys);
    this.privateBestSeason = null;

    const storedTier = this.permanentProgress
      ? provenTierAtStartup ?? migratePermanentCrisisTier(this.permanentProgress, owner).tier
      : this.readStoredInt(keys.unlockedTier, 1);
    this.unlockedTier = Math.max(1, Math.min(5, storedTier));
  }

  private getStorageKeys(seasonId?: string): SeasonStorageKeys {
    return progressKeys(this.owner, seasonId);
  }

  private loadBestScores(keys: SeasonStorageKeys): void {
    this.bestScore = this.readStoredInt(keys.bestScore, 0);
    this.bestRogueliteScore = this.readStoredInt(keys.bestRoguelite, this.privateRunSeason ? 0 : this.bestScore);
    this.bestZenScore = this.readStoredInt(keys.bestZen, 0);
    this.bestScore = Math.max(this.bestScore, this.bestRogueliteScore, this.bestZenScore);
  }

  private refreshPrivateBestSeason(): string {
    // Season boundaries are exact seconds. Avoid computing calendar
    // labels or reading storage for each frame/hit in the same second.
    const second = Math.floor(Date.now() / 1000);
    if (this.privateBestSeason !== null && this.privateBestCheckedSecond === second) return this.privateBestSeason;
    this.privateBestCheckedSecond = second;
    const season = getActiveStorageSeasonId(second * 1000);
    if (season !== this.privateBestSeason) {
      this.privateBestSeason = season;
      this.loadBestScores(this.getStorageKeys(season));
    }
    return season;
  }

  private privateWritableRunSeason(): string | null {
    const active = this.refreshPrivateBestSeason();
    return this.privateRunSeason?.() === active ? active : null;
  }

  private persistMeta(): void {
    if (this.localPractice) return;
    saveMetaState(this.meta, progressKeys(this.owner).meta);
    this.onProgressChange?.();
  }

  restoreProgress(meta: MetaState): void {
    if (this.localPractice) return;
    this.meta = meta;
    saveMetaState(meta, progressKeys(this.owner).meta);
  }

  private readStoredInt(key: string, fallback: number): number {
    const raw = readStorage(key);
    if (raw === null) return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  }

  get balls(): Ball[] {
    return this.ballPool.items;
  }

  get lasers(): LaserBeam[] {
    return this.laserPool.items;
  }

  get floatingTexts(): FloatingText[] {
    return this.textPool.items;
  }

  private get combatLoadout(): MetaState {
    return this.localPractice?.loadout ?? this.meta;
  }

  private getMetaBonuses(): MetaBonuses {
    return this.localPractice?.bonuses ?? this.protocol?.bonuses ?? computeMetaBonuses(this.meta);
  }

  getMetaState(): MetaState {
    const activeSeasonId = this.localPractice ? null :
      this.privateRunSeason ? this.refreshPrivateBestSeason() : getActiveStorageSeasonId();
    const meta = this.combatLoadout;
    let journey = meta.journey;
    if (activeSeasonId !== null && journey.seasonId !== activeSeasonId) {
      journey = createEmptyJourney(activeSeasonId);
      if (!this.privateRunSeason) {
        this.meta.journey = journey;
        this.persistMeta();
      }
    }
    return {
      ...meta,
      heroLevels: { ...meta.heroLevels },
      equipLevels: { ...meta.equipLevels },
      equipAffixes: { ...meta.equipAffixes },
      cubeUnlocked: [...meta.cubeUnlocked],
      paragon: {
        level: meta.paragon.level,
        xp: meta.paragon.xp,
        points: { ...meta.paragon.points },
      },
      journey: {
        ...journey,
        claimed: [...journey.claimed],
      },
      unlockedSkins: [...meta.unlockedSkins],
      drinkInventory: { ...meta.drinkInventory },
      armedDrinks: [...meta.armedDrinks],
    };
  }

  selectHero(id: HeroId): boolean {
    if (this.localPractice) return false;
    if (!(id in HERO_DEFS)) {
      return false;
    }
    if ((this.meta.heroLevels[id] ?? 0) <= 0) {
      return false;
    }
    this.meta.selectedHero = id;
    this.persistMeta();
    return true;
  }

  unlockOrUpgradeHero(id: HeroId): boolean {
    if (this.localPractice) return false;
    if (!(id in HERO_DEFS)) {
      return false;
    }
    const cost = getHeroActionCost(this.meta, id);
    if (cost === null || this.meta.inkCoins < cost) {
      return false;
    }
    this.meta.inkCoins -= cost;
    this.meta.heroLevels[id] = (this.meta.heroLevels[id] ?? 0) + 1;
    this.meta.selectedHero = id;
    this.persistMeta();
    return true;
  }

  equipItem(id: EquipId): boolean {
    if (this.localPractice) return false;
    const def = EQUIP_DEFS[id];
    if (!def) {
      return false;
    }
    if ((this.meta.equipLevels[id] ?? 0) <= 0) {
      return false;
    }
    if (def.slot === 'weapon') {
      this.meta.equippedWeapon = id;
    } else {
      this.meta.equippedCharm = id;
    }
    this.persistMeta();
    return true;
  }

  unlockOrUpgradeEquip(id: EquipId): boolean {
    if (this.localPractice) return false;
    const def = EQUIP_DEFS[id];
    if (!def) {
      return false;
    }
    const cost = getEquipActionCost(this.meta, id);
    if (cost === null || this.meta.inkCoins < cost) {
      return false;
    }
    this.meta.inkCoins -= cost;
    this.meta.equipLevels[id] = (this.meta.equipLevels[id] ?? 0) + 1;
    if (def.slot === 'weapon') {
      this.meta.equippedWeapon = id;
    } else {
      this.meta.equippedCharm = id;
    }
    this.persistMeta();
    return true;
  }

  reforgeEquipAffix(id: EquipId): EquipAffixId | null {
    if (this.localPractice) return null;
    if (!(id in EQUIP_DEFS)) return null;
    if ((this.meta.equipLevels[id] ?? 0) <= 0) return null;
    if (this.meta.inkCoins < AFFIX_REFORGE_COST) return null;
    this.meta.inkCoins -= AFFIX_REFORGE_COST;
    const rolled = rollEquipmentAffix(this.meta.equipAffixes[id]);
    this.meta.equipAffixes[id] = rolled;
    this.persistMeta();
    return rolled;
  }

  unlockOrEquipCubePower(id: CubePowerId): boolean {
    if (this.localPractice) return false;
    const def = CUBE_POWER_DEFS[id];
    if (!def) return false;
    const unlocked = this.meta.cubeUnlocked.includes(id);
    if (!unlocked) {
      if (this.meta.inkCoins < def.unlockCost) return false;
      this.meta.inkCoins -= def.unlockCost;
      this.meta.cubeUnlocked.push(id);
    }
    if (def.slot === 'weapon') {
      this.meta.cubeWeaponPower = this.meta.cubeWeaponPower === id && unlocked ? null : id;
    } else {
      this.meta.cubeCharmPower = this.meta.cubeCharmPower === id && unlocked ? null : id;
    }
    this.persistMeta();
    return true;
  }

  allocateParagonPoint(branch: ParagonBranchId): boolean {
    if (this.localPractice) return false;
    if (getUnspentParagonPoints(this.meta) <= 0) return false;
    const cur = this.meta.paragon.points[branch] ?? 0;
    if (cur >= PARAGON_BRANCH_MAX) return false;
    this.meta.paragon.points[branch] = cur + 1;
    this.persistMeta();
    return true;
  }

  resetParagonPoints(): boolean {
    if (this.localPractice) return false;
    const p = this.meta.paragon.points;
    if (p.offense + p.precision + p.arcane + p.fortune <= 0) return false;
    p.offense = 0;
    p.precision = 0;
    p.arcane = 0;
    p.fortune = 0;
    this.persistMeta();
    return true;
  }

  claimJourneyMilestone(id: JourneyMilestoneId): boolean {
    if (this.localPractice) return false;
    if (this.privateRunSeason && this.meta.journey.seasonId !== this.refreshPrivateBestSeason()) return false;
    const def = JOURNEY_MILESTONES.find((m) => m.id === id);
    if (!def || !isMilestoneClaimable(this.meta, id)) {
      return false;
    }
    this.meta.journey.claimed.push(id);
    if (def.rewardCoins > 0) {
      this.meta.inkCoins += def.rewardCoins;
    }
    if (def.rewardParagonXp > 0) {
      grantParagonXp(this.meta, def.rewardParagonXp);
    }
    if (def.unlockHero) {
      if ((this.meta.heroLevels[def.unlockHero] ?? 0) <= 0) {
        this.meta.heroLevels[def.unlockHero] = 1;
        this.meta.selectedHero = def.unlockHero;
      } else {
        this.meta.inkCoins += HERO_DEFS[def.unlockHero].unlockCost;
      }
    }
    if (def.unlockEquip) {
      const eq = EQUIP_DEFS[def.unlockEquip];
      if ((this.meta.equipLevels[def.unlockEquip] ?? 0) <= 0) {
        this.meta.equipLevels[def.unlockEquip] = 1;
        if (eq.slot === 'weapon') {
          this.meta.equippedWeapon = def.unlockEquip;
        } else {
          this.meta.equippedCharm = def.unlockEquip;
        }
      } else {
        this.meta.inkCoins += eq.unlockCost;
      }
    }
    this.persistMeta();
    return true;
  }

  buyOverclockBoost(): boolean {
    if (this.localPractice) return false;
    if (this.meta.paragon.level >= PARAGON_MAX_LEVEL) return false;
    if (this.meta.inkCoins < OVERCLOCK_BOOST_COST) return false;
    this.meta.inkCoins -= OVERCLOCK_BOOST_COST;
    grantParagonXp(this.meta, OVERCLOCK_BOOST_XP);
    this.persistMeta();
    return true;
  }

  openMysteryCapsules(count: 1 | 5): CapsuleReward[] {
    if (this.localPractice) return [];
    const cost = count === 5 ? CAPSULE_FIVE_COST : CAPSULE_SINGLE_COST;
    if (this.meta.inkCoins < cost) return [];
    this.meta.inkCoins -= cost;
    const rewards: CapsuleReward[] = [];
    for (let i = 0; i < count; i++) {
      rewards.push(rollMysteryCapsule(this.meta));
    }
    this.persistMeta();
    return rewards;
  }

  buyOrSelectBallSkin(id: BallSkinId): boolean {
    if (this.localPractice) return false;
    const def = BALL_SKIN_DEFS[id];
    if (!def) return false;
    if (!this.meta.unlockedSkins.includes(id)) {
      if (this.meta.inkCoins < def.directCost) return false;
      this.meta.inkCoins -= def.directCost;
      this.meta.unlockedSkins.push(id);
    }
    this.meta.selectedBallSkin = id;
    this.persistMeta();
    return true;
  }

  buyTacticalDrink(id: TacticalDrinkId, qty = 1): boolean {
    if (this.localPractice) return false;
    const def = TACTICAL_DRINK_DEFS[id];
    if (!def) return false;
    const count = Math.max(1, Math.min(10, Math.floor(qty)));
    const totalCost = def.cost * count;
    if (this.meta.inkCoins < totalCost) return false;
    this.meta.inkCoins -= totalCost;
    this.meta.drinkInventory[id] = Math.min(99, (this.meta.drinkInventory[id] ?? 0) + count);
    if (
      !this.meta.armedDrinks.includes(id) &&
      this.meta.armedDrinks.length < MAX_ARMED_DRINKS
    ) {
      this.meta.armedDrinks.push(id);
    }
    this.persistMeta();
    return true;
  }

  toggleArmDrink(id: TacticalDrinkId): boolean {
    if (this.localPractice) return false;
    if (!(id in TACTICAL_DRINK_DEFS)) return false;
    const idx = this.meta.armedDrinks.indexOf(id);
    if (idx >= 0) {
      this.meta.armedDrinks.splice(idx, 1);
      this.persistMeta();
      return true;
    }
    if ((this.meta.drinkInventory[id] ?? 0) <= 0) return false;
    if (this.meta.armedDrinks.length >= MAX_ARMED_DRINKS) {
      this.meta.armedDrinks.shift();
    }
    this.meta.armedDrinks.push(id);
    this.persistMeta();
    return true;
  }

  setUnlockedTier(tier: number): void {
    if (this.localPractice) return;
    const clamped = Math.max(1, Math.min(5, Math.floor(tier || 1)));
    if (this.permanentProgress) {
      this.unlockedTier = Math.max(clamped, this.unlockedTier);
      writePermanentCrisisTier(this.permanentProgress, this.unlockedTier, this.owner);
    } else if (clamped > this.unlockedTier) {
      this.unlockedTier = clamped;
      writeStorage(this.getStorageKeys().unlockedTier, String(this.unlockedTier));
    }
  }

  syncCloudBestScores(bestRoguelite?: number, bestZen?: number): void {
    if (this.localPractice) return;
    if (this.privateRunSeason) return; // Private builds have no cloud score source.
    const keys = this.getStorageKeys();
    if (typeof bestRoguelite === 'number' && Number.isFinite(bestRoguelite)) {
      this.bestRogueliteScore = Math.max(this.bestRogueliteScore, Math.floor(bestRoguelite));
      writeStorage(keys.bestRoguelite, String(this.bestRogueliteScore));
    }
    if (typeof bestZen === 'number' && Number.isFinite(bestZen)) {
      this.bestZenScore = Math.max(this.bestZenScore, Math.floor(bestZen));
      writeStorage(keys.bestZen, String(this.bestZenScore));
    }
    this.bestScore = Math.max(this.bestScore, this.bestRogueliteScore, this.bestZenScore);
    writeStorage(keys.bestScore, String(this.bestScore));
  }

  private protocol: ProtocolState | null = null;
  private localPractice: LocalPracticeRun | null = null;
  private get sixWaveRun(): SixWaveRun | null {
    return this.localPractice?.kind === 'six-wave' ? this.localPractice : null;
  }
  private get weeklyShotRun(): WeeklyShotRun | null {
    return this.localPractice?.kind === 'weekly-shot' ? this.localPractice : null;
  }
  private protocolUnlocked = false;
  private assisted = false;
  private adRerolled = false;
  private adRevived = false;
  private coinsDoubled = false;
  private revivePoint: string | null = null;
  private reviveCoins = 0;
  private reviveXp = 0;
  private reviveKills = 0;

  private readonly runRoll = (): number => this.localPractice?.random() ??
    (this.protocol ? protocolRoll(this.protocol) : Math.random());

  unlockProtocol(): void {
    if (this.localPractice) return;
    if (this.protocolUnlocked) return;
    this.protocolUnlocked = true;
    writeStorage(progressKeys(this.owner).meta + ':protocol', '1');
  }

  startProtocol(config: ProtocolConfig): boolean {
    if (this.localPractice) return false;
    if ((!this.protocolUnlocked && !(WX_TRIAL && config.practice)) || protocolError(config)) return false;
    const run = createProtocol(config, this.meta.selectedHero, this.meta.equippedWeapon);
    this.beginRun('roguelite', {crisisTier:5, promptStarter:true}, run);
    return true;
  }

  private get canAdReroll(): boolean {
    return !this.localPractice && this.phase === 'PERK_SELECT' && !this.adRerolled && this.rerollsLeft === 0 &&
      !this.protocol?.config.practice && this.canReroll();
  }

  rerollWithAd(): boolean {
    if (!this.canAdReroll) return false;
    this.rerollsLeft++;
    this.adRerolled = this.assisted = true;
    return this.rerollPerks();
  }

  private get canRevive(): boolean {
    return !this.localPractice && this.phase === 'GAME_OVER' && !!this.revivePoint && !this.adRevived && !this.coinsDoubled &&
      this.coreHealth === 0 && !this.victoryAchieved && !this.protocol?.config.practice;
  }

  reviveWithAd(): boolean {
    if (!this.canRevive || !this.revivePoint) return false;
    const coins = this.lastRunCoinsEarned, xp = this.lastRunParagonXp, kills = this.runKills;
    if (!this.restoreRun(this.revivePoint, true)) return false;
    this.revivePoint = null;
    this.adRevived = this.assisted = true;
    this.reviveCoins = coins;
    this.reviveXp = xp;
    this.reviveKills = kills;
    this.coreHealth = 1;
    this.coreShield = Math.min(this.getEffectiveMaxShield(), 2);
    return true;
  }

  private get canDoubleCoins(): boolean {
    return !this.localPractice && this.phase === 'GAME_OVER' && this.runCoinsAwarded && this.lastRunCoinsEarned > 0 &&
      !this.coinsDoubled && !this.protocol?.config.practice;
  }

  doubleRunCoins(): boolean {
    if (!this.canDoubleCoins) return false;
    this.coinsDoubled = true;
    this.meta.inkCoins += this.lastRunCoinsEarned;
    this.lastRunCoinsEarned *= 2;
    this.persistMeta();
    return true;
  }

  private offerProtocol(title:string, choices:ProtocolChoice[]):void {
    const p = this.protocol!;
    p.title = title;
    p.choices = choices;
    this.phase = choices.length ? 'PROTOCOL_SELECT' : 'AIMING';
  }

  private offerRelics():void {
    const p = this.protocol!;
    if (p.relics.length >= 3) {
      protocolIncome(p,40);
      this.phase = 'AIMING';
      return;
    }
    const pool = Object.keys(RELICS).filter(name => !p.relics.includes(name));
    const choices = sampleProtocol(p,pool,3).map(name => ({
      id:'relic:'+name, name, desc:RELICS[name]!, tag:'遗物',
    }));
    this.offerProtocol('选择遗物',choices);
  }

  private offerMarket():void {
    const p = this.protocol!;
    const choices:ProtocolChoice[] = [];
    const add = (id:string, name:string, desc:string, cost:number):void => {
      if (p.embers >= cost) choices.push({id:'buy:'+id,name,desc,tag:cost+' 火种'});
    };
    const life = p.config.levels.life || 0;
    if (life === 0 && this.coreHealth < this.maxCoreHealth) add('life','核心维修','恢复 1 生命',60);
    if (life < 2 && this.coreShield < this.getEffectiveMaxShield()) add('shield','修补防线','恢复 1 护盾',30);
    if (p.relics.length < 3) add('relic','宝库钥匙','挑选一件遗物',100);
    add('perk','工坊图纸','挑选一项技能',45);
    add('refresh','重骰','刷新次数 +1',20);
    if (choices.length < 2 && this.coreShield >= 2) {
      choices.push({id:'buy:blood_pact',name:'护盾献祭',desc:'献祭 1 点护盾，换取 65 火种并充满 40% 超载',tag:'风险交易'});
    }
    this.offerProtocol('夜市 · '+p.embers+' 火种',[
      ...choices.slice(0,2),{id:'leave',name:'保留火种',desc:'带着剩余火种前往下一波',tag:'离开'},
    ]);
  }

  chooseProtocol(id:string):boolean {
    const p = this.protocol;
    if (!p || this.phase !== 'PROTOCOL_SELECT' || !p.choices.some(c=>c.id===id)) return false;
    p.choices = [];
    p.title = '';
    this.phase = 'AIMING';
    if (id.startsWith('take:')) {
      const pick = id.slice(5);
      const pair = p.deck.slice(p.owned.length*2,p.owned.length*2+2);
      p.owned.push(pick);
      p.inherited.push(pair.find(t=>t!==pick)!);
      this.advanceProtocolWave();
      this.offerRelics();
      return true;
    }
    if (id.startsWith('relic:')) {
      const relic = id.slice(6);
      p.relics.push(relic);
      if (relic === '超导回路') p.bonuses.overdriveChargeMult *= 1.35;
      if (relic === '精准主义') p.bonuses.bonusPierce++;
      if (p.route === 'elite') {
        p.route = '';
        this.offerProtocolPerks();
      }
      return true;
    }
    if (id.startsWith('buy:') || id === 'leave') {
      switch (id) {
        case 'buy:life': p.embers -= 60; this.coreHealth++; break;
        case 'buy:shield': p.embers -= 30; this.restoreShield(1); break;
        case 'buy:relic': p.embers -= 100; this.offerRelics(); break;
        case 'buy:perk': p.embers -= 45; this.offerProtocolPerks(); break;
        case 'buy:refresh': p.embers -= 20; this.rerollsLeft++; break;
        case 'buy:blood_pact':
          if (this.coreShield >= 2) {
            this.coreShield--;
            protocolIncome(p, 65);
            this.overdriveCharge = Math.min(100, this.overdriveCharge + 40);
          }
          break;
      }
      return true;
    }
    p.route = id;
    this.advanceProtocolWave();
    switch (id) {
      case 'market': protocolIncome(p,20); this.offerMarket(); break;
      case 'forge': this.offerProtocolPerks(true); break;
      case 'supply': this.totalBalls += 2; this.rerollsLeft++; break;
      case 'chaos': this.coreShield--; this.bonusPerk(true); this.overdriveCharge = 100; break;
    }
    return true;
  }

  private offerProtocolPerks(forge = false):void {
    const p = this.protocol!;
    const n = 3-(p.config.levels.choice||0);
    this.chamberTheme = forge
      ? {id:'circuit_conduit',title:'回路工坊',subtitle:'装配新的回路组件'}
      : rollBoonChamberTheme(this.wave,this.perks,this.runRoll);
    this.chamberTheme.title = this.chamberTheme.title.replace('3选1',n+'选1');
    if (n<3) this.chamberTheme.subtitle = '苛刻抉择 · 候选 '+n+' 项';
    this.perkChoices = rollPerkChoices(this.perks,n,this.runRoll,undefined,{
      affinityPerks:new Set(p.bonuses.affinityPerks), chamber:this.chamberTheme, circuitSlots:this.circuitSlots,
    });
    if (p.config.buffs.includes('focus') && !forge) {
      const synergy = this.starterCore === 'thunder_core' ? SYNERGY_DEFS.storm_matrix
        : this.starterCore === 'phantom_core' ? SYNERGY_DEFS.phantom_swarm : SYNERGY_DEFS.fusion_inferno;
      const pick = [synergy.keyPerk,...synergy.supportPerks].find(key =>
        this.perks[key] < Math.min(2,PERK_DEFS[key].maxStacks) && !this.perkChoices.some(c=>c.id===key));
      if (pick) this.perkChoices[0] = PERK_DEFS[pick];
    }
    this.phase = this.perkChoices.length ? 'PERK_SELECT' : 'AIMING';
    if (this.perkChoices.length) this.emit({type:'perk_prompt',choices:[...this.perkChoices]});
  }

  private offerProtocolRemodel():void {
    this.remodelChoices = rollWeaponRemodels(this.weaponRemodels,3,this.runRoll);
    this.phase = this.remodelChoices.length ? 'REMODEL_SELECT' : 'AIMING';
  }

  private protocolTileAllocator(): (() => number) | undefined {
    return this.simulationRuleset === COMBAT_RULESET ? () => this.board.allocateTileId() : undefined;
  }

  private advanceProtocolWave():void {
    const p = this.protocol!;
    const firstId = this.simulationRuleset === COMBAT_RULESET
      ? this.board.nextTileIdMarker : this.board.tiles.reduce((max,t)=>Math.max(max,t.id+1),1);
    this.wave++;
    const ration = p.config.levels.ration || 0;
    const rationSuppress = (ration === 1 && this.wave % 3 === 0) || (ration >= 2 && this.wave % 2 === 0);
    this.board.spawnWave(this.wave,'roguelite',this.totalBalls,{
      crisisTier:5,
      suppressFreeAddBall:computePerkStats(this.perks,this.weaponRemodels).suppressFreeAddBall || rationSuppress,
    });
    setupProtocolWave(p,this.wave,this.board.tiles,firstId,this.protocolTileAllocator());
    this.phase = 'AIMING';
    if (this.board.hasBoss()) {
      const turns = this.wave === 5 ? 5 : this.wave === 10 ? 6 : 7;
      const minTurns = this.wave === 15 ? 4 : 3;
      this.bossTurnsLeft = Math.max(minTurns,turns - (p.config.levels.clock || 0)) + Number(p.relics.includes('时间锚点')) + Number(this.wave===15 && p.oathsWon?.includes(14) === true);
      this.enrageDamage = 2;
    } else this.bossTurnsLeft = null;
  }

  private clearProtocolWave(wasBoss:boolean):void {
    const p = this.protocol!;
    const wave = this.wave;
    const beforeEmbers = p.embers;
    protocolIncome(p,wasBoss ? 36 : 14);
    const gainedEmbers = p.embers - beforeEmbers;
    if (gainedEmbers > 0) {
      this.spawnFloatingText(BOARD_WIDTH / 2, GRID_OFFSET_Y + 92, `+${gainedEmbers} 火种`, 38, 1.05);
    }
    this.emit({type:'wave_clear',wave});
    if (wave === 15 && wasBoss) {
      this.victoryAchieved = true;
      this.triggerGameOver();
      return;
    }
    if (wasBoss) {
      const pair = p.deck.slice(p.owned.length*2,p.owned.length*2+2);
      this.offerProtocol('收编一枚 · 另一枚归终章首领',pair.map((id,i)=>({
        id:'take:'+id,name:TRAPS[id]!.name,tag:'收编',
        desc:TRAPS[id]!.friendly+'。首领获得'+TRAPS[pair[1-i]!]!.name+'，'+TRAPS[pair[1-i]!]!.desc+'。',
      })));
      return;
    }
    if ([1,7,11,13].includes(wave)) {
      this.offerProtocol('选择第 '+(wave+1)+' 波路线',routeChoices(p,this.coreShield,wave+1));
      return;
    }
    this.advanceProtocolWave();
    if (p.route === 'elite') { this.offerRelics(); return; }
    p.route = '';
    if (wave===3 || wave===9) this.offerProtocolRemodel();
    else if (wave%2===0) this.offerProtocolPerks();
  }

  startGame(mode: GameMode, options?: StartGameOptions): void {
    if (this.localPractice) return;
    this.beginRun(mode,options,null);
  }

  startSixWavePractice(seed = SIX_WAVE_PRACTICE_SEED): boolean {
    if (this.simulationRuleset !== COMBAT_RULESET || this.phase !== 'MENU' ||
        !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) return false;
    return this.beginSixWavePractice(seed);
  }

  replaySixWavePractice(): boolean {
    if (!this.sixWaveRun?.outcome || this.phase !== 'GAME_OVER') return false;
    return this.beginSixWavePractice(this.sixWaveRun.seed);
  }

  private beginSixWavePractice(seed: number): boolean {
    const loadout = createDefaultMetaState();
    loadout.inkCoins = 0;
    const practice: SixWaveRun = {
      kind: 'six-wave',
      seed,
      random: createMulberry32(seed ^ 0x51ba9c),
      loadout,
      bonuses: computeMetaBonuses(loadout),
      turns: 0,
      bossTurnsUsed: 0,
      target: null,
      choices: [],
      selectedRuleIds: [],
      outcome: null,
      failureReason: null,
      breaches: 0,
    };
    this.beginRun('roguelite', { crisisTier: 1, promptStarter: false }, null, practice);
    return true;
  }

  chooseSixWavePractice(id: string): boolean {
    const practice = this.sixWaveRun;
    if (!practice || practice.outcome || this.phase !== 'PRACTICE_SELECT') return false;
    const choice = practice.choices.find(item => item.id === id);
    if (!choice) return false;
    const perk = PERK_DEFS[choice.perkId];
    if (!perk || this.perks[perk.id] >= perk.maxStacks) return false;
    practice.choices = [];
    practice.selectedRuleIds.push(choice.id);
    this.grantPerk(perk);
    // Only the first gate pairs its perk with an immediate, run-local resource.
    if (this.wave === 2) {
      if (choice.reward === 'shield') {
        this.baseMaxShield++;
        this.restoreShield(1);
      } else if (choice.reward === 'ball') {
        this.totalBalls++;
      }
    }
    this.advanceSixWavePractice();
    return true;
  }

  settleSixWavePractice(): boolean {
    if (!this.sixWaveRun || this.sixWaveRun.outcome) return false;
    this.finishSixWavePractice('abandoned');
    return true;
  }

  startWeeklyShot(puzzle: WeeklyShotPuzzle): boolean {
    if (this.simulationRuleset !== COMBAT_RULESET || this.phase !== 'MENU') return false;
    const pinned = copyWeeklyShotPuzzle(puzzle);
    return pinned !== null && this.beginWeeklyShot(pinned);
  }

  replayWeeklyShot(): boolean {
    const run = this.weeklyShotRun;
    if (!run?.outcome || this.phase !== 'GAME_OVER') return false;
    // Never consult the clock or round-robin selector for a retry.
    return this.beginWeeklyShot(run.puzzle);
  }

  settleWeeklyShot(): boolean {
    const run = this.weeklyShotRun;
    if (!run || run.outcome) return false;
    this.finishWeeklyShot(run, 'abandoned');
    return true;
  }

  private beginWeeklyShot(puzzle: WeeklyShotPuzzle): boolean {
    const loadout = createDefaultMetaState('weekly-shot');
    loadout.inkCoins = 0;
    const run: WeeklyShotRun = {
      kind: 'weekly-shot',
      puzzle,
      seed: puzzle.seed,
      random: createMulberry32(puzzle.seed ^ 0x4d2c3b),
      loadout,
      bonuses: computeMetaBonuses(loadout),
      shotsUsed: 0,
      target: null,
      outcome: null,
      failureReason: null,
    };
    this.beginRun('roguelite', { crisisTier: 1, promptStarter: false }, null, run);
    if (run.target && this.board.tiles.length === puzzle.tiles.length) return true;
    // A malformed placement must not silently start a different puzzle.
    this.returnToMenu();
    return false;
  }

  private beginRun(
    mode: GameMode, options: StartGameOptions | undefined, protocol: ProtocolState | null,
    practice: LocalPracticeRun | null = null,
  ): void {
    this.localPractice = practice;
    this.protocol = protocol;
    this.runOriginRuleset = this.simulationRuleset;
    this.assisted = this.adRerolled = this.adRevived = this.coinsDoubled = false;
    this.revivePoint = null;
    this.reviveCoins = this.reviveXp = this.reviveKills = 0;
    const metaBonuses = this.getMetaBonuses();
    this.mode = mode;
    this.wave = 1;
    this.score = 0;
    this.lastRunCoinsEarned = 0;
    this.lastRunParagonXp = 0;
    this.runReceipt = '';
    this.runCoinsAwarded = false;
    this.runKills = 0;
    this.pendingImpact = 0;
    this.volleyBoost = 0;
    this.volleyCasts = 0;
    this.runCoinDrinkMult = 1;
    this.runXpDrinkMult = 1;
    this.cubeEchoUsedThisTurn = false;
    this.damageRemainder = 0.5;

    this.coreHealth = this.maxCoreHealth;
    this.runDrinks.clear();
    this.abyssPower = null;
    this.barrierUsed = false;
    this.enrageDamage = 2;
    this.resetReactions();

    // Consume armed pre-run Tactical Drinks for Roguelite runs
    let drinkStartCharge = 0;
    let drinkBonusShield = 0;
    let drinkBonusRerolls = 0;
    if (!practice && !protocol && mode === 'roguelite' && this.meta.armedDrinks.length > 0) {
      const remainingArmed: TacticalDrinkId[] = [];
      let changed = false;
      for (const drinkId of this.meta.armedDrinks) {
        if ((this.meta.drinkInventory[drinkId] ?? 0) > 0) {
          this.meta.drinkInventory[drinkId] -= 1;
          this.runDrinks.add(drinkId);
          changed = true;
          if (drinkId === 'drink_volt_soda') drinkStartCharge += 25;
          else if (drinkId === 'drink_nano_shield') drinkBonusShield += 1;
          else if (drinkId === 'drink_lucky_fizz') drinkBonusRerolls += 2;
          else if (drinkId === 'drink_overclock_shot') {
            this.runCoinDrinkMult += 0.3;
            this.runXpDrinkMult += 0.5;
          }
          if (this.meta.drinkInventory[drinkId] > 0) {
            remainingArmed.push(drinkId);
          }
        }
      }
      this.meta.armedDrinks = remainingArmed;
      if (changed) {
        this.persistMeta();
      }
    }

    this.rescueReady = this.runDrinks.has('drink_nano_shield') || !!protocol?.config.buffs.includes('rescue');
    this.totalBalls = practice ? LOCAL_PRACTICE_START_BALLS : (mode === 'zen' ? 30 : 6) + metaBonuses.bonusBalls;
    this.pendingBallsGained = 0;
    this.lastMainHit = null;
    this.combo = 0;
    this.maxCombo = 0;
    this.lastComboLaserMark = 0;
    this.overdriveCharge = practice ? 0 : Math.min(75, metaBonuses.startOverdriveCharge + drinkStartCharge);
    this.overdriveArmed = false;
    this.overdriveCritBonusThisTurn = 0;
    this.overdrivePhantomSplitThisTurn = false;
    this.fastForward = false;
    this.resetVolleyClock();
    this.launchX = BOARD_WIDTH / 2;
    this.nextLaunchX = null;
    this.perks = createEmptyPerks();
    for (const pId of (mode === 'roguelite' ? metaBonuses.startingPerks : [])) {
      this.perks[pId] = Math.min(PERK_DEFS[pId].maxStacks, (this.perks[pId] ?? 0) + 1);
    }
    this.perkChoices = [];
    this.eventChoices = [];
    this.remodelChoices = [];
    this.weaponRemodels = [];
    this.circuitSlots = [null, null, null];
    this.chamberTheme = null;
    this.shieldChargeKills = 0;
    this.lastShieldHealWave = -99;
    this.stolenShieldThisCycle = false;
    this.activeLaunchInterval = LAUNCH_INTERVAL_SEC;
    this.starterCore = null;
    this.defeatReason = null;
    this.victoryAchieved = false;
    this.endlessAbyss = false;
    this.lastCurse = null;
    this.curseTurns = 0;
    this.trial = null;
    this.runDurationSec = 0;
    const choiceLv = protocol?.config.levels.choice || 0;
    const baseRerolls = choiceLv >= 2 ? 0 : choiceLv === 1 ? 1 : 3;
    this.rerollsLeft = practice ? 0 : baseRerolls + metaBonuses.bonusRerolls + drinkBonusRerolls;
    this.knownSynergies.clear();
    this.bossTurnsLeft = null;
    this.launchQueue = [];
    this.launchQueueIndex = 0;
    this.spawnAccumulator = 0;
    this.splitterClonesThisTurn.clear();
    this.prismClonesThisTurn = 0;
    this.blackHoleSwallowedThisTurn = 0;
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };

    if (mode === 'roguelite') {
      const requestedTier = options?.crisisTier ?? this.crisisTier;
      this.crisisTier = protocol ? 5 : Math.max(1, Math.min(this.unlockedTier, Math.floor(requestedTier)));
      const tierCfg = getCrisisTierConfig(this.crisisTier);
      this.baseMaxShield = tierCfg.startShield + metaBonuses.bonusShield + drinkBonusShield;
      this.coreShield = tierCfg.startShield + metaBonuses.bonusShield + drinkBonusShield;
      this.scoreMultiplier = tierCfg.scoreMult * metaBonuses.scoreBonusMult;
      this.phase = options?.promptStarter ? 'STARTER_SELECT' : 'AIMING';
    } else {
      this.crisisTier = 1;
      this.baseMaxShield = 3;
      this.coreShield = 3;
      this.scoreMultiplier = metaBonuses.scoreBonusMult;
      this.phase = 'AIMING';
    }

    this.ballPool.resetAll((b) => {
      b.active = false;
    });
    this.laserPool.resetAll((l) => {
      l.active = false;
    });
    this.textPool.resetAll((t) => {
      t.active = false;
    });

    this.board.reset(practice?.seed ?? this.protocol?.seed);
    if (practice) {
      this.lastLaunchAngle = -Math.PI / 2;
      this.hitTextsThisFrame = 0;
      this.frameBonuses = this.activePerkStats = null;
      this.spatialGrid.fill(null);
      if (practice.kind === 'six-wave') {
        this.board.addSixWavePracticeTiles(1, SIX_WAVE_PRACTICE_WAVES[0]!.tiles);
      } else {
        practice.target = this.board.addWeeklyShotTiles(practice.puzzle.tiles);
      }
    } else {
      this.board.spawnWave(1, mode, this.totalBalls, { crisisTier: this.crisisTier });
    }
  }

  selectStarterCore(coreId: StarterCoreId): void {
    if (this.phase !== 'STARTER_SELECT') {
      return;
    }
    const def = STARTER_CORES[coreId];
    if (!def) {
      return;
    }

    const metaBonuses = this.getMetaBonuses();
    this.starterCore = coreId;
    this.totalBalls = 6 + def.bonusBalls + metaBonuses.bonusBalls;
    this.perks = createEmptyPerks();
    this.circuitSlots = [null, null, null];
    for (const pId of metaBonuses.startingPerks) {
      this.grantPerk(PERK_DEFS[pId]);
    }
    for (const [perkId, stacks] of Object.entries(def.startingPerks)) {
      if (stacks && stacks > 0) {
        const key = perkId as PerkId;
        for (let s = 0; s < stacks; s++) {
          this.grantPerk(PERK_DEFS[key]);
        }
      }
    }
    if (coreId === 'fusion_core') {
      this.overdriveCharge = Math.min(75, this.overdriveCharge + 15);
    }

    this.board.reset(this.protocol?.seed);
    this.board.spawnWave(1, this.mode, this.totalBalls, { crisisTier: this.crisisTier });
    this.phase = 'AIMING';
    if (this.protocol) {
      setupProtocolWave(this.protocol,1,this.board.tiles,1,this.protocolTileAllocator());
      if (this.protocol.config.buffs.includes('forge')) this.offerProtocolRemodel();
    }
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  selectWeaponRemodel(remodelId: WeaponRemodelId): boolean {
    if (this.phase !== 'REMODEL_SELECT') {
      return false;
    }
    if (this.protocol && !this.remodelChoices.some(option=>option.id===remodelId)) return false;
    const def = WEAPON_REMODEL_DEFS[remodelId];
    if (!def || this.weaponRemodels.includes(remodelId)) {
      return false;
    }
    this.weaponRemodels.push(remodelId);
    this.remodelChoices = [];
    this.spawnFloatingText(BOARD_WIDTH / 2, LAUNCH_Y - 110, `改造 · ${def.name}`, 48, 1.25, remodelId);
    this.phase = 'AIMING';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
    return true;
  }

  setCircuitSlot(slotIndex: CircuitSlotIndex, perkId: PerkId | null): boolean {
    if (this.localPractice) return false;
    const roleMap: Record<CircuitSlotIndex, CircuitRole> = {
      0: 'modifier',
      1: 'trigger',
      2: 'payload',
    };
    const expectedRole = roleMap[slotIndex];
    if (!expectedRole) return false;
    if (perkId === null) {
      this.circuitSlots[slotIndex] = null;
      return true;
    }
    const def = PERK_DEFS[perkId];
    if (!def || def.role !== expectedRole || (this.perks[perkId] ?? 0) <= 0) {
      return false;
    }
    this.circuitSlots[slotIndex] = perkId;
    return true;
  }

  rerollPerks(): boolean {
    if (this.phase !== 'PERK_SELECT' || this.rerollsLeft <= 0 || !this.canReroll()) {
      return false;
    }
    this.rerollsLeft -= 1;
    const prevIds = new Set<PerkId>(this.perkChoices.map((c) => c.id));
    this.perkChoices = rollPerkChoices(this.perks, 3-(this.protocol?.config.levels.choice || 0), this.runRoll, prevIds, {
      affinityPerks: new Set(this.getMetaBonuses().affinityPerks),
      chamber: this.chamberTheme,
      circuitSlots: this.circuitSlots,
    });
    this.emit({ type: 'perk_prompt', choices: [...this.perkChoices] });
    return true;
  }

  private canReroll(): boolean {
    return Object.values(PERK_DEFS).some(def => this.perks[def.id] < def.maxStacks &&
      !this.perkChoices.some(choice => choice.id === def.id));
  }

  private grantPerk(p: PerkDef): void {
    this.perks[p.id] = Math.min(p.maxStacks, this.perks[p.id] + 1);
    if (p.role === 'modifier' && this.circuitSlots[0] === null) {
      this.circuitSlots[0] = p.id;
    } else if (p.role === 'trigger' && this.circuitSlots[1] === null) {
      this.circuitSlots[1] = p.id;
    } else if (p.role === 'payload' && this.circuitSlots[2] === null) {
      this.circuitSlots[2] = p.id;
    }
    this.coreShield = Math.min(this.coreShield, this.getEffectiveMaxShield());
    this.checkSynergyUnlocks();
  }

  private bonusPerk(highGrade: boolean): void {
    const available = Object.values(PERK_DEFS).filter(p => this.perks[p.id] < p.maxStacks &&
      (highGrade ? p.rarity !== 'common' : p.rarity !== 'cursed'));
    const pick = available[Math.floor(this.runRoll() * available.length)];
    if (pick) {
      this.grantPerk(pick);
      this.spawnFloatingText(BOARD_WIDTH / 2, LAUNCH_Y - 60, '+' + pick.name, 48, 1.05);
    } else {
      this.rerollsLeft++;
    }
  }

  selectBossEvent(eventId: BossEventId): void {
    if (this.phase !== 'EVENT_SELECT') return;
    const isValid = this.endlessAbyss
      ? ABYSS_POWERS.some(ev => ev.id === eventId)
      : BOSS_EVENTS.some(ev => ev.id === eventId);
    if (!isValid) return;

    if (this.endlessAbyss) {
      const switching = this.abyssPower !== eventId;
      this.abyssPower = eventId;
      this.barrierUsed = false;
      if (eventId === 'nano_repair' && switching) {
        this.restoreShield(1);
      } else if (eventId === 'abyss_bargain') {
        this.coreHealth = Math.max(1, this.coreHealth - 1);
        this.overdriveCharge = 100;
      }
    } else if (eventId === 'nano_repair') {
      if (this.coreHealth < this.maxCoreHealth) this.coreHealth++;
      else this.restoreShield(1);
      this.rerollsLeft++;
    } else if (eventId === 'core_expand') {
      this.totalBalls += 4;
      this.grantPerk(PERK_DEFS.heavy_impact);
    } else if (eventId === 'circuit_overclock') {
      let upgraded = 0;
      for (const slotPerk of this.circuitSlots) {
        if (slotPerk && this.perks[slotPerk] < PERK_DEFS[slotPerk].maxStacks) {
          this.grantPerk(PERK_DEFS[slotPerk]);
          upgraded++;
        }
      }
      if (upgraded === 0) {
        this.bonusPerk(false);
      }
      this.overdriveCharge = Math.min(100, this.overdriveCharge + 50);
    } else if (eventId === 'forge_anvil') {
      this.rerollsLeft += 2;
      if (this.weaponRemodels.length < 2) {
        const rolled = rollWeaponRemodels(this.weaponRemodels, 3);
        if (rolled.length > 0) {
          this.eventChoices = [];
          this.remodelChoices = rolled;
          this.phase = 'REMODEL_SELECT';
          this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
          return;
        }
      }
      this.totalBalls += 3;
      this.bonusPerk(true);
    } else {
      this.coreHealth = Math.max(1, this.coreHealth - 1);
      this.bonusPerk(true);
      this.overdriveCharge = 100;
    }
    this.eventChoices = [];
    this.phase = 'AIMING';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  continueEndlessAbyss(): void {
    if (this.phase !== 'VICTORY_PROMPT') {
      return;
    }
    this.endlessAbyss = true;
    this.lastRunCoinsEarned = 0;
    this.eventChoices = [...ABYSS_POWERS];
    this.phase = 'EVENT_SELECT';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  settleVictory(): void {
    if (this.phase !== 'VICTORY_PROMPT') {
      return;
    }
    this.defeatReason = null;
    this.victoryAchieved = true;
    this.triggerGameOver();
  }

  settleCurrentRun(): boolean {
    if (this.weeklyShotRun) return this.settleWeeklyShot();
    if (this.sixWaveRun) return this.settleSixWavePractice();
    if (this.phase === 'MENU' || this.phase === 'GAME_OVER') {
      return false;
    }
    if (this.phase === 'VICTORY_PROMPT') {
      this.settleVictory();
      return true;
    }
    if (this.pendingBallsGained > 0) {
      this.totalBalls += this.pendingBallsGained;
      this.pendingBallsGained = 0;
    }
    this.endVolleyClock();
    this.launchQueue = [];
    this.launchQueueIndex = 0;
    this.perkChoices = [];
    this.eventChoices = [];
    this.remodelChoices = [];
    this.chamberTheme = null;
    this.overdriveArmed = false;
    this.ballPool.resetAll((b) => {
      b.active = false;
    });
    this.laserPool.resetAll((l) => {
      l.active = false;
    });
    this.defeatReason = 'manual_settle';
    this.triggerGameOver();
    return true;
  }

  returnToMenu(): void {
    if (this.localPractice) {
      // Leaving an isolated practice drops only its transient simulation.
      this.localPractice = null;
      this.board.tiles = [];
      this.score = this.combo = this.maxCombo = this.pendingBallsGained = 0;
      this.launchX = BOARD_WIDTH / 2;
      this.nextLaunchX = null;
      this.wave = 1;
      this.perks = createEmptyPerks();
      this.perkChoices = [];
      this.circuitSlots = [null, null, null];
      this.resetVolleyClock();
    } else {
      this.saveBestScore();
    }
    this.protocol = null;
    this.assisted = false;
    this.endVolleyClock();
    this.phase = 'MENU';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
    this.launchQueue = [];
    this.launchQueueIndex = 0;
    this.ballPool.resetAll((b) => {
      b.active = false;
    });
    this.laserPool.resetAll((l) => {
      l.active = false;
    });
    this.textPool.resetAll((t) => {
      t.active = false;
    });
  }

  updateAim(x: number, y: number): void {
    if (this.phase !== 'AIMING') return;
    const angle = getAimAngle(this.launchX, LAUNCH_Y, x, y);
    if (angle === null) {
      this.aimPreview = { valid: false, angle: 0, points: [] };
      return;
    }
    const stats = computePerkStats(this.perks, this.weaponRemodels);
    const { mainCount } = this.volleyPlan(stats, angle);
    const shape = this.mainVolleyShape();
    const meta = this.getMetaBonuses();
    const p = this.protocol;
    const desperateLance = p && this.coreHealth === 1 && p.relics.includes('精准主义') && p.relics.includes('孤注一掷');
    const mayPierce = stats.pierceCount + meta.bonusPierce + (p?.extraPierce ?? 0) +
      (this.overdriveArmed ? this.overdrivePierce(stats) : 0) + Number(Boolean(desperateLance)) > 0;
    const options = {
      mayPierce,
      gravity: stats.gravityBossBonus > 0,
      returnArc: this.weaponRemodels.includes('remodel_boomerang_arc'),
      hoverAfter: stats.hoverNovaRatio > 0 ? BASE_BALL_SPEED * stats.speedMultiplier * 0.45 : undefined,
    };
    const tracks: NonNullable<AimPreview['tracks']> = [];
    const seen = new Set<string>();
    // Two alternating barrels × three deterministic spread lanes is at most six real paths.
    const cycle = (shape.dual ? 2 : 1) * (shape.spread ? 3 : 1);
    for (let i = 0; i < Math.min(cycle, mainCount); i++) {
      const spec = this.primaryBallShape(shape, angle, i);
      const center = launchBallCenterX(this.launchX, spec.spawnOffsetX, spec.radius);
      const key = center + ':' + spec.angle;
      if (seen.has(key)) continue;
      seen.add(key);
      tracks.push(traceAimTrack({
        originX: center, angle: spec.angle, radius: spec.radius,
        barrel: spec.spawnOffsetX === 0 ? 0 : spec.spawnOffsetX < 0 ? -1 : 1,
      }, this.board.tiles, options));
    }
    this.aimPreview = {
      valid: true,
      angle,
      points: tracks[0]?.points ?? [],
      tracks,
      reflectionEmphasis: p?.config.buffs.includes('aim') ? 440 : BASE_REFLECTION_EMPHASIS,
      hasUnshownShots: this.volleySideBalls(stats, mainCount) > 0 || this.weaponRemodels.includes('remodel_orbit_turret'),
    };
  }

  cancelAim(): void {
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  private mainVolleyShape() {
    const weapon = this.mode === 'roguelite' ? (this.protocol?.config.weapon ?? this.combatLoadout.equippedWeapon) : 'splat_nozzle';
    const heavySlug = this.weaponRemodels.includes('remodel_heavy_slug');
    const spread = this.weaponRemodels.includes('remodel_scatter_fan') ? 8.5
      : (this.perks.chaotic_split ?? 0) > 0 ? 3.5 : 0;
    return {
      weapon, dual: weapon === 'dual_squelcher', spread: spread * Math.PI / 180,
      radius: BALL_RADIUS * (weapon === 'heavy_roller' ? 1.16 : 1) * (heavySlug ? 1.25 : 1),
    };
  }

  private primaryBallShape(shape: ReturnType<GameEngine['mainVolleyShape']>, baseAngle: number, i: number) {
    const lane = i % 3;
    // For a centered lane preserve the original exact angle (no arithmetic drift).
    const angle = lane === 1 ? baseAngle - shape.spread : lane === 2 ? baseAngle + shape.spread : baseAngle;
    return {
      angle: clampLaunchAngle(angle),
      radius: shape.radius,
      spawnOffsetX: shape.dual ? (i % 2 === 0 ? -7 : 7) : 0,
    };
  }

  private volleySideBalls(stats: ReturnType<typeof computePerkStats>, mainCount: number): number {
    return (this.protocol?.extraSides ?? 0) + stats.twinSideBalls +
      (stats.twinRatio > 0 ? Math.floor(mainCount * stats.twinRatio) : 0);
  }

  private volleyPlan(stats: ReturnType<typeof computePerkStats>, baseAngle: number) {
    const p = this.protocol;
    const weapon = this.mode === 'roguelite' ? (p?.config.weapon ?? this.combatLoadout.equippedWeapon) : 'splat_nozzle';
    const weaponBallMult = weapon === 'heavy_roller' ? 0.85 : weapon === 'dual_squelcher' ? 1.2 : 1;
    const hasHeavySlug = this.weaponRemodels.includes('remodel_heavy_slug');
    const curse = this.curseTurns ? this.lastCurse : null;
    const curseMult = curse ? 1 - cursePenalty(curse, this.wave) / 100 : 1;
    const volleySize = !p && this.endlessAbyss ? Math.min(this.totalBalls,120) : Math.max(1,this.totalBalls + (p?.extraBalls ?? 0));
    const minBalls = hasHeavySlug ? 4 : 1;
    let angleAmmo = 0;
    let wideBankShot = false;
    if (p?.relics.includes('斜角弹匣')) {
      const tilt = Math.abs(baseAngle + Math.PI / 2);
      wideBankShot = tilt >= 35 * Math.PI / 180;
      angleAmmo = wideBankShot ? 3 : -2;
    }
    const requested = Math.max(
      minBalls,
      Math.round(volleySize * stats.ballCountMultiplier * weaponBallMult * (curse === 'shortage' ? curseMult : 1)) + angleAmmo,
    );
    // Cap after weapon, remodel, curse and angle adjustments.
    const mainCount = p ? Math.min(requested, 14) : requested;
    return {requested, mainCount, wideBankShot};
  }

  launchAim(): boolean {
    if (this.phase !== 'AIMING' || !this.aimPreview.valid) {
      return false;
    }

    const stats = computePerkStats(this.perks, this.weaponRemodels);
    const metaBonuses = this.getMetaBonuses();
    const p = this.protocol;
    if (!this.localPractice && !this.adRevived && this.mode === 'roguelite' && !this.victoryAchieved && !p?.config.practice) {
      this.revivePoint = this.saveCheckpoint();
    }
    if (p) p.turns++;
    const isOd = this.overdriveArmed;
    this.volleyBoost = p && isOd ? this.overdriveMultiplier(stats) : 0;
    this.overdriveArmed = false;

    this.overdriveCritBonusThisTurn = isOd && this.starterCore === 'thunder_core' ? 0.3 : 0;
    this.overdrivePhantomSplitThisTurn = isOd && this.starterCore === 'phantom_core';

    const shape = this.mainVolleyShape();
    const { weapon, radius: ballRadius, dual: isDualSquelcher } = shape;
    const isHeavyRoller = weapon === 'heavy_roller';
    const hasHeavySlug = this.weaponRemodels.includes('remodel_heavy_slug');
    const hasOrbitTurret = this.weaponRemodels.includes('remodel_orbit_turret');
    const hasGatling = this.weaponRemodels.includes('remodel_gatling_pulse');

    // Restrained volley density in Protocol & Endless Abyss: cap physical main balls in flight
    // for readable gap-drilling, converting any surplus ammo 1:1 into per-ball impact.
    const rawVolley = Math.max(1, this.totalBalls + (p?.extraBalls ?? 0));
    const volleySize = p
      ? rawVolley
      : this.endlessAbyss
        ? Math.min(this.totalBalls, 120)
        : rawVolley;
    const ammoImpactMult = rawVolley / Math.max(1, volleySize);
    const weaponDmgMult = isHeavyRoller ? 1.28 : isDualSquelcher ? 0.88 : 1;

    const curse = this.curseTurns ? this.lastCurse : null;
    const curseMult = curse ? 1 - cursePenalty(curse, this.wave) / 100 : 1;
    const baseDamage = Math.max(
      1,
      (1 + stats.baseDamageBonus) * stats.damageMultiplier * metaBonuses.damageMult *
        weaponDmgMult * (curse === 'weaken' ? curseMult : 1) * ammoImpactMult *
        (p?.relics.includes('孤注一掷') && this.coreHealth === 1 ? 1.7 : 1),
    );
    const primaryDamage = isOd
      ? Math.max(baseDamage + 1, baseDamage * this.overdriveMultiplier(stats))
      : baseDamage;
    const primaryHue = isOd ? 45 : metaBonuses.heroHue;
    const sideHue = isOd ? 45 : metaBonuses.heroHue === 338 ? 185 : 320;
    const baseAngle = this.aimPreview.angle;
    this.lastLaunchAngle = baseAngle;
    const ballSpeed = BASE_BALL_SPEED * stats.speedMultiplier;
    const extraOdPierce = isOd ? this.overdrivePierce(stats) : 0;
    const desperateLance = Boolean(
      p && this.coreHealth === 1 && p.relics.includes('精准主义') && p.relics.includes('孤注一掷'),
    );
    const rawPierce = Math.max(
      0,
      stats.pierceCount + extraOdPierce + metaBonuses.bonusPierce + (p?.extraPierce ?? 0) + (desperateLance ? 1 : 0),
    );
    // Preserve physical pocket rebounds: lead 3 vanguard balls can breach up to 4 layers to open a gap,
    // while follow-up main balls cap pierce at 2 so they bounce solidly inside enemy pockets.
    const vanguardPierce = Math.min(4, rawPierce);
    const bodyPierce = Math.min(2, rawPierce);

    const {requested, mainCount, wideBankShot} = this.volleyPlan(stats,baseAngle);
    if (p) {
      // Bit 4 tracks wide-angle shot for the 镜面奇袭 (折射法则 + 斜角弹匣) relic resonance.
      p.strike = wideBankShot ? (p.strike | 4) : (p.strike & ~4);
    }
    const impact = primaryDamage * requested / mainCount;
    const totalSideBalls = this.volleySideBalls(stats, mainCount);

    this.activeLaunchInterval =
      LAUNCH_INTERVAL_SEC *
      (isDualSquelcher ? 0.78 : 1) *
      (hasOrbitTurret ? 1.18 : 1) *
      (hasGatling ? 0.45 : 1);

    this.launchQueue = [];
    for (let i = 0; i < mainCount; i++) {
      const isSplatEmpower = this.mode === 'roguelite' && weapon === 'splat_nozzle' && i % 4 === 3;
      const isVoltOrb = weapon === 'thunderfury_nozzle' && i % 5 === 4;
      const isMagmaShell = weapon === 'hellfire_cannon' && i % 5 === 4;
      const dmg = isSplatEmpower ? Math.max(impact + 1, impact * 1.25) : impact;
      const hue = isOd ? 45 : isSplatEmpower ? (primaryHue + 35) % 360 : primaryHue;

      this.launchQueue.push({
        ...this.primaryBallShape(shape, baseAngle, i),
        isPhantom: false,
        isOverdrive: isOd,
        damage: dmg,
        speed: ballSpeed,
        hue,
        pierceLeft: i < 3 ? vanguardPierce : bodyPierce,
        circuitBoosted: false,
        isHeavySlug: hasHeavySlug || (isHeavyRoller && i === 0),
        isVoltOrb,
        isMagmaShell,
        isSplatEmpower,
      });

      // Interleave twin side balls right after the lead shot for clean wave geometry
      if (i === 0) {
        for (let s = 0; s < totalSideBalls; s++) {
          const sign = s % 2 === 0 ? -1 : 1;
          const tier = Math.floor(s / 2) % 3;
          const sideAngle = clampLaunchAngle(baseAngle + sign * (DEG_7_RAD + tier * 0.035));
          this.launchQueue.push({
            angle: sideAngle,
            isPhantom: false,
            isOverdrive: isOd,
            damage: primaryDamage,
            speed: ballSpeed,
            hue: sideHue,
            pierceLeft: bodyPierce,
            radius: ballRadius,
            spawnOffsetX: 0,
            circuitBoosted: this.circuitSlots[0] === 'twin_volley',
            isHeavySlug: hasHeavySlug,
            isVoltOrb: false,
            isMagmaShell: false,
          });
        }
      }
    }

    this.launchQueueIndex = 0;
    this.spawnAccumulator = this.activeLaunchInterval;
    this.resetVolleyClock();
    this.lastMainHit = null;
    this.combo = 0;
    this.lastComboLaserMark = 0;
    this.nextLaunchX = null;
    this.pendingBallsGained = 0;
    this.splitterClonesThisTurn.clear();
    this.prismClonesThisTurn = 0;
    this.blackHoleSwallowedThisTurn = 0;
    this.cubeEchoUsedThisTurn = false;
    this.orbitTurretLaunched = 0;
    this.frostNovaCastsThisTurn = 0;
    this.gatlingNextMark = 12;
    this.bossHitCounterThisTurn = 0;
    this.overdriveTriggerQuarter = Math.floor(this.overdriveCharge / 25);
    this.soulstoneBrokenThisTurn = false;

    for (const tile of this.board.tiles) {
      tile.triggeredThisTurn = false;
    }

    const practice = this.sixWaveRun;
    if (practice) {
      practice.turns++;
      if (this.wave === SIX_WAVE_TOTAL) practice.bossTurnsUsed++;
    }
    const weekly = this.weeklyShotRun;
    if (weekly) weekly.shotsUsed++;
    this.phase = 'FIRING';
    this.aimPreview = { valid: false, angle: baseAngle, points: [] };
    return true;
  }

  update(dtSeconds: number): void {
    const fixed = this.simulationRuleset === COMBAT_RULESET;
    const dt = fixed && !Number.isFinite(dtSeconds) ? 0 : Math.min(Math.max(dtSeconds, 0), 0.05);

    if (
      this.phase === 'PROTOCOL_SELECT' ||
      this.phase === 'STARTER_SELECT' ||
      this.phase === 'AIMING' ||
      this.phase === 'FIRING' ||
      this.phase === 'PERK_SELECT' ||
      this.phase === 'REMODEL_SELECT' ||
      this.phase === 'EVENT_SELECT'
    ) {
      this.runDurationSec += dt;
    }

    for (const tile of this.board.tiles) {
      if (tile.hitFlash > 0) {
        tile.hitFlash = Math.max(0, tile.hitFlash - dt * 6);
      }
      if (tile.squash > 0) {
        tile.squash = Math.max(0, tile.squash - dt * 3.5);
      }
      if (tile.displayHp === undefined) {
        tile.displayHp = tile.hp;
      } else if (tile.displayHp > tile.hp) {
        tile.displayHp = Math.max(tile.hp, tile.displayHp - Math.max(8, (tile.displayHp - tile.hp) * 7) * dt);
      } else {
        tile.displayHp = tile.hp;
      }
    }

    for (const beam of this.laserPool.items) {
      if (!beam.active) continue;
      beam.life -= dt;
      if (beam.life <= 0) {
        beam.active = false;
      }
    }

    for (const ft of this.textPool.items) {
      if (!ft.active) continue;
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
      }
    }

    if (this.phase !== 'FIRING') {
      return;
    }

    if (!fixed) {
      this.updateLegacyVolley(dt);
      return;
    }

    if (this.finishingVolley) {
      // Wall time only determines when to yield to the renderer. It cannot truncate a volley.
      const deadline = Date.now() + MAX_QUICK_CPU_MS;
      for (let i = 0; i < MAX_QUICK_TICKS_PER_UPDATE && this.phase === 'FIRING'; i++) {
        this.advanceFixedCombatTick();
        if (Date.now() >= deadline) break;
      }
      return;
    }

    // Fractional budget is in ticks, and only the budget runs faster in fast-forward.
    this.combatTickBudget += dt * COMBAT_TICK_HZ * (this.fastForward ? 2.5 : 1);
    const ticks = Math.floor(this.combatTickBudget + 1e-9);
    this.combatTickBudget = Math.max(0, this.combatTickBudget - ticks);
    for (let i = 0; i < ticks && this.phase === 'FIRING'; i++) this.advanceFixedCombatTick();
  }

  private updateLegacyVolley(dt: number): void {
    // Preserve the 1.1.9 timeline for published rules and their replay fixtures.
    const stats = computePerkStats(this.perks, this.weaponRemodels);
    const metaBonuses = this.getMetaBonuses();
    const speed = this.fastForward ? 2.5 : 1;
    if (!this.finishingVolley) {
      this.advanceVolley(dt * speed, stats, metaBonuses);
      return;
    }
    const deadline = Date.now() + MAX_QUICK_CPU_MS;
    for (let i = 0; i < MAX_QUICK_TICKS_PER_UPDATE; i++) {
      this.advanceVolley(speed / 60, stats, metaBonuses);
      if (this.phase !== 'FIRING') return;
      if (--this.quickFinishSteps === 0) {
        this.recallBalls();
        return;
      }
      if (Date.now() >= deadline) return;
    }
  }

  private advanceFixedCombatTick(): void {
    this.volleyTick++;
    this.advanceVolley(
      COMBAT_TICK_SEC,
      computePerkStats(this.perks, this.weaponRemodels),
      this.getMetaBonuses(),
    );
    if (this.phase === 'FIRING' && this.volleyTick >= MAX_VOLLEY_TICKS) {
      // Shared game-time watchdog for a trapped trajectory, not a Quick Finish side effect.
      this.recallBalls();
    }
  }

  private advanceVolley(
    effectiveDt: number,
    stats: ReturnType<typeof computePerkStats>,
    metaBonuses: MetaBonuses,
  ): void {
    this.hitTextsThisFrame = 0;
    this.firingElapsed += effectiveDt;

    const launchInterval = Math.max(0.008, this.activeLaunchInterval);
    this.spawnAccumulator += effectiveDt;
    let frameSpawnOffset = 0;
    const hasOrbitTurret = this.weaponRemodels.includes('remodel_orbit_turret');
    while (
      this.launchQueueIndex < this.launchQueue.length &&
      this.spawnAccumulator >= launchInterval
    ) {
      const spec = this.launchQueue[this.launchQueueIndex]!;
      if (!this.spawnBallFromQueue(spec, frameSpawnOffset)) {
        // A burst of clones can fill the pool. Keep the next real shot queued
        // and resume at the usual cadence as soon as a slot becomes available.
        this.spawnAccumulator = launchInterval;
        break;
      }
      if (hasOrbitTurret) {
        this.orbitTurretLaunched += 1;
        if (this.orbitTurretLaunched % 4 === 0) {
          const offsetSide = this.orbitTurretLaunched % 8 === 0 ? -11 : 11;
          const ox = Math.min(BOARD_WIDTH - 12, Math.max(12, this.launchX + offsetSide));
          const spd = spec.speed * 1.12;
          this.spawnPhantomBall(
            ox,
            LAUNCH_Y - 10,
            Math.cos(spec.angle) * spd,
            Math.sin(spec.angle) * spd,
            Math.max(1, Math.round(spec.damage * 0.7)),
            195,
          );
        }
      }
      this.spawnAccumulator -= launchInterval;
      this.launchQueueIndex++;
      frameSpawnOffset += 0.008;
    }

    const maxTravel = effectiveDt * BASE_BALL_SPEED * Math.max(1.45, stats.speedMultiplier * 1.25);
    // In fixed mode, this always receives the same tick regardless of playback speed.
    const substeps = Math.max(4, Math.ceil(maxTravel / 8));
    const subDt = effectiveDt / substeps;

    // During a volley positions are fixed. Dead tiles have hp 0, so chain
    // explosions can invalidate any number of entries without a full rescan.
    this.rebuildSpatialGrid();
    this.activePerkStats = stats;
    this.frameBonuses = metaBonuses;
    try {
      for (let step = 0; step < substeps; step++) {
        this.stepPhysics(subDt, stats, metaBonuses);
      }
    } finally {
      this.activePerkStats = null;
      this.frameBonuses = null;
    }

    let activeBalls = 0;
    for (let i = 0; i < this.ballPool.items.length; i++) {
      const ball = this.ballPool.items[i]!;
      if (!ball.active) continue;
      activeBalls++;
      this.recordTrail(ball);
    }

    const pendingBalls = this.launchQueue.length - this.launchQueueIndex;
    if (activeBalls === 0 && pendingBalls === 0) {
      this.finishTurn();
    }
  }

  toggleFastForward(): void {
    if (!this.finishingVolley) this.fastForward = !this.fastForward;
  }

  recallBalls(): void {
    if (this.phase !== 'FIRING') {
      return;
    }

    if (this.nextLaunchX === null) {
      for (const ball of this.ballPool.items) {
        if (ball.active && !ball.isPhantom) {
          this.nextLaunchX = Math.min(BOARD_WIDTH - 28, Math.max(28, ball.x));
          break;
        }
      }
    }

    this.launchQueueIndex = this.launchQueue.length;
    this.ballPool.resetAll((b) => {
      b.active = false;
    });
    this.finishTurn();
  }

  private overdriveMultiplier(stats: ReturnType<typeof computePerkStats>): number {
    return stats.overdriveDamageMult * (this.protocol ? 1.6 : 1);
  }

  private overdrivePierce(stats: ReturnType<typeof computePerkStats>): number {
    return (this.starterCore === 'phantom_core' ? 2 : 0) + (stats.bloodLance ? 1 : 0);
  }

  private impactDamage(pulse:number, scale:number): number {
    return Math.round(pulse * scale * (this.starterCore === 'phantom_core' ? 2.4 : 1.5));
  }

  private resolveImpact(tile:Tile, pulse:number, cryo:boolean): void {
    const center = tileCenter(tile);
    const previous = this.suppressingOverdriveCharge;
    this.suppressingOverdriveCharge = true;
    try {
      this.emit({type:'overdrive_impact', ...center, starterCore:this.starterCore});
      if (this.starterCore === 'fusion_core') {
        this.board.detonateMicroFusion(tile,pulse,this.combo,this.handleBoardEvent,cryo);
      } else if (this.starterCore === 'thunder_core') {
        const seen = new Set([tile.id]);
        let from = center;
        for (let hop=0; hop<3; hop++) {
          const next = this.findNearestSolidTile(from.x,from.y,seen);
          if (!next) break;
          seen.add(next.id);
          const to = tileCenter(next);
          this.spawnVisualLaser(from.x,from.y,to.x,to.y,195,9);
          this.board.damageTile(next,pulse,this.handleBoardEvent,true);
          from = to;
        }
      }
    } finally {
      this.suppressingOverdriveCharge = previous;
    }
  }

  activateOverdrive(): boolean {
    if (this.localPractice) return false;
    if (
      (this.phase !== 'AIMING' && this.phase !== 'FIRING') ||
      this.overdriveCharge < 100 ||
      (this.protocol && this.pendingImpact > 0) ||
      this.overdriveArmed
    ) {
      return false;
    }

    const stats = computePerkStats(this.perks, this.weaponRemodels);
    this.activePerkStats = stats;
    this.hitTextsThisFrame = 0;
    const metaBonuses = this.getMetaBonuses();
    this.overdriveCharge = 0;
    const power = this.nextOverdrivePower;
    // Do not reset circuit milestones: each quarter can proc once per volley.
    if (this.mode === 'roguelite') this.volleyCasts++;
    const surgeLv = this.protocol?.config.levels.surge || 0;
    if (this.protocol && surgeLv > 0 && this.volleyCasts > 1) {
      this.protocol.feedback += surgeLv;
    }
    const litFuse = this.volleyCasts === 1 && this.protocol?.relics.includes('烈火引信');
    const overloadFurnace = Boolean(litFuse && this.protocol?.relics.includes('超导回路'));
    if (litFuse && this.protocol) this.protocol.feedback += overloadFurnace ? 1 : 2;

    // Rebalanced Overdrive: directional & frontline-occluded tactical swing
    const baseWaveDmg = Math.max(
      6,
      Math.round(
        (6 + this.wave * 1.45 + this.totalBalls * 0.35) *
          stats.overdriveDamageMult *
          stats.damageMultiplier *
          metaBonuses.damageMult,
      ),
    );
    const isFusionUlt = this.starterCore === 'fusion_core';
    const isThunderUlt = this.starterCore === 'thunder_core';
    const isPhantomUlt = this.starterCore === 'phantom_core';

    const fullWave = isFusionUlt ? Math.round(baseWaveDmg * 1.12) : baseWaveDmg;
    const fuseMult = litFuse ? (overloadFurnace ? 1.55 : 1.35) : 1;
    const waveDmg = Math.max(1, Math.round(fullWave * power / 100 * fuseMult));
    const launcherCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((this.launchX - GRID_OFFSET_X) / CELL_SIZE)));

    this.suppressingOverdriveCharge = true;
    try {
      if (this.protocol) {
        this.handleBoardEvent({type:'overdrive_cast',launchX:this.launchX,starterCore:this.starterCore});
        // Never retarget an unrelated enemy when the struck brick has disappeared.
        const hit = this.phase === 'FIRING' ? this.lastMainHit : null;
        if (hit && hit.tile.hp > 0 && this.board.tiles.includes(hit.tile)) {
          this.board.damageTile(hit.tile,this.impactDamage(waveDmg,hit.scale),this.handleBoardEvent,false,{
            combo:this.combo, empMult:stats.empBonusMult, bossDamageBonus:stats.bossDamageBonus,
          });
          this.resolveImpact(hit.tile,waveDmg,stats.hasCryoLock);
        } else {
          this.pendingImpact = waveDmg;
        }
      } else {
        this.board.triggerOverdriveWave(waveDmg, this.handleBoardEvent, {
          detonateBombs: isFusionUlt,
        });

        if (isThunderUlt) {
          const denseCols = this.board.findDensestColumns(power === 100 ? 3 : 1, launcherCol);
          const laserDmg = Math.max(power === 100 ? 4 : 1, Math.round(waveDmg * (this.protocol && this.bossTurnsLeft !== null ? 0.75 : 0.55)));
          for (const col of denseCols) {
            const beam = this.board.fireColumnLaser(col, laserDmg, 195, this.handleBoardEvent, {
              empMult: Math.max(1.35, stats.empBonusMult),
              bossDamageBonus: stats.bossDamageBonus,
              corrosionBonus: stats.corrosionBonusPerStack,
              applyCryo: stats.hasCryoLock,
            });
            this.spawnVisualLaser(beam.x1, beam.y1, beam.x2, beam.y2, beam.hue, 11);
          }
        } else if (isFusionUlt) {
          // Immediate 3x3 concussive mortar on the exposed frontline target nearest to the launcher column
          const mortarTarget = this.board.tiles
            .filter((t) => isSolidTile(t.kind) && t.kind !== 'bomb' && t.hp > 0)
            .sort((a, b) => {
              const aDist = Math.abs(a.col + a.widthCells * 0.5 - (launcherCol + 0.5));
              const bDist = Math.abs(b.col + b.widthCells * 0.5 - (launcherCol + 0.5));
              const aNear = aDist <= 2 ? 1 : 0;
              const bNear = bDist <= 2 ? 1 : 0;
              if (aNear !== bNear) return bNear - aNear;
              return b.row - a.row || b.hp - a.hp;
            })[0];
          if (mortarTarget) {
            this.board.detonateMicroFusion(
              mortarTarget,
              Math.max(3, Math.round(waveDmg * 0.58)),
              this.combo,
              this.handleBoardEvent,
              stats.hasCryoLock,
            );
          }
          if (power === 100) {
            this.board.spawnBonusBombs(2, Math.round(waveDmg * 0.95));
          }
        } else if (isPhantomUlt) {
          const strikeCount = power === 100 ? 3 : 1;
          const strikeDmg = Math.max(power === 100 ? 4 : 1, Math.round(waveDmg * 0.82));
          const hitCounts = new Map<number, number>();
          const isExposedFromBelow = (t: Tile): boolean => {
            if (t.kind === 'boss_core') return true;
            return !this.board.tiles.some(
              (u) =>
                u.id !== t.id &&
                isSolidTile(u.kind) &&
                u.hp > 0 &&
                u.row > t.row &&
                u.col <= t.col &&
                t.col < u.col + u.widthCells,
            );
          };
          for (let s = 0; s < strikeCount; s++) {
            const candidates = this.board.tiles
              .filter((t) => isSolidTile(t.kind) && t.hp > 0 && (hitCounts.get(t.id) ?? 0) < 2 && isExposedFromBelow(t))
              .sort((a, b) => {
                const aBoss = a.kind === 'boss_core' ? 1 : 0;
                const bBoss = b.kind === 'boss_core' ? 1 : 0;
                if (aBoss !== bBoss) return bBoss - aBoss;
                const aHits = hitCounts.get(a.id) ?? 0;
                const bHits = hitCounts.get(b.id) ?? 0;
                if (aHits !== bHits) return aHits - bHits;
                return b.hp - a.hp;
              });
            const target = candidates[0];
            if (!target) break;
            hitCounts.set(target.id, (hitCounts.get(target.id) ?? 0) + 1);
            const tc = tileCenter(target);
            this.board.damageTile(target, strikeDmg, this.handleBoardEvent, false, {
              combo: this.combo,
              empMult: Math.max(1.5, stats.empBonusMult),
              bossDamageBonus: stats.bossDamageBonus,
              corrosionBonus: stats.corrosionBonusPerStack,
              applyCryo: stats.hasCryoLock,
            });
            this.spawnVisualLaser(this.launchX, LAUNCH_Y - 10, tc.x, tc.y, 285, 9);
          }
        }
      }
    } finally {
      this.suppressingOverdriveCharge = false;
      this.activePerkStats = null;
    }

    const ultimate = this.starterCore ? STARTER_CORES[this.starterCore].ultimateName : '霓虹超载';
    this.spawnFloatingText(BOARD_WIDTH / 2, LAUNCH_Y - 82, ultimate + '！', 45, 1.4,
      this.starterCore ?? 'overdrive_surge');

    // Recasts repeat the active effect, never reapply gold-ball damage or pierce.
    if (power < 100) return true;
    if (this.phase === 'AIMING') {
      this.overdriveArmed = true;
    } else if (this.phase === 'FIRING') {
      if (this.protocol) this.volleyBoost = this.overdriveMultiplier(stats);
      if (isThunderUlt) this.overdriveCritBonusThisTurn = 0.3;
      if (isPhantomUlt) this.overdrivePhantomSplitThisTurn = true;
      let vanguardGrants = 4;
      for (const ball of this.ballPool.items) {
        if (ball.active && !ball.isPhantom && !ball.isOverdrive) {
          ball.isOverdrive = true;
          ball.damage = Math.max(
            ball.damage + 1,
            ball.damage * this.overdriveMultiplier(stats),
          );
          if (vanguardGrants > 0) {
            ball.pierceLeft = Math.min(4, ball.pierceLeft + this.overdrivePierce(stats));
            vanguardGrants--;
          }
          ball.hue = 45;
        }
      }
      for (let i = this.launchQueueIndex; i < this.launchQueue.length; i++) {
        const queued = this.launchQueue[i]!;
        if (!queued.isPhantom && !queued.isOverdrive) {
          queued.isOverdrive = true;
          queued.damage = Math.max(
            queued.damage + 1,
            queued.damage * this.overdriveMultiplier(stats),
          );
          if (vanguardGrants > 0) {
            queued.pierceLeft = Math.min(4, queued.pierceLeft + this.overdrivePierce(stats));
            vanguardGrants--;
          }
          queued.hue = 45;
        }
      }
    }

    return true;
  }

  selectPerk(perkId: PerkId): void {
    if (this.phase === 'MENU' || this.phase === 'GAME_OVER') {
      return;
    }
    if (this.protocol && (this.phase !== 'PERK_SELECT' || !this.perkChoices.some(c=>c.id===perkId))) return;
    const def = PERK_DEFS[perkId];
    if (!def) {
      return;
    }

    this.grantPerk(def);
    this.perkChoices = [];
    this.chamberTheme = null;
    this.phase = 'AIMING';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  private checkSynergyUnlocks(): void {
    const active = computeActiveSynergies(this.perks);
    for (const synId of active) {
      if (!this.knownSynergies.has(synId)) {
        this.knownSynergies.add(synId);
        const def = SYNERGY_DEFS[synId];
        this.spawnFloatingText(
          BOARD_WIDTH / 2,
          LAUNCH_Y - 120,
          `羁绊觉醒 · ${def.name}！`,
          45,
          1.3,
          synId,
        );
        this.emit({
          type: 'synergy_unlock',
          id: synId,
          name: def.name,
          icon: def.icon,
        });
      }
    }
  }

  setMuted(muted: boolean): void {
    if (this.localPractice) return;
    this.muted = muted;
    writeStorage(MUTED_STORAGE_KEY, muted ? 'true' : 'false');
  }

  getEffectiveMaxShield(): number {
    const stats = computePerkStats(this.perks, this.weaponRemodels);
    return Math.max(1, this.baseMaxShield - stats.shieldCapPenalty);
  }

  getSnapshot(): GameSnapshot {
    const practice = this.sixWaveRun;
    const weekly = this.weeklyShotRun;
    const includeRunInBest = !this.localPractice && (!this.privateRunSeason ||
      (this.privateWritableRunSeason() !== null && this.phase !== 'MENU'));
    const stage = getStageInfo(this.wave);
    const boss = this.bossTurnsLeft === null ? null : this.board.getBossTile();
    const charging = this.endlessAbyss && !boss
      ? this.board.tiles.find(t => t.chargeTurns && t.hp > (t.burnStacks ?? 0) * 2 && !pendingBreach(t))
      : undefined;
    const activeModeBest =
      this.mode === 'roguelite' ? this.bestRogueliteScore : this.bestZenScore;

    return {
      mode: this.mode,
      phase: this.phase,
      protocol: this.protocol,
      ...(practice ? { sixWavePractice: {
        seed: practice.seed,
        totalWaves: SIX_WAVE_TOTAL,
        turns: practice.turns,
        bossTurnsUsed: practice.bossTurnsUsed,
        bossTurnsLimit: SIX_WAVE_BOSS_TURNS,
        goal: SIX_WAVE_PRACTICE_WAVES[this.wave - 1]!.goal,
        targetTileId: practice.target?.id ?? null,
        choices: practice.choices.map(({ id, title, description }) => ({ id, title, description })),
        selectedRuleIds: [...practice.selectedRuleIds],
        outcome: practice.outcome,
        failureReason: practice.failureReason,
        bricksDestroyed: this.runKills,
        breaches: practice.breaches,
      } } : {}),
      ...(weekly ? { weeklyShot: {
        id: weekly.puzzle.id,
        version: weekly.puzzle.version,
        seed: weekly.seed,
        title: weekly.puzzle.title,
        hint: weekly.puzzle.hint,
        shotLimit: weekly.puzzle.shotLimit,
        shotsUsed: weekly.shotsUsed,
        targetTileId: weekly.target?.id ?? null,
        targetHp: Math.max(0, weekly.target?.hp ?? 0),
        targetMaxHp: weekly.target?.maxHp ?? 0,
        outcome: weekly.outcome,
        failureReason: weekly.failureReason,
      } } : {}),
      protocolUnlocked: weekly ? false : this.protocolUnlocked,
      assisted: this.assisted,
      canRevive: this.canRevive,
      canDoubleCoins: this.canDoubleCoins,
      canAdReroll: this.canAdReroll,
      wave: this.wave,
      score: this.score,
      bestScore: this.localPractice ? 0 : includeRunInBest ? Math.max(activeModeBest, this.score) : activeModeBest,
      bestRogueliteScore: this.localPractice ? 0 : this.bestRogueliteScore,
      bestZenScore: this.localPractice ? 0 : this.bestZenScore,
      totalBalls: this.totalBalls,
      mainVolley: this.protocol && this.phase === 'AIMING'
        ? this.volleyPlan(computePerkStats(this.perks,this.weaponRemodels),this.aimPreview.angle).mainCount
        : undefined,
      ballsInFlight: this.ballPool.countActive((b) => b.active),
      ballsPendingLaunch: Math.max(
        0,
        this.launchQueue.length - this.launchQueueIndex,
      ),
      combo: this.combo,
      maxCombo: this.maxCombo,
      overdriveCharge: this.overdriveCharge,
      overdrivePending: this.pendingImpact > 0,
      overdriveBoost: this.protocol && this.overdriveArmed
        ? this.overdriveMultiplier(computePerkStats(this.perks,this.weaponRemodels))
        : this.phase === 'FIRING' && this.volleyBoost ? this.volleyBoost : undefined,
      overdriveReady: !this.localPractice && this.overdriveCharge >= 100 && !this.overdriveArmed && !this.pendingImpact,
      overdrivePower: this.nextOverdrivePower,
      overdriveArmed: this.overdriveArmed,
      fastForward: this.fastForward,
      finishingVolley: this.finishingVolley,
      firingElapsed: this.firingElapsed,
      launchX: this.launchX,
      dangerWarning: this.board.hasDangerWarning(),
      perks: { ...this.perks },
      perkChoices: [...this.perkChoices],
      rerollsLeft: this.phase === 'PERK_SELECT' && !this.canReroll() ? 0 : this.rerollsLeft,
      activeSynergies: computeActiveSynergies(this.perks),
      muted: this.muted,
      crisisTier: this.crisisTier,
      unlockedTier: weekly ? 1 : this.unlockedTier,
      scoreMultiplier: this.scoreMultiplier,
      stageChapter: stage.chapter,
      stageName: stage.name,
      coreHealth: this.coreHealth,
      maxCoreHealth: this.maxCoreHealth,
      runDrinks: Array.from(this.runDrinks),
      abyssPower: this.abyssPower,
      bossAttack: this.enrageDamage,
      bossCurse: this.curseTurns ? this.lastCurse : null,
      curseTurns: this.curseTurns,
      trial: this.trial,
      trialProgress: this.trial && !this.board.tiles.some(t => t.hp > 0 && isSolidTile(t.kind) && t.kind !== 'bomb')
        ? this.trial.target : this.trialProgress,
      bossChargingLine: !!boss && pendingBreach(boss) > 0,
      chargeTurns: charging?.chargeTurns ?? 0,
      chargeDamage: charging?.chargeDamage ?? 0,
      coreShield: this.coreShield,
      maxCoreShield: this.getEffectiveMaxShield(),
      bossTurnsLeft: this.bossTurnsLeft,
      bossHpRatio: this.board.getBossHpRatio(),
      bossName: this.board.getBossName(),
      starterCore: this.starterCore,
      starterChoices: this.phase === 'STARTER_SELECT' ? [...STARTER_CORE_LIST] : [],
      eventChoices: [...this.eventChoices],
      defeatReason: this.defeatReason,
      victoryAchieved: this.victoryAchieved,
      endlessAbyss: this.endlessAbyss,
      runDurationSec: Math.round(this.runDurationSec),
      topPerksSummary: summarizeTopPerks(this.perks, 3),
      heroId: this.protocol?.config.hero ?? this.combatLoadout.selectedHero,
      heroInkHue: this.protocol?.bonuses.heroHue ?? HERO_DEFS[this.combatLoadout.selectedHero].inkHue,
      equippedWeapon: this.protocol?.config.weapon ?? this.combatLoadout.equippedWeapon,
      ballSkin: this.combatLoadout.selectedBallSkin,
      inkCoins: this.combatLoadout.inkCoins,
      lastRunCoinsEarned: this.lastRunCoinsEarned,
      lastRunParagonXp: this.lastRunParagonXp,
      paragonLevel: this.combatLoadout.paragon.level,
      weaponRemodels: [...this.weaponRemodels],
      remodelChoices: [...this.remodelChoices],
      circuitSlots: [...this.circuitSlots] as [PerkId | null, PerkId | null, PerkId | null],
      chamberTheme: this.chamberTheme,
      shieldChargeProgress: {
        current: this.shieldChargeKills,
        target: this.getShieldKillThreshold(),
        readyThisWave: this.wave - this.lastShieldHealWave >= 2,
      },
    };
  }

  private getShieldKillThreshold(): number {
    return 18 + Math.floor(this.wave * 0.6);
  }

  private spawnVisualLaser(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    hue: number,
    width = 8,
  ): void {
    // Combo lasers can hit the same column several times per frame. Damage is
    // already resolved, so refresh that beam without stacking identical glows.
    for (const beam of this.laserPool.items) {
      if (beam.active && beam.x1 === x1 && beam.x2 === x2 && beam.y1 === y1 && beam.y2 === y2 && beam.hue === hue) {
        beam.life = beam.maxLife;
        beam.width = width;
        return;
      }
    }
    this.laserPool.acquire(
      (l) => l.active,
      (l) => {
        l.active = true;
        l.x1 = x1;
        l.y1 = y1;
        l.x2 = x2;
        l.y2 = y2;
        l.hue = hue;
        l.life = 0.26;
        l.maxLife = 0.26;
        l.width = width;
      },
    );
  }

  private spawnBallFromQueue(spec: QueuedLaunchBall, leadSeconds: number): boolean {
    return this.ballPool.acquire(
      (b) => b.active,
      (b) => {
        const vx = Math.cos(spec.angle) * spec.speed;
        const vy = Math.sin(spec.angle) * spec.speed;
        b.active = true;
        b.x = launchBallCenterX(this.launchX, spec.spawnOffsetX, spec.radius, vx * leadSeconds);
        b.y = LAUNCH_Y + vy * leadSeconds;
        b.vx = vx;
        b.vy = vy;
        b.radius = spec.radius;
        b.damage = spec.damage;
        b.isPhantom = spec.isPhantom;
        b.isOverdrive = spec.isOverdrive;
        b.pierceLeft = spec.pierceLeft;
        b.echoed = false;
        b.prismUsed = false;
        b.wallBounced = false;
        b.wallChain = 0;
        b.circuitBoosted = spec.circuitBoosted;
        b.hoverTimer = 0;
        b.hoverCastsLeft = 2;
        b.pierceBonusMult = 0;
        b.isHeavySlug = spec.isHeavySlug;
        b.isVoltOrb = spec.isVoltOrb;
        b.isMagmaShell = spec.isMagmaShell;
        b.isSplatEmpower = !!spec.isSplatEmpower;
        b.engaged = false;
        b.wallPenalty = 0;
        b.launchSide = Math.sign(spec.spawnOffsetX);
        b.hue = spec.hue;
        b.trailCount = 1;
        b.trailX[0] = b.x;
        b.trailY[0] = b.y;
        b.horizontalBounces = 0;
        b.lastSplitterId = 0;
      },
    ) !== null;
  }

  private spawnPhantomBall(
    x: number,
    y: number,
    vx: number,
    vy: number,
    damage: number,
    hue: number,
    lastSplitterId = 0,
    pierceLeft = 0,
    circuitBoosted = false,
  ): void {
    this.ballPool.acquire(
      (b) => b.active,
      (b) => {
        b.active = true;
        b.x = x;
        b.y = y;
        b.vx = vx;
        b.vy = vy;
        b.radius = BALL_RADIUS;
        b.damage = damage;
        b.isPhantom = true;
        b.isOverdrive = false;
        b.pierceLeft = pierceLeft;
        b.echoed = false;
        b.prismUsed = true;
        b.wallBounced = false;
        b.wallChain = 0;
        b.circuitBoosted = circuitBoosted || this.circuitSlots[0] === 'prism_split';
        b.hoverTimer = 0;
        b.hoverCastsLeft = 0;
        b.pierceBonusMult = 0;
        b.isHeavySlug = false;
        b.isVoltOrb = false;
        b.isMagmaShell = false;
        b.isSplatEmpower = false;
        b.engaged = false;
        b.wallPenalty = 0;
        b.launchSide = 0;
        b.hue = hue;
        b.trailCount = 1;
        b.trailX[0] = x;
        b.trailY[0] = y;
        b.horizontalBounces = 0;
        b.lastSplitterId = lastSplitterId;
      },
    );
  }

  private tryPrismSplit(
    ball: Ball,
    stats: ReturnType<typeof computePerkStats>,
  ): void {
    if (ball.isPhantom || ball.prismUsed) return;
    if (this.prismClonesThisTurn >= MAX_PRISM_CLONES_PER_TURN) return;

    const chaosSplit = stats.chaosPrism && ball.wallBounced && this.chaosClones < 2;
    if (chaosSplit) this.chaosClones++;
    const guaranteed = chaosSplit || (this.overdrivePhantomSplitThisTurn && ball.isOverdrive);
    const chance = guaranteed ? 1 : stats.prismSplitChance;
    if (chance <= 0) return;

    ball.prismUsed = true;
    if (!guaranteed && this.runRoll() >= chance) return;

    this.prismClonesThisTurn += 1;
    const speed = Math.hypot(ball.vx, ball.vy) || BASE_BALL_SPEED;
    const baseAng = Math.atan2(ball.vy, ball.vx);
    const offset = (this.prismClonesThisTurn % 2 === 0 ? 1 : -1) * 0.24;
    const dmg = stats.hasPhantomSwarm
      ? ball.damage
      : Math.max(1, Math.round(ball.damage * (guaranteed ? 0.85 : 0.75)));
    this.spawnPhantomBall(
      ball.x,
      ball.y,
      Math.cos(baseAng + offset) * speed,
      Math.sin(baseAng + offset) * speed,
      dmg,
      guaranteed ? 45 : 185,
    );
    this.emit({ type: 'splitter_trigger', x: ball.x, y: ball.y });
  }

  private recordTrail(ball: Ball): void {
    const maxLen = ball.trailX.length;
    const nextCount = Math.min(ball.trailCount + 1, maxLen);
    for (let i = nextCount - 1; i > 0; i--) {
      ball.trailX[i] = ball.trailX[i - 1]!;
      ball.trailY[i] = ball.trailY[i - 1]!;
    }
    ball.trailX[0] = ball.x;
    ball.trailY[0] = ball.y;
    ball.trailCount = nextCount;
  }

  private rebuildSpatialGrid(): void {
    const grid = this.spatialGrid;
    grid.fill(null);
    const tiles = this.board.tiles;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i]!;
      if (isSolidTile(t.kind) && t.hp <= 0) continue;
      const rEnd = Math.min(GRID_ROWS, t.row + t.heightCells);
      const cEnd = Math.min(GRID_COLS, t.col + t.widthCells);
      for (let r = Math.max(0, t.row); r < rEnd; r++) {
        const rowOff = r * GRID_COLS;
        for (let c = Math.max(0, t.col); c < cEnd; c++) {
          grid[rowOff + c] = t;
        }
      }
    }
  }

  private stepPhysics(
    subDt: number,
    stats: ReturnType<typeof computePerkStats>,
    metaBonuses: MetaBonuses,
  ): void {
    const hasBoomerang = this.weaponRemodels.includes('remodel_boomerang_arc');
    const items = this.ballPool.items;
    for (let bi = 0; bi < items.length; bi++) {
      const ball = items[bi]!;
      if (!ball.active) continue;

      // A shallow upward shot must complete its turn instead of getting stuck near vy=0.
      if (hasBoomerang && ball.vy < 0 && ball.y < BOARD_HEIGHT * 0.45) {
        ball.vy += 420 * subDt;
        if (ball.vy >= 0) ball.vy = BASE_BALL_SPEED * 0.18;
      }
      if (stats.gravityBossBonus > 0 && !ball.isPhantom) {
        const pullTarget = this.findNearestHighPriorityTile(ball.x, ball.y);
        if (pullTarget) {
          const tc = tileCenter(pullTarget);
          const dx = tc.x - ball.x;
          const dy = tc.y - ball.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 8 && dist < 120) {
            const spd = Math.hypot(ball.vx, ball.vy) || BASE_BALL_SPEED;
            ball.vx += (dx / dist) * spd * 0.9 * subDt;
            ball.vy += (dy / dist) * spd * 0.9 * subDt;
            const norm = Math.hypot(ball.vx, ball.vy) || spd;
            ball.vx = (ball.vx / norm) * spd;
            ball.vy = (ball.vy / norm) * spd;
          }
        }
      }

      if (stats.hoverNovaRatio > 0 && !ball.isPhantom && ball.hoverCastsLeft > 0) {
        ball.hoverTimer += subDt;
        if (ball.hoverTimer >= 0.45) {
          ball.hoverTimer = 0;
          ball.hoverCastsLeft -= 1;
          this.triggerHoverNovaPulse(ball, stats);
        }
      }

      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      const r = ball.radius;
      let hitWall = false;
      if (ball.x <= r) {
        ball.x = r;
        ball.vx = Math.abs(ball.vx);
        hitWall = true;
        this.handleHorizontalLock(ball);
      } else if (ball.x >= BOARD_WIDTH - r) {
        ball.x = BOARD_WIDTH - r;
        ball.vx = -Math.abs(ball.vx);
        hitWall = true;
        this.handleHorizontalLock(ball);
      }

      if (ball.y <= r) {
        ball.y = r;
        ball.vy = Math.abs(ball.vy);
        if (hasBoomerang) {
          ball.vy = Math.min(BASE_BALL_SPEED * 1.45, Math.abs(ball.vy) * 1.16);
        }
        hitWall = true;
      }

      // Predictable first-segment boundary rule: wall penalty applies ONLY before the ball hits
      // any brick/bumper (100% visible on the aim preview), never punishing chaotic late bounces.
      if (hitWall && !ball.wallBounced && !ball.engaged && this.protocol?.wall && Math.sign(this.protocol.wall) * (ball.x - BOARD_WIDTH/2) > 0 &&
          (ball.x === r || ball.x === BOARD_WIDTH-r)) {
        ball.wallPenalty = Math.abs(this.protocol.wall);
        ball.pierceLeft = 0;
      }
      if (hitWall) {
        if (this.heroReactions) {
          ball.wallChain=(ball.wallChain ?? 0)+1;
          if (ball.wallChain===2) this.showHeroAction('inkling_ace','wall_chain',ball);
        }
        ball.wallBounced = true;
        this.tryPrismSplit(ball, stats);
      }

      if (ball.y >= LAUNCH_Y && ball.vy > 0) {
        if (!ball.echoed && stats.echoChance > 0 && this.runRoll() < stats.echoChance) {
          ball.y = LAUNCH_Y - 1;
          ball.echoed = true;
          if (this.circuitSlots[0] === 'echo_bounce') {
            ball.circuitBoosted = true;
          }
          ball.vy = -Math.abs(ball.vy);
          ball.damage = Math.max(ball.damage + 1, Math.round(ball.damage * 1.2));
          ball.hue = 285;
          const nudged = enforceMinVerticalVelocity(ball.vx, ball.vy, 0.14);
          ball.vx = nudged.vx;
          ball.vy = nudged.vy;
        } else {
          if (!ball.isPhantom && this.nextLaunchX === null) {
            this.nextLaunchX = Math.min(
              BOARD_WIDTH - 28,
              Math.max(28, ball.x),
            );
          }
          ball.active = false;
          continue;
        }
      }

      this.resolveBallTileCollisions(ball, stats, metaBonuses);
    }
  }

  private resolveBallTileCollisions(
    ball: Ball,
    stats: ReturnType<typeof computePerkStats>,
    metaBonuses: MetaBonuses,
  ): void {

    const r = ball.radius;
    const minCol = Math.max(0, Math.floor((ball.x - r - GRID_OFFSET_X) / CELL_SIZE));
    const maxCol = Math.min(GRID_COLS - 1, Math.floor((ball.x + r - GRID_OFFSET_X) / CELL_SIZE));
    const minRow = Math.max(0, Math.floor((ball.y - r - GRID_OFFSET_Y) / CELL_SIZE));
    const maxRow = Math.min(GRID_ROWS - 1, Math.floor((ball.y + r - GRID_OFFSET_Y) / CELL_SIZE));

    if (minCol > maxCol || minRow > maxRow) {
      return;
    }

    let bestReflectTile: Tile | null = null;
    let bestReflectHit: CollisionHit | null = null;

    const grid = this.spatialGrid;
    for (let row = minRow; row <= maxRow; row++) {
      const rowOff = row * GRID_COLS;
      for (let col = minCol; col <= maxCol; col++) {
        const tile = grid[rowOff + col];
        if (!tile) continue;
        // Only visit the top-left cell of the intersection with a multi-cell boss.
        if ((col > minCol && col > tile.col) || (row > minRow && row > tile.row)) continue;

        let hit: CollisionHit | undefined;
        if (isSolidTile(tile.kind)) {
          if (tile.hp <= 0) continue;
          const rx = GRID_OFFSET_X + tile.col * CELL_SIZE + 2;
          const ry = GRID_OFFSET_Y + tile.row * CELL_SIZE + 2;
          const rw = tile.widthCells * CELL_SIZE - 4;
          const rh = tile.heightCells * CELL_SIZE - 4;
          hit =
            tile.kind === 'tri_tl' ||
            tile.kind === 'tri_tr' ||
            tile.kind === 'tri_bl' ||
            tile.kind === 'tri_br'
              ? collideCircleTriangle(ball.x, ball.y, r, rx, ry, rw, tile.kind)
              : collideCircleAABB(ball.x, ball.y, r, rx, ry, rw, rh);

        } else if (tile.kind === 'bumper') {
          hit = collideCircleCircle(ball.x, ball.y, r,
            GRID_OFFSET_X + (tile.col + 0.5) * CELL_SIZE,
            GRID_OFFSET_Y + (tile.row + 0.5) * CELL_SIZE, BUMPER_RADIUS);
        }
        if (hit) {
          // At an exact seam, preserve the old insertion-order tie break.
          if (
            hit.collided &&
            (bestReflectHit === null || hit.penetration > bestReflectHit.penetration ||
              (hit.penetration === bestReflectHit.penetration && tile.id < bestReflectTile!.id))
          ) {
            bestReflectHit = hit;
            bestReflectTile = tile;
          }
          continue;
        }

        const cx = GRID_OFFSET_X + (tile.col + tile.widthCells * 0.5) * CELL_SIZE;
        const cy = GRID_OFFSET_Y + (tile.row + tile.heightCells * 0.5) * CELL_SIZE;
        if (tile.kind === 'black_hole') {
          const holeHit = collideCircleCircle(ball.x, ball.y, r, cx, cy, BLACK_HOLE_RADIUS);
          if (!holeHit.collided) continue;

          const maxPrimarySwallows = Math.max(1, Math.floor(this.totalBalls * 0.3));
          if (ball.isPhantom || this.blackHoleSwallowedThisTurn < maxPrimarySwallows) {
            if (!ball.isPhantom) {
              this.blackHoleSwallowedThisTurn += 1;
            }
            ball.active = false;
            tile.hitFlash = 0.85;
            tile.squash = 0.22;
            this.emit({
              type: 'black_hole_swallow',
              x: cx,
              y: cy,
            });
            return;
          }
          continue;
        }

        const gizmoHit = collideCircleCircle(ball.x, ball.y, r, cx, cy, BOARD_DEVICE_RADIUS);
        if (!gizmoHit.collided) continue;

        if (tile.kind === 'add_ball') {
          if (!tile.triggeredThisTurn) {
            tile.triggeredThisTurn = true;
            this.totalBalls += tile.value;
            const idx = this.board.tiles.indexOf(tile);
            if (idx >= 0) {
              this.board.tiles.splice(idx, 1);
            }
            grid[rowOff + col] = null;

            const bonusAngle = clampLaunchAngle(
              -Math.PI / 2 + (this.runRoll() - 0.5) * 0.6,
            );
            this.spawnPhantomBall(
              cx,
              cy,
              Math.cos(bonusAngle) * BASE_BALL_SPEED,
              Math.sin(bonusAngle) * BASE_BALL_SPEED,
              ball.damage,
              135,
            );

            this.spawnFloatingText(cx, cy, `+${tile.value}`, 135, 1.2);
            this.emit({
              type: 'pickup_ball',
              x: cx,
              y: cy,
              amount: tile.value,
            });
          }
        } else if (tile.kind === 'splitter') {
          if (ball.lastSplitterId !== tile.id) {
            ball.lastSplitterId = tile.id;
            tile.triggeredThisTurn = true;
            tile.hitFlash = 1;
            tile.squash = 0.25;

            const count = this.splitterClonesThisTurn.get(tile.id) ?? 0;
            if (count < MAX_SPLITTER_CLONES_PER_TURN) {
              this.splitterClonesThisTurn.set(tile.id, count + 1);
              const sign = count % 2 === 0 ? -1 : 1;
              const speed = Math.hypot(ball.vx, ball.vy) || BASE_BALL_SPEED;
              const baseAng = Math.atan2(ball.vy, ball.vx);
              const splitAng = baseAng + sign * DEG_24_RAD;
              const phantomDmg = stats.hasPhantomSwarm
                ? ball.damage
                : Math.max(1, Math.floor(ball.damage * 0.75));
              this.spawnPhantomBall(
                cx,
                cy,
                Math.cos(splitAng) * speed,
                Math.sin(splitAng) * speed,
                phantomDmg,
                185,
                tile.id,
              );
              this.emit({
                type: 'splitter_trigger',
                x: cx,
                y: cy,
              });
            }
          }
        } else if (
          tile.kind === 'laser_h' ||
          tile.kind === 'laser_v' ||
          tile.kind === 'laser_cross'
        ) {
          const fixed = this.simulationRuleset === COMBAT_RULESET;
          const ready = fixed ? this.volleyTick >= (this.laserReadyAtTick.get(tile.id) ?? 0) : tile.hitFlash <= 0.4;
          if (ready) {
            if (fixed) this.laserReadyAtTick.set(tile.id, this.volleyTick + LASER_COOLDOWN_TICKS);
            tile.hitFlash = 1;
            tile.squash = 0.25;
            tile.triggeredThisTurn = true;
            const laserDamage = Math.max(
              1,
              Math.round(ball.damage * (0.65 + this.wave * 0.06)),
            );
            const beams = this.board.fireLaser(
              tile,
              laserDamage,
              this.handleBoardEvent,
              {
                empMult: stats.empBonusMult,
                bossDamageBonus: stats.bossDamageBonus,
                corrosionBonus: stats.corrosionBonusPerStack,
                applyCryo: stats.hasCryoLock,
                burnStacks: stats.burnStacksPerHit,
                tacticalBreacher: stats.hasTacticalBreacher,
              },
            );
            for (const beam of beams) {
              this.spawnVisualLaser(beam.x1, beam.y1, beam.x2, beam.y2, beam.hue);
            }
          }
        }
      }
    }

    if (
      bestReflectTile &&
      bestReflectHit &&
      (!isSolidTile(bestReflectTile.kind) || bestReflectTile.hp > 0)
    ) {
      if (bestReflectTile.kind === 'bumper') {
        this.handleBumperHit(
          ball,
          bestReflectTile,
          bestReflectHit,
          tileCenter(bestReflectTile),
          stats,
        );
      } else {
        this.handleSolidCollision(
          ball,
          bestReflectTile,
          bestReflectHit,
          stats,
          metaBonuses,
        );
      }
    }
  }

  private handleSolidCollision(
    ball: Ball,
    tile: Tile,
    hit: CollisionHit,
    stats: ReturnType<typeof computePerkStats>,
    metaBonuses: MetaBonuses,
  ): void {
    ball.lastSplitterId = 0;
    ball.wallChain = 0;
    this.combo += 1;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }

    if (this.abyssPower === 'nano_repair' && !this.barrierUsed && this.combo >= 28 &&
        this.coreShield < Math.max(1, this.baseMaxShield - stats.shieldCapPenalty) && this.wave - this.lastShieldHealWave >= 2) {
      this.barrierUsed = true;
      this.lastShieldHealWave = this.wave;
      this.restoreShield(1);
    }
    const orbital = this.abyssPower === 'core_expand' && this.combo <= 32 && this.combo % 16 === 0;
    const drinkShot = this.combo === 20 && this.runDrinks.has('drink_overclock_shot');
    const laserReady = stats.comboLaserThreshold > 0 &&
      this.combo - this.lastComboLaserMark >= stats.comboLaserThreshold;
    if (orbital || drinkShot || laserReady) {
      if (laserReady) this.lastComboLaserMark = this.combo;
      const launchCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((this.launchX - GRID_OFFSET_X) / CELL_SIZE)));
      const alignedBest = this.board.tiles
        .filter((t) => isSolidTile(t.kind) && t.hp > 0 && Math.abs(t.col + t.widthCells * 0.5 - (launchCol + 0.5)) <= 2.5)
        .sort((a, b) => b.hp - a.hp)[0];
      const topTarget = this.protocol ? this.board.tiles.find(t => isSolidTile(t.kind) && t.hp > 0 && t.col <= launchCol && launchCol < t.col + t.widthCells) : alignedBest ?? this.board.findHighestHpSolid();
      if (topTarget) {
        const orbitalPct = topTarget.kind === 'boss_core' ? 0.035 : 0.12;
        const laserDmg = Math.max(2, Math.round(
          (orbital ? topTarget.maxHp * orbitalPct : 0) +
          (drinkShot ? topTarget.maxHp * 0.04 : 0) +
          (laserReady ? ball.damage * (1.05 + this.wave * 0.07) : 0),
        ));
        const beam = this.board.fireColumnLaser(
          this.protocol ? launchCol : topTarget.col,
          laserDmg,
          190,
          this.handleBoardEvent,
          {
            empMult: stats.empBonusMult,
            bossDamageBonus: stats.bossDamageBonus,
            corrosionBonus: stats.corrosionBonusPerStack,
            applyCryo: stats.hasCryoLock,
            tacticalBreacher: stats.hasTacticalBreacher,
          },
        );
        this.spawnVisualLaser(beam.x1, beam.y1, beam.x2, beam.y2, beam.hue, 9);
      }
    }

    // Combo Overclock circuit trigger: fires slotted Payload every 18/14 combos
    if (this.circuitSlots[1] === 'combo_overclock') {
      const interval = (this.perks.combo_overclock ?? 1) >= 2 ? 14 : 18;
      if (this.combo > 0 && this.combo % interval === 0) {
        const topTarget = this.protocol ? tile : this.board.findHighestHpSolid();
        if (topTarget) {
          this.tryTriggerCircuitPayload('combo_overclock', topTarget, ball.damage, ball, stats, metaBonuses);
        }
      }
    }

    if (metaBonuses.comboChargePulse && this.combo % 10 === 0) {
      this.chargeOverdrive(2.5, stats);
    }

    const ricochetActive = this.weaponRemodels.includes('remodel_ricochet_fang');
    const wallTrigActive = stats.wallRicochetBonus > 0 && ball.wallBounced;
    if (wallTrigActive && this.combo > 0) {
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    }

    const ricochetCritBonus = ricochetActive && ball.wallBounced ? 0.15 : 0;
    const desperateCritBonus = this.protocol && this.coreHealth === 1 &&
      this.protocol.relics.includes('精准主义') && this.protocol.relics.includes('孤注一掷') ? 0.2 : 0;
    const totalCritChance = Math.min(
      0.95,
      stats.critChance + metaBonuses.bonusCritChance + this.overdriveCritBonusThisTurn + ricochetCritBonus + desperateCritBonus,
    );
    const glassCrit = stats.glassStrike && !this.glassStrikeUsed && !ball.isPhantom && !tile.shieldHp && tile.hp > 0;
    if (glassCrit) this.glassStrikeUsed = true;
    const isCrit = glassCrit || (this.abyssPower === 'abyss_bargain' && ball.isOverdrive) ||
      (totalCritChance > 0 && this.runRoll() < totalCritChance);
    const isBossOrElite = tile.kind === 'boss_core' || Boolean(tile.isElite);
    if (isBossOrElite && this.circuitSlots[0] === 'gravity_well_shot') {
      ball.circuitBoosted = true;
    }

    let dmgScale = 1 + ball.pierceBonusMult;
    let armorBlockedPierce = false;
    if (this.protocol) {
      const p = this.protocol;
      if (p.armor.includes(tile.id)) {
        if (!ball.wallBounced) {
          dmgScale *= 0.5;
          armorBlockedPierce = true;
        } else {
          p.armor = p.armor.filter((id) => id !== tile.id);
          if (tile.buff === 'shell') tile.buff = undefined;
        }
      }
      if (ball.wallPenalty) {
        dmgScale *= ball.wallPenalty >= 2 ? 0.35 : 0.55;
        ball.wallPenalty = 0;
      }
      if (ball.wallBounced && p.relics.includes('折射法则')) {
        dmgScale *= 1.35;
        if ((p.strike & 4) && p.relics.includes('斜角弹匣')) dmgScale *= 1.25;
      }
      if (p.relics.includes('破印长矛')) {
        const seal = p.nodes.find(n => n.tileId === tile.id && !n.broken);
        if (seal) dmgScale *= seal.friendly ? 0.7 : 1.5;
      }
      const magLv = p.config.levels.magnet || 0;
      if (!ball.wallBounced && (magLv > 0 || p.weak)) {
        dmgScale *= magLv >= 2 ? 0.55 : magLv === 1 ? 0.75 : 0.7;
      }
      if (p.strike & 1) dmgScale *= 1.2;
      if ((p.strike & 2) && ball.wallBounced) dmgScale *= 1.45;
      if (tile.kind === 'boss_core') {
        // In protocol, clearing a true hostile seal opens a damage window for Thunder.
        if (this.starterCore === 'thunder_core' && p.nodes.some(n => n.broken && !n.friendly && !n.revenge)) dmgScale *= 1.35;
        if (this.wave === 5 && (!ball.wallBounced || (p.config.levels.extreme && p.bossTurn%2===1 && ball.vy < 0))) {
          dmgScale *= p.config.levels.extreme ? 0.48 : 0.6;
        }
        if (this.wave === 10 && p.config.levels.extreme >= 2 && protocolEnemies(this.board.tiles).length > 0) {
          dmgScale *= 0.62;
        }
        if (this.wave === 15 && p.phase === 0 && p.nodes.some(n=>!n.friendly && !n.broken)) dmgScale *= .75;
        if (this.wave === 15 && p.phase === 2) dmgScale *= 1.4;
      }
    }
    // High-HP Boss/Elite targets offer no immediate kill to pierce. Spend pierce
    // charges directly as armor-piercing impact (or extra shield shatter).
    const phantomShieldPierce = this.starterCore === 'phantom_core' && isBossOrElite &&
      (tile.shieldHp ?? 0) > 1 && !ball.isPhantom && ball.pierceLeft > 0;
    if (phantomShieldPierce) {
      ball.pierceLeft -= 1;
      tile.shieldHp = Math.max(1, (tile.shieldHp ?? 1) - 1);
    }
    const focusPierceBoss = this.starterCore === 'phantom_core' && tile.kind === 'boss_core' &&
      !tile.shieldHp && !ball.isPhantom && ball.pierceLeft > 0;
    const focusPierceElite = this.starterCore === 'phantom_core' && Boolean(tile.isElite) &&
      tile.kind !== 'boss_core' && !tile.shieldHp && !ball.isPhantom && ball.pierceLeft > 0;
    const focusPierce = focusPierceBoss || focusPierceElite;
    const pierceImpact = focusPierceBoss
      ? Math.min(3, ball.pierceLeft) * (this.protocol ? 0.26 : 0.48)
      : focusPierceElite
        ? 0.38
        : 0;
    if (focusPierceBoss) ball.pierceLeft = 0;
    else if (focusPierceElite) ball.pierceLeft -= 1;
    if (this.starterCore === 'phantom_core' && ball.isPhantom && isBossOrElite) {
      dmgScale *= 1.12;
    }
    if (ricochetActive) {
      dmgScale *= ball.wallBounced ? 1.45 : 0.88;
    }
    if (this.weaponRemodels.includes('remodel_boomerang_arc') && ball.vy > 0) {
      dmgScale *= 1.38;
    }
    if (wallTrigActive) {
      dmgScale *= 1 + stats.wallRicochetBonus;
    }

    if (this.protocol && !ball.isPhantom) this.lastMainHit = {tile, scale:dmgScale};
    const pulse = !ball.isPhantom && this.protocol ? this.pendingImpact : 0;
    if (pulse) this.pendingImpact = 0;
    const effectiveBase = (isBossOrElite
      ? ball.damage * metaBonuses.bossDamageMult
      : ball.damage) * dmgScale;
    const bonusCrit = metaBonuses.bonusCritMult + (stats.hasBlizzardPrism && tile.cryoFrozen ? 0.35 : 0);
    const damage = this.computeDamage(effectiveBase, isCrit, bonusCrit);
    let pierceDamage = 0;
    if (focusPierce) {
      // Carry fractional bonus damage across hits, including one-damage shots.
      this.damageRemainder += damage * pierceImpact;
      pierceDamage = Math.max(0, Math.floor(this.damageRemainder));
      this.damageRemainder -= pierceDamage;
    }
    const center = tileCenter(tile);

    const hadFullShieldBefore = (tile.shieldHp ?? 0) > 0;
    const applySoulstoneCorrosion =
      this.mode === 'roguelite' &&
      !this.protocol && this.combatLoadout.equippedCharm === 'soulstone_relic' &&
      hadFullShieldBefore &&
      !this.soulstoneBrokenThisTurn;
    const effectiveCorrosion = applySoulstoneCorrosion
      ? Math.max(0.18, stats.corrosionBonusPerStack)
      : stats.corrosionBonusPerStack;

    const discharge = stats.arcCorrosion && isCrit && tile.corroded && tile.hp > 0 &&
      !this.shocked.has(tile.id) && (!(tile.shieldHp ?? 0) || stats.empBonusMult > 1);
    let destroyed = this.board.damageTile(
      tile,
      damage + pierceDamage + this.impactDamage(pulse,dmgScale),
      this.handleBoardEvent,
      isCrit,
      {
        combo: this.combo,
        empMult: stats.empBonusMult,
        bossDamageBonus: stats.bossDamageBonus,
        corrosionBonus: effectiveCorrosion,
        applyCryo: stats.hasCryoLock && isCrit,
        discharge,
        burnStacks: stats.burnStacksPerHit + (ball.isMagmaShell ? 1 : 0),
        tacticalBreacher: stats.hasTacticalBreacher,
      },
    );
    if (pulse) {
      this.resolveImpact(tile, pulse, stats.hasCryoLock);
      destroyed ||= tile.hp <= 0;
    }
    if (isBossOrElite) this.showHeroAction('inferno_reaper','elite_hit',ball);
    if (applySoulstoneCorrosion && (tile.shieldHp ?? 0) === 0) {
      this.soulstoneBrokenThisTurn = true;
    }

    // Circuit triggers from hit/crit/ricochet/shield-break/overdrive
    if (wallTrigActive) {
      ball.wallBounced = false;
      if (tile.hp > 0) {
        this.tryTriggerCircuitPayload('wall_ricochet_trigger', tile, ball.damage, ball, stats, metaBonuses);
      }
    }
    if (hadFullShieldBefore && (tile.shieldHp ?? 0) === 0 && tile.hp > 0) {
      this.tryTriggerCircuitPayload('emp_breaker', tile, ball.damage, ball, stats, metaBonuses);
    } else if (tile.kind === 'boss_core' && tile.hp > 0 && this.circuitSlots[1] === 'emp_breaker') {
      if (++this.bossHitCounterThisTurn % 5 === 0) {
        this.tryTriggerCircuitPayload('emp_breaker', tile, ball.damage, ball, stats, metaBonuses);
      }
    }
    if (ball.isOverdrive && tile.hp > 0) {
      this.tryTriggerCircuitPayload('overdrive_surge', tile, ball.damage, ball, stats, metaBonuses);
    }
    if (isCrit && tile.hp > 0) {
      this.tryTriggerCircuitPayload('thunder_crit', tile, ball.damage, ball, stats, metaBonuses);
    }

    // Heavy Roller first-ball / heavy-slug local neighbor concussion (strictly bounded radius)
    const localArcRange = CELL_SIZE * 2.85;
    if (this.mode === 'roguelite' && (this.protocol?.config.weapon ?? this.combatLoadout.equippedWeapon) === 'heavy_roller' && ball.isHeavySlug && !ball.isPhantom) {
      const side = this.findNearestSolidTile(center.x, center.y, new Set([tile.id]), localArcRange);
      if (side) {
        this.board.damageTile(side, Math.max(1, Math.round(ball.damage * 0.45)), this.handleBoardEvent, false, {
          combo: this.combo,
          bossDamageBonus: stats.bossDamageBonus,
        });
      }
    }

    // Weapon Signature: Thunderfury 5th shot volt orb local arc
    if (ball.isVoltOrb) {
      const next = this.findNearestSolidTile(center.x, center.y, new Set([tile.id]), localArcRange);
      if (next) {
        const tc = tileCenter(next);
        this.board.damageTile(next, Math.max(1, Math.round(damage * 0.55)), this.handleBoardEvent, false, {
          combo: this.combo,
          empMult: stats.empBonusMult,
          bossDamageBonus: stats.bossDamageBonus,
          corrosionBonus: stats.corrosionBonusPerStack,
        });
        this.emit({ type: 'lightning_arc', x1: center.x, y1: center.y, x2: tc.x, y2: tc.y });
      }
    }

    // Secondary hits resolve through the board, never recursively via ball collisions.
    if (stats.siegeHammer && !tile.shieldHp && (hadFullShieldBefore || tile.kind === 'boss_core') &&
        this.hammered.size < 3 && !this.hammered.has(tile.id)) {
      this.hammered.add(tile.id);
      this.board.detonateMicroFusion(tile, Math.max(1, Math.round(ball.damage)), this.combo, this.handleBoardEvent);
      this.spawnFloatingText(center.x, center.y - 24, '震锤', 42, 1, 'siege_hammer');
      destroyed = tile.hp <= 0;
    }
    if (discharge) {
      this.shocked.add(tile.id);
      this.spawnFloatingText(center.x, center.y - 18, '电蚀', 165, 1.1, 'arc_corrosion');
    }
    if (stats.thermalShock && tile.hp > 0 && (tile.burnStacks ?? 0) >= 3 &&
        !this.shattered.has(tile.id) && !tile.shieldHp) {
      this.shattered.add(tile.id);
      this.board.detonateMicroFusion(tile, Math.max(2, Math.round(this.protocol ? ball.damage * 2 : tile.maxHp *
        (tile.kind === 'boss_core' ? 0.04 : 0.18))), this.combo, this.handleBoardEvent, true);
      this.spawnFloatingText(center.x, center.y - 30, '冰爆', 190, 1.15, 'thermal_shock');
      destroyed = tile.hp <= 0;
    }

    // Frost Nova perk (+ Blizzard Prism synergy)
    if (tile.hp > 0 && stats.frostNovaChance > 0 && this.frostNovaCastsThisTurn < 12 && this.runRoll() < stats.frostNovaChance) {
      this.frostNovaCastsThisTurn += 1;
      this.triggerFrostNova(tile, ball.damage, stats);
      destroyed = tile.hp <= 0;
    }

    // Void Implosion perk (+ Void Plague synergy)
    if (stats.voidImplosionHits > 0 && !ball.isPhantom) {
      const curHits = (this.voidHitCounts.get(tile.id) ?? 0) + 1;
      this.voidHitCounts.set(tile.id, curHits);
      const casts = this.voidImplosionCasts.get(tile.id) ?? 0;
      if (curHits >= stats.voidImplosionHits && casts < 2 && tile.hp > 0) {
        this.voidHitCounts.set(tile.id, 0);
        this.voidImplosionCasts.set(tile.id, casts + 1);
        const plagueBossBoost = stats.hasVoidPlague && isBossOrElite ? 1.25 : 1;
        const implDmg = tile.kind === 'boss_core'
          ? Math.max(4, Math.min(Math.round(tile.maxHp * 0.03), Math.round(ball.damage * 2.1 * plagueBossBoost)))
          : Math.max(2, Math.round(ball.damage * 2.1 * plagueBossBoost));
        this.board.detonateMicroFusion(tile, implDmg, this.combo, this.handleBoardEvent, false);
        if (stats.hasVoidPlague) {
          this.spreadCorrosionNearby(tile, 2);
        }
        this.spawnFloatingText(center.x, center.y - 24, '虚空暗爆', 275, 1.1);
        destroyed = tile.hp <= 0;
      }
    }

    // Remodel: Sticky Mine 4-hit burst
    if (this.weaponRemodels.includes('remodel_sticky_mine') && !ball.isPhantom && tile.hp > 0) {
      const mHits = (this.stickyMineHits.get(tile.id) ?? 0) + 1;
      this.stickyMineHits.set(tile.id, mHits);
      const mCasts = this.stickyMineCasts.get(tile.id) ?? 0;
      if (mHits >= 4 && mCasts < 2) {
        this.stickyMineHits.set(tile.id, 0);
        this.stickyMineCasts.set(tile.id, mCasts + 1);
        const mineDmg = tile.kind === 'boss_core'
          ? Math.max(3, Math.min(Math.round(tile.maxHp * 0.03), Math.round(ball.damage * 1.75)))
          : Math.max(2, Math.round(ball.damage * 1.75));
        this.board.detonateMicroFusion(tile, mineDmg, this.combo, this.handleBoardEvent, false);
        this.spawnFloatingText(center.x, center.y - 16, '磁暴引爆', 320, 1.05);
        destroyed = tile.hp <= 0;
      }
    }

    // Remodel: Gatling overheat bonus shot every 12 combo strictly along aimed corridor
    if (this.weaponRemodels.includes('remodel_gatling_pulse') && this.combo >= this.gatlingNextMark) {
      this.gatlingNextMark += 12;
      const spd = BASE_BALL_SPEED * stats.speedMultiplier;
      this.spawnPhantomBall(
        this.launchX,
        LAUNCH_Y - 12,
        Math.cos(this.lastLaunchAngle) * spd,
        Math.sin(this.lastLaunchAngle) * spd,
        Math.max(1, Math.round(ball.damage * 1.35)),
        32,
      );
    }

    if (destroyed && tile.isElite && stats.suppressFreeAddBall) {
      this.totalBalls += 1;
      this.spawnFloatingText(center.x, center.y - 12, '+1 献祭球', 135, 1.15);
      this.emit({ type: 'pickup_ball', x: center.x, y: center.y, amount: 1 });
    }

    // Multi-hop Lightning Crit (+ Storm Matrix synergy) bounded to local neighborhood
    if (isCrit) {
      const hops = Math.max(1, stats.lightningJumps);
      let fromX = center.x;
      let fromY = center.y;
      const hitIds = new Set<number>([tile.id]);
      const arcDamage = Math.max(1, Math.round(damage * 0.55));
      const activeHero = this.protocol?.config.hero ?? this.combatLoadout.selectedHero;

      for (let h = 0; h < hops; h++) {
        const next = this.findNearestSolidTile(fromX, fromY, hitIds, localArcRange);
        if (!next) {
          // Isolated Boss/Elite rebound arc for Octo Punk or dedicated Lightning builds
          if (h === 0 && tile.hp > 0 && (activeHero === 'octo_punk' || stats.lightningJumps > 0)) {
            const reboundDmg = Math.max(1, Math.round(damage * 0.35));
            destroyed = this.board.damageTile(tile, reboundDmg, this.handleBoardEvent, false, {
              combo: this.combo,
              bossDamageBonus: stats.bossDamageBonus,
              corrosionBonus: stats.corrosionBonusPerStack,
              applyCryo: stats.hasCryoLock,
            });
          }
          break;
        }
        hitIds.add(next.id);
        const targetCenter = tileCenter(next);
        this.board.damageTile(next, arcDamage, this.handleBoardEvent, false, {
          combo: this.combo + h + 1,
          empMult: stats.empBonusMult,
          bossDamageBonus: stats.bossDamageBonus,
          corrosionBonus: stats.corrosionBonusPerStack,
          applyCryo: stats.hasCryoLock,
          tacticalBreacher: stats.hasTacticalBreacher,
        });
        if (stats.hasStormMatrix) {
          this.chargeOverdrive(2);
        }
        this.emit({
          type: 'lightning_arc',
          x1: fromX,
          y1: fromY,
          x2: targetCenter.x,
          y2: targetCenter.y,
        });
        fromX = targetCenter.x;
        fromY = targetCenter.y;
      }
      if (stats.hasStormMatrix && tile.hp > 0 && hitIds.size > 1) {
        destroyed = this.board.damageTile(tile, arcDamage, this.handleBoardEvent, false, {
          combo: this.combo, applyCryo: stats.hasCryoLock,
          corrosionBonus: stats.corrosionBonusPerStack, tacticalBreacher: stats.hasTacticalBreacher,
        });
        this.emit({ type: 'lightning_arc', x1: fromX, y1: fromY,
          x2: center.x, y2: center.y });
      }
    }

    if (destroyed && ball.isMagmaShell) {
      this.board.detonateMicroFusion(tile, Math.max(1, Math.round(ball.damage * 0.5)), this.combo, this.handleBoardEvent);
    }

    if (destroyed && stats.shrapnelCount > 0) {
      this.applyShrapnelSplash(tile, ball.damage, stats);
    }

    if (destroyed && stats.executeRelayRatio > 0) {
      const next = this.findNearestSolidTile(center.x, center.y, undefined, localArcRange);
      if (next) {
        const tc = tileCenter(next);
        const relayDmg = Math.max(1, Math.round(ball.damage * stats.executeRelayRatio));
        this.board.damageTile(next, relayDmg, this.handleBoardEvent, false, {
          combo: this.combo,
          corrosionBonus: tile.corroded ? Math.max(0.15, stats.corrosionBonusPerStack) : stats.corrosionBonusPerStack,
          burnStacks: (tile.burnStacks ?? 0) > 0 ? 1 : 0,
        });
        this.emit({ type: 'lightning_arc', x1: center.x, y1: center.y, x2: tc.x, y2: tc.y });
        this.tryTriggerCircuitPayload('execute_relay', next, ball.damage, ball, stats, metaBonuses);
      }
    } else if (destroyed) {
      this.tryTriggerCircuitPayload('execute_relay', tile, ball.damage, ball, stats, metaBonuses);
    }

    if (destroyed && stats.hasFusionInferno && tile.kind !== 'bomb' &&
        ((tile.burnStacks ?? 0) > 0 || this.runRoll() < 0.16)) {
      this.board.detonateMicroFusion(
        tile,
        Math.max(3, Math.round(ball.damage * 1.25)),
        this.combo,
        this.handleBoardEvent,
      );
    }

    if (focusPierce && stats.hasPhantomSwarm && !ball.isPhantom && this.pursuitCount < 8) {
      const target = tile.hp > 0 ? tile : this.findNearestSolidTile(center.x, center.y);
      if (target) {
        this.pursuitCount++;
        const to = tileCenter(target);
        const angle = Math.atan2(to.y - center.y, to.x - center.x) + (this.pursuitCount % 2 === 0 ? 0.14 : -0.14);
        this.spawnPhantomBall(center.x, center.y, Math.cos(angle) * BASE_BALL_SPEED,
          Math.sin(angle) * BASE_BALL_SPEED, ball.damage, 285);
      }
    }

    ball.engaged = true;
    if (destroyed && ball.pierceLeft > 0 && !armorBlockedPierce) {
      this.showHeroAction('abyss_valkyrie','pierce',ball);
      ball.pierceLeft -= 1;
      if (this.circuitSlots[0] === 'phase_pierce') {
        ball.circuitBoosted = true;
      }
      if (this.weaponRemodels.includes('remodel_pierce_lance')) {
        ball.pierceBonusMult = Math.min(0.54, ball.pierceBonusMult + 0.18);
      }
      if (stats.hasPhantomSwarm && !ball.isPhantom && this.pursuitCount < 8) {
        const target = this.findNearestSolidTile(center.x, center.y);
        if (target) {
          this.pursuitCount++;
          const to = tileCenter(target);
          const angle = Math.atan2(to.y - center.y, to.x - center.x);
          this.spawnPhantomBall(center.x, center.y, Math.cos(angle) * BASE_BALL_SPEED,
            Math.sin(angle) * BASE_BALL_SPEED, ball.damage, 285);
        }
      }
      return;
    }

    ball.x += hit.nx * hit.penetration;
    ball.y += hit.ny * hit.penetration;
    const reflected = reflectVelocity(ball.vx, ball.vy, hit.nx, hit.ny);
    ball.vx = reflected.vx;
    ball.vy = reflected.vy;
    this.handleHorizontalLock(ball);

    if (this.overdrivePhantomSplitThisTurn && ball.isOverdrive && !ball.prismUsed && !ball.isPhantom) {
      this.tryPrismSplit(ball, stats);
    }

    if (metaBonuses.echoVolleyBonus && !this.cubeEchoUsedThisTurn && !ball.isPhantom) {
      this.cubeEchoUsedThisTurn = true;
      const spd = Math.hypot(ball.vx, ball.vy) || BASE_BALL_SPEED;
      const ang = Math.atan2(ball.vy, ball.vx) + DEG_24_RAD * 0.7;
      this.spawnPhantomBall(
        ball.x,
        ball.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        Math.max(1, Math.round(ball.damage * 0.85)),
        metaBonuses.heroHue,
      );
    }

    if (
      tile.kind === 'tri_tl' ||
      tile.kind === 'tri_tr' ||
      tile.kind === 'tri_bl' ||
      tile.kind === 'tri_br'
    ) {
      this.tryPrismSplit(ball, stats);
    }
  }

  private handleBumperHit(
    ball: Ball,
    tile: Tile,
    hit: CollisionHit,
    center: { x: number; y: number },
    stats: ReturnType<typeof computePerkStats>,
  ): void {
    ball.lastSplitterId = 0;
    ball.engaged = true;
    ball.x += hit.nx * hit.penetration;
    ball.y += hit.ny * hit.penetration;
    const reflected = reflectVelocity(ball.vx, ball.vy, hit.nx, hit.ny);

    const currentSpeed = Math.hypot(reflected.vx, reflected.vy) || BASE_BALL_SPEED;
    const boostedSpeed = Math.min(
      BASE_BALL_SPEED * 1.48,
      currentSpeed * 1.12,
    );
    const scale = boostedSpeed / currentSpeed;
    const nudged = enforceMinVerticalVelocity(
      reflected.vx * scale,
      reflected.vy * scale,
      0.1,
    );
    ball.vx = nudged.vx;
    ball.vy = nudged.vy;

    tile.hitFlash = 1;
    tile.squash = 0.3;
    tile.triggeredThisTurn = true;

    const nearest = this.findNearestSolidTile(center.x, center.y);
    if (nearest) {
      const targetCenter = tileCenter(nearest);
      this.combo += 1;
      if (this.combo > this.maxCombo) {
        this.maxCombo = this.combo;
      }
      this.board.damageTile(
        nearest,
        this.computeDamage(ball.damage, false),
        this.handleBoardEvent,
        false,
        {
          combo: this.combo,
          empMult: stats.empBonusMult,
          bossDamageBonus: stats.bossDamageBonus,
          corrosionBonus: stats.corrosionBonusPerStack,
          tacticalBreacher: stats.hasTacticalBreacher,
        },
      );
      this.emit({
        type: 'lightning_arc',
        x1: center.x,
        y1: center.y,
        x2: targetCenter.x,
        y2: targetCenter.y,
      });
    }

    this.emit({
      type: 'bumper_hit',
      x: center.x,
      y: center.y,
      hue: tile.hue,
    });
  }

  private applyShrapnelSplash(
    originTile: Tile,
    ballDamage: number,
    stats: ReturnType<typeof computePerkStats>,
  ): void {
    const minCol = originTile.col - 1;
    const maxCol = originTile.col + originTile.widthCells;
    const minRow = originTile.row - 1;
    const maxRow = originTile.row + originTile.heightCells;

    const adjacent = this.board.tiles.filter((candidate) => {
      if (!isSolidTile(candidate.kind) || candidate.hp <= 0) return false;
      const cMaxCol = candidate.col + candidate.widthCells - 1;
      const cMaxRow = candidate.row + candidate.heightCells - 1;
      return (
        candidate.col <= maxCol &&
        cMaxCol >= minCol &&
        candidate.row <= maxRow &&
        cMaxRow >= minRow
      );
    });

    if (adjacent.length === 0) return;

    const splashMult = stats.hasFusionInferno ? 0.9 : 0.5;
    const splashDamage = Math.max(1, Math.round(ballDamage * splashMult));
    const maxTargets = Math.min(adjacent.length, stats.shrapnelCount);
    for (let i = 0; i < maxTargets; i++) {
      const target = adjacent[i]!;
      if (target.hp > 0) {
        this.board.damageTile(target, splashDamage, this.handleBoardEvent, false, {
          burnStacks: stats.hasFusionInferno ? Math.max(1, stats.burnStacksPerHit) : 0,
          combo: this.combo,
          empMult: stats.empBonusMult,
          bossDamageBonus: stats.bossDamageBonus,
          corrosionBonus: stats.corrosionBonusPerStack,
          tacticalBreacher: stats.hasTacticalBreacher,
        });
      }
    }
  }

  private findNearestSolidTile(
    x: number,
    y: number,
    excludeIds?: Set<number>,
    maxDistPx = Infinity,
  ): Tile | null {
    let best: Tile | null = null;
    const range = this.protocol ? Math.min(maxDistPx, CELL_SIZE * 1.6) : maxDistPx;
    let bestDistSq = range * range;

    for (const tile of this.board.tiles) {
      if (excludeIds?.has(tile.id) || !isSolidTile(tile.kind) || tile.hp <= 0) {
        continue;
      }
      const dx = GRID_OFFSET_X + (tile.col + tile.widthCells * 0.5) * CELL_SIZE - x;
      const dy = GRID_OFFSET_Y + (tile.row + tile.heightCells * 0.5) * CELL_SIZE - y;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = tile;
      }
    }

    return best;
  }

  private handleHorizontalLock(ball: Ball): void {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed <= 1e-6) {
      ball.vx = 0;
      ball.vy = -BASE_BALL_SPEED;
      ball.horizontalBounces = 0;
      return;
    }
    if (Math.abs(ball.vy) < speed * 0.07) {
      ball.horizontalBounces += 1;
      if (ball.horizontalBounces >= 2) {
        const nudged = enforceMinVerticalVelocity(ball.vx, ball.vy, 0.1);
        ball.vx = nudged.vx;
        ball.vy = nudged.vy;
        ball.horizontalBounces = 0;
      }
    } else {
      ball.horizontalBounces = 0;
    }
  }

  private computeDamage(baseAmount: number, isCrit: boolean, bonusCritMult = 0): number {
    const critMult = isCrit ? 1.65 + bonusCritMult : 1;
    const exact = baseAmount * critMult + this.damageRemainder;
    const applied = Math.max(1, Math.floor(exact));
    this.damageRemainder = exact - applied;
    return applied;
  }

  private chargeOverdrive(
    baseAmount: number,
    stats?: ReturnType<typeof computePerkStats>,
    origin?: {x:number;y:number;damage:number},
  ): void {
    if (this.localPractice || this.suppressingOverdriveCharge || this.overdriveCharge >= 100 || baseAmount <= 0) {
      return;
    }
    const metaBonuses = this.frameBonuses ?? this.getMetaBonuses();
    // Leave the first refill intact so saving it works just as before.
    const heat = this.volleyCasts < 2 ? 1 : 12 * 4 ** (this.volleyCasts - 2);
    const gainMult = (stats?.overdriveGainMult ?? 1) / heat;
    this.overdriveCharge = Math.min(
      100,
      this.overdriveCharge + baseAmount * 0.74 * gainMult * metaBonuses.overdriveChargeMult *
        (this.curseTurns && this.lastCurse === 'drain' ? 1 - cursePenalty('drain', this.wave) / 100 : 1),
    );
    const nextQuarter = Math.floor(this.overdriveCharge / 25);
    if (
      this.phase === 'FIRING' &&
      nextQuarter > this.overdriveTriggerQuarter &&
      this.circuitSlots[1] === 'overdrive_surge'
    ) {
      this.overdriveTriggerQuarter = nextQuarter;
      const target = this.protocol ? (origin && this.findNearestSolidTile(origin.x, origin.y)) : this.board.findHighestHpSolid();
      if (target) {
        const s = stats ?? computePerkStats(this.perks, this.weaponRemodels);
        this.tryTriggerCircuitPayload('overdrive_surge', target, Math.max(2, this.protocol && origin ? origin.damage : Math.round(target.maxHp * 0.04)), null, s, metaBonuses);
      }
    }
  }

  private findNearestHighPriorityTile(x: number, y: number): Tile | null {
    let best: Tile | null = null;
    let bestDistSq = Infinity;
    for (const tile of this.board.tiles) {
      if (!isSolidTile(tile.kind) || tile.hp <= 0) continue;
      if (tile.kind !== 'boss_core' && !tile.isElite) continue;
      const dx = GRID_OFFSET_X + (tile.col + tile.widthCells * 0.5) * CELL_SIZE - x;
      const dy = GRID_OFFSET_Y + (tile.row + tile.heightCells * 0.5) * CELL_SIZE - y;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = tile;
      }
    }
    return best;
  }

  private triggerHoverNovaPulse(
    ball: Ball,
    stats: ReturnType<typeof computePerkStats>,
  ): void {
    const maxRangeSq = (CELL_SIZE * 1.45) ** 2;
    const pulseDmg = Math.max(1, Math.round(ball.damage * stats.hoverNovaRatio));
    let hits = 0;
    for (const tile of this.board.tiles) {
      if (!isSolidTile(tile.kind) || tile.hp <= 0) continue;
      const tc = tileCenter(tile);
      const distSq = (tc.x - ball.x) ** 2 + (tc.y - ball.y) ** 2;
      if (distSq <= maxRangeSq) {
        hits++;
        this.board.damageTile(tile, pulseDmg, this.handleBoardEvent, false, {
          combo: this.combo + hits,
          bossDamageBonus: stats.bossDamageBonus,
          corrosionBonus: stats.corrosionBonusPerStack,
        });
        if (this.circuitSlots[0] === 'hover_nova') {
          ball.circuitBoosted = true;
        }
        if (hits >= 2) break;
      }
    }
  }

  private spreadCorrosionNearby(originTile: Tile, maxCount: number): void {
    const c = tileCenter(originTile);
    let count = 0;
    const seen = new Set<number>();
    while (count < maxCount) {
      const target = this.findNearestSolidTile(c.x, c.y, seen, CELL_SIZE * 2.85);
      if (!target) break;
      seen.add(target.id);
      target.corroded = true;
      count++;
    }
  }

  private triggerFrostNova(
    originTile: Tile,
    ballDamage: number,
    stats: ReturnType<typeof computePerkStats>,
  ): void {
    const center = tileCenter(originTile);
    const dmg = Math.max(1, Math.round(ballDamage * 0.55));
    this.board.damageTile(originTile, dmg, this.handleBoardEvent, false, {
      combo: this.combo,
      forceCryo: true,
    });
    const minCol = originTile.col - 1;
    const maxCol = originTile.col + originTile.widthCells;
    const minRow = originTile.row - 1;
    const maxRow = originTile.row + originTile.heightCells;
    for (const c of this.board.tiles) {
      if (c.id === originTile.id || !isSolidTile(c.kind) || c.hp <= 0) continue;
      const cMaxCol = c.col + c.widthCells - 1;
      const cMaxRow = c.row + c.heightCells - 1;
      if (c.col <= maxCol && cMaxCol >= minCol && c.row <= maxRow && cMaxRow >= minRow) {
        this.board.damageTile(c, dmg, this.handleBoardEvent, false, {
          combo: this.combo,
          forceCryo: true,
        });
      }
    }
    this.spawnFloatingText(center.x, center.y - 16, '霜环', 195, 1.0);
    if (stats.hasBlizzardPrism && this.pursuitCount < 8) {
      const next = this.findNearestSolidTile(center.x, center.y, new Set([originTile.id]));
      if (next) {
        this.pursuitCount++;
        const to = tileCenter(next);
        const ang = Math.atan2(to.y - center.y, to.x - center.x);
        const spd = BASE_BALL_SPEED * stats.speedMultiplier;
        this.spawnPhantomBall(center.x, center.y, Math.cos(ang) * spd, Math.sin(ang) * spd, dmg, 195, 0, 1);
      }
    }
  }

  private tryTriggerCircuitPayload(
    triggerRoleId: PerkId,
    tile: Tile,
    baseDamage: number,
    ball: Ball | null,
    stats: ReturnType<typeof computePerkStats>,
    metaBonuses: MetaBonuses,
  ): void {
    if (this.circuitSlots[1] !== triggerRoleId) return;
    const payloadId = this.circuitSlots[2];
    if (!payloadId || this.circuitCastsThisTurn >= 14) return;
    const targetCasts = this.circuitTargetCooldown.get(tile.id) ?? 0;
    if (targetCasts >= 2) return;

    this.circuitCastsThisTurn += 1;
    this.circuitTargetCooldown.set(tile.id, targetCasts + 1);

    let potency = 1;
    if (ball?.circuitBoosted && this.circuitSlots[0] !== null) potency *= 1.25;
    if (metaBonuses.affinityPerks.includes(payloadId)) potency *= 1.12;
    if ((this.protocol?.config.hero ?? this.combatLoadout.selectedHero) === 'reef_tech') potency *= 1.2;

    const center = tileCenter(tile);
    const dmg = (mult: number) => Math.max(1, Math.round(baseDamage * mult * potency));

    switch (payloadId) {
      case 'heavy_impact':
        this.board.damageTile(tile, dmg(1.45), this.handleBoardEvent, false, {
          combo: this.combo,
          bossDamageBonus: stats.bossDamageBonus,
          empMult: stats.empBonusMult,
        });
        this.spawnFloatingText(center.x, center.y - 14, '回路震锤', 42, 0.95);
        break;
      case 'shatter_shrapnel': {
        let count = 0;
        const exclude = new Set<number>([tile.id]);
        while (count < 2) {
          const next = this.findNearestSolidTile(center.x, center.y, exclude, CELL_SIZE * 2.85);
          if (!next) break;
          exclude.add(next.id);
          count++;
          this.board.damageTile(next, dmg(0.65), this.handleBoardEvent, false, { combo: this.combo });
        }
        break;
      }
      case 'corrosion':
        this.board.damageTile(tile, dmg(0.85), this.handleBoardEvent, false, {
          combo: this.combo,
          corrosionBonus: Math.max(0.2, stats.corrosionBonusPerStack),
        });
        this.spreadCorrosionNearby(tile, 1);
        break;
      case 'plasma_burn':
        this.board.damageTile(tile, dmg(0.95), this.handleBoardEvent, false, {
          combo: this.combo,
          burnStacks: 2,
        });
        break;
      case 'cryo_lock':
        this.board.damageTile(tile, dmg(1.1), this.handleBoardEvent, false, {
          combo: this.combo,
          forceCryo: true,
        });
        break;
      case 'frost_nova':
        this.triggerFrostNova(tile, baseDamage * potency, stats);
        break;
      case 'void_implosion':
        this.board.detonateMicroFusion(tile, dmg(0.75), this.combo, this.handleBoardEvent, false);
        break;
    }
  }

  private awardRunInkCoins(): void {
    if (this.localPractice || this.runCoinsAwarded || this.protocol?.config.practice) {
      return;
    }
    if (this.defeatReason === 'manual_settle' && this.wave <= 1 && this.score <= 0 && this.runKills <= 0) {
      this.lastRunCoinsEarned = 0;
      this.lastRunParagonXp = 0;
      this.runCoinsAwarded = true;
      if (this.runReceipt) {
        this.meta.wxSettlement = this.runReceipt + ':final';
        this.persistMeta();
      }
      return;
    }
    const metaBonuses = this.getMetaBonuses();
    let earned = calculateRunInkCoins(
      this.wave,
      this.score,
      this.crisisTier,
      this.victoryAchieved,
      metaBonuses.coinMult * this.runCoinDrinkMult,
    );
    let xpEarned = Math.round(
      calculateRunParagonXp(this.wave, this.score, this.crisisTier, this.victoryAchieved) *
        this.runXpDrinkMult,
    );
    if (this.defeatReason === 'manual_settle' && this.wave === 1 && this.score < 120) {
      const ratio = Math.max(0.25, this.score / 120);
      earned = Math.max(4, Math.round(earned * ratio));
      xpEarned = Math.max(10, Math.round(xpEarned * ratio));
    }
    earned = Math.max(0,earned - this.reviveCoins);
    xpEarned = Math.max(0,xpEarned - this.reviveXp);
    this.lastRunCoinsEarned = earned;
    this.lastRunParagonXp = xpEarned;
    this.meta.inkCoins += earned;
    grantParagonXp(this.meta, xpEarned);

    const activeSeasonId = this.privateRunSeason ? this.privateWritableRunSeason() : getActiveStorageSeasonId();
    if (activeSeasonId !== null) {
      if (this.meta.journey.seasonId !== activeSeasonId) {
        this.meta.journey = createEmptyJourney(activeSeasonId);
      }
      if (!this.adRevived) this.meta.journey.runsPlayed += 1;
      this.meta.journey.maxWave = Math.max(this.meta.journey.maxWave, this.wave);
      this.meta.journey.maxCombo = Math.max(this.meta.journey.maxCombo, this.maxCombo);
      this.meta.journey.totalKills += Math.max(0,this.runKills - this.reviveKills);
      if (this.victoryAchieved && !this.assisted && !this.protocol) {
        this.meta.journey.victories += 1;
      }
    }

    this.runCoinsAwarded = true;
    if (this.runReceipt) this.meta.wxSettlement = this.runReceipt + (this.canRevive ? ':base' : ':final');
    this.persistMeta();
  }

  private triggerGameOver(): void {
    if (this.weeklyShotRun) {
      this.finishWeeklyShot(this.weeklyShotRun, 'failed', 'target-unavailable');
      return;
    }
    if (this.sixWaveRun) {
      this.finishSixWavePractice('failed', 'defense-depleted');
      return;
    }
    this.phase = 'GAME_OVER';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
    this.saveBestScore();
    this.awardRunInkCoins();
    this.emit({
      type: 'game_over',
      score: this.score,
      bestScore: this.bestScore,
      wave: this.wave,
    });
  }

  private resetReactions(): void {
    this.turnKills = 0;
    this.eliteKills = 0;
    this.stolenShield = false;
    this.hammered.clear();
    this.glassStrikeUsed = false;
    this.chaosClones = 0;
    this.shocked.clear();
    this.shattered.clear();
    this.pursuitCount = 0;
    this.circuitCastsThisTurn = 0;
    this.circuitTargetCooldown.clear();
    this.stickyMineHits.clear();
    this.stickyMineCasts.clear();
    this.voidHitCounts.clear();
    this.voidImplosionCasts.clear();
    this.frostNovaCastsThisTurn = 0;
    this.surgeFirstCastArmed = 0;
  }

  private restoreShield(amount: number): void {
    if (this.protocol?.config.levels.life === 2 || this.abyssPower === 'abyss_bargain') return;
    const before = this.coreShield;
    this.coreShield = Math.min(this.getEffectiveMaxShield(), this.coreShield + amount);
    if (this.coreShield > before) {
      this.spawnFloatingText(BOARD_WIDTH / 2, LAUNCH_Y - 40, '护盾 +' + (this.coreShield - before), 185, 1);
    }
  }

  private takeCoreDamage(amount: number, source: string, reason: NonNullable<DefeatReason>): boolean {
    if (amount <= 0) return false;
    const blocked = Math.min(this.coreShield, amount);
    this.coreShield -= blocked;
    const lost = Math.min(this.coreHealth, amount - blocked);
    this.coreHealth -= lost;
    let text = [blocked && '护盾 −' + blocked, lost && '生命 −' + lost].filter(Boolean).join('  ');
    if (blocked > 0 && this.abyssPower === 'nano_repair') {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + 35);
    } else if (!this.localPractice && blocked > 0 && this.coreShield === 0) {
      this.overdriveCharge = this.protocol?.relics.includes('破晓核心') ? 100 : Math.min(100, this.overdriveCharge + 50);
    }
    if (this.coreHealth === 0 && this.rescueReady) {
      this.coreHealth = 1;
      this.rescueReady = false;
      text = (blocked ? '护盾 −' + blocked + ' · ' : '') + '急救保留 1 生命';
    }
    this.emit({ type: 'core_damage', amount, shieldLeft: this.coreShield,
      maxShield: this.getEffectiveMaxShield(), reason: text, source, blocked, lost });
    if (this.coreHealth > 0) return false;
    this.defeatReason = reason;
    this.triggerGameOver();
    return true;
  }

  // Freeze the set of broken hosts before applying their effects. An explosion
  // cannot recursively trigger another seal or autonomously clear the next wave.
  private resolveProtocolNodes(hazards: string[]):number {
    const p = this.protocol!;
    const enemies = protocolEnemies(this.board.tiles);
    const boss = this.board.getBossTile();
    const targets = boss ? [boss,...enemies] : enemies;
    const front = enemies.slice(0,2);
    let damage = 0;
    let hacked = false;
    p.extraBalls = p.extraSides = p.extraPierce = p.weak = p.strike = 0;
    if ((p.config.levels.surge || 0) > 0 && this.volleyCasts >= 1) {
      this.overdriveCharge = Math.max(0, this.overdriveCharge - (p.config.levels.surge === 2 ? 24 : 12));
    }
    this.surgeFirstCastArmed = 0;
    for (const n of p.nodes) {
      n.broken = !enemies.some(t => t.id === n.tileId);
      if (n.broken) {
        if (p.feedback) p.feedback--;
        if (!n.revenge && p.relics.includes('余烬回收')) {
          protocolIncome(p,8);
          if (p.relics.includes('时间锚点')) this.overdriveCharge = Math.min(100, this.overdriveCharge + 8);
        }
      }
    }
    const nearZone = (n: typeof p.nodes[number], t: Tile, radius = 2): boolean => {
      const dc = Math.max(n.col - (t.col + t.widthCells - 1), t.col - n.col);
      const dr = Math.max(n.row - (t.row + t.heightCells - 1), t.row - n.row);
      return Math.max(dc, dr) <= radius;
    };
    const crossZone = (n: typeof p.nodes[number], t: Tile): boolean =>
      (n.col >= t.col - 1 && n.col <= t.col + t.widthCells) ||
      (n.row >= t.row - 1 && n.row <= t.row + t.heightCells);
    for (const n of p.nodes) {
      let friendly = n.friendly;
      if (n.broken !== friendly) {
        if (!friendly && !hacked && !n.revenge && p.relics.includes('反向工程')) {
          hacked = true;
          friendly = true;
          if (p.relics.includes('破印长矛')) {
            this.overdriveCharge = Math.min(100, this.overdriveCharge + 15);
            protocolIncome(p, 6);
          }
        } else continue;
      }
      const centerX = GRID_OFFSET_X + (n.col + .5) * CELL_SIZE;
      const centerY = GRID_OFFSET_Y + (n.row + .5) * CELL_SIZE;
      if (!friendly && p.insulated) {
        p.insulated = false;
        this.spawnFloatingText(centerX,centerY,'绝缘',177,1);
        continue;
      }
      const def = TRAPS[n.id]!;
      this.spawnFloatingText(centerX,centerY,def.name, friendly ? 177 : 345,.85);
      if (friendly) {
        switch (n.id) {
          case 'hole': p.extraBalls += 3; break;
          case 'volt': for (const t of targets) if (crossZone(n, t)) t.shieldHp = Math.max(0,(t.shieldHp||0)-2); break;
          case 'prism': p.extraPierce++; break;
          case 'lava': for (const t of targets) if (nearZone(n, t, 2)) t.burnStacks = Math.min(5,(t.burnStacks||0)+2); break;
          case 'frost': for (const t of enemies) if (crossZone(n, t)) {t.cryoFrozen = true; t.regenRate = 0;} break;
          case 'bomb': for (const t of targets) if (t.hp > 0 && nearZone(n, t, 2)) {
            const blastCap = Math.round(24 + this.wave * 9);
            const blast = Math.min(Math.ceil(t.hp * .22), blastCap);
            this.board.damageTile(t,blast,this.handleBoardEvent,false,{combo:this.combo});
          } break;
          case 'mirror': p.extraSides += 2; break;
          case 'magnet': p.strike |= 2; break;
          case 'drain': this.overdriveCharge = Math.min(100,this.overdriveCharge+35); break;
          case 'gate': p.strike |= 1; break;
          case 'ward': this.restoreShield(1); break;
          case 'time':
            if (this.bossTurnsLeft !== null) this.bossTurnsLeft++;
            else for (const t of enemies) if (nearZone(n, t, 2)) t.cryoFrozen = true;
            break;
        }
      } else {
        switch (n.id) {
          case 'hole': p.extraBalls -= 2; break;
          case 'volt': for (const t of front) t.shieldHp = t.maxShieldHp = Math.max(1,t.shieldHp||0); break;
          case 'prism': p.weak = 1; break;
          case 'lava': case 'bomb': damage++; hazards.push(def.name+' −1'); break;
          case 'frost': p.extraBalls--; this.overdriveCharge = Math.max(0,this.overdriveCharge-15); break;
          case 'mirror': for (const t of front) t.regenRate = .2; break;
          case 'magnet': p.extraPierce--; break;
          case 'drain': this.overdriveCharge = Math.max(0,this.overdriveCharge-35); break;
          case 'gate': for (const t of front) t.fastStep = true; break;
          case 'ward': {
            const target = boss ?? enemies.find(t=>t.isElite) ?? enemies[0];
            if (target) target.shieldHp = target.maxShieldHp = Math.min(4,(target.shieldHp||0)+1);
            break;
          }
          case 'time':
            if (this.bossTurnsLeft !== null) this.bossTurnsLeft = Math.max(0,this.bossTurnsLeft-1);
            else if (front[0]) front[0].fastStep = true;
            break;
        }
      }
    }
    if (boss && this.wave === 10 && enemies.length) {
      boss.hp = Math.min(boss.maxHp, boss.hp + Math.ceil(boss.maxHp*.02*Math.min(3,enemies.length)));
    }
    if (p.feedback) hazards.push('超载反噬 −'+p.feedback);
    damage += p.feedback;
    p.feedback = 0;
    return damage;
  }

  // Resolve against this volley, before row advance can remove a breached host.
  private settleOath(casts: number): number {
    const p=this.protocol;
    const oath=OATHS[this.wave];
    if (!p || p.route!=='oath' || !oath) return 0;
    p.route='';
    const cleared=protocolEnemies(this.board.tiles).length===0;
    const removed=(friendly:boolean) => p.nodes.some(n=>n.friendly===friendly && n.broken);
    const success=this.wave===2 ? cleared || this.turnKills>=2
      : this.wave===8 ? cleared || (removed(true) && removed(false))
      : this.wave===12 ? casts===0 && (cleared || this.turnKills>=3)
      : p.nodes.every(n=>n.friendly || n.broken);
    p.oathResult={wave:this.wave, success, text:oath.name+(success?'达成 · '+oath.reward:'失约 · 受到 1 点伤害')};
    if (!success) return 1;
    (p.oathsWon ??= []).push(this.wave);
    if (this.wave===2) this.totalBalls+=3;
    if (this.wave===8) p.bonuses.bonusPierce++;
    if (this.wave===12) p.bonuses.overdriveChargeMult*=1.35;
    return 0;
  }

  private advanceSixWavePractice(): void {
    const practice = this.sixWaveRun!;
    this.wave++;
    const authored = SIX_WAVE_PRACTICE_WAVES[this.wave - 1]!;
    const target = this.board.addSixWavePracticeTiles(this.wave, authored.tiles);
    if (authored.boss && !target) {
      this.finishSixWavePractice('failed', 'target-unavailable');
      return;
    }
    if (target) practice.target = target;
    this.phase = 'AIMING';
    this.cancelAim();
  }

  private finishSixWavePractice(
    outcome: SixWavePracticeOutcome, reason: SixWavePracticeFailure | null = null,
  ): void {
    const practice = this.sixWaveRun!;
    if (practice.outcome) return;
    practice.outcome = outcome;
    practice.failureReason = reason;
    practice.choices = [];
    this.stopLocalPracticePlayback();
  }

  private finishWeeklyShot(
    run: WeeklyShotRun, outcome: WeeklyShotOutcome, reason: WeeklyShotFailure | null = null,
  ): void {
    if (run.outcome) return;
    run.outcome = outcome;
    run.failureReason = reason;
    this.stopLocalPracticePlayback();
  }

  private stopLocalPracticePlayback(): void {
    this.phase = 'GAME_OVER';
    this.cancelAim();
    this.endVolleyClock();
    this.launchQueue = [];
    this.launchQueueIndex = this.spawnAccumulator = 0;
    this.nextLaunchX = null;
    this.pendingBallsGained = 0;
    this.ballPool.resetAll(b => { b.active = false; });
    this.laserPool.resetAll(l => { l.active = false; });
  }

  private finishSixWavePracticeTurn(): void {
    const practice = this.sixWaveRun!;
    const outcome = this.board.advanceRoguelikeTurn(this.handleBoardEvent);
    practice.breaches += outcome.breachedCount;
    const incoming = outcome.shieldDamage + outcome.chargedDamage;
    if (this.takeCoreDamage(incoming, '突破 −' + incoming, 'health_depleted')) return;
    this.resetReactions();

    if (this.wave === SIX_WAVE_TOTAL) {
      if (practice.target && practice.target.hp <= 0) {
        this.finishSixWavePractice('cleared');
        this.emit({ type: 'wave_clear', wave: this.wave });
      } else if (practice.bossTurnsUsed >= SIX_WAVE_BOSS_TURNS ||
          !practice.target || !this.board.tiles.includes(practice.target)) {
        this.finishSixWavePractice('failed', 'boss-remaining');
      } else {
        this.phase = 'AIMING';
      }
      return;
    }

    const completed = this.wave;
    if (completed === 2 || completed === 4) {
      practice.choices = SIX_WAVE_PRACTICE_RULES[completed];
      this.phase = 'PRACTICE_SELECT';
    } else {
      this.advanceSixWavePractice();
    }
    this.emit({ type: 'wave_clear', wave: completed });
  }

  private finishWeeklyShotTurn(run: WeeklyShotRun): void {
    this.resetReactions();
    if (run.target && run.target.hp <= 0) {
      this.finishWeeklyShot(run, 'cleared');
    } else if (!run.target || !this.board.tiles.includes(run.target)) {
      this.finishWeeklyShot(run, 'failed', 'target-unavailable');
    } else if (run.shotsUsed >= run.puzzle.shotLimit) {
      this.finishWeeklyShot(run, 'failed', 'shots-exhausted');
    } else {
      // No marching rows or wave rewards: keep real damage and the first return.
      this.phase = 'AIMING';
    }
  }

  private finishTurn(): void {
    // A late tap without another physical contact must not consume a full meter.
    if (this.protocol && this.pendingImpact > 0) {
      this.overdriveCharge = 100;
      const cost = this.volleyCasts > 1 ? this.protocol.config.levels.surge ?? 0
        : this.protocol.relics.includes('烈火引信') ? (this.protocol.relics.includes('超导回路') ? 1 : 2) : 0;
      this.protocol.feedback = Math.max(0,this.protocol.feedback - cost);
      // The button was used even if refunded, so the silent oath still records it.
    }
    this.lastMainHit = null;
    const casts=this.volleyCasts;
    this.endVolleyClock();
    this.pendingImpact = 0;
    this.volleyBoost = 0;
    this.volleyCasts = 0;
    this.overdriveCritBonusThisTurn = 0;
    this.overdrivePhantomSplitThisTurn = false;

    if (this.pendingBallsGained > 0) {
      this.totalBalls += this.pendingBallsGained;
      this.pendingBallsGained = 0;
    }

    if (this.nextLaunchX !== null) {
      this.launchX = this.nextLaunchX;
      this.nextLaunchX = null;
    }

    this.board.tiles = this.board.tiles.filter((tile) => {
      const isConsumableGizmo =
        tile.kind === 'laser_h' ||
        tile.kind === 'laser_v' ||
        tile.kind === 'laser_cross' ||
        tile.kind === 'splitter';
      if (isConsumableGizmo && tile.triggeredThisTurn) {
        return false;
      }
      tile.triggeredThisTurn = false;
      return true;
    });

    if (this.weeklyShotRun) {
      this.finishWeeklyShotTurn(this.weeklyShotRun);
      return;
    }
    if (this.sixWaveRun) {
      this.finishSixWavePracticeTurn();
      return;
    }
    if (this.mode === 'zen') {
      this.board.advanceRows('zen', this.handleBoardEvent);
      const clearedWave = this.wave;
      this.wave += 1;
      this.board.spawnWave(this.wave, 'zen', this.totalBalls);
      this.saveBestScore();
      this.emit({ type: 'wave_clear', wave: clearedWave });
      this.phase = 'AIMING';
      return;
    }

    // --- Roguelike Turn Resolution ---
    const stats = computePerkStats(this.perks, this.weaponRemodels);
    const wasBossTurn = this.bossTurnsLeft !== null;

    // 1. Advance rows (includes Plasma Burn end-of-turn ticks, Regen, Boss Aura, Blitz 2-step)
    const hazards:string[]=[];
    const protocolDamage = this.protocol ? this.resolveProtocolNodes(hazards) : 0;
    const oathDamage = this.protocol ? this.settleOath(casts) : 0;
    const outcome = this.board.advanceRoguelikeTurn(
      this.handleBoardEvent,
      this.wave >= 10 && this.board.hasBoss(),
      stats.hasFusionInferno,
      this.protocol?.config.levels.line ?? 0,
      !!this.protocol,
    );

    const bossStillAlive = this.board.hasBoss();

    // Resolve all incoming damage together. A kill reward cannot cancel a lethal breach.
    const sources: string[] = [];
    const ordinary = outcome.breachedCount - outcome.eliteBreaches - Number(outcome.bossBreached);
    if (ordinary) sources.push('普通突破 −' + ordinary);
    if (outcome.eliteBreaches) sources.push('精英突破 −' + outcome.eliteBreaches * 2);
    if (outcome.furyDamage) sources.push('狂怒 −' + outcome.furyDamage);
    if (outcome.bossBreached) sources.push('首领撞击 −4');
    if (outcome.chargedDamage) sources.push('闪电蓄力 −' + outcome.chargedDamage);
    if (protocolDamage) sources.push(...hazards);
    if (oathDamage) sources.push('失约 −1');
    let incoming = outcome.shieldDamage + outcome.chargedDamage + protocolDamage + oathDamage;
    // A real hit already paid the penalty. Devices left behind never count as enemies.
    if (this.trial && !wasBossTurn && incoming === 0 && this.trialProgress < this.trial.target &&
        this.board.tiles.some(t => t.kind !== 'bomb' && isSolidTile(t.kind) && t.hp > 0)) {
      sources.push('试炼失败 −1');
      incoming++;
    }
    if (this.curseTurns) {
      this.curseTurns = bossStillAlive && !this.board.getBossTile()?.bossPhaseTriggered ? this.curseTurns - 1 : 0;
    }
    let reason: NonNullable<DefeatReason> = outcome.bossBreached ? 'boss_breach' : 'health_depleted';
    if (wasBossTurn && bossStillAlive) {
      this.bossTurnsLeft = Math.max(0, (this.bossTurnsLeft ?? 1) - 1);
      if (this.bossTurnsLeft === 0 && !outcome.bossBreached) {
        sources.push('首领狂暴 −' + this.enrageDamage);
        incoming += this.enrageDamage++;
        reason = 'boss_enrage';
      }
    }
    const capLoop = Boolean(this.protocol?.relics.includes('应急电容') && this.protocol?.relics.includes('破晓核心'));
    const capCost = capLoop ? 25 : 40;
    if (incoming > 0 && this.overdriveCharge >= capCost && this.protocol?.relics.includes('应急电容') &&
        this.protocol.nodes.some(n => n.broken && !n.friendly)) {
      this.overdriveCharge -= capCost;
      incoming--;
      if (capLoop && this.protocol) this.protocol.extraBalls += 2;
      sources.push(capLoop ? '电容闭环 +1' : '应急电容 +1');
      this.spawnFloatingText(BOARD_WIDTH / 2, LAUNCH_Y - 40, capLoop ? '电容闭环 抵伤+2球' : '应急电容 抵伤 1', 185, 1);
    }
    if (this.protocol) {
      const p=this.protocol;
      const history=p.history ??= [];
      const blocked=Math.min(this.coreShield,incoming);
      const health=Math.max(0,this.coreHealth-(incoming-blocked));
      const rescued=health===0 && this.rescueReady;
      history.unshift({
        turn:p.turns,wave:this.wave,kills:this.turnKills,casts,
        seals:p.nodes.filter(n=>n.broken).length,totalSeals:p.nodes.length,
        sources,shield:this.coreShield-blocked,health:rescued?1:health,rescued,
        oath:p.oathResult?.wave===this.wave ? p.oathResult.text : undefined,
      });
      if(history.length>4) history.length=4;
    }
    if (this.takeCoreDamage(incoming, sources.join(' · '), reason)) return;
    if (wasBossTurn && !bossStillAlive) {
      this.bossTurnsLeft = null;
      this.stolenShieldThisCycle = false;
      if ((this.getMetaBonuses().bossKillHealShield || this.wave <= 10) && (this.protocol?.config.levels.life || 0) === 0) {
        this.restoreShield(1);
      }
      this.rerollsLeft++;
      if (this.runDrinks.has('drink_lucky_fizz')) this.bonusPerk(false);
    }
    this.resetReactions();

    if (stats.autoOverdrivePerTurn > 0) {
      this.chargeOverdrive(stats.autoOverdrivePerTurn);
    }

    // While Boss is still alive on its Boss wave, stay on that Boss encounter turn
    if (wasBossTurn && bossStillAlive) {
      if (this.protocol) {
        this.protocol.bossTurn++;
        setupProtocolNodes(this.protocol,this.wave,this.board.tiles,this.protocolTileAllocator());
      }
      this.saveBestScore();
      this.phase = 'AIMING';
      return;
    }

    if (this.protocol) {
      this.clearProtocolWave(wasBossTurn);
      return;
    }
    const clearedWave = this.wave;
    this.wave += 1;
    this.board.spawnWave(this.wave, 'roguelite', this.totalBalls, {
      crisisTier: this.crisisTier,
      suppressFreeAddBall: stats.suppressFreeAddBall,
    });

    this.trial = planTrial(this.wave, this.board.tiles, this.totalBalls);
    if (this.board.hasBoss()) {
      if (this.wave >= 10) {
        this.lastCurse = rollBossCurse(this.lastCurse);
        this.curseTurns = Math.min(3, Math.floor(this.wave / 10));
      }
      const baseTurns = getCrisisTierConfig(this.crisisTier).bossTurns;
      this.bossTurnsLeft = Math.max(3, baseTurns - (this.wave >= 45 ? 2 : this.wave >= 25 ? 1 : 0));
      this.enrageDamage = 2;
      if (this.runDrinks.has('drink_volt_soda')) this.overdriveCharge = 100;
    } else {
      this.bossTurnsLeft = null;
    }

    this.saveBestScore();
    this.emit({ type: 'wave_clear', wave: clearedWave });
    if (this.abyssPower === 'abyss_bargain' && !wasBossTurn) this.overdriveCharge = 100;

    if (wasBossTurn && !bossStillAlive && clearedWave === 15 && !this.endlessAbyss) {
      this.victoryAchieved = true;
      const metaBonuses = this.getMetaBonuses();
      this.lastRunCoinsEarned = calculateRunInkCoins(
        this.wave,
        this.score,
        this.crisisTier,
        true,
        metaBonuses.coinMult * this.runCoinDrinkMult,
      );
      this.lastRunParagonXp = Math.round(this.runXpDrinkMult * calculateRunParagonXp(
        this.wave,
        this.score,
        this.crisisTier,
        true,
      ));
      if (this.crisisTier === 5 && !this.assisted) this.unlockProtocol();
      const nextTier = this.assisted ? this.crisisTier : Math.min(5, this.crisisTier + 1);
      if (nextTier > this.unlockedTier) {
        this.setUnlockedTier(nextTier);
        this.onProgressChange?.();
      }
      this.phase = 'VICTORY_PROMPT';
      this.emit({
        type: 'tier_victory',
        tier: this.crisisTier,
        wave: clearedWave,
        unlockedTier: this.unlockedTier,
      });
      return;
    }

    if (wasBossTurn && !bossStillAlive) {
      this.eventChoices = this.endlessAbyss ? [...ABYSS_POWERS] : rollBossEventChoices();
      this.phase = 'EVENT_SELECT';
      return;
    }

    if ((clearedWave === 3 || clearedWave === 9) && this.weaponRemodels.length < 2) {
      const rolled = rollWeaponRemodels(this.weaponRemodels, 3);
      if (rolled.length > 0) {
        this.remodelChoices = rolled;
        this.phase = 'REMODEL_SELECT';
        return;
      }
    }

    if (clearedWave % 2 === 0) {
      this.chamberTheme = rollBoonChamberTheme(this.wave, this.perks);
      this.perkChoices = rollPerkChoices(this.perks, 3, Math.random, undefined, {
        affinityPerks: new Set(this.getMetaBonuses().affinityPerks),
        chamber: this.chamberTheme,
        circuitSlots: this.circuitSlots,
      });
      if (this.perkChoices.length === 0) {
        this.overdriveCharge = 100;
        this.chamberTheme = null;
        this.phase = 'AIMING';
        return;
      }
      this.phase = 'PERK_SELECT';
      this.emit({ type: 'perk_prompt', choices: [...this.perkChoices] });
      return;
    }

    this.phase = 'AIMING';
  }

  private handleBoardEvent = (ev: GameEvent): void => {
    const stats = this.activePerkStats ?? computePerkStats(this.perks, this.weaponRemodels);

    if (ev.type === 'brick_hit') {
      if (this.protocol && this.wave === 15) {
        const boss = this.board.getBossTile();
        if (boss) {
          const stage = boss.hp <= boss.maxHp*.35 ? 2 : boss.hp <= boss.maxHp*.7 ? 1 : 0;
          if (stage > this.protocol.phase) {
            this.protocol.phase = stage;
            const center = tileCenter(boss);
            this.emit({type:'boss_phase', ...center, name:stage===2 ? '零界崩塌' : '双印重构'});
            this.spawnFloatingText(center.x, center.y, stage===2 ? '弱点暴露' : '双印重构',335,1.15);
          }
        }
      }
      this.addScore(ev.damage);
      this.chargeOverdrive(1.45, stats, ev);
      const maxHitTexts = this.fastForward ? 4 : 8;
      if (
        (ev.crit && this.hitTextsThisFrame < maxHitTexts + 4) ||
        (this.hitTextsThisFrame < maxHitTexts && (ev.damage >= 2 || this.combo % 3 === 1))
      ) {
        this.hitTextsThisFrame += 1;
        const label = ev.crit ? `⚡-${ev.damage}` : `-${ev.damage}`;
        this.spawnFloatingText(
          ev.x,
          ev.y,
          label,
          ev.crit ? 45 : ev.hue,
          ev.crit ? 1.25 : 0.95,
        );
      }
    } else if (ev.type === 'brick_destroy') {
      this.runKills += 1;
      if (this.protocol) {
        const p = this.protocol;
        for (const n of p.nodes) {
          if (!n.broken && !this.board.tiles.some(t=>t.id===n.tileId && t.hp>0)) n.broken = true;
        }
        if (ev.elite && !ev.contractElite && ev.kind !== 'boss_core') protocolIncome(p,8);
        if (p.config.levels.revenge && this.runKills % (p.config.levels.revenge === 1 ? 5 : 3) === 0) p.backlash++;
      }
      if (ev.kind !== 'bomb') {
        this.turnKills++;
        if (ev.elite) this.eliteKills++;
      }
      if (this.mode === 'roguelite') {
        this.shieldChargeKills += 1;
        const target = this.getShieldKillThreshold();
        if (this.shieldChargeKills >= target && this.wave - this.lastShieldHealWave >= 2) {
          this.shieldChargeKills = 0;
          this.lastShieldHealWave = this.wave;
          this.restoreShield(1);
        }
      }
      this.addScore(10 + this.wave * 5);
      this.chargeOverdrive(3.8, stats);
    } else if (ev.type === 'shield_break') {
      if (stats.hasTacticalBreacher && ev.fullBreak) {
        if (!this.stolenShield) {
          this.stolenShield = true;
          this.chargeOverdrive(10);
          if (!this.stolenShieldThisCycle) {
            this.stolenShieldThisCycle = true;
            this.restoreShield(1);
          }
        }
      }
      this.spawnFloatingText(
        ev.x,
        ev.y - 10,
        ev.fullBreak ? '破盾!' : '护盾-1',
        185,
        1.05,
      );
    } else if (ev.type === 'burn_tick') {
      this.addScore(ev.damage);
      this.spawnFloatingText(ev.x, ev.y - 8, `🔥-${ev.damage}`, 24, 1.0);
    } else if (ev.type === 'boss_phase') {
      // A sovereign may add a gravity well in the middle of this physics step.
      this.rebuildSpatialGrid();
      this.spawnFloatingText(ev.x, ev.y - 26, `⚠️ ${ev.name} 狂化!`, 350, 1.35);
    } else if (ev.type === 'bomb_explode') {
      this.chargeOverdrive(5, stats);
    } else if (ev.type === 'zen_shield') {
      this.spawnFloatingText(
        BOARD_WIDTH / 2,
        LAUNCH_Y - 120,
        '脉冲护盾清屏!',
        185,
        1.35,
      );
    }

    this.emit(ev);
  };

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    hue: number,
    scale: number,
    emblem?: FloatingText['emblem'],
  ): void {
    this.textPool.acquire(
      (t) => t.active,
      (t) => {
        t.active = true;
        t.x = x;
        t.y = y;
        t.vy = -40;
        t.text = text;
        t.emblem = emblem;
        t.hue = hue;
        t.scale = scale;
        t.life = 0.65;
        t.maxLife = 0.65;
      },
    );
  }

  private addScore(points: number): void {
    if (points <= 0) return;
    const scaled = Math.max(1, Math.round(points * this.scoreMultiplier));
    this.score += scaled;
    if (this.localPractice || this.assisted || this.protocol || (this.privateRunSeason && this.privateWritableRunSeason() === null)) return;
    if (this.mode === 'roguelite' && this.score > this.bestRogueliteScore) {
      this.bestRogueliteScore = this.score;
    } else if (this.mode === 'zen' && this.score > this.bestZenScore) {
      this.bestZenScore = this.score;
    }
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
  }

  private saveBestScore(): void {
    if (this.localPractice || this.assisted || this.protocol) return;
    const season = this.privateRunSeason ? this.privateWritableRunSeason() : undefined;
    if (season === null) return;
    if (this.mode === 'roguelite' && this.score > this.bestRogueliteScore) {
      this.bestRogueliteScore = this.score;
    } else if (this.mode === 'zen' && this.score > this.bestZenScore) {
      this.bestZenScore = this.score;
    }
    this.bestScore = Math.max(this.bestScore, this.bestRogueliteScore, this.bestZenScore);
    // Pin the exact key after the guard; a clock tick between checking and
    // writing must not redirect this score to a different season.
    const keys = this.getStorageKeys(season);
    writeStorage(keys.bestScore, String(this.bestScore));
    writeStorage(keys.bestRoguelite, String(this.bestRogueliteScore));
    writeStorage(keys.bestZen, String(this.bestZenScore));
  }

  // Only persist a stable decision boundary. Never overwrite the profile, unlocks,
  // record scores, callbacks or rewards with an older copy of the player's save.
  private static readonly savedFields = [
    'mode', 'phase', 'wave', 'score', 'crisisTier', 'scoreMultiplier', 'baseMaxShield',
    'coreShield', 'coreHealth', 'rescueReady', 'abyssPower', 'barrierUsed', 'enrageDamage',
    'trial', 'lastCurse', 'curseTurns', 'stolenShieldThisCycle', 'shieldChargeKills',
    'lastShieldHealWave', 'weaponRemodels', 'remodelChoices', 'circuitSlots', 'chamberTheme',
    'bossTurnsLeft', 'starterCore', 'eventChoices', 'defeatReason', 'victoryAchieved',
    'endlessAbyss', 'runDurationSec', 'rerollsLeft', 'totalBalls', 'pendingBallsGained',
    'combo', 'maxCombo', 'lastComboLaserMark', 'overdriveCharge', 'overdriveArmed',
    'pendingImpact', 'volleyCasts', 'overdriveCritBonusThisTurn', 'overdrivePhantomSplitThisTurn',
    'fastForward', 'launchX', 'perks', 'perkChoices', 'lastRunCoinsEarned',
    'lastRunParagonXp', 'runCoinsAwarded', 'runKills', 'runCoinDrinkMult', 'runXpDrinkMult',
    'cubeEchoUsedThisTurn', 'damageRemainder', 'protocol', 'assisted', 'adRerolled',
    'adRevived', 'coinsDoubled', 'reviveCoins', 'reviveXp', 'reviveKills',
  ] as const;

  saveCheckpoint(): string | null {
    if (this.localPractice) return null;
    if (this.phase === 'MENU' || this.phase === 'FIRING' || this.phase === 'GAME_OVER') return null;
    const state: Record<string, unknown> = {};
    for (const key of GameEngine.savedFields) state[key] = this[key];
    const schema = this.simulationRuleset === COMBAT_RULESET
      ? { version: 2, ruleset: COMBAT_RULESET, originRuleset: this.runOriginRuleset }
      : { version: 1 };
    return JSON.stringify({
      ...schema, state, board: this.board.checkpoint(), receipt: this.runReceipt,
      // An armed overdrive can already have destroyed targets before launch.
      turnKills:this.turnKills, eliteKills:this.eliteKills,
      drinks: [...this.runDrinks], synergies: [...this.knownSynergies],
    });
  }

  restoreCheckpoint(payload: string): boolean {
    return this.restoreRun(payload, false);
  }

  private restoreRun(payload: string, reviving: boolean): boolean {
    if (this.localPractice) return false;
    try {
      const data = JSON.parse(payload);
      const s = data?.state;
      const isV1 = data?.version === 1;
      const fixed = this.simulationRuleset === COMBAT_RULESET;
      if (!isV1 && (!fixed || data?.version !== 2 || data.ruleset !== COMBAT_RULESET ||
          (data.originRuleset !== COMBAT_RULESET && data.originRuleset !== LEGACY_COMBAT_RULESET))) {
        return false;
      }
      const originRuleset: CombatRuleset = isV1 ? LEGACY_COMBAT_RULESET : data.originRuleset;
      const receipt = typeof data?.receipt === 'string' ? data.receipt : '';
      // A process exit between paying out and removing the old checkpoint must
      // not make that checkpoint payable again. Only a live revive may rewind.
      if (receipt && (this.meta.wxSettlement === receipt + ':final' ||
          (this.meta.wxSettlement === receipt + ':base' && !s?.adRevived && !reviving))) return false;
      if (!s || !['roguelite', 'zen'].includes(s.mode) ||
          !['STARTER_SELECT', 'AIMING', 'PERK_SELECT', 'REMODEL_SELECT', 'EVENT_SELECT',
            'VICTORY_PROMPT', 'PROTOCOL_SELECT'].includes(s.phase) ||
          !Number.isInteger(s.wave) || s.wave < 1 || !Number.isFinite(s.score) ||
          !Number.isInteger(s.totalBalls) || s.totalBalls < 1 || !s.perks ||
          !Array.isArray(s.circuitSlots) || s.circuitSlots.length !== 3 ||
          !Array.isArray(data.drinks) || !Array.isArray(data.synergies) ||
          (s.protocol && ((!this.protocolUnlocked && !(WX_TRIAL && s.protocol.config?.practice)) || s.wave > 15 || !s.protocol.config ||
            protocolError(s.protocol.config) || s.protocol.heat !== protocolHeat(s.protocol.config) ||
            !Array.isArray(s.protocol.nodes) || !Array.isArray(s.protocol.choices))) ||
          (s.phase === 'PROTOCOL_SELECT' && !s.protocol?.choices.length) ||
          GameEngine.savedFields.some(k => !Object.prototype.hasOwnProperty.call(s, k)) ||
          !this.board.restoreCheckpoint(data.board, fixed ? (isV1 ? 'migrate-v1' : 'fixed') : 'legacy')) {
        return false;
      }

      const target = this as unknown as Record<string, unknown>;
      this.runOriginRuleset = originRuleset;
      this.runReceipt = receipt;
      for (const key of GameEngine.savedFields) target[key] = s[key];
      this.runDrinks = new Set(data.drinks);
      this.knownSynergies = new Set(data.synergies);
      this.ballPool.resetAll(b => { b.active = false; });
      this.laserPool.resetAll(b => { b.active = false; });
      this.textPool.resetAll(b => { b.active = false; });
      this.launchQueue = [];
      this.launchQueueIndex = this.spawnAccumulator = 0;
      this.resetVolleyClock();
      this.nextLaunchX = null;
      this.frameBonuses = this.activePerkStats = null;
      this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
      this.resetReactions();
      if (Number.isSafeInteger(data.turnKills) && data.turnKills>=0 && data.turnKills<=this.runKills) {
        this.turnKills=data.turnKills;
        if (Number.isSafeInteger(data.eliteKills) && data.eliteKills>=0 && data.eliteKills<=this.turnKills) {
          this.eliteKills=data.eliteKills;
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  private emit(ev: GameEvent): void {
    this.onEvent?.(ev);
  }
}
