import { CELL_SIZE, type HeroId, type Tile, type TileKind } from '../game/types';
import { HERO_DEFS } from '../game/meta';
import type { TutorialItemId } from '../game/tutorial';
import type { SpriteAtlas } from './sprites';

// Iconic Splatoon 3 Turf-War Ink Hue Stops:
// Acid Lime (82) -> Turf Turquoise (172) -> Splat Orange (28) -> Squid Magenta (338) -> Splatfest Violet (268)
const SPLATOON_HUE_STOPS = [82, 172, 28, 338, 268] as const;

const INK_OUTLINE = '#0c0e18';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function formatHp(hp: number): string {
  const val = hp <= 0 ? 0 : Math.ceil(hp);
  if (val >= 10000) {
    return `${(val / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(val);
}

export function isTriangleKind(
  kind: TileKind,
): kind is 'tri_tl' | 'tri_tr' | 'tri_bl' | 'tri_br' {
  return kind === 'tri_tl' || kind === 'tri_tr' || kind === 'tri_bl' || kind === 'tri_br';
}

export function computeBrickHue(tile: Tile): number {
  switch (tile.kind) {
    case 'add_ball':
      return 84; // Electric Splatoon Acid Lime
    case 'splitter':
      return 174; // Turf Turquoise
    case 'laser_h':
    case 'laser_v':
    case 'laser_cross':
      return 274; // Killer Wail Violet
    case 'bomb':
      return 24; // Splat Bomb Vivid Orange
    case 'bumper':
      return 336; // Hot Squid Pink
    case 'boss_core':
      return 338; // Octarian Boss Magenta
    case 'black_hole':
      return 282; // Fuzzy Ooze Deep Purple
    default: {
      const refHp = Math.max(1, tile.maxHp);
      const t = clamp(Math.log2(refHp) / 9, 0, 1);
      const idx = Math.min(
        SPLATOON_HUE_STOPS.length - 1,
        Math.floor(t * SPLATOON_HUE_STOPS.length),
      );
      return SPLATOON_HUE_STOPS[idx]!;
    }
  }
}

export function traceRoundedRect(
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

export function traceChamferRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
): void {
  const c = Math.min(cut, w * 0.35, h * 0.35);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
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

/**
 * Draws an organic, glossy Splatoon liquid ink splat with rounded paint lobes,
 * flying satellite droplets, and a juicy wet specular highlight.
 */
export function drawInkSplat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  hue: number,
  seed: number,
  alpha = 0.92,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;

  const baseColor = `hsl(${hue}, 96%, 54%)`;
  const deepColor = `hsl(${hue}, 92%, 38%)`;

  ctx.fillStyle = baseColor;
  ctx.beginPath();
  const lobes = 9;
  for (let i = 0; i <= lobes * 2; i++) {
    const t = i / (lobes * 2);
    const angle = t * Math.PI * 2;
    const isPeak = i % 2 === 0;
    const jitter = hash01(seed * 19.3 + i * 7.1);
    const r = isPeak
      ? radius * (0.82 + jitter * 0.52)
      : radius * (0.56 + jitter * 0.24);
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      const prevAngle = ((i - 1) / (lobes * 2)) * Math.PI * 2;
      const midAngle = (prevAngle + angle) * 0.5;
      const ctrlR = radius * (0.72 + hash01(seed * 31 + i) * 0.32);
      ctx.quadraticCurveTo(
        Math.cos(midAngle) * ctrlR,
        Math.sin(midAngle) * ctrlR,
        px,
        py,
      );
    }
  }
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = deepColor;
  ctx.lineWidth = Math.max(1.2, radius * 0.08);
  ctx.stroke();

  const drops = 5 + Math.floor(hash01(seed * 13.7) * 4);
  ctx.fillStyle = baseColor;
  for (let d = 0; d < drops; d++) {
    const a = hash01(seed * 41.2 + d * 17.3) * Math.PI * 2;
    const dist = radius * (1.18 + hash01(seed * 59.1 + d * 23.7) * 0.72);
    const dr = radius * (0.11 + hash01(seed * 73.4 + d * 11.9) * 0.16);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.beginPath();
  ctx.ellipse(-radius * 0.26, -radius * 0.28, radius * 0.28, radius * 0.12, -0.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.beginPath();
  ctx.arc(radius * 0.24, -radius * 0.18, radius * 0.08, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawSplatoonHp(
  ctx: CanvasRenderingContext2D,
  hp: number,
  x: number,
  y: number,
  fontSize: number,
): void {
  const label = formatHp(hp);
  const adjustedSize = label.length >= 4 ? Math.max(9.2, fontSize - 2) : fontSize;
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.1, 1, 0, 0);
  ctx.font = `900 ${adjustedSize}px "Arial Black", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  ctx.fillStyle = INK_OUTLINE;
  ctx.fillText(label, 1.4, 2.0);

  ctx.lineWidth = 3.6;
  ctx.strokeStyle = INK_OUTLINE;
  ctx.strokeText(label, 0, 0);

  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

function drawCartoonEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  pupilDx: number,
  pupilDy: number,
  irisColor = '#0c0e18',
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + pupilDx, y + pupilDy, Math.min(rx, ry) * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = irisColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x + pupilDx - rx * 0.2, y + pupilDy - ry * 0.24, Math.max(1, rx * 0.24), 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function drawDizzyChevronEyes(
  ctx: CanvasRenderingContext2D,
  leftX: number,
  rightX: number,
  y: number,
  size: number,
): void {
  ctx.save();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Left ">"
  ctx.beginPath();
  ctx.moveTo(leftX - size, y - size * 0.8);
  ctx.lineTo(leftX + size * 0.65, y);
  ctx.lineTo(leftX - size, y + size * 0.8);
  ctx.stroke();

  // Right "<"
  ctx.beginPath();
  ctx.moveTo(rightX + size, y - size * 0.8);
  ctx.lineTo(rightX - size * 0.65, y);
  ctx.lineTo(rightX + size, y + size * 0.8);
  ctx.stroke();
  ctx.restore();
}

function drawSweatDrop(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -4.5);
  ctx.quadraticCurveTo(3.5, 0.5, 2.8, 3);
  ctx.arc(0, 2.2, 2.8, 0.2, Math.PI - 0.2);
  ctx.quadraticCurveTo(-3.5, 0.5, 0, -4.5);
  ctx.closePath();
  ctx.fillStyle = '#5ef7ff';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-0.9, 1.5, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMonsterTopCrest(
  ctx: CanvasRenderingContext2D,
  maxHp: number,
  hw: number,
  hh: number,
  hue: number,
  time: number,
  id: number,
): void {
  const wiggle = Math.sin(time * 5.2 + id * 1.1) * 0.8;
  ctx.save();
  ctx.fillStyle = `hsl(${hue}, 96%, 56%)`;
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';

  if (maxHp <= 8) {
    // Cute round Inkling tentacle nubs
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx * 9, -hh + 1 + wiggle * sx * 0.5, 4.2, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
      ctx.stroke();
    }
  } else if (maxHp <= 32) {
    // Cheeky curly squid antennae
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 7, -hh + 2);
      ctx.quadraticCurveTo(sx * 12, -hh - 5 + wiggle * sx, sx * 15, -hh - 2 + wiggle * sx);
      ctx.quadraticCurveTo(sx * 12, -hh + 2, sx * 11, -hh + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (maxHp <= 100) {
    // Punk spiky ink mohawk
    ctx.fillStyle = `hsl(${(hue + 28) % 360}, 100%, 60%)`;
    ctx.beginPath();
    ctx.moveTo(-9, -hh + 1);
    ctx.lineTo(-6, -hh - 4.2);
    ctx.lineTo(-2, -hh + 0.5);
    ctx.lineTo(0, -hh - 5.2);
    ctx.lineTo(2, -hh + 0.5);
    ctx.lineTo(6, -hh - 4.2);
    ctx.lineTo(9, -hh + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Fierce twin Kraken horns + center spike
    ctx.fillStyle = '#ffea28';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 8, -hh + 2);
      ctx.quadraticCurveTo(sx * 15, -hh - 5, sx * (hw - 2), -hh - 4);
      ctx.quadraticCurveTo(sx * 14, -hh + 1, sx * 13, -hh + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = `hsl(${hue}, 100%, 60%)`;
    ctx.beginPath();
    ctx.moveTo(-4, -hh + 1);
    ctx.lineTo(0, -hh - 4.5);
    ctx.lineTo(4, -hh + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSquareTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hw: number,
  hh: number,
  w: number,
  h: number,
  hue: number,
  flash: number,
  time: number,
): void {
  const hpRatio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);
  const distressed = (hpRatio < 0.5 && tile.maxHp > 2) || flash > 0.14;

  // 1. Chunky offset comic drop shadow
  traceRoundedRect(ctx, -hw + 1, -hh + 3, w, h, 9);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.62)';
  ctx.fill();

  // Top monster antennae / mohawk / horns by HP tier
  drawMonsterTopCrest(ctx, tile.maxHp, hw, hh, hue, time, tile.id);

  // 2. Vibrant glossy Splatoon vinyl-ink monster body
  const bodyGrad = ctx.createLinearGradient(0, -hh, 0, hh);
  bodyGrad.addColorStop(0, `hsl(${hue}, 100%, 62%)`);
  bodyGrad.addColorStop(0.58, `hsl(${hue}, 96%, 50%)`);
  bodyGrad.addColorStop(1, `hsl(${hue}, 92%, 34%)`);

  traceRoundedRect(ctx, -hw, -hh, w, h, 9);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 3. Inner glossy paint highlights, cracks & micro gauge
  ctx.save();
  ctx.clip();

  ctx.fillStyle = 'rgba(10, 12, 24, 0.24)';
  ctx.fillRect(-hw, hh - 5, w, 6);

  // Big wet-paint top specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  traceRoundedRect(ctx, -hw + 4, -hh + 2.5, w - 10, Math.max(5, h * 0.2), 4);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.beginPath();
  ctx.ellipse(-hw + 8.5, -hh + 5.5, 4, 1.7, -0.25, 0, Math.PI * 2);
  ctx.fill();

  if (hpRatio < 0.68 && tile.maxHp > 2) {
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw + 2, hh - 9);
    ctx.lineTo(-9, hh - 4);
    if (hpRatio < 0.35) {
      ctx.moveTo(hw - 2, hh - 10);
      ctx.lineTo(10, hh - 4);
    }
    ctx.stroke();
  }

  if (hpRatio < 0.99 && tile.maxHp > 1) {
    const barW = (w - 10) * hpRatio;
    ctx.fillStyle = 'rgba(10, 12, 22, 0.62)';
    ctx.fillRect(-hw + 5, hh - 4.2, w - 10, 2.8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-hw + 5, hh - 4.2, Math.max(2, barW), 2.8);
  }
  ctx.restore();

  // 4. Bold comic-ink black outline
  traceRoundedRect(ctx, -hw, -hh, w, h, 9);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // 5. Inkling Blob Monster Face in upper half (y = -7 .. 0)
  const eyeY = -7.2;
  const eyeSep = 7.4;
  if (distressed) {
    drawDizzyChevronEyes(ctx, -eyeSep, eyeSep, eyeY, 3.2);
    // Panicked wavy O mouth
    ctx.beginPath();
    ctx.ellipse(0, -1, 2.8, 2.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();
    ctx.fillStyle = '#ff6b9d';
    ctx.beginPath();
    ctx.arc(0, -0.4, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Anime panic sweat drop
    drawSweatDrop(ctx, hw - 5.5, -hh + 10, 0.85);
  } else {
    const blinkCycle = (time * 0.85 + tile.id * 1.37) % 3.6;
    const isBlinking = blinkCycle > 3.44;
    if (isBlinking) {
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sx * eyeSep, eyeY + 1, 3.6, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    } else {
      const lookX = Math.sin(time * 1.7 + tile.id) * 0.9;
      drawCartoonEye(ctx, -eyeSep, eyeY, 4.0, 4.5, lookX, 0.8);
      drawCartoonEye(ctx, eyeSep, eyeY, 4.0, 4.5, lookX, 0.8);

      // Cocky angled brows
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-eyeSep - 3.6, eyeY - 5.6);
      ctx.lineTo(-eyeSep + 2.8, eyeY - 4.0);
      ctx.moveTo(eyeSep + 3.6, eyeY - 5.6);
      ctx.lineTo(eyeSep - 2.8, eyeY - 4.0);
      ctx.stroke();
    }

    // Cheeky grin with tiny cute white fang
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.5, -1.6);
    ctx.quadraticCurveTo(0, 1.4, 4.5, -1.6);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(1.2, -0.4);
    ctx.lineTo(3.4, -0.8);
    ctx.lineTo(2.4, 1.6);
    ctx.closePath();
    ctx.fill();
  }

  if (flash > 0.01) {
    traceRoundedRect(ctx, -hw, -hh, w, h, 9);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.78).toFixed(3)})`;
    ctx.fill();
  }

  // Lower-half bold comic HP number stays 100% legible
  drawSplatoonHp(ctx, tile.hp, 0, 9.8, w >= 60 ? 15 : 12.5);
}

function drawTriangleTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  kind: 'tri_tl' | 'tri_tr' | 'tri_bl' | 'tri_br',
  hw: number,
  hh: number,
  w: number,
  h: number,
  hue: number,
  flash: number,
  time: number,
): void {
  const sx = kind === 'tri_tl' || kind === 'tri_bl' ? -1 : 1;
  const sy = kind === 'tri_tl' || kind === 'tri_tr' ? -1 : 1;
  const hpRatio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);
  const distressed = (hpRatio < 0.5 && tile.maxHp > 2) || flash > 0.14;

  ctx.lineJoin = 'round';

  // Offset comic drop shadow
  ctx.save();
  ctx.translate(1.5, 3);
  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.6)';
  ctx.fill();
  ctx.restore();

  // Jagged Saw-Tooth Shark Monster Wedge Body
  const bodyGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  bodyGrad.addColorStop(0, `hsl(${hue}, 100%, 62%)`);
  bodyGrad.addColorStop(0.6, `hsl(${hue}, 96%, 48%)`);
  bodyGrad.addColorStop(1, `hsl(${hue}, 92%, 34%)`);

  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Clipped inner wet gleam + white cartoon shark saw-teeth along the hypotenuse!
  ctx.save();
  ctx.clip();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.arc(sx * 9, sy * 9, w * 0.24, 0, Math.PI * 2);
  ctx.fill();

  // Hypotenuse goes from A = (-sx * hw, sy * hh) to B = (sx * hw, -sy * hh)
  const ax = -sx * hw;
  const ay = sy * hh;
  const bx = sx * hw;
  const by = -sy * hh;
  const inX = sx * Math.SQRT1_2;
  const inY = sy * Math.SQRT1_2;
  const teethCount = 5;
  for (let i = 0; i < teethCount; i++) {
    const t0 = 0.12 + (i / teethCount) * 0.76;
    const t1 = 0.12 + ((i + 1) / teethCount) * 0.76;
    const tm = (t0 + t1) * 0.5;
    const x0 = ax + (bx - ax) * t0;
    const y0 = ay + (by - ay) * t0;
    const x1 = ax + (bx - ax) * t1;
    const y1 = ay + (by - ay) * t1;
    const tx = ax + (bx - ax) * tm + inX * 6.4;
    const ty = ay + (by - ay) * tm + inY * 6.4;

    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(tx, ty);
    ctx.lineTo(x1, y1);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();

  // Thick black outline
  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // High-bounce yellow/white jaw stripe along hypotenuse
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax + sx * 2, ay - sy * 2);
  ctx.lineTo(bx - sx * 2, by + sy * 2);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 4.8;
  ctx.stroke();
  ctx.strokeStyle = '#ffea28';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.setLineDash([4.5, 4.5]);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Big side-glaring shark eye tucked neatly in the corner
  const eyeX = sx * 12.6;
  const eyeY = sy * 12.6;
  if (distressed) {
    ctx.save();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeX - 2.6, eyeY - 2.6);
    ctx.lineTo(eyeX + 2.6, eyeY + 2.6);
    ctx.moveTo(eyeX + 2.6, eyeY - 2.6);
    ctx.lineTo(eyeX - 2.6, eyeY + 2.6);
    ctx.stroke();
    ctx.restore();
  } else {
    const glareDx = -sx * (0.9 + Math.sin(time * 2.1 + tile.id) * 0.4);
    const glareDy = -sy * 0.8;
    drawCartoonEye(ctx, eyeX, eyeY, 4.1, 4.1, glareDx, glareDy);

    // Fierce shark brow lid
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeX - sx * 4, eyeY - sy * 1.5);
    ctx.lineTo(eyeX + sx * 2.5, eyeY - sy * 4.5);
    ctx.stroke();
  }

  if (flash > 0.01) {
    traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.78).toFixed(3)})`;
    ctx.fill();
  }

  drawSplatoonHp(ctx, tile.hp, sx * 4.6, sy * 5.2 + 0.5, 10.8);
}

function drawAddBallTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
): void {
  const pulse = 1 + 0.07 * Math.sin(time * 5.4 + tile.id);
  const flap = Math.sin(time * 18 + tile.id) * 0.34;

  // Little Ink Fairy with fluttering wings & bright shiny eyes!
  ctx.save();
  ctx.scale(pulse, pulse);

  // Drop shadow
  ctx.beginPath();
  ctx.arc(1, 2.5, 13.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.52)';
  ctx.fill();

  // Pair of flapping translucent fairy wings
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.translate(sx * 10, -2);
    ctx.rotate(sx * flap);

    // Upper wing lobe
    ctx.beginPath();
    ctx.ellipse(sx * 5.8, -3.5, 6.2, 3.6, sx * -0.45, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(232, 255, 190, 0.85)';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Lower smaller wing lobe
    ctx.beginPath();
    ctx.ellipse(sx * 4.5, 2.8, 4.4, 2.5, sx * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(210, 255, 220, 0.75)';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Plump glowing acid-lime fairy orb body
  const sphereGrad = ctx.createRadialGradient(-4, -5, 1.5, 0, 0, 13.5);
  sphereGrad.addColorStop(0, '#f4ffaa');
  sphereGrad.addColorStop(0.42, `hsl(${hue}, 100%, 56%)`);
  sphereGrad.addColorStop(1, `hsl(${hue}, 96%, 32%)`);

  ctx.beginPath();
  ctx.arc(0, 0, 13.2, 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Sparkly big anime eyes in upper half
  for (const sx of [-1, 1]) {
    const ex = sx * 4.4;
    const ey = -4.0;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 2.7, 3.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();

    // Big sparkling white anime catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 0.8, ey - 1.1, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 0.9, ey + 1.0, 0.65, 0, Math.PI * 2);
    ctx.fill();

    // Cute rosy blush dots
    ctx.fillStyle = 'rgba(255, 92, 165, 0.65)';
    ctx.beginPath();
    ctx.ellipse(sx * 7.8, -0.8, 2.0, 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 13.2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.82).toFixed(3)})`;
    ctx.fill();
  }

  // Clear +N label on chest/lower half
  ctx.font = '900 12px "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK_OUTLINE;
  const txt = `+${Math.max(1, tile.value || 1)}`;
  ctx.strokeText(txt, 0, 5.8);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(txt, 0, 5.8);
  ctx.restore();
}

function drawSplitterTile(
  ctx: CanvasRenderingContext2D,
  hue: number,
  flash: number,
  time: number,
): void {
  const sway = time * 4.2;
  const bob = Math.sin(time * 5.2) * 1.1;

  // Four-Tentacle Inkling Octopus Sprite!
  ctx.beginPath();
  ctx.arc(1, 3, 14, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.5)';
  ctx.fill();

  // 4 dancing octopus tentacles at diagonal angles
  for (let i = 0; i < 4; i++) {
    const baseAngle = Math.PI * 0.25 + i * Math.PI * 0.5;
    const wave = Math.sin(sway + i * 1.5) * 0.28;
    const tipAngle = baseAngle + wave;
    const midAngle = baseAngle - wave * 0.6;

    const sx = Math.cos(baseAngle) * 7;
    const sy = Math.sin(baseAngle) * 7;
    const mx = Math.cos(midAngle) * 13.5;
    const my = Math.sin(midAngle) * 13.5;
    const tx = Math.cos(tipAngle) * 18.5;
    const ty = Math.sin(tipAngle) * 18.5;

    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(mx, my, tx, ty);
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 7.6;
    ctx.stroke();

    ctx.strokeStyle = i % 2 === 0 ? `hsl(${hue}, 100%, 56%)` : '#ff4fa3';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    // Cute suction cup dot & glowing ink droplet tip
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx * 0.92, my * 0.92, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Plump Octopus Sprite Dome Head
  ctx.save();
  ctx.translate(0, bob);
  const headGrad = ctx.createRadialGradient(-3, -4, 1.5, 0, 0, 12.5);
  headGrad.addColorStop(0, '#9efffa');
  headGrad.addColorStop(0.45, `hsl(${hue}, 100%, 52%)`);
  headGrad.addColorStop(1, `hsl(${hue}, 94%, 34%)`);

  ctx.beginPath();
  ctx.arc(0, 0, 11.8, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Happy glowing big eyes
  drawCartoonEye(ctx, -4.3, -1.2, 3.3, 3.8, 0, 0.4);
  drawCartoonEye(ctx, 4.3, -1.2, 3.3, 3.8, 0, 0.4);

  // Happy little smile
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 3.2, 2.5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.84).toFixed(3)})`;
    ctx.fill();
  }
  ctx.restore();
}

function drawLaserTile(
  ctx: CanvasRenderingContext2D,
  kind: 'laser_h' | 'laser_v' | 'laser_cross',
  hue: number,
  flash: number,
  time: number,
): void {
  const pulse = 0.78 + 0.22 * Math.sin(time * 9);
  const scanAngle = Math.sin(time * 2.6) * 0.5;

  // Cyclops Laser Monster with big directional nozzle ears!
  const drawNozzleHorn = (horizontal: boolean) => {
    ctx.save();
    if (!horizontal) ctx.rotate(Math.PI * 0.5);
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 11, -4.2);
      ctx.lineTo(dir * 19.5, -6.5);
      ctx.lineTo(dir * 19.5, 6.5);
      ctx.lineTo(dir * 11, 4.2);
      ctx.closePath();
      ctx.fillStyle = '#ffea28';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Glowing muzzle dot
      ctx.fillStyle = `rgba(0, 240, 255, ${pulse.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(dir * 18.2, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  if (kind === 'laser_h' || kind === 'laser_cross') drawNozzleHorn(true);
  if (kind === 'laser_v' || kind === 'laser_cross') drawNozzleHorn(false);

  // Drop shadow
  ctx.beginPath();
  ctx.arc(1, 2.5, 14, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.58)';
  ctx.fill();

  // Monster Violet Head Shell
  const bodyGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, 14.5);
  bodyGrad.addColorStop(0, `hsl(${hue}, 100%, 66%)`);
  bodyGrad.addColorStop(0.65, `hsl(${hue}, 90%, 44%)`);
  bodyGrad.addColorStop(1, `hsl(${hue}, 85%, 28%)`);

  ctx.beginPath();
  ctx.arc(0, 0, 14.2, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Giant Focusing Mechanical Cyclops Eye in Center
  ctx.beginPath();
  ctx.arc(0, 0, 9.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Rotating focusing iris ring
  ctx.save();
  ctx.rotate(time * 2.4);
  const irisX = Math.sin(scanAngle) * 1.4;
  ctx.translate(irisX, 0);

  ctx.beginPath();
  ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
  ctx.fillStyle = '#00f0ff';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Mechanical reticle ticks on iris
  ctx.strokeStyle = '#ffea28';
  ctx.lineWidth = 1.4;
  for (let k = 0; k < 4; k++) {
    ctx.rotate(Math.PI * 0.5);
    ctx.beginPath();
    ctx.moveTo(3.8, 0);
    ctx.lineTo(6.2, 0);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = INK_OUTLINE;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(-1.8, -1.8, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Stern mechanical brow ridge over the cyclops eye
  ctx.beginPath();
  ctx.arc(0, -1, 10.8, Math.PI * 1.15, Math.PI * 1.85);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.stroke();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }
}

function drawBombTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hw: number,
  hh: number,
  w: number,
  h: number,
  hue: number,
  flash: number,
  time: number,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 10 + tile.id);
  const distressed = flash > 0.14;

  // Sizzling top fuse & flickering comic spark star
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, -hh + 1);
  ctx.quadraticCurveTo(3.5, -hh - 5, 8.5, -hh - 3.5);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#ffcf70';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Animated spark burst at fuse tip
  const sx = 9.2;
  const sy = -hh - 3.5;
  ctx.translate(sx, sy);
  ctx.rotate(time * 9 + tile.id);
  const sparkR = 4.2 + pulse * 1.8;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? sparkR : sparkR * 0.38;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = pulse > 0.5 ? '#ffea28' : '#ff6a00';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // Grumpy Bomb Monster Body
  traceChamferRect(ctx, -hw + 1, -hh + 3, w, h, 9);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.65)';
  ctx.fill();

  const bg = ctx.createLinearGradient(0, -hh, 0, hh);
  bg.addColorStop(0, `hsl(${hue + 14}, 100%, 60%)`);
  bg.addColorStop(0.55, `hsl(${hue}, 100%, 50%)`);
  bg.addColorStop(1, 'hsl(4, 94%, 38%)');

  traceChamferRect(ctx, -hw, -hh, w, h, 9);
  ctx.fillStyle = bg;
  ctx.fill();

  // Clipped bottom hazard caution tape & specular sheen
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  traceRoundedRect(ctx, -hw + 5, -hh + 2.5, w - 12, 6, 3);
  ctx.fill();

  ctx.fillStyle = '#ffea28';
  ctx.fillRect(-hw, hh - 7.5, w, 7.5);
  ctx.fillStyle = INK_OUTLINE;
  for (let cx = -w; cx < w; cx += 10) {
    ctx.beginPath();
    ctx.moveTo(cx, hh - 7.5);
    ctx.lineTo(cx + 5, hh - 7.5);
    ctx.lineTo(cx + 1, hh);
    ctx.lineTo(cx - 4, hh);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  traceChamferRect(ctx, -hw, -hh, w, h, 9);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Angry inverted-V brows + puffed-cheek glaring eyes!
  const eyeY = -6.5;
  const eyeSep = 7.4;
  if (distressed) {
    drawDizzyChevronEyes(ctx, -eyeSep, eyeSep, eyeY, 3.2);
  } else {
    drawCartoonEye(ctx, -eyeSep, eyeY, 4.1, 4.2, 0.6, 0.4);
    drawCartoonEye(ctx, eyeSep, eyeY, 4.1, 4.2, -0.6, 0.4);

    // Fierce angry inverted-V eyebrows
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-eyeSep - 4.5, eyeY - 6.2);
    ctx.lineTo(-1.8, eyeY - 3.0);
    ctx.moveTo(eyeSep + 4.5, eyeY - 6.2);
    ctx.lineTo(1.8, eyeY - 3.0);
    ctx.stroke();

    // Puffed-cheek rosy blushes & grumpy scowl
    ctx.fillStyle = 'rgba(255, 234, 40, 0.45)';
    ctx.beginPath();
    ctx.arc(-13, -1.5, 3.2, 0, Math.PI * 2);
    ctx.arc(13, -1.5, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-5, 0.5);
    ctx.quadraticCurveTo(0, -2.0, 5, 0.5);
    ctx.stroke();
  }

  if (flash > 0.01) {
    traceChamferRect(ctx, -hw, -hh, w, h, 9);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.84).toFixed(3)})`;
    ctx.fill();
  }

  drawSplatoonHp(ctx, tile.hp, 0, 9.8, 12.5);
}

function drawBumperTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
): void {
  const r = CELL_SIZE * 0.34;
  const pulse = 1 + 0.08 * Math.sin(time * 7 + tile.id);
  const dizzy = flash > 0.1 || tile.squash > 0.07;

  // Bouncy Pufferfish Monster!
  ctx.beginPath();
  ctx.arc(1.5, 3, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.55)';
  ctx.fill();

  // 8 cute short cartoon puffer spikes around perimeter
  ctx.save();
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#ffea28';
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.0;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8 + Math.sin(time * 4 + tile.id) * 0.04;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(r - 2.5, -3.2);
    ctx.lineTo(r + 4.4, 0);
    ctx.lineTo(r - 2.5, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Round plump pufferfish body (hot pink upper + bright turquoise belly)
  const domeGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 1.5, 0, 0, r);
  domeGrad.addColorStop(0, '#ffa4d8');
  domeGrad.addColorStop(0.45, `hsl(${hue}, 100%, 56%)`);
  domeGrad.addColorStop(1, `hsl(${hue}, 94%, 36%)`);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = domeGrad;
  ctx.fill();

  // Turquoise puffer belly patch
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(0, r * 0.62, r * 0.9, r * 0.58, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#7cf9ea';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Puffed rosy cheeks
  ctx.fillStyle = 'rgba(255, 224, 92, 0.78)';
  ctx.beginPath();
  ctx.arc(-8.8, 2.2, 3.0, 0, Math.PI * 2);
  ctx.arc(8.8, 2.2, 3.0, 0, Math.PI * 2);
  ctx.fill();

  // Big goofy eyes (turn into dizzy spiral/ring eyes ◎ ◎ on hit!)
  for (const sx of [-1, 1]) {
    const ex = sx * 5.2;
    const ey = -3.4;
    if (dizzy) {
      ctx.beginPath();
      ctx.arc(ex, ey, 4.1, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.9;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, ey, 2.2, 0, Math.PI * 2);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, ey, 0.9, 0, Math.PI * 2);
      ctx.fillStyle = INK_OUTLINE;
      ctx.fill();
    } else {
      drawCartoonEye(ctx, ex, ey, 3.9, 4.1, sx * 0.5, -0.3);
    }
  }

  // Tiny puckered "o" puffer mouth
  ctx.beginPath();
  ctx.arc(0, 4.2, 2.3, 0, Math.PI * 2);
  ctx.fillStyle = '#ff2474';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.8).toFixed(3)})`;
    ctx.fill();
  }
  ctx.restore();
}

function drawBlackHoleTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  flash: number,
  time: number,
): void {
  const r = CELL_SIZE * 0.37;
  const rot = time * 3.4 + tile.id;

  // Abyssal Gluttonous Vortex Monster!
  // 1. Swirling purple-pink tentacles & ooze lobes
  ctx.save();
  ctx.rotate(-rot * 0.5);
  ctx.fillStyle = '#7822ff';
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const br = r * (i % 2 === 0 ? 1.12 + 0.12 * Math.sin(time * 7 + i) : 0.84);
    const px = Math.cos(a) * br;
    const py = Math.sin(a) * br;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // Spinning pink-violet whirlpool arms
  ctx.save();
  ctx.rotate(rot);
  for (let k = 0; k < 3; k++) {
    const a0 = (k * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, a0, a0 + Math.PI * 0.45);
    ctx.strokeStyle = k === 0 ? '#ff3ca6' : '#c06bff';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Pitch-black abyssal head sphere
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.fillStyle = '#090314';
  ctx.fill();
  ctx.strokeStyle = '#ff54cb';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Gaping toothed maw in lower half
  const chew = Math.sin(time * 7 + tile.id) * 1.1;
  const mawRy = 5.4 + chew;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 4.2, 8.8, mawRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#24042e';
  ctx.fill();
  ctx.clip();

  // Jagged white cartoon abyss teeth along top & bottom of maw
  ctx.fillStyle = '#ffffff';
  for (let t = -7.5; t <= 5; t += 4.2) {
    ctx.beginPath();
    ctx.moveTo(t, 4.2 - mawRy);
    ctx.lineTo(t + 2.1, 4.2 - mawRy + 3.6);
    ctx.lineTo(t + 4.2, 4.2 - mawRy);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(t, 4.2 + mawRy);
    ctx.lineTo(t + 2.1, 4.2 + mawRy - 3.6);
    ctx.lineTo(t + 4.2, 4.2 + mawRy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(0, 4.2, 8.8, mawRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#ff54cb';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Evil glowing squinted half-moon eyes above the maw
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.translate(sx * 4.8, -4.5);
    ctx.rotate(sx * 0.38);
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = '#ffea28';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(225, 165, 255, ${(flash * 0.72).toFixed(3)})`;
    ctx.fill();
  }
}

function drawBossCoreTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hw: number,
  hh: number,
  w: number,
  h: number,
  hue: number,
  flash: number,
  bossTurnsLeft: number | null,
  time: number,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 5.8);
  const urgent = bossTurnsLeft !== null && bossTurnsLeft <= 2;
  const enraged = !!tile.bossPhaseTriggered;
  const activeHue = urgent || enraged ? 348 : hue;

  // Octarian Boss Mecha Monster!
  // 1. Waving mechanical octopus tentacles on left & right flanks
  for (const sx of [-1, 1]) {
    for (let t = 0; t < 2; t++) {
      const yBase = -8 + t * 22;
      const wave = Math.sin(time * (enraged ? 8.5 : 4.5) + t * 1.8 + sx) * 5.5;
      const tipX = sx * (hw + 8.5);
      const tipY = yBase - 8 + wave;
      const midX = sx * (hw + 4.5);
      const midY = yBase + wave * 0.35;

      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx * (hw - 4), yBase);
      ctx.quadraticCurveTo(midX, midY, tipX, tipY);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.strokeStyle = enraged ? '#ff2455' : `hsl(${activeHue}, 96%, 54%)`;
      ctx.lineWidth = 5;
      ctx.stroke();

      // Mechanical joint ring + glowing tip
      ctx.beginPath();
      ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#ffea28';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  // 2. Rotating danger caution ring behind boss
  ctx.save();
  ctx.rotate(time * (urgent || enraged ? 2.2 : 0.9));
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, hw * 1.08, 0, Math.PI * 2);
  ctx.strokeStyle = urgent || enraged ? '#ff2455' : '#ffea28';
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 3. Heavy comic drop shadow & armored chassis
  traceChamferRect(ctx, -hw + 2, -hh + 5, w, h, 14);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.72)';
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(0, -hh, 0, hh);
  bodyGrad.addColorStop(0, `hsl(${activeHue}, 96%, 54%)`);
  bodyGrad.addColorStop(0.5, `hsl(${activeHue}, 90%, 36%)`);
  bodyGrad.addColorStop(1, '#1c102a');

  traceChamferRect(ctx, -hw, -hh, w, h, 14);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  traceRoundedRect(ctx, -hw + 6, -hh + 5, w - 12, 16, 6);
  ctx.fill();

  // Caution stripe belt at bottom
  ctx.fillStyle = '#ffea28';
  ctx.fillRect(-hw, hh - 16, w, 16);
  ctx.fillStyle = INK_OUTLINE;
  for (let sx = -w; sx < w; sx += 14) {
    ctx.beginPath();
    ctx.moveTo(sx, hh - 16);
    ctx.lineTo(sx + 7, hh - 16);
    ctx.lineTo(sx + 2, hh);
    ctx.lineTo(sx - 5, hh);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  traceChamferRect(ctx, -hw, -hh, w, h, 14);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 3.6;
  ctx.stroke();

  traceChamferRect(ctx, -hw + 4, -hh + 4, w - 8, h - 8, 10);
  ctx.strokeStyle = urgent || enraged ? '#ffea28' : 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Boss Name sticker banner at top
  if (tile.bossName) {
    ctx.save();
    ctx.fillStyle = INK_OUTLINE;
    traceRoundedRect(ctx, -34, -hh + 3, 68, 14, 5);
    ctx.fill();
    ctx.font = '900 9.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = enraged ? '#ff6996' : '#ffea28';
    ctx.fillText(enraged ? `⚡${tile.bossName}` : tile.bossName, 0, -hh + 10);
    ctx.restore();
  }

  // Skewed Splatoon HP Bar with white drain + 50% phase tick
  const barW = w - 20;
  const barH = 8;
  const barX = -barW * 0.5;
  const barY = -hh + 20;
  const ratio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);
  const displayRatio = clamp((tile.displayHp ?? tile.hp) / Math.max(1, tile.maxHp), ratio, 1);

  traceRoundedRect(ctx, barX, barY, barW, barH, 4);
  ctx.fillStyle = INK_OUTLINE;
  ctx.fill();

  if (displayRatio > ratio) {
    traceRoundedRect(ctx, barX + 1.5, barY + 1.5, Math.max(3, (barW - 3) * displayRatio), barH - 3, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  if (ratio > 0) {
    traceRoundedRect(ctx, barX + 1.5, barY + 1.5, Math.max(3, (barW - 3) * ratio), barH - 3, 3);
    ctx.fillStyle = ratio > 0.5 ? '#c4ff17' : ratio > 0.25 ? '#ff9900' : '#ff2455';
    ctx.fill();
  }
  ctx.fillStyle = INK_OUTLINE;
  ctx.fillRect(-1, barY, 2, barH);

  // Expressive Octarian Mecha Monster Face (angry brows + glowing eyes + enraged fanged maw!)
  const arch = tile.bossArchetype ?? 'aegis';
  ctx.save();
  if (arch === 'sovereign') {
    // Royal crown sitting above eyes
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(-16, -21);
    ctx.lineTo(-7, -17);
    ctx.lineTo(0, -23);
    ctx.lineTo(7, -17);
    ctx.lineTo(16, -21);
    ctx.lineTo(14, -14);
    ctx.closePath();
    ctx.fillStyle = '#ffea28';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();
  }

  const eyeColor = enraged ? '#ff1f4c' : arch === 'overmind' ? '#00f0ff' : '#ffea28';
  const scanX = arch === 'overmind' ? Math.sin(time * 4) * 2.5 : 0;

  // Big mecha boss eye visor band
  traceRoundedRect(ctx, -24, -14, 48, 14, 7);
  ctx.fillStyle = INK_OUTLINE;
  ctx.fill();

  for (const sx of [-1, 1]) {
    const ex = sx * 11 + scanX * 0.5;
    const ey = -7;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 6.0, 4.8 + (enraged ? pulse * 0.8 : 0), 0, 0, Math.PI * 2);
    ctx.fillStyle = eyeColor;
    ctx.fill();

    // Fierce glowing pupil slit
    ctx.beginPath();
    ctx.ellipse(ex, ey, enraged ? 2.1 : 2.7, 3.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(ex - 1.8, ey - 1.6, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  // Exaggerated angry eyebrows
  ctx.strokeStyle = enraged ? '#ffea28' : '#ffffff';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-22, -15);
  ctx.lineTo(-4, -10.5);
  ctx.moveTo(22, -15);
  ctx.lineTo(4, -10.5);
  ctx.stroke();

  // Enraged gaping roaring mouth with jagged white fangs when < 50% HP!
  if (enraged) {
    traceRoundedRect(ctx, -18, 0.5, 36, 10, 4.5);
    ctx.fillStyle = '#180410';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    for (let tx = -14; tx <= 10; tx += 7) {
      ctx.beginPath();
      ctx.moveTo(tx, 1);
      ctx.lineTo(tx + 3.2, 5.2);
      ctx.lineTo(tx + 6.4, 1);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(tx + 1, 10);
      ctx.lineTo(tx + 4, 5.8);
      ctx.lineTo(tx + 7, 10);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  if (flash > 0.01) {
    traceChamferRect(ctx, -hw, -hh, w, h, 14);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.82).toFixed(3)})`;
    ctx.fill();
  }

  drawSplatoonHp(ctx, tile.hp, 0, enraged ? 19 : 16, 16);

  if (bossTurnsLeft !== null) {
    ctx.save();
    traceRoundedRect(ctx, -26, hh - 15, 52, 13.5, 5);
    ctx.fillStyle = urgent ? '#ff2455' : INK_OUTLINE;
    ctx.fill();
    ctx.font = '900 9.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = urgent ? '#ffffff' : '#ffea28';
    ctx.fillText(`⏱ ${bossTurnsLeft}回合`, 0, hh - 8.2);
    ctx.restore();
  }
}

function drawTileStatusOverlays(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hw: number,
  hh: number,
  w: number,
  h: number,
  time: number,
): void {
  // 1. Shield Elite -> Transparent Bubble Space-Helmet Visor!
  if ((tile.shieldHp ?? 0) > 0) {
    const wobble = 1 + 0.022 * Math.sin(time * 7 + tile.id);
    ctx.save();
    ctx.scale(wobble, wobble);

    // Bubble glass helmet shell
    traceRoundedRect(ctx, -hw - 3, -hh - 3.5, w + 6, h + 6.5, 13);
    ctx.fillStyle = 'rgba(0, 238, 255, 0.2)';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = '#6cf8ff';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Helmet neck/visor collar rim along lower edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh - 0.5);
    ctx.quadraticCurveTo(0, -hh - 2.5, -hw + 16, -hh - 0.5);
    ctx.stroke();

    // Curved glass glare crescent on helmet visor
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-hw + 9, -hh + 9, 6.5, Math.PI * 1.05, Math.PI * 1.48);
    ctx.stroke();

    // Top helmet bubble pips for shield count
    const pips = Math.min(3, tile.shieldHp ?? 1);
    for (let i = 0; i < pips; i++) {
      const px = hw - 5 - i * 8;
      const py = -hh + 4;
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#00f0ff';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Regen Elite -> Green-Cross Nurse Cap + Cute Band-Aid Sticker!
  if ((tile.regenRate ?? 0) > 0) {
    // Crisp white Nurse Cap perched on top-left
    const nx = -hw + 12;
    const ny = -hh - 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(nx - 8.5, ny + 3.5);
    ctx.lineTo(nx - 6.5, ny - 5.2);
    ctx.lineTo(nx + 6.5, ny - 5.2);
    ctx.lineTo(nx + 8.5, ny + 3.5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Green medical cross (+) on nurse cap
    ctx.strokeStyle = tile.corroded ? '#b56bff' : '#2ee86c';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(nx - 3.0, ny - 0.8);
    ctx.lineTo(nx + 3.0, ny - 0.8);
    ctx.moveTo(nx, ny - 3.8);
    ctx.lineTo(nx, ny + 2.2);
    ctx.stroke();
    ctx.restore();

    // Cute diagonal band-aid on cheek
    ctx.save();
    ctx.translate(hw - 7.5, -hh + 10.5);
    ctx.rotate(-0.48);
    traceRoundedRect(ctx, -5.5, -2.5, 11, 5, 2.2);
    ctx.fillStyle = '#ffdcb8';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }

  // 3. Blitz Elite -> Hot-Blooded Burning Headband + Dash Chevrons (▼▼) or Cryo Frozen Cube
  if (tile.fastStep) {
    if (tile.cryoFrozen) {
      traceRoundedRect(ctx, -hw + 1, -hh + 1, w - 2, h - 2, 7);
      ctx.fillStyle = 'rgba(130, 245, 255, 0.36)';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      const flutter = Math.sin(time * 16 + tile.id) * 2.4;
      // Burning red/gold hot-blooded headband across forehead!
      ctx.save();
      traceRoundedRect(ctx, -hw + 1, -hh + 1.5, w - 2, 5.2, 2.5);
      ctx.fillStyle = '#ff2455';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Headband knot & whipping tails on right edge
      ctx.beginPath();
      ctx.moveTo(hw - 1, -hh + 4);
      ctx.lineTo(hw + 6.5, -hh + 1.5 + flutter * 0.5);
      ctx.lineTo(hw + 4.5, -hh + 5.5 + flutter * 0.5);
      ctx.closePath();
      ctx.fillStyle = '#ff6a00';
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(hw - 1, -hh + 5);
      ctx.lineTo(hw + 6.0, -hh + 7.5 - flutter * 0.5);
      ctx.lineTo(hw + 3.5, -hh + 10.5 - flutter * 0.5);
      ctx.closePath();
      ctx.fillStyle = '#ffea28';
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Double dash chevrons (▼▼) tucked at bottom corners so center HP stays crisp
      const shift = Math.sin(time * 12 + tile.id) * 1.2;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const sx of [-1, 1]) {
        const cx = sx * (hw - 7.5);
        ctx.beginPath();
        ctx.moveTo(cx - 4.2, hh - 6.5 + shift);
        ctx.lineTo(cx, hh - 2.5 + shift);
        ctx.lineTo(cx + 4.2, hh - 6.5 + shift);
        ctx.moveTo(cx - 4.2, hh - 10.5 + shift);
        ctx.lineTo(cx, hh - 6.5 + shift);
        ctx.lineTo(cx + 4.2, hh - 10.5 + shift);
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 4.0;
        ctx.stroke();
        ctx.strokeStyle = '#ffea28';
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 4. Corrosion toxic violet splash dot
  if (tile.corroded) {
    ctx.beginPath();
    ctx.arc(-hw + 8, hh - 8, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#d380ff';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // 5. Plasma Burn cartoon ink-fire flames
  if ((tile.burnStacks ?? 0) > 0) {
    const flicker = 0.65 + 0.35 * Math.sin(time * 18 + tile.id);
    const count = Math.min(3, tile.burnStacks ?? 1);
    for (let b = 0; b < count; b++) {
      const bx = -hw + 10 + b * 9;
      const by = -hh + 1;
      ctx.beginPath();
      ctx.moveTo(bx - 4.2, by + 2.5);
      ctx.lineTo(bx, by - 7.5 - flicker * 2.5);
      ctx.lineTo(bx + 4.2, by + 2.5);
      ctx.closePath();
      ctx.fillStyle = '#ff6a00';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(bx - 1.8, by + 1.5);
      ctx.lineTo(bx, by - 3.5 - flicker);
      ctx.lineTo(bx + 1.8, by + 1.5);
      ctx.closePath();
      ctx.fillStyle = '#ffea28';
      ctx.fill();
    }
  }

  // 6. Armor Broken golden sticker outline
  if (tile.armorBroken) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 10);
    ctx.strokeStyle = `rgba(255, 234, 40, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 3]);
    traceRoundedRect(ctx, -hw - 2, -hh - 2, w + 4, h + 4, 10);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * Shared Splatoon street-ink monster renderer used identically on both the live battlefield
 * and the First-Encounter Tutorial / Object Codex Retina thumbnails.
 */
export function drawTileArtwork(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  w: number,
  h: number,
  time: number,
  bossTurnsLeft: number | null,
  _atlas?: SpriteAtlas | null,
): void {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hue = computeBrickHue(tile);
  const flash = clamp(tile.hitFlash, 0, 1);

  if (tile.kind === 'square') {
    drawSquareTile(ctx, tile, hw, hh, w, h, hue, flash, time);
  } else if (isTriangleKind(tile.kind)) {
    drawTriangleTile(ctx, tile, tile.kind, hw, hh, w, h, hue, flash, time);
  } else if (tile.kind === 'add_ball') {
    drawAddBallTile(ctx, tile, hue, flash, time);
  } else if (tile.kind === 'splitter') {
    drawSplitterTile(ctx, hue, flash, time);
  } else if (
    tile.kind === 'laser_h' ||
    tile.kind === 'laser_v' ||
    tile.kind === 'laser_cross'
  ) {
    drawLaserTile(ctx, tile.kind, hue, flash, time);
  } else if (tile.kind === 'bomb') {
    drawBombTile(ctx, tile, hw, hh, w, h, hue, flash, time);
  } else if (tile.kind === 'bumper') {
    drawBumperTile(ctx, tile, hue, flash, time);
  } else if (tile.kind === 'black_hole') {
    drawBlackHoleTile(ctx, tile, flash, time);
  } else if (tile.kind === 'boss_core') {
    drawBossCoreTile(ctx, tile, hw, hh, w, h, hue, flash, bossTurnsLeft, time);
  }

  drawTileStatusOverlays(ctx, tile, hw, hh, w, h, time);
}

/** Creates canonical sample Tile data matching each TutorialItemId 1:1 with the real game. */
export function createTutorialSampleTile(id: TutorialItemId): Tile {
  const base: Tile = {
    id: 1,
    kind: 'square',
    col: 0,
    row: 0,
    widthCells: 1,
    heightCells: 1,
    hp: 24,
    maxHp: 24,
    value: 1,
    hue: 82,
    hitFlash: 0,
    squash: 0,
    triggeredThisTurn: false,
  };

  switch (id) {
    case 'boss_core':
      return {
        ...base,
        kind: 'boss_core',
        widthCells: 2,
        heightCells: 2,
        hp: 420,
        maxHp: 500,
        displayHp: 460,
        hue: 338,
        bossName: '章鱼机甲王',
        bossArchetype: 'aegis',
        shieldHp: 2,
        maxShieldHp: 2,
      };
    case 'shield_elite':
      return {
        ...base,
        kind: 'square',
        hp: 36,
        maxHp: 36,
        isElite: true,
        shieldHp: 2,
        maxShieldHp: 2,
      };
    case 'regen_elite':
      return {
        ...base,
        kind: 'square',
        hp: 28,
        maxHp: 40,
        isElite: true,
        regenRate: 0.25,
      };
    case 'blitz_elite':
      return {
        ...base,
        kind: 'square',
        hp: 30,
        maxHp: 30,
        isElite: true,
        fastStep: true,
      };
    case 'black_hole':
      return {
        ...base,
        kind: 'black_hole',
        hp: 1,
        maxHp: 1,
        hue: 282,
      };
    case 'bomb':
      return {
        ...base,
        kind: 'bomb',
        hp: 15,
        maxHp: 15,
        hue: 24,
      };
    case 'splitter':
      return {
        ...base,
        kind: 'splitter',
        hp: 1,
        maxHp: 1,
        hue: 174,
      };
    case 'laser':
      return {
        ...base,
        kind: 'laser_cross',
        hp: 1,
        maxHp: 1,
        hue: 274,
      };
    case 'bumper':
      return {
        ...base,
        kind: 'bumper',
        hp: 1,
        maxHp: 1,
        hue: 336,
      };
    case 'triangle':
      return {
        ...base,
        kind: 'tri_tl',
        hp: 18,
        maxHp: 18,
      };
    case 'add_ball':
      return {
        ...base,
        kind: 'add_ball',
        hp: 1,
        maxHp: 1,
        value: 1,
        hue: 84,
      };
  }
}

/**
 * Renders a live Retina thumbnail onto a `<canvas>` that is 100% visually identical
 * to the real in-game Splatoon object on the battlefield.
 */
export function renderTutorialThumbnail(
  canvas: HTMLCanvasElement,
  id: TutorialItemId,
  time: number,
  locked = false,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 2;
  const cssSize = 56;
  const targetPx = Math.round(cssSize * dpr);
  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssSize, cssSize);

  ctx.fillStyle = '#1b1f30';
  ctx.fillRect(0, 0, cssSize, cssSize);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, cssSize);
  ctx.lineTo(cssSize, 0);
  ctx.stroke();

  if (locked) {
    ctx.save();
    ctx.translate(cssSize * 0.5, cssSize * 0.5);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '900 20px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillText('?', 0, 1);
    ctx.restore();
    return;
  }

  const sample = createTutorialSampleTile(id);
  const w = sample.widthCells * CELL_SIZE - 4;
  const h = sample.heightCells * CELL_SIZE - 4;
  const maxDim = Math.max(w, h);
  const fitScale = id === 'boss_core' ? (cssSize - 14) / maxDim : (cssSize - 14) / (CELL_SIZE - 4);

  ctx.save();
  ctx.translate(cssSize * 0.5, cssSize * 0.5);
  ctx.scale(fitScale, fitScale);
  drawTileArtwork(ctx, sample, w, h, time, id === 'boss_core' ? 5 : null, null);
  ctx.restore();
}

function drawHeroHeadBase(
  ctx: CanvasRenderingContext2D,
  skinColor: string,
  outlineColor: string,
): void {
  // Neck / collar
  ctx.beginPath();
  ctx.moveTo(-11, 18);
  ctx.lineTo(-14, 29);
  ctx.lineTo(14, 29);
  ctx.lineTo(11, 18);
  ctx.closePath();
  ctx.fillStyle = '#1e2236';
  ctx.fill();
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Chubby Splatoon anime head
  ctx.beginPath();
  ctx.ellipse(0, 3, 17.5, 16.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = skinColor;
  ctx.fill();
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 2.6;
  ctx.stroke();
}

function drawInklingMaskEyes(
  ctx: CanvasRenderingContext2D,
  eyeColor: string,
  blinking: boolean,
  time: number,
  locked: boolean,
): void {
  if (locked) return;
  // Iconic Splatoon Inkling black eye-mask bridge
  ctx.fillStyle = INK_OUTLINE;
  traceRoundedRect(ctx, -12.5, -2.5, 25, 10, 5);
  ctx.fill();

  const look = Math.sin(time * 1.9) * 0.8;
  for (const sx of [-1, 1]) {
    const ex = sx * 6.4;
    const ey = 2.5;
    if (blinking) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, ey + 0.5, 3.2, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(ex, ey, 4.1, 4.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex + look, ey + 0.4, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = eyeColor;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex + look, ey + 0.4, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = INK_OUTLINE;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex - 1.3, ey - 1.5, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }
}

function drawHeroArtwork(
  ctx: CanvasRenderingContext2D,
  heroId: HeroId,
  time: number,
  locked: boolean,
): void {
  const def = HERO_DEFS[heroId] ?? HERO_DEFS.inkling_ace;
  const hue = def.inkHue;
  const inkFill = locked ? '#252a3f' : `hsl(${hue}, 98%, 54%)`;
  const inkDeep = locked ? '#1a1e30' : `hsl(${hue}, 90%, 38%)`;
  const skin = locked ? '#1b1f31' : '#ffe0c8';
  const outline = locked ? '#0e111d' : INK_OUTLINE;
  const blink = (time * 0.8 + hue) % 3.5 > 3.35;
  const sway = Math.sin(time * 3.8) * 1.5;

  if (heroId === 'inkling_ace') {
    // Back lime squid tentacle locks
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 12, -4);
      ctx.quadraticCurveTo(sx * 24, 6 + sway, sx * 21, 20 + sway);
      ctx.quadraticCurveTo(sx * 14, 18, sx * 12, 8);
      ctx.closePath();
      ctx.fillStyle = inkDeep;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    drawHeroHeadBase(ctx, skin, outline);
    drawInklingMaskEyes(ctx, '#4ce016', blink, time, locked);

    // Confident toothy grin
    if (!locked) {
      ctx.beginPath();
      ctx.moveTo(-6, 10.5);
      ctx.quadraticCurveTo(0, 16.5, 6.5, 10.5);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.9;
      ctx.stroke();
    }

    // Sweeping fluorescent-lime squid tentacle bangs + pointy ink ears
    ctx.fillStyle = inkFill;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';

    // Top pointy squid crest & front bangs
    ctx.beginPath();
    ctx.moveTo(-18, -2);
    ctx.quadraticCurveTo(-18, -21, 0, -24);
    ctx.quadraticCurveTo(18, -21, 18, -2);
    ctx.quadraticCurveTo(12, -6, 6, -10);
    ctx.quadraticCurveTo(1, -3, -3, -9);
    ctx.quadraticCurveTo(-11, -5, -18, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Suction-cup highlight spots on tentacles
    if (!locked) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(-8, -14, 2.2, 0, Math.PI * 2);
      ctx.arc(9, -13, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sleek black forehead goggles
    traceRoundedRect(ctx, -16, -19, 32, 9.5, 4.5);
    ctx.fillStyle = locked ? '#1d2236' : '#181c2c';
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (!locked) {
      for (const sx of [-1, 1]) {
        traceRoundedRect(ctx, sx * 7.5 - 5.5, -17.2, 11, 6, 3);
        ctx.fillStyle = '#00e8d4';
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fillRect(sx * 7.5 - 4, -16.4, 5, 1.8);
      }
    }
  } else if (heroId === 'octo_punk') {
    // Hot-pink curly Octoling side curls
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx * 16, 8 + sway * 0.6, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = inkDeep;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    drawHeroHeadBase(ctx, skin, outline);

    // Street band-aid across cheek + cool smirk
    if (!locked) {
      ctx.save();
      ctx.translate(-9.5, 9.5);
      ctx.rotate(-0.35);
      traceRoundedRect(ctx, -5, -2.2, 10, 4.4, 2);
      ctx.fillStyle = '#ffdcb8';
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, 11.5);
      ctx.quadraticCurveTo(2, 13.5, 7, 10);
      ctx.stroke();
    }

    // Voluminous hot-pink Octoling swirl hairdo
    ctx.fillStyle = inkFill;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-17, -1);
    ctx.quadraticCurveTo(-20, -21, 1, -23);
    ctx.quadraticCurveTo(21, -20, 17, -2);
    ctx.quadraticCurveTo(9, -11, 0, -7);
    ctx.quadraticCurveTo(-9, -11, -17, -1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Curly octo-tentacle suction rings on hair curl
    if (!locked) {
      ctx.strokeStyle = '#ff9bd2';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-8, -14, 2.8, 0, Math.PI * 2);
      ctx.arc(8, -14.5, 2.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Angular street-punk sunglasses!
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 1.5, -1);
      ctx.lineTo(sx * 14.5, -3.5);
      ctx.lineTo(sx * 13.5, 5.5);
      ctx.lineTo(sx * 2.5, 5.5);
      ctx.closePath();
      ctx.fillStyle = locked ? '#1d2236' : '#121524';
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      if (!locked) {
        ctx.strokeStyle = '#ff2474';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(sx * 4, 0);
        ctx.lineTo(sx * 11, 3.5);
        ctx.stroke();
      }
    }
    ctx.fillStyle = outline;
    ctx.fillRect(-2, -1, 4, 2.6);
  } else if (heroId === 'reef_tech') {
    // Turquoise twin-tail tentacle locks bobbing on both sides
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 14, -4);
      ctx.quadraticCurveTo(sx * 27, 4 + sway, sx * 22, 23 + sway);
      ctx.quadraticCurveTo(sx * 15, 20, sx * 13, 8);
      ctx.closePath();
      ctx.fillStyle = inkFill;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    drawHeroHeadBase(ctx, skin, outline);
    drawInklingMaskEyes(ctx, '#00d8c6', blink, time, locked);

    if (!locked) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 10, 4.2, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
    }

    // Turquoise bangs
    ctx.fillStyle = inkFill;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-17, -2);
    ctx.quadraticCurveTo(-16, -20, 0, -21);
    ctx.quadraticCurveTo(16, -20, 17, -2);
    ctx.quadraticCurveTo(8, -10, 0, -6);
    ctx.quadraticCurveTo(-8, -10, -17, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cyber DJ Headphones arch + glowing cyan earcups!
    ctx.strokeStyle = outline;
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.arc(0, -2, 20, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.strokeStyle = locked ? '#252a3f' : '#eef3ff';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    for (const sx of [-1, 1]) {
      traceRoundedRect(ctx, sx * 17.5 - 4.2, -5.5, 8.4, 15, 4);
      ctx.fillStyle = locked ? '#22273a' : '#252b44';
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      if (!locked) {
        ctx.beginPath();
        ctx.arc(sx * 17.5, 2, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#00f0ff';
        ctx.fill();
      }
    }
  } else {
    // gold_captain: Golden Pirate Captain Hat + Eyepatch + Glorious Gold Mustache!
    drawHeroHeadBase(ctx, skin, outline);

    // Determined gleaming golden eye on right + eyepatch on left
    if (!locked) {
      drawCartoonEye(ctx, 6.8, 2, 4.1, 4.3, -0.5, 0.2, '#ffb800');

      // Eyepatch strap & patch on left eye
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, -3);
      ctx.lineTo(14, -10);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-6.8, 2, 5.0, 0, Math.PI * 2);
      ctx.fillStyle = '#181c2c';
      ctx.fill();
      ctx.strokeStyle = '#ffea28';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Glorious golden squid-whisker mustache!
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, 9.5);
        ctx.quadraticCurveTo(sx * 8, 6.5, sx * 13, 12.5);
        ctx.quadraticCurveTo(sx * 7, 15.5, 0, 12.5);
        ctx.closePath();
        ctx.fillStyle = inkFill;
        ctx.fill();
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }
    }

    // Grand gold-trimmed pirate captain hat
    ctx.beginPath();
    ctx.moveTo(-22, -6);
    ctx.quadraticCurveTo(-18, -24, 0, -26);
    ctx.quadraticCurveTo(18, -24, 22, -6);
    ctx.quadraticCurveTo(0, -11, -22, -6);
    ctx.closePath();
    ctx.fillStyle = locked ? '#1e2336' : '#1b2038';
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Gold brim stripe + front squid-emblem medallion
    ctx.strokeStyle = locked ? '#2d334c' : '#ffea28';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-19, -8);
    ctx.quadraticCurveTo(0, -13, 19, -8);
    ctx.stroke();

    if (!locked) {
      ctx.beginPath();
      ctx.arc(0, -17, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#ffea28';
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
}

/**
 * Dynamically renders an animated Splatoon-style anthropomorphic hero portrait onto a `<canvas>`.
 * Renders a locked silhouette with a padlock badge when `locked === true`.
 */
export function renderHeroPortrait(
  canvas: HTMLCanvasElement,
  heroId: HeroId,
  time: number,
  locked = false,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const def = HERO_DEFS[heroId] ?? HERO_DEFS.inkling_ace;
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 2;
  const cssSize = canvas.clientWidth > 20 ? Math.round(canvas.clientWidth) : 72;
  const targetPx = Math.round(cssSize * dpr);
  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  const virtualScale = (cssSize * dpr) / 72;
  ctx.setTransform(virtualScale, 0, 0, virtualScale, 0, 0);
  ctx.clearRect(0, 0, 72, 72);

  // Stylised ink-badge backdrop
  const bgGrad = ctx.createRadialGradient(36, 32, 4, 36, 36, 42);
  if (locked) {
    bgGrad.addColorStop(0, '#22273a');
    bgGrad.addColorStop(1, '#101320');
  } else {
    bgGrad.addColorStop(0, `hsla(${def.inkHue}, 95%, 54%, 0.48)`);
    bgGrad.addColorStop(1, '#131729');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 72, 72);

  if (!locked) {
    drawInkSplat(ctx, 36, 36, 26, def.inkHue, def.inkHue, 0.32);
  }

  const bob = locked ? 0 : Math.sin(time * 3.4 + def.inkHue * 0.05) * 1.4;
  ctx.save();
  ctx.translate(36, 39 + bob);
  drawHeroArtwork(ctx, heroId, time, locked);
  ctx.restore();

  if (locked) {
    // Crisp golden padlock badge in center-bottom
    ctx.save();
    ctx.translate(36, 46);
    ctx.strokeStyle = '#ffea28';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -4, 4.5, Math.PI, 0);
    ctx.stroke();

    traceRoundedRect(ctx, -6.5, -4, 13, 10, 3);
    ctx.fillStyle = '#ffea28';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = INK_OUTLINE;
    ctx.beginPath();
    ctx.arc(0, 1, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
