import { CELL_SIZE, type Tile, type TileKind } from '../game/types';
import type { TutorialItemId } from '../game/tutorial';
import type { SpriteAtlas } from './sprites';

// Unwrapped hue stops: Cyan (185) -> Lime (135) -> Gold (45) -> Magenta (320 = -40) -> Crimson (358 = -2)
const BRICK_HUE_STOPS = [185, 135, 45, -40, -2] as const;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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
      return Number.isFinite(tile.hue) ? tile.hue : 142;
    case 'splitter':
      return Number.isFinite(tile.hue) ? tile.hue : 186;
    case 'laser_h':
    case 'laser_v':
    case 'laser_cross':
      return Number.isFinite(tile.hue) ? tile.hue : 272;
    case 'bomb':
      return Number.isFinite(tile.hue) ? tile.hue : 16;
    case 'bumper':
      return Number.isFinite(tile.hue) ? tile.hue : 192;
    case 'boss_core':
      return Number.isFinite(tile.hue) ? tile.hue : 330;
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

function drawBloomGlow(
  ctx: CanvasRenderingContext2D,
  atlas: SpriteAtlas | null | undefined,
  hue: number,
  radius: number,
  alpha: number,
): void {
  const sprite = atlas?.getBloomSprite(hue);
  if (sprite) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, -radius, -radius, radius * 2, radius * 2);
    ctx.restore();
    return;
  }
  const grad = ctx.createRadialGradient(0, 0, radius * 0.08, 0, 0, radius);
  grad.addColorStop(0, `hsla(${hue}, 100%, 70%, ${(alpha * 0.55).toFixed(3)})`);
  grad.addColorStop(0.55, `hsla(${hue}, 100%, 56%, ${(alpha * 0.18).toFixed(3)})`);
  grad.addColorStop(1, `hsla(${hue}, 100%, 50%, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawCenteredHp(
  ctx: CanvasRenderingContext2D,
  hp: number,
  x: number,
  y: number,
  hue: number,
  fontSize: number,
): void {
  const label = formatHp(hp);
  const adjustedSize = label.length >= 4 ? Math.max(9.5, fontSize - 2) : fontSize;
  ctx.font = `800 ${adjustedSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Crisp dark cyber emboss outline
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(4, 6, 16, 0.88)';
  ctx.strokeText(label, x, y + 0.5);

  ctx.fillStyle = `hsla(${hue}, 100%, 95%, 0.98)`;
  ctx.fillText(label, x, y);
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
  atlas?: SpriteAtlas | null,
): void {
  const hpRatio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);

  // 1. Subtle neon ambient bloom behind tile
  drawBloomGlow(ctx, atlas, hue, Math.max(w, h) * 0.78, tile.isElite ? 0.52 : 0.32);

  // 2. Outer cyber-beveled hull
  const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  grad.addColorStop(0, `hsla(${hue}, 82%, 26%, 0.96)`);
  grad.addColorStop(0.45, `hsla(${hue}, 76%, 11%, 0.96)`);
  grad.addColorStop(1, `hsla(${(hue + 18) % 360}, 86%, 20%, 0.96)`);

  traceChamferRect(ctx, -hw, -hh, w, h, 6);
  ctx.fillStyle = grad;
  ctx.fill();

  // 3. Inner crystalline chamber & diagonal holographic sheen
  ctx.save();
  ctx.clip();

  // Deep radial core glow
  const innerCore = ctx.createRadialGradient(0, -hh * 0.2, 1, 0, 0, hw * 1.15);
  innerCore.addColorStop(0, `hsla(${hue}, 100%, 72%, 0.24)`);
  innerCore.addColorStop(0.65, `hsla(${hue}, 95%, 52%, 0.06)`);
  innerCore.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = innerCore;
  ctx.fillRect(-hw, -hh, w, h);

  // Sweeping diagonal glass highlight band
  const sheenGrad = ctx.createLinearGradient(-hw, -hh, hw * 0.65, hh * 0.45);
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
  sheenGrad.addColorStop(0.35, `hsla(${hue}, 100%, 88%, 0.14)`);
  sheenGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh);
  ctx.lineTo(hw * 0.75, -hh);
  ctx.lineTo(-hw * 0.1, hh * 0.2);
  ctx.lineTo(-hw, hh * 0.2);
  ctx.closePath();
  ctx.fill();

  // Etched tech corner accents
  ctx.strokeStyle = `hsla(${hue}, 100%, 82%, 0.34)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-hw + 4, -hh + 10);
  ctx.lineTo(-hw + 4, -hh + 4);
  ctx.lineTo(-hw + 10, -hh + 4);
  ctx.moveTo(hw - 10, hh - 4);
  ctx.lineTo(hw - 4, hh - 4);
  ctx.lineTo(hw - 4, hh - 10);
  ctx.stroke();

  // Glowing molten fracture veins when damaged
  if (hpRatio < 0.68 && tile.maxHp > 2) {
    const crackPulse = 0.65 + 0.35 * Math.sin(time * 9 + tile.id);
    ctx.strokeStyle = `hsla(${hue}, 100%, 86%, ${(0.58 * crackPulse).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-hw + 3, -hh + 7);
    ctx.lineTo(-5, -2);
    ctx.lineTo(2, 5);
    ctx.lineTo(8, 2);
    if (hpRatio < 0.35) {
      ctx.moveTo(hw - 4, -hh + 8);
      ctx.lineTo(4, -3);
      ctx.lineTo(-6, hh - 6);
      ctx.moveTo(-5, -2);
      ctx.lineTo(-hw + 7, hh - 8);
    }
    ctx.stroke();
  }

  // Micro HP energy strip along bottom rim when partially damaged
  if (hpRatio < 0.99 && tile.maxHp > 1) {
    const barW = (w - 10) * hpRatio;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(-hw + 5, hh - 4.5, w - 10, 2.5);
    ctx.fillStyle = `hsl(${hue}, 100%, 72%)`;
    ctx.fillRect(-hw + 5, hh - 4.5, Math.max(2, barW), 2.5);
  }
  ctx.restore();

  // 4. Layered neon rim (soft halo + vivid border + white specular top edge)
  traceChamferRect(ctx, -hw, -hh, w, h, 6);
  ctx.strokeStyle = `hsla(${hue}, 100%, 62%, 0.34)`;
  ctx.lineWidth = 4.2;
  ctx.stroke();

  ctx.strokeStyle = `hsl(${hue}, 100%, 68%)`;
  ctx.lineWidth = 1.85;
  ctx.stroke();

  // Crisp top specular highlight edge
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-hw + 6, -hh + 0.8);
  ctx.lineTo(hw - 6, -hh + 0.8);
  ctx.stroke();

  if (flash > 0.01) {
    traceChamferRect(ctx, -hw, -hh, w, h, 6);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  drawCenteredHp(ctx, tile.hp, 0, 0.5, hue, w >= 60 ? 15 : 13);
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
  atlas?: SpriteAtlas | null,
): void {
  drawBloomGlow(ctx, atlas, hue, Math.max(w, h) * 0.68, 0.34);

  ctx.lineJoin = 'round';
  const cxOff = kind === 'tri_tl' || kind === 'tri_bl' ? -w / 6 : w / 6;
  const cyOff = kind === 'tri_tl' || kind === 'tri_tr' ? -h / 6 : h / 6;

  // Holographic faceted prism gradient
  const prismGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  prismGrad.addColorStop(0, `hsla(${hue}, 90%, 28%, 0.95)`);
  prismGrad.addColorStop(0.5, `hsla(${(hue + 24) % 360}, 82%, 14%, 0.95)`);
  prismGrad.addColorStop(1, `hsla(${(hue + 48) % 360}, 95%, 24%, 0.95)`);

  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.fillStyle = prismGrad;
  ctx.fill();

  // Inner prism refraction facet
  ctx.save();
  ctx.translate(cxOff, cyOff);
  ctx.scale(0.64, 0.64);
  ctx.translate(-cxOff, -cyOff);
  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.fillStyle = `hsla(${hue}, 100%, 76%, 0.14)`;
  ctx.fill();
  ctx.strokeStyle = `hsla(${hue}, 100%, 86%, 0.42)`;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // Outer neon glow rim
  traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
  ctx.strokeStyle = `hsla(${hue}, 100%, 62%, 0.34)`;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.strokeStyle = `hsl(${hue}, 100%, 68%)`;
  ctx.lineWidth = 1.9;
  ctx.stroke();

  // Gleaming mirror-blade along the 45-degree hypotenuse so bounce angle is unmistakable!
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (kind === 'tri_tl') {
    ctx.moveTo(hw - 1, -hh + 1);
    ctx.lineTo(-hw + 1, hh - 1);
  } else if (kind === 'tri_tr') {
    ctx.moveTo(-hw + 1, -hh + 1);
    ctx.lineTo(hw - 1, hh - 1);
  } else if (kind === 'tri_bl') {
    ctx.moveTo(-hw + 1, -hh + 1);
    ctx.lineTo(hw - 1, hh - 1);
  } else {
    ctx.moveTo(-hw + 1, hh - 1);
    ctx.lineTo(hw - 1, -hh + 1);
  }
  ctx.strokeStyle = `hsla(${(hue + 30) % 360}, 100%, 82%, 0.65)`;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();

  if (flash > 0.01) {
    traceTriangleLocal(ctx, kind, -hw, -hh, hw, hh);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  drawCenteredHp(ctx, tile.hp, cxOff, cyOff + 0.5, hue, 11);
}

function drawAddBallTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const pulse = 1 + 0.1 * Math.sin(time * 5.2 + tile.id);
  const rot = time * 2.4 + tile.id;

  drawBloomGlow(ctx, atlas, hue, 26 * pulse, 0.52);

  // Twin tilted holographic electron rings
  ctx.save();
  ctx.rotate(rot);
  ctx.strokeStyle = `hsla(${hue}, 100%, 74%, 0.55)`;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16.5 * pulse, 7.5 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(Math.PI * 0.5);
  ctx.strokeStyle = `hsla(${(hue + 28) % 360}, 100%, 78%, 0.42)`;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16.5 * pulse, 7.5 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 3D glossy emerald energy capsule sphere
  const sphereGrad = ctx.createRadialGradient(-4, -4, 1.5, 0, 0, 12.5);
  sphereGrad.addColorStop(0, '#ffffff');
  sphereGrad.addColorStop(0.28, `hsla(${hue}, 100%, 76%, 0.96)`);
  sphereGrad.addColorStop(0.75, `hsla(${hue}, 92%, 30%, 0.95)`);
  sphereGrad.addColorStop(1, `hsla(${hue}, 95%, 14%, 0.95)`);

  ctx.beginPath();
  ctx.arc(0, 0, 12.2, 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();
  ctx.strokeStyle = `hsl(${hue}, 100%, 76%)`;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  if (flash > 0.01) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  ctx.font = '900 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = 'rgba(2, 22, 12, 0.9)';
  const txt = `+${Math.max(1, tile.value || 1)}`;
  ctx.strokeText(txt, 0, 0.8);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(txt, 0, 0.5);
}

function drawSplitterTile(
  ctx: CanvasRenderingContext2D,
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const rot = time * 2.1;

  drawBloomGlow(ctx, atlas, hue, 28, 0.56);

  // Outer counter-rotating holographic rune ring
  ctx.save();
  ctx.rotate(-rot * 0.8);
  ctx.beginPath();
  ctx.setLineDash([7, 5]);
  ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
  ctx.strokeStyle = `hsla(${(hue + 40) % 360}, 100%, 76%, 0.65)`;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Dark crystal backing disc
  ctx.beginPath();
  ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
  ctx.fillStyle = `hsla(${hue}, 88%, 12%, 0.86)`;
  ctx.fill();

  // Spinning prismatic 4-point crystal star
  ctx.save();
  ctx.rotate(rot);
  const starGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, 15.5);
  starGrad.addColorStop(0, '#ffffff');
  starGrad.addColorStop(0.35, `hsla(${hue}, 100%, 78%, 0.92)`);
  starGrad.addColorStop(0.8, `hsla(${(hue + 85) % 360}, 100%, 66%, 0.65)`);
  starGrad.addColorStop(1, `hsla(${hue}, 100%, 55%, 0.25)`);

  ctx.beginPath();
  const outer = 15.5;
  const inner = 4.8;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? outer : inner;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = starGrad;
  ctx.fill();
  ctx.strokeStyle = '#d9fcff';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Orbiting mini split-orbs at opposite tips
  for (let s = 0; s < 2; s++) {
    const a = s * Math.PI + Math.PI * 0.25;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 12.5, Math.sin(a) * 12.5, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = s === 0 ? '#7bf6ff' : '#ff82e6';
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.8).toFixed(3)})`;
    ctx.fill();
  }
}

function drawLaserTile(
  ctx: CanvasRenderingContext2D,
  kind: 'laser_h' | 'laser_v' | 'laser_cross',
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const pulse = 0.72 + 0.28 * Math.sin(time * 8.2);

  drawBloomGlow(ctx, atlas, hue, 28, 0.54);

  // Octagonal emitter casing
  traceChamferRect(ctx, -14.5, -14.5, 29, 29, 7);
  const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
  bg.addColorStop(0, `hsla(${hue}, 95%, 30%, 0.92)`);
  bg.addColorStop(1, `hsla(${hue}, 82%, 11%, 0.94)`);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = `hsla(${hue}, 100%, 72%, 0.85)`;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  const drawAxis = (horizontal: boolean) => {
    ctx.save();
    if (!horizontal) ctx.rotate(Math.PI * 0.5);

    // Outer plasma beam glow
    ctx.lineCap = 'round';
    ctx.strokeStyle = `hsla(${hue}, 100%, 68%, ${(0.55 * pulse).toFixed(3)})`;
    ctx.lineWidth = 7.2;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(16, 0);
    ctx.stroke();

    // Inner white-hot collimated beam
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-15.5, 0);
    ctx.lineTo(15.5, 0);
    ctx.stroke();

    // Emitter arrowheads at both ends
    ctx.fillStyle = '#f3d4ff';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 18, 0);
      ctx.lineTo(dir * 12.5, -3.5);
      ctx.lineTo(dir * 12.5, 3.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  if (kind === 'laser_h' || kind === 'laser_cross') drawAxis(true);
  if (kind === 'laser_v' || kind === 'laser_cross') drawAxis(false);

  // Central containment lens
  ctx.beginPath();
  ctx.arc(0, 0, 5.6, 0, Math.PI * 2);
  ctx.fillStyle = `hsl(${hue}, 100%, 76%)`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  if (flash > 0.01) {
    traceChamferRect(ctx, -15, -15, 30, 30, 7);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.82).toFixed(3)})`;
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
  atlas?: SpriteAtlas | null,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 8.5 + tile.id);

  drawBloomGlow(ctx, atlas, 15, Math.max(w, h) * 0.92, 0.58 + pulse * 0.22);

  // Chamfered armored bomb casing
  traceChamferRect(ctx, -hw, -hh, w, h, 8);
  const bg = ctx.createRadialGradient(0, 0, 3, 0, 0, hw * 1.2);
  bg.addColorStop(0, 'rgba(95, 24, 12, 0.98)');
  bg.addColorStop(0.65, 'rgba(38, 9, 10, 0.98)');
  bg.addColorStop(1, 'rgba(22, 5, 8, 0.98)');
  ctx.fillStyle = bg;
  ctx.fill();

  // Clipped diagonal tactical hazard stripes at top & bottom bars
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 194, 48, 0.28)';
  for (let sx = -w; sx < w; sx += 9) {
    ctx.beginPath();
    ctx.moveTo(sx, -hh);
    ctx.lineTo(sx + 4.5, -hh);
    ctx.lineTo(sx + 1, -hh + 6);
    ctx.lineTo(sx - 3.5, -hh + 6);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(sx, hh - 6);
    ctx.lineTo(sx + 4.5, hh - 6);
    ctx.lineTo(sx + 1, hh);
    ctx.lineTo(sx - 3.5, hh);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Pulsing molten fusion plasma core
  const coreR = 11.5 + pulse * 2.2;
  const coreGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, coreR);
  coreGrad.addColorStop(0, 'rgba(255, 250, 210, 0.92)');
  coreGrad.addColorStop(0.38, 'rgba(255, 138, 30, 0.72)');
  coreGrad.addColorStop(0.8, 'rgba(255, 42, 24, 0.36)');
  coreGrad.addColorStop(1, 'rgba(255, 30, 10, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fill();

  // Rotating segmented containment ring
  ctx.save();
  ctx.rotate(time * 2.4 + tile.id);
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, 13.5 + pulse * 1.4, 0, Math.PI * 2);
  ctx.strokeStyle = `hsla(38, 100%, 66%, ${(0.55 + pulse * 0.4).toFixed(3)})`;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Outer glowing blast border
  traceChamferRect(ctx, -hw, -hh, w, h, 8);
  ctx.strokeStyle = `hsla(${hue}, 100%, 58%, 0.38)`;
  ctx.lineWidth = 4.6;
  ctx.stroke();
  ctx.strokeStyle = `hsl(${hue}, 100%, 64%)`;
  ctx.lineWidth = 2.1;
  ctx.stroke();

  if (flash > 0.01) {
    traceChamferRect(ctx, -hw, -hh, w, h, 8);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.88).toFixed(3)})`;
    ctx.fill();
  }

  drawCenteredHp(ctx, tile.hp, 0, 0.5, 42, 13);
}

function drawBumperTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const r = CELL_SIZE * 0.35;
  const pulse = 1 + 0.08 * Math.sin(time * 6.4 + tile.id);
  const rot = time * 1.6 + tile.id;

  drawBloomGlow(ctx, atlas, hue, r * 2.2, 0.56);

  // Outer shockwave halo ring
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.2 * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = `hsla(${hue}, 100%, 72%, 0.45)`;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 3D glossy cyber-pinball mushroom dome
  const domeGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.35, 1.5, 0, 0, r);
  domeGrad.addColorStop(0, '#ffffff');
  domeGrad.addColorStop(0.26, `hsla(${hue}, 100%, 78%, 0.96)`);
  domeGrad.addColorStop(0.62, `hsla(${(hue + 28) % 360}, 92%, 34%, 0.96)`);
  domeGrad.addColorStop(1, `hsla(${hue}, 88%, 14%, 0.98)`);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = domeGrad;
  ctx.fill();
  ctx.strokeStyle = `hsl(${hue}, 100%, 72%)`;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Rotating 4-stud Tesla electric collar
  ctx.save();
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fff5a8';
    ctx.fill();
  }
  ctx.restore();

  // Incandescent center core
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.88).toFixed(3)})`;
    ctx.fill();
  }
}

function drawBlackHoleTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const r = CELL_SIZE * 0.37;
  const rot = time * 3.2 + tile.id;

  // Gravitational lensing outer violet-magenta aura
  drawBloomGlow(ctx, atlas, 275, r * 2.4, 0.68);

  // Back accretion swirl rings (tilted elliptical interstellar vortex)
  ctx.save();
  ctx.rotate(rot * 0.35);
  ctx.strokeStyle = 'rgba(186, 85, 255, 0.45)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.24, r * 0.54, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Rapidly swirling dual plasma accretion arcs
  ctx.save();
  ctx.rotate(rot);
  for (let k = 0; k < 3; k++) {
    const a0 = (k * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, a0, a0 + Math.PI * 0.48);
    ctx.strokeStyle = k === 0 ? 'rgba(255, 160, 255, 0.92)' : 'rgba(178, 102, 255, 0.82)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Pitch-black event horizon core + hot white-violet photon ring
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
  ctx.fillStyle = '#030108';
  ctx.fill();

  ctx.strokeStyle = 'rgba(232, 165, 255, 0.95)';
  ctx.lineWidth = 2.1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.68, -Math.PI * 0.65, -Math.PI * 0.1);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(220, 165, 255, ${(flash * 0.68).toFixed(3)})`;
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
  atlas?: SpriteAtlas | null,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
  const urgent = bossTurnsLeft !== null && bossTurnsLeft <= 2;
  const enraged = !!tile.bossPhaseTriggered;
  const activeHue = urgent || enraged ? 350 : hue;

  // Massive radiant boss aura
  drawBloomGlow(ctx, atlas, activeHue, hw * 1.95, 0.62 + pulse * 0.2);

  // Outer counter-rotating targeting HUD ring & inner reactor gear ring
  ctx.save();
  ctx.rotate(time * (urgent ? 1.9 : 0.8));
  ctx.setLineDash([14, 9]);
  ctx.beginPath();
  ctx.arc(0, 0, hw * 1.12, 0, Math.PI * 2);
  ctx.strokeStyle = urgent
    ? `rgba(255, 58, 92, ${(0.62 + pulse * 0.35).toFixed(3)})`
    : `hsla(${activeHue}, 100%, 68%, ${(0.34 + pulse * 0.28).toFixed(3)})`;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  ctx.save();
  ctx.rotate(-time * (enraged ? 1.5 : 0.55));
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.arc(0, 0, hw * 1.02, a - 0.26, a + 0.26);
    ctx.strokeStyle = `hsla(45, 100%, 68%, ${(0.45 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.restore();

  // Armored beveled Boss chassis
  const bodyGrad = ctx.createRadialGradient(0, -10, 6, 0, 0, hw * 1.28);
  bodyGrad.addColorStop(0, `hsla(${activeHue}, 90%, 28%, 0.98)`);
  bodyGrad.addColorStop(0.55, `hsla(${activeHue}, 82%, 12%, 0.98)`);
  bodyGrad.addColorStop(1, 'rgba(12, 4, 18, 0.99)');

  traceChamferRect(ctx, -hw, -hh, w, h, 13);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Subtle holographic top sheen & armored side vents
  ctx.save();
  ctx.clip();
  const topSheen = ctx.createLinearGradient(0, -hh, 0, -hh + h * 0.38);
  topSheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  topSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topSheen;
  ctx.fillRect(-hw, -hh, w, h * 0.38);

  // Side reactor vents
  ctx.fillStyle = `hsla(${activeHue}, 100%, 66%, ${(0.45 + pulse * 0.35).toFixed(3)})`;
  for (let v = 0; v < 3; v++) {
    const vy = -8 + v * 9;
    ctx.fillRect(-hw + 3, vy, 3.5, 5);
    ctx.fillRect(hw - 6.5, vy, 3.5, 5);
  }
  ctx.restore();

  // Layered neon armor rim
  traceChamferRect(ctx, -hw, -hh, w, h, 13);
  ctx.strokeStyle = urgent
    ? 'rgba(255, 52, 92, 0.45)'
    : `hsla(${activeHue}, 100%, 64%, 0.38)`;
  ctx.lineWidth = 5.4;
  ctx.stroke();
  ctx.strokeStyle = urgent ? '#ff4670' : `hsl(${activeHue}, 100%, 68%)`;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  traceChamferRect(ctx, -hw + 4.5, -hh + 4.5, w - 9, h - 9, 9);
  ctx.strokeStyle = `hsla(45, 100%, 70%, ${(0.4 + pulse * 0.35).toFixed(3)})`;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Boss Name tag
  if (tile.bossName) {
    ctx.font = '800 9.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = enraged ? '#ff9cb5' : '#ffe8a3';
    ctx.fillText(enraged ? `⚡ ${tile.bossName}` : tile.bossName, 0, -hh + 10);
  }

  // Dual-layer fighting-game HP bar with 50% phase tick marker
  const barW = w - 20;
  const barH = 6.5;
  const barX = -barW * 0.5;
  const barY = -hh + 18;
  const ratio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);
  const displayRatio = clamp((tile.displayHp ?? tile.hp) / Math.max(1, tile.maxHp), ratio, 1);

  traceRoundedRect(ctx, barX, barY, barW, barH, 3);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fill();

  if (displayRatio > ratio) {
    traceRoundedRect(ctx, barX, barY, Math.max(4, barW * displayRatio), barH, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.fill();
  }

  if (ratio > 0) {
    const hpGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    if (ratio > 0.5) {
      hpGrad.addColorStop(0, '#ff2e84');
      hpGrad.addColorStop(1, '#ff73b8');
    } else if (ratio > 0.25) {
      hpGrad.addColorStop(0, '#ff6a1a');
      hpGrad.addColorStop(1, '#ffc43d');
    } else {
      hpGrad.addColorStop(0, '#ff2442');
      hpGrad.addColorStop(1, '#ffe45e');
    }
    traceRoundedRect(ctx, barX, barY, Math.max(4, barW * ratio), barH, 3);
    ctx.fillStyle = hpGrad;
    ctx.fill();
  }

  // 50% Phase Shift notch on HP bar
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(-0.7, barY - 1, 1.4, barH + 2);

  // Archetype holographic crest
  const arch = tile.bossArchetype ?? 'aegis';
  ctx.save();
  ctx.translate(0, -1);
  if (arch === 'overmind') {
    const scanX = Math.sin(time * 3.4) * 2.5;
    ctx.fillStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-11, -3, 7, 4.2, 0.14, 0, Math.PI * 2);
    ctx.ellipse(11, -3, 7, 4.2, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6cf7ff';
    ctx.beginPath();
    ctx.ellipse(-11 + scanX * 0.4, -3, 4.6, 2.5, 0.14, 0, Math.PI * 2);
    ctx.ellipse(11 + scanX * 0.4, -3, 4.6, 2.5, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(186, 128, 255, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -3, 19, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (arch === 'sovereign') {
    ctx.beginPath();
    ctx.moveTo(-17, 1);
    ctx.lineTo(-20, -13);
    ctx.lineTo(-9, -6);
    ctx.lineTo(0, -18);
    ctx.lineTo(9, -6);
    ctx.lineTo(20, -13);
    ctx.lineTo(17, 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 64, 120, 0.42)';
    ctx.fill();
    ctx.strokeStyle = '#ffd954';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    // Hexagonal Aegis / Titan Reactor Emblem
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 - Math.PI / 6;
      const px = Math.cos(a) * 13;
      const py = Math.sin(a) * 13 - 2;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 212, 74, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#ffd954';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -2, 4.2 + pulse * 1.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fff5b8';
    ctx.fill();
  }
  ctx.restore();

  if (flash > 0.01) {
    traceChamferRect(ctx, -hw, -hh, w, h, 13);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  drawCenteredHp(ctx, tile.hp, 0, 17, 45, 17);

  if (bossTurnsLeft !== null) {
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = urgent ? '#ff6486' : '#ffd558';
    ctx.fillText(`⏱ ${bossTurnsLeft}回合`, 0, hh - 9.5);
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
  // 1. Energy Shield holographic hexagonal barrier & diamond charge pips
  if ((tile.shieldHp ?? 0) > 0) {
    const shimmer = 0.72 + 0.28 * Math.sin(time * 7 + tile.id);
    traceChamferRect(ctx, -hw - 2.2, -hh - 2.2, w + 4.4, h + 4.4, 7.5);
    ctx.fillStyle = `rgba(0, 240, 255, ${(0.11 * shimmer).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(0, 240, 255, ${(0.35 * shimmer).toFixed(3)})`;
    ctx.lineWidth = 4.4;
    ctx.stroke();
    ctx.strokeStyle = `rgba(115, 248, 255, ${(0.95 * shimmer).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle hex grid lines across top-right shield corner
    ctx.strokeStyle = 'rgba(130, 250, 255, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hw - 12, -hh + 1);
    ctx.lineTo(hw - 1, -hh + 12);
    ctx.moveTo(-hw + 1, hh - 12);
    ctx.lineTo(-hw + 12, hh - 1);
    ctx.stroke();

    const pips = Math.min(3, tile.shieldHp ?? 1);
    for (let i = 0; i < pips; i++) {
      const px = hw - 6.5 - i * 7.5;
      const py = -hh + 6.5;
      ctx.beginPath();
      ctx.moveTo(px, py - 3.2);
      ctx.lineTo(px + 2.8, py);
      ctx.lineTo(px, py + 3.2);
      ctx.lineTo(px - 2.8, py);
      ctx.closePath();
      ctx.fillStyle = '#c4fdff';
      ctx.fill();
      ctx.strokeStyle = '#00d8ff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // 2. Regen Crystal bio-cross badge & floating vitality spores
  if ((tile.regenRate ?? 0) > 0) {
    const pulse = 0.65 + 0.35 * Math.sin(time * 5.8 + tile.id);
    const gx = -hw + 8;
    const gy = -hh + 8;
    const color = tile.corroded ? '#c46bff' : '#39ff9c';

    ctx.beginPath();
    ctx.arc(gx, gy, 5.8, 0, Math.PI * 2);
    ctx.fillStyle = tile.corroded ? 'rgba(65, 16, 96, 0.85)' : 'rgba(6, 46, 28, 0.88)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx - 3.2, gy);
    ctx.lineTo(gx + 3.2, gy);
    ctx.moveTo(gx, gy - 3.2);
    ctx.lineTo(gx, gy + 3.2);
    ctx.stroke();

    if (!tile.corroded) {
      const rise = ((time * 16 + tile.id * 7) % 14) / 14;
      ctx.fillStyle = `rgba(57, 255, 156, ${((1 - rise) * 0.8 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(hw - 7, hh - 6 - rise * 14, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Blitz 2-step glowing thruster chevrons (▼▼) or Cryo Frozen crystal frost
  if (tile.fastStep) {
    if (tile.cryoFrozen) {
      traceChamferRect(ctx, -hw + 1, -hh + 1, w - 2, h - 2, 5);
      ctx.fillStyle = 'rgba(120, 238, 255, 0.28)';
      ctx.fill();
      ctx.strokeStyle = '#a8f8ff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else {
      const shift = Math.sin(time * 11 + tile.id) * 1.4;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255, 184, 48, 0.42)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-6, hh - 10 + shift);
      ctx.lineTo(0, hh - 5 + shift);
      ctx.lineTo(6, hh - 10 + shift);
      ctx.moveTo(-6, hh - 15 + shift);
      ctx.lineTo(0, hh - 10 + shift);
      ctx.lineTo(6, hh - 15 + shift);
      ctx.stroke();

      ctx.strokeStyle = '#ffd454';
      ctx.lineWidth = 1.9;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Corrosion aura
  if (tile.corroded) {
    ctx.beginPath();
    ctx.arc(-hw + 7.5, hh - 7.5, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#d380ff';
    ctx.fill();
  }

  // 5. Plasma Burn flickering incandescent flame tongues
  if ((tile.burnStacks ?? 0) > 0) {
    const flicker = 0.65 + 0.35 * Math.sin(time * 18 + tile.id);
    const count = Math.min(3, tile.burnStacks ?? 1);
    for (let b = 0; b < count; b++) {
      const bx = -hw + 9 + b * 9;
      const by = -hh + 2;
      ctx.fillStyle = `rgba(255, 118, 24, ${(0.85 * flicker).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(bx - 3.6, by + 2.5);
      ctx.lineTo(bx, by - 6.5 - flicker * 2.4);
      ctx.lineTo(bx + 3.6, by + 2.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `rgba(255, 240, 160, ${(0.9 * flicker).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(bx - 1.6, by + 1.5);
      ctx.lineTo(bx, by - 3 - flicker);
      ctx.lineTo(bx + 1.6, by + 1.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 6. Armor Broken golden breach brackets
  if (tile.armorBroken) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 9.5);
    ctx.strokeStyle = `rgba(255, 214, 72, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 1.8;
    traceChamferRect(ctx, -hw - 1.5, -hh - 1.5, w + 3, h + 3, 6.5);
    ctx.stroke();
  }
}

/**
 * Shared high-art tile renderer used identically on both the live battlefield
 * and the First-Encounter Tutorial / Object Codex Retina thumbnails.
 */
export function drawTileArtwork(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  w: number,
  h: number,
  time: number,
  bossTurnsLeft: number | null,
  atlas?: SpriteAtlas | null,
): void {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hue = computeBrickHue(tile);
  const flash = clamp(tile.hitFlash, 0, 1);

  if (tile.kind === 'square') {
    drawSquareTile(ctx, tile, hw, hh, w, h, hue, flash, time, atlas);
  } else if (isTriangleKind(tile.kind)) {
    drawTriangleTile(ctx, tile, tile.kind, hw, hh, w, h, hue, flash, atlas);
  } else if (tile.kind === 'add_ball') {
    drawAddBallTile(ctx, tile, hue, flash, time, atlas);
  } else if (tile.kind === 'splitter') {
    drawSplitterTile(ctx, hue, flash, time, atlas);
  } else if (
    tile.kind === 'laser_h' ||
    tile.kind === 'laser_v' ||
    tile.kind === 'laser_cross'
  ) {
    drawLaserTile(ctx, tile.kind, hue, flash, time, atlas);
  } else if (tile.kind === 'bomb') {
    drawBombTile(ctx, tile, hw, hh, w, h, hue, flash, time, atlas);
  } else if (tile.kind === 'bumper') {
    drawBumperTile(ctx, tile, hue, flash, time, atlas);
  } else if (tile.kind === 'black_hole') {
    drawBlackHoleTile(ctx, tile, flash, time, atlas);
  } else if (tile.kind === 'boss_core') {
    drawBossCoreTile(ctx, tile, hw, hh, w, h, hue, flash, bossTurnsLeft, time, atlas);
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
    hue: 185,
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
        hue: 332,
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
        hue: 278,
      };
    case 'bomb':
      return {
        ...base,
        kind: 'bomb',
        hp: 15,
        maxHp: 15,
        hue: 16,
      };
    case 'splitter':
      return {
        ...base,
        kind: 'splitter',
        hp: 1,
        maxHp: 1,
        hue: 186,
      };
    case 'laser':
      return {
        ...base,
        kind: 'laser_cross',
        hp: 1,
        maxHp: 1,
        hue: 272,
      };
    case 'bumper':
      return {
        ...base,
        kind: 'bumper',
        hp: 1,
        maxHp: 1,
        hue: 192,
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
        hue: 142,
      };
  }
}

/**
 * Renders a live Retina thumbnail onto a `<canvas>` that is 100% visually identical
 * to the real in-game object on the battlefield.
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
  const cssSize = 54;
  const targetPx = Math.round(cssSize * dpr);
  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssSize, cssSize);

  // Subtle dark cyber swatch background with faint grid
  ctx.fillStyle = '#090d20';
  ctx.fillRect(0, 0, cssSize, cssSize);
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cssSize * 0.5, 0);
  ctx.lineTo(cssSize * 0.5, cssSize);
  ctx.moveTo(0, cssSize * 0.5);
  ctx.lineTo(cssSize, cssSize * 0.5);
  ctx.stroke();

  if (locked) {
    ctx.save();
    ctx.translate(cssSize * 0.5, cssSize * 0.5);
    ctx.strokeStyle = 'rgba(160, 185, 230, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(180, 200, 235, 0.55)';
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
