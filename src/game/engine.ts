import {
  AimPreview,
  BALL_RADIUS,
  BASE_BALL_SPEED,
  BOARD_WIDTH,
  Ball,
  BossEventDef,
  BossEventId,
  CELL_SIZE,
  DefeatReason,
  FloatingText,
  GameEvent,
  GameMode,
  GamePhase,
  GameSnapshot,
  LAUNCH_Y,
  LaserBeam,
  PerkDef,
  PerkId,
  StarterCoreDef,
  StarterCoreId,
  Tile,
} from './types';
import { ObjectPool } from './pool';
import {
  CollisionHit,
  castAimRay,
  collideCircleAABB,
  collideCircleCircle,
  collideCircleTriangle,
  enforceMinVerticalVelocity,
  reflectVelocity,
  tileRect,
} from './physics';
import {
  BOSS_EVENTS,
  PERK_DEFS,
  STARTER_CORES,
  STARTER_CORE_LIST,
  computePerkStats,
  createEmptyPerks,
  getCrisisTierConfig,
  getStageInfo,
  rollPerkChoices,
  summarizeTopPerks,
} from './perks';
import { BoardManager, isSolidTile } from './board';

const BEST_SCORE_STORAGE_KEY = 'neon_burst_best_score';
const BEST_ROGUELITE_KEY = 'neon_burst_best_roguelite';
const BEST_ZEN_KEY = 'neon_burst_best_zen';
const UNLOCKED_TIER_KEY = 'neon_burst_unlocked_tier';
const MUTED_STORAGE_KEY = 'neon_burst_muted';

const LAUNCH_INTERVAL_SEC = 0.026;
const MAX_SPLITTER_CLONES_PER_TURN = 18;
const DEG_7_RAD = (7 * Math.PI) / 180;
const DEG_24_RAD = (24 * Math.PI) / 180;

interface QueuedLaunchBall {
  angle: number;
  isPhantom: boolean;
  isOverdrive: boolean;
  damage: number;
  hue: number;
  pierceLeft: number;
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
  private crisisTier = 1;
  private unlockedTier = 1;
  private scoreMultiplier = 1;
  private baseMaxShield = 3;
  private coreShield = 3;
  private bossTurnsLeft: number | null = null;
  private starterCore: StarterCoreId | null = null;
  private eventChoices: BossEventDef[] = [];
  private defeatReason: DefeatReason = null;
  private victoryAchieved = false;
  private endlessAbyss = false;
  private runDurationSec = 0;

  private totalBalls = 6;
  private pendingBallsGained = 0;
  private combo = 0;
  private maxCombo = 0;
  private overdriveCharge = 0;
  private overdriveArmed = false;
  private fastForward = false;
  private firingElapsed = 0;
  private launchX = BOARD_WIDTH / 2;
  private nextLaunchX: number | null = null;
  private perks: Record<PerkId, number> = createEmptyPerks();
  private perkChoices: PerkDef[] = [];
  private muted = false;

  private launchQueue: QueuedLaunchBall[] = [];
  private launchQueueIndex = 0;
  private spawnAccumulator = 0;
  private splitterClonesThisTurn = new Map<number, number>();
  private blackHoleSwallowedThisTurn = 0;
  private tileScratch: Tile[] = [];
  private suppressingOverdriveCharge = false;

  constructor(onEvent?: (ev: GameEvent) => void) {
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

    this.bestScore = this.readStoredInt(BEST_SCORE_STORAGE_KEY, 0);
    this.bestRogueliteScore = this.readStoredInt(BEST_ROGUELITE_KEY, this.bestScore);
    this.bestZenScore = this.readStoredInt(BEST_ZEN_KEY, 0);
    this.bestScore = Math.max(this.bestScore, this.bestRogueliteScore, this.bestZenScore);

    const storedTier = this.readStoredInt(UNLOCKED_TIER_KEY, 1);
    this.unlockedTier = Math.max(1, Math.min(5, storedTier));

    const storedMuted = readStorage(MUTED_STORAGE_KEY);
    if (storedMuted === 'true') {
      this.muted = true;
    }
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

  setUnlockedTier(tier: number): void {
    const clamped = Math.max(1, Math.min(5, Math.floor(tier || 1)));
    if (clamped > this.unlockedTier) {
      this.unlockedTier = clamped;
      writeStorage(UNLOCKED_TIER_KEY, String(this.unlockedTier));
    }
  }

  syncCloudBestScores(bestRoguelite?: number, bestZen?: number): void {
    if (typeof bestRoguelite === 'number' && Number.isFinite(bestRoguelite)) {
      this.bestRogueliteScore = Math.max(this.bestRogueliteScore, Math.floor(bestRoguelite));
      writeStorage(BEST_ROGUELITE_KEY, String(this.bestRogueliteScore));
    }
    if (typeof bestZen === 'number' && Number.isFinite(bestZen)) {
      this.bestZenScore = Math.max(this.bestZenScore, Math.floor(bestZen));
      writeStorage(BEST_ZEN_KEY, String(this.bestZenScore));
    }
    this.bestScore = Math.max(this.bestScore, this.bestRogueliteScore, this.bestZenScore);
    writeStorage(BEST_SCORE_STORAGE_KEY, String(this.bestScore));
  }

  startGame(mode: GameMode, options?: StartGameOptions): void {
    this.mode = mode;
    this.wave = 1;
    this.score = 0;
    this.totalBalls = mode === 'zen' ? 30 : 6;
    this.pendingBallsGained = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.overdriveCharge = 0;
    this.overdriveArmed = false;
    this.fastForward = false;
    this.firingElapsed = 0;
    this.launchX = BOARD_WIDTH / 2;
    this.nextLaunchX = null;
    this.perks = createEmptyPerks();
    this.perkChoices = [];
    this.eventChoices = [];
    this.starterCore = null;
    this.defeatReason = null;
    this.victoryAchieved = false;
    this.endlessAbyss = false;
    this.runDurationSec = 0;
    this.bossTurnsLeft = null;
    this.launchQueue = [];
    this.launchQueueIndex = 0;
    this.spawnAccumulator = 0;
    this.splitterClonesThisTurn.clear();
    this.blackHoleSwallowedThisTurn = 0;
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };

    if (mode === 'roguelite') {
      const requestedTier = options?.crisisTier ?? this.crisisTier;
      this.crisisTier = Math.max(1, Math.min(this.unlockedTier, Math.floor(requestedTier)));
      const tierCfg = getCrisisTierConfig(this.crisisTier);
      this.baseMaxShield = tierCfg.startShield;
      this.coreShield = tierCfg.startShield;
      this.scoreMultiplier = tierCfg.scoreMult;
      this.phase = options?.promptStarter ? 'STARTER_SELECT' : 'AIMING';
    } else {
      this.crisisTier = 1;
      this.baseMaxShield = 3;
      this.coreShield = 3;
      this.scoreMultiplier = 1.0;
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

    this.board.reset();
    this.board.spawnWave(1, mode, this.totalBalls, { crisisTier: this.crisisTier });
  }

  selectStarterCore(coreId: StarterCoreId): void {
    if (this.phase !== 'STARTER_SELECT') {
      return;
    }
    const def = STARTER_CORES[coreId];
    if (!def) {
      return;
    }

    this.starterCore = coreId;
    this.totalBalls = 6 + def.bonusBalls;
    this.perks = createEmptyPerks();
    for (const [perkId, stacks] of Object.entries(def.startingPerks)) {
      if (stacks && stacks > 0) {
        this.perks[perkId as PerkId] = stacks;
      }
    }

    this.board.reset();
    this.board.spawnWave(1, this.mode, this.totalBalls, { crisisTier: this.crisisTier });
    this.phase = 'AIMING';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  selectBossEvent(eventId: BossEventId): void {
    if (this.phase !== 'EVENT_SELECT') {
      return;
    }
    const maxShield = this.getEffectiveMaxShield();

    if (eventId === 'nano_repair') {
      const before = this.coreShield;
      this.coreShield = Math.min(maxShield, this.coreShield + 2);
      if (this.coreShield === before || before + 2 > maxShield) {
        this.overdriveCharge = Math.min(100, this.overdriveCharge + 30);
      }
    } else if (eventId === 'core_expand') {
      this.totalBalls += 5;
      const heavyMax = PERK_DEFS.heavy_impact.maxStacks;
      this.perks.heavy_impact = Math.min(heavyMax, (this.perks.heavy_impact ?? 0) + 1);
    } else if (eventId === 'abyss_bargain') {
      if (this.coreShield > 1) {
        this.coreShield -= 1;
      }
      const rolled = rollPerkChoices(this.perks, 1);
      if (rolled[0]) {
        const p = rolled[0];
        this.perks[p.id] = Math.min(p.maxStacks, (this.perks[p.id] ?? 0) + 1);
      }
      this.overdriveCharge = 100;
    }

    this.coreShield = Math.min(this.coreShield, this.getEffectiveMaxShield());
    this.eventChoices = [];
    this.phase = 'AIMING';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  continueEndlessAbyss(): void {
    if (this.phase !== 'VICTORY_PROMPT') {
      return;
    }
    this.endlessAbyss = true;
    this.phase = 'AIMING';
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

  returnToMenu(): void {
    this.saveBestScore();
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
    if (this.phase !== 'AIMING') {
      return;
    }
    this.aimPreview = castAimRay(
      this.launchX,
      LAUNCH_Y,
      x,
      y,
      this.board.tiles,
    );
  }

  cancelAim(): void {
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  launchAim(): boolean {
    if (this.phase !== 'AIMING' || !this.aimPreview.valid) {
      return false;
    }

    const stats = computePerkStats(this.perks);
    const isOd = this.overdriveArmed;
    this.overdriveArmed = false;

    const baseDamage = (1 + stats.baseDamageBonus) * stats.damageMultiplier;
    const primaryDamage = isOd
      ? Math.max(baseDamage + 1, Math.round(baseDamage * stats.overdriveDamageMult))
      : baseDamage;
    const primaryHue = isOd ? 45 : 185;
    const baseAngle = this.aimPreview.angle;

    const mainCount = Math.max(1, Math.round(this.totalBalls * stats.ballCountMultiplier));
    const jitterAngle = (): number =>
      stats.jitterRad > 0
        ? clampLaunchAngle(baseAngle + (Math.random() * 2 - 1) * stats.jitterRad)
        : baseAngle;

    this.launchQueue = [];
    this.launchQueue.push({
      angle: jitterAngle(),
      isPhantom: false,
      isOverdrive: isOd,
      damage: primaryDamage,
      hue: primaryHue,
      pierceLeft: stats.pierceCount,
    });

    for (let i = 0; i < stats.twinSideBalls; i++) {
      const sign = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      const sideAngle = clampLaunchAngle(baseAngle + sign * (DEG_7_RAD + tier * 0.03));
      this.launchQueue.push({
        angle: sideAngle,
        isPhantom: false,
        isOverdrive: isOd,
        damage: primaryDamage,
        hue: isOd ? 45 : 320,
        pierceLeft: stats.pierceCount,
      });
    }

    for (let i = 1; i < mainCount; i++) {
      this.launchQueue.push({
        angle: jitterAngle(),
        isPhantom: false,
        isOverdrive: isOd,
        damage: primaryDamage,
        hue: primaryHue,
        pierceLeft: stats.pierceCount,
      });
    }

    this.launchQueueIndex = 0;
    this.spawnAccumulator = LAUNCH_INTERVAL_SEC;
    this.firingElapsed = 0;
    this.combo = 0;
    this.nextLaunchX = null;
    this.pendingBallsGained = 0;
    this.splitterClonesThisTurn.clear();
    this.blackHoleSwallowedThisTurn = 0;

    for (const tile of this.board.tiles) {
      tile.triggeredThisTurn = false;
    }

    this.phase = 'FIRING';
    this.aimPreview = { valid: false, angle: baseAngle, points: [] };
    return true;
  }

  update(dtSeconds: number): void {
    const dt = Math.min(Math.max(dtSeconds, 0), 0.05);

    if (
      this.phase === 'AIMING' ||
      this.phase === 'FIRING' ||
      this.phase === 'PERK_SELECT' ||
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

    const stats = computePerkStats(this.perks);
    const effectiveDt = dt * (this.fastForward ? 2.5 : 1);
    this.firingElapsed += effectiveDt;

    this.spawnAccumulator += effectiveDt;
    let frameSpawnOffset = 0;
    while (
      this.launchQueueIndex < this.launchQueue.length &&
      this.spawnAccumulator >= LAUNCH_INTERVAL_SEC
    ) {
      this.spawnAccumulator -= LAUNCH_INTERVAL_SEC;
      const spec = this.launchQueue[this.launchQueueIndex]!;
      this.launchQueueIndex++;
      this.spawnBallFromQueue(spec, frameSpawnOffset);
      frameSpawnOffset += 0.008;
    }

    const maxTravel = effectiveDt * BASE_BALL_SPEED * 1.45;
    const substeps = Math.max(4, Math.ceil(maxTravel / 8));
    const subDt = effectiveDt / substeps;

    for (let step = 0; step < substeps; step++) {
      this.stepPhysics(
        subDt,
        stats.echoChance,
        stats.critChance,
        stats.shrapnelCount,
        stats.empBonusMult,
        stats.corrosionBonusPerStack,
        stats.hasCryoLock,
        stats.suppressFreeAddBall,
      );
    }

    for (const ball of this.ballPool.items) {
      if (!ball.active) continue;
      this.recordTrail(ball);
    }

    const activeBalls = this.ballPool.countActive((b) => b.active);
    const pendingBalls = this.launchQueue.length - this.launchQueueIndex;
    if (activeBalls === 0 && pendingBalls === 0) {
      this.finishTurn();
    }
  }

  toggleFastForward(): void {
    this.fastForward = !this.fastForward;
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

  activateOverdrive(): boolean {
    if (
      (this.phase !== 'AIMING' && this.phase !== 'FIRING') ||
      this.overdriveCharge < 100
    ) {
      return false;
    }

    const stats = computePerkStats(this.perks);
    this.overdriveCharge = 0;

    const waveDmg = Math.max(
      4,
      Math.round((4 + this.wave * 1.5) * stats.overdriveDamageMult * stats.damageMultiplier),
    );
    this.suppressingOverdriveCharge = true;
    try {
      this.board.triggerOverdriveWave(waveDmg, this.handleBoardEvent);
    } finally {
      this.suppressingOverdriveCharge = false;
    }

    this.spawnFloatingText(
      BOARD_WIDTH / 2,
      LAUNCH_Y - 80,
      '霓虹超载!',
      45,
      1.35,
    );

    if (this.phase === 'AIMING') {
      this.overdriveArmed = true;
    } else if (this.phase === 'FIRING') {
      for (const ball of this.ballPool.items) {
        if (ball.active && !ball.isPhantom && !ball.isOverdrive) {
          ball.isOverdrive = true;
          ball.damage = Math.max(
            ball.damage + 1,
            Math.round(ball.damage * stats.overdriveDamageMult),
          );
          ball.hue = 45;
        }
      }
      for (let i = this.launchQueueIndex; i < this.launchQueue.length; i++) {
        const queued = this.launchQueue[i]!;
        if (!queued.isPhantom && !queued.isOverdrive) {
          queued.isOverdrive = true;
          queued.damage = Math.max(
            queued.damage + 1,
            Math.round(queued.damage * stats.overdriveDamageMult),
          );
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
    const def = PERK_DEFS[perkId];
    if (!def) {
      return;
    }

    this.perks[perkId] = Math.min(def.maxStacks, (this.perks[perkId] ?? 0) + 1);
    this.coreShield = Math.min(this.coreShield, this.getEffectiveMaxShield());
    this.perkChoices = [];
    this.phase = 'AIMING';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    writeStorage(MUTED_STORAGE_KEY, muted ? 'true' : 'false');
  }

  getEffectiveMaxShield(): number {
    const stats = computePerkStats(this.perks);
    return Math.max(1, this.baseMaxShield - stats.shieldCapPenalty);
  }

  getSnapshot(): GameSnapshot {
    const stage = getStageInfo(this.wave);
    const activeModeBest =
      this.mode === 'roguelite' ? this.bestRogueliteScore : this.bestZenScore;

    return {
      mode: this.mode,
      phase: this.phase,
      wave: this.wave,
      score: this.score,
      bestScore: Math.max(activeModeBest, this.score),
      bestRogueliteScore: this.bestRogueliteScore,
      bestZenScore: this.bestZenScore,
      totalBalls: this.totalBalls,
      ballsInFlight: this.ballPool.countActive((b) => b.active),
      ballsPendingLaunch: Math.max(
        0,
        this.launchQueue.length - this.launchQueueIndex,
      ),
      combo: this.combo,
      maxCombo: this.maxCombo,
      overdriveCharge: this.overdriveCharge,
      overdriveReady: this.overdriveCharge >= 100,
      overdriveArmed: this.overdriveArmed,
      fastForward: this.fastForward,
      firingElapsed: this.firingElapsed,
      launchX: this.launchX,
      dangerWarning: this.board.hasDangerWarning(),
      perks: { ...this.perks },
      perkChoices: [...this.perkChoices],
      muted: this.muted,
      crisisTier: this.crisisTier,
      unlockedTier: this.unlockedTier,
      scoreMultiplier: this.scoreMultiplier,
      stageChapter: stage.chapter,
      stageName: stage.name,
      coreShield: this.coreShield,
      maxCoreShield: this.getEffectiveMaxShield(),
      bossTurnsLeft: this.bossTurnsLeft,
      bossHpRatio: this.board.getBossHpRatio(),
      starterCore: this.starterCore,
      starterChoices: this.phase === 'STARTER_SELECT' ? [...STARTER_CORE_LIST] : [],
      eventChoices: [...this.eventChoices],
      defeatReason: this.defeatReason,
      victoryAchieved: this.victoryAchieved,
      endlessAbyss: this.endlessAbyss,
      runDurationSec: Math.round(this.runDurationSec),
      topPerksSummary: summarizeTopPerks(this.perks, 3),
    };
  }

  private spawnBallFromQueue(spec: QueuedLaunchBall, leadSeconds: number): void {
    this.ballPool.acquire(
      (b) => b.active,
      (b) => {
        const vx = Math.cos(spec.angle) * BASE_BALL_SPEED;
        const vy = Math.sin(spec.angle) * BASE_BALL_SPEED;
        b.active = true;
        b.x = this.launchX + vx * leadSeconds;
        b.y = LAUNCH_Y + vy * leadSeconds;
        b.vx = vx;
        b.vy = vy;
        b.radius = BALL_RADIUS;
        b.damage = spec.damage;
        b.isPhantom = spec.isPhantom;
        b.isOverdrive = spec.isOverdrive;
        b.pierceLeft = spec.pierceLeft;
        b.echoed = false;
        b.hue = spec.hue;
        b.trailCount = 1;
        b.trailX[0] = b.x;
        b.trailY[0] = b.y;
        b.horizontalBounces = 0;
        b.lastSplitterId = 0;
      },
    );
  }

  private spawnPhantomBall(
    x: number,
    y: number,
    vx: number,
    vy: number,
    damage: number,
    hue: number,
    lastSplitterId = 0,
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
        b.pierceLeft = 0;
        b.echoed = false;
        b.hue = hue;
        b.trailCount = 1;
        b.trailX[0] = x;
        b.trailY[0] = y;
        b.horizontalBounces = 0;
        b.lastSplitterId = lastSplitterId;
      },
    );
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

  private stepPhysics(
    subDt: number,
    echoChance: number,
    critChance: number,
    shrapnelCount: number,
    empMult: number,
    corrosionBonus: number,
    hasCryoLock: boolean,
    suppressFreeAddBall: boolean,
  ): void {
    for (const ball of this.ballPool.items) {
      if (!ball.active) continue;

      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      const r = ball.radius;
      if (ball.x <= r) {
        ball.x = r;
        ball.vx = Math.abs(ball.vx);
        this.handleHorizontalLock(ball);
      } else if (ball.x >= BOARD_WIDTH - r) {
        ball.x = BOARD_WIDTH - r;
        ball.vx = -Math.abs(ball.vx);
        this.handleHorizontalLock(ball);
      }

      if (ball.y <= r) {
        ball.y = r;
        ball.vy = Math.abs(ball.vy);
      }

      if (ball.y >= LAUNCH_Y && ball.vy > 0) {
        if (!ball.echoed && echoChance > 0 && Math.random() < echoChance) {
          ball.y = LAUNCH_Y - 1;
          ball.echoed = true;
          ball.vy = -Math.abs(ball.vy);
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

      this.resolveBallTileCollisions(
        ball,
        critChance,
        shrapnelCount,
        empMult,
        corrosionBonus,
        hasCryoLock,
        suppressFreeAddBall,
      );
    }
  }

  private resolveBallTileCollisions(
    ball: Ball,
    critChance: number,
    shrapnelCount: number,
    empMult: number,
    corrosionBonus: number,
    hasCryoLock: boolean,
    suppressFreeAddBall: boolean,
  ): void {
    this.tileScratch.length = 0;
    for (let i = 0; i < this.board.tiles.length; i++) {
      this.tileScratch.push(this.board.tiles[i]!);
    }

    let bestReflectTile: Tile | null = null;
    let bestReflectHit: CollisionHit | null = null;

    for (let i = 0; i < this.tileScratch.length; i++) {
      const tile = this.tileScratch[i]!;
      if (!this.board.tiles.includes(tile)) continue;

      if (isSolidTile(tile.kind)) {
        if (tile.hp <= 0) continue;
        const rect = tileRect(tile);
        const hit =
          tile.kind === 'tri_tl' ||
          tile.kind === 'tri_tr' ||
          tile.kind === 'tri_bl' ||
          tile.kind === 'tri_br'
            ? collideCircleTriangle(
                ball.x,
                ball.y,
                ball.radius,
                rect.x,
                rect.y,
                rect.w,
                tile.kind,
              )
            : collideCircleAABB(
                ball.x,
                ball.y,
                ball.radius,
                rect.x,
                rect.y,
                rect.w,
                rect.h,
              );

        if (
          hit.collided &&
          (bestReflectHit === null || hit.penetration > bestReflectHit.penetration)
        ) {
          bestReflectHit = hit;
          bestReflectTile = tile;
        }
        continue;
      }

      const center = tileCenter(tile);
      if (tile.kind === 'bumper') {
        const hit = collideCircleCircle(
          ball.x,
          ball.y,
          ball.radius,
          center.x,
          center.y,
          CELL_SIZE * 0.34,
        );
        if (
          hit.collided &&
          (bestReflectHit === null || hit.penetration > bestReflectHit.penetration)
        ) {
          bestReflectHit = hit;
          bestReflectTile = tile;
        }
        continue;
      }

      if (tile.kind === 'black_hole') {
        const holeHit = collideCircleCircle(
          ball.x,
          ball.y,
          ball.radius,
          center.x,
          center.y,
          CELL_SIZE * 0.28,
        );
        if (!holeHit.collided) continue;

        const maxPrimarySwallows = Math.max(1, Math.floor(this.totalBalls * 0.35));
        if (ball.isPhantom || this.blackHoleSwallowedThisTurn < maxPrimarySwallows) {
          if (!ball.isPhantom) {
            this.blackHoleSwallowedThisTurn += 1;
          }
          ball.active = false;
          tile.hitFlash = 0.85;
          tile.squash = 0.22;
          this.emit({
            type: 'black_hole_swallow',
            x: center.x,
            y: center.y,
          });
          return;
        }
        continue;
      }

      const gizmoHit = collideCircleCircle(
        ball.x,
        ball.y,
        ball.radius,
        center.x,
        center.y,
        CELL_SIZE * 0.35,
      );
      if (!gizmoHit.collided) continue;

      if (tile.kind === 'add_ball') {
        if (!tile.triggeredThisTurn) {
          tile.triggeredThisTurn = true;
          this.totalBalls += tile.value;
          const idx = this.board.tiles.indexOf(tile);
          if (idx >= 0) {
            this.board.tiles.splice(idx, 1);
          }

          const bonusAngle = clampLaunchAngle(
            -Math.PI / 2 + (Math.random() - 0.5) * 0.6,
          );
          this.spawnPhantomBall(
            center.x,
            center.y,
            Math.cos(bonusAngle) * BASE_BALL_SPEED,
            Math.sin(bonusAngle) * BASE_BALL_SPEED,
            ball.damage,
            135,
          );

          this.spawnFloatingText(
            center.x,
            center.y,
            `+${tile.value}`,
            135,
            1.2,
          );
          this.emit({
            type: 'pickup_ball',
            x: center.x,
            y: center.y,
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
            this.spawnPhantomBall(
              center.x,
              center.y,
              Math.cos(splitAng) * speed,
              Math.sin(splitAng) * speed,
              Math.max(1, Math.floor(ball.damage * 0.75)),
              185,
              tile.id,
            );
            this.emit({
              type: 'splitter_trigger',
              x: center.x,
              y: center.y,
            });
          }
        }
      } else if (
        tile.kind === 'laser_h' ||
        tile.kind === 'laser_v' ||
        tile.kind === 'laser_cross'
      ) {
        if (tile.hitFlash <= 0.4) {
          tile.hitFlash = 1;
          tile.squash = 0.25;
          tile.triggeredThisTurn = true;
          const laserDamage = Math.max(
            2,
            Math.round(ball.damage * (1 + this.wave * 0.15)),
          );
          const beams = this.board.fireLaser(
            tile,
            laserDamage,
            this.handleBoardEvent,
            {
              empMult,
              corrosionBonus,
              applyCryo: hasCryoLock,
            },
          );
          for (const beam of beams) {
            this.laserPool.acquire(
              (l) => l.active,
              (l) => {
                l.active = true;
                l.x1 = beam.x1;
                l.y1 = beam.y1;
                l.x2 = beam.x2;
                l.y2 = beam.y2;
                l.hue = beam.hue;
                l.life = 0.24;
                l.maxLife = 0.24;
                l.width = 8;
              },
            );
          }
        }
      }
    }

    if (
      bestReflectTile &&
      bestReflectHit &&
      this.board.tiles.includes(bestReflectTile)
    ) {
      if (bestReflectTile.kind === 'bumper') {
        this.handleBumperHit(
          ball,
          bestReflectTile,
          bestReflectHit,
          tileCenter(bestReflectTile),
          empMult,
          corrosionBonus,
        );
      } else {
        this.handleSolidCollision(
          ball,
          bestReflectTile,
          bestReflectHit,
          critChance,
          shrapnelCount,
          empMult,
          corrosionBonus,
          hasCryoLock,
          suppressFreeAddBall,
        );
      }
    }
  }

  private handleSolidCollision(
    ball: Ball,
    tile: Tile,
    hit: CollisionHit,
    critChance: number,
    shrapnelCount: number,
    empMult: number,
    corrosionBonus: number,
    hasCryoLock: boolean,
    suppressFreeAddBall: boolean,
  ): void {
    ball.lastSplitterId = 0;
    this.combo += 1;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }

    const isCrit = critChance > 0 && Math.random() < critChance;
    const damage = ball.damage * (isCrit ? 2 : 1);
    const center = tileCenter(tile);

    const destroyed = this.board.damageTile(
      tile,
      damage,
      this.handleBoardEvent,
      isCrit,
      {
        combo: this.combo,
        empMult,
        corrosionBonus,
        applyCryo: hasCryoLock && isCrit,
      },
    );

    if (destroyed && tile.isElite && suppressFreeAddBall) {
      this.totalBalls += 1;
      this.spawnFloatingText(center.x, center.y - 12, '+1 献祭球', 135, 1.15);
      this.emit({ type: 'pickup_ball', x: center.x, y: center.y, amount: 1 });
    }

    if (isCrit) {
      const nearest = this.findNearestSolidTile(center.x, center.y, tile.id);
      if (nearest) {
        const targetCenter = tileCenter(nearest);
        const arcDamage = Math.max(1, Math.round(damage * 0.6));
        this.board.damageTile(nearest, arcDamage, this.handleBoardEvent, false, {
          combo: this.combo + 1,
          empMult,
          corrosionBonus,
          applyCryo: hasCryoLock,
        });
        this.emit({
          type: 'lightning_arc',
          x1: center.x,
          y1: center.y,
          x2: targetCenter.x,
          y2: targetCenter.y,
        });
      }
    }

    if (destroyed && shrapnelCount > 0) {
      this.applyShrapnelSplash(tile, ball.damage, shrapnelCount, empMult, corrosionBonus);
    }

    if (destroyed && ball.pierceLeft > 0) {
      ball.pierceLeft -= 1;
      return;
    }

    ball.x += hit.nx * hit.penetration;
    ball.y += hit.ny * hit.penetration;
    const reflected = reflectVelocity(ball.vx, ball.vy, hit.nx, hit.ny);
    ball.vx = reflected.vx;
    ball.vy = reflected.vy;
    this.handleHorizontalLock(ball);
  }

  private handleBumperHit(
    ball: Ball,
    tile: Tile,
    hit: CollisionHit,
    center: { x: number; y: number },
    empMult: number,
    corrosionBonus: number,
  ): void {
    ball.lastSplitterId = 0;
    ball.x += hit.nx * hit.penetration;
    ball.y += hit.ny * hit.penetration;
    const reflected = reflectVelocity(ball.vx, ball.vy, hit.nx, hit.ny);

    const currentSpeed = Math.hypot(reflected.vx, reflected.vy) || BASE_BALL_SPEED;
    const boostedSpeed = Math.min(
      BASE_BALL_SPEED * 1.45,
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

    const nearest = this.findNearestSolidTile(center.x, center.y, tile.id);
    if (nearest) {
      const targetCenter = tileCenter(nearest);
      this.combo += 1;
      if (this.combo > this.maxCombo) {
        this.maxCombo = this.combo;
      }
      this.board.damageTile(
        nearest,
        Math.max(1, ball.damage),
        this.handleBoardEvent,
        false,
        { combo: this.combo, empMult, corrosionBonus },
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
    shrapnelCount: number,
    empMult: number,
    corrosionBonus: number,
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

    const splashDamage = Math.max(1, Math.round(ballDamage * 0.5));
    const maxTargets = Math.min(adjacent.length, shrapnelCount);
    for (let i = 0; i < maxTargets; i++) {
      const target = adjacent[i]!;
      if (target.hp > 0 && this.board.tiles.includes(target)) {
        this.board.damageTile(target, splashDamage, this.handleBoardEvent, false, {
          combo: this.combo,
          empMult,
          corrosionBonus,
        });
      }
    }
  }

  private findNearestSolidTile(
    x: number,
    y: number,
    excludeId: number,
  ): Tile | null {
    let best: Tile | null = null;
    let bestDistSq = Infinity;

    for (const tile of this.board.tiles) {
      if (tile.id === excludeId || !isSolidTile(tile.kind) || tile.hp <= 0) {
        continue;
      }
      const center = tileCenter(tile);
      const dx = center.x - x;
      const dy = center.y - y;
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

  private triggerGameOver(): void {
    this.phase = 'GAME_OVER';
    this.aimPreview = { valid: false, angle: -Math.PI / 2, points: [] };
    this.saveBestScore();
    this.emit({
      type: 'game_over',
      score: this.score,
      bestScore: this.bestScore,
      wave: this.wave,
    });
  }

  private finishTurn(): void {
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
    const stats = computePerkStats(this.perks);
    const bossStillAlive = this.board.hasBoss();
    const wasBossTurn = this.bossTurnsLeft !== null;

    // 1. Check Boss Kill reward or Boss Enrage countdown
    if (wasBossTurn && !bossStillAlive) {
      this.bossTurnsLeft = null;
      const maxShield = this.getEffectiveMaxShield();
      this.coreShield = Math.min(maxShield, this.coreShield + 1);
    } else if (wasBossTurn && bossStillAlive) {
      this.bossTurnsLeft = Math.max(0, (this.bossTurnsLeft ?? 1) - 1);
      if (this.bossTurnsLeft <= 0) {
        this.coreShield = 0;
        this.defeatReason = 'boss_enrage';
        this.emit({
          type: 'core_damage',
          amount: maxShieldClamp(this.coreShield, this.getEffectiveMaxShield()),
          shieldLeft: 0,
          maxShield: this.getEffectiveMaxShield(),
          reason: '首领狂暴湮灭',
        });
        this.triggerGameOver();
        return;
      }
    }

    // 2. Advance rows (with regen, boss pulse aura, blitz double-step, graded breach damage)
    const outcome = this.board.advanceRoguelikeTurn(
      this.handleBoardEvent,
      this.wave >= 10 && this.board.hasBoss(),
    );

    if (outcome.bossBreached) {
      this.coreShield = 0;
      this.defeatReason = 'boss_breach';
      this.emit({
        type: 'core_damage',
        amount: this.getEffectiveMaxShield(),
        shieldLeft: 0,
        maxShield: this.getEffectiveMaxShield(),
        reason: '首领巨核突破防线',
      });
      this.triggerGameOver();
      return;
    }

    if (outcome.shieldDamage > 0) {
      this.coreShield = Math.max(0, this.coreShield - outcome.shieldDamage);
      this.spawnFloatingText(
        BOARD_WIDTH / 2,
        LAUNCH_Y - 75,
        `核心护盾 -${outcome.shieldDamage}`,
        0,
        1.3,
      );
      this.emit({
        type: 'core_damage',
        amount: outcome.shieldDamage,
        shieldLeft: this.coreShield,
        maxShield: this.getEffectiveMaxShield(),
        reason: '敌方方块突破防线',
      });
      if (this.coreShield <= 0) {
        this.defeatReason = 'shield_depleted';
        this.triggerGameOver();
        return;
      }
    }

    if (stats.autoOverdrivePerTurn > 0) {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + stats.autoOverdrivePerTurn);
    }

    // While Boss is still alive on its Boss wave, stay on that Boss encounter turn
    if (wasBossTurn && bossStillAlive) {
      this.saveBestScore();
      this.phase = 'AIMING';
      return;
    }

    const clearedWave = this.wave;
    this.wave += 1;
    this.board.spawnWave(this.wave, 'roguelite', this.totalBalls, {
      crisisTier: this.crisisTier,
      suppressFreeAddBall: stats.suppressFreeAddBall,
    });

    if (this.board.hasBoss()) {
      this.bossTurnsLeft = getCrisisTierConfig(this.crisisTier).bossTurns;
    } else {
      this.bossTurnsLeft = null;
    }

    this.saveBestScore();
    this.emit({ type: 'wave_clear', wave: clearedWave });

    // Wave 15 Boss defeated -> Victory Prompt & Crisis Tier unlock!
    if (wasBossTurn && !bossStillAlive && clearedWave === 15 && !this.endlessAbyss) {
      this.victoryAchieved = true;
      const nextTier = Math.min(5, this.crisisTier + 1);
      if (nextTier > this.unlockedTier) {
        this.unlockedTier = nextTier;
        writeStorage(UNLOCKED_TIER_KEY, String(this.unlockedTier));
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

    // Other Boss wave defeated (5, 10, 20, ...) -> Post-Boss Supply Event
    if (wasBossTurn && !bossStillAlive) {
      this.eventChoices = [...BOSS_EVENTS];
      this.phase = 'EVENT_SELECT';
      return;
    }

    // Regular every-2-wave Perk selection (cleared Wave 2, 4, 6, 8, 12, 14, 16, 18...)
    if (clearedWave % 2 === 0) {
      this.perkChoices = rollPerkChoices(this.perks, 3);
      this.phase = 'PERK_SELECT';
      this.emit({ type: 'perk_prompt', choices: [...this.perkChoices] });
      return;
    }

    this.phase = 'AIMING';
  }

  private handleBoardEvent = (ev: GameEvent): void => {
    const stats = computePerkStats(this.perks);

    if (ev.type === 'brick_hit') {
      this.addScore(ev.damage);
      if (!this.suppressingOverdriveCharge) {
        this.overdriveCharge = Math.min(
          100,
          this.overdriveCharge + 1.4 * stats.overdriveGainMult,
        );
      }
      if (ev.crit || ev.damage >= 2 || this.combo % 3 === 1) {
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
      this.addScore(10 + this.wave * 5);
      if (!this.suppressingOverdriveCharge) {
        this.overdriveCharge = Math.min(
          100,
          this.overdriveCharge + 3.5 * stats.overdriveGainMult,
        );
      }
    } else if (ev.type === 'shield_break') {
      this.spawnFloatingText(
        ev.x,
        ev.y - 10,
        ev.fullBreak ? '破盾!' : '护盾-1',
        185,
        1.05,
      );
    } else if (ev.type === 'bomb_explode') {
      if (!this.suppressingOverdriveCharge) {
        this.overdriveCharge = Math.min(
          100,
          this.overdriveCharge + 5 * stats.overdriveGainMult,
        );
      }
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
  ): void {
    this.textPool.acquire(
      (t) => t.active,
      (t) => {
        t.active = true;
        t.x = x;
        t.y = y;
        t.vy = -40;
        t.text = text;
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
    if (this.mode === 'roguelite' && this.score > this.bestRogueliteScore) {
      this.bestRogueliteScore = this.score;
    } else if (this.mode === 'zen' && this.score > this.bestZenScore) {
      this.bestZenScore = this.score;
    }
    this.bestScore = Math.max(this.bestScore, this.bestRogueliteScore, this.bestZenScore);
    writeStorage(BEST_SCORE_STORAGE_KEY, String(this.bestScore));
    writeStorage(BEST_ROGUELITE_KEY, String(this.bestRogueliteScore));
    writeStorage(BEST_ZEN_KEY, String(this.bestZenScore));
  }

  private emit(ev: GameEvent): void {
    this.onEvent?.(ev);
  }
}

function maxShieldClamp(shieldLeft: number, maxShield: number): number {
  return Math.max(1, maxShield - Math.max(0, shieldLeft));
}
