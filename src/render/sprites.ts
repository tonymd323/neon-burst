export const NEON_SPRITE_HUES = [185, 320, 270, 45, 135, 15, 0] as const;

export type NeonSpriteHue = (typeof NEON_SPRITE_HUES)[number];

const ORB_SIZE = 64;
const SPARK_SIZE = 32;

function normalizeHue(hue: number): number {
  const mod = hue % 360;
  return mod < 0 ? mod + 360 : mod;
}

function circularHueDistance(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return diff;
}

function createCanvas(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function bakeOrbSprite(hue: number): HTMLCanvasElement | null {
  const canvas = createCanvas(ORB_SIZE);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const c = ORB_SIZE * 0.5;
  const isRedWhite = hue === 0;
  const outerSat = isRedWhite ? 95 : 100;

  const glow = ctx.createRadialGradient(c, c, 0, c, c, c - 1);
  glow.addColorStop(0.0, isRedWhite ? 'hsla(0, 100%, 98%, 1.0)' : `hsla(${hue}, 100%, 96%, 1.0)`);
  glow.addColorStop(0.16, isRedWhite ? 'hsla(6, 100%, 90%, 0.98)' : `hsla(${hue}, 100%, 84%, 0.98)`);
  glow.addColorStop(0.28, `hsla(${hue}, ${outerSat}%, 66%, 0.9)`);
  glow.addColorStop(0.42, `hsla(${hue}, ${outerSat}%, 58%, 0.44)`);
  glow.addColorStop(0.68, `hsla(${hue}, ${outerSat}%, 52%, 0.14)`);
  glow.addColorStop(1.0, `hsla(${hue}, ${outerSat}%, 50%, 0.0)`);

  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, ORB_SIZE, ORB_SIZE);

  // Crisp hot specular core matching the physical ball silhouette
  const core = ctx.createRadialGradient(c - 2, c - 2, 0.5, c, c, c * 0.31);
  core.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  core.addColorStop(0.55, isRedWhite ? 'hsla(0, 90%, 88%, 0.9)' : `hsla(${hue}, 100%, 86%, 0.85)`);
  core.addColorStop(1.0, `hsla(${hue}, 100%, 60%, 0.0)`);

  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.31, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function bakeSparkSprite(hue: number): HTMLCanvasElement | null {
  const canvas = createCanvas(SPARK_SIZE);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const c = SPARK_SIZE * 0.5;
  const isRedWhite = hue === 0;

  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.2, isRedWhite ? 'hsla(6, 100%, 86%, 0.95)' : `hsla(${hue}, 100%, 82%, 0.95)`);
  grad.addColorStop(0.48, `hsla(${hue}, 100%, 60%, 0.42)`);
  grad.addColorStop(0.78, `hsla(${hue}, 100%, 54%, 0.1)`);
  grad.addColorStop(1.0, `hsla(${hue}, 100%, 50%, 0.0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SPARK_SIZE, SPARK_SIZE);

  return canvas;
}

/** Pre-baked neon orb and spark sprite atlas avoiding per-frame shadowBlur. */
export class SpriteAtlas {
  readonly ready: boolean;
  private readonly orbs = new Map<number, HTMLCanvasElement>();
  private readonly sparks = new Map<number, HTMLCanvasElement>();

  constructor() {
    let baked = 0;
    if (typeof document !== 'undefined') {
      for (const hue of NEON_SPRITE_HUES) {
        const orb = bakeOrbSprite(hue);
        const spark = bakeSparkSprite(hue);
        if (orb) {
          this.orbs.set(hue, orb);
          baked++;
        }
        if (spark) {
          this.sparks.set(hue, spark);
        }
      }
    }
    this.ready = baked > 0;
  }

  /** Snaps an arbitrary hue onto the nearest pre-baked neon hue bucket. */
  snapHue(hue: number): NeonSpriteHue {
    const norm = normalizeHue(Number.isFinite(hue) ? hue : 185);
    let bestHue: NeonSpriteHue = NEON_SPRITE_HUES[0];
    let bestDist = Infinity;

    for (let i = 0; i < NEON_SPRITE_HUES.length; i++) {
      const candidate = NEON_SPRITE_HUES[i];
      const dist = circularHueDistance(norm, candidate);
      if (dist < bestDist) {
        bestDist = dist;
        bestHue = candidate;
      }
    }
    return bestHue;
  }

  getOrbSprite(hue: number): HTMLCanvasElement | null {
    if (!this.ready) return null;
    return this.orbs.get(this.snapHue(hue)) ?? null;
  }

  getSparkSprite(hue: number): HTMLCanvasElement | null {
    if (!this.ready) return null;
    return this.sparks.get(this.snapHue(hue)) ?? null;
  }
}

export function createSpriteAtlas(): SpriteAtlas {
  return new SpriteAtlas();
}
