import type { Ball, BallSkinId, EquipId, HeroId } from '../game/types';
import { hsl } from './color';
import { traceSvgPath } from './vector';

type Ctx = CanvasRenderingContext2D;
type Shot = Pick<
  Ball,
  | 'isSplatEmpower'
  | 'isHeavySlug'
  | 'isMagmaShell'
  | 'isVoltOrb'
  | 'isOverdrive'
  | 'isPhantom'
  | 'launchSide'
  | 'radius'
  | 'x'
  | 'y'
  | 'vx'
  | 'vy'
  | 'id'
  | 'echoed'
>;

const accents: Record<HeroId, string> = {
  inkling_ace: '#caff29',
  octo_punk: '#ff429c',
  reef_tech: '#24f4e0',
  gold_captain: '#ffdf39',
  abyss_valkyrie: '#c68cff',
  inferno_reaper: '#ff603c',
};
const weaponColors: Partial<Record<EquipId, string>> = {
  splat_nozzle: '#53ffd4',
  heavy_roller: '#fd67ba',
  dual_squelcher: '#5deaff',
  thunderfury_nozzle: '#6ae6ff',
  hellfire_cannon: '#ff7336',
};
const white = '#fffcef';
const ink = '#151837';
const tau = 2 * Math.PI;
function circle(c: Ctx, x: number, y: number, r: number, fill: string) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = fill;
  c.fill();
}
function ring(c: Ctx, r: number, color: string, w: number, a = 0, b = tau) {
  c.beginPath();
  c.arc(0, 0, r, a, b);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke();
}
function path(c: Ctx, d: string, color: string, w = 0) {
  traceSvgPath(c, d);
  if (w) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}

function shellColor(hero: HeroId, weapon: EquipId, skin: BallSkinId, shot: Shot, t: number) {
  switch (skin) {
    case 'sakura_pop':
      return shot.id % 2 ? '#fb86c3' : '#87ffff';
    case 'cyber_gold':
      return '#ffc72c';
    case 'prism_rainbow':
      return hsl((60 * Math.floor(t * 3 + shot.id)) % 360, 100, 68);
    case 'toxic_plasma':
      return '#75fe4b';
    case 'void_star':
      return shot.id % 2 ? '#bc73ff' : '#34b4ff';
    default:
      return weapon === 'dual_squelcher'
        ? (shot.launchSide || (shot.id % 2 === 0 ? -1 : 1)) < 0
          ? '#ff4a99'
          : '#5eeeff'
        : accents[hero];
  }
}

// Draw the signature at the leading end of the recorded trail. The actual
// remaining trail is rendered separately and follows every rebound.
function signature(c: Ctx, hero: HeroId) {
  const color = accents[hero];
  switch (hero) {
    case 'inkling_ace':
      path(c, 'M-8 0Q-17 -9 -23 -3Q-27 2 -17 2Z', color);
      circle(c, -28, -4, 1.9, color);
      circle(c, -18, 5, 1.5, color);
      break;
    case 'octo_punk':
      path(c, 'M-8 -2L-13 -2L-14 4L-18 -6L-21 2L-28 0', color, 2.1);
      break;
    case 'reef_tech':
      path(c, 'M-7 3L-15 3L-19 -2H-26M-7 0L-13 0L-17 -5', color, 1.6);
      circle(c, -26, -2, 2.2, color);
      circle(c, -17, -5, 1.8, color);
      break;
    case 'gold_captain':
      path(c, 'M-11 -5L-15 0L-11 5M-17 -4L-20 0L-17 4M-23 -2L-25 0L-23 2', color, 2.1);
      break;
    case 'abyss_valkyrie':
      path(c, 'M-7 -2Q-10 7 -20 1L-34 -2Q-26 -4 -19 -2Q-11 1 -7 -2Z', color);
      path(c, 'M-9 4Q-16 -8 -28 3', '#71fff9', 1.6);
      break;
    case 'inferno_reaper':
      path(c, 'M-5 0L-25 -8L-20 -3L-33 -1L-20 3L-23 6Z', color);
      path(c, 'M-6 0L-22 -2L-17 2Z', '#ffe365');
      break;
  }
}

function casing(c: Ctx, weapon: EquipId, side: number) {
  switch (weapon) {
    case 'splat_nozzle':
      path(c, 'M-2 -4Q-7 -6 -12 0Q-7 7 -2 5Z', '#72ffea');
      circle(c, -10, -5, 1.6, white);
      break;
    case 'heavy_roller':
      path(c, 'M-10 -5H2V5H-10Z', '#813b7a');
      path(c, 'M-9 -5V5M-6 -5V5M-3 -5V5', '#ffd5c5', 1.6);
      break;
    case 'dual_squelcher':
      path(
        c,
        side < 0 ? 'M-12 -6H0L5 -2H-9ZM-9 3H2L4 5H-6Z' : 'M-12 6H0L5 2H-9ZM-9 -3H2L4 -5H-6Z',
        side < 0 ? '#ff55ae' : '#46f5ff',
      );
      break;
    case 'thunderfury_nozzle':
      path(c, 'M-3 -1L-10 -6L-9 3L-16 -2M-3 3L-6 6L-7 3', '#b2faff', 1.7);
      break;
    case 'hellfire_cannon':
      path(c, 'M-3 -4L-14 -7L-10 -2L-17 -1L-12 3L-13 7L-2 4Z', '#ff5526');
      path(c, 'M-3 -3L-11 0L-4 4Z', '#ffe653');
      break;
  }
}

function enamel(c: Ctx, skin: BallSkinId, color: string) {
  switch (skin) {
    case 'sakura_pop':
      path(c, 'M0 0C-8 -5 0 -6 0 0C5 -8 6 0 0 0C8 5 0 6 0 0C-5 8 -6 0 0 0', white);
      break;
    case 'cyber_gold':
      path(c, 'M-4 0L0 -4L4 0L0 4Z', white);
      path(c, 'M-4 0H4L0 4Z', '#e98728');
      break;
    case 'prism_rainbow':
      path(c, 'M-4 1L-1 -4L4 0L0 4Z', white);
      path(c, 'M-3 1L3 -1', '#00bbf0', 1.6);
      break;
    case 'toxic_plasma':
      path(c, 'M-4 2L-1 -4L0 0L4 -2L1 4L0 1Z', '#176840');
      break;
    case 'void_star':
      circle(c, 0, 0, 3.7, ink);
      path(c, 'M0 -4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1 -1Z', white);
      break;
    default:
      circle(c, -0.3, -0.2, 3.8, white);
      path(c, 'M-3 1Q0 3 3 0Q1 5 -3 1Z', color);
      break;
  }
}

export function drawShotTail(c: Ctx, hero: HeroId, weapon: EquipId, b: Shot) {
  c.save();
  c.translate(b.x, b.y);
  c.rotate(Math.atan2(b.vy, b.vx));
  c.scale(b.radius / 5.5, b.radius / 5.5);
  signature(c, hero);
  casing(c, weapon, b.launchSide ?? 0);
  c.restore();
}

// Shared by live play and the isolated workshop loop. All coordinates scale
// around the collision radius. Compact mode retains identity of special ammo.
export function drawShotGlyph(
  c: Ctx,
  hero: HeroId,
  weapon: EquipId,
  skin: BallSkinId,
  b: Shot,
  time: number,
  compact: boolean,
) {
  const color = shellColor(hero, weapon, skin, b, time);
  const r = b.radius;
  const special = b.isVoltOrb || b.isMagmaShell || b.isHeavySlug || b.isSplatEmpower || b.isOverdrive;
  if (compact && !special) {
    circle(c, b.x, b.y, r, b.isPhantom ? ink : color);
    c.strokeStyle = b.isPhantom ? '#daf5ff' : white;
    c.lineWidth = 1.1;
    c.stroke();
    if (b.isPhantom) circle(c, b.x, b.y, r * 0.42, color);
    return;
  }
  c.save();
  c.translate(b.x, b.y);
  c.rotate(Math.atan2(b.vy, b.vx));
  c.scale(r / 5.5, r / 5.5);
  circle(c, 0, 0, 5.5, b.isPhantom ? ink : color);
  if (!compact) ring(c, 5.85, ink, 1.35);
  ring(c, 5.15, b.isOverdrive ? '#fff453' : white, 1.15);
  if (b.isPhantom) {
    ring(c, 2.5, color, 1.6);
    ring(c, 7.3, white, 1.3, 2.2, 4.1);
  } else if (!compact) enamel(c, skin, color);
  if (b.isSplatEmpower) ring(c, 7.6, '#81ffda', 1.6);
  if (b.isHeavySlug) {
    ring(c, 6.7, ink, 3, -1.7, 1.7);
    ring(c, 6.7, '#ffd693', 1.8, -1.7, 1.7);
    path(c, 'M-2 -2L1 0L-2 2', ink, 1.7);
  }
  if (b.isVoltOrb) {
    ring(c, 7.2, '#69faff', 1.8, -1.3, 1.4);
    ring(c, 7.2, '#69faff', 1.8, 1.9, 4.3);
    path(c, 'M2 -5L-4 1H0L-1 5L4 -1H1Z', ink);
  } else if (b.isMagmaShell) {
    path(c, 'M-3 -5L-1 0L-2 5M-1 0L4 -3', '#b62610', 1.7);
    path(c, 'M-10 -7L-5 -6L-7 -9ZM-9 5L-4 7L-12 9Z', '#ffbd23');
  }
  if (b.echoed) ring(c, 8, '#ec85ff', 1.4, 2.6, 3.7);
  if (b.isOverdrive) path(c, 'M-4 -8H2L7 -6L10 0L7 6L2 8H-4', '#ffe943', 2);
  c.restore();
}

export function drawHitMark(c: Ctx, weapon: EquipId, x: number, y: number, r: number, alpha: number) {
  c.save();
  c.translate(x, y);
  c.scale(r / 16, r / 16);
  c.globalAlpha = alpha;
  const color = weaponColors[weapon] ?? white;
  switch (weapon) {
    case 'splat_nozzle':
      path(c, 'M-2 0Q-22 -12 -13 -17Q-8 -17 -2 0M4 0Q12 -20 17 -14Q19 -9 4 0', color);
      circle(c, 0, -17, 2.2, white);
      break;
    case 'heavy_roller':
      ring(c, 14, color, 2.3, -1, 1);
      ring(c, 14, color, 2.3, 2.14, 4.14);
      path(c, 'M-6 -16H6M-6 16H6', white, 2.2);
      break;
    case 'dual_squelcher':
      path(c, 'M-13 -14L-19 -4L-11 -9L-3 -19Z', '#ff4a99');
      path(c, 'M13 14L19 4L11 9L3 19Z', color);
      break;
    case 'thunderfury_nozzle':
      path(c, 'M-18 -10L-12 -1L-17 0L-8 10M18 10L12 1L17 0L8 -10', color, 2.7);
      break;
    case 'hellfire_cannon':
      path(c, 'M-8 -7L-19 -12L-13 -13L-16 -20ZM8 -7L17 -18L17 -11L22 -9Z', color);
      circle(c, 0, -14, 2.5, '#ffdf57');
      break;
  }
  c.restore();
}

export function drawShotPreview(
  c: Ctx,
  hero: HeroId,
  weapon: EquipId,
  skin: BallSkinId,
  x: number,
  y: number,
  width: number,
  height: number,
  time: number,
  reduced = false,
) {
  if (!(width > 0 && height > 0)) return;
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.rect(0, 0, width, height);
  c.clip();
  c.scale(width / 350, height / 75);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const clock = reduced ? 0.75 : time;
  const accent = accents[hero];
  const target = 321;
  path(c, 'M5 37H321', '#47516a', 1.4);
  for (let i = 0; i < 3; i++) {
    const u = (clock * 0.46 + i / 3) % 1;
    const front = 5 + u * 316,
      lane = weapon === 'dual_squelcher' ? (i % 2 === 0 ? -1 : 1) : 0;
    const laneY = 37 + 9 * lane;
    const special = i === 0;
    const b: Shot = {
      x: front,
      y: laneY,
      vx: 1,
      vy: 0,
      radius: weapon === 'heavy_roller' ? 12 : 9,
      id: i,
      isVoltOrb: special && weapon === 'thunderfury_nozzle',
      isMagmaShell: special && weapon === 'hellfire_cannon',
      isHeavySlug: special && weapon === 'heavy_roller',
      isSplatEmpower: special && weapon === 'splat_nozzle',
      isOverdrive: false,
      isPhantom: false,
      launchSide: lane,
      echoed: false,
    };
    const gradient = c.createLinearGradient(front - 78, laneY, front, laneY);
    gradient.addColorStop(0, 'rgba(20,30,60,0)');
    gradient.addColorStop(1, accent);
    c.strokeStyle = gradient;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(front - 78, laneY);
    c.lineTo(front, laneY);
    c.stroke();
    drawShotTail(c, hero, weapon, b);
    drawShotGlyph(c, hero, weapon, skin, b, clock, false);
    if (u < 0.11) drawHitMark(c, weapon, target, laneY, 12 + u * 130, 1 - u * 9);
  }
  path(c, 'M340 15L319 37L340 60L345 52L331 37L345 22Z', accent);
  path(c, 'M338 21L324 37L338 53', white, 2);
  c.restore();
}
