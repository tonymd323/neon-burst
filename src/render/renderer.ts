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

const GRID_PIXEL_W = GRID_COLS * CELL_SIZE;
const GRID_PIXEL_H = GRID_ROWS * CELL_SIZE;

// Unwrapped hue stops: Cyan (185) -> Lime (135) -> Gold (45) -> Magenta (320 = -40) -> Crimson (358 = -2)
const BRICK_HUE_STOPS = [185, 135, 45, -40, -2] as const;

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
          this.spawnRadialSparks(ev.x, ev.y, 12, 45, 95, 270, 2.8, 5.2, 0.24, 0.42);
          this.addShake(2.8);
        } else {
          const count = 4 + Math.floor(Math.random() * 4);
          this.spawnRadialSparks(ev.x, ev.y, count, ev.hue, 70, 210, 2.2, 4.0, 0.18, 0.34);
          this.addShake(0.9);
        }
        break;
      }
      case 'brick_destroy': {
        const isBoss = ev.kind === 'boss_core';
        const count = isBoss ? 48 : 22 + Math.floor(Math.random() * 13);
        this.spawnRadialSparks(
          ev.x,
          ev.y,
          count,
          ev.hue,
          90,
          isBoss ? 410 : 330,
          3.0,
          isBoss ? 8.5 : 6.8,
          0.28,
          0.62,
        );
        this.spawnRing(ev.x, ev.y, 6, isBoss ? 130 : 54, 0.34, ev.hue);
        this.addShake(isBoss ? 10.5 : 4.5);
        break;
      }
      case 'bomb_explode': {
        this.spawnRadialSparks(ev.x, ev.y, 35, 15, 130, 440, 4.0, 8.8, 0.32, 0.72);
        this.spawnRadialSparks(ev.x, ev.y, 20, 45, 80, 320, 3.2, 6.8, 0.26, 0.56);
        this.spawnRing(ev.x, ev.y, 10, Math.max(ev.radius * 1.15, 118), 0.44, 15);
        this.spawnRing(ev.x, ev.y, 6, 72, 0.3, 45);
        this.addShake(11);
        this.flashAlpha = Math.max(this.flashAlpha, 0.32);
        this.flashHue = 15;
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
  }

  private drawBackdropAndGrid(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    // Cyber-void atmospheric gradient
    const bgGrad = ctx.createRadialGradient(
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.25,
      20,
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.55,
      BOARD_HEIGHT * 0.78,
    );
    bgGrad.addColorStop(0, '#0d1228');
    bgGrad.addColorStop(0.55, '#080a17');
    bgGrad.addColorStop(1, '#05060e');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Breathing perspective grid inside [GRID_OFFSET_X, GRID_OFFSET_Y]
    const pulse = 0.055 + 0.028 * Math.sin(this.time * 1.9);
    const gridRight = GRID_OFFSET_X + GRID_PIXEL_W;
    const gridBottom = GRID_OFFSET_Y + GRID_PIXEL_H;

    ctx.strokeStyle = `rgba(0, 225, 255, ${pulse.toFixed(3)})`;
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
    ctx.strokeStyle = `rgba(110, 140, 255, ${(pulse * 0.65).toFixed(3)})`;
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

    // Sleek neon side borders & top wall frame
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(2, LAUNCH_Y);
    ctx.lineTo(2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, LAUNCH_Y);
    ctx.stroke();

    // Floor baseline at LAUNCH_Y
    const floorGrad = ctx.createLinearGradient(0, LAUNCH_Y, 0, BOARD_HEIGHT);
    floorGrad.addColorStop(0, 'rgba(0, 240, 255, 0.12)');
    floorGrad.addColorStop(1, 'rgba(7, 8, 18, 0.92)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, LAUNCH_Y, BOARD_WIDTH, BOARD_HEIGHT - LAUNCH_Y);

    ctx.strokeStyle = snapshot.overdriveArmed
      ? 'rgba(255, 208, 64, 0.78)'
      : 'rgba(0, 240, 255, 0.65)';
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
    traceRoundedRect(ctx, -hw, -hh, w, h, 6);
    ctx.fillStyle = `hsla(${hue}, 78%, 13%, 0.92)`;
    ctx.fill();

    // Top bevel highlight
    ctx.fillStyle = `hsla(${hue}, 100%, 76%, 0.16)`;
    traceRoundedRect(ctx, -hw + 2, -hh + 2, w - 4, Math.max(6, h * 0.28), 4);
    ctx.fill();

    traceRoundedRect(ctx, -hw, -hh, w, h, 6);
    ctx.strokeStyle = `hsl(${hue}, 100%, 64%)`;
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
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5);

    traceRoundedRect(ctx, -hw, -hh, w, h, 10);
    ctx.fillStyle = 'rgba(34, 8, 28, 0.95)';
    ctx.fill();

    // Double glowing boss border
    ctx.strokeStyle = `hsl(${hue}, 100%, 64%)`;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    traceRoundedRect(ctx, -hw + 4, -hh + 4, w - 8, h - 8, 7);
    ctx.strokeStyle = `hsla(45, 100%, 68%, ${(0.35 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Top health progress bar
    const barW = w - 18;
    const barH = 6;
    const barX = -barW * 0.5;
    const barY = -hh + 10;
    const ratio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);

    traceRoundedRect(ctx, barX, barY, barW, barH, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();

    if (ratio > 0) {
      traceRoundedRect(ctx, barX, barY, Math.max(4, barW * ratio), barH, 3);
      ctx.fillStyle = ratio > 0.35 ? '#ff3b8d' : '#ffcf48';
      ctx.fill();
    }

    // Geometric crown emblem
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.lineTo(-17, -18);
    ctx.lineTo(-7, -12);
    ctx.lineTo(0, -21);
    ctx.lineTo(7, -12);
    ctx.lineTo(17, -18);
    ctx.lineTo(14, -6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 212, 74, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#ffd44a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (flash > 0.01) {
      traceRoundedRect(ctx, -hw, -hh, w, h, 10);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.8).toFixed(3)})`;
      ctx.fill();
    }

    this.drawCenteredHp(ctx, tile.hp, 0, 12, 45, 17);

    if (bossTurnsLeft !== null) {
      ctx.font = '800 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = bossTurnsLeft <= 2 ? '#ff5577' : '#ffd147';
      ctx.fillText(`⏱ ${bossTurnsLeft}回合`, 0, hh - 10);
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
    const pulse = 1 + 0.1 * Math.sin(this.time * 5.5);

    ctx.save();
    // Outer ring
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

    // Angle indicator arrow when aiming
    if (snapshot.phase === 'AIMING' && engine.aimPreview.valid) {
      const angle = engine.aimPreview.angle;
      const tipX = lx + Math.cos(angle) * 23;
      const tipY = ly + Math.sin(angle) * 23;
      const leftX = lx + Math.cos(angle - 0.35) * 15;
      const leftY = ly + Math.sin(angle - 0.35) * 15;
      const rightX = lx + Math.cos(angle + 0.35) * 15;
      const rightY = ly + Math.sin(angle + 0.35) * 15;

      ctx.beginPath();
      ctx.moveTo(leftX, leftY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(rightX, rightY);
      ctx.strokeStyle = `hsl(${hue}, 100%, 80%)`;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Remaining ×N badge
    const badgeCount =
      snapshot.phase === 'FIRING' ? snapshot.ballsPendingLaunch : snapshot.totalBalls;
    const badgeX = clamp(lx, 30, BOARD_WIDTH - 30);
    const badgeY = ly + 21;
    const text = `×${badgeCount}`;

    ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    const textW = ctx.measureText(text).width;
    const pillW = Math.max(32, textW + 14);
    const pillH = 18;

    ctx.globalAlpha = snapshot.phase === 'FIRING' && badgeCount === 0 ? 0.45 : 0.95;
    traceRoundedRect(ctx, badgeX - pillW * 0.5, badgeY - pillH * 0.5, pillW, pillH, 9);
    ctx.fillStyle = 'rgba(10, 14, 30, 0.9)';
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue}, 100%, 66%, 0.65)`;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = `hsl(${hue}, 100%, 84%)`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, badgeX, badgeY + 0.5);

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
