import { CELL_SIZE, type Tile, type TileKind } from '../game/types';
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

  // 1. Main organic blob + radiating paint fingers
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

  // Soft darker inner pool depth for thick liquid paint feel
  ctx.strokeStyle = deepColor;
  ctx.lineWidth = Math.max(1.2, radius * 0.08);
  ctx.stroke();

  // 2. Satellite paint droplets flung outward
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

  // 3. Juicy curved wet-paint specular gleam (the signature Splatoon glossy ink look!)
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
  const adjustedSize = label.length >= 4 ? Math.max(9.5, fontSize - 2) : fontSize;
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.1, 1, 0, 0); // subtle playful Splatoon italic slant
  ctx.font = `900 ${adjustedSize}px "Arial Black", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Hard comic drop shadow
  ctx.fillStyle = INK_OUTLINE;
  ctx.fillText(label, 1.5, 2.2);

  // Thick black comic ink outline
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = INK_OUTLINE;
  ctx.strokeText(label, 0, 0);

  // Crisp bright white fill
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 0, 0);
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
  _time: number,
): void {
  const hpRatio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);

  // 1. Chunky offset comic drop shadow
  traceRoundedRect(ctx, -hw + 1, -hh + 3, w, h, 9);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.62)';
  ctx.fill();

  // 2. Vibrant glossy Splatoon vinyl-ink body
  const bodyGrad = ctx.createLinearGradient(0, -hh, 0, hh);
  bodyGrad.addColorStop(0, `hsl(${hue}, 100%, 62%)`);
  bodyGrad.addColorStop(0.55, `hsl(${hue}, 96%, 50%)`);
  bodyGrad.addColorStop(1, `hsl(${hue}, 92%, 34%)`);

  traceRoundedRect(ctx, -hw, -hh, w, h, 9);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 3. Clipped inner glossy paint highlights, halftone corner dots & damage chips
  ctx.save();
  ctx.clip();

  // Bottom 3D bevel lip (gives thick tactile block feel)
  ctx.fillStyle = 'rgba(10, 12, 24, 0.28)';
  ctx.fillRect(-hw, hh - 5, w, 6);

  // Halftone street-art dots in bottom-right corner
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.beginPath();
      ctx.arc(hw - 6 - c * 5, hh - 7 - r * 5, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Big juicy Splatoon wet-paint top specular highlight!
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  traceRoundedRect(ctx, -hw + 4, -hh + 3, w - 10, Math.max(6, h * 0.24), 4);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-hw + 9, -hh + 6.5, 4.5, 2, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Chunky dark comic crack lines when damaged
  if (hpRatio < 0.68 && tile.maxHp > 2) {
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw + 2, -hh + 8);
    ctx.lineTo(-5, -1);
    ctx.lineTo(3, 4);
    if (hpRatio < 0.35) {
      ctx.moveTo(hw - 2, -hh + 9);
      ctx.lineTo(5, -2);
      ctx.lineTo(-6, hh - 5);
    }
    ctx.stroke();

    // White chipped highlight next to crack
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-hw + 3, -hh + 9.5);
    ctx.lineTo(-4, 0.5);
    ctx.stroke();
  }

  // Micro HP gauge along bottom edge
  if (hpRatio < 0.99 && tile.maxHp > 1) {
    const barW = (w - 10) * hpRatio;
    ctx.fillStyle = 'rgba(10, 12, 22, 0.62)';
    ctx.fillRect(-hw + 5, hh - 4.5, w - 10, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-hw + 5, hh - 4.5, Math.max(2, barW), 3);
  }
  ctx.restore();

  // 4. Bold comic-ink black outline (signature Splatoon silhouette!)
  traceRoundedRect(ctx, -hw, -hh, w, h, 9);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  if (flash > 0.01) {
    traceRoundedRect(ctx, -hw, -hh, w, h, 9);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  drawSplatoonHp(ctx, tile.hp, 0, 1, w >= 60 ? 16 : 13.5);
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
): void {
  const cxOff = kind === 'tri_tl' || kind === 'tri_bl' ? -w / 6 : w / 6;
  const cyOff = kind === 'tri_tl' || kind === 'tri_tr' ? -h / 6 : h / 6;

  ctx.lineJoin = 'round';

  // Offset comic drop shadow
  ctx.save();
  ctx.translate(1.5, 3);
  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.6)';
  ctx.fill();
  ctx.restore();

  // Chunky Splatoon sponge-ramp wedge body
  const bodyGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  bodyGrad.addColorStop(0, `hsl(${hue}, 100%, 62%)`);
  bodyGrad.addColorStop(0.6, `hsl(${hue}, 96%, 48%)`);
  bodyGrad.addColorStop(1, `hsl(${hue}, 92%, 34%)`);

  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Glossy specular strip inside
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.beginPath();
  ctx.arc(cxOff, cyOff - 6, w * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Thick black outline
  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // High-visibility white/yellow bouncy bumper stripe along the 45° hypotenuse!
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (kind === 'tri_tl') {
    ctx.moveTo(hw - 2, -hh + 2);
    ctx.lineTo(-hw + 2, hh - 2);
  } else if (kind === 'tri_tr') {
    ctx.moveTo(-hw + 2, -hh + 2);
    ctx.lineTo(hw - 2, hh - 2);
  } else if (kind === 'tri_bl') {
    ctx.moveTo(-hw + 2, -hh + 2);
    ctx.lineTo(hw - 2, hh - 2);
  } else {
    ctx.moveTo(-hw + 2, hh - 2);
    ctx.lineTo(hw - 2, -hh + 2);
  }
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 5.4;
  ctx.stroke();
  ctx.strokeStyle = '#ffea28';
  ctx.lineWidth = 3.0;
  ctx.stroke();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  if (flash > 0.01) {
    traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  drawSplatoonHp(ctx, tile.hp, cxOff, cyOff + 1, 11.5);
}

function drawAddBallTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
): void {
  const pulse = 1 + 0.09 * Math.sin(time * 5.6 + tile.id);

  // Mini Splatoon Ink-Tank Capsule!
  ctx.save();
  ctx.scale(pulse, pulse);

  // Drop shadow
  ctx.beginPath();
  ctx.arc(1, 2.5, 13.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.55)';
  ctx.fill();

  // Outer paint-splash halo ring
  ctx.beginPath();
  ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
  ctx.strokeStyle = `hsla(${hue}, 100%, 62%, 0.55)`;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Chunky glowing lime ink sphere
  const sphereGrad = ctx.createRadialGradient(-4, -4, 1.5, 0, 0, 13);
  sphereGrad.addColorStop(0, '#f4ffaa');
  sphereGrad.addColorStop(0.38, `hsl(${hue}, 100%, 56%)`);
  sphereGrad.addColorStop(1, `hsl(${hue}, 96%, 32%)`);

  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Glossy bubble highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.beginPath();
  ctx.ellipse(-4.5, -5.5, 4, 2.1, -0.5, 0, Math.PI * 2);
  ctx.fill();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  ctx.font = '900 12.5px "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK_OUTLINE;
  const txt = `+${Math.max(1, tile.value || 1)}`;
  ctx.strokeText(txt, 0, 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(txt, 0, 1);
  ctx.restore();
}

function drawSplitterTile(
  ctx: CanvasRenderingContext2D,
  hue: number,
  flash: number,
  time: number,
): void {
  const rot = time * 2.8;

  // Splatoon Ink Sprinkler Spinner!
  // Base shadow
  ctx.beginPath();
  ctx.arc(1, 2.5, 15.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.55)';
  ctx.fill();

  // Outer dashed spray ring
  ctx.save();
  ctx.rotate(-rot * 0.6);
  ctx.beginPath();
  ctx.setLineDash([5, 5]);
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.strokeStyle = `hsl(${hue}, 100%, 62%)`;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Spinning 4-nozzle sprinkler arms
  ctx.save();
  ctx.rotate(rot);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI * 0.5);
    traceRoundedRect(ctx, -3.5, -16, 7, 13, 3);
    ctx.fillStyle = i % 2 === 0 ? `hsl(${hue}, 100%, 56%)` : '#ff2474';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Spraying ink drop at nozzle tip
    ctx.beginPath();
    ctx.arc(0, -17.5, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  // Center sprinkler cap with glossy dot
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffea28';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-2, -2, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }
}

function drawLaserTile(
  ctx: CanvasRenderingContext2D,
  kind: 'laser_h' | 'laser_v' | 'laser_cross',
  hue: number,
  flash: number,
  time: number,
): void {
  const pulse = 0.78 + 0.22 * Math.sin(time * 9);

  // Splatoon Killer Wail / Inkjet Nozzle Pod!
  traceRoundedRect(ctx, -14, -12, 28, 28, 8);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.58)';
  ctx.fill();

  traceRoundedRect(ctx, -15, -15, 30, 30, 9);
  const bg = ctx.createLinearGradient(-15, -15, 15, 15);
  bg.addColorStop(0, `hsl(${hue}, 96%, 60%)`);
  bg.addColorStop(1, `hsl(${hue}, 90%, 38%)`);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  const drawNozzleAxis = (horizontal: boolean) => {
    ctx.save();
    if (!horizontal) ctx.rotate(Math.PI * 0.5);

    ctx.lineCap = 'round';
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(15, 0);
    ctx.stroke();

    ctx.strokeStyle = `hsla(52, 100%, 64%, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();

    // Chunky directional arrowheads
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 19.5, 0);
      ctx.lineTo(dir * 12, -5);
      ctx.lineTo(dir * 12, 5);
      ctx.closePath();
      ctx.fillStyle = '#ffea28';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  };

  if (kind === 'laser_h' || kind === 'laser_cross') drawNozzleAxis(true);
  if (kind === 'laser_v' || kind === 'laser_cross') drawNozzleAxis(false);

  // Glossy white/cyan core eye
  ctx.beginPath();
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
  ctx.fillStyle = '#00f0ff';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-1.6, -1.6, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  if (flash > 0.01) {
    traceRoundedRect(ctx, -15, -15, 30, 30, 9);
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
  const pulse = 0.5 + 0.5 * Math.sin(time * 9.5 + tile.id);

  // Splatoon Splat Bomb Canister!
  traceChamferRect(ctx, -hw + 1, -hh + 3, w, h, 9);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.65)';
  ctx.fill();

  // Chunky vivid orange-red ink canister
  const bg = ctx.createLinearGradient(0, -hh, 0, hh);
  bg.addColorStop(0, `hsl(${hue + 14}, 100%, 60%)`);
  bg.addColorStop(0.55, `hsl(${hue}, 100%, 50%)`);
  bg.addColorStop(1, 'hsl(4, 94%, 38%)');

  traceChamferRect(ctx, -hw, -hh, w, h, 9);
  ctx.fillStyle = bg;
  ctx.fill();

  // Bold Splatoon yellow/black hazard caution tape across top & bottom!
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#ffea28';
  ctx.fillRect(-hw, -hh, w, 7.5);
  ctx.fillRect(-hw, hh - 7.5, w, 7.5);

  ctx.fillStyle = INK_OUTLINE;
  for (let sx = -w; sx < w; sx += 10) {
    ctx.beginPath();
    ctx.moveTo(sx, -hh);
    ctx.lineTo(sx + 5, -hh);
    ctx.lineTo(sx + 1, -hh + 7.5);
    ctx.lineTo(sx - 4, -hh + 7.5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(sx, hh - 7.5);
    ctx.lineTo(sx + 5, hh - 7.5);
    ctx.lineTo(sx + 1, hh);
    ctx.lineTo(sx - 4, hh);
    ctx.closePath();
    ctx.fill();
  }

  // Glossy pressurized ink chamber pulse
  ctx.beginPath();
  ctx.arc(0, 0, 11 + pulse * 3, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 245, 150, ${(0.28 + pulse * 0.25).toFixed(3)})`;
  ctx.fill();
  ctx.restore();

  // Bold comic ink outline
  traceChamferRect(ctx, -hw, -hh, w, h, 9);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Blinking fuse LED dot on right
  ctx.beginPath();
  ctx.arc(hw - 6.5, 0, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = pulse > 0.5 ? '#ffffff' : '#ffea28';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (flash > 0.01) {
    traceChamferRect(ctx, -hw, -hh, w, h, 9);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.88).toFixed(3)})`;
    ctx.fill();
  }

  drawSplatoonHp(ctx, tile.hp, 0, 1, 13.5);
}

function drawBumperTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
): void {
  const r = CELL_SIZE * 0.36;
  const pulse = 1 + 0.08 * Math.sin(time * 6.8 + tile.id);

  // Splatoon Inflatable Vinyl Bumper!
  ctx.beginPath();
  ctx.arc(1.5, 3, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.58)';
  ctx.fill();

  // Bouncy outer yellow shock ring
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.15 * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 234, 40, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Main glossy magenta vinyl dome
  const domeGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 1.5, 0, 0, r);
  domeGrad.addColorStop(0, '#ff9bd2');
  domeGrad.addColorStop(0.42, `hsl(${hue}, 100%, 56%)`);
  domeGrad.addColorStop(1, `hsl(${hue}, 94%, 34%)`);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = domeGrad;
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Chunky turquoise inner ring + bright yellow cap
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = '#00e8d4';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffea28';
  ctx.fill();
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Big cartoon jelly specular gleam
  ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.36, r * 0.28, r * 0.14, -0.6, 0, Math.PI * 2);
  ctx.fill();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.04, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.88).toFixed(3)})`;
    ctx.fill();
  }
}

function drawBlackHoleTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  flash: number,
  time: number,
): void {
  const r = CELL_SIZE * 0.37;
  const rot = time * 3.4 + tile.id;

  // Splatoon Fuzzy Ooze / Void Ink Vortex!
  // Bubbling outer toxic ooze lobes
  ctx.save();
  ctx.rotate(-rot * 0.45);
  ctx.fillStyle = '#6c1fff';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI * 2) / 10;
    const br = r * (0.94 + 0.18 * Math.sin(time * 6 + i * 1.9));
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

  // Spinning hot-magenta/cyan whirlpool arms
  ctx.save();
  ctx.rotate(rot);
  for (let k = 0; k < 3; k++) {
    const a0 = (k * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, a0, a0 + Math.PI * 0.48);
    ctx.strokeStyle = k === 0 ? '#ff3ca6' : '#c06bff';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Deep pitch-black ink void center
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = '#090314';
  ctx.fill();
  ctx.strokeStyle = '#ff66d4';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Comic glossy shine dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-r * 0.24, -r * 0.24, 2.2, 0, Math.PI * 2);
  ctx.fill();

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

  // Splatoon Octarian Boss Street-Mech!
  // 1. Rotating yellow/magenta danger caution ring behind boss
  ctx.save();
  ctx.rotate(time * (urgent ? 2.1 : 0.9));
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, hw * 1.12, 0, Math.PI * 2);
  ctx.strokeStyle = urgent ? '#ff2455' : '#ffea28';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 2. Heavy comic drop shadow
  traceChamferRect(ctx, -hw + 2, -hh + 5, w, h, 14);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.72)';
  ctx.fill();

  // 3. Armored dark-chrome & vivid boss ink hull
  const bodyGrad = ctx.createLinearGradient(0, -hh, 0, hh);
  bodyGrad.addColorStop(0, `hsl(${activeHue}, 96%, 54%)`);
  bodyGrad.addColorStop(0.5, `hsl(${activeHue}, 90%, 36%)`);
  bodyGrad.addColorStop(1, '#1c102a');

  traceChamferRect(ctx, -hw, -hh, w, h, 14);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Clipped inner graffiti details & sloshing ink level
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  traceRoundedRect(ctx, -hw + 6, -hh + 5, w - 12, 16, 6);
  ctx.fill();

  // Caution stripe belt at bottom of boss chassis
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

  // Thick black comic border + bright accent inner frame
  traceChamferRect(ctx, -hw, -hh, w, h, 14);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = 3.6;
  ctx.stroke();

  traceChamferRect(ctx, -hw + 4, -hh + 4, w - 8, h - 8, 10);
  ctx.strokeStyle = urgent ? '#ffea28' : 'rgba(255, 255, 255, 0.55)';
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

  // Skewed Splatoon HP Bar with white damage drain + 50% phase tick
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

  // Expressive Octarian / Splatoon Boss Visor & Emblem
  const arch = tile.bossArchetype ?? 'aegis';
  ctx.save();
  ctx.translate(0, -1);
  if (arch === 'overmind') {
    const scanX = Math.sin(time * 3.8) * 3;
    // Angry Splatoon Inkling/Octoling goggles!
    traceRoundedRect(ctx, -20, -10, 40, 14, 7);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();
    ctx.fillStyle = '#00f0ff';
    ctx.beginPath();
    ctx.arc(-8 + scanX * 0.4, -3, 4.5, 0, Math.PI * 2);
    ctx.arc(8 + scanX * 0.4, -3, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-9.5 + scanX * 0.4, -4.5, 1.8, 0, Math.PI * 2);
    ctx.arc(6.5 + scanX * 0.4, -4.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (arch === 'sovereign') {
    ctx.beginPath();
    ctx.moveTo(-17, 2);
    ctx.lineTo(-20, -13);
    ctx.lineTo(-9, -6);
    ctx.lineTo(0, -17);
    ctx.lineTo(9, -6);
    ctx.lineTo(20, -13);
    ctx.lineTo(17, 2);
    ctx.closePath();
    ctx.fillStyle = '#ffea28';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  } else {
    // Chunky Octarian Mech Eye
    ctx.beginPath();
    ctx.arc(0, -3, 12.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffea28';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -3, 5.5 + pulse * 1.4, 0, Math.PI * 2);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-3.5, -6.5, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  ctx.restore();

  if (flash > 0.01) {
    traceChamferRect(ctx, -hw, -hh, w, h, 14);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  drawSplatoonHp(ctx, tile.hp, 0, 14, 17);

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
  // 1. Splatoon Big Bubbler glossy soap-bubble forcefield shield!
  if ((tile.shieldHp ?? 0) > 0) {
    const wobble = 1 + 0.025 * Math.sin(time * 7 + tile.id);
    ctx.save();
    ctx.scale(wobble, wobble);
    traceRoundedRect(ctx, -hw - 3, -hh - 3, w + 6, h + 6, 11);
    ctx.fillStyle = 'rgba(0, 238, 255, 0.22)';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 4.4;
    ctx.stroke();
    ctx.strokeStyle = '#5ef7ff';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Big glossy cartoon bubble highlight arc
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw + 3, -hh - 0.5);
    ctx.lineTo(-hw + 14, -hh - 0.5);
    ctx.stroke();

    const pips = Math.min(3, tile.shieldHp ?? 1);
    for (let i = 0; i < pips; i++) {
      const px = hw - 5 - i * 8;
      const py = -hh + 5;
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

  // 2. Regen Crystal juicy lime sticker badge (+)
  if ((tile.regenRate ?? 0) > 0) {
    const gx = -hw + 8.5;
    const gy = -hh + 8.5;
    const bg = tile.corroded ? '#b56bff' : '#b8ff1a';

    ctx.beginPath();
    ctx.arc(gx, gy, 6.8, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx - 3.2, gy);
    ctx.lineTo(gx + 3.2, gy);
    ctx.moveTo(gx, gy - 3.2);
    ctx.lineTo(gx, gy + 3.2);
    ctx.stroke();
  }

  // 3. Blitz 2-step Squid-Surge yellow chevrons (▼▼) or Cryo Frozen ice cube
  if (tile.fastStep) {
    if (tile.cryoFrozen) {
      traceRoundedRect(ctx, -hw + 1, -hh + 1, w - 2, h - 2, 7);
      ctx.fillStyle = 'rgba(130, 245, 255, 0.36)';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      const shift = Math.sin(time * 12 + tile.id) * 1.4;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-6.5, hh - 10 + shift);
      ctx.lineTo(0, hh - 4.5 + shift);
      ctx.lineTo(6.5, hh - 10 + shift);
      ctx.moveTo(-6.5, hh - 15.5 + shift);
      ctx.lineTo(0, hh - 10 + shift);
      ctx.lineTo(6.5, hh - 15.5 + shift);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.strokeStyle = '#ffea28';
      ctx.lineWidth = 2.2;
      ctx.stroke();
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
 * Shared Splatoon street-ink tile renderer used identically on both the live battlefield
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
    drawTriangleTile(ctx, tile, tile.kind, hw, hh, w, h, hue, flash);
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
        bossName: '守卫巨核',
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

  // Urban skatepark concrete tile swatch background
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
  const fitScale = id === 'boss_core' ? (cssSize - 10) / maxDim : (cssSize - 12) / (CELL_SIZE - 4);

  ctx.save();
  ctx.translate(cssSize * 0.5, cssSize * 0.5);
  ctx.scale(fitScale, fitScale);
  drawTileArtwork(ctx, sample, w, h, time, id === 'boss_core' ? 5 : null, null);
  ctx.restore();
}
