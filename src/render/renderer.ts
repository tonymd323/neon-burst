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
  type TileKind,
} from '../game/types';
import type { GameEngine } from '../game/engine';
import { createSpriteAtlas, type SpriteAtlas } from './sprites';

const MAX_PARTICLES = 1400;
const MAX_RINGS = 32;
const MAX_ARCS = 24;
const MAX_SWEEP_BARS = 8;
const MAX_FLARES = 48;
const STAR_MOTE_COUNT = 52;

const GRID_PIXEL_W = GRID_COLS * CELL_SIZE;
const GRID_PIXEL_H = GRID_ROWS * CELL_SIZE;

// Unwrapped hue stops: Cyan (185) -> Lime (135) -> Gold (45) -> Magenta (320 = -40) -> Crimson (358 = -2)
const BRICK_HUE_STOPS = [185, 135, 45, -40, -2] as const;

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
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  hue: number;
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

function formatHp(hp: number): string {
  const val = hp <= 0 ? 0 : Math.ceil(hp);
  if (val >= 10000) {
    return `${(val / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(val);
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function traceTriangleLocal(
  ctx: CanvasRenderingContext2D,
  kind: 'tri_tl' | 'tri_tr' | 'tri_bl' | 'tri_br',
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  ctx.beginPath();
  switch (kind) {
    case 'tri_tl':
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(x0, y1);
      break;
    case 'tri_tr':
      ctx.moveTo(x1, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x0, y0);
      break;
    case 'tri_bl':
      ctx.moveTo(x0, y1);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x1, y1);
      break;
    case 'tri_br':
      ctx.moveTo(x1, y1);
      ctx.lineTo(x0, y1);
      ctx.lineTo(x1, y0);
      break;
  }
  ctx.closePath();
}

function computeBrickHue(tile: Tile): number {
  switch (tile.kind) {
    case 'add_ball':
      return Number.isFinite(tile.hue) ? tile.hue : 135;
    case 'splitter':
      return Number.isFinite(tile.hue) ? tile.hue : 185;
    case 'laser_h':
    case 'laser_v':
    case 'laser_cross':
      return Number.isFinite(tile.hue) ? tile.hue : 270;
    case 'bomb':
      return Number.isFinite(tile.hue) ? tile.hue : 15;
    case 'bumper':
      return Number.isFinite(tile.hue) ? tile.hue : 185;
    case 'boss_core':
      return Number.isFinite(tile.hue) ? tile.hue : 320;
    default: {
      const refHp = Math.max(1, tile.maxHp);
      const t = clamp(Math.log2(refHp) / 9, 0, 1);
      const scaled = t * (BRICK_HUE_STOPS.length - 1);
      const idx = Math.min(BRICK_HUE_STOPS.length - 2, Math.floor(scaled));
      const frac = scaled - idx;
      const hue = lerp(BRICK_HUE_STOPS[idx], BRICK_HUE_STOPS[idx + 1], frac);
      return ((hue % 360) + 360) % 360;
    }
  }
}

function isTriangleKind(kind: TileKind): kind is 'tri_tl' | 'tri_tr' | 'tri_bl' | 'tri_br' {
  return kind === 'tri_tl' || kind === 'tri_tr' || kind === 'tri_bl' || kind === 'tri_br';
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

  // Pre-allocated fixed VFX pools
  private readonly particles: Particle[];
  private particleCount = 0;
  private particleCursor = 0;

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

  private readonly starMotes: StarMote[];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    this.atlas = createSpriteAtlas();

    this.particles = new Array<Particle>(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i] = { x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, hue: 185 };
    }

    this.rings = new Array<ShockwaveRing>(MAX_RINGS);
    for (let i = 0; i < MAX_RINGS; i++) {
      this.rings[i] = { x: 0, y: 0, radius: 4, maxRadius: 40, life: 0, maxLife: 1, hue: 185 };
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

    const moteHues = [185, 210, 270, 320, 45];
    this.starMotes = new Array<StarMote>(STAR_MOTE_COUNT);
    for (let i = 0; i < STAR_MOTE_COUNT; i++) {
      this.starMotes[i] = {
        x: hash01(i * 17 + 3) * BOARD_WIDTH,
        y: hash01(i * 29 + 11) * BOARD_HEIGHT,
        speed: 8 + hash01(i * 41 + 7) * 24,
        radius: 0.8 + hash01(i * 53 + 5) * 1.6,
        phase: hash01(i * 67 + 2) * Math.PI * 2,
        hue: moteHues[i % moteHues.length]!,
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
          this.spawnRadialSparks(ev.x, ev.y, 13, 45, 95, 280, 2.8, 5.4, 0.24, 0.44);
          this.spawnFlare(ev.x, ev.y, 44, 0.24, 45);
          this.addShake(3.0);
        } else {
          const count = 4 + Math.floor(Math.random() * 4);
          this.spawnRadialSparks(ev.x, ev.y, count, ev.hue, 70, 210, 2.2, 4.0, 0.18, 0.34);
          this.addShake(0.9);
        }
        break;
      }
      case 'brick_destroy': {
        const isBoss = ev.kind === 'boss_core';
        const count = isBoss ? 64 : 24 + Math.floor(Math.random() * 14);
        this.spawnRadialSparks(
          ev.x,
          ev.y,
          count,
          ev.hue,
          95,
          isBoss ? 440 : 340,
          3.0,
          isBoss ? 9.0 : 6.8,
          0.28,
          0.66,
        );
        this.spawnRing(ev.x, ev.y, 6, isBoss ? 155 : 58, isBoss ? 0.48 : 0.34, ev.hue);
        this.spawnFlare(ev.x, ev.y, isBoss ? 120 : 50, isBoss ? 0.42 : 0.22, isBoss ? 45 : ev.hue);
        if (isBoss) {
          this.spawnRing(ev.x, ev.y, 10, 95, 0.36, 45);
          this.rainbowFlash = 0.85;
          this.flashAlpha = 0.48;
        }
        this.addShake(isBoss ? 11.5 : 4.6);
        break;
      }
      case 'bomb_explode': {
        this.spawnRadialSparks(ev.x, ev.y, 38, 15, 135, 450, 4.0, 8.8, 0.32, 0.72);
        this.spawnRadialSparks(ev.x, ev.y, 22, 45, 85, 330, 3.2, 6.8, 0.26, 0.56);
        this.spawnRing(ev.x, ev.y, 10, Math.max(ev.radius * 1.18, 122), 0.44, 15);
        this.spawnRing(ev.x, ev.y, 6, 76, 0.3, 45);
        this.spawnFlare(ev.x, ev.y, 96, 0.34, 45);
        this.addShake(11);
        this.flashAlpha = Math.max(this.flashAlpha, 0.34);
        this.flashHue = 15;
        break;
      }
      case 'burn_tick': {
        this.spawnRadialSparks(ev.x, ev.y, 9, 22, 40, 145, 2.2, 4.4, 0.22, 0.42);
        break;
      }
      case 'boss_phase': {
        this.spawnRing(ev.x, ev.y, 12, 140, 0.46, 350);
        this.spawnFlare(ev.x, ev.y, 105, 0.38, 320);
        this.spawnRadialSparks(ev.x, ev.y, 36, 350, 110, 360, 3.2, 7.2, 0.28, 0.62);
        this.flashHue = 345;
        this.flashAlpha = 0.4;
        this.addShake(9);
        break;
      }
      case 'synergy_unlock': {
        this.rainbowFlash = 0.9;
        this.flashAlpha = 0.42;
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 10, 200, 0.5, 45);
        this.spawnFlare(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 110, 0.45, 45);
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 34, 45, 100, 340, 3.0, 6.8, 0.32, 0.72);
        break;
      }
      case 'laser_fire': {
        const mx = (ev.x1 + ev.x2) * 0.5;
        const my = (ev.y1 + ev.y2) * 0.5;
        this.spawnRadialSparks(mx, my, 8, ev.hue, 60, 210, 2.6, 5.0, 0.18, 0.34);
        this.spawnRadialSparks(ev.x1, ev.y1, 4, ev.hue, 50, 160, 2.4, 4.4, 0.16, 0.28);
        this.spawnRadialSparks(ev.x2, ev.y2, 4, ev.hue, 50, 160, 2.4, 4.4, 0.16, 0.28);
        this.addShake(2.2);
        break;
      }
      case 'overdrive_cast':
      case 'zen_shield': {
        const isOverdrive = ev.type === 'overdrive_cast';
        const baseHue = isOverdrive ? 45 : 185;
        this.rainbowFlash = 1.0;
        this.flashAlpha = 0.52;
        this.flashHue = baseHue;
        this.addShake(9.5);

        // Sweeping horizontal shockwave bars
        const sweepHues = isOverdrive ? [45, 320, 185, 135] : [185, 135, 270, 45];
        for (let i = 0; i < sweepHues.length; i++) {
          const startY = LAUNCH_Y - i * 24;
          this.spawnSweepBar(startY, -(560 + i * 95), 0.58 + i * 0.06, sweepHues[i]);
        }

        // Massive rainbow burst particles across the board
        const burstHues = [185, 320, 45, 135, 270, 15];
        for (let b = 0; b < 6; b++) {
          const bx = 55 + ((b * 62) % (BOARD_WIDTH - 110));
          const by = 140 + ((b * 79) % 340);
          this.spawnRadialSparks(bx, by, 15, burstHues[b], 110, 390, 3.5, 7.6, 0.35, 0.78);
        }
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.5, 14, 240, 0.52, baseHue);
        break;
      }
      case 'lightning_arc': {
        this.spawnArc(ev.x1, ev.y1, ev.x2, ev.y2, 0.22);
        this.spawnRadialSparks(ev.x2, ev.y2, 6, 185, 70, 210, 2.4, 4.5, 0.16, 0.3);
        break;
      }
      case 'pickup_ball': {
        this.spawnRing(ev.x, ev.y, 4, 34, 0.32, 135);
        this.spawnRadialSparks(ev.x, ev.y, 14, 135, 65, 200, 2.5, 4.8, 0.22, 0.42);
        break;
      }
      case 'splitter_trigger': {
        this.spawnRing(ev.x, ev.y, 4, 32, 0.28, 185);
        this.spawnRadialSparks(ev.x, ev.y, 12, 185, 70, 210, 2.2, 4.4, 0.18, 0.35);
        break;
      }
      case 'bumper_hit': {
        this.spawnRing(ev.x, ev.y, 8, 44, 0.3, ev.hue);
        this.spawnRadialSparks(ev.x, ev.y, 14, ev.hue, 80, 250, 2.5, 5.0, 0.2, 0.38);
        this.addShake(2.4);
        break;
      }
      case 'wave_clear': {
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, GRID_OFFSET_Y + 20, 18, 185, 80, 240, 2.6, 5.0, 0.28, 0.52);
        break;
      }
      case 'shield_break': {
        const count = ev.fullBreak ? 18 : 9;
        this.spawnRing(ev.x, ev.y, 8, ev.fullBreak ? 46 : 28, 0.28, 192);
        this.spawnRadialSparks(ev.x, ev.y, count, 192, 85, 250, 2.4, 4.8, 0.18, 0.36);
        this.addShake(ev.fullBreak ? 3.5 : 1.5);
        break;
      }
      case 'core_damage': {
        this.flashHue = 0;
        this.flashAlpha = 0.52;
        this.addShake(8.5);
        this.spawnRing(BOARD_WIDTH * 0.5, LAUNCH_Y - 14, 14, 150, 0.42, 0);
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, LAUNCH_Y - 12, 24, 0, 90, 280, 3.0, 6.0, 0.24, 0.48);
        break;
      }
      case 'black_hole_swallow': {
        this.spawnRing(ev.x, ev.y, 16, 4, 0.24, 282);
        this.spawnRadialSparks(ev.x, ev.y, 7, 282, 40, 140, 2.0, 4.0, 0.16, 0.3);
        break;
      }
      case 'tier_victory': {
        this.rainbowFlash = 1.0;
        this.flashAlpha = 0.48;
        this.flashHue = 45;
        this.addShake(7.5);
        this.spawnRadialSparks(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.4, 40, 45, 110, 380, 3.5, 7.2, 0.35, 0.8);
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.4, 12, 210, 0.5, 45);
        break;
      }
      case 'game_over': {
        this.spawnRing(BOARD_WIDTH * 0.5, LAUNCH_Y - 30, 12, 180, 0.55, 0);
        this.addShake(6.5);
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
    ctx.fillStyle = '#070812';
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
    this.drawTiles(ctx, engine.board.tiles, snapshot);
    this.drawAimPreview(ctx, engine, snapshot);
    this.drawLauncher(ctx, engine, snapshot);
    this.drawAdditiveLayer(ctx, engine);
    this.drawFloatingTexts(ctx, engine);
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
    this.shake = Math.min(12.5, Math.max(this.shake, amount * 0.85) + amount * 0.28);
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
      p.hue = (baseHue + (Math.random() - 0.5) * 24 + 360) % 360;
    }
  }

  private acquireParticle(): Particle {
    if (this.particleCount < MAX_PARTICLES) {
      return this.particles[this.particleCount++];
    }
    const idx = this.particleCursor % MAX_PARTICLES;
    this.particleCursor++;
    return this.particles[idx];
  }

  private spawnRing(
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    life: number,
    hue: number,
  ): void {
    let r: ShockwaveRing;
    if (this.ringCount < MAX_RINGS) {
      r = this.rings[this.ringCount++];
    } else {
      r = this.rings[this.ringCursor % MAX_RINGS];
      this.ringCursor++;
    }
    r.x = x;
    r.y = y;
    r.radius = radius;
    r.maxRadius = maxRadius;
    r.life = life;
    r.maxLife = life;
    r.hue = hue;
  }

  private spawnArc(x1: number, y1: number, x2: number, y2: number, life: number): void {
    let a: LightningArc;
    if (this.arcCount < MAX_ARCS) {
      a = this.arcs[this.arcCount++];
    } else {
      a = this.arcs[this.arcCursor % MAX_ARCS];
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
      bar = this.sweepBars[this.sweepBarCount++];
    } else {
      bar = this.sweepBars[this.sweepBarCursor % MAX_SWEEP_BARS];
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

  private updateVfx(dt: number): void {
    if (this.shake > 0) {
      this.shake *= Math.exp(-18 * dt);
      if (this.shake < 0.05) this.shake = 0;
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
    }
    if (this.rainbowFlash > 0) {
      this.rainbowFlash = Math.max(0, this.rainbowFlash - dt * 1.6);
    }

    const drag = Math.exp(-4.8 * dt);

    let i = 0;
    while (i < this.particleCount) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        const last = --this.particleCount;
        if (i !== last) {
          this.particles[i] = this.particles[last];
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
    while (i < this.ringCount) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        const last = --this.ringCount;
        if (i !== last) {
          this.rings[i] = this.rings[last];
          this.rings[last] = r;
        }
        continue;
      }
      i++;
    }

    i = 0;
    while (i < this.arcCount) {
      const a = this.arcs[i];
      a.life -= dt;
      if (a.life <= 0) {
        const last = --this.arcCount;
        if (i !== last) {
          this.arcs[i] = this.arcs[last];
          this.arcs[last] = a;
        }
        continue;
      }
      i++;
    }

    i = 0;
    while (i < this.sweepBarCount) {
      const b = this.sweepBars[i];
      b.life -= dt;
      if (b.life <= 0) {
        const last = --this.sweepBarCount;
        if (i !== last) {
          this.sweepBars[i] = this.sweepBars[last];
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
      f.rot += dt * 1.4;
      i++;
    }

    for (let m = 0; m < this.starMotes.length; m++) {
      const mote = this.starMotes[m]!;
      mote.y -= mote.speed * dt;
      if (mote.y < -4) {
        mote.y = BOARD_HEIGHT + 4;
      }
    }
  }

  private drawBackdropAndGrid(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const isBoss = snapshot.bossTurnsLeft !== null;
    const chapter = snapshot.mode === 'zen' ? 1 : snapshot.stageChapter;

    // Chapter & Boss atmospheric cyber-void gradient
    const bgGrad = ctx.createRadialGradient(
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.24,
      20,
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.58,
      BOARD_HEIGHT * 0.82,
    );
    if (isBoss) {
      bgGrad.addColorStop(0, '#270b22');
      bgGrad.addColorStop(0.5, '#120718');
      bgGrad.addColorStop(1, '#05040b');
    } else if (chapter === 2) {
      bgGrad.addColorStop(0, '#171036');
      bgGrad.addColorStop(0.55, '#0b091e');
      bgGrad.addColorStop(1, '#05050e');
    } else if (chapter === 3) {
      bgGrad.addColorStop(0, '#240f2a');
      bgGrad.addColorStop(0.55, '#10081a');
      bgGrad.addColorStop(1, '#05050d');
    } else if (chapter >= 4) {
      bgGrad.addColorStop(0, '#2a1314');
      bgGrad.addColorStop(0.55, '#120814');
      bgGrad.addColorStop(1, '#05040a');
    } else {
      bgGrad.addColorStop(0, '#0f1834');
      bgGrad.addColorStop(0.55, '#080b19');
      bgGrad.addColorStop(1, '#05060e');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Subtle parallax cyber star-motes
    for (let i = 0; i < this.starMotes.length; i++) {
      const m = this.starMotes[i]!;
      const twinkle = 0.22 + 0.3 * (0.5 + 0.5 * Math.sin(this.time * 2.4 + m.phase));
      const moteHue = isBoss ? 345 : chapter === 2 ? 265 : chapter >= 3 ? 315 : m.hue;
      ctx.fillStyle = `hsla(${moteHue}, 95%, 74%, ${twinkle.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Breathing perspective grid inside [GRID_OFFSET_X, GRID_OFFSET_Y]
    const gridHue = isBoss ? 345 : chapter === 2 ? 268 : chapter === 3 ? 315 : chapter >= 4 ? 22 : 192;
    const pulse = 0.06 + 0.03 * Math.sin(this.time * 2.0);
    const gridRight = GRID_OFFSET_X + GRID_PIXEL_W;
    const gridBottom = GRID_OFFSET_Y + GRID_PIXEL_H;

    ctx.strokeStyle = `hsla(${gridHue}, 100%, 62%, ${pulse.toFixed(3)})`;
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

    // Subtle perspective rays radiating softly below the grid toward launch plane
    ctx.strokeStyle = `hsla(${gridHue}, 90%, 68%, ${(pulse * 0.72).toFixed(3)})`;
    ctx.beginPath();
    const vanishX = BOARD_WIDTH * 0.5;
    for (let c = 0; c <= GRID_COLS; c += 2) {
      const gx = GRID_OFFSET_X + c * CELL_SIZE;
      const spreadX = vanishX + (gx - vanishX) * 1.08;
      ctx.moveTo(gx, gridBottom);
      ctx.lineTo(spreadX, LAUNCH_Y);
    }
    ctx.stroke();

    // Danger warning pulse across row 10
    if (snapshot.dangerWarning) {
      const dangerPulse = 0.45 + 0.45 * Math.sin(this.time * 9.5);
      const row10Y = GRID_OFFSET_Y + 10 * CELL_SIZE;

      const warnGrad = ctx.createLinearGradient(0, row10Y, 0, row10Y + CELL_SIZE);
      warnGrad.addColorStop(0, `rgba(255, 36, 84, ${(0.22 * dangerPulse).toFixed(3)})`);
      warnGrad.addColorStop(1, `rgba(255, 36, 84, ${(0.05 * dangerPulse).toFixed(3)})`);
      ctx.fillStyle = warnGrad;
      ctx.fillRect(GRID_OFFSET_X, row10Y, GRID_PIXEL_W, CELL_SIZE);

      ctx.save();
      ctx.strokeStyle = `rgba(255, 48, 96, ${(0.55 + 0.4 * dangerPulse).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -this.time * 40;
      ctx.beginPath();
      ctx.moveTo(GRID_OFFSET_X - 4, row10Y);
      ctx.lineTo(gridRight + 4, row10Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Sleek neon side borders & Combo Fever rail glow
    const feverIntensity = clamp((snapshot.combo - 10) / 35, 0, 1);
    const railHue = snapshot.combo >= 30 ? 45 : isBoss ? 345 : gridHue;
    ctx.strokeStyle = `hsla(${railHue}, 100%, 64%, ${(0.36 + feverIntensity * 0.48).toFixed(3)})`;
    ctx.lineWidth = 2 + feverIntensity * 1.8;
    ctx.beginPath();
    ctx.moveTo(2, LAUNCH_Y);
    ctx.lineTo(2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, LAUNCH_Y);
    ctx.stroke();

    if (feverIntensity > 0.05) {
      const sweepY = LAUNCH_Y - ((this.time * 320) % LAUNCH_Y);
      const railGrad = ctx.createLinearGradient(0, sweepY - 70, 0, sweepY + 70);
      railGrad.addColorStop(0, 'rgba(255,255,255,0)');
      railGrad.addColorStop(0.5, `hsla(${railHue}, 100%, 72%, ${(feverIntensity * 0.7).toFixed(3)})`);
      railGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = railGrad;
      ctx.fillRect(0, sweepY - 70, 5, 140);
      ctx.fillRect(BOARD_WIDTH - 5, sweepY - 70, 5, 140);
    }

    // Floor baseline at LAUNCH_Y
    const floorGrad = ctx.createLinearGradient(0, LAUNCH_Y, 0, BOARD_HEIGHT);
    floorGrad.addColorStop(0, `hsla(${railHue}, 100%, 58%, 0.14)`);
    floorGrad.addColorStop(1, 'rgba(7, 8, 18, 0.94)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, LAUNCH_Y, BOARD_WIDTH, BOARD_HEIGHT - LAUNCH_Y);

    ctx.strokeStyle = snapshot.overdriveArmed
      ? 'rgba(255, 208, 64, 0.85)'
      : `hsla(${railHue}, 100%, 64%, 0.68)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, LAUNCH_Y);
    ctx.lineTo(BOARD_WIDTH - 10, LAUNCH_Y);
    ctx.stroke();
  }

  private drawTiles(ctx: CanvasRenderingContext2D, tiles: Tile[], snapshot: GameSnapshot): void {
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const x = GRID_OFFSET_X + tile.col * CELL_SIZE + 2;
      const y = GRID_OFFSET_Y + tile.row * CELL_SIZE + 2;
      const w = tile.widthCells * CELL_SIZE - 4;
      const h = tile.heightCells * CELL_SIZE - 4;
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const hw = w * 0.5;
      const hh = h * 0.5;
      const hue = computeBrickHue(tile);
      const scale = Math.max(0.75, 1 + tile.squash);
      const flash = clamp(tile.hitFlash, 0, 1);

      ctx.save();
      ctx.translate(cx, cy);
      if (scale !== 1) {
        ctx.scale(scale, scale);
      }

      if (tile.kind === 'square') {
        this.drawSquareTile(ctx, tile, hw, hh, w, h, hue, flash);
      } else if (isTriangleKind(tile.kind)) {
        this.drawTriangleTile(ctx, tile, tile.kind, hw, hh, w, h, hue, flash);
      } else if (tile.kind === 'add_ball') {
        this.drawAddBallTile(ctx, tile, hue, flash);
      } else if (tile.kind === 'splitter') {
        this.drawSplitterTile(ctx, hue, flash);
      } else if (
        tile.kind === 'laser_h' ||
        tile.kind === 'laser_v' ||
        tile.kind === 'laser_cross'
      ) {
        this.drawLaserTile(ctx, tile.kind, hue, flash);
      } else if (tile.kind === 'bomb') {
        this.drawBombTile(ctx, tile, hw, hh, w, h, hue, flash);
      } else if (tile.kind === 'bumper') {
        this.drawBumperTile(ctx, tile, hue, flash);
      } else if (tile.kind === 'black_hole') {
        this.drawBlackHoleTile(ctx, tile, flash);
      } else if (tile.kind === 'boss_core') {
        this.drawBossCoreTile(ctx, tile, hw, hh, w, h, hue, flash, snapshot.bossTurnsLeft);
      }

      this.drawTileStatusOverlays(ctx, tile, hw, hh, w, h);
      ctx.restore();
    }
  }

  private drawSquareTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    hw: number,
    hh: number,
    w: number,
    h: number,
    hue: number,
    flash: number,
  ): void {
    const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    grad.addColorStop(0, `hsla(${hue}, 82%, 22%, 0.94)`);
    grad.addColorStop(0.5, `hsla(${hue}, 76%, 12%, 0.94)`);
    grad.addColorStop(1, `hsla(${hue}, 84%, 17%, 0.94)`);

    traceRoundedRect(ctx, -hw, -hh, w, h, 7);
    ctx.fillStyle = grad;
    ctx.fill();

    // Glass top bevel highlight
    ctx.fillStyle = `hsla(${hue}, 100%, 84%, 0.2)`;
    traceRoundedRect(ctx, -hw + 2.5, -hh + 2.5, w - 5, Math.max(6, h * 0.26), 4);
    ctx.fill();

    // Bottom rim reflection
    ctx.fillStyle = `hsla(${hue}, 100%, 62%, 0.22)`;
    ctx.fillRect(-hw + 6, hh - 3, w - 12, 1.5);

    // Progressive fracture cracks when damaged
    const hpRatio = tile.hp / Math.max(1, tile.maxHp);
    if (hpRatio < 0.6 && tile.maxHp > 2) {
      ctx.strokeStyle = `hsla(${hue}, 100%, 88%, 0.45)`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -hh + 6);
      ctx.lineTo(-4, -2);
      ctx.lineTo(3, 6);
      if (hpRatio < 0.3) {
        ctx.moveTo(hw - 5, -hh + 8);
        ctx.lineTo(4, -3);
        ctx.lineTo(-6, hh - 6);
      }
      ctx.stroke();
    }

    traceRoundedRect(ctx, -hw, -hh, w, h, 7);
    ctx.strokeStyle = `hsl(${hue}, 100%, 66%)`;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    if (flash > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.82).toFixed(3)})`;
      ctx.fill();
    }

    this.drawCenteredHp(ctx, tile.hp, 0, 0.5, hue, w >= 60 ? 15 : 13);
  }

  private drawTriangleTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    kind: 'tri_tl' | 'tri_tr' | 'tri_bl' | 'tri_br',
    hw: number,
    hh: number,
    w: number,
    h: number,
    hue: number,
    flash: number,
  ): void {
    ctx.lineJoin = 'round';
    traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
    ctx.fillStyle = `hsla(${hue}, 78%, 14%, 0.92)`;
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue}, 100%, 65%)`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner bevel prism inset
    const cxOff = kind === 'tri_tl' || kind === 'tri_bl' ? -w / 6 : w / 6;
    const cyOff = kind === 'tri_tl' || kind === 'tri_tr' ? -h / 6 : h / 6;

    ctx.save();
    ctx.translate(cxOff, cyOff);
    ctx.scale(0.68, 0.68);
    ctx.translate(-cxOff, -cyOff);
    traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
    ctx.strokeStyle = `hsla(${hue}, 100%, 82%, 0.28)`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    if (flash > 0.01) {
      traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.82).toFixed(3)})`;
      ctx.fill();
    }

    this.drawCenteredHp(ctx, tile.hp, cxOff, cyOff + 0.5, hue, 11);
  }

  private drawAddBallTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    hue: number,
    flash: number,
  ): void {
    const pulse = 1 + 0.14 * Math.sin(this.time * 5.2 + tile.id);
    const outerR = 13.5 * pulse;

    ctx.beginPath();
    ctx.arc(0, 0, outerR + 3, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(${hue}, 100%, 68%, 0.35)`;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${hue}, 90%, 18%, 0.9)`;
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue}, 100%, 66%)`;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (flash > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.8).toFixed(3)})`;
      ctx.fill();
    }

    ctx.fillStyle = '#eafff3';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`+${Math.max(1, tile.value || 1)}`, 0, 0.5);
  }

  private drawSplitterTile(
    ctx: CanvasRenderingContext2D,
    hue: number,
    flash: number,
  ): void {
    const rot = this.time * 2.2;

    ctx.beginPath();
    ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${hue}, 85%, 14%, 0.72)`;
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue}, 100%, 65%, 0.45)`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    const outer = 14;
    const inner = 4.6;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? outer : inner;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = `hsla(${hue}, 100%, 60%, 0.35)`;
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue}, 100%, 74%)`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    if (flash > 0.01) {
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.75).toFixed(3)})`;
      ctx.fill();
    }
  }

  private drawLaserTile(
    ctx: CanvasRenderingContext2D,
    kind: 'laser_h' | 'laser_v' | 'laser_cross',
    hue: number,
    flash: number,
  ): void {
    const pulse = 0.75 + 0.25 * Math.sin(this.time * 7.5);

    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${hue}, 85%, 15%, 0.82)`;
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue}, 100%, 68%, 0.65)`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.lineCap = 'round';
    if (kind === 'laser_h' || kind === 'laser_cross') {
      ctx.strokeStyle = `hsla(${hue}, 100%, 72%, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
    }

    if (kind === 'laser_v' || kind === 'laser_cross') {
      ctx.strokeStyle = `hsla(${hue}, 100%, 72%, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 14);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 12);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    if (flash > 0.01) {
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.78).toFixed(3)})`;
      ctx.fill();
    }
  }

  private drawBombTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    hw: number,
    hh: number,
    w: number,
    h: number,
    hue: number,
    flash: number,
  ): void {
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 8 + tile.id);

    traceRoundedRect(ctx, -hw, -hh, w, h, 8);
    ctx.fillStyle = 'rgba(42, 10, 12, 0.94)';
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue}, 100%, 62%)`;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Pulsing hazard ring
    ctx.beginPath();
    ctx.arc(0, 0, 13 + pulse * 2.4, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(35, 100%, 64%, ${(0.35 + pulse * 0.4).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Molten hazard core
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(16, 100%, 54%, ${(0.3 + pulse * 0.25).toFixed(3)})`;
    ctx.fill();

    // Corner hazard ticks
    ctx.strokeStyle = '#ff9d2e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 8);
    ctx.lineTo(-hw + 4, -hh + 4);
    ctx.lineTo(-hw + 8, -hh + 4);
    ctx.moveTo(hw - 8, -hh + 4);
    ctx.lineTo(hw - 4, -hh + 4);
    ctx.lineTo(hw - 4, -hh + 8);
    ctx.moveTo(-hw + 4, hh - 8);
    ctx.lineTo(-hw + 4, hh - 4);
    ctx.lineTo(-hw + 8, hh - 4);
    ctx.moveTo(hw - 8, hh - 4);
    ctx.lineTo(hw - 4, hh - 4);
    ctx.lineTo(hw - 4, hh - 8);
    ctx.stroke();

    if (flash > 0.01) {
      traceRoundedRect(ctx, -hw, -hh, w, h, 8);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
      ctx.fill();
    }

    this.drawCenteredHp(ctx, tile.hp, 0, 0.5, 28, 13);
  }

  private drawBumperTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    hue: number,
    flash: number,
  ): void {
    const r = CELL_SIZE * 0.34;
    const pulse = 1 + 0.08 * Math.sin(this.time * 6 + tile.id);

    // Outer halo ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(${hue}, 100%, 70%, 0.36)`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Main bumper body
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${hue}, 80%, 16%, 0.95)`;
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue}, 100%, 66%)`;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Inner concentric neon ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    ctx.strokeStyle = 'hsla(185, 100%, 74%, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Center cap
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    if (flash > 0.01) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
      ctx.fill();
    }
  }

  private drawBlackHoleTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    flash: number,
  ): void {
    const r = CELL_SIZE * 0.36;
    const rot = this.time * 3.1 + tile.id;

    // Outer event horizon glow
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(180, 96, 255, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Swirling accretion arcs
    ctx.save();
    ctx.rotate(rot);
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, k * Math.PI, k * Math.PI + Math.PI * 0.65);
      ctx.strokeStyle = 'rgba(220, 140, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    // Abyss void center
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
    ctx.fillStyle = '#05020d';
    ctx.fill();
    ctx.strokeStyle = '#c46bff';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (flash > 0.01) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(210, 150, 255, ${(flash * 0.6).toFixed(3)})`;
      ctx.fill();
    }
  }

  private drawTileStatusOverlays(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    hw: number,
    hh: number,
    w: number,
    h: number,
  ): void {
    // 1. Energy Shield outer aura & shield pips
    if ((tile.shieldHp ?? 0) > 0) {
      traceRoundedRect(ctx, -hw - 2, -hh - 2, w + 4, h + 4, 8);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.92)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      const pips = Math.min(3, tile.shieldHp ?? 1);
      for (let i = 0; i < pips; i++) {
        ctx.beginPath();
        ctx.arc(hw - 6 - i * 7, -hh + 6, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#7bf6ff';
        ctx.fill();
      }
    }

    // 2. Regen Crystal indicator (+)
    if ((tile.regenRate ?? 0) > 0) {
      ctx.strokeStyle = tile.corroded ? '#b56bff' : '#39ff9c';
      ctx.lineWidth = 1.8;
      const gx = -hw + 7;
      const gy = -hh + 7;
      ctx.beginPath();
      ctx.moveTo(gx - 3, gy);
      ctx.lineTo(gx + 3, gy);
      ctx.moveTo(gx, gy - 3);
      ctx.lineTo(gx, gy + 3);
      ctx.stroke();
    }

    // 3. Blitz 2-step indicator (>>) or Cryo Frozen crystal border
    if (tile.fastStep) {
      if (tile.cryoFrozen) {
        traceRoundedRect(ctx, -hw + 1, -hh + 1, w - 2, h - 2, 5);
        ctx.fillStyle = 'rgba(120, 235, 255, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#9cf5ff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#ffb830';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-5, hh - 9);
        ctx.lineTo(0, hh - 5);
        ctx.lineTo(5, hh - 9);
        ctx.moveTo(-5, hh - 13);
        ctx.lineTo(0, hh - 9);
        ctx.lineTo(5, hh - 13);
        ctx.stroke();
      }
    }

    // 4. Corrosion aura
    if (tile.corroded) {
      ctx.beginPath();
      ctx.arc(-hw + 7, hh - 7, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = '#c46bff';
      ctx.fill();
    }

    // 5. Plasma Burn flickering flame tongues
    if ((tile.burnStacks ?? 0) > 0) {
      const flicker = 0.65 + 0.35 * Math.sin(this.time * 18 + tile.id);
      const count = Math.min(3, tile.burnStacks ?? 1);
      for (let b = 0; b < count; b++) {
        const bx = -hw + 8 + b * 9;
        const by = -hh + 2;
        ctx.fillStyle = `rgba(255, 130, 32, ${(0.75 * flicker).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(bx - 3, by + 2);
        ctx.lineTo(bx, by - 5 - flicker * 2);
        ctx.lineTo(bx + 3, by + 2);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 6. Armor Broken golden breach brackets
    if (tile.armorBroken) {
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 9);
      ctx.strokeStyle = `rgba(255, 212, 71, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-hw - 1, -hh - 1, w + 2, h + 2);
    }
  }

  private drawBossCoreTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    hw: number,
    hh: number,
    w: number,
    h: number,
    hue: number,
    flash: number,
    bossTurnsLeft: number | null,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.8);
    const urgent = bossTurnsLeft !== null && bossTurnsLeft <= 2;

    // Rotating outer cyber-reactor ring
    ctx.save();
    ctx.rotate(this.time * (urgent ? 1.8 : 0.75));
    ctx.beginPath();
    ctx.setLineDash([12, 8]);
    ctx.arc(0, 0, hw * 1.08, 0, Math.PI * 2);
    ctx.strokeStyle = urgent
      ? `rgba(255, 58, 92, ${(0.55 + pulse * 0.4).toFixed(3)})`
      : `hsla(${hue}, 100%, 66%, ${(0.28 + pulse * 0.25).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const bodyGrad = ctx.createRadialGradient(0, -6, 6, 0, 0, hw * 1.2);
    bodyGrad.addColorStop(0, `hsla(${hue}, 82%, 22%, 0.96)`);
    bodyGrad.addColorStop(1, 'rgba(18, 5, 22, 0.97)');

    traceRoundedRect(ctx, -hw, -hh, w, h, 12);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Double glowing boss border
    ctx.strokeStyle = urgent ? '#ff4068' : `hsl(${hue}, 100%, 64%)`;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    traceRoundedRect(ctx, -hw + 4, -hh + 4, w - 8, h - 8, 8);
    ctx.strokeStyle = `hsla(45, 100%, 68%, ${(0.35 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Boss Name tag
    if (tile.bossName) {
      ctx.font = '800 9.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 232, 160, 0.92)';
      ctx.fillText(tile.bossName, 0, -hh + 9);
    }

    // Fighting-game dual-layer HP bar (white drain trail + live bar)
    const barW = w - 18;
    const barH = 6;
    const barX = -barW * 0.5;
    const barY = -hh + 17;
    const ratio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);
    const displayRatio = clamp((tile.displayHp ?? tile.hp) / Math.max(1, tile.maxHp), ratio, 1);

    traceRoundedRect(ctx, barX, barY, barW, barH, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();

    if (displayRatio > ratio) {
      traceRoundedRect(ctx, barX, barY, Math.max(4, barW * displayRatio), barH, 3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fill();
    }

    if (ratio > 0) {
      traceRoundedRect(ctx, barX, barY, Math.max(4, barW * ratio), barH, 3);
      ctx.fillStyle = ratio > 0.5 ? '#ff3b8d' : ratio > 0.25 ? '#ff9d2e' : '#ffcf48';
      ctx.fill();
    }

    // Archetype geometric crest
    const arch = tile.bossArchetype ?? 'aegis';
    ctx.save();
    ctx.translate(0, -1);
    if (arch === 'overmind') {
      // Twin cyber eyes
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.ellipse(-11, -3, 5.5, 3, 0.15, 0, Math.PI * 2);
      ctx.ellipse(11, -3, 5.5, 3, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 120, 255, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -3, 18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (arch === 'sovereign') {
      // 5-point singularity crown
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(-19, -13);
      ctx.lineTo(-9, -7);
      ctx.lineTo(0, -17);
      ctx.lineTo(9, -7);
      ctx.lineTo(19, -13);
      ctx.lineTo(16, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 70, 120, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#ffd44a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      // Hexagonal Aegis / Titan core
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 - Math.PI / 6;
        const px = Math.cos(a) * 12;
        const py = Math.sin(a) * 12 - 3;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 212, 74, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#ffd44a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();

    if (flash > 0.01) {
      traceRoundedRect(ctx, -hw, -hh, w, h, 12);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.8).toFixed(3)})`;
      ctx.fill();
    }

    this.drawCenteredHp(ctx, tile.hp, 0, 16, 45, 17);

    if (bossTurnsLeft !== null) {
      ctx.font = '800 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = urgent ? '#ff5577' : '#ffd147';
      ctx.fillText(`⏱ ${bossTurnsLeft}回合`, 0, hh - 9);
    }
  }

  private drawCenteredHp(
    ctx: CanvasRenderingContext2D,
    hp: number,
    x: number,
    y: number,
    hue: number,
    fontSize: number,
  ): void {
    const label = formatHp(hp);
    const adjustedSize = label.length >= 4 ? Math.max(10, fontSize - 2) : fontSize;
    ctx.font = `700 ${adjustedSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `hsla(${hue}, 100%, 94%, 0.96)`;
    ctx.fillText(label, x, y);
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

    // Soft outer beam glow along aim polyline
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = `hsla(${aimHue}, 100%, 62%, 0.22)`;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    // Animated dashed inner laser guide
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = -this.time * 52;
    ctx.strokeStyle = `hsla(${aimHue}, 100%, 84%, 0.88)`;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.setLineDash([]);

    // Animated marching energy dots along the path
    const step = 26;
    const phase = (this.time * 52) % step;
    ctx.fillStyle = '#ffffff';
    for (let seg = 0; seg < pts.length - 1; seg++) {
      const ax = pts[seg].x;
      const ay = pts[seg].y;
      const bx = pts[seg + 1].x;
      const by = pts[seg + 1].y;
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
        ctx.arc(px, py, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Impact reticle circle at first hit point
    const hit = pts[1];
    const reticleR = BALL_RADIUS + 4.5 + Math.sin(this.time * 7) * 0.8;
    ctx.save();
    ctx.translate(hit.x, hit.y);
    ctx.rotate(this.time * 2.4);

    ctx.beginPath();
    ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${aimHue}, 100%, 72%, 0.35)`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, reticleR, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(${aimHue}, 100%, 74%, 0.9)`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Four reticle ticks
    ctx.beginPath();
    ctx.moveTo(-reticleR - 3, 0);
    ctx.lineTo(-reticleR + 2, 0);
    ctx.moveTo(reticleR - 2, 0);
    ctx.lineTo(reticleR + 3, 0);
    ctx.moveTo(0, -reticleR - 3);
    ctx.lineTo(0, -reticleR + 2);
    ctx.moveTo(0, reticleR - 2);
    ctx.lineTo(0, reticleR + 3);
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
    const pulse = 1 + 0.08 * Math.sin(this.time * 5.5);
    const turretAngle =
      snapshot.phase === 'AIMING' && engine.aimPreview.valid
        ? engine.aimPreview.angle
        : -Math.PI * 0.5;

    ctx.save();

    // Articulated rotating twin-rail cyber turret barrel
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(turretAngle + Math.PI * 0.5);
    const recoil =
      snapshot.phase === 'FIRING' && snapshot.ballsPendingLaunch > 0
        ? Math.sin(this.time * 48) * 1.8
        : 0;
    ctx.translate(0, recoil);

    ctx.strokeStyle = `hsla(${hue}, 100%, 74%, 0.85)`;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(-4.5, -18);
    ctx.moveTo(6, -4);
    ctx.lineTo(4.5, -18);
    ctx.stroke();

    ctx.fillStyle = `hsla(${hue}, 100%, 66%, 0.22)`;
    traceRoundedRect(ctx, -4, -17, 8, 13, 3);
    ctx.fill();
    ctx.restore();

    // Outer emitter ring
    ctx.beginPath();
    ctx.arc(lx, ly, 11.5 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${hue}, 100%, 55%, 0.18)`;
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue}, 100%, 66%)`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner core orb
    const orb = this.atlas.getOrbSprite(hue);
    if (orb) {
      const size = BALL_RADIUS * 4.4;
      ctx.drawImage(orb, lx - size * 0.5, ly - size * 0.5, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(lx, ly, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // Remaining ×N badge (hidden once 0 pending during FIRING so bottom HUD stays uncluttered)
    const badgeCount =
      snapshot.phase === 'FIRING' ? snapshot.ballsPendingLaunch : snapshot.totalBalls;
    if (!(snapshot.phase === 'FIRING' && badgeCount <= 0)) {
      const badgeX = clamp(lx, 30, BOARD_WIDTH - 30);
      const badgeY = ly - 24;
      const text = `×${badgeCount}`;

      ctx.font = '700 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      const textW = ctx.measureText(text).width;
      const pillW = Math.max(30, textW + 12);
      const pillH = 17;

      ctx.globalAlpha = 0.94;
      traceRoundedRect(ctx, badgeX - pillW * 0.5, badgeY - pillH * 0.5, pillW, pillH, 8.5);
      ctx.fillStyle = 'rgba(10, 14, 30, 0.9)';
      ctx.fill();
      ctx.strokeStyle = `hsla(${hue}, 100%, 66%, 0.65)`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = `hsl(${hue}, 100%, 86%)`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, badgeX, badgeY + 0.5);
    }

    ctx.restore();
  }

  private drawAdditiveLayer(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Ball ribbon trails & pre-baked glowing orb sprites
    const balls = engine.balls;
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i];
      if (!ball.active) continue;

      const hue = ball.isOverdrive ? 45 : ball.isPhantom ? 185 : ball.hue || 185;
      const n = Math.min(ball.trailCount, ball.trailX.length, ball.trailY.length);

      if (n >= 2) {
        const d0 =
          (ball.x - ball.trailX[0]) * (ball.x - ball.trailX[0]) +
          (ball.y - ball.trailY[0]) * (ball.y - ball.trailY[0]);
        const dLast =
          (ball.x - ball.trailX[n - 1]) * (ball.x - ball.trailX[n - 1]) +
          (ball.y - ball.trailY[n - 1]) * (ball.y - ball.trailY[n - 1]);
        const forward = dLast < d0; // true -> 0 is oldest tail, n-1 is newest
        const mid = Math.floor(n * 0.5);

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Tail half (soft & thinner)
        ctx.beginPath();
        for (let k = 0; k <= mid; k++) {
          const idx = forward ? k : n - 1 - k;
          const px = ball.trailX[idx];
          const py = ball.trailY[idx];
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = `hsla(${hue}, 100%, 65%, ${ball.isPhantom ? 0.16 : 0.24})`;
        ctx.lineWidth = ball.radius * 0.72;
        ctx.stroke();

        // Head half (bright & thicker connecting right to ball center)
        ctx.beginPath();
        for (let k = mid; k < n; k++) {
          const idx = forward ? k : n - 1 - k;
          const px = ball.trailX[idx];
          const py = ball.trailY[idx];
          if (k === mid) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.lineTo(ball.x, ball.y);
        ctx.strokeStyle = `hsla(${hue}, 100%, 74%, ${ball.isPhantom ? 0.34 : 0.48})`;
        ctx.lineWidth = ball.radius * 1.35;
        ctx.stroke();
      }

      const orb = this.atlas.getOrbSprite(hue);
      if (orb) {
        const size = ball.radius * (ball.isOverdrive ? 6.2 : 5.2);
        ctx.globalAlpha = ball.isPhantom ? 0.78 : 1;
        ctx.drawImage(orb, ball.x - size * 0.5, ball.y - size * 0.5, size, size);
      } else {
        ctx.globalAlpha = ball.isPhantom ? 0.78 : 1;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
        ctx.fillStyle = `hsl(${hue}, 100%, 75%)`;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 2. Dual-core LaserBeams
    const lasers = engine.lasers;
    ctx.lineCap = 'round';
    for (let i = 0; i < lasers.length; i++) {
      const l = lasers[i];
      if (!l.active) continue;
      const alpha = clamp(l.life / Math.max(0.001, l.maxLife), 0, 1);

      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.strokeStyle = `hsla(${l.hue}, 100%, 60%, ${(alpha * 0.65).toFixed(3)})`;
      ctx.lineWidth = l.width * (0.85 + 0.55 * alpha);
      ctx.stroke();

      ctx.strokeStyle = `hsla(${l.hue}, 100%, 80%, ${(alpha * 0.88).toFixed(3)})`;
      ctx.lineWidth = Math.max(3, l.width * 0.45);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.8, l.width * 0.2);
      ctx.stroke();
    }

    // 3. Sweeping horizontal shockwave bars
    for (let i = 0; i < this.sweepBarCount; i++) {
      const b = this.sweepBars[i];
      const alpha = clamp(b.life / Math.max(0.001, b.maxLife), 0, 1);

      ctx.beginPath();
      ctx.moveTo(0, b.y);
      ctx.lineTo(BOARD_WIDTH, b.y);
      ctx.strokeStyle = `hsla(${b.hue}, 100%, 65%, ${(alpha * 0.5).toFixed(3)})`;
      ctx.lineWidth = 14 * alpha + 4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // 4. Shockwave rings
    for (let i = 0; i < this.ringCount; i++) {
      const r = this.rings[i];
      const t = 1 - clamp(r.life / Math.max(0.001, r.maxLife), 0, 1);
      const easeOut = 1 - (1 - t) * (1 - t);
      const radius = lerp(r.radius, r.maxRadius, easeOut);
      const alpha = (1 - t) * 0.85;

      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${r.hue}, 100%, 74%, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.8 * (1 - t) + 0.8;
      ctx.stroke();
    }

    // 5. Jagged lightning arcs
    const flickerBucket = Math.floor(this.time * 32);
    for (let i = 0; i < this.arcCount; i++) {
      const a = this.arcs[i];
      const alpha = clamp(a.life / Math.max(0.001, a.maxLife), 0, 1);
      const dx = a.x2 - a.x1;
      const dy = a.y2 - a.y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const px = -dy / len;
      const py = dx / len;
      const segments = 6;
      const jitterAmp = Math.min(16, len * 0.16);

      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      for (let s = 1; s < segments; s++) {
        const t = s / segments;
        const n = hash01(a.seed * 31 + s * 17 + flickerBucket) * 2 - 1;
        const jx = a.x1 + dx * t + px * n * jitterAmp;
        const jy = a.y1 + dy * t + py * n * jitterAmp;
        ctx.lineTo(jx, jy);
      }
      ctx.lineTo(a.x2, a.y2);

      ctx.strokeStyle = `hsla(192, 100%, 66%, ${(alpha * 0.72).toFixed(3)})`;
      ctx.lineWidth = 4.6;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // 6. Pre-baked glowing sparks
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      const alpha = clamp(p.life / Math.max(0.001, p.maxLife), 0, 1);
      const radius = p.size * (0.45 + 0.55 * alpha);
      const sprite = this.atlas.getSparkSprite(p.hue);

      ctx.globalAlpha = alpha;
      if (sprite) {
        const drawR = radius * 2.1;
        ctx.drawImage(sprite, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `hsl(${p.hue}, 100%, 75%)`;
        ctx.fill();
      }
    }

    // 7. Pre-baked 4-point starburst flares (crits, boss hits, explosions)
    for (let i = 0; i < this.flareCount; i++) {
      const f = this.flares[i]!;
      const alpha = clamp(f.life / Math.max(0.001, f.maxLife), 0, 1);
      const scale = 0.65 + (1 - alpha) * 0.65;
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

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const texts = engine.floatingTexts;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    for (let i = 0; i < texts.length; i++) {
      const ft = texts[i];
      if (!ft.active) continue;

      const maxLife = Math.max(0.001, ft.maxLife);
      const t = 1 - clamp(ft.life / maxLife, 0, 1);
      const pop = t < 0.16 ? 0.65 + (t / 0.16) * 0.5 : 1.15 - (t - 0.16) * 0.22;
      const alpha = ft.life < maxLife * 0.35 ? clamp(ft.life / (maxLife * 0.35), 0, 1) : 1;
      const fontSize = Math.round(13 * ft.scale * pop);

      ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(7, 8, 18, ${(0.88 * alpha).toFixed(3)})`;
      ctx.strokeText(ft.text, ft.x, ft.y);

      ctx.fillStyle = `hsla(${ft.hue}, 100%, 78%, ${alpha.toFixed(3)})`;
      ctx.fillText(ft.text, ft.x, ft.y);
    }

    ctx.restore();
  }

  private drawScreenFlash(ctx: CanvasRenderingContext2D): void {
    if (this.flashAlpha <= 0.005) return;

    ctx.save();
    if (this.rainbowFlash > 0.01) {
      const grad = ctx.createLinearGradient(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
      const a = (this.flashAlpha * 0.42).toFixed(3);
      grad.addColorStop(0.0, `rgba(0, 240, 255, ${a})`);
      grad.addColorStop(0.33, `rgba(255, 64, 210, ${a})`);
      grad.addColorStop(0.66, `rgba(255, 214, 68, ${a})`);
      grad.addColorStop(1.0, `rgba(72, 255, 160, ${a})`);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = `hsla(${this.flashHue}, 100%, 62%, ${(this.flashAlpha * 0.36).toFixed(3)})`;
    }
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    ctx.restore();
  }
}
