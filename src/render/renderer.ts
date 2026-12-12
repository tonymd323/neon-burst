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
import { drawInkSplat, drawTileArtwork, traceRoundedRect } from './tileArt';

const MAX_PARTICLES = 1200;
const MAX_RINGS = 36;
const MAX_ARCS = 28;
const MAX_SWEEP_BARS = 10;

const GRID_PIXEL_W = GRID_COLS * CELL_SIZE;
const GRID_PIXEL_H = GRID_ROWS * CELL_SIZE;
const INK_OUTLINE = '#0c0e18';
const INK_CANVAS_SCALE = 2;

// Vivid Splatoon Turf-War signature ink hues
const SPLATOON_PALETTE = [82, 338, 174, 28, 270, 50] as const;

interface InkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  hue: number;
  heavy: boolean;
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

function getHeroHue(snapshot: GameSnapshot): number {
  return Number.isFinite(snapshot.heroInkHue) ? snapshot.heroInkHue : 84;
}

function getPhantomInkHue(heroHue: number): number {
  const h = ((heroHue % 360) + 360) % 360;
  if (h >= 295 || h <= 25) return 174; // Hot pink/red hero -> Turquoise phantoms
  if (h > 25 && h <= 65) return 272;  // Gold hero -> Violet phantoms
  return 338;                          // Lime/Turquoise hero -> Hot Squid Pink phantoms
}

/** Maps any game event hue into vivid high-contrast Splatoon ink colors. */
function toSplatoonInkHue(rawHue: number, seed: number): number {
  if (!Number.isFinite(rawHue)) {
    return SPLATOON_PALETTE[Math.abs(Math.floor(seed)) % SPLATOON_PALETTE.length]!;
  }
  const h = ((rawHue % 360) + 360) % 360;
  if (h >= 70 && h <= 155) return 84; // Acid Lime
  if (h > 155 && h <= 220) return 174; // Turf Turquoise
  if (h > 220 && h <= 295) return 272; // Splatfest Violet
  if (h > 295 || h <= 10) return 338; // Hot Squid Pink
  if (h > 10 && h <= 36) return 24; // Vivid Splat Orange
  return 50; // Ink Gold
}

/**
 * High-FPS Splatoon-inspired Canvas 2D renderer with persistent glossy floor ink splatters,
 * chunky comic-ink outlines, urban skatepark turf court, and zero-GC liquid droplet pools.
 */
export class NeonRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly atlas: SpriteAtlas;

  // Pre-baked urban concrete court & persistent glossy ink splatter layer
  private readonly arenaCanvas: HTMLCanvasElement | null;
  private readonly inkCanvas: HTMLCanvasElement | null;
  private readonly inkCtx: CanvasRenderingContext2D | null;

  private cssWidth = BOARD_WIDTH;
  private cssHeight = BOARD_HEIGHT;
  private dpr = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  private time = 0;
  private shake = 0;
  private flashAlpha = 0;
  private flashHue = 84;
  private rainbowFlash = 0;
  private splatSeed = 1;
  private arcSeedCounter = 1;
  private lastWaveSeen = 0;
  private lastScoreSeen = 0;
  private lastHeroHueSeen = 84;

  // Zero-GC pools
  private readonly particles: InkParticle[];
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

    this.arenaCanvas = this.bakeUrbanCourtBackdrop();
    if (typeof document !== 'undefined') {
      const ic = document.createElement('canvas');
      ic.width = BOARD_WIDTH * INK_CANVAS_SCALE;
      ic.height = BOARD_HEIGHT * INK_CANVAS_SCALE;
      this.inkCanvas = ic;
      this.inkCtx = ic.getContext('2d');
      if (this.inkCtx) {
        this.inkCtx.scale(INK_CANVAS_SCALE, INK_CANVAS_SCALE);
        this.resetInkCanvas();
      }
    } else {
      this.inkCanvas = null;
      this.inkCtx = null;
    }

    this.particles = new Array<InkParticle>(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i] = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 4,
        hue: 84,
        heavy: false,
      };
    }

    this.rings = new Array<ShockwaveRing>(MAX_RINGS);
    for (let i = 0; i < MAX_RINGS; i++) {
      this.rings[i] = { x: 0, y: 0, radius: 6, maxRadius: 44, life: 0, maxLife: 1, hue: 84 };
    }

    this.arcs = new Array<LightningArc>(MAX_ARCS);
    for (let i = 0; i < MAX_ARCS; i++) {
      this.arcs[i] = { x1: 0, y1: 0, x2: 0, y2: 0, life: 0, maxLife: 1, seed: i + 1 };
    }

    this.sweepBars = new Array<SweepBar>(MAX_SWEEP_BARS);
    for (let i = 0; i < MAX_SWEEP_BARS; i++) {
      this.sweepBars[i] = { y: 0, vy: -460, life: 0, maxLife: 1, hue: 84 };
    }

    const initW = canvas.clientWidth || canvas.width || BOARD_WIDTH;
    const initH = canvas.clientHeight || canvas.height || BOARD_HEIGHT;
    const initDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.updateTransformMetrics(initW, initH, initDpr);
  }

  /** Pre-bakes the Splatoon urban skatepark concrete court texture once at startup. */
  private bakeUrbanCourtBackdrop(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = BOARD_WIDTH * 2;
    c.height = BOARD_HEIGHT * 2;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    ctx.scale(2, 2);

    // 1. Rich urban night-skatepark slate concrete base
    const grad = ctx.createLinearGradient(0, 0, 0, BOARD_HEIGHT);
    grad.addColorStop(0, '#1b1f33');
    grad.addColorStop(0.55, '#161a2b');
    grad.addColorStop(1, '#121524');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // 2. Subtle asphalt aggregate speckle grain (makes glossy ink splatters POP!)
    for (let i = 0; i < 620; i++) {
      const gx = hash01(i * 19.7 + 1) * BOARD_WIDTH;
      const gy = hash01(i * 37.3 + 5) * BOARD_HEIGHT;
      const r = 0.6 + hash01(i * 53.1) * 1.4;
      const bright = i % 3 === 0;
      ctx.fillStyle = bright ? 'rgba(255, 255, 255, 0.045)' : 'rgba(6, 8, 16, 0.22)';
      ctx.fillRect(gx, gy, r, r);
    }

    // 3. Subtle diagonal skatepark concrete slab seams
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1.2;
    for (let y = GRID_OFFSET_Y; y <= LAUNCH_Y; y += CELL_SIZE * 2) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(BOARD_WIDTH, y);
      ctx.stroke();
    }

    // 4. Bold white painted turf-war court markings (like Splatoon stage floor decals!)
    const cx = BOARD_WIDTH * 0.5;
    const cy = GRID_OFFSET_Y + GRID_PIXEL_H * 0.5;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 68, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.stroke();

    // Center court horizontal line
    ctx.beginPath();
    ctx.moveTo(GRID_OFFSET_X, cy);
    ctx.lineTo(cx - 68, cy);
    ctx.moveTo(cx + 68, cy);
    ctx.lineTo(GRID_OFFSET_X + GRID_PIXEL_W, cy);
    ctx.stroke();

    // Subtle tile grid stencil marks
    const gridRight = GRID_OFFSET_X + GRID_PIXEL_W;
    const gridBottom = GRID_OFFSET_Y + GRID_PIXEL_H;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let col = 0; col <= GRID_COLS; col++) {
      const gx = GRID_OFFSET_X + col * CELL_SIZE;
      ctx.moveTo(gx, GRID_OFFSET_Y);
      ctx.lineTo(gx, gridBottom);
    }
    for (let row = 0; row <= GRID_ROWS; row++) {
      const gy = GRID_OFFSET_Y + row * CELL_SIZE;
      ctx.moveTo(GRID_OFFSET_X, gy);
      ctx.lineTo(gridRight, gy);
    }
    ctx.stroke();

    // Street-art directional turf arrows near launch zone
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (let i = 0; i < 3; i++) {
      const ay = LAUNCH_Y - 26 - i * 16;
      ctx.beginPath();
      ctx.moveTo(cx, ay - 9);
      ctx.lineTo(cx + 22, ay + 3);
      ctx.lineTo(cx + 15, ay + 3);
      ctx.lineTo(cx, ay - 4);
      ctx.lineTo(cx - 15, ay + 3);
      ctx.lineTo(cx - 22, ay + 3);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle halftone graffiti dot cluster in corners
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 5; col++) {
        ctx.beginPath();
        ctx.arc(14 + col * 8, GRID_OFFSET_Y + 8 + r * 8, 1.8 - r * 0.25, 0, Math.PI * 2);
        ctx.arc(
          BOARD_WIDTH - 14 - col * 8,
          LAUNCH_Y - 12 - r * 8,
          1.8 - r * 0.25,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    return c;
  }

  /** Clears the persistent floor ink canvas and seeds fresh opening street-art splats. */
  resetInkCanvas(heroHue = 84): void {
    const ictx = this.inkCtx;
    if (!ictx) return;
    ictx.save();
    ictx.setTransform(1, 0, 0, 1, 0, 0);
    ictx.clearRect(0, 0, BOARD_WIDTH * INK_CANVAS_SCALE, BOARD_HEIGHT * INK_CANVAS_SCALE);
    ictx.restore();

    const phantomHue = getPhantomInkHue(heroHue);
    // Playful opening corner turf splats showcasing the active hero's ink palette!
    drawInkSplat(ictx, 42, LAUNCH_Y - 22, 26, heroHue, 11, 0.44);
    drawInkSplat(ictx, BOARD_WIDTH - 46, LAUNCH_Y - 26, 28, phantomHue, 23, 0.42);
    drawInkSplat(ictx, 34, GRID_OFFSET_Y + 38, 20, 174, 37, 0.32);
    drawInkSplat(ictx, BOARD_WIDTH - 36, GRID_OFFSET_Y + 52, 22, 28, 49, 0.32);
  }

  private splatFloor(x: number, y: number, radius: number, hue: number, alpha = 0.72): void {
    const ictx = this.inkCtx;
    if (!ictx) return;
    if (y > LAUNCH_Y - 2) return;
    this.splatSeed += 1;
    drawInkSplat(ictx, x, y, radius, hue, this.splatSeed, alpha);
  }

  private gentlyFadeOldInk(amount = 0.08): void {
    const ictx = this.inkCtx;
    if (!ictx) return;
    ictx.save();
    ictx.setTransform(1, 0, 0, 1, 0, 0);
    ictx.globalCompositeOperation = 'destination-out';
    ictx.fillStyle = `rgba(0, 0, 0, ${amount})`;
    ictx.fillRect(0, 0, BOARD_WIDTH * INK_CANVAS_SCALE, BOARD_HEIGHT * INK_CANVAS_SCALE);
    ictx.restore();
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
        const inkHue = ev.crit ? 50 : toSplatoonInkHue(ev.hue, this.splatSeed);
        if (ev.crit) {
          this.splatFloor(ev.x, ev.y, 20 + Math.random() * 8, 50, 0.78);
          this.spawnInkDroplets(ev.x, ev.y, 12, 50, 120, 320, 3.2, 6.4, 0.28, 0.52, true);
          this.spawnRing(ev.x, ev.y, 8, 42, 0.24, 50);
          this.addShake(3.2);
        } else {
          // Splat juicy paint droplet onto the floor on hits!
          if (Math.random() < 0.65) {
            this.splatFloor(
              ev.x + (Math.random() - 0.5) * 16,
              ev.y + (Math.random() - 0.5) * 16,
              9 + Math.random() * 7,
              inkHue,
              0.56,
            );
          }
          this.spawnInkDroplets(ev.x, ev.y, 5, inkHue, 85, 220, 2.4, 4.8, 0.22, 0.4, false);
          this.addShake(0.9);
        }
        break;
      }
      case 'brick_destroy': {
        const isBoss = ev.kind === 'boss_core';
        const inkHue = toSplatoonInkHue(ev.hue, this.splatSeed);
        if (isBoss) {
          // Massive multi-color Splatoon Turf Victory explosion!
          for (let k = 0; k < 5; k++) {
            const ox = (Math.random() - 0.5) * 76;
            const oy = (Math.random() - 0.5) * 76;
            const h = SPLATOON_PALETTE[k % SPLATOON_PALETTE.length]!;
            this.splatFloor(ev.x + ox, ev.y + oy, 34 + Math.random() * 20, h, 0.88);
          }
          this.spawnInkDroplets(ev.x, ev.y, 54, 338, 120, 460, 4.2, 9.5, 0.36, 0.76, true);
          this.spawnInkDroplets(ev.x, ev.y, 34, 84, 90, 380, 3.6, 8.2, 0.32, 0.68, true);
          this.spawnRing(ev.x, ev.y, 12, 170, 0.48, 84);
          this.spawnRing(ev.x, ev.y, 8, 115, 0.36, 338);
          this.rainbowFlash = 0.9;
          this.flashAlpha = 0.5;
          this.addShake(12.5);
        } else {
          // Juicy glossy paint splat right where the brick popped!
          this.splatFloor(ev.x, ev.y, 24 + Math.random() * 12, inkHue, 0.82);
          this.spawnInkDroplets(ev.x, ev.y, 18, inkHue, 95, 340, 3.2, 6.8, 0.28, 0.58, true);
          this.spawnRing(ev.x, ev.y, 6, 56, 0.3, inkHue);
          this.addShake(4.8);
        }
        break;
      }
      case 'bomb_explode': {
        // Huge Splat Bomb ink blast!
        this.splatFloor(ev.x, ev.y, 56, 24, 0.9);
        this.splatFloor(ev.x - 24, ev.y + 18, 32, 50, 0.84);
        this.splatFloor(ev.x + 26, ev.y - 16, 30, 338, 0.84);
        this.spawnInkDroplets(ev.x, ev.y, 38, 24, 150, 480, 4.2, 9.2, 0.32, 0.72, true);
        this.spawnInkDroplets(ev.x, ev.y, 22, 50, 90, 340, 3.4, 7.6, 0.28, 0.6, true);
        this.spawnRing(ev.x, ev.y, 10, Math.max(ev.radius * 1.2, 130), 0.44, 24);
        this.spawnRing(ev.x, ev.y, 6, 84, 0.32, 50);
        this.addShake(11.5);
        this.flashAlpha = Math.max(this.flashAlpha, 0.36);
        this.flashHue = 24;
        break;
      }
      case 'burn_tick': {
        this.splatFloor(ev.x, ev.y, 12, 24, 0.52);
        this.spawnInkDroplets(ev.x, ev.y, 7, 24, 45, 150, 2.5, 4.8, 0.22, 0.42, false);
        break;
      }
      case 'boss_phase': {
        this.splatFloor(ev.x, ev.y, 52, 338, 0.86);
        this.spawnRing(ev.x, ev.y, 14, 155, 0.48, 338);
        this.spawnInkDroplets(ev.x, ev.y, 34, 338, 130, 410, 3.6, 7.8, 0.3, 0.62, true);
        this.flashHue = 338;
        this.flashAlpha = 0.42;
        this.addShake(9.5);
        break;
      }
      case 'synergy_unlock': {
        this.rainbowFlash = 0.92;
        this.flashAlpha = 0.44;
        this.splatFloor(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 48, 84, 0.75);
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 12, 215, 0.52, 50);
        this.spawnInkDroplets(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.45, 34, 84, 110, 360, 3.5, 7.2, 0.34, 0.74, true);
        break;
      }
      case 'laser_fire': {
        const inkHue = toSplatoonInkHue(ev.hue, this.splatSeed);
        // Paint glossy ink splatter trail along the entire Killer Wail / Inkjet beam!
        const steps = 6;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const sx = lerp(ev.x1, ev.x2, t) + (Math.random() - 0.5) * 10;
          const sy = lerp(ev.y1, ev.y2, t) + (Math.random() - 0.5) * 10;
          this.splatFloor(sx, sy, 11 + Math.random() * 6, inkHue, 0.62);
        }
        const mx = (ev.x1 + ev.x2) * 0.5;
        const my = (ev.y1 + ev.y2) * 0.5;
        this.spawnInkDroplets(mx, my, 10, inkHue, 70, 220, 2.8, 5.2, 0.2, 0.36, false);
        this.addShake(2.4);
        break;
      }
      case 'overdrive_cast':
      case 'zen_shield': {
        const isOverdrive = ev.type === 'overdrive_cast';
        const baseHue = isOverdrive ? 50 : 84;
        this.rainbowFlash = 1.0;
        this.flashAlpha = 0.52;
        this.flashHue = baseHue;
        this.addShake(10);

        // Sweeping Splatoon Paint-Roller wave bars!
        const sweepHues = isOverdrive ? [50, 338, 84, 174] : [84, 174, 272, 50];
        for (let i = 0; i < sweepHues.length; i++) {
          const startY = LAUNCH_Y - i * 26;
          this.spawnSweepBar(startY, -(580 + i * 90), 0.6 + i * 0.06, sweepHues[i]!);
        }

        // Giant Splatfest ink splatters across the court!
        for (let b = 0; b < 7; b++) {
          const bx = 48 + ((b * 58) % (BOARD_WIDTH - 96));
          const by = 135 + ((b * 77) % 340);
          const h = SPLATOON_PALETTE[b % SPLATOON_PALETTE.length]!;
          this.splatFloor(bx, by, 30 + Math.random() * 18, h, 0.8);
          this.spawnInkDroplets(bx, by, 14, h, 110, 380, 3.6, 7.4, 0.34, 0.72, true);
        }
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.5, 14, 250, 0.54, baseHue);
        break;
      }
      case 'lightning_arc': {
        this.spawnArc(ev.x1, ev.y1, ev.x2, ev.y2, 0.24);
        this.splatFloor(ev.x2, ev.y2, 12, 174, 0.6);
        this.spawnInkDroplets(ev.x2, ev.y2, 7, 174, 80, 220, 2.4, 4.6, 0.18, 0.34, false);
        break;
      }
      case 'pickup_ball': {
        this.splatFloor(ev.x, ev.y, 18, 84, 0.74);
        this.spawnRing(ev.x, ev.y, 4, 38, 0.32, 84);
        this.spawnInkDroplets(ev.x, ev.y, 12, 84, 70, 210, 2.8, 5.2, 0.22, 0.44, true);
        break;
      }
      case 'splitter_trigger': {
        this.splatFloor(ev.x, ev.y, 16, 174, 0.7);
        this.spawnRing(ev.x, ev.y, 4, 34, 0.28, 174);
        this.spawnInkDroplets(ev.x, ev.y, 10, 174, 75, 220, 2.6, 4.8, 0.2, 0.38, false);
        break;
      }
      case 'bumper_hit': {
        this.splatFloor(ev.x, ev.y, 20, 338, 0.76);
        this.spawnRing(ev.x, ev.y, 8, 46, 0.3, 338);
        this.spawnInkDroplets(ev.x, ev.y, 14, 338, 90, 260, 3.0, 5.8, 0.22, 0.42, true);
        this.addShake(2.6);
        break;
      }
      case 'wave_clear': {
        this.gentlyFadeOldInk(0.1);
        this.spawnInkDroplets(BOARD_WIDTH * 0.5, GRID_OFFSET_Y + 24, 18, 84, 90, 250, 3.0, 5.6, 0.28, 0.52, true);
        break;
      }
      case 'shield_break': {
        const count = ev.fullBreak ? 16 : 8;
        this.splatFloor(ev.x, ev.y, ev.fullBreak ? 22 : 12, 174, 0.72);
        this.spawnRing(ev.x, ev.y, 8, ev.fullBreak ? 52 : 30, 0.3, 174);
        this.spawnInkDroplets(ev.x, ev.y, count, 174, 90, 260, 2.8, 5.4, 0.22, 0.42, ev.fullBreak);
        this.addShake(ev.fullBreak ? 3.8 : 1.5);
        break;
      }
      case 'core_damage': {
        this.flashHue = 338;
        this.flashAlpha = 0.56;
        this.addShake(9);
        this.spawnRing(BOARD_WIDTH * 0.5, LAUNCH_Y - 14, 14, 165, 0.44, 338);
        this.spawnInkDroplets(BOARD_WIDTH * 0.5, LAUNCH_Y - 12, 24, 338, 100, 310, 3.4, 6.8, 0.26, 0.52, true);
        break;
      }
      case 'black_hole_swallow': {
        this.splatFloor(ev.x, ev.y, 14, 272, 0.64);
        this.spawnRing(ev.x, ev.y, 18, 3, 0.24, 272);
        this.spawnInkDroplets(ev.x, ev.y, 7, 272, 40, 140, 2.4, 4.4, 0.18, 0.32, false);
        break;
      }
      case 'tier_victory': {
        this.rainbowFlash = 1.0;
        this.flashAlpha = 0.52;
        this.flashHue = 50;
        this.addShake(8);
        for (let k = 0; k < 6; k++) {
          this.splatFloor(
            60 + hash01(k * 17 + this.splatSeed) * (BOARD_WIDTH - 120),
            120 + hash01(k * 29 + this.splatSeed) * 340,
            36,
            SPLATOON_PALETTE[k % SPLATOON_PALETTE.length]!,
            0.85,
          );
        }
        this.spawnInkDroplets(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.4, 42, 50, 120, 400, 3.8, 7.8, 0.36, 0.82, true);
        this.spawnRing(BOARD_WIDTH * 0.5, BOARD_HEIGHT * 0.4, 12, 225, 0.52, 50);
        break;
      }
      case 'game_over': {
        this.spawnRing(BOARD_WIDTH * 0.5, LAUNCH_Y - 30, 12, 195, 0.56, 338);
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
    const heroHue = getHeroHue(snapshot);

    // Detect fresh run restart or hero swap on menu to refresh the turf court!
    if (
      (snapshot.wave === 1 && snapshot.score === 0 && (this.lastWaveSeen > 1 || this.lastScoreSeen > 0)) ||
      (snapshot.phase === 'MENU' && (this.lastScoreSeen > 0 || heroHue !== this.lastHeroHueSeen))
    ) {
      this.resetInkCanvas(heroHue);
    }
    this.lastWaveSeen = snapshot.wave;
    this.lastScoreSeen = snapshot.score;
    this.lastHeroHueSeen = heroHue;

    // Clear full backing store
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0c0e18';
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

    this.drawCourtAndPersistentInk(ctx, snapshot);
    this.drawTiles(ctx, engine.board.tiles, snapshot);
    this.drawAimPreview(ctx, engine, snapshot);
    this.drawLauncher(ctx, engine, snapshot);
    this.drawBallsAndEffects(ctx, engine, snapshot);
    this.drawFloatingTexts(ctx, engine);
    this.drawCourtFrame(ctx, snapshot);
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

  private spawnInkDroplets(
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
    heavy: boolean,
  ): void {
    for (let i = 0; i < count; i++) {
      let p: InkParticle;
      if (this.particleCount < MAX_PARTICLES) {
        p = this.particles[this.particleCount++]!;
      } else {
        p = this.particles[this.particleCursor % MAX_PARTICLES]!;
        this.particleCursor++;
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = lerp(minSpeed, maxSpeed, Math.random());
      const life = lerp(minLife, maxLife, Math.random());
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - (heavy ? 50 : 15);
      p.life = life;
      p.maxLife = life;
      p.size = lerp(minSize, maxSize, Math.random());
      p.hue = (baseHue + (Math.random() - 0.5) * 18 + 360) % 360;
      p.heavy = heavy;
    }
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

  private updateVfx(dt: number): void {
    if (this.shake > 0) {
      this.shake *= Math.exp(-17 * dt);
      if (this.shake < 0.05) this.shake = 0;
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9);
    }
    if (this.rainbowFlash > 0) {
      this.rainbowFlash = Math.max(0, this.rainbowFlash - dt * 1.6);
    }

    const drag = Math.exp(-4.2 * dt);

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
      if (p.heavy) {
        p.vy += 310 * dt;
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
  }

  private drawCourtAndPersistentInk(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const isBoss = snapshot.bossTurnsLeft !== null;

    // 1. Pre-baked skatepark concrete court
    if (this.arenaCanvas) {
      ctx.drawImage(this.arenaCanvas, 0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    } else {
      ctx.fillStyle = '#181c2c';
      ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    }

    // Subtle Boss Splatfest crimson tint wash over the concrete court
    if (isBoss) {
      const pulse = 0.08 + 0.05 * Math.sin(this.time * 4.5);
      ctx.fillStyle = `rgba(255, 30, 96, ${pulse.toFixed(3)})`;
      ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    }

    // 2. PERSISTENT GLOSSY INK SPLATTER FLOOR LAYER! (The iconic Splatoon magic!)
    if (this.inkCanvas) {
      ctx.drawImage(this.inkCanvas, 0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    }

    // 3. Splatoon street-caution danger stripe across row 10 when warning is active
    if (snapshot.dangerWarning) {
      const dangerPulse = 0.55 + 0.45 * Math.sin(this.time * 10);
      const row10Y = GRID_OFFSET_Y + 10 * CELL_SIZE;

      ctx.save();
      ctx.fillStyle = `rgba(255, 36, 85, ${(0.22 * dangerPulse).toFixed(3)})`;
      ctx.fillRect(GRID_OFFSET_X, row10Y, GRID_PIXEL_W, CELL_SIZE);

      // Animated yellow/black caution tape bar!
      ctx.beginPath();
      ctx.rect(GRID_OFFSET_X - 4, row10Y - 3, GRID_PIXEL_W + 8, 7);
      ctx.clip();
      ctx.fillStyle = '#ffea28';
      ctx.fillRect(GRID_OFFSET_X - 4, row10Y - 3, GRID_PIXEL_W + 8, 7);
      ctx.fillStyle = INK_OUTLINE;
      const offset = (this.time * 36) % 16;
      for (let sx = -24 + offset; sx < BOARD_WIDTH + 24; sx += 16) {
        ctx.beginPath();
        ctx.moveTo(sx, row10Y - 3);
        ctx.lineTo(sx + 8, row10Y - 3);
        ctx.lineTo(sx + 4, row10Y + 4);
        ctx.lineTo(sx - 4, row10Y + 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Turf baseline launch deck (industrial dark deck + bold yellow/lime turf tape)
    ctx.fillStyle = '#111422';
    ctx.fillRect(0, LAUNCH_Y, BOARD_WIDTH, BOARD_HEIGHT - LAUNCH_Y);

    const heroHue = getHeroHue(snapshot);
    ctx.fillStyle = snapshot.overdriveArmed ? '#ffea28' : `hsl(${heroHue}, 100%, 54%)`;
    ctx.fillRect(0, LAUNCH_Y - 2, BOARD_WIDTH, 4.5);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fillRect(0, LAUNCH_Y + 2.5, BOARD_WIDTH, 2);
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

  private drawAimPreview(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    snapshot: GameSnapshot,
  ): void {
    if (snapshot.phase !== 'AIMING' || !engine.aimPreview.valid) return;
    const pts = engine.aimPreview.points;
    if (pts.length < 2) return;

    const heroHue = getHeroHue(snapshot);
    const inkColor = snapshot.overdriveArmed ? '#ffea28' : `hsl(${heroHue}, 100%, 56%)`;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Chunky Splatoon spray-dot aim guide with bold dark outline!
    const step = 18;
    const phase = (this.time * 58) % step;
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
        const r = seg === 0 ? 4.2 : 3.2;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = inkColor;
        ctx.fill();
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px - 1, py - 1, r * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }

    // Splatoon Crosshair Splat Reticle at first impact!
    const hit = pts[1]!;
    const reticleR = BALL_RADIUS + 6.5 + Math.sin(this.time * 8) * 1.2;
    ctx.save();
    ctx.translate(hit.x, hit.y);
    ctx.rotate(this.time * 2.2);

    ctx.beginPath();
    ctx.arc(0, 0, reticleR, 0, Math.PI * 2);
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 4.6;
    ctx.stroke();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 4 chunky Splatoon crosshair brackets
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI * 0.5);
      ctx.beginPath();
      ctx.moveTo(reticleR - 2, 0);
      ctx.lineTo(reticleR + 5.5, 0);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  /** Draws a chunky Splatoon Splattershot / Ink-Blaster cannon with glass ink tank! */
  private drawLauncher(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    snapshot: GameSnapshot,
  ): void {
    const lx = snapshot.launchX;
    const ly = LAUNCH_Y;
    const heroHue = getHeroHue(snapshot);
    const inkHue = snapshot.overdriveArmed ? 50 : heroHue;
    const inkColor = `hsl(${inkHue}, 100%, 55%)`;
    const nozzleAccent = getPhantomInkHue(inkHue);
    const turretAngle =
      snapshot.phase === 'AIMING' && engine.aimPreview.valid
        ? engine.aimPreview.angle
        : -Math.PI * 0.5;
    const isFiringStream = snapshot.phase === 'FIRING' && snapshot.ballsPendingLaunch > 0;

    ctx.save();

    // 1. Rotating Splattershot Blaster body
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(turretAngle + Math.PI * 0.5);
    const recoil = isFiringStream ? Math.sin(this.time * 52) * 2.4 : 0;
    ctx.translate(0, recoil);

    // Side pressurized glass ink tank!
    traceRoundedRect(ctx, -12, -13, 6.5, 13, 3);
    ctx.fillStyle = inkColor;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(-10.5, -11, 2, 8);

    // Main chunky Splattershot barrel casing (bright Splatoon yellow/white street plastic)
    traceRoundedRect(ctx, -6, -21, 12, 20, 4.5);
    ctx.fillStyle = snapshot.overdriveArmed ? '#ffea28' : '#f4f7ff';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Colored ink-stripe accent across blaster body
    ctx.fillStyle = inkColor;
    ctx.fillRect(-4.5, -13, 9, 5);

    // Chunky flared ink nozzle tip
    traceRoundedRect(ctx, -8, -24, 16, 6, 3);
    ctx.fillStyle = `hsl(${nozzleAccent}, 100%, 54%)`;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Spraying ink burst at nozzle tip while firing
    if (isFiringStream) {
      drawInkSplat(ctx, 0, -28, 8.5 + Math.sin(this.time * 44) * 2.2, inkHue, Math.floor(this.time * 24), 0.92);
    }
    ctx.restore();

    // 2. Chunky circular Squid-Pad base hub
    ctx.beginPath();
    ctx.arc(lx, ly, 12.5, 0, Math.PI * 2);
    ctx.fillStyle = inkColor;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(lx - 4, ly - 4.5, 4, 2, -0.5, 0, Math.PI * 2);
    ctx.fill();

    // 3. Skewed Splatoon sticker ammo badge (×N)
    const badgeCount =
      snapshot.phase === 'FIRING' ? snapshot.ballsPendingLaunch : snapshot.totalBalls;
    if (!(snapshot.phase === 'FIRING' && badgeCount <= 0)) {
      const badgeX = clamp(lx, 34, BOARD_WIDTH - 34);
      const badgeY = ly - 32;
      const text = `×${badgeCount}`;

      ctx.save();
      ctx.translate(badgeX, badgeY);
      ctx.transform(1, 0, -0.14, 1, 0, 0);

      ctx.font = '900 12px "Arial Black", system-ui, sans-serif';
      const textW = ctx.measureText(text).width;
      const pillW = Math.max(34, textW + 14);
      const pillH = 20;

      // Hard comic drop shadow
      traceRoundedRect(ctx, -pillW * 0.5 + 2, -pillH * 0.5 + 2.5, pillW, pillH, 7);
      ctx.fillStyle = INK_OUTLINE;
      ctx.fill();

      traceRoundedRect(ctx, -pillW * 0.5, -pillH * 0.5, pillW, pillH, 7);
      ctx.fillStyle = inkColor;
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      const isBrightBg = inkHue >= 35 && inkHue <= 205;
      ctx.fillStyle = isBrightBg ? INK_OUTLINE : '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 0, 1);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBallsAndEffects(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    snapshot: GameSnapshot,
  ): void {
    const heroHue = getHeroHue(snapshot);
    const phantomHue = getPhantomInkHue(heroHue);
    // 1. Thick glossy Splatoon paint-roller sweep bars
    for (let i = 0; i < this.sweepBarCount; i++) {
      const b = this.sweepBars[i]!;
      const alpha = clamp(b.life / Math.max(0.001, b.maxLife), 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `hsl(${b.hue}, 100%, 54%)`;
      ctx.fillRect(0, b.y - 10, BOARD_WIDTH, 20);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(0, b.y - 4, BOARD_WIDTH, 5);
      ctx.fillStyle = INK_OUTLINE;
      ctx.fillRect(0, b.y + 9, BOARD_WIDTH, 2.5);
      ctx.restore();
    }

    // 2. Chunky comic-outlined Shockwave Splash Rings
    for (let i = 0; i < this.ringCount; i++) {
      const r = this.rings[i]!;
      const t = 1 - clamp(r.life / Math.max(0.001, r.maxLife), 0, 1);
      const easeOut = 1 - (1 - t) * (1 - t);
      const radius = lerp(r.radius, r.maxRadius, easeOut);
      const alpha = (1 - t) * 0.92;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 6.2 * (1 - t) + 1.8;
      ctx.stroke();

      ctx.strokeStyle = `hsl(${r.hue}, 100%, 58%)`;
      ctx.lineWidth = 3.4 * (1 - t) + 1.0;
      ctx.stroke();
      ctx.restore();
    }

    // 3. High-contrast Splatoon Killer Wail / Inkjet Laser Beams
    const lasers = engine.lasers;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < lasers.length; i++) {
      const l = lasers[i]!;
      if (!l.active) continue;
      const alpha = clamp(l.life / Math.max(0.001, l.maxLife), 0, 1);
      const inkHue = toSplatoonInkHue(l.hue, i);

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = l.width * 1.15 + 4;
      ctx.stroke();

      ctx.strokeStyle = `hsl(${inkHue}, 100%, 56%)`;
      ctx.lineWidth = Math.max(5, l.width * 0.85);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2.4, l.width * 0.3);
      ctx.stroke();
    }
    ctx.restore();

    // 4. Jagged electric ink-arcs
    const flickerBucket = Math.floor(this.time * 32);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < this.arcCount; i++) {
      const a = this.arcs[i]!;
      const alpha = clamp(a.life / Math.max(0.001, a.maxLife), 0, 1);
      const dx = a.x2 - a.x1;
      const dy = a.y2 - a.y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const px = -dy / len;
      const py = dx / len;
      const segments = 6;
      const jitterAmp = Math.min(18, len * 0.17);

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      for (let s = 1; s < segments; s++) {
        const t = s / segments;
        const n = hash01(a.seed * 31 + s * 17 + flickerBucket) * 2 - 1;
        ctx.lineTo(a.x1 + dx * t + px * n * jitterAmp, a.y1 + dy * t + py * n * jitterAmp);
      }
      ctx.lineTo(a.x2, a.y2);

      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 6.8;
      ctx.stroke();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 3.8;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();

    // 5. Chunky Glossy Liquid Ink-Blob Balls & Paint Stream Trails!
    const balls = engine.balls;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i]!;
      if (!ball.active) continue;

      const inkHue = ball.isOverdrive ? 50 : ball.isPhantom ? phantomHue : heroHue;
      const n = Math.min(ball.trailCount, ball.trailX.length, ball.trailY.length);

      if (n >= 2) {
        const d0 =
          (ball.x - ball.trailX[0]!) * (ball.x - ball.trailX[0]!) +
          (ball.y - ball.trailY[0]!) * (ball.y - ball.trailY[0]!);
        const dLast =
          (ball.x - ball.trailX[n - 1]!) * (ball.x - ball.trailX[n - 1]!) +
          (ball.y - ball.trailY[n - 1]!) * (ball.y - ball.trailY[n - 1]!);
        const forward = dLast < d0;

        ctx.beginPath();
        for (let k = 0; k < n; k++) {
          const idx = forward ? k : n - 1 - k;
          const px = ball.trailX[idx]!;
          const py = ball.trailY[idx]!;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.lineTo(ball.x, ball.y);

        ctx.strokeStyle = `hsla(${inkHue}, 100%, 54%, ${ball.isPhantom ? 0.42 : 0.65})`;
        ctx.lineWidth = ball.radius * 1.45;
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${ball.isPhantom ? 0.35 : 0.6})`;
        ctx.lineWidth = ball.radius * 0.48;
        ctx.stroke();
      }

      // Chunky velocity-aligned glossy ink droplet!
      const r = ball.isOverdrive ? ball.radius * 1.25 : ball.radius * 1.08;
      if (ball.isOverdrive) {
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, r * 1.48, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 244, 120, 0.36)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `hsl(${inkHue}, 100%, 56%)`;
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // White glossy wet-paint specular shine dot
      ctx.beginPath();
      ctx.arc(ball.x - r * 0.32, ball.y - r * 0.32, r * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    ctx.restore();

    // 6. Juicy Glossy Flying Paint-Droplet Particles!
    ctx.save();
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i]!;
      const alpha = clamp(p.life / Math.max(0.001, p.maxLife), 0, 1);
      const r = Math.max(1.2, p.size * (0.35 + 0.65 * alpha));

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `hsl(${p.hue}, 100%, 56%)`;
      ctx.fill();
      if (r >= 2.4) {
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawCourtFrame(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const isBoss = snapshot.bossTurnsLeft !== null;
    const heroHue = getHeroHue(snapshot);
    const fever = clamp((snapshot.combo - 10) / 30, 0, 1);
    const railColor =
      snapshot.combo >= 25
        ? '#ffea28'
        : isBoss
          ? '#ff2474'
          : `hsl(${heroHue}, 100%, 54%)`;

    // Chunky bold Splatoon street-arena side rails
    ctx.strokeStyle = railColor;
    ctx.lineWidth = 3 + fever * 2;
    ctx.beginPath();
    ctx.moveTo(2, LAUNCH_Y);
    ctx.lineTo(2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, 2);
    ctx.lineTo(BOARD_WIDTH - 2, LAUNCH_Y);
    ctx.stroke();

    // Traveling fever ink-pulse along left & right walls
    if (fever > 0.05 || isBoss) {
      const sweepY = LAUNCH_Y - ((this.time * 360) % LAUNCH_Y);
      ctx.fillStyle = '#ff2474';
      ctx.fillRect(0, sweepY - 36, 5, 72);
      ctx.fillRect(BOARD_WIDTH - 5, sweepY - 36, 5, 72);
    }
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
      const pop = t < 0.16 ? 0.65 + (t / 0.16) * 0.56 : 1.21 - (t - 0.16) * 0.24;
      const alpha = ft.life < maxLife * 0.35 ? clamp(ft.life / (maxLife * 0.35), 0, 1) : 1;
      const fontSize = Math.round(14 * ft.scale * pop);
      const inkHue = toSplatoonInkHue(ft.hue, i);

      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.transform(1, -0.06, -0.14, 1, 0, 0); // playful tilted Splatoon graffiti pop!
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${fontSize}px "Arial Black", system-ui, sans-serif`;

      ctx.fillStyle = INK_OUTLINE;
      ctx.fillText(ft.text, 2, 2.5);

      ctx.lineWidth = 4.2;
      ctx.strokeStyle = INK_OUTLINE;
      ctx.strokeText(ft.text, 0, 0);

      ctx.fillStyle = `hsl(${inkHue}, 100%, 66%)`;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawScreenFlash(ctx: CanvasRenderingContext2D): void {
    if (this.flashAlpha <= 0.005) return;

    ctx.save();
    if (this.rainbowFlash > 0.01) {
      const grad = ctx.createLinearGradient(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
      const a = (this.flashAlpha * 0.36).toFixed(3);
      grad.addColorStop(0.0, `rgba(196, 255, 23, ${a})`);
      grad.addColorStop(0.35, `rgba(255, 36, 116, ${a})`);
      grad.addColorStop(0.7, `rgba(0, 232, 212, ${a})`);
      grad.addColorStop(1.0, `rgba(255, 234, 40, ${a})`);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = `hsla(${this.flashHue}, 100%, 56%, ${(this.flashAlpha * 0.32).toFixed(3)})`;
    }
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    ctx.restore();
  }
}
