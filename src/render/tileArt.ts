import { CELL_SIZE, type HeroId, type Tile, type TileKind } from '../game/types';
import { HERO_DEFS } from '../game/meta';
import type { TutorialItemId } from '../game/tutorial';
import { getArtImage, getHeroArtKey, type ArtAssetKey } from './artAssets';
import type { SpriteAtlas } from './sprites';

const INK_OUTLINE = '#0d0f1d';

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
      return 135;
    case 'splitter':
      return 185;
    case 'laser_h':
    case 'laser_v':
    case 'laser_cross':
      return 274;
    case 'bomb':
      return 20;
    case 'bumper':
      return 336;
    case 'boss_core':
      return 338;
    case 'black_hole':
      return 282;
    case 'tri_tl':
    case 'tri_tr':
    case 'tri_bl':
    case 'tri_br':
      return 192;
    default: {
      if (tile.isElite || tile.maxHp > 48) return 336; // Hot Pink Brute
      if (tile.maxHp > 20) return 26; // Vivid Orange Imp
      if (tile.maxHp > 8) return 178; // Turquoise Slime
      return 84; // Acid Lime Slime
    }
  }
}

function pickSquareMonsterAsset(tile: Tile): ArtAssetKey {
  if (tile.isElite || tile.maxHp > 48) return 'mob_brute';
  if (tile.maxHp > 20) return 'mob_slime_orange';
  if (tile.maxHp > 8) return 'mob_slime';
  return 'mob_slime_lime';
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

/**
 * Stamps a smooth, solid organic paint splat silhouette onto the single-color Hero Ink canvas
 * so overlapping splatters merge seamlessly into one unified glowing Splatoon turf puddle!
 */
export function drawInkSplat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  hue: number,
  seed: number,
  alpha = 1.0,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = `hsl(${hue}, 100%, 54%)`;

  ctx.beginPath();
  const lobes = 8;
  for (let i = 0; i <= lobes * 2; i++) {
    const t = i / (lobes * 2);
    const angle = t * Math.PI * 2;
    const isPeak = i % 2 === 0;
    const jitter = hash01(seed * 19.3 + i * 7.1);
    const r = isPeak
      ? radius * (0.82 + jitter * 0.42)
      : radius * (0.62 + jitter * 0.2);
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      const prevAngle = ((i - 1) / (lobes * 2)) * Math.PI * 2;
      const midAngle = (prevAngle + angle) * 0.5;
      const ctrlR = radius * (0.74 + hash01(seed * 31 + i) * 0.24);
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

  // Clean satellite ink droplets
  const drops = 3 + Math.floor(hash01(seed * 13.7) * 3);
  for (let d = 0; d < drops; d++) {
    const a = hash01(seed * 41.2 + d * 17.3) * Math.PI * 2;
    const dist = radius * (1.16 + hash01(seed * 59.1 + d * 23.7) * 0.55);
    const dr = radius * (0.1 + hash01(seed * 73.4 + d * 11.9) * 0.14);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
  grad.addColorStop(0.55, `hsla(${hue}, 100%, 56%, ${(alpha * 0.16).toFixed(3)})`);
  grad.addColorStop(1, `hsla(${hue}, 100%, 50%, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawHpPill(
  ctx: CanvasRenderingContext2D,
  hp: number,
  x: number,
  y: number,
  hue: number,
  fontSize = 11,
): void {
  const label = formatHp(hp);
  const size = label.length >= 4 ? Math.max(9, fontSize - 1.5) : fontSize;
  ctx.save();
  ctx.font = `900 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const tw = ctx.measureText(label).width;
  const pw = Math.max(20, tw + 9);
  const ph = size + 4.5;

  traceRoundedRect(ctx, x - pw * 0.5, y - ph * 0.5, pw, ph, ph * 0.5);
  ctx.fillStyle = 'rgba(10, 13, 26, 0.92)';
  ctx.fill();
  ctx.strokeStyle = `hsla(${hue}, 100%, 66%, 0.85)`;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, x, y + 0.5);
  ctx.restore();
}

// ==================== ENEMY MONSTERS (Organic Expressive Creatures) ====================

function drawSquareMonsterTile(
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
  const bob = Math.sin(time * 4.2 + tile.id * 1.3) * 1.1;
  const img = getArtImage(pickSquareMonsterAsset(tile));

  // Subtle electric under-glow so monsters pop cleanly off the night concrete court
  drawBloomGlow(ctx, atlas, hue, Math.max(w, h) * 0.72, tile.isElite ? 0.5 : 0.28);

  // Soft contact shadow
  ctx.fillStyle = 'rgba(5, 7, 16, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, hh - 2, hw * 0.78, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (img) {
    const drawSize = Math.min(w, h) * 1.06;
    ctx.drawImage(img, -drawSize * 0.5, -drawSize * 0.52 + bob, drawSize, drawSize);
  } else {
    // Clean fallback while image loads
    traceRoundedRect(ctx, -hw + 2, -hh + 2, w - 4, h - 4, 10);
    ctx.fillStyle = `hsl(${hue}, 96%, 52%)`;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Hit flash silhouette pulse
  if (flash > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.65).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, bob, Math.min(hw, hh) * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Clean HP pill tucked at the lower edge so the monster's cute-fierce face is 100% unobstructed!
  drawHpPill(ctx, tile.hp, 0, hh - 5.5, hue, 10.5);
}

function drawTriangleMonsterTile(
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
  drawBloomGlow(ctx, atlas, hue, Math.max(w, h) * 0.66, 0.3);
  const img = getArtImage('mob_shark');

  ctx.save();
  if (kind === 'tri_tr') {
    ctx.scale(-1, 1);
  } else if (kind === 'tri_bl') {
    ctx.scale(1, -1);
  } else if (kind === 'tri_br') {
    ctx.scale(-1, -1);
  }

  if (img) {
    ctx.drawImage(img, -hw - 1, -hh - 1, w + 2, h + 2);
  } else {
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
    ctx.fillStyle = `hsl(${hue}, 95%, 52%)`;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  if (flash > 0.02) {
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.7).toFixed(3)})`;
    ctx.fill();
  }
  ctx.restore();

  const cxOff = kind === 'tri_tl' || kind === 'tri_bl' ? -w * 0.2 : w * 0.2;
  const cyOff = kind === 'tri_tl' || kind === 'tri_tr' ? -h * 0.14 : h * 0.16;
  drawHpPill(ctx, tile.hp, cxOff, cyOff, hue, 9.5);
}

function drawBossMonsterTile(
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
  const pulse = 0.5 + 0.5 * Math.sin(time * 5.6);
  const urgent = bossTurnsLeft !== null && bossTurnsLeft <= 2;
  const enraged = !!tile.bossPhaseTriggered;
  const activeHue = urgent || enraged ? 350 : hue;

  // Massive electric Splatfest boss reactor aura
  drawBloomGlow(ctx, atlas, activeHue, hw * 2.0, 0.62 + pulse * 0.22);

  // Rotating electric HUD targeting ring behind the Boss Monster
  ctx.save();
  ctx.rotate(time * (urgent ? 2.0 : 0.85));
  ctx.setLineDash([14, 9]);
  ctx.beginPath();
  ctx.arc(0, 0, hw * 1.12, 0, Math.PI * 2);
  ctx.strokeStyle = urgent
    ? `rgba(255, 48, 92, ${(0.72 + pulse * 0.28).toFixed(3)})`
    : `hsla(${activeHue}, 100%, 66%, ${(0.45 + pulse * 0.3).toFixed(3)})`;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Boss Mech-King illustrated sprite
  const img = getArtImage('mob_boss');
  const bob = Math.sin(time * 4.5) * 1.6;
  if (img) {
    ctx.drawImage(img, -hw - 4, -hh - 2 + bob, w + 8, h + 6);
  } else {
    traceChamferRect(ctx, -hw, -hh, w, h, 14);
    ctx.fillStyle = `hsl(${activeHue}, 92%, 44%)`;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Enraged crimson lightning rim below 50% HP
  if (enraged) {
    ctx.save();
    ctx.strokeStyle = `rgba(255, 58, 92, ${(0.6 + pulse * 0.4).toFixed(3)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, bob, hw * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (flash > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.65).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, bob, hw * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Top Boss Nameplate Sticker + Dual-Layer Fighting-Game HP Bar
  if (tile.bossName) {
    traceRoundedRect(ctx, -34, -hh - 5, 68, 13, 6);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();
    ctx.strokeStyle = enraged ? '#ff3b6b' : '#ffea28';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.font = '900 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = enraged ? '#ff82a4' : '#ffea28';
    ctx.fillText(enraged ? `⚡${tile.bossName}` : tile.bossName, 0, -hh + 1.8);
  }

  const barW = w - 12;
  const barH = 7;
  const barX = -barW * 0.5;
  const barY = -hh + 10;
  const ratio = clamp(tile.hp / Math.max(1, tile.maxHp), 0, 1);
  const displayRatio = clamp((tile.displayHp ?? tile.hp) / Math.max(1, tile.maxHp), ratio, 1);

  traceRoundedRect(ctx, barX, barY, barW, barH, 3.5);
  ctx.fillStyle = 'rgba(10, 12, 24, 0.9)';
  ctx.fill();
  if (displayRatio > ratio) {
    traceRoundedRect(ctx, barX + 1, barY + 1, Math.max(3, (barW - 2) * displayRatio), barH - 2, 2.5);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  if (ratio > 0) {
    traceRoundedRect(ctx, barX + 1, barY + 1, Math.max(3, (barW - 2) * ratio), barH - 2, 2.5);
    ctx.fillStyle = ratio > 0.5 ? '#c4ff17' : ratio > 0.25 ? '#ff9900' : '#ff2455';
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-0.6, barY, 1.2, barH);

  // Bottom HP pill + turn countdown
  drawHpPill(ctx, tile.hp, 0, hh - 13, 45, 12);
  if (bossTurnsLeft !== null) {
    traceRoundedRect(ctx, -26, hh - 2, 52, 13, 6);
    ctx.fillStyle = urgent ? '#ff2455' : INK_OUTLINE;
    ctx.fill();
    ctx.strokeStyle = urgent ? '#ffffff' : '#ffea28';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = '900 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = urgent ? '#ffffff' : '#ffea28';
    ctx.fillText(`⏱ ${bossTurnsLeft}回合`, 0, hh + 4.8);
  }
}

// ==================== TACTICAL GADGETS & HAZARDS (Cyber-Splatoon Hardware — NO Monster Faces!) ====================

function drawAddBallGadget(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const pulse = 1 + 0.1 * Math.sin(time * 5.8 + tile.id);
  const rot = time * 2.6 + tile.id;

  drawBloomGlow(ctx, atlas, hue, 28 * pulse, 0.62);

  // Rotating electric orbit ring (pure pickup readability!)
  ctx.save();
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.setLineDash([7, 5]);
  ctx.arc(0, 0, 16.5 * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(196, 255, 23, 0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Glowing emerald-lime energy capsule orb
  const orbGrad = ctx.createRadialGradient(-4, -4, 1.5, 0, 0, 12.5);
  orbGrad.addColorStop(0, '#ffffff');
  orbGrad.addColorStop(0.32, '#c4ff17');
  orbGrad.addColorStop(0.78, '#28c740');
  orbGrad.addColorStop(1, '#0c4f24');

  ctx.beginPath();
  ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = orbGrad;
  ctx.fill();
  ctx.strokeStyle = '#e8ff9c';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (flash > 0.02) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  ctx.font = '900 12.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK_OUTLINE;
  const txt = `+${Math.max(1, tile.value || 1)}`;
  ctx.strokeText(txt, 0, 0.8);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(txt, 0, 0.5);
}

function drawSplitterGadget(
  ctx: CanvasRenderingContext2D,
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const rot = time * 2.4;

  drawBloomGlow(ctx, atlas, hue, 30, 0.65);

  // Outer counter-rotating holographic tech ring
  ctx.save();
  ctx.rotate(-rot * 0.85);
  ctx.beginPath();
  ctx.setLineDash([8, 5]);
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Dark metallic core socket
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 18, 38, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Spinning 4-blade prismatic splitter crystal
  ctx.save();
  ctx.rotate(rot);
  const starGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, 15.5);
  starGrad.addColorStop(0, '#ffffff');
  starGrad.addColorStop(0.38, '#00f0ff');
  starGrad.addColorStop(0.82, '#ff24a8');
  starGrad.addColorStop(1, 'rgba(0, 240, 255, 0.4)');

  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? 15.8 : 4.8;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = starGrad;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  if (flash > 0.02) {
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }
}

function drawLaserGadget(
  ctx: CanvasRenderingContext2D,
  kind: 'laser_h' | 'laser_v' | 'laser_cross',
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const pulse = 0.72 + 0.28 * Math.sin(time * 8.5);

  drawBloomGlow(ctx, atlas, hue, 30, 0.62);

  // Dark metallic octagonal cyber emitter pad
  traceChamferRect(ctx, -14.5, -14.5, 29, 29, 7);
  ctx.fillStyle = '#14102c';
  ctx.fill();
  ctx.strokeStyle = `hsl(${hue}, 100%, 72%)`;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  const drawBeamAxis = (horizontal: boolean) => {
    ctx.save();
    if (!horizontal) ctx.rotate(Math.PI * 0.5);

    ctx.lineCap = 'round';
    ctx.strokeStyle = `hsla(${hue}, 100%, 66%, ${(0.65 * pulse).toFixed(3)})`;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(16, 0);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-15.5, 0);
    ctx.lineTo(15.5, 0);
    ctx.stroke();

    // High-contrast glowing yellow arrowheads
    ctx.fillStyle = '#ffea28';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 19.5, 0);
      ctx.lineTo(dir * 13, -4);
      ctx.lineTo(dir * 13, 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  if (kind === 'laser_h' || kind === 'laser_cross') drawBeamAxis(true);
  if (kind === 'laser_v' || kind === 'laser_cross') drawBeamAxis(false);

  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#00f0ff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  if (flash > 0.02) {
    traceChamferRect(ctx, -15, -15, 30, 30, 7);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }
}

function drawBombGadget(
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
  const pulse = 0.5 + 0.5 * Math.sin(time * 9 + tile.id);

  drawBloomGlow(ctx, atlas, 15, Math.max(w, h) * 0.96, 0.65 + pulse * 0.25);

  // Industrial dark-steel chamfered Splat-Bomb crate
  traceChamferRect(ctx, -hw, -hh, w, h, 8);
  const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, hw * 1.2);
  bg.addColorStop(0, '#6b180e');
  bg.addColorStop(0.65, '#2a0b10');
  bg.addColorStop(1, '#14060b');
  ctx.fillStyle = bg;
  ctx.fill();

  // Industrial yellow-black caution tape bars top & bottom
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#ffea28';
  ctx.fillRect(-hw, -hh, w, 6);
  ctx.fillRect(-hw, hh - 6, w, 6);
  ctx.fillStyle = INK_OUTLINE;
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

  // Pulsing incandescent plasma fusion core
  const coreR = 12 + pulse * 2.4;
  const coreGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, coreR);
  coreGrad.addColorStop(0, 'rgba(255, 252, 215, 0.95)');
  coreGrad.addColorStop(0.42, 'rgba(255, 132, 24, 0.78)');
  coreGrad.addColorStop(0.85, 'rgba(255, 36, 24, 0.32)');
  coreGrad.addColorStop(1, 'rgba(255, 30, 10, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fill();

  // Rotating electric containment ring
  ctx.save();
  ctx.rotate(time * 2.6 + tile.id);
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, 13.5 + pulse * 1.4, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffea28';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Glowing electric orange rim
  traceChamferRect(ctx, -hw, -hh, w, h, 8);
  ctx.strokeStyle = `hsla(${hue}, 100%, 60%, 0.45)`;
  ctx.lineWidth = 4.6;
  ctx.stroke();
  ctx.strokeStyle = '#ff6a1a';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  if (flash > 0.02) {
    traceChamferRect(ctx, -hw, -hh, w, h, 8);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
    ctx.fill();
  }

  drawHpPill(ctx, tile.hp, 0, 0.5, 28, 11.5);
}

function drawBumperGadget(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hue: number,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const r = CELL_SIZE * 0.37;
  const pulse = 1 + 0.08 * Math.sin(time * 6.5 + tile.id);

  drawBloomGlow(ctx, atlas, 185, r * 2.4, 0.6);

  // Crackling electric cyan pinball shock-ring framing the bouncy puffer bumper!
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.24 * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  const img = getArtImage('mob_bumper');
  if (img) {
    const drawSize = r * 2.35;
    ctx.drawImage(img, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${hue}, 100%, 56%)`;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  if (flash > 0.02) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.82).toFixed(3)})`;
    ctx.fill();
  }
}

function drawBlackHoleHazard(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  flash: number,
  time: number,
  atlas?: SpriteAtlas | null,
): void {
  const r = CELL_SIZE * 0.37;
  const rot = time * 3.4 + tile.id;

  drawBloomGlow(ctx, atlas, 275, r * 2.6, 0.72);

  // Tilted glowing cosmic accretion disk
  ctx.save();
  ctx.rotate(rot * 0.38);
  ctx.strokeStyle = 'rgba(196, 88, 255, 0.6)';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.26, r * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Rapidly swirling violet-magenta plasma arcs
  ctx.save();
  ctx.rotate(rot);
  for (let k = 0; k < 3; k++) {
    const a0 = (k * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, a0, a0 + Math.PI * 0.5);
    ctx.strokeStyle = k === 0 ? '#ff6be6' : '#b26bff';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Pitch-black singularity void + white-hot photon rim
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = '#04010a';
  ctx.fill();
  ctx.strokeStyle = '#e49cff';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.66, -Math.PI * 0.7, -Math.PI * 0.15);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (flash > 0.02) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(225, 165, 255, ${(flash * 0.7).toFixed(3)})`;
    ctx.fill();
  }
}

// ==================== ELITE & STATUS OVERLAYS ====================

function drawTileStatusOverlays(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  hw: number,
  hh: number,
  w: number,
  h: number,
  time: number,
): void {
  // 1. Electric Cyan Big Bubbler Energy Shield
  if ((tile.shieldHp ?? 0) > 0) {
    const shimmer = 0.72 + 0.28 * Math.sin(time * 7.5 + tile.id);
    traceRoundedRect(ctx, -hw - 2.5, -hh - 2.5, w + 5, h + 5, 12);
    ctx.fillStyle = `rgba(0, 240, 255, ${(0.16 * shimmer).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(0, 240, 255, ${(0.42 * shimmer).toFixed(3)})`;
    ctx.lineWidth = 4.6;
    ctx.stroke();
    ctx.strokeStyle = '#7bf8ff';
    ctx.lineWidth = 2;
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
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // 2. Regen Crystal Emerald Bio-Cross (+)
  if ((tile.regenRate ?? 0) > 0) {
    const gx = -hw + 7.5;
    const gy = -hh + 7.5;
    const bg = tile.corroded ? '#b56bff' : '#39ff9c';

    ctx.beginPath();
    ctx.arc(gx, gy, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx - 3, gy);
    ctx.lineTo(gx + 3, gy);
    ctx.moveTo(gx, gy - 3);
    ctx.lineTo(gx, gy + 3);
    ctx.stroke();
  }

  // 3. Blitz 2-step Electric Gold Chevrons (▼▼) or Cryo Freeze
  if (tile.fastStep) {
    if (tile.cryoFrozen) {
      traceRoundedRect(ctx, -hw + 1, -hh + 1, w - 2, h - 2, 8);
      ctx.fillStyle = 'rgba(120, 242, 255, 0.34)';
      ctx.fill();
      ctx.strokeStyle = '#a8f8ff';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      const shift = Math.sin(time * 12 + tile.id) * 1.4;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(hw - 13, -hh + 7 + shift);
      ctx.lineTo(hw - 8, -hh + 12 + shift);
      ctx.lineTo(hw - 3, -hh + 7 + shift);
      ctx.moveTo(hw - 13, -hh + 13 + shift);
      ctx.lineTo(hw - 8, -hh + 18 + shift);
      ctx.lineTo(hw - 3, -hh + 13 + shift);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = '#ffea28';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Corrosion toxic violet mark
  if (tile.corroded) {
    ctx.beginPath();
    ctx.arc(-hw + 7.5, hh - 7.5, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#d380ff';
    ctx.fill();
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // 5. Plasma Burn flickering flame tongues
  if ((tile.burnStacks ?? 0) > 0) {
    const flicker = 0.65 + 0.35 * Math.sin(time * 18 + tile.id);
    const count = Math.min(3, tile.burnStacks ?? 1);
    for (let b = 0; b < count; b++) {
      const bx = -hw + 10 + b * 9;
      const by = -hh + 1;
      ctx.beginPath();
      ctx.moveTo(bx - 3.8, by + 2.5);
      ctx.lineTo(bx, by - 7 - flicker * 2.2);
      ctx.lineTo(bx + 3.8, by + 2.5);
      ctx.closePath();
      ctx.fillStyle = '#ff6a00';
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // 6. Armor Broken golden breach outline
  if (tile.armorBroken) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 10);
    ctx.strokeStyle = `rgba(255, 234, 40, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    traceRoundedRect(ctx, -hw - 2, -hh - 2, w + 4, h + 4, 10);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * Unified tile artwork renderer shared 1:1 between the live battlefield and the
 * First-Encounter Tutorial / Object Codex Retina thumbnails.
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
    drawSquareMonsterTile(ctx, tile, hw, hh, w, h, hue, flash, time, atlas);
  } else if (isTriangleKind(tile.kind)) {
    drawTriangleMonsterTile(ctx, tile, tile.kind, hw, hh, w, h, hue, flash, atlas);
  } else if (tile.kind === 'boss_core') {
    drawBossMonsterTile(ctx, tile, hw, hh, w, h, hue, flash, bossTurnsLeft, time, atlas);
  } else if (tile.kind === 'add_ball') {
    drawAddBallGadget(ctx, tile, hue, flash, time, atlas);
  } else if (tile.kind === 'splitter') {
    drawSplitterGadget(ctx, hue, flash, time, atlas);
  } else if (
    tile.kind === 'laser_h' ||
    tile.kind === 'laser_v' ||
    tile.kind === 'laser_cross'
  ) {
    drawLaserGadget(ctx, tile.kind, hue, flash, time, atlas);
  } else if (tile.kind === 'bomb') {
    drawBombGadget(ctx, tile, hw, hh, w, h, hue, flash, time, atlas);
  } else if (tile.kind === 'bumper') {
    drawBumperGadget(ctx, tile, hue, flash, time, atlas);
  } else if (tile.kind === 'black_hole') {
    drawBlackHoleHazard(ctx, tile, flash, time, atlas);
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
    hue: 178,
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
        bossName: '章鱼大魔王',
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
        hue: 20,
      };
    case 'splitter':
      return {
        ...base,
        kind: 'splitter',
        hp: 1,
        maxHp: 1,
        hue: 185,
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
        hue: 135,
      };
  }
}

/**
 * Renders a live Retina thumbnail onto a `<canvas>` that is 100% visually identical
 * to the real in-game Monster or Cyber-Tech Gadget on the battlefield.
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

  const isEnemy =
    id === 'boss_core' ||
    id === 'shield_elite' ||
    id === 'regen_elite' ||
    id === 'blitz_elite' ||
    id === 'triangle';

  // Subtle backdrop clearly coding Enemy Monster (warm dark crimson-indigo) vs Gadget (cool electric cyan-indigo)
  const bg = ctx.createRadialGradient(cssSize * 0.5, cssSize * 0.45, 4, cssSize * 0.5, cssSize * 0.5, cssSize * 0.65);
  if (locked) {
    bg.addColorStop(0, '#1c2238');
    bg.addColorStop(1, '#0e1222');
  } else if (isEnemy) {
    bg.addColorStop(0, '#2c1836');
    bg.addColorStop(1, '#120d22');
  } else {
    bg.addColorStop(0, '#10293d');
    bg.addColorStop(1, '#0b1224');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssSize, cssSize);

  if (locked) {
    ctx.save();
    ctx.translate(cssSize * 0.5, cssSize * 0.5);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '900 18px system-ui, sans-serif';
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
  const fitScale = id === 'boss_core' ? (cssSize - 10) / maxDim : (cssSize - 10) / (CELL_SIZE - 4);

  ctx.save();
  ctx.translate(cssSize * 0.5, cssSize * 0.5);
  ctx.scale(fitScale, fitScale);
  drawTileArtwork(ctx, sample, w, h, time, id === 'boss_core' ? 5 : null, null);
  ctx.restore();
}

/**
 * Renders our illustrated cel-shaded Hero Portrait onto a Retina `<canvas>`
 * with subtle breathing motion and signature hero electric rim aura.
 */
export function renderHeroPortrait(
  canvas: HTMLCanvasElement,
  heroId: HeroId,
  time: number,
  locked = false,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rectW = canvas.clientWidth || 72;
  const cssSize = Math.max(48, Math.min(120, Math.round(rectW)));
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 2;
  const targetPx = Math.round(cssSize * dpr);
  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssSize, cssSize);

  const def = HERO_DEFS[heroId] ?? HERO_DEFS.inkling_ace;
  const img = getArtImage(getHeroArtKey(heroId));
  const breathe = 1 + 0.022 * Math.sin(time * 3.4);

  if (img) {
    ctx.save();
    ctx.translate(cssSize * 0.5, cssSize * 0.52);
    ctx.scale(breathe, breathe);
    if (locked) {
      ctx.filter = 'brightness(0.32) saturate(0.25)';
    }
    ctx.drawImage(img, -cssSize * 0.5, -cssSize * 0.52, cssSize, cssSize);
    ctx.restore();
  } else {
    const bg = ctx.createRadialGradient(cssSize * 0.5, cssSize * 0.4, 4, cssSize * 0.5, cssSize * 0.5, cssSize * 0.7);
    bg.addColorStop(0, `hsla(${def.inkHue}, 90%, 38%, 0.9)`);
    bg.addColorStop(1, '#0f1326');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssSize, cssSize);
  }

  if (locked) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 20, 0.35)';
    ctx.fillRect(0, 0, cssSize, cssSize);
    ctx.font = `900 ${Math.round(cssSize * 0.34)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillText('🔒', cssSize * 0.5, cssSize * 0.54);
    ctx.restore();
  } else {
    // Subtle luminous electric hero rim gleam
    ctx.save();
    ctx.strokeStyle = `hsla(${def.inkHue}, 100%, 66%, 0.65)`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(1.25, 1.25, cssSize - 2.5, cssSize - 2.5);
    ctx.restore();
  }
}
