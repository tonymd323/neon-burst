import { traceSvgPath } from './vector';
import type { Ball, EquipId, GameSnapshot } from '../game/types';
import { BOARD_WIDTH, LAUNCH_Y } from '../game/types';
import type { SpriteAtlas } from './sprites';
import { traceRoundedRect } from './tileArt';
import { hsl } from './color';

const ink = '#201936', cream = '#fff6de', sun = '#ffd760', mint = '#72ffcd';
const shells = new Map<EquipId, HTMLCanvasElement>();
const colors: Partial<Record<EquipId, number>> = {
  splat_nozzle: 155, dual_squelcher: 190, heavy_roller: 319, thunderfury_nozzle: 204, hellfire_cannon: 18,
};

function createOffscreenCanvas(size: number): HTMLCanvasElement | null {
  const wxGlobal = (globalThis as { wx?: { createCanvas?: () => HTMLCanvasElement } }).wx;
  if (wxGlobal && typeof wxGlobal.createCanvas === 'function') {
    const canvas = wxGlobal.createCanvas();
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

// Paint the five silhouettes once, in launcher-local coordinates. The pivot is
// the real spawn point. Recoil and muzzle light are composited independently.
function shell(id: EquipId): HTMLCanvasElement | null {
  const cached = shells.get(id);
  if (cached) return cached;
  const canvas = createOffscreenCanvas(192);
  if (!canvas) return null;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.setTransform(3, 0, 0, 3, 96, 114);
  c.lineCap = c.lineJoin = 'round';
  function shape(d: string, fill: string, width = 2.3, stroke = ink) {
    traceSvgPath(c!, d);
    if (fill) { c!.fillStyle = fill; c!.fill(); }
    if (width) { c!.strokeStyle = stroke; c!.lineWidth = width; c!.stroke(); }
  }
  function mirror(draw: (side: number) => void) {
    for (const sign of [-1, 1]) {
      c!.save(); c!.scale(sign, 1); draw(sign); c!.restore();
    }
  }
  switch (id) {
    case 'heavy_roller':
      shape('M-11 2L-15 -18H15L11 2Q0 10 -11 2Z', sun);
      shape('M-18 -25Q-24 -22 -20 -12L-15 -10H15Q24 -11 20 -24L16 -26Z', '#9994d2');
      shape('M-14 -29Q-20 -27 -16 -10Q-10 -7 14 -9Q20 -11 16 -27Q9 -31 -14 -29Z', '#f66da6');
      shape('M-15 -15Q-3 -12 16 -16L15 -10Q2 -9 -15 -11Z', '#c14178', 0);
      shape('M-13 -24Q-8 -26 10 -25', '', 2.5, '#ffe5cc');
      for (const x of [-9, 0, 9]) {
        c.save(); c.translate(x, -18); shape('M-3 2L0 -2L3 2', '', 2.3, cream); c.restore();
      }
      break;
    case 'dual_squelcher':
      mirror(sign => {
        shape('M3 2L3 -20Q8 -28 14 -21L17 -10Q19 -2 11 5Z', sign < 0 ? '#ff6992' : '#56e6ff');
        shape('M3 -19L3 -27Q10 -30 14 -26L14 -19Z', cream);
        shape('M7 -19L7 -25H11V-19Z', '#7770ad', 1.4);
        shape('M7 -14L12 -15M8 -10L13 -11', '', 1.8, ink);
        shape('M14 -5L18 -8L16 1L11 3Z', sun, 1.6);
      });
      break;
    case 'thunderfury_nozzle':
      mirror(() => {
        shape('M4 -4Q6 -17 12 -28L15 -15L22 -20L18 -6L11 1Z', '#76dcff');
        shape('M10 -7L13 -14L13 -8L18 -12L15 -6Z', cream, 0);
      });
      shape('M0 -34L8 -20L5 -7H-5L-8 -20Z', '#929aff');
      shape('M0 -32L0 -10L-6 -20Z', '#eafcff', 0);
      shape('M-6 -21L4 -28L1 -21H7L-3 -11L-1 -19Z', sun, 1.5);
      break;
    case 'hellfire_cannon':
      shape('M-11 -6Q-20 -13 -13 -26L-8 -21Q-9 -29 -2 -35Q-1 -30 6 -24L13 -30Q18 -15 11 -5Z', '#ff6450');
      shape('M-8 -9Q-13 -14 -10 -19L-5 -15L-2 -27Q2 -19 6 -18L10 -22Q12 -13 7 -8Z', sun, 1.5);
      shape('M-4 -10Q-3 -15 0 -19Q5 -14 4 -9Z', cream, 0);
      mirror(() => shape('M8 -2L9 -12Q17 -12 20 -17Q22 -7 14 -2Z', '#b95887'));
      break;
    default:
      shape('M-11 -3L-9 -23Q-3 -28 9 -23L11 -3Z', '#47cbab');
      shape('M-10 -18Q-16 -20 -12 -28Q-9 -31 10 -29Q16 -26 12 -19Z', mint);
      shape('M-8 -24Q0 -26 8 -24', '', 3, ink);
      shape('M-5 -15L4 -15L3 -11H-4Z', cream, 0);
      mirror(() => shape('M9 -1L10 -14Q19 -18 18 -10L16 -1Z', sun));
  }
  shape('M-15 -4Q-15 -12 0 -11Q15 -12 15 -4L13 5Q10 12 0 12Q-12 12 -14 5Z', cream);
  shape('M-10 -3Q-10 -8 0 -7Q11 -8 10 -2L9 3Q6 7 0 6Q-10 7 -10 -3Z', '#332949', 1.5);
  shape('M-4 -2V1M4 -2V1', '', 2.6, mint);
  shape('M-2 9H2', '', 1.7, '#bc8faf');
  shells.set(id, canvas);
  return canvas;
}

export function drawLauncherArt(ctx: CanvasRenderingContext2D, s: GameSnapshot, angle: number,
  time: number, atlas: SpriteAtlas, heroEffects = false, reduced = false): void {
  const weapon = s.mode === 'zen' && !heroEffects ? 'splat_nozzle' : s.equippedWeapon;
  const x = s.launchX, y = LAUNCH_Y;
  const charged = s.overdriveArmed || s.overdriveReady;
  const hue = charged ? 45 : colors[weapon] ?? 155;
  const firing = s.phase === 'FIRING' && s.ballsPendingLaunch > 0;
  const pulse = reduced ? 0.3 : (1 + Math.cos(time * 42)) / 2;
  const tilt = angle + Math.PI / 2;
  ctx.save();
  ctx.translate(x, y);
  const bloom = atlas.getBloomSprite(hue);
  if (bloom) {
    ctx.globalAlpha = charged ? 0.83 : 0.36;
    ctx.drawImage(bloom, -43, -42, 86, 74);
    ctx.globalAlpha = 1;
  }
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, 16.4, 0, Math.PI * 2);
  ctx.fillStyle = '#30284a'; ctx.fill();
  ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 15, 0.04, Math.PI - 0.04);
  ctx.strokeStyle = charged ? sun : hsl(s.heroInkHue, 90, 66); ctx.lineWidth = 2.3; ctx.stroke();
  if (s.weaponRemodels.includes('remodel_orbit_turret')) {
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(21 * side, -5 + side * Math.sin(time * 4) * 4, 3.5, 0, 6.29);
      ctx.fillStyle = '#b7f5ff'; ctx.fill(); ctx.strokeStyle = '#7463cc'; ctx.stroke();
    }
  }
  ctx.save();
  ctx.rotate(tilt);
  if (firing) ctx.translate(0, pulse * 2.6);
  const size = s.weaponRemodels.includes('remodel_heavy_slug') ? 1.1 : 1;
  ctx.scale(size, size);
  const shellCanvas = shell(weapon);
  if (shellCanvas) ctx.drawImage(shellCanvas, -32, -38, 64, 64);
  if (firing || charged) {
    const flare = atlas.getFlareSprite(hue);
    const radius = firing ? 13 + pulse * 6 : 8 + Math.sin(time * 5) * 2;
    const tip = weapon === 'hellfire_cannon' || weapon === 'thunderfury_nozzle' ? -33 : -28;
    const offset = weapon === 'dual_squelcher' && s.mode !== 'zen' ? (s.ballsPendingLaunch % 2 ? 8 : -8) : 0;
    ctx.globalCompositeOperation = 'lighter';
    if (flare) ctx.drawImage(flare, offset - radius, tip - radius, 2 * radius, 2 * radius);
  }
  ctx.restore();
  // Keep the counter off the aim line, including shots close to a side rail.
  const count = s.phase === 'FIRING' ? s.ballsPendingLaunch : (s.mainVolley ?? s.totalBalls);
  const extra = heroEffects && s.phase === 'AIMING' && s.protocol ? s.mainVolleyConverted ?? 0 : 0;
  if (extra > 0 && count > 0) {
    // Mirror the badge, not the wording. Keep the real shot count first
    // on either rail, without covering the aim or the seal below the muzzle.
    const w = 160;
    ctx.translate(x < BOARD_WIDTH / 2 ? 32 : -32 - w, 15);
    traceRoundedRect(ctx, 0, -13, w, 26, 9);
    ctx.fillStyle = '#14162e'; ctx.fill();
    ctx.strokeStyle = hsl(hue, 92, 73); ctx.lineWidth = 1.4; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 18px sans-serif';
    ctx.fillStyle = cream;
    ctx.fillText(count + '发', 24, 0.6, 40);
    ctx.fillStyle = '#665067'; ctx.fillRect(47, -8, 1.5, 16);
    ctx.fillStyle = sun;
    ctx.font = '800 17px sans-serif';
    ctx.fillText('另' + extra + '颗转威力', 104, 0.6, w - 58);
  } else if (count > 0) {
    const side = x < 68 ? 1 : x > BOARD_WIDTH - 68 || tilt >= 0 ? -1 : 1;
    const nearEdge = side * tilt > 0.52;
    const w = count >= 100 ? 40 : 33;
    ctx.translate(nearEdge ? 0 : 44 * side, nearEdge ? -46 : -12);
    traceRoundedRect(ctx, -w / 2, -9, w, 18, 9);
    ctx.fillStyle = '#14162e'; ctx.fill();
    ctx.strokeStyle = hsl(hue, 92, 73); ctx.lineWidth = 1.4; ctx.stroke();
    ctx.font = '900 11.5px ui-monospace, monospace';
    ctx.fillStyle = cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('×' + count, 0, 0.6, w - 4);
  }
  ctx.restore();
}

export function shotHue(ball: Ball, skinHue: number, phantomHue: number): number {
  if (ball.isOverdrive) return 45;
  if (ball.isPhantom) return phantomHue;
  if (ball.isMagmaShell) return 15;
  if (ball.isVoltOrb) return 195;
  if (ball.echoed) return 285;
  return skinHue;
}
