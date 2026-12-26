import { COHESION } from '../buildFlags';
import type { leadGuide } from './leadGuide';
import { ZenInk } from './zenInk';
import { courtLight, type CourtLook } from './cohesionArt';
import { OverdriveArt, coreLight, drawChargedBall } from './overdriveArt';
import { pendingBreach } from '../game/board';
import { drawLauncherArt, shotHue } from './launcher';
import { SealEcho, type SealCue } from './sealEcho';
import { drawHitMark, drawShotGlyph, drawShotTail } from './shotArt';
import { drawEmblem } from './emblems';
import {
  BALL_RADIUS,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CELL_SIZE,
  GRID_COLS,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GRID_ROWS,
  LAUNCH_Y,
  type GameEvent,
  type GameSnapshot,
  type Tile,
} from '../game/types';
import { BankEtch } from './bankEtch';
import type { GameEngine, DirectHit } from '../game/engine';
import { createMulberry32 } from '../game/waveGenerator';
import { getArtImage } from './artAssets';
import { createSpriteAtlas, type SpriteAtlas } from './sprites';
import { drawInkSplat, drawTileArtwork, traceRoundedRect } from './tileArt';
import { hsl, hsla } from './color';

const IS_WX_RUNTIME = typeof (globalThis as { wx?: unknown }).wx !== 'undefined';
const MAX_PARTICLES = IS_WX_RUNTIME ? 320 : 640;
const MAX_SHARDS = IS_WX_RUNTIME ? 96 : 160;
const MAX_SPLASHES = 36;
const MAX_RINGS = 28;
const MAX_ARCS = 24;
const MAX_SWEEP_BARS = 10;
const MAX_FLARES = 40;
const MAX_LIGHT_FLASHES = 20;
const STAR_MOTE_COUNT = IS_WX_RUNTIME ? 18 : 36;

// Keep the original pools, but replace older accents sooner in a crowded game.
const WEB_LIMITS = { splashes: MAX_SPLASHES, sparks: MAX_PARTICLES, shards: MAX_SHARDS, rings: MAX_RINGS,
  arcs: MAX_ARCS, flares: MAX_FLARES, lights: MAX_LIGHT_FLASHES };
const NEON_LIMITS = { splashes: 18, sparks: 164, shards: 48, rings: 12, arcs: 11, flares: 8, lights: 8 };
const SOFT_LIMITS = { splashes: 10, sparks: 84, shards: 24, rings: 7, arcs: 6, flares: 0, lights: 0 };
const LITE_LIMITS = { splashes: 6, sparks: 44, shards: 12, rings: 4, arcs: 3, flares: 0, lights: 0 };

const GRID_PIXEL_W = GRID_COLS * CELL_SIZE;
const GRID_PIXEL_H = GRID_ROWS * CELL_SIZE;
const INK_OUTLINE = '#0d0f1d';

interface ImpactSplash {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  hue: number;
  seed: number;
  impactWeapon?: GameSnapshot['equippedWeapon'];
}

interface StarFlare {
  x: number;
  y: number;
  size: number;
  life: number;
  maxLife: number;
  hue: number;
  rot: number;
}

interface StarMote {
  x: number;
  y: number;
  speed: number;
  radius: number;
  phase: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  hue: number;
  streak: boolean;
}

interface CrystalShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  life: number;
  maxLife: number;
  hue: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  hue: number;
  chromatic: boolean;
}

interface LightningArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  seed: number;
}

interface SweepBar {
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  hue: number;
}

interface LightFlash {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  hue: number;
  intensity: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export class NeonRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly atlas: SpriteAtlas;

  private cssWidth = BOARD_WIDTH;
  private cssHeight = BOARD_HEIGHT;
  private dpr = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private paintShakeX = 0;
  private paintShakeY = 0;
  private padTop = 0;
  private padBottom = 0;

  private time = 0;
  private readonly overdriveArt = new OverdriveArt();
  private readonly zenInk=COHESION?new ZenInk():null;
  private readonly bankEtch = COHESION ? new BankEtch() : null;
  resetInk():void {this.zenInk?.reset(); this.bankEtch?.reset();}
  get inkSheetSize() {return this.zenInk?.sheetSize??{count:0,truncated:false};}
  printInk(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,full=false):boolean {
    return this.zenInk?.print(c,x,y,w,h,this.reducedEffects||this.reduceFlashes,full)??false;
  }
  startInk(s:GameSnapshot):void {
    this.bankEtch?.reset();
    if(s.mode==='zen'&&!s.protocol)this.zenInk?.start(s.launchX,s.heroInkHue);
  }
  paintInkImpact(ev:GameEvent,engine:GameEngine):void {this.zenInk?.impact(ev,engine.balls);}
  private shake = 0;
  private flashAlpha = 0;
  private flashHue = 84;
  private rainbowFlash = 0;
  private splatSeed = 1;
  private arcSeedCounter = 1;
  private currentHeroHue = 84;
  private heroEffects = false;
  private readonly sealEcho = new SealEcho();
  onSealCue?: (cue: SealCue) => void;
  private readonly cuts = Array.from({length:6},()=>({x:0,y:0,start:-1}));
  private nextCut = 0;
  private nextSignature = 0;
  private reducedEffects = false;
  private reduceFlashes = false;
  private cinemaBanner: { title: string; subtitle: string; accent: string; life: number; maxLife: number; y?: number } | null = null;
  private lastBossBannerKey = '';
  private lastComboMilestone = 0;
  private railPulseAt = -1;
  private previousEngine: GameEngine | null = null;
  private previousPhase: GameSnapshot['phase'] | null = null;
  private previousWave = 0;
  private previousRunTime = 0;
  private quietBoard = false;
  private turnCueAt = -1;
  private turnCue = '';
  private impactGain = 1;
  private limits = WEB_LIMITS;
  private readonly retired = new Map<{active:boolean; life:number}, number>();
  private readonly labelSlots = Array.from({ length: 10 }, () => ({ x: 0, y: 0, w: 0, h: 0 }));
  private currentWeapon: GameSnapshot['equippedWeapon'] = 'splat_nozzle';

  // Opt-in at the WeChat entry point. The web renderer keeps its original look.
  setHeroEffects(enabled: boolean, reduced = false, reduceFlashes = false): void {
    const wasSoft = this.reduceFlashes;
    this.heroEffects = enabled;
    this.reducedEffects = enabled && reduced;
    this.reduceFlashes = enabled && (reduced || reduceFlashes);
    this.limits = !enabled ? WEB_LIMITS : reduced ? LITE_LIMITS : reduceFlashes ? SOFT_LIMITS : NEON_LIMITS;
    this.splashCount = Math.min(this.splashCount, this.limits.splashes);
    this.particleCount = Math.min(this.particleCount, this.limits.sparks);
    this.shardCount = Math.min(this.shardCount, this.limits.shards);
    this.ringCount = Math.min(this.ringCount, this.limits.rings);
    this.arcCount = Math.min(this.arcCount, this.limits.arcs);
    if (this.reduceFlashes) this.shake = 0;
    if (!enabled) {
      this.impactGain = 1;
      this.retired.clear();
      this.previousEngine = null;
      this.previousPhase = null;
      this.quietBoard = false;
      this.turnCueAt = -1;
    }
    if (this.reduceFlashes || wasSoft) {
      this.rainbowFlash = this.flashAlpha = 0;
      this.sweepBarCount = this.flareCount = this.lightFlashCount = 0;
    }
  }
  // Drawing fewer sparks must not consume a different set of gameplay rolls.
  private readonly random = createMulberry32(Date.now());
  private readonly lastImpact = new Float32Array(GRID_COLS * GRID_ROWS).fill(-1);
  private hitsThisFrame = 0;
  private arcsThisFrame = 0;
  private denseSwarm = false;
  private packedSwarm = false;
  private vignetteGrad: CanvasGradient | null = null;

  // Pre-allocated zero-GC VFX pools
  private readonly particles: Particle[];
  private particleCount = 0;
  private particleCursor = 0;

  private readonly shards: CrystalShard[];
  private shardCount = 0;
  private shardCursor = 0;

  private readonly splashes: ImpactSplash[];
  private splashCount = 0;
  private splashCursor = 0;

  private readonly rings: ShockwaveRing[];
  private ringCount = 0;
  private ringCursor = 0;

  private readonly arcs: LightningArc[];
  private arcCount = 0;
  private arcCursor = 0;

  private readonly sweepBars: SweepBar[];
  private sweepBarCount = 0;
  private sweepBarCursor = 0;

  private readonly flares: StarFlare[];
  private flareCount = 0;
  private flareCursor = 0;

  private readonly lightFlashes: LightFlash[];
  private lightFlashCount = 0;
  private lightFlashCursor = 0;

  private readonly starMotes: StarMote[];

  constructor(canvas: HTMLCanvasElement, private readonly aimGuide?: typeof leadGuide) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    this.atlas = createSpriteAtlas();

    this.particles = new Array<Particle>(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i] = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 3,
        hue: 185,
        streak: false,
      };
    }

    this.shards = new Array<CrystalShard>(MAX_SHARDS);
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shards[i] = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        vrot: 0,
        size: 5,
        life: 0,
        maxLife: 0.5,
        hue: 185,
      };
    }

    this.splashes = new Array<ImpactSplash>(MAX_SPLASHES);
    for (let i = 0; i < MAX_SPLASHES; i++) {
      this.splashes[i] = {
        x: 0,
        y: 0,
        radius: 6,
        maxRadius: 24,
        life: 0,
        maxLife: 0.3,
        hue: 84,
        seed: i + 1,
      };
    }

    this.rings = new Array<ShockwaveRing>(MAX_RINGS);
    for (let i = 0; i < MAX_RINGS; i++) {
      this.rings[i] = {
        x: 0,
        y: 0,
        radius: 6,
        maxRadius: 48,
        life: 0,
        maxLife: 1,
        hue: 185,
        chromatic: false,
      };
    }

    this.arcs = new Array<LightningArc>(MAX_ARCS);
    for (let i = 0; i < MAX_ARCS; i++) {
      this.arcs[i] = { x1: 0, y1: 0, x2: 0, y2: 0, life: 0, maxLife: 1, seed: i + 1 };
    }

    this.sweepBars = new Array<SweepBar>(MAX_SWEEP_BARS);
    for (let i = 0; i < MAX_SWEEP_BARS; i++) {
      this.sweepBars[i] = { y: 0, vy: -520, life: 0, maxLife: 1, hue: 185 };
    }

    this.flares = new Array<StarFlare>(MAX_FLARES);
    for (let i = 0; i < MAX_FLARES; i++) {
      this.flares[i] = { x: 0, y: 0, size: 36, life: 0, maxLife: 0.25, hue: 45, rot: 0 };
    }

    this.lightFlashes = new Array<LightFlash>(MAX_LIGHT_FLASHES);
    for (let i = 0; i < MAX_LIGHT_FLASHES; i++) {
      this.lightFlashes[i] = {
        x: 0,
        y: 0,
        radius: 90,
        life: 0,
        maxLife: 0.3,
        hue: 185,
        intensity: 0.7,
      };
    }

    this.starMotes = new Array<StarMote>(STAR_MOTE_COUNT);
    for (let i = 0; i < STAR_MOTE_COUNT; i++) {
      this.starMotes[i] = {
        x: hash01(i * 17 + 3) * BOARD_WIDTH,
        y: hash01(i * 29 + 11) * BOARD_HEIGHT,
        speed: 10 + hash01(i * 41 + 7) * 26,
        radius: 0.7 + hash01(i * 53 + 5) * 1.4,
        phase: hash01(i * 67 + 2) * Math.PI * 2,
      };
    }

    const initW = canvas.clientWidth || canvas.width || BOARD_WIDTH;
    const initH = canvas.clientHeight || canvas.height || BOARD_HEIGHT;
    const initDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.updateTransformMetrics(initW, initH, initDpr);
  }

  /** Spawns a crisp ephemeral Splatoon ink-splash burst on impact (no lingering floor stain). */
  private spawnImpactSplash(
    x: number,
    y: number,
    maxRadius: number,
    hue: number,
    life = 0.32,
    impactWeapon?: GameSnapshot['equippedWeapon'],
  ): void {
    let sp: ImpactSplash;
    const capacity = this.limits.splashes;
    if (this.splashCount < capacity) {
      sp = this.splashes[this.splashCount++]!;
    } else {
      sp = this.splashes[this.splashCursor % capacity]!;
      this.splashCursor++;
    }
    this.splatSeed += 1;
    sp.x = x;
    sp.y = y;
    sp.radius = Math.max(4, maxRadius * 0.28);
    sp.maxRadius = maxRadius;
    sp.life = life;
    sp.maxLife = life;
    sp.hue = hue;
    sp.seed = this.splatSeed;
    sp.impactWeapon = impactWeapon;
  }

  resize(
    cssWidth: number,
    cssHeight: number,
    dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
  ): void {
    this.updateTransformMetrics(cssWidth, cssHeight, dpr);
    const targetW = Math.max(1, Math.round(this.cssWidth * this.dpr));
    const targetH = Math.max(1, Math.round(this.cssHeight * this.dpr));
    if (this.canvas.width !== targetW) this.canvas.width = targetW;
    if (this.canvas.height !== targetH) this.canvas.height = targetH;
  }

  clientToLogical(clientX: number, clientY: number): { x: number; y: number } {
    const hasRect = typeof this.canvas.getBoundingClientRect === 'function';
    const rect = hasRect
      ? this.canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: this.cssWidth, height: this.cssHeight };
    const rectW = rect.width > 0 ? rect.width : this.cssWidth;
    const rectH = rect.height > 0 ? rect.height : this.cssHeight;
    const localX = ((clientX - rect.left) / rectW) * this.cssWidth;
    const localY = ((clientY - rect.top) / rectH) * this.cssHeight;
    return {
      x: (localX - this.offsetX) / this.scale,
      y: (localY - this.offsetY) / this.scale,
    };
  }

  getLayoutMetrics(): {
    cssWidth: number;
    cssHeight: number;
    dpr: number;
    scale: number;
    offsetX: number;
    offsetY: number;
    paintX: number;
    paintY: number;
  } {
    return {
      cssWidth: this.cssWidth,
      cssHeight: this.cssHeight,
      dpr: this.dpr,
      scale: this.scale,
      offsetX: this.offsetX,
      offsetY: this.offsetY,
      // Only painted objects use this origin. Touch/board layout is unshaken.
      paintX: this.offsetX + this.paintShakeX,
      paintY: this.offsetY + this.paintShakeY,
    };
  }

  handleEvent(ev: GameEvent, source?: DirectHit | Pick<DirectHit, 'strike'> | null): void {
    if (source && 'bank' in source && source.bank) this.bankEtch?.hit(source, this.time);
    if (this.heroEffects && ev.type === 'brick_hit' && source?.strike &&
      this.sealEcho.answer(source.strike, this.time, ev.x, ev.y)) {
      this.onSealCue?.('answer');
    }
    const heroHue = this.currentHeroHue;
    if ((this.denseSwarm || this.heroEffects) && (ev.type === 'brick_hit' || ev.type === 'bumper_hit' || ev.type === 'splitter_trigger')) {
      const col = Math.floor((ev.x - GRID_OFFSET_X) / CELL_SIZE);
      const row = Math.floor((ev.y - GRID_OFFSET_Y) / CELL_SIZE);
      if (col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS) {
        const cell = row * GRID_COLS + col;
        const interval = this.heroEffects
          ? this.reduceFlashes || this.packedSwarm ? 0.11 : ev.type === 'brick_hit' && ev.crit ? 0.035 : 0.065
          : this.packedSwarm ? 0.08 : 0.04;
        if (this.time - this.lastImpact[cell]! < interval) return;
        this.lastImpact[cell] = this.time;
      }
    }
    switch (ev.type) {
      case 'hero_action': {
        if (!this.heroEffects || this.reducedEffects || this.time < this.nextSignature) return;
        this.nextSignature=this.time+(this.denseSwarm ? .16 : .055);
        if (ev.action==='pierce') {
          const cut=this.cuts[this.nextCut++ % this.cuts.length]!;
          cut.start=this.time; cut.x=ev.x; cut.y=ev.y;
        } else {
          this.spawnRadialSparks(ev.x,ev.y,ev.action==='elite_hit'?5:3,ev.action==='elite_hit'?19:82,
            60,150,1.5,3,.10,.20,false);
        }
        break;
      }
      case 'brick_hit': {
        this.hitsThisFrame++;
        const hitCap = this.packedSwarm ? 4 : this.denseSwarm ? 8 : 16;
        if (this.hitsThisFrame > hitCap + (ev.crit ? 4 : 0)) break;
        const sparkScale = this.denseSwarm ? 0.5 : 1;
        if (ev.crit) {
          this.spawnImpactSplash(ev.x, ev.y, 24, 48, 0.34, this.heroEffects ? this.currentWeapon : undefined);
          this.spawnRadialSparks(ev.x, ev.y, Math.max(4, Math.round(10 * sparkScale)), 45, 130, 350, 2.8, 5.2, 0.2, 0.4, true);
          this.spawnFlare(ev.x, ev.y, 54, 0.24, 45);
          this.spawnLightFlash(ev.x, ev.y, 85, 0.22, 45, 0.68);
          this.addShake(3.2);
        } else {
          if (this.hitsThisFrame <= 6) {
            this.spawnImpactSplash(ev.x, ev.y, 14 + this.random() * 5, heroHue, 0.24, this.heroEffects ? this.currentWeapon : undefined);
          }
          this.spawnRadialSparks(ev.x, ev.y, Math.max(2, Math.round(5 * sparkScale)), ev.hue, 90, 250, 2.0, 3.6, 0.16, 0.3, true);
          if (this.hitsThisFrame <= 5) {
            this.spawnLightFlash(ev.x, ev.y, 48, 0.14, ev.hue, 0.36);
          }
          this.addShake(0.85);
        }
        break;
      }
      case 'brick_destroy': {
        const seal = this.heroEffects && this.sealEcho.breakHost(this.previousEngine, this.time);
        if (seal) {
          this.onSealCue?.(seal);
          break;
        }
        const isBoss = ev.kind === 'boss_core';
        if (isBoss) {
          for (let k = 0; k < 4; k++) {
            this.spawnImpactSplash(
              ev.x + (this.random() - 0.5) * 64,
              ev.y + (this.random() - 0.5) * 64,
              42 + this.random() * 18,
              k % 2 === 0 ? heroHue : 48,
              0.46,
            );
          }
          this.spawnRadialSparks(ev.x, ev.y, 38, heroHue, 140, 520, 2.8, 7.2, 0.24, 0.56, true);
          this.spawnRadialSparks(ev.x, ev.y, 44, 45, 70, 360, 3.0, 8.0, 0.3, 0.68, false);
          this.spawnCrystalShards(ev.x, ev.y, 24, ev.hue, 1.4);
          this.spawnRing(ev.x, ev.y, 10, 178, 0.5, ev.hue, true);
          this.spawnRing(ev.x, ev.y, 12, 112, 0.36, 45, true);
          this.spawnFlare(ev.x, ev.y, 145, 0.44, 45);
          this.spawnLightFlash(ev.x, ev.y, 220, 0.48, ev.hue, 1.0);
          this.rainbowFlash = 0.92;
          this.flashAlpha = 0.5;
          this.addShake(12.2);
        } else {
          this.spawnImpactSplash(ev.x, ev.y, 28 + this.random() * 8, ev.hue, 0.36);
          this.spawnRadialSparks(ev.x, ev.y, 14, ev.hue, 140, 380, 2.4, 5.2, 0.2, 0.46, true);
          this.spawnRadialSparks(ev.x, ev.y, 12, heroHue, 60, 230, 2.6, 5.4, 0.24, 0.54, false);
          this.spawnCrystalShards(ev.x, ev.y, 8, ev.hue, 1.0);
          this.spawnRing(ev.x, ev.y, 6, 62, 0.32, ev.hue, false);
          this.spawnFlare(ev.x, ev.y, 58, 0.24, ev.hue);
          this.spawnLightFlash(ev.x, ev.y, 105, 0.28, ev.hue, 0.72);
          this.addShake(4.8);
        }
        break;
      }
      case 'bomb_explode': {
        this.spawnImpactSplash(ev.x, ev.y, 56, 22, 0.44);
        this.spawnImpactSplash(ev.x + 18, ev.y - 14, 34, 48, 0.38);
        this.spawnRadialSparks(ev.x, ev.y, 32, 15, 170, 520, 3.6, 7.6, 0.28, 0.62, true);
        this.spawnRadialSparks(ev.x, ev.y, 24, 45, 70, 320, 3.4, 7.2, 0.3, 0.66, false);
        this.spawnCrystalShards(ev.x, ev.y, 14, 22, 1.15);
        this.spawnRing(ev.x, ev.y, 10, Math.max(ev.radius * 1.24, 132), 0.46, 15, true);
        this.spawnRing(ev.x, ev.y, 6, 82, 0.32, 45, false);
        this.spawnFlare(ev.x, ev.y, 118, 0.36, 45);
        this.spawnLightFlash(ev.x, ev.y, 195, 0.42, 18, 0.96);
        this.addShake(11.5);
        this.flashAlpha = Math.max(this.flashAlpha, 0.38);
        this.flashHue = 15;
        break;
      }
      case 'burn_tick': {
        this.spawnRadialSparks(ev.x, ev.y, 8, 22, 45, 160, 2.2, 4.4, 0.2, 0.4, true);
        this.spawnLightFlash(ev.x, ev.y, 50, 0.2, 22, 0.45);
        break;
      }
      case 'boss_phase': {
        this.spawnRing(ev.x, ev.y, 14, 158, 0.48, 350, true);
        this.spawnFlare(ev.x, ev.y, 122, 0.4, 320);
        this.spawnLightFlash(ev.x, ev.y, 200, 0.46, 345, 0.95);
        this.spawnRadialSparks(ev.x, ev.y, 28, 350, 140, 420, 3.0, 6.8, 0.26, 0.56, true);
        this.spawnCrystalShards(ev.x, ev.y, 12, 345, 1.15);
        this.flashHue = 345;
        this.flashAlpha = 0.44;
        this.addShake(9.5);
        this.triggerBanner('首领形态转换', ev.name || '高危阶段开启', '#ff5d7d', 2.0);
        break;
      }
      case 'synergy_unlock': {
        this.rainbowFlash = 0.95;
        this.flashAlpha = 0.46;
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 12, 220, 0.54, 45, true);
        this.spawnFlare(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 128, 0.46, 45);
        this.spawnLightFlash(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 220, 0.5, 45, 0.9);
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 36, 45, 120, 380, 3.0, 6.8, 0.32, 0.74, true);
        this.triggerBanner(`流派觉醒 · ${ev.name}`, '构筑共鸣已生效', '#ffe45e', 2.1);
        break;
      }
      case 'laser_fire': {
        const mx = (ev.x1 + ev.x2) * 0.5;
        const my = (ev.y1 + ev.y2) * 0.5;
        this.spawnImpactSplash(mx, my, 20, ev.hue, 0.26);
        this.spawnRadialSparks(mx, my, 10, ev.hue, 80, 240, 2.4, 4.8, 0.18, 0.34, true);
        this.spawnLightFlash(mx, my, 110, 0.22, ev.hue, 0.65);
        this.spawnFlare(mx, my, 46, 0.18, ev.hue);
        this.addShake(2.4);
        break;
      }
      case 'overdrive_impact': {
        this.overdriveArt.impact(ev.x,ev.y,ev.starterCore,this.time);
        if (!this.reduceFlashes) this.addShake(4);
        const hue = ev.starterCore === 'fusion_core' ? 24 : ev.starterCore === 'phantom_core' ? 285 : 192;
        this.spawnRing(ev.x,ev.y,6,56,0.32,hue,true);
        this.spawnLightFlash(ev.x,ev.y,68,0.22,hue,0.9);
        this.spawnRadialSparks(ev.x,ev.y,15,hue,75,230,2,5,0.16,0.36,true);
        break;
      }
      case 'overdrive_cast':
      case 'zen_shield': {
        if (ev.type === 'overdrive_cast' && ev.launchX !== undefined) {
          this.overdriveArt.prime(this.time);
          // The power is armed at the launcher. Only a collision creates a board impact.
          const hue = ev.starterCore === 'fusion_core' ? 24 : ev.starterCore === 'phantom_core' ? 285 : 192;
          this.spawnRing(ev.launchX, LAUNCH_Y, 8, 54, 0.34, hue, true);
          this.spawnLightFlash(ev.launchX, LAUNCH_Y, 65, 0.28, hue, 0.95);
          this.spawnRadialSparks(ev.launchX, LAUNCH_Y, 14, hue, 60, 180, 2, 4, 0.14, 0.32, true);
          break;
        }
        const isOverdrive = ev.type === 'overdrive_cast';
        const baseHue = isOverdrive ? 45 : heroHue;
        this.rainbowFlash = 1.0;
        this.flashAlpha = 0.52;
        this.flashHue = baseHue;
        this.addShake(10);

        const sweepHues = isOverdrive ? [45, 320, 185, heroHue] : [heroHue, 185, 270, 45];
        for (let i = 0; i < sweepHues.length; i++) {
          const startY = LAUNCH_Y - i * 24;
          this.spawnSweepBar(startY, -(580 + i * 95), 0.6 + i * 0.06, sweepHues[i]!);
        }

        const burstHues = [heroHue, 320, 45, 185, 270, 15];
        for (let b = 0; b < 6; b++) {
          const bx = 55 + ((b * 62) % (BOARD_WIDTH - 110));
          const by = 140 + ((b * 79) % 340);
          this.spawnImpactSplash(bx, by, 36, burstHues[b]!, 0.42);
          this.spawnRadialSparks(bx, by, 14, burstHues[b]!, 120, 420, 3.2, 7.0, 0.32, 0.72, true);
          this.spawnFlare(bx, by, 72, 0.34, burstHues[b]!);
        }
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.5, 14, 255, 0.54, baseHue, true);
        this.spawnLightFlash(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.5, 260, 0.52, baseHue, 1.0);
        break;
      }
      case 'lightning_arc': {
        if (this.denseSwarm && ++this.arcsThisFrame > (this.packedSwarm ? 2 : 4)) break;
        this.spawnArc(ev.x1, ev.y1, ev.x2, ev.y2, 0.24);
        this.spawnRadialSparks(ev.x2, ev.y2, this.denseSwarm ? 2 : 7, 185, 90, 240, 2.2, 4.2, 0.16, 0.3, true);
        this.spawnLightFlash(ev.x2, ev.y2, 64, 0.18, 185, 0.52);
        break;
      }
      case 'pickup_ball': {
        this.spawnImpactSplash(ev.x, ev.y, 22, 135, 0.3);
        this.spawnRing(ev.x, ev.y, 4, 38, 0.32, 135, false);
        this.spawnFlare(ev.x, ev.y, 46, 0.24, 135);
        this.spawnLightFlash(ev.x, ev.y, 70, 0.24, 135, 0.62);
        this.spawnRadialSparks(ev.x, ev.y, 12, 135, 70, 220, 2.4, 4.6, 0.22, 0.42, true);
        break;
      }
      case 'splitter_trigger': {
        this.spawnRing(ev.x, ev.y, 4, 36, 0.28, 185, true);
        this.spawnFlare(ev.x, ev.y, 44, 0.22, 185);
        this.spawnRadialSparks(ev.x, ev.y, 10, 185, 80, 230, 2.2, 4.2, 0.18, 0.34, true);
        break;
      }
      case 'bumper_hit': {
        this.spawnImpactSplash(ev.x, ev.y, 24, 336, 0.3);
        this.spawnRing(ev.x, ev.y, 8, 48, 0.3, 185, true);
        this.spawnFlare(ev.x, ev.y, 52, 0.22, ev.hue);
        this.spawnLightFlash(ev.x, ev.y, 85, 0.22, 185, 0.68);
        this.spawnRadialSparks(ev.x, ev.y, 12, 185, 90, 270, 2.4, 4.8, 0.2, 0.36, true);
        this.addShake(2.5);
        break;
      }
      case 'wave_clear': {
        if (this.heroEffects) {
          // Keep same-step shield/life loss more prominent than a clear.
          if (this.turnCueAt !== this.time) { this.turnCueAt = this.time; this.turnCue = '#5df5dc'; }
          break;
        }
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, GRID_OFFSET_Y + 20, 20, heroHue, 90, 260, 2.6, 5.0, 0.28, 0.52, true);
        this.spawnLightFlash(BOARD_WIDTH * 0.5, GRID_OFFSET_Y + 40, 150, 0.36, heroHue, 0.65);
        break;
      }
      case 'shield_break': {
        this.quietBoard = false;
        const count = ev.fullBreak ? 16 : 8;
        this.spawnRing(ev.x, ev.y, 8, ev.fullBreak ? 52 : 30, 0.3, 192, ev.fullBreak);
        this.spawnCrystalShards(ev.x, ev.y, ev.fullBreak ? 10 : 4, 192, 0.9);
        this.spawnRadialSparks(ev.x, ev.y, count, 192, 95, 270, 2.4, 4.6, 0.18, 0.36, true);
        this.spawnLightFlash(ev.x, ev.y, 88, 0.24, 192, 0.7);
        this.addShake(ev.fullBreak ? 3.8 : 1.5);
        break;
      }
      case 'core_damage': {
        if (this.heroEffects && (ev.lost || ev.blocked)) {
          this.turnCueAt = this.time;
          this.turnCue = ev.lost ? '#ff617f' : '#77d5ff';
        }
        const hue = ev.lost ? 350 : 194;
        const broken = ev.blocked > 0 && ev.shieldLeft === 0;
        this.flashHue = hue;
        this.flashAlpha = ev.lost ? 0.46 : 0.23;
        this.addShake(ev.lost ? 8 : 4);
        const x = BOARD_WIDTH * 0.5;
        if (broken) this.spawnCrystalShards(x, LAUNCH_Y - 26, 24, 193, 1.65);
        this.spawnRing(x, LAUNCH_Y - 14, 14, 165, 0.44, hue, true);
        this.spawnRadialSparks(x, LAUNCH_Y - 12, 24, hue, 100, 310, 3.0, 6.0, 0.24, 0.5, true);
        break;
      }
      case 'black_hole_swallow': {
        this.spawnRing(ev.x, ev.y, 18, 3, 0.24, 282, false);
        this.spawnRadialSparks(ev.x, ev.y, 7, 282, 40, 140, 2.0, 4.0, 0.16, 0.3, false);
        break;
      }
      case 'tier_victory': {
        this.rainbowFlash = 1.0;
        this.flashAlpha = 0.52;
        this.flashHue = 45;
        this.addShake(8);
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.4, 42, 45, 120, 400, 3.4, 7.2, 0.35, 0.82, true);
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.4, 12, 225, 0.52, 45, true);
        this.spawnFlare(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.4, 140, 0.48, 45);
        break;
      }
      case 'game_over': {
        this.spawnRing(BOARD_WIDTH * 0.5, LAUNCH_Y - 30, 12, 195, 0.56, 0, true);
        this.addShake(7);
        break;
      }
      case 'perk_prompt':
        break;
    }
  }

  /** Resolving a volley can emit a whole board's worth of events in one
   * render tick. Retire only the previous court's presentation, never the
   * physical pools or their timers. A reused slot is immediately eligible. */
  private settleEffects(engine: GameEngine, s: GameSnapshot): void {
    this.sealEcho.bind(s);
    const finished = s.phase === 'VICTORY_PROMPT' || s.phase === 'GAME_OVER';
    const leavingResult = !finished && (this.previousPhase === 'VICTORY_PROMPT' || this.previousPhase === 'GAME_OVER');
    const reset = this.previousEngine !== null &&
      (leavingResult || this.previousEngine !== engine || s.runDurationSec < this.previousRunTime ||
        (s.phase === 'MENU' && this.previousPhase !== 'MENU'));
    const nextTurn = !finished && !reset && this.previousPhase !== null &&
      ((this.previousPhase === 'FIRING' && s.phase !== 'FIRING') || this.previousWave !== s.wave);
    if (reset || nextTurn) {
      this.particleCount = this.shardCount = this.arcCount = this.ringCount = this.splashCount = 0;
      this.sweepBarCount = this.lightFlashCount = this.flareCount = 0;
      this.shake = this.flashAlpha = this.rainbowFlash = 0;
      this.impactGain = 1;
      this.cinemaBanner = null;
      this.lastComboMilestone = 0;
      this.railPulseAt = -1;
      if (reset) { this.bankEtch?.reset(); this.lastBossBannerKey = ''; this.turnCueAt = -1; }
      this.lastImpact.fill(-1);
      this.nextSignature = 0;
      for (const cut of this.cuts) cut.start = -1;
      this.overdriveArt.reset();
      this.retired.clear();
      this.quietBoard = nextTurn;
      if (nextTurn) {
        for (const ft of engine.floatingTexts) {
          if (ft.active && !/(火种|^护盾 \+|抵伤|脉冲护盾)/.test(ft.text)) this.retired.set(ft, ft.life);
        }
        for (const beam of engine.lasers) if (beam.active) this.retired.set(beam, beam.life);
      }
    } else {
      for (const [obj, life] of this.retired) {
        if (!obj.active || obj.life > life) this.retired.delete(obj);
        else this.retired.set(obj, obj.life);
      }
      // A new touch can arrive before the engine's old squash timer expires.
      // Bring tile reactions back on a new impact, not on the launch itself.
      if (this.hitsThisFrame > 0) this.quietBoard = false;
    }
    this.previousEngine = engine;
    this.previousPhase = s.phase;
    this.previousWave = s.wave;
    this.previousRunTime = s.runDurationSec;
  }

  render(engine: GameEngine, dtSeconds: number, precomputedSnapshot?: GameSnapshot, covered = false): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const dt = clamp(Number.isFinite(dtSeconds) ? dtSeconds : 0, 0, 0.05);
    this.time += dt;
    const snapshot = precomputedSnapshot ?? engine.getSnapshot();
    const ink=(!this.trainingCourt&&snapshot.mode==='zen'&&!snapshot.protocol)?this.zenInk:null;
    if(ink){
      if(snapshot.phase==='FIRING')ink.sample(engine.balls);
      else if(snapshot.phase==='MENU')ink.reset();
      else ink.settle();
    }
    if (this.heroEffects) this.settleEffects(engine, snapshot);
    this.hitsThisFrame = 0;
    this.arcsThisFrame = 0;
    // WeChat paints an opaque lobby. Keep run-to-run bookkeeping above,
    // without building atlases, drawing tiles or shaking a hidden court.
    if (covered) {
      this.paintShakeX = this.paintShakeY = 0;
      this.cinemaBanner = null;
      if (snapshot.phase === 'MENU') {
        this.lastBossBannerKey = '';
        this.lastComboMilestone = 0;
      }
      return;
    }
    this.updateVfx(dt);

    this.currentWeapon = snapshot.equippedWeapon;
    this.denseSwarm = this.reducedEffects || snapshot.ballsInFlight >= (snapshot.fastForward ? 24 : 48);
    this.packedSwarm = snapshot.ballsInFlight >= 110;
    if (this.heroEffects) {
      // Hold onto a single vivid pop; ease out the exposure of overlapping
      // bursts instead of adding every spark on top of an already white patch.
      const load = this.particleCount + this.ringCount * 6 + this.splashCount * 4;
      const cap = this.reduceFlashes ? 0.44 : this.denseSwarm ? 0.68 : 1;
      this.impactGain = Math.min(this.impactGain + dt * 2.6, cap, clamp(1.2 - load / 135, 0.44, 1));
    }
    this.currentHeroHue = Number.isFinite(snapshot.heroInkHue) ? snapshot.heroInkHue : 84;

    // Clear full backing store in cyber-void
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070a16';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.heroEffects) this.drawCourtSurround(ctx);

    // Apply fitted board transform + camera shake
    const shakeX = this.shake > 0.08 ? (this.random() * 2 - 1) * this.shake : 0;
    const shakeY = this.shake > 0.08 ? (this.random() * 2 - 1) * this.shake : 0;
    this.paintShakeX = shakeX;
    this.paintShakeY = shakeY;
    ctx.setTransform(
      this.scale * this.dpr,
      0,
      0,
      this.scale * this.dpr,
      (this.offsetX + shakeX) * this.dpr,
      (this.offsetY + shakeY) * this.dpr,
    );

    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
      ctx.clip();

      const aiming = snapshot.phase === 'AIMING' && engine.aimPreview.valid;
      const focused = this.heroEffects && (aiming || this.denseSwarm || this.reduceFlashes);
      this.drawCourtBackdrop(ctx, snapshot, focused);
      if(snapshot.phase==='AIMING'||snapshot.phase==='FIRING')ink?.draw(ctx,this.reducedEffects||this.reduceFlashes,engine.aimPreview.valid);
      if (!focused) this.drawDynamicArenaLights(ctx);
      this.drawTiles(ctx, engine.board.tiles, snapshot);
      this.drawImpactSplashes(ctx);
      if (this.heroEffects && !this.reducedEffects) this.drawPierceCuts(ctx);
      this.drawCrystalShards(ctx);
      this.drawAimPreview(ctx, engine, snapshot);
      const angle = aiming || snapshot.phase === 'FIRING' ? engine.aimPreview.angle : -Math.PI / 2;
      drawLauncherArt(ctx, snapshot, angle, this.time, this.atlas, this.heroEffects, this.reduceFlashes);
      if (this.heroEffects && snapshot.protocol) {
        this.sealEcho.draw(ctx, snapshot, this.time, this.reduceFlashes || this.reducedEffects);
      }
      this.drawAdditiveElectricLayer(ctx, engine, snapshot);
      this.overdriveArt.draw(ctx,snapshot,this.time,this.reduceFlashes);
      this.drawFloatingTexts(ctx, engine, snapshot.mode === 'roguelite');
      this.updateAndDrawCinemaBanner(ctx, snapshot, dtSeconds, engine);
      this.drawVignetteAndElectricRails(ctx, snapshot);
      if (!this.trainingCourt && !aiming) {
        this.bankEtch?.draw(ctx, snapshot, this.time, null, this.reducedEffects || this.reduceFlashes);
      }
      if (!this.reduceFlashes) this.drawScreenFlash(ctx);
    } finally {
      ctx.restore();
    }
  }

  private triggerBanner(title: string, subtitle: string, accent: string, duration = 2.0): void {
    const maxLife = this.reducedEffects ? Math.min(1.4, duration) : duration;
    this.cinemaBanner = { title, subtitle, accent, life: maxLife, maxLife };
  }

  private updateAndDrawCinemaBanner(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot, dt: number, engine: GameEngine): void {
    if (snapshot.phase === 'MENU') {
      this.cinemaBanner = null;
      this.lastBossBannerKey = '';
      this.lastComboMilestone = 0;
      return;
    }

    // Detect Boss entrance & Protocol Wave 15 phase shifts without touching combat state
    if (snapshot.bossName && (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING')) {
      const pPhase = snapshot.protocol ? snapshot.protocol.phase : 0;
      const bossKey = `${snapshot.wave}:${snapshot.bossName}:${pPhase}`;
      if (bossKey !== this.lastBossBannerKey) {
        this.lastBossBannerKey = bossKey;
        if (snapshot.protocol && snapshot.wave === 15 && pPhase === 1) {
          this.triggerBanner('零界·噬星者 · 二阶段', '双继承机关重构部署', '#e879ff', 2.2);
        } else if (snapshot.protocol && snapshot.wave === 15 && pPhase === 2) {
          this.triggerBanner('零界·噬星者 · 弱点暴露', '防线崩塌，承受伤害 +40%！', '#c4ff28', 2.2);
        } else if (snapshot.protocol && snapshot.wave === 5) {
          this.triggerBanner('首领登场 · 裂轨守卫', '正面减伤 40% · 借侧墙反弹破甲', '#ff6b8a', 2.3);
        } else if (snapshot.protocol && snapshot.wave === 10) {
          this.triggerBanner('首领登场 · 万象主脑', '场上护卫为其回血 · 优先清卫', '#ff6b8a', 2.3);
        } else if (snapshot.protocol && snapshot.wave === 15) {
          this.triggerBanner('终章首领 · 零界·噬星者', '一阶段先打橙标怪破减伤', '#ff5d7d', 2.4);
        } else if (!engine.volleyComparison) {
          // A new angle reuses the same fight, not a fresh boss entrance.
          this.triggerBanner(`首领登场 · ${snapshot.bossName}`, '狂暴前击破核心', '#ff6b8a', 2.0);
        }
      }
    } else if (!snapshot.bossName) {
      this.lastBossBannerKey = '';
    }

    // Combo climax milestone (non-blocking)
    if (snapshot.phase === 'AIMING') {
      this.lastComboMilestone = 0;
    } else if (snapshot.phase === 'FIRING' && !this.cinemaBanner) {
      const milestone = snapshot.combo >= 200 ? 200 : snapshot.combo >= 100 ? 100 : snapshot.combo >= 50 ? 50 : 0;
      if (milestone > this.lastComboMilestone) {
        this.lastComboMilestone = milestone;
        if (this.heroEffects) this.railPulseAt = this.time;
        else this.triggerBanner(`${milestone} 连击高潮！`, '弹幕火力全开', '#58f8e0', 1.35);
      }
    }

    const b = this.cinemaBanner;
    if (!b) return;
    b.life -= dt;
    if (b.life <= 0) {
      this.cinemaBanner = null;
      return;
    }

    const progress = 1 - b.life / b.maxLife;
    const alpha = progress < 0.14 ? progress / 0.14 : progress > 0.78 ? (1 - progress) / 0.22 : 1;
    const slideOffset = this.reducedEffects ? 0 : progress < 0.14 ? (1 - progress / 0.14) * -28 : 0;
    if (this.heroEffects && snapshot.phase === 'AIMING' && engine.aimPreview.valid) return;
    const compact = this.heroEffects;
    const h = compact ? CELL_SIZE - 2 : 58;
    // Use a free row, not the boss's face or the first two rows of targets.
    if (compact && b.y === undefined) {
      let best = Infinity;
      for (const row of [6, 7, 5, 8, 4, 3, 2, 1, 9]) {
        let covered = 0;
        for (const tile of engine.board.tiles) {
          if (tile.row <= row && row < tile.row + tile.heightCells) covered += tile.kind === 'boss_core' ? 100 : tile.widthCells;
        }
        if (covered < best) { b.y = GRID_OFFSET_Y + row * CELL_SIZE + 1; best = covered; }
        if (!covered) break;
      }
    }
    const y = b.y ?? 132;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const grad = ctx.createLinearGradient(0, y, BOARD_WIDTH, y);
    grad.addColorStop(0, 'rgba(10, 15, 34, 0)');
    grad.addColorStop(0.12, 'rgba(14, 20, 44, 0.90)');
    grad.addColorStop(0.88, 'rgba(14, 20, 44, 0.90)');
    grad.addColorStop(1, 'rgba(10, 15, 34, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, BOARD_WIDTH, h);

    ctx.fillStyle = b.accent;
    ctx.fillRect(24, y, BOARD_WIDTH - 48, 2.2);
    ctx.fillRect(24, y + h - 2.2, BOARD_WIDTH - 48, 2.2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 17px sans-serif';
    ctx.fillText(b.title, BOARD_WIDTH * 0.5 + slideOffset, y + (compact ? 13 : 21), BOARD_WIDTH - 44);
    ctx.fillStyle = b.accent;
    ctx.font = compact ? '800 14px sans-serif' : '800 12px sans-serif';
    ctx.fillText(b.subtitle, BOARD_WIDTH * 0.5 - slideOffset * 0.5, y + (compact ? 32 : 43), BOARD_WIDTH - 44);
    ctx.restore();
  }

  setViewportPadding(topCssPx: number, bottomCssPx: number): void {
    this.padTop = Math.max(0, topCssPx);
    this.padBottom = Math.max(0, bottomCssPx);
    this.updateTransformMetrics(this.cssWidth, this.cssHeight, this.dpr);
  }

  private updateTransformMetrics(cssWidth: number, cssHeight: number, dpr: number): void {
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    this.dpr = Math.max(1, dpr);
    const availH = Math.max(240, this.cssHeight - this.padTop - this.padBottom);
    this.scale = Math.min(this.cssWidth / BOARD_WIDTH, availH / BOARD_HEIGHT);
    this.offsetX = (this.cssWidth - BOARD_WIDTH * this.scale) * 0.5;
    this.offsetY = this.padTop + (availH - BOARD_HEIGHT * this.scale) * 0.5;
  }

  private addShake(amount: number): void {
    if (this.reduceFlashes) return;
    if (this.heroEffects) {
      // Camera offsets are CSS pixels. A small phone should not shake by
      // twice the width of the same block on a larger screen.
      const kick = Math.min(4.5, amount * 0.54) * Math.min(this.scale, 1);
      this.shake = Math.max(this.shake, kick);
    } else this.shake = Math.min(13.5, Math.max(this.shake, amount * 0.85) + amount * 0.28);
  }

  private spawnRadialSparks(
    x: number,
    y: number,
    count: number,
    baseHue: number,
    minSpeed: number,
    maxSpeed: number,
    minSize: number,
    maxSize: number,
    minLife: number,
    maxLife: number,
    streak = false,
  ): void {
    if (this.reducedEffects) count = Math.min(4, Math.floor(count / 3));
    else if (this.reduceFlashes) count = Math.min(8, Math.ceil(count / 2));
    else if (this.heroEffects && this.particleCount > 72) count = Math.max(2, Math.ceil(count / 2));
    const capacity = this.limits.sparks;
    for (let i = 0; i < count; i++) {
      let p: Particle;
      if (this.particleCount < capacity) {
        p = this.particles[this.particleCount++]!;
      } else {
        p = this.particles[this.particleCursor % capacity]!;
        this.particleCursor++;
      }
      const angle = this.random() * Math.PI * 2;
      const speed = lerp(minSpeed, maxSpeed, this.random());
      const life = lerp(minLife, maxLife, this.random());
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = life;
      p.maxLife = life;
      p.size = lerp(minSize, maxSize, this.random());
      p.hue = (baseHue + (this.random() - 0.5) * 24 + 360) % 360;
      p.streak = streak;
    }
  }

  private spawnCrystalShards(
    x: number,
    y: number,
    count: number,
    baseHue: number,
    scaleMult = 1,
  ): void {
    if (this.reducedEffects) count = Math.min(count, 3);
    const capacity = this.limits.shards;
    for (let i = 0; i < count; i++) {
      let s: CrystalShard;
      if (this.shardCount < capacity) {
        s = this.shards[this.shardCount++]!;
      } else {
        s = this.shards[this.shardCursor % capacity]!;
        this.shardCursor++;
      }
      const angle = this.random() * Math.PI * 2;
      const speed = lerp(90, 290, this.random()) * scaleMult;
      const life = lerp(0.3, 0.65, this.random());
      s.x = x + (this.random() - 0.5) * 14;
      s.y = y + (this.random() - 0.5) * 14;
      s.vx = Math.cos(angle) * speed;
      s.vy = Math.sin(angle) * speed - 45;
      s.rot = this.random() * Math.PI * 2;
      s.vrot = (this.random() - 0.5) * 16;
      s.size = lerp(3.4, 6.8, this.random()) * scaleMult;
      s.life = life;
      s.maxLife = life;
      s.hue = (baseHue + (this.random() - 0.5) * 22 + 360) % 360;
    }
  }

  private spawnRing(
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    life: number,
    hue: number,
    chromatic = false,
  ): void {
    let r: ShockwaveRing;
    const capacity = this.limits.rings;
    if (this.ringCount < capacity) {
      r = this.rings[this.ringCount++]!;
    } else {
      r = this.rings[this.ringCursor % capacity]!;
      this.ringCursor++;
    }
    r.x = x;
    r.y = y;
    r.radius = radius;
    r.maxRadius = maxRadius;
    r.life = life;
    r.maxLife = life;
    r.hue = hue;
    r.chromatic = chromatic && !this.reduceFlashes;
  }

  private spawnArc(x1: number, y1: number, x2: number, y2: number, life: number): void {
    let a: LightningArc;
    const capacity = this.limits.arcs;
    if (this.arcCount < capacity) {
      a = this.arcs[this.arcCount++]!;
    } else {
      a = this.arcs[this.arcCursor % capacity]!;
      this.arcCursor++;
    }
    a.x1 = x1;
    a.y1 = y1;
    a.x2 = x2;
    a.y2 = y2;
    a.life = life;
    a.maxLife = life;
    a.seed = this.arcSeedCounter++;
  }

  private spawnSweepBar(y: number, vy: number, life: number, hue: number): void {
    if (this.reduceFlashes) return;
    let bar: SweepBar;
    if (this.sweepBarCount < MAX_SWEEP_BARS) {
      bar = this.sweepBars[this.sweepBarCount++]!;
    } else {
      bar = this.sweepBars[this.sweepBarCursor % MAX_SWEEP_BARS]!;
      this.sweepBarCursor++;
    }
    bar.y = y;
    bar.vy = vy;
    bar.life = life;
    bar.maxLife = life;
    bar.hue = hue;
  }

  private spawnFlare(x: number, y: number, size: number, life: number, hue: number): void {
    if (this.reduceFlashes) return;
    let f: StarFlare;
    const capacity = this.limits.flares;
    if (this.flareCount < capacity) {
      f = this.flares[this.flareCount++]!;
    } else {
      f = this.flares[this.flareCursor % capacity]!;
      this.flareCursor++;
    }
    f.x = x;
    f.y = y;
    f.size = size;
    f.life = life;
    f.maxLife = life;
    f.hue = hue;
    f.rot = this.random() * Math.PI * 0.5;
  }

  private spawnLightFlash(
    x: number,
    y: number,
    radius: number,
    life: number,
    hue: number,
    intensity: number,
  ): void {
    if (this.reduceFlashes) return;
    let lf: LightFlash;
    const capacity = this.limits.lights;
    if (this.lightFlashCount < capacity) {
      lf = this.lightFlashes[this.lightFlashCount++]!;
    } else {
      lf = this.lightFlashes[this.lightFlashCursor % capacity]!;
      this.lightFlashCursor++;
    }
    lf.x = x;
    lf.y = y;
    lf.radius = radius;
    lf.life = life;
    lf.maxLife = life;
    lf.hue = hue;
    lf.intensity = intensity;
  }

  private updateVfx(dt: number): void {
    if (this.shake > 0) {
      this.shake *= Math.exp(-17 * dt);
      if (this.shake < 0.05) this.shake = 0;
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.85);
    }
    if (this.rainbowFlash > 0) {
      this.rainbowFlash = Math.max(0, this.rainbowFlash - dt * 1.6);
    }

    const drag = Math.exp(-4.6 * dt);

    let i = 0;
    while (i < this.particleCount) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        const last = --this.particleCount;
        if (i !== last) {
          this.particles[i] = this.particles[last]!;
          this.particles[last] = p;
        }
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
      i++;
    }

    i = 0;
    while (i < this.shardCount) {
      const s = this.shards[i]!;
      s.life -= dt;
      if (s.life <= 0) {
        const last = --this.shardCount;
        if (i !== last) {
          this.shards[i] = this.shards[last]!;
          this.shards[last] = s;
        }
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 320 * dt;
      s.vx *= Math.exp(-2.4 * dt);
      s.rot += s.vrot * dt;
      i++;
    }

    i = 0;
    while (i < this.splashCount) {
      const sp = this.splashes[i]!;
      sp.life -= dt;
      if (sp.life <= 0) {
        const last = --this.splashCount;
        if (i !== last) {
          this.splashes[i] = this.splashes[last]!;
          this.splashes[last] = sp;
        }
        continue;
      }
      i++;
    }

    i = 0;
    while (i < this.ringCount) {
      const r = this.rings[i]!;
      r.life -= dt;
      if (r.life <= 0) {
        const last = --this.ringCount;
        if (i !== last) {
          this.rings[i] = this.rings[last]!;
          this.rings[last] = r;
        }
        continue;
      }
      i++;
    }

    i = 0;
    while (i < this.arcCount) {
      const a = this.arcs[i]!;
      a.life -= dt;
      if (a.life <= 0) {
        const last = --this.arcCount;
        if (i !== last) {
          this.arcs[i] = this.arcs[last]!;
          this.arcs[last] = a;
        }
        continue;
      }
      i++;
    }

    i = 0;
    while (i < this.sweepBarCount) {
      const b = this.sweepBars[i]!;
      b.life -= dt;
      if (b.life <= 0) {
        const last = --this.sweepBarCount;
        if (i !== last) {
          this.sweepBars[i] = this.sweepBars[last]!;
          this.sweepBars[last] = b;
        }
        continue;
      }
      b.y += b.vy * dt;
      i++;
    }

    i = 0;
    while (i < this.flareCount) {
      const f = this.flares[i]!;
      f.life -= dt;
      if (f.life <= 0) {
        const last = --this.flareCount;
        if (i !== last) {
          this.flares[i] = this.flares[last]!;
          this.flares[last] = f;
        }
        continue;
      }
      f.rot += dt * 1.5;
      i++;
    }

    i = 0;
    while (i < this.lightFlashCount) {
      const lf = this.lightFlashes[i]!;
      lf.life -= dt;
      if (lf.life <= 0) {
        const last = --this.lightFlashCount;
        if (i !== last) {
          this.lightFlashes[i] = this.lightFlashes[last]!;
          this.lightFlashes[last] = lf;
        }
        continue;
      }
      i++;
    }

    for (let m = 0; m < this.starMotes.length; m++) {
      const mote = this.starMotes[m]!;
      mote.y -= mote.speed * dt;
      if (mote.y < -6) mote.y = BOARD_HEIGHT + 6;
    }
  }

  private trainingCourt: CourtLook|null = null;
  setTrainingCourt(look:CourtLook|null){this.trainingCourt=look;}

  // The entrance continues up behind the native capsule. Nothing here is
  // projected onto the collision grid. On short phones the lateral margins
  // inherit the same glass color, with no moving target-like details.
  private drawCourtSurround(ctx: CanvasRenderingContext2D): void {
    const w=this.canvas.width, h=this.canvas.height, top=Math.ceil(this.offsetY*this.dpr);
    const side=Math.max(0,Math.ceil(this.offsetX*this.dpr));
    const base=Math.floor((this.offsetY+BOARD_HEIGHT*this.scale)*this.dpr);
    ctx.fillStyle='#101a34';
    ctx.fillRect(0,0,w,top);
    if(side>0){
      ctx.fillRect(0,top,side,base-top);
      ctx.fillRect(w-side,top,side,base-top);
    }
    ctx.fillRect(0,base,w,h-base);
    if(this.reducedEffects || top<4)return;
    const photo=getArtImage('skyline');
    if(!photo)return;
    const sh=Math.min(photo.height,photo.width*top/w);
    ctx.save();ctx.globalAlpha=.38;
    ctx.drawImage(photo,0,Math.min(photo.height-sh,photo.height*.70-sh*.52),photo.width,sh,0,0,w,top);
    ctx.restore();
  }

  private drawCourtBackdrop(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot, focused: boolean): void {
    const isBoss = snapshot.bossTurnsLeft !== null;
    const fever = this.heroEffects && snapshot.phase !== 'FIRING' ? 0 : clamp((snapshot.combo - 10) / 30, 0, 1);

    // 1. Clean AAA Night-Stadium Concrete Skatepark Court (`arena_court.jpg`)
    const courtImg = getArtImage('arena_court');
    if (courtImg) {
      ctx.drawImage(courtImg, 0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 0, BOARD_HEIGHT);
      bg.addColorStop(0, '#131d3b');
      bg.addColorStop(1, '#0b1024');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    }

    // A distant city through the lower glass. Keep it stationary, behind the
    // ink, grid, pickups and aim guide. Never modulate it as a player drags.
    if (this.heroEffects && !this.reducedEffects) {
      const glass=getArtImage('skyline');
      if(glass){
        const height=BOARD_WIDTH*glass.height/glass.width;
        ctx.save();ctx.globalAlpha=.115;
        ctx.drawImage(glass,0,BOARD_HEIGHT-height,BOARD_WIDTH,height);
        ctx.restore();
      }
    }
    const auroraA = !focused && this.atlas.getBloomSprite(isBoss ? 345 : this.currentHeroHue);
    const auroraB = !focused && this.atlas.getBloomSprite(isBoss ? 270 : 185);
    if (auroraA && auroraB) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.2 + fever * 0.14;
      const ax = BOARD_WIDTH * 0.32 + Math.sin(this.time * 0.38) * 44;
      const ay = BOARD_HEIGHT * 0.28 + Math.cos(this.time * 0.3) * 32;
      ctx.drawImage(auroraA, ax - 180, ay - 180, 360, 360);

      ctx.globalAlpha = 0.16 + fever * 0.1;
      const bx = BOARD_WIDTH * 0.72 + Math.cos(this.time * 0.34) * 40;
      const by = BOARD_HEIGHT * 0.6 + Math.sin(this.time * 0.26) * 36;
      ctx.drawImage(auroraB, bx - 165, by - 165, 330, 330);
      ctx.restore();
    }

    if (this.heroEffects) courtLight(ctx,this.trainingCourt ?? (snapshot.protocol?'protocol':snapshot.mode==='zen'?'zen':'crisis'),focused);

    // 3. Subtle rising electric energy dust motes (batched into 2 paths to cut per-frame draw calls)
    if (!focused) {
      const moteHue = isBoss ? 345 : this.currentHeroHue;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
      ctx.fillStyle = hsla(moteHue, 100, 78, 0.22 + 0.22 * pulse);
      ctx.beginPath();
      for (let i = 0; i < this.starMotes.length; i += 2) {
        const m = this.starMotes[i]!;
        ctx.moveTo(m.x + m.radius, m.y);
        ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = hsla(moteHue, 100, 78, 0.44 - 0.22 * pulse);
      ctx.beginPath();
      for (let i = 1; i < this.starMotes.length; i += 2) {
        const m = this.starMotes[i]!;
        ctx.moveTo(m.x + m.radius, m.y);
        ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // 4. Crisp faint tactical tile grid guide
    const gridRight = GRID_OFFSET_X + GRID_PIXEL_W;
    const gridBottom = GRID_OFFSET_Y + GRID_PIXEL_H;
    ctx.strokeStyle = isBoss ? 'rgba(255, 76, 120, 0.11)' : 'rgba(110, 224, 255, 0.085)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= GRID_COLS; c++) {
      const gx = GRID_OFFSET_X + c * CELL_SIZE;
      ctx.moveTo(gx, GRID_OFFSET_Y);
      ctx.lineTo(gx, gridBottom);
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      const gy = GRID_OFFSET_Y + r * CELL_SIZE;
      ctx.moveTo(GRID_OFFSET_X, gy);
      ctx.lineTo(gridRight, gy);
    }
    ctx.stroke();

    // 5. Animated caution laser danger line across row 10
    if (snapshot.dangerWarning) {
      const dangerPulse = this.reduceFlashes ? 0.8 : 0.45 + 0.45 * Math.sin(this.time * 10);
      const row10Y = GRID_OFFSET_Y + 10 * CELL_SIZE;

      const warnGrad = ctx.createLinearGradient(0, row10Y, 0, row10Y + CELL_SIZE);
      warnGrad.addColorStop(0, `rgba(255, 36, 84, ${(0.28 * dangerPulse).toFixed(3)})`);
      warnGrad.addColorStop(1, `rgba(255, 36, 84, ${(0.04 * dangerPulse).toFixed(3)})`);
      ctx.fillStyle = warnGrad;
      ctx.fillRect(GRID_OFFSET_X, row10Y, GRID_PIXEL_W, CELL_SIZE);

      ctx.save();
      ctx.strokeStyle = `rgba(255, 58, 108, ${(0.72 + 0.26 * dangerPulse).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([12, 6]);
      ctx.lineDashOffset = -this.time * 52;
      ctx.beginPath();
      ctx.moveTo(GRID_OFFSET_X - 4, row10Y);
      ctx.lineTo(gridRight + 4, row10Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 6. Electric launch rail accent at LAUNCH_Y
    const railHue = snapshot.overdriveArmed ? 45 : this.currentHeroHue;
    ctx.strokeStyle = hsla(railHue, 100, 62, 0.85);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(14, LAUNCH_Y);
    ctx.lineTo(BOARD_WIDTH - 14, LAUNCH_Y);
    ctx.stroke();
  }

  private drawDynamicArenaLights(ctx: CanvasRenderingContext2D): void {
    if (this.lightFlashCount === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.lightFlashCount; i++) {
      const lf = this.lightFlashes[i]!;
      const alpha = clamp(lf.life / Math.max(0.001, lf.maxLife), 0, 1) * lf.intensity * this.impactGain;
      const bloom = this.atlas.getBloomSprite(lf.hue);
      if (bloom) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(bloom, lf.x - lf.radius, lf.y - lf.radius, lf.radius * 2, lf.radius * 2);
      }
    }
    ctx.restore();
  }

  private drawTiles(ctx: CanvasRenderingContext2D, tiles: Tile[], snapshot: GameSnapshot): void {
    const settled = this.heroEffects && this.quietBoard;
    const flash = !this.heroEffects ? 1 : settled ? 0 : this.reduceFlashes ? 0.15 : this.impactGain;
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i]!;
      const x = GRID_OFFSET_X + tile.col * CELL_SIZE + 2;
      const y = GRID_OFFSET_Y + tile.row * CELL_SIZE + 2;
      const w = tile.widthCells * CELL_SIZE - 4;
      const h = tile.heightCells * CELL_SIZE - 4;
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const kick = settled ? 0 : tile.squash * (this.denseSwarm || this.reduceFlashes ? 0.14 : 0.36);

      ctx.save();
      try {
        ctx.translate(cx, cy);
        if (kick) ctx.scale(1 + kick, 1 - kick * 0.68);
        drawTileArtwork(ctx, tile, w, h, this.reduceFlashes ? 0 : this.time, snapshot.bossTurnsLeft, this.atlas, flash);
      } finally {
        ctx.restore();
      }
    }
    if (snapshot.mode !== 'roguelite') return;
    for (const t of tiles) {
      const breach = pendingBreach(t);
      if (!breach && (!t.chargeTurns || t.hp <= (t.burnStacks ?? 0) * 2)) continue;
      const due = breach || t.chargeTurns === 1;
      const label = breach ? '↓−' + breach : due ? '⚡−' + t.chargeDamage : '⚡' + t.chargeTurns + '轮';
      const x = GRID_OFFSET_X + (t.col + t.widthCells / 2) * CELL_SIZE;
      const y = GRID_OFFSET_Y + t.row * CELL_SIZE + 9;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = due ? '#c81a48' : '#ffcf50';
      ctx.strokeStyle = '#1b1029';
      ctx.lineWidth = 2;
      traceRoundedRect(ctx, -19, -9, 38, 18, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = due ? '#fff' : '#261536';
      ctx.font = '900 13px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0, 34);
      ctx.restore();
    }
  }

  /** Renders snappy transient liquid paint splashes that burst on impact and dissolve cleanly. */
  private drawPierceCuts(ctx: CanvasRenderingContext2D): void {
    for (const cut of this.cuts) {
      const t=(this.time-cut.start)/.19;
      if (t<0 || t>=1) continue;
      const len=9+13*t;
      ctx.save();
      ctx.translate(cut.x,cut.y);
      ctx.rotate(-.76);
      ctx.globalAlpha=(1-t)*.92;
      ctx.fillStyle='#ae83ff';
      ctx.beginPath(); ctx.moveTo(-len,0); ctx.lineTo(2,-3); ctx.lineTo(len,0);
      ctx.lineTo(-2,3); ctx.closePath(); ctx.fill();
      ctx.fillStyle='#97fff1';
      ctx.fillRect(-len*.65,-.8,len*1.4,1.6);
      ctx.restore();
    }
  }

  private drawImpactSplashes(ctx: CanvasRenderingContext2D): void {
    if (this.splashCount === 0) return;
    ctx.save();
    for (let i = 0; i < this.splashCount; i++) {
      const sp = this.splashes[i]!;
      const t = 1 - clamp(sp.life / Math.max(0.001, sp.maxLife), 0, 1);
      // Fast pop-out on first 30% of lifetime, then crisp fade-out
      const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
      const r = lerp(sp.radius, sp.maxRadius, easeOut);
      const alpha = (t < 0.22 ? 0.82 : (1 - (t - 0.22) / 0.78) * 0.82) * this.impactGain;
      if (alpha <= 0.02) continue;

      drawInkSplat(ctx, sp.x, sp.y, r, sp.hue, sp.seed, alpha);
      if (sp.impactWeapon && !this.denseSwarm) {
        drawHitMark(ctx, sp.impactWeapon, sp.x, sp.y, r, alpha);
      }

      // Juicy wet specular glint on the splash peak
      if (!this.reduceFlashes && t < 0.6) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x - r * 0.25, sp.y - r * 0.25, Math.max(1.5, r * 0.18), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawCrystalShards(ctx: CanvasRenderingContext2D): void {
    if (this.shardCount === 0) return;
    ctx.save();
    for (let i = 0; i < this.shardCount; i++) {
      const s = this.shards[i]!;
      const alpha = clamp(s.life / Math.max(0.001, s.maxLife), 0, 1) * this.impactGain;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = alpha;

      const r = s.size;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.72, r * 0.25);
      ctx.lineTo(-r * 0.4, r * 0.85);
      ctx.lineTo(-r * 0.78, -r * 0.15);
      ctx.closePath();

      ctx.fillStyle = hsla(s.hue, 100, 70, 0.82);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawAimPreview(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    snapshot: GameSnapshot,
  ): void {
    if (snapshot.phase !== 'AIMING' || !engine.aimPreview.valid) return;
    const guide = this.aimGuide?.(engine.aimPreview, snapshot, engine.board.tiles);
    const pts = guide?.points ?? engine.aimPreview.points;
    if (pts.length < 2) return;
    const radius = guide?.radius ?? BALL_RADIUS;
    const time = COHESION && this.reducedEffects ? 0 : this.time;
    const swallowed = guide?.first?.kind === 'black_hole';
    const wallLock = snapshot.protocol?.wall ?? 0;
    // A pass-through device can terminate our honest visual forecast before
    // a penalty wall. Never suppress the original warning in that case.
    const wallCheck = guide?.through ?? pts[1]!;
    if (!this.trainingCourt) this.bankEtch?.draw(ctx, snapshot, this.time, wallCheck.x, this.reducedEffects || this.reduceFlashes);
    const hitsLockedWall =
      (wallLock < 0 && wallCheck.x <= radius + 1.5) ||
      (wallLock > 0 && wallCheck.x >= BOARD_WIDTH - radius - 1.5);
    const aimHue = hitsLockedWall || swallowed ? 352 : snapshot.overdriveBoost ? coreLight(snapshot.starterCore).hue : snapshot.overdriveArmed ? 45 : this.currentHeroHue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (wallLock !== 0) {
      const wx = wallLock < 0 ? 3 : BOARD_WIDTH - 3;
      ctx.beginPath();
      ctx.moveTo(wx, GRID_OFFSET_Y);
      ctx.lineTo(wx, LAUNCH_Y - 12);
      ctx.strokeStyle = hsla(352, 95, 60, hitsLockedWall ? 0.85 : 0.42);
      ctx.lineWidth = hitsLockedWall ? 5 : 3;
      ctx.stroke();
    }

    // Luminous optical laser sheath
    ctx.beginPath();
    ctx.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i]!.x, pts[i]!.y);
    }
    ctx.strokeStyle = hsla(aimHue, 100, 62, 0.3);
    ctx.lineWidth = 7.5;
    ctx.stroke();

    ctx.setLineDash([7, 8]);
    ctx.lineDashOffset = -time * 62;
    ctx.strokeStyle = hsla(aimHue, 100, 84, 0.94);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.setLineDash([]);

    if (guide?.through) {
      // Dim continuation through pass-through devices. No second reticle:
      // a beam or clone can clear the next brick before the lead ball does.
      ctx.beginPath();
      ctx.moveTo(pts[1]!.x, pts[1]!.y);
      ctx.lineTo(guide.through.x, guide.through.y);
      ctx.setLineDash([2, 7]);
      ctx.lineDashOffset = 0;
      ctx.strokeStyle = hsla(aimHue, 100, 84, 0.62);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Marching luminous energy orbs along trajectory
    const step = 22;
    const phase = (time * 62) % step;
    for (let seg = 0; seg < pts.length - 1; seg++) {
      const ax = pts[seg]!.x;
      const ay = pts[seg]!.y;
      const bx = pts[seg + 1]!.x;
      const by = pts[seg + 1]!.y;
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (len < 4) continue;
      const ux = dx / len;
      const uy = dy / len;
      for (let d = phase; d < len - 6; d += step) {
        const px = ax + ux * d;
        const py = ay + uy * d;
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }

    // Rotating electric target lock reticle
    const hit = pts[1]!;
    const reticleR = radius + 6 + (COHESION && this.reduceFlashes ? 0 : Math.sin(time * 8) * 1.1);
    ctx.save();
    ctx.translate(hit.x, hit.y);
    if (!swallowed && !guide?.uncertainty) ctx.rotate(time * 2.6);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = hsla(aimHue, 100, 72, 0.45);
    ctx.fill();

    if (guide?.uncertainty) ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, reticleR, 0, Math.PI * 2);
    ctx.strokeStyle = hsla(aimHue, 100, 76, 0.96);
    ctx.lineWidth = 1.8;
    ctx.stroke();

    if (swallowed || guide?.uncertainty) {
      // The first ball can be eaten even if later balls pass through.
      // A broken circle on an uncertain seam is not a guaranteed rebound.
      if (swallowed) {
        ctx.beginPath();
        ctx.moveTo(-5, -5); ctx.lineTo(5, 5);
        ctx.moveTo(5, -5); ctx.lineTo(-5, 5);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(-reticleR - 3.5, 0);
    ctx.lineTo(-reticleR + 2, 0);
    ctx.moveTo(reticleR - 2, 0);
    ctx.lineTo(reticleR + 3.5, 0);
    ctx.moveTo(0, -reticleR - 3.5);
    ctx.lineTo(0, -reticleR + 2);
    ctx.moveTo(0, reticleR - 2);
    ctx.lineTo(0, reticleR + 3.5);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  private drawAdditiveElectricLayer(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    snapshot: GameSnapshot,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const heroHue = Number.isFinite(snapshot.heroInkHue) ? snapshot.heroInkHue : this.currentHeroHue;
    const phantomHue = (heroHue + 165) % 360;

    // Avoid washing out the playfield when hundreds of paths overlap.
    const balls = engine.balls;
    const denseSwarm = this.denseSwarm;
    if (denseSwarm || this.heroEffects) ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i]!;
      if (!ball.active) continue;

      let skinHue = heroHue;
      switch (snapshot.ballSkin) {
        case 'prism_rainbow':
          skinHue = (Math.floor((this.reduceFlashes ? 0 : this.time * 24) + ball.id * 3) * 10) % 360;
          break;
        case 'cyber_gold':
          skinHue = 46;
          break;
        case 'sakura_pop':
          skinHue = ball.id % 2 === 0 ? 332 : 186;
          break;
        case 'toxic_plasma':
          skinHue = 104;
          break;
        case 'void_star':
          skinHue = ball.id % 2 === 0 ? 276 : 196;
          break;
        default:
          skinHue = heroHue;
          break;
      }
      if (snapshot.ballSkin === 'default') {
        if (snapshot.equippedWeapon === 'dual_squelcher') {
          const side = ball.launchSide || (ball.id % 2 === 0 ? -1 : 1);
          skinHue = side < 0 ? 326 : 186;
        } else if (snapshot.equippedWeapon === 'splat_nozzle') {
          skinHue = ball.hue;
        } else if (snapshot.equippedWeapon === 'heavy_roller') {
          skinHue = 320;
        } else if (snapshot.equippedWeapon === 'thunderfury_nozzle') {
          skinHue = 198;
        } else if (snapshot.equippedWeapon === 'hellfire_cannon') {
          skinHue = 16;
        }
      }
      const hue = snapshot.protocol && ball.isOverdrive ? coreLight(snapshot.starterCore).hue : shotHue(ball, skinHue, phantomHue);
      const n = Math.min(ball.trailCount, ball.trailX.length, ball.trailY.length);

      ctx.globalAlpha = ball.isPhantom ? 0.82 : 1;
      if (n >= 2) {
        if (denseSwarm) {
          // Trail index 0 is the newest point. Keep bends visible after a rebound.
          const tailIdx = Math.min(this.packedSwarm ? 2 : 4, n - 1);
          ctx.beginPath();
          ctx.moveTo(ball.trailX[tailIdx]!, ball.trailY[tailIdx]!);
          for (let k = tailIdx - 1; k >= 0; k--) ctx.lineTo(ball.trailX[k]!, ball.trailY[k]!);
          ctx.strokeStyle = hsla(hue, 100, 66, this.packedSwarm ? 0.24 : 0.44);
          ctx.lineWidth = ball.radius * (this.packedSwarm ? 0.72 : 1.12);
          ctx.stroke();
        } else {
          const mid = Math.floor(n * 0.5);

          ctx.beginPath();
          for (let k = 0; k <= mid; k++) {
            const idx = n - 1 - k;
            const px = ball.trailX[idx]!;
            const py = ball.trailY[idx]!;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = hsla(hue, 100, 66, ball.isPhantom ? 0.18 : 0.3);
          ctx.lineWidth = ball.radius * 0.9;
          ctx.stroke();

          ctx.beginPath();
          for (let k = mid; k < n; k++) {
            const idx = n - 1 - k;
            const px = ball.trailX[idx]!;
            const py = ball.trailY[idx]!;
            if (k === mid) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.lineTo(ball.x, ball.y);
          ctx.strokeStyle = hsla(hue, 100, 74, ball.isPhantom ? 0.42 : 0.6);
          ctx.lineWidth = ball.radius * 1.55;
          ctx.stroke();

          ctx.strokeStyle = `rgba(255, 255, 255, ${ball.isPhantom ? 0.32 : 0.65})`;
          ctx.lineWidth = Math.max(1.3, ball.radius * 0.48);
          ctx.stroke();
        }
      }

      if (this.heroEffects) {
        // Paint all of the trails first. A later trail must never cover the
        // previous projectile, especially when primaries share the same path.
        if (!denseSwarm) {
          const glow = this.atlas.getBloomSprite(hue);
          if (glow) {
            const r = ball.radius * 2.6;
            ctx.globalAlpha = ball.isPhantom ? 0.24 : 0.46;
            ctx.drawImage(glow, ball.x - r, ball.y - r, r * 2, r * 2);
            ctx.globalAlpha = ball.isPhantom ? 0.82 : 1;
          }
          drawShotTail(ctx, snapshot.heroId, snapshot.equippedWeapon, ball);
        }
        continue;
      }
      if (!denseSwarm && (ball.isMagmaShell || ball.isVoltOrb || ball.isHeavySlug)) {
        // The symbol follows the actual shot flag, not a frame or pool index.
        ctx.save();
        ctx.translate(ball.x, ball.y);
        ctx.rotate(Math.atan2(ball.vy, ball.vx));
        ctx.strokeStyle = ball.isVoltOrb ? '#82edff' : ball.isMagmaShell ? '#ff9556' : '#ffd693';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        if (ball.isVoltOrb) {
          ctx.moveTo(-3, -4); ctx.lineTo(-11, -7); ctx.lineTo(-9, 1);
          ctx.lineTo(-19, -4); ctx.lineTo(-24, 1);
        } else if (ball.isMagmaShell) {
          ctx.moveTo(-2, -5); ctx.quadraticCurveTo(-9, -9, -18, -4);
          ctx.moveTo(-2, 5); ctx.quadraticCurveTo(-10, 9, -15, 5);
        } else {
          ctx.arc(0, 0, ball.radius + 1.5, -1.8, 1.8);
        }
        ctx.stroke();
        ctx.restore();
      }
      const orb = this.atlas.getOrbSprite(hue);
      if (orb) {
        const size = ball.radius * (this.packedSwarm ? 4.2 : ball.isOverdrive ? 6.8 : 5.4);
        ctx.drawImage(orb, ball.x - size * 0.5, ball.y - size * 0.5, size, size);
      } else {
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
        ctx.fillStyle = hsl(hue, 100, 78);
        ctx.fill();
      }
    }
    // Keep sparse glints luminous, but don't add overlapping laser cores,
    // shock rings and bright spray all the way to flat white.
    ctx.globalCompositeOperation = this.heroEffects ? 'source-over' : 'lighter';
    ctx.globalAlpha = (this.packedSwarm ? 0.48 : denseSwarm ? 0.75 : 1) * this.impactGain;

    // 2. Triple-core plasma LaserBeams
    const lasers = engine.lasers;
    ctx.lineCap = 'round';
    for (let i = 0; i < lasers.length; i++) {
      const l = lasers[i]!;
      if (!l.active || this.retired.has(l)) continue;
      const alpha = clamp(l.life / Math.max(0.001, l.maxLife), 0, 1);

      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.strokeStyle = hsla(l.hue, 100, 58, alpha * 0.6);
      ctx.lineWidth = l.width * (1.1 + 0.65 * alpha);
      ctx.stroke();

      ctx.strokeStyle = hsla(l.hue, 100, 82, alpha * 0.94);
      ctx.lineWidth = Math.max(3.5, l.width * 0.48);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2, l.width * 0.22);
      ctx.stroke();
    }

    // 3. Sweeping horizontal electric shockwave bars
    for (let i = 0; i < this.sweepBarCount; i++) {
      const b = this.sweepBars[i]!;
      const alpha = clamp(b.life / Math.max(0.001, b.maxLife), 0, 1);

      ctx.beginPath();
      ctx.moveTo(0, b.y);
      ctx.lineTo(BOARD_WIDTH, b.y);
      ctx.strokeStyle = hsla(b.hue, 100, 66, alpha * 0.6);
      ctx.lineWidth = 18 * alpha + 4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 4. Dual-ring chromatic shockwaves
    for (let i = 0; i < this.ringCount; i++) {
      const r = this.rings[i]!;
      const t = 1 - clamp(r.life / Math.max(0.001, r.maxLife), 0, 1);
      const easeOut = 1 - (1 - t) * (1 - t);
      const radius = lerp(r.radius, r.maxRadius, easeOut);
      const alpha = (1 - t) * 0.92;

      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = hsla(r.hue, 100, 74, alpha);
      ctx.lineWidth = 3.2 * (1 - t) + 0.9;
      ctx.stroke();

      if (r.chromatic && radius > 10) {
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius * 0.88, 0, Math.PI * 2);
        ctx.strokeStyle = hsla((r.hue + 145) % 360, 100, 76, alpha * 0.6);
        ctx.lineWidth = 1.6 * (1 - t) + 0.5;
        ctx.stroke();
      }
    }

    // 5. High-voltage forked lightning arcs
    const flickerBucket = this.reduceFlashes ? 0 : Math.floor(this.time * 36);
    for (let i = 0; i < this.arcCount; i++) {
      const a = this.arcs[i]!;
      const alpha = clamp(a.life / Math.max(0.001, a.maxLife), 0, 1);
      const dx = a.x2 - a.x1;
      const dy = a.y2 - a.y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const px = -dy / len;
      const py = dx / len;
      const segments = 7;
      const jitterAmp = Math.min(18, len * 0.17);

      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      for (let s = 1; s < segments; s++) {
        const t = s / segments;
        const n = hash01(a.seed * 31 + s * 17 + flickerBucket) * 2 - 1;
        ctx.lineTo(a.x1 + dx * t + px * n * jitterAmp, a.y1 + dy * t + py * n * jitterAmp);
      }
      ctx.lineTo(a.x2, a.y2);

      ctx.strokeStyle = hsla(192, 100, 66, alpha * 0.82);
      ctx.lineWidth = 5.4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // 6. Velocity-stretched neon light needles & pre-baked glowing embers
    if (!this.reduceFlashes) ctx.globalCompositeOperation = 'lighter';
    const particleStride = denseSwarm && this.particleCount > 320 ? 2 : 1;
    for (let i = 0; i < this.particleCount; i += particleStride) {
      const p = this.particles[i]!;
      const alpha = clamp(p.life / Math.max(0.001, p.maxLife), 0, 1);

      if (p.streak) {
        const speed = Math.hypot(p.vx, p.vy);
        const tailLen = Math.min(24, Math.max(4, speed * 0.045));
        const inv = speed > 0.1 ? 1 / speed : 0;
        const tx = p.x - p.vx * inv * tailLen;
        const ty = p.y - p.vy * inv * tailLen;

        ctx.globalAlpha = alpha * this.impactGain;
        ctx.strokeStyle = hsla(Math.round(p.hue), 100, 74, 0.9);
        ctx.lineWidth = Math.max(1.2, p.size * 0.65 * alpha);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        if (!denseSwarm && !this.reduceFlashes && this.impactGain > 0.6) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(0.8, p.size * 0.28 * alpha);
          ctx.beginPath();
          ctx.moveTo(lerp(tx, p.x, 0.45), lerp(ty, p.y, 0.45));
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        continue;
      }

      const radius = p.size * (0.45 + 0.55 * alpha);
      const sprite = this.atlas.getSparkSprite(p.hue);
      ctx.globalAlpha = alpha * this.impactGain;
      if (sprite) {
        const drawR = radius * 2.2;
        ctx.drawImage(sprite, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = hsl(p.hue, 100, 75);
        ctx.fill();
      }
    }

    // 7. Anamorphic 8-point starburst lens flares
    for (let i = 0; i < this.flareCount; i++) {
      const f = this.flares[i]!;
      const alpha = clamp(f.life / Math.max(0.001, f.maxLife), 0, 1);
      const scale = 0.68 + (1 - alpha) * 0.72;
      const drawSize = f.size * scale;
      const sprite = this.atlas.getFlareSprite(f.hue);
      if (sprite) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.globalAlpha = alpha * this.impactGain;
        ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
        ctx.restore();
      }
    }
    if (this.heroEffects) {
      // Retain the physical ball silhouette above even simultaneous laser,
      // shield and shatter effects. The trajectory never depends on the FX.
      ctx.globalCompositeOperation = 'source-over';
      for (const ball of balls) {
        if (!ball.active) continue;
        ctx.globalAlpha = ball.isPhantom ? 0.82 : 1;
        if (snapshot.protocol && ball.isOverdrive && !ball.isPhantom) {
          drawChargedBall(ctx,ball,snapshot.starterCore,denseSwarm);
          continue;
        }
        drawShotGlyph(ctx, snapshot.heroId, snapshot.equippedWeapon, snapshot.ballSkin,
          ball, this.reduceFlashes ? 0 : this.time, denseSwarm);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawVignetteAndElectricRails(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const isBoss = snapshot.bossTurnsLeft !== null;
    const combo = this.heroEffects && snapshot.phase !== 'FIRING' ? 0 : snapshot.combo;
    const fever = clamp((combo - 10) / 30, 0, 1);
    const railHue = combo >= 30 ? 45 : isBoss ? 345 : this.currentHeroHue;

    // Cached subtle cinematic edge vignette
    if (!this.vignetteGrad) {
      const vig = ctx.createRadialGradient(
        BOARD_WIDTH * 0.5,
        BOARD_HEIGHT * 0.48,
        BOARD_WIDTH * 0.36,
        BOARD_WIDTH * 0.5,
        BOARD_HEIGHT * 0.5,
        BOARD_HEIGHT * 0.76,
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(4, 6, 16, 0.36)');
      this.vignetteGrad = vig;
    }
    ctx.fillStyle = this.vignetteGrad;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Electric plasma rails running up the metal skatepark edges
    ctx.strokeStyle = hsla(railHue, 100, 66, 0.45 + fever * 0.52);
    ctx.lineWidth = 2.4 + fever * 2.0;
    ctx.beginPath();
    ctx.moveTo(2, LAUNCH_Y);
    ctx.lineTo(2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, LAUNCH_Y);
    ctx.stroke();

    if (!this.reduceFlashes && (fever > 0.05 || isBoss)) {
      const intensity = Math.max(fever, isBoss ? 0.48 : 0);
      const sweepY = LAUNCH_Y - ((this.time * 360) % LAUNCH_Y);
      ctx.fillStyle = hsla(railHue, 100, 72, intensity * 0.34);
      ctx.fillRect(0, sweepY - 78, 5.5, 156);
      ctx.fillRect(BOARD_WIDTH - 5.5, sweepY - 78, 5.5, 156);
      ctx.fillStyle = hsla(railHue, 100, 82, intensity * 0.78);
      ctx.fillRect(0, sweepY - 28, 5.5, 56);
      ctx.fillRect(BOARD_WIDTH - 5.5, sweepY - 28, 5.5, 56);
    }

    // A short landing mark at the empty bottom rail keeps a turn's outcome
    // visible after cleanup, even when a fast finish resolves in one frame.
    const landed = (this.time - this.turnCueAt) / 0.46;
    if (this.heroEffects && landed < 1 && snapshot.phase === 'AIMING') {
      ctx.save();
      ctx.fillStyle = this.turnCue;
      ctx.globalAlpha = (this.reduceFlashes ? 0.5 : 0.85) * (1 - landed);
      const length = this.reduceFlashes ? 70 : 42 + 70 * landed;
      ctx.fillRect(12, LAUNCH_Y + 6, length, 3.5);
      ctx.fillRect(BOARD_WIDTH - 12 - length, LAUNCH_Y + 6, length, 3.5);
      ctx.restore();
    }
    // Keep milestone feedback off the targets. Matching chevrons climb the
    // two 16 px margins; the actual combo is already visible in the HUD.
    const age = (this.time - this.railPulseAt) / 0.58;
    if (this.heroEffects && age >= 0 && age < 1 && snapshot.phase === 'FIRING') {
      const n = this.lastComboMilestone >= 200 ? 5 : this.lastComboMilestone >= 100 ? 4 : 3;
      const y = this.reduceFlashes ? 296 : LAUNCH_Y - 87 - (1 - (1 - age) ** 2) * 450;
      ctx.save();
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = n === 5 ? '#ff76bb' : n === 4 ? '#ffe267' : '#5df5dc';
      for (let k = 0; k < n; k++) {
        const top = y + k * 15;
        ctx.globalAlpha = (1 - age * age) * (1 - k / (n + 1));
        ctx.beginPath();
        for (let side = 0; side < 2; side++) {
          const x = side ? BOARD_WIDTH - 9 : 9;
          ctx.moveTo(x - 4.5, top + 6); ctx.lineTo(x, top); ctx.lineTo(x + 4.5, top + 6);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private readonly skillImages = new Map<string, HTMLImageElement>();

  private hidesChargeOrBomb(tiles: Tile[], hasThreats: boolean, x: number, y: number, w: number, h: number): boolean {
    for (const tile of tiles) {
      if (tile.kind !== 'bomb' && tile.kind !== 'add_ball' && !tile.chargeTurns && tile.row < GRID_ROWS - 2) continue;
      const tx = GRID_OFFSET_X + (tile.col + tile.widthCells / 2) * CELL_SIZE;
      if (Math.abs(tx - x) >= w + 19) continue;
      const ty = GRID_OFFSET_Y + tile.row * CELL_SIZE;
      if ((tile.kind === 'bomb' || tile.kind === 'add_ball') && Math.abs(ty + CELL_SIZE / 2 - y) < h + 9) return true;
      if (hasThreats && (tile.chargeTurns || pendingBreach(tile)) && Math.abs(ty + 9 - y) < h + 9) return true;
    }
    return false;
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: GameEngine, hasThreats: boolean): void {
    const texts = engine.floatingTexts;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;

    let drawn = 0;
    let lastFontSize = -1;
    const mobile = this.heroEffects;
    const maxVisible = mobile ? this.reducedEffects ? 4 : this.denseSwarm ? 6 : 10
      : this.packedSwarm ? 12 : this.denseSwarm ? 24 : 36;

    const minSize = mobile ? Math.min(18, Math.ceil(10 / this.scale)) : 0;
    // Important status/bonus first, then critical, then ordinary hits. Never
    // add the displayed damage numbers together: the engine samples them.
    for (let pass = 0; pass < (mobile ? 3 : 1) && drawn < maxVisible; pass++) {
      for (let i = 0; i < texts.length && drawn < maxVisible; i++) {
        const ft = texts[i]!;
        if (!ft.active || this.retired.has(ft)) continue;
        const hit = !mobile ? 0 : ft.text.startsWith('-') ? 2 : /^(⚡|🔥)-/.test(ft.text) ? 1 : 0;
        if (mobile && pass !== hit) continue;
        const maxLife = Math.max(0.001, ft.maxLife);
        const age = maxLife - ft.life;
        const life = mobile && hit ? Math.min(maxLife, hit === 1 ? 0.45 : 0.32) : maxLife;
        if (age >= life) continue;
        const t = clamp(age / life, 0, 1);
        const pop = this.reduceFlashes ? 1 : t < 0.16 ? 0.65 + (t / 0.16) * 0.54 : 1.19 - (t - 0.16) * 0.24;
        const alpha = clamp((1 - t) / 0.35, 0, 1);
        // Leave the lower HP pill and the row above it alone. Travel mostly
        // inside the struck cell; duplicate events need no native text metrics.
        const origin = ft.y - ft.vy * age + (hit === 1 && ft.text.startsWith('🔥-') ? 8 : 0);
        if (hit && this.sealEcho.covers(ft.x, origin, this.time)) continue;
        const lift = hit ? origin - (this.reduceFlashes ? 9 : 7 + t * 4) : ft.y;
        if (hit) {
          let duplicate = false;
          for (let n = 0; n < drawn; n++) {
            const slot = this.labelSlots[n]!;
            if (Math.abs(ft.x - slot.x) < slot.w && Math.abs(lift - slot.y) < slot.h) {
              duplicate = true;
              break;
            }
          }
          if (duplicate) continue;
        }
        const fontSize = Math.max(minSize, Math.round(13.5 * ft.scale * pop));
        if (fontSize !== lastFontSize) {
          ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
          lastFontSize = fontSize;
        }
        const size = ft.emblem ? fontSize * 1.62 : 0;
        // A platform emoji can be a blank square, a tall full-color glyph or
        // even a different width on each frame. Keep the number native.
        const glyph = hit === 1 ? fontSize * .72 + 2 : 0;
        const text = glyph ? ft.text.slice(ft.text.indexOf('-')) : ft.text;
        const width = mobile || ft.emblem ? ctx.measureText(text).width + glyph : 0;
        let x = ft.x, y = ft.y;
        if (mobile) {
          const extra = size > 0 ? size + 3 : 0;
          const halfW = (width + extra) / 2 + 3;
          const halfH = Math.max(size, fontSize) / 2 + 2;
          const cx = clamp(ft.x, halfW + 7, BOARD_WIDTH - halfW - 7);
          x = cx + extra / 2;
          y = clamp(lift, GRID_OFFSET_Y + halfH, LAUNCH_Y - halfH);
          if (hit && this.hidesChargeOrBomb(engine.board.tiles, hasThreats, cx, y, halfW, halfH)) continue;
          let occupied = false;
          for (let n = 0; n < drawn; n++) {
            const slot = this.labelSlots[n]!;
            if (Math.abs(cx - slot.x) < halfW + slot.w && Math.abs(y - slot.y) < halfH + slot.h) {
              occupied = true;
              break;
            }
          }
          if (occupied) continue;
          const slot = this.labelSlots[drawn]!;
          slot.x = cx; slot.y = y; slot.w = halfW; slot.h = halfH;
        }
        drawn++;
        if (ft.emblem) {
          ctx.globalAlpha = alpha;
          drawEmblem(ctx, ft.emblem, x - width / 2 - size - 3, y - size / 2, size);
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = hsla(ft.hue, 100, 80, alpha);
        if (drawn <= 18) {
          ctx.strokeStyle = `rgba(5, 7, 18, ${(0.92 * alpha).toFixed(2)})`;
          if (glyph) {
            drawDamageGlyph(ctx, x - width / 2 + (glyph - 2) / 2, y, fontSize, ft.text.startsWith('🔥'));
            x += glyph / 2;
          }
          ctx.strokeText(text, x, y);
        }
        ctx.fillText(text, x, y);
      }
    }
    ctx.restore();
  }

  private drawScreenFlash(ctx: CanvasRenderingContext2D): void {
    if (this.flashAlpha <= 0.005) return;

    ctx.save();
    if (this.heroEffects) ctx.globalAlpha = Math.min(0.76, this.impactGain);
    if (this.rainbowFlash > 0.01) {
      const grad = ctx.createLinearGradient(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
      const a = (this.flashAlpha * 0.42).toFixed(3);
      grad.addColorStop(0.0, `rgba(0, 240, 255, ${a})`);
      grad.addColorStop(0.35, `rgba(255, 46, 147, ${a})`);
      grad.addColorStop(0.7, `rgba(255, 224, 64, ${a})`);
      grad.addColorStop(1.0, `rgba(196, 255, 23, ${a})`);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = hsla(this.flashHue, 100, 62, this.flashAlpha * 0.36);
    }
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    ctx.restore();
  }
}

/** Shares the floating number's ink, outline, alpha, and collision bounds. */
function drawDamageGlyph(c: CanvasRenderingContext2D, x: number, y: number, size: number, burn: boolean): void {
  const r = size * .5;
  c.beginPath();
  if (burn) {
    c.moveTo(x, y - r);
    c.bezierCurveTo(x + .1*r, y - .5*r, x + .77*r, y, x + .58*r, y + .52*r);
    c.bezierCurveTo(x + .26*r, y + 1.2*r, x - .84*r, y + .88*r, x - .65*r, y - .25*r);
    c.lineTo(x - .35*r, y + .02*r);
    c.quadraticCurveTo(x - .07*r, y - .34*r, x, y - r);
  } else {
    c.moveTo(x + .56*r, y - r);
    c.lineTo(x - .69*r, y + .1*r);
    c.lineTo(x - .08*r, y + .1*r);
    c.lineTo(x - .56*r, y + r);
    c.lineTo(x + .69*r, y - .11*r);
    c.lineTo(x + .06*r, y - .11*r);
  }
  c.closePath();
  c.stroke();
  c.fill();
}
