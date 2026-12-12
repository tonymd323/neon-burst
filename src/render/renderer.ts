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
import type { GameEngine } from '../game/engine';
import { createSpriteAtlas, type SpriteAtlas } from './sprites';
import { drawTileArtwork, traceRoundedRect } from './tileArt';

const MAX_PARTICLES = 1500;
const MAX_SHARDS = 260;
const MAX_RINGS = 36;
const MAX_ARCS = 28;
const MAX_SWEEP_BARS = 10;
const MAX_FLARES = 56;
const MAX_LIGHT_FLASHES = 28;
const STAR_MOTE_COUNT = 64;

const GRID_PIXEL_W = GRID_COLS * CELL_SIZE;
const GRID_PIXEL_H = GRID_ROWS * CELL_SIZE;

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
  hue: number;
  depth: number;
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

/** High-FPS Canvas 2D cyber-neon renderer with zero per-frame pool allocations. */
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

  private time = 0;
  private shake = 0;
  private flashAlpha = 0;
  private flashHue = 185;
  private rainbowFlash = 0;
  private arcSeedCounter = 1;

  // Pre-allocated fixed VFX pools (zero GC pressure)
  private readonly particles: Particle[];
  private particleCount = 0;
  private particleCursor = 0;

  private readonly shards: CrystalShard[];
  private shardCount = 0;
  private shardCursor = 0;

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

  constructor(canvas: HTMLCanvasElement) {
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
        maxLife: 0.6,
        hue: 185,
      };
    }

    this.rings = new Array<ShockwaveRing>(MAX_RINGS);
    for (let i = 0; i < MAX_RINGS; i++) {
      this.rings[i] = {
        x: 0,
        y: 0,
        radius: 4,
        maxRadius: 40,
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
      this.sweepBars[i] = { y: 0, vy: -400, life: 0, maxLife: 1, hue: 185 };
    }

    this.flares = new Array<StarFlare>(MAX_FLARES);
    for (let i = 0; i < MAX_FLARES; i++) {
      this.flares[i] = { x: 0, y: 0, size: 28, life: 0, maxLife: 0.25, hue: 45, rot: 0 };
    }

    this.lightFlashes = new Array<LightFlash>(MAX_LIGHT_FLASHES);
    for (let i = 0; i < MAX_LIGHT_FLASHES; i++) {
      this.lightFlashes[i] = {
        x: 0,
        y: 0,
        radius: 80,
        life: 0,
        maxLife: 0.3,
        hue: 185,
        intensity: 0.7,
      };
    }

    const moteHues = [185, 210, 270, 320, 45];
    this.starMotes = new Array<StarMote>(STAR_MOTE_COUNT);
    for (let i = 0; i < STAR_MOTE_COUNT; i++) {
      const depth = 0.35 + hash01(i * 31 + 19) * 0.85;
      this.starMotes[i] = {
        x: hash01(i * 17 + 3) * BOARD_WIDTH,
        y: hash01(i * 29 + 11) * BOARD_HEIGHT,
        speed: (7 + hash01(i * 41 + 7) * 24) * depth,
        radius: (0.7 + hash01(i * 53 + 5) * 1.5) * depth,
        phase: hash01(i * 67 + 2) * Math.PI * 2,
        hue: moteHues[i % moteHues.length]!,
        depth,
      };
    }

    const initW = canvas.clientWidth || canvas.width || BOARD_WIDTH;
    const initH = canvas.clientHeight || canvas.height || BOARD_HEIGHT;
    const initDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.updateTransformMetrics(initW, initH, initDpr);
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
    const rect = this.canvas.getBoundingClientRect();
    const rectW = rect.width > 0 ? rect.width : this.cssWidth;
    const rectH = rect.height > 0 ? rect.height : this.cssHeight;
    const localX = ((clientX - rect.left) / rectW) * this.cssWidth;
    const localY = ((clientY - rect.top) / rectH) * this.cssHeight;
    return {
      x: (localX - this.offsetX) / this.scale,
      y: (localY - this.offsetY) / this.scale,
    };
  }

  handleEvent(ev: GameEvent): void {
    switch (ev.type) {
      case 'brick_hit': {
        if (ev.crit) {
          this.spawnRadialSparks(ev.x, ev.y, 12, 45, 130, 340, 2.8, 5.2, 0.2, 0.4, true);
          this.spawnRadialSparks(ev.x, ev.y, 5, 45, 60, 160, 2.4, 4.4, 0.24, 0.42, false);
          this.spawnFlare(ev.x, ev.y, 52, 0.24, 45);
          this.spawnLightFlash(ev.x, ev.y, 82, 0.22, 45, 0.65);
          this.addShake(3.2);
        } else {
          this.spawnRadialSparks(ev.x, ev.y, 5, ev.hue, 90, 240, 2.0, 3.6, 0.16, 0.3, true);
          this.spawnLightFlash(ev.x, ev.y, 46, 0.14, ev.hue, 0.34);
          this.addShake(0.85);
        }
        break;
      }
      case 'brick_destroy': {
        const isBoss = ev.kind === 'boss_core';
        const sparkCount = isBoss ? 56 : 18;
        const streakCount = isBoss ? 36 : 14;
        const shardCount = isBoss ? 28 : 9;

        this.spawnRadialSparks(
          ev.x,
          ev.y,
          streakCount,
          ev.hue,
          140,
          isBoss ? 520 : 380,
          2.6,
          isBoss ? 7.2 : 5.4,
          0.22,
          0.52,
          true,
        );
        this.spawnRadialSparks(
          ev.x,
          ev.y,
          sparkCount,
          ev.hue,
          60,
          isBoss ? 360 : 240,
          2.8,
          isBoss ? 8.2 : 5.8,
          0.28,
          0.66,
          false,
        );
        this.spawnCrystalShards(ev.x, ev.y, shardCount, ev.hue, isBoss ? 1.45 : 1);
        this.spawnRing(ev.x, ev.y, 6, isBoss ? 175 : 64, isBoss ? 0.52 : 0.34, ev.hue, isBoss);
        this.spawnFlare(ev.x, ev.y, isBoss ? 145 : 58, isBoss ? 0.44 : 0.24, isBoss ? 45 : ev.hue);
        this.spawnLightFlash(ev.x, ev.y, isBoss ? 220 : 105, isBoss ? 0.48 : 0.28, ev.hue, isBoss ? 1.0 : 0.72);
        if (isBoss) {
          this.spawnRing(ev.x, ev.y, 12, 110, 0.38, 45, true);
          this.rainbowFlash = 0.92;
          this.flashAlpha = 0.52;
        }
        this.addShake(isBoss ? 12.2 : 4.8);
        break;
      }
      case 'bomb_explode': {
        this.spawnRadialSparks(ev.x, ev.y, 32, 15, 170, 520, 3.6, 7.6, 0.28, 0.62, true);
        this.spawnRadialSparks(ev.x, ev.y, 26, 45, 70, 320, 3.4, 7.4, 0.3, 0.68, false);
        this.spawnCrystalShards(ev.x, ev.y, 16, 22, 1.2);
        this.spawnRing(ev.x, ev.y, 10, Math.max(ev.radius * 1.24, 132), 0.46, 15, true);
        this.spawnRing(ev.x, ev.y, 6, 82, 0.32, 45, false);
        this.spawnFlare(ev.x, ev.y, 116, 0.36, 45);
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
        this.spawnCrystalShards(ev.x, ev.y, 14, 345, 1.15);
        this.flashHue = 345;
        this.flashAlpha = 0.44;
        this.addShake(9.5);
        break;
      }
      case 'synergy_unlock': {
        this.rainbowFlash = 0.95;
        this.flashAlpha = 0.46;
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 12, 220, 0.54, 45, true);
        this.spawnFlare(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 128, 0.46, 45);
        this.spawnLightFlash(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 220, 0.5, 45, 0.9);
        this.spawnRadialSparks(
          BOARD_WIDTH * 0.5,
          BOARD_HEIGHT * 0.45,
          36,
          45,
          120,
          380,
          3.0,
          6.8,
          0.32,
          0.74,
          true,
        );
        break;
      }
      case 'laser_fire': {
        const mx = (ev.x1 + ev.x2) * 0.5;
        const my = (ev.y1 + ev.y2) * 0.5;
        this.spawnRadialSparks(mx, my, 10, ev.hue, 80, 240, 2.4, 4.8, 0.18, 0.34, true);
        this.spawnLightFlash(mx, my, 110, 0.22, ev.hue, 0.65);
        this.spawnFlare(mx, my, 46, 0.18, ev.hue);
        this.addShake(2.4);
        break;
      }
      case 'overdrive_cast':
      case 'zen_shield': {
        const isOverdrive = ev.type === 'overdrive_cast';
        const baseHue = isOverdrive ? 45 : 185;
        this.rainbowFlash = 1.0;
        this.flashAlpha = 0.54;
        this.flashHue = baseHue;
        this.addShake(10);

        const sweepHues = isOverdrive ? [45, 320, 185, 135] : [185, 135, 270, 45];
        for (let i = 0; i < sweepHues.length; i++) {
          const startY = LAUNCH_Y - i * 24;
          this.spawnSweepBar(startY, -(580 + i * 95), 0.6 + i * 0.06, sweepHues[i]!);
        }

        const burstHues = [185, 320, 45, 135, 270, 15];
        for (let b = 0; b < 6; b++) {
          const bx = 55 + ((b * 62) % (BOARD_WIDTH - 110));
          const by = 140 + ((b * 79) % 340);
          this.spawnRadialSparks(bx, by, 14, burstHues[b]!, 120, 420, 3.2, 7.0, 0.32, 0.72, true);
          this.spawnFlare(bx, by, 72, 0.34, burstHues[b]!);
        }
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.5, 14, 255, 0.54, baseHue, true);
        this.spawnLightFlash(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.5, 260, 0.52, baseHue, 1.0);
        break;
      }
      case 'lightning_arc': {
        this.spawnArc(ev.x1, ev.y1, ev.x2, ev.y2, 0.24);
        this.spawnRadialSparks(ev.x2, ev.y2, 7, 185, 90, 240, 2.2, 4.2, 0.16, 0.3, true);
        this.spawnLightFlash(ev.x2, ev.y2, 64, 0.18, 185, 0.52);
        break;
      }
      case 'pickup_ball': {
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
        this.spawnRing(ev.x, ev.y, 8, 48, 0.3, ev.hue, true);
        this.spawnFlare(ev.x, ev.y, 52, 0.22, ev.hue);
        this.spawnLightFlash(ev.x, ev.y, 85, 0.22, ev.hue, 0.68);
        this.spawnRadialSparks(ev.x, ev.y, 12, ev.hue, 90, 270, 2.4, 4.8, 0.2, 0.36, true);
        this.addShake(2.5);
        break;
      }
      case 'wave_clear': {
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, GRID_OFFSET_Y + 20, 20, 185, 90, 260, 2.6, 5.0, 0.28, 0.52, true);
        this.spawnLightFlash(BOARD_WIDTH * 0.5, GRID_OFFSET_Y + 40, 150, 0.36, 185, 0.65);
        break;
      }
      case 'shield_break': {
        const count = ev.fullBreak ? 16 : 8;
        this.spawnRing(ev.x, ev.y, 8, ev.fullBreak ? 52 : 30, 0.3, 192, ev.fullBreak);
        this.spawnCrystalShards(ev.x, ev.y, ev.fullBreak ? 10 : 4, 192, 0.9);
        this.spawnRadialSparks(ev.x, ev.y, count, 192, 95, 270, 2.4, 4.6, 0.18, 0.36, true);
        this.spawnLightFlash(ev.x, ev.y, 88, 0.24, 192, 0.7);
        this.addShake(ev.fullBreak ? 3.8 : 1.5);
        break;
      }
      case 'core_damage': {
        this.flashHue = 0;
        this.flashAlpha = 0.56;
        this.addShake(9);
        this.spawnRing(BOARD_WIDTH * 0.5, LAUNCH_Y - 14, 14, 165, 0.44, 0, true);
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, LAUNCH_Y - 12, 24, 0, 100, 310, 3.0, 6.0, 0.24, 0.5, true);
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

  render(engine: GameEngine, dtSeconds: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const dt = clamp(Number.isFinite(dtSeconds) ? dtSeconds : 0, 0, 0.05);
    this.time += dt;
    this.updateVfx(dt);

    const snapshot = engine.getSnapshot();

    // Clear full backing store in cyber-void
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Apply fitted board transform + camera shake
    const shakeX = this.shake > 0.08 ? (Math.random() * 2 - 1) * this.shake : 0;
    const shakeY = this.shake > 0.08 ? (Math.random() * 2 - 1) * this.shake : 0;
    ctx.setTransform(
      this.scale * this.dpr,
      0,
      0,
      this.scale * this.dpr,
      (this.offsetX + shakeX) * this.dpr,
      (this.offsetY + shakeY) * this.dpr,
    );

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    ctx.clip();

    this.drawBackdropAndGrid(ctx, snapshot);
    this.drawDynamicArenaLights(ctx);
    this.drawTiles(ctx, engine.board.tiles, snapshot);
    this.drawCrystalShards(ctx);
    this.drawAimPreview(ctx, engine, snapshot);
    this.drawLauncher(ctx, engine, snapshot);
    this.drawAdditiveLayer(ctx, engine);
    this.drawFloatingTexts(ctx, engine);
    this.drawVignetteAndFrame(ctx, snapshot);
    this.drawScreenFlash(ctx);

    ctx.restore();
  }

  private updateTransformMetrics(cssWidth: number, cssHeight: number, dpr: number): void {
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    this.dpr = Math.max(1, dpr);
    this.scale = Math.min(this.cssWidth / BOARD_WIDTH, this.cssHeight / BOARD_HEIGHT);
    this.offsetX = (this.cssWidth - BOARD_WIDTH * this.scale) * 0.5;
    this.offsetY = (this.cssHeight - BOARD_HEIGHT * this.scale) * 0.5;
  }

  private addShake(amount: number): void {
    this.shake = Math.min(13.5, Math.max(this.shake, amount * 0.85) + amount * 0.28);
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
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      const angle = Math.random() * Math.PI * 2;
      const speed = lerp(minSpeed, maxSpeed, Math.random());
      const life = lerp(minLife, maxLife, Math.random());
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = life;
      p.maxLife = life;
      p.size = lerp(minSize, maxSize, Math.random());
      p.hue = (baseHue + (Math.random() - 0.5) * 26 + 360) % 360;
      p.streak = streak;
    }
  }

  private acquireParticle(): Particle {
    if (this.particleCount < MAX_PARTICLES) {
      return this.particles[this.particleCount++]!;
    }
    const idx = this.particleCursor % MAX_PARTICLES;
    this.particleCursor++;
    return this.particles[idx]!;
  }

  private spawnCrystalShards(
    x: number,
    y: number,
    count: number,
    baseHue: number,
    scaleMult = 1,
  ): void {
    for (let i = 0; i < count; i++) {
      let s: CrystalShard;
      if (this.shardCount < MAX_SHARDS) {
        s = this.shards[this.shardCount++]!;
      } else {
        s = this.shards[this.shardCursor % MAX_SHARDS]!;
        this.shardCursor++;
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = lerp(85, 290, Math.random()) * scaleMult;
      const life = lerp(0.32, 0.68, Math.random());
      s.x = x + (Math.random() - 0.5) * 14;
      s.y = y + (Math.random() - 0.5) * 14;
      s.vx = Math.cos(angle) * speed;
      s.vy = Math.sin(angle) * speed - 45;
      s.rot = Math.random() * Math.PI * 2;
      s.vrot = (Math.random() - 0.5) * 16;
      s.size = lerp(3.5, 7.2, Math.random()) * scaleMult;
      s.life = life;
      s.maxLife = life;
      s.hue = (baseHue + (Math.random() - 0.5) * 22 + 360) % 360;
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
    if (this.ringCount < MAX_RINGS) {
      r = this.rings[this.ringCount++]!;
    } else {
      r = this.rings[this.ringCursor % MAX_RINGS]!;
      this.ringCursor++;
    }
    r.x = x;
    r.y = y;
    r.radius = radius;
    r.maxRadius = maxRadius;
    r.life = life;
    r.maxLife = life;
    r.hue = hue;
    r.chromatic = chromatic;
  }

  private spawnArc(x1: number, y1: number, x2: number, y2: number, life: number): void {
    let a: LightningArc;
    if (this.arcCount < MAX_ARCS) {
      a = this.arcs[this.arcCount++]!;
    } else {
      a = this.arcs[this.arcCursor % MAX_ARCS]!;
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
    let f: StarFlare;
    if (this.flareCount < MAX_FLARES) {
      f = this.flares[this.flareCount++]!;
    } else {
      f = this.flares[this.flareCursor % MAX_FLARES]!;
      this.flareCursor++;
    }
    f.x = x;
    f.y = y;
    f.size = size;
    f.life = life;
    f.maxLife = life;
    f.hue = hue;
    f.rot = Math.random() * Math.PI * 0.5;
  }

  private spawnLightFlash(
    x: number,
    y: number,
    radius: number,
    life: number,
    hue: number,
    intensity: number,
  ): void {
    let lf: LightFlash;
    if (this.lightFlashCount < MAX_LIGHT_FLASHES) {
      lf = this.lightFlashes[this.lightFlashCount++]!;
    } else {
      lf = this.lightFlashes[this.lightFlashCursor % MAX_LIGHT_FLASHES]!;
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
      s.vy += 320 * dt; // subtle arcade gravity for tumbling crystal shards
      s.vx *= Math.exp(-2.4 * dt);
      s.rot += s.vrot * dt;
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
      if (mote.y < -6) {
        mote.y = BOARD_HEIGHT + 6;
      }
    }
  }

  private drawBackdropAndGrid(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const isBoss = snapshot.bossTurnsLeft !== null;
    const chapter = snapshot.mode === 'zen' ? 1 : snapshot.stageChapter;
    const fever = clamp((snapshot.combo - 10) / 30, 0, 1);

    // 1. Deep space base gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, BOARD_HEIGHT);
    if (isBoss) {
      bgGrad.addColorStop(0, '#1e071c');
      bgGrad.addColorStop(0.5, '#0d0516');
      bgGrad.addColorStop(1, '#040309');
    } else if (chapter === 2) {
      bgGrad.addColorStop(0, '#140c34');
      bgGrad.addColorStop(0.55, '#08071b');
      bgGrad.addColorStop(1, '#04040c');
    } else if (chapter === 3) {
      bgGrad.addColorStop(0, '#210b28');
      bgGrad.addColorStop(0.55, '#0c0618');
      bgGrad.addColorStop(1, '#04040a');
    } else if (chapter >= 4) {
      bgGrad.addColorStop(0, '#271012');
      bgGrad.addColorStop(0.55, '#100612');
      bgGrad.addColorStop(1, '#040309');
    } else {
      bgGrad.addColorStop(0, '#0a1430');
      bgGrad.addColorStop(0.55, '#060918');
      bgGrad.addColorStop(1, '#04050c');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // 2. Slow-drifting cyberpunk aurora nebula clouds (using pre-baked bloom sprites -> ultra fast!)
    const nebulaHueA = isBoss ? 345 : chapter === 2 ? 268 : chapter === 3 ? 315 : chapter >= 4 ? 18 : 192;
    const nebulaHueB = isBoss ? 290 : chapter === 2 ? 195 : chapter === 3 ? 270 : chapter >= 4 ? 45 : 320;
    const bloomA = this.atlas.getBloomSprite(nebulaHueA);
    const bloomB = this.atlas.getBloomSprite(nebulaHueB);
    if (bloomA && bloomB) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ax = BOARD_WIDTH * 0.3 + Math.sin(this.time * 0.35) * 48;
      const ay = BOARD_HEIGHT * 0.25 + Math.cos(this.time * 0.28) * 32;
      ctx.globalAlpha = 0.26 + fever * 0.14;
      ctx.drawImage(bloomA, ax - 190, ay - 190, 380, 380);

      const bx = BOARD_WIDTH * 0.72 + Math.cos(this.time * 0.31) * 44;
      const by = BOARD_HEIGHT * 0.56 + Math.sin(this.time * 0.24) * 38;
      ctx.globalAlpha = 0.22 + fever * 0.12;
      ctx.drawImage(bloomB, bx - 175, by - 175, 350, 350);
      ctx.restore();
    }

    // 3. Parallax twinkling cyber starfield & subtle vertical light dust
    for (let i = 0; i < this.starMotes.length; i++) {
      const m = this.starMotes[i]!;
      const twinkle = 0.24 + 0.42 * (0.5 + 0.5 * Math.sin(this.time * 2.8 + m.phase));
      const moteHue = isBoss ? 345 : chapter === 2 ? 265 : chapter >= 3 ? 315 : m.hue;
      ctx.fillStyle = `hsla(${moteHue}, 100%, 78%, ${twinkle.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
      if (m.depth > 0.95) {
        ctx.fillStyle = `hsla(${moteHue}, 100%, 82%, ${(twinkle * 0.28).toFixed(3)})`;
        ctx.fillRect(m.x - 0.5, m.y, 1, 7 * m.depth);
      }
    }

    // 4. Crisp cyber-grid + illuminated crosshair nodes
    const gridHue = isBoss ? 345 : chapter === 2 ? 268 : chapter === 3 ? 315 : chapter >= 4 ? 22 : 192;
    const pulse = 0.065 + 0.03 * Math.sin(this.time * 2.2) + fever * 0.04;
    const gridRight = GRID_OFFSET_X + GRID_PIXEL_W;
    const gridBottom = GRID_OFFSET_Y + GRID_PIXEL_H;

    ctx.strokeStyle = `hsla(${gridHue}, 100%, 64%, ${pulse.toFixed(3)})`;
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

    // Subtle illuminated `+` intersection crosshairs
    ctx.strokeStyle = `hsla(${gridHue}, 100%, 78%, ${(pulse * 1.9).toFixed(3)})`;
    ctx.beginPath();
    for (let r = 1; r < GRID_ROWS; r += 2) {
      const gy = GRID_OFFSET_Y + r * CELL_SIZE;
      for (let c = 1; c < GRID_COLS; c += 2) {
        const gx = GRID_OFFSET_X + c * CELL_SIZE;
        ctx.moveTo(gx - 2.5, gy);
        ctx.lineTo(gx + 2.5, gy);
        ctx.moveTo(gx, gy - 2.5);
        ctx.lineTo(gx, gy + 2.5);
      }
    }
    ctx.stroke();

    // 5. Synthwave perspective floor plane below brick zone
    ctx.strokeStyle = `hsla(${gridHue}, 100%, 66%, ${(pulse * 1.15).toFixed(3)})`;
    ctx.beginPath();
    const vanishX = BOARD_WIDTH * 0.5;
    for (let c = 0; c <= GRID_COLS; c++) {
      const gx = GRID_OFFSET_X + c * CELL_SIZE;
      const spreadX = vanishX + (gx - vanishX) * 1.14;
      ctx.moveTo(gx, gridBottom);
      ctx.lineTo(spreadX, LAUNCH_Y);
    }
    for (let hIdx = 1; hIdx <= 3; hIdx++) {
      const t = hIdx / 4;
      const py = lerp(gridBottom, LAUNCH_Y, t * t);
      ctx.moveTo(GRID_OFFSET_X - t * 14, py);
      ctx.lineTo(gridRight + t * 14, py);
    }
    ctx.stroke();

    // 6. Danger warning laser barrier across row 10
    if (snapshot.dangerWarning) {
      const dangerPulse = 0.45 + 0.45 * Math.sin(this.time * 10);
      const row10Y = GRID_OFFSET_Y + 10 * CELL_SIZE;

      const warnGrad = ctx.createLinearGradient(0, row10Y, 0, row10Y + CELL_SIZE);
      warnGrad.addColorStop(0, `rgba(255, 36, 84, ${(0.28 * dangerPulse).toFixed(3)})`);
      warnGrad.addColorStop(1, `rgba(255, 36, 84, ${(0.04 * dangerPulse).toFixed(3)})`);
      ctx.fillStyle = warnGrad;
      ctx.fillRect(GRID_OFFSET_X, row10Y, GRID_PIXEL_W, CELL_SIZE);

      ctx.save();
      ctx.strokeStyle = `rgba(255, 58, 108, ${(0.62 + 0.36 * dangerPulse).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([12, 6]);
      ctx.lineDashOffset = -this.time * 48;
      ctx.beginPath();
      ctx.moveTo(GRID_OFFSET_X - 4, row10Y);
      ctx.lineTo(gridRight + 4, row10Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 7. Floor baseline deck at LAUNCH_Y
    const railHue = snapshot.combo >= 30 ? 45 : isBoss ? 345 : gridHue;
    const floorGrad = ctx.createLinearGradient(0, LAUNCH_Y, 0, BOARD_HEIGHT);
    floorGrad.addColorStop(0, `hsla(${railHue}, 100%, 58%, 0.2)`);
    floorGrad.addColorStop(0.28, 'rgba(8, 11, 26, 0.92)');
    floorGrad.addColorStop(1, 'rgba(4, 6, 14, 0.98)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, LAUNCH_Y, BOARD_WIDTH, BOARD_HEIGHT - LAUNCH_Y);

    ctx.strokeStyle = snapshot.overdriveArmed
      ? 'rgba(255, 212, 68, 0.92)'
      : `hsla(${railHue}, 100%, 66%, 0.78)`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(10, LAUNCH_Y);
    ctx.lineTo(BOARD_WIDTH - 10, LAUNCH_Y);
    ctx.stroke();
  }

  private drawDynamicArenaLights(ctx: CanvasRenderingContext2D): void {
    if (this.lightFlashCount === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.lightFlashCount; i++) {
      const lf = this.lightFlashes[i]!;
      const alpha = clamp(lf.life / Math.max(0.001, lf.maxLife), 0, 1) * lf.intensity;
      const bloom = this.atlas.getBloomSprite(lf.hue);
      if (bloom) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(bloom, lf.x - lf.radius, lf.y - lf.radius, lf.radius * 2, lf.radius * 2);
      }
    }
    ctx.restore();
  }

  private drawTiles(ctx: CanvasRenderingContext2D, tiles: Tile[], snapshot: GameSnapshot): void {
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i]!;
      const x = GRID_OFFSET_X + tile.col * CELL_SIZE + 2;
      const y = GRID_OFFSET_Y + tile.row * CELL_SIZE + 2;
      const w = tile.widthCells * CELL_SIZE - 4;
      const h = tile.heightCells * CELL_SIZE - 4;
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const scale = Math.max(0.75, 1 + tile.squash);

      ctx.save();
      ctx.translate(cx, cy);
      if (scale !== 1) {
        ctx.scale(scale, scale);
      }
      drawTileArtwork(ctx, tile, w, h, this.time, snapshot.bossTurnsLeft, this.atlas);
      ctx.restore();
    }
  }

  private drawCrystalShards(ctx: CanvasRenderingContext2D): void {
    if (this.shardCount === 0) return;
    ctx.save();
    for (let i = 0; i < this.shardCount; i++) {
      const s = this.shards[i]!;
      const alpha = clamp(s.life / Math.max(0.001, s.maxLife), 0, 1);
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

      ctx.fillStyle = `hsla(${s.hue}, 100%, 72%, 0.75)`;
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
    const pts = engine.aimPreview.points;
    if (pts.length < 2) return;

    const aimHue = snapshot.overdriveArmed ? 45 : 185;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Wide luminous laser sheath
    ctx.beginPath();
    ctx.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i]!.x, pts[i]!.y);
    }
    ctx.strokeStyle = `hsla(${aimHue}, 100%, 62%, 0.26)`;
    ctx.lineWidth = 7;
    ctx.stroke();

    // Animated dashed inner optical beam
    ctx.setLineDash([7, 8]);
    ctx.lineDashOffset = -this.time * 60;
    ctx.strokeStyle = `hsla(${aimHue}, 100%, 86%, 0.92)`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Marching luminous energy orbs along trajectory
    const step = 24;
    const phase = (this.time * 60) % step;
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
        ctx.arc(px, py, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }

    // Impact lock-on reticle at first bounce point
    const hit = pts[1]!;
    const reticleR = BALL_RADIUS + 5.5 + Math.sin(this.time * 8) * 1.1;
    ctx.save();
    ctx.translate(hit.x, hit.y);
    ctx.rotate(this.time * 2.6);

    ctx.beginPath();
    ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${aimHue}, 100%, 74%, 0.42)`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, reticleR, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(${aimHue}, 100%, 78%, 0.94)`;
    ctx.lineWidth = 1.6;
    ctx.stroke();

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

  private drawLauncher(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    snapshot: GameSnapshot,
  ): void {
    const lx = snapshot.launchX;
    const ly = LAUNCH_Y;
    const hue = snapshot.overdriveArmed ? 45 : 185;
    const pulse = 1 + 0.08 * Math.sin(this.time * 5.8);
    const turretAngle =
      snapshot.phase === 'AIMING' && engine.aimPreview.valid
        ? engine.aimPreview.angle
        : -Math.PI * 0.5;
    const isFiringStream = snapshot.phase === 'FIRING' && snapshot.ballsPendingLaunch > 0;

    ctx.save();

    // Glowing holographic base platform pad on LAUNCH_Y
    const baseBloom = this.atlas.getBloomSprite(hue);
    if (baseBloom) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = snapshot.overdriveArmed ? 0.85 : 0.52;
      ctx.drawImage(baseBloom, lx - 44, ly - 32, 88, 64);
      ctx.restore();
    }

    ctx.strokeStyle = `hsla(${hue}, 100%, 72%, 0.65)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx - 26, ly);
    ctx.lineTo(lx - 15, ly - 5);
    ctx.lineTo(lx + 15, ly - 5);
    ctx.lineTo(lx + 26, ly);
    ctx.stroke();

    // Articulated rotating twin-rail electromagnetic railgun
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(turretAngle + Math.PI * 0.5);
    const recoil = isFiringStream ? Math.sin(this.time * 52) * 2.1 : 0;
    ctx.translate(0, recoil);

    // Inner plasma chamber glow
    ctx.fillStyle = `hsla(${hue}, 100%, 66%, 0.28)`;
    traceRoundedRect(ctx, -4.5, -20, 9, 16, 3);
    ctx.fill();

    // Twin chrome-neon rails
    ctx.strokeStyle = `hsla(${hue}, 100%, 78%, 0.94)`;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, -3);
    ctx.lineTo(-5, -21);
    ctx.moveTo(7, -3);
    ctx.lineTo(5, -21);
    ctx.stroke();

    // Capacitor rings along barrel
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-5.8, -10);
    ctx.lineTo(5.8, -10);
    ctx.moveTo(-5.2, -16);
    ctx.lineTo(5.2, -16);
    ctx.stroke();

    // Muzzle flash flare when actively launching volley
    if (isFiringStream) {
      const flare = this.atlas.getFlareSprite(hue);
      if (flare) {
        const fSize = 26 + Math.sin(this.time * 60) * 6;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(flare, -fSize * 0.5, -22 - fSize * 0.5, fSize, fSize);
        ctx.restore();
      }
    }
    ctx.restore();

    // Outer emitter ring
    ctx.beginPath();
    ctx.arc(lx, ly, 12.2 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${hue}, 100%, 55%, 0.2)`;
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue}, 100%, 70%)`;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Inner core orb
    const orb = this.atlas.getOrbSprite(hue);
    if (orb) {
      const size = BALL_RADIUS * 4.8;
      ctx.drawImage(orb, lx - size * 0.5, ly - size * 0.5, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(lx, ly, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // Remaining ×N badge
    const badgeCount =
      snapshot.phase === 'FIRING' ? snapshot.ballsPendingLaunch : snapshot.totalBalls;
    if (!(snapshot.phase === 'FIRING' && badgeCount <= 0)) {
      const badgeX = clamp(lx, 32, BOARD_WIDTH - 32);
      const badgeY = ly - 27;
      const text = `×${badgeCount}`;

      ctx.font = '800 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      const textW = ctx.measureText(text).width;
      const pillW = Math.max(32, textW + 13);
      const pillH = 18;

      ctx.globalAlpha = 0.96;
      traceRoundedRect(ctx, badgeX - pillW * 0.5, badgeY - pillH * 0.5, pillW, pillH, 9);
      ctx.fillStyle = 'rgba(8, 12, 28, 0.94)';
      ctx.fill();
      ctx.strokeStyle = `hsla(${hue}, 100%, 70%, 0.78)`;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.fillStyle = `hsl(${hue}, 100%, 88%)`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, badgeX, badgeY + 0.5);
    }

    ctx.restore();
  }

  private drawAdditiveLayer(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Comet ribbon ball trails & glowing pre-baked orb sprites
    const balls = engine.balls;
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i]!;
      if (!ball.active) continue;

      const hue = ball.isOverdrive ? 45 : ball.isPhantom ? 195 : ball.hue || 185;
      const n = Math.min(ball.trailCount, ball.trailX.length, ball.trailY.length);

      if (n >= 2) {
        const d0 =
          (ball.x - ball.trailX[0]!) * (ball.x - ball.trailX[0]!) +
          (ball.y - ball.trailY[0]!) * (ball.y - ball.trailY[0]!);
        const dLast =
          (ball.x - ball.trailX[n - 1]!) * (ball.x - ball.trailX[n - 1]!) +
          (ball.y - ball.trailY[n - 1]!) * (ball.y - ball.trailY[n - 1]!);
        const forward = dLast < d0;
        const mid = Math.floor(n * 0.5);

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Tail aura
        ctx.beginPath();
        for (let k = 0; k <= mid; k++) {
          const idx = forward ? k : n - 1 - k;
          const px = ball.trailX[idx]!;
          const py = ball.trailY[idx]!;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = `hsla(${hue}, 100%, 66%, ${ball.isPhantom ? 0.16 : 0.28})`;
        ctx.lineWidth = ball.radius * 0.85;
        ctx.stroke();

        // Bright plasma head segment
        ctx.beginPath();
        for (let k = mid; k < n; k++) {
          const idx = forward ? k : n - 1 - k;
          const px = ball.trailX[idx]!;
          const py = ball.trailY[idx]!;
          if (k === mid) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.lineTo(ball.x, ball.y);
        ctx.strokeStyle = `hsla(${hue}, 100%, 74%, ${ball.isPhantom ? 0.36 : 0.54})`;
        ctx.lineWidth = ball.radius * 1.5;
        ctx.stroke();

        // White-hot inner comet filament
        ctx.strokeStyle = `rgba(255, 255, 255, ${ball.isPhantom ? 0.28 : 0.55})`;
        ctx.lineWidth = Math.max(1.2, ball.radius * 0.45);
        ctx.stroke();
      }

      const orb = this.atlas.getOrbSprite(hue);
      if (orb) {
        const size = ball.radius * (ball.isOverdrive ? 6.8 : 5.4);
        ctx.globalAlpha = ball.isPhantom ? 0.8 : 1;
        ctx.drawImage(orb, ball.x - size * 0.5, ball.y - size * 0.5, size, size);
      } else {
        ctx.globalAlpha = ball.isPhantom ? 0.8 : 1;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
        ctx.fillStyle = `hsl(${hue}, 100%, 78%)`;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 2. Triple-core plasma LaserBeams
    const lasers = engine.lasers;
    ctx.lineCap = 'round';
    for (let i = 0; i < lasers.length; i++) {
      const l = lasers[i]!;
      if (!l.active) continue;
      const alpha = clamp(l.life / Math.max(0.001, l.maxLife), 0, 1);

      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.strokeStyle = `hsla(${l.hue}, 100%, 58%, ${(alpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = l.width * (1.1 + 0.65 * alpha);
      ctx.stroke();

      ctx.strokeStyle = `hsla(${l.hue}, 100%, 82%, ${(alpha * 0.92).toFixed(3)})`;
      ctx.lineWidth = Math.max(3.5, l.width * 0.48);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2, l.width * 0.22);
      ctx.stroke();
    }

    // 3. Sweeping horizontal shockwave bars
    for (let i = 0; i < this.sweepBarCount; i++) {
      const b = this.sweepBars[i]!;
      const alpha = clamp(b.life / Math.max(0.001, b.maxLife), 0, 1);

      ctx.beginPath();
      ctx.moveTo(0, b.y);
      ctx.lineTo(BOARD_WIDTH, b.y);
      ctx.strokeStyle = `hsla(${b.hue}, 100%, 66%, ${(alpha * 0.58).toFixed(3)})`;
      ctx.lineWidth = 18 * alpha + 4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.9).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 4. Dual-ring chromatic shockwaves
    for (let i = 0; i < this.ringCount; i++) {
      const r = this.rings[i]!;
      const t = 1 - clamp(r.life / Math.max(0.001, r.maxLife), 0, 1);
      const easeOut = 1 - (1 - t) * (1 - t);
      const radius = lerp(r.radius, r.maxRadius, easeOut);
      const alpha = (1 - t) * 0.9;

      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${r.hue}, 100%, 74%, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 3.2 * (1 - t) + 0.9;
      ctx.stroke();

      if (r.chromatic && radius > 10) {
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius * 0.88, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${(r.hue + 145) % 360}, 100%, 76%, ${(alpha * 0.58).toFixed(3)})`;
        ctx.lineWidth = 1.6 * (1 - t) + 0.5;
        ctx.stroke();
      }
    }

    // 5. High-voltage forked lightning arcs
    const flickerBucket = Math.floor(this.time * 36);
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

      ctx.strokeStyle = `hsla(192, 100%, 66%, ${(alpha * 0.78).toFixed(3)})`;
      ctx.lineWidth = 5.4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // 6. Velocity-stretched neon light streaks & pre-baked glowing embers
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i]!;
      const alpha = clamp(p.life / Math.max(0.001, p.maxLife), 0, 1);

      if (p.streak) {
        const speed = Math.hypot(p.vx, p.vy);
        const tailLen = Math.min(24, Math.max(4, speed * 0.045));
        const inv = speed > 0.1 ? 1 / speed : 0;
        const tx = p.x - p.vx * inv * tailLen;
        const ty = p.y - p.vy * inv * tailLen;

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = `hsla(${p.hue}, 100%, 72%, 0.85)`;
        ctx.lineWidth = Math.max(1.2, p.size * 0.65 * alpha);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(0.8, p.size * 0.28 * alpha);
        ctx.beginPath();
        ctx.moveTo(lerp(tx, p.x, 0.45), lerp(ty, p.y, 0.45));
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        continue;
      }

      const radius = p.size * (0.45 + 0.55 * alpha);
      const sprite = this.atlas.getSparkSprite(p.hue);
      ctx.globalAlpha = alpha;
      if (sprite) {
        const drawR = radius * 2.2;
        ctx.drawImage(sprite, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `hsl(${p.hue}, 100%, 75%)`;
        ctx.fill();
      }
    }

    // 7. Anamorphic starburst lens flares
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
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  private drawVignetteAndFrame(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const isBoss = snapshot.bossTurnsLeft !== null;
    const chapter = snapshot.mode === 'zen' ? 1 : snapshot.stageChapter;
    const gridHue = isBoss ? 345 : chapter === 2 ? 268 : chapter === 3 ? 315 : chapter >= 4 ? 22 : 192;
    const fever = clamp((snapshot.combo - 10) / 30, 0, 1);
    const railHue = snapshot.combo >= 30 ? 45 : isBoss ? 345 : gridHue;

    // Subtle cinematic edge vignette
    const vig = ctx.createRadialGradient(
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.48,
      BOARD_WIDTH * 0.34,
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.5,
      BOARD_HEIGHT * 0.74,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(2, 3, 10, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Sleek cyber side plasma rails
    ctx.strokeStyle = `hsla(${railHue}, 100%, 66%, ${(0.42 + fever * 0.52).toFixed(3)})`;
    ctx.lineWidth = 2.2 + fever * 2.0;
    ctx.beginPath();
    ctx.moveTo(2, LAUNCH_Y);
    ctx.lineTo(2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, LAUNCH_Y);
    ctx.stroke();

    // Traveling Fever plasma pulse surges along left & right walls
    if (fever > 0.05 || isBoss) {
      const intensity = Math.max(fever, isBoss ? 0.45 : 0);
      const sweepY = LAUNCH_Y - ((this.time * 360) % LAUNCH_Y);
      const railGrad = ctx.createLinearGradient(0, sweepY - 85, 0, sweepY + 85);
      railGrad.addColorStop(0, 'rgba(255,255,255,0)');
      railGrad.addColorStop(0.5, `hsla(${railHue}, 100%, 76%, ${(intensity * 0.85).toFixed(3)})`);
      railGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = railGrad;
      ctx.fillRect(0, sweepY - 85, 5.5, 170);
      ctx.fillRect(BOARD_WIDTH - 5.5, sweepY - 85, 5.5, 170);
    }

    // Crisp corner cyber-visor HUD brackets
    const bLen = 16;
    ctx.strokeStyle = `hsla(${railHue}, 100%, 82%, 0.75)`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(5, 5 + bLen);
    ctx.lineTo(5, 5);
    ctx.lineTo(5 + bLen, 5);
    ctx.moveTo(BOARD_WIDTH - 5 - bLen, 5);
    ctx.lineTo(BOARD_WIDTH - 5, 5);
    ctx.lineTo(BOARD_WIDTH - 5, 5 + bLen);
    ctx.stroke();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const texts = engine.floatingTexts;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    for (let i = 0; i < texts.length; i++) {
      const ft = texts[i]!;
      if (!ft.active) continue;

      const maxLife = Math.max(0.001, ft.maxLife);
      const t = 1 - clamp(ft.life / maxLife, 0, 1);
      const pop = t < 0.16 ? 0.65 + (t / 0.16) * 0.54 : 1.19 - (t - 0.16) * 0.24;
      const alpha = ft.life < maxLife * 0.35 ? clamp(ft.life / (maxLife * 0.35), 0, 1) : 1;
      const fontSize = Math.round(13.5 * ft.scale * pop);

      ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = `rgba(5, 7, 18, ${(0.92 * alpha).toFixed(3)})`;
      ctx.strokeText(ft.text, ft.x, ft.y);

      ctx.fillStyle = `hsla(${ft.hue}, 100%, 80%, ${alpha.toFixed(3)})`;
      ctx.fillText(ft.text, ft.x, ft.y);
    }

    ctx.restore();
  }

  private drawScreenFlash(ctx: CanvasRenderingContext2D): void {
    if (this.flashAlpha <= 0.005) return;

    ctx.save();
    if (this.rainbowFlash > 0.01) {
      const grad = ctx.createLinearGradient(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
      const a = (this.flashAlpha * 0.44).toFixed(3);
      grad.addColorStop(0.0, `rgba(0, 240, 255, ${a})`);
      grad.addColorStop(0.33, `rgba(255, 64, 210, ${a})`);
      grad.addColorStop(0.66, `rgba(255, 214, 68, ${a})`);
      grad.addColorStop(1.0, `rgba(72, 255, 160, ${a})`);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = `hsla(${this.flashHue}, 100%, 62%, ${(this.flashAlpha * 0.38).toFixed(3)})`;
    }
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    ctx.restore();
  }
}
