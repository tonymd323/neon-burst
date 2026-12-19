import {
  type AimContactKind,
  type AimPreview,
  type AimTrack,
  type AimUncertainty,
  BALL_RADIUS,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CELL_SIZE,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  LAUNCH_Y,
  Tile,
} from './types';

export interface CollisionHit {
  collided: boolean;
  nx: number;
  ny: number;
  penetration: number;
  contactX: number;
  contactY: number;
}

type TriangleKind = 'tri_tl' | 'tri_tr' | 'tri_bl' | 'tri_br';

interface Point2D {
  x: number;
  y: number;
}

interface RayHit {
  t: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

const MIN_AIM_SIN = Math.sin((7 * Math.PI) / 180);
export const BASE_REFLECTION_EMPHASIS = 160;
export const BUMPER_RADIUS = CELL_SIZE * 0.34;
export const BLACK_HOLE_RADIUS = CELL_SIZE * 0.28;
export const BOARD_DEVICE_RADIUS = CELL_SIZE * 0.35;
// Physics substeps move at most 8px in the incoming ballistic segment.
// A grazing contact shorter than one step is not a reliable lock.
const AIM_CONTACT_STEP = 8;
const EPS = 1e-12;
const RAY_EPS = 1e-4;

function noHit(): CollisionHit {
  return {
    collided: false,
    nx: 0,
    ny: 0,
    penetration: 0,
    contactX: 0,
    contactY: 0,
  };
}

/** Return the padded collision/render rectangle for a grid tile. */
export function tileRect(
  tile: Pick<Tile, 'col' | 'row' | 'widthCells' | 'heightCells'>
): { x: number; y: number; w: number; h: number } {
  return {
    x: GRID_OFFSET_X + tile.col * CELL_SIZE + 2,
    y: GRID_OFFSET_Y + tile.row * CELL_SIZE + 2,
    w: tile.widthCells * CELL_SIZE - 4,
    h: tile.heightCells * CELL_SIZE - 4,
  };
}

/** Circle vs axis-aligned bounding box collision (handles interior centers cleanly). */
export function collideCircleAABB(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): CollisionHit {
  if (rw <= 0 || rh <= 0 || r < 0) return noHit();

  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= r * r) {
    return noHit();
  }

  if (distSq > EPS) {
    const dist = Math.sqrt(distSq);
    return {
      collided: true,
      nx: dx / dist,
      ny: dy / dist,
      penetration: r - dist,
      contactX: closestX,
      contactY: closestY,
    };
  }

  // Center lies inside or directly on the rectangle perimeter: push out via nearest edge.
  const dLeft = cx - rx;
  const dRight = rx + rw - cx;
  const dTop = cy - ry;
  const dBottom = ry + rh - cy;

  let minDist = dLeft;
  let nx = -1;
  let ny = 0;
  let contactX = rx;
  let contactY = cy;

  if (dRight < minDist) {
    minDist = dRight;
    nx = 1;
    ny = 0;
    contactX = rx + rw;
    contactY = cy;
  }
  if (dTop < minDist) {
    minDist = dTop;
    nx = 0;
    ny = -1;
    contactX = cx;
    contactY = ry;
  }
  if (dBottom < minDist) {
    minDist = dBottom;
    nx = 0;
    ny = 1;
    contactX = cx;
    contactY = ry + rh;
  }

  return {
    collided: true,
    nx,
    ny,
    penetration: r + minDist,
    contactX,
    contactY,
  };
}

function triangleVertices(rx: number, ry: number, size: number, kind: TriangleKind): [Point2D, Point2D, Point2D] {
  // All four orientations use consistent screen-CW winding so (ey, -ex) is outward.
  switch (kind) {
    case 'tri_tl':
      return [
        { x: rx, y: ry },
        { x: rx + size, y: ry },
        { x: rx, y: ry + size },
      ];
    case 'tri_tr':
      return [
        { x: rx + size, y: ry },
        { x: rx + size, y: ry + size },
        { x: rx, y: ry },
      ];
    case 'tri_bl':
      return [
        { x: rx, y: ry + size },
        { x: rx, y: ry },
        { x: rx + size, y: ry + size },
      ];
    case 'tri_br':
      return [
        { x: rx + size, y: ry + size },
        { x: rx, y: ry + size },
        { x: rx + size, y: ry },
      ];
  }
}

/** Circle vs right-triangle collision for all four corner orientations. */
export function collideCircleTriangle(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  size: number,
  kind: TriangleKind
): CollisionHit {
  if (size <= 0 || r < 0) return noHit();

  const verts = triangleVertices(rx, ry, size, kind);
  let allInside = true;
  let bestInsideDist = -Infinity;
  let bestInsideNx = 0;
  let bestInsideNy = 0;

  let minDSq = Infinity;
  let closestX = 0;
  let closestY = 0;
  let bestEdgeNx = 0;
  let bestEdgeNy = 0;

  for (let i = 0; i < 3; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % 3];
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const lenSq = ex * ex + ey * ey;
    const len = Math.sqrt(lenSq);
    const enx = ey / len;
    const eny = -ex / len;

    const signedDist = (cx - p.x) * enx + (cy - p.y) * eny;
    if (signedDist > 0) {
      allInside = false;
    }
    if (signedDist > bestInsideDist) {
      bestInsideDist = signedDist;
      bestInsideNx = enx;
      bestInsideNy = eny;
    }

    const t = Math.max(0, Math.min(1, ((cx - p.x) * ex + (cy - p.y) * ey) / lenSq));
    const px = p.x + t * ex;
    const py = p.y + t * ey;
    const dx = cx - px;
    const dy = cy - py;
    const dSq = dx * dx + dy * dy;
    if (dSq < minDSq) {
      minDSq = dSq;
      closestX = px;
      closestY = py;
      bestEdgeNx = enx;
      bestEdgeNy = eny;
    }
  }

  if (allInside) {
    return {
      collided: true,
      nx: bestInsideNx,
      ny: bestInsideNy,
      penetration: r - bestInsideDist,
      contactX: cx - bestInsideDist * bestInsideNx,
      contactY: cy - bestInsideDist * bestInsideNy,
    };
  }

  if (minDSq >= r * r) {
    return noHit();
  }

  if (minDSq <= EPS) {
    return {
      collided: true,
      nx: bestEdgeNx,
      ny: bestEdgeNy,
      penetration: r,
      contactX: closestX,
      contactY: closestY,
    };
  }

  const dist = Math.sqrt(minDSq);
  return {
    collided: true,
    nx: (cx - closestX) / dist,
    ny: (cy - closestY) / dist,
    penetration: r - dist,
    contactX: closestX,
    contactY: closestY,
  };
}

/** Circle vs circle collision (used for pinball bumpers). */
export function collideCircleCircle(
  cx: number,
  cy: number,
  r: number,
  tx: number,
  ty: number,
  tr: number
): CollisionHit {
  const sumR = r + tr;
  if (sumR <= 0) return noHit();

  const dx = cx - tx;
  const dy = cy - ty;
  const distSq = dx * dx + dy * dy;

  if (distSq >= sumR * sumR) {
    return noHit();
  }

  if (distSq <= EPS) {
    return {
      collided: true,
      nx: 0,
      ny: -1,
      penetration: sumR,
      contactX: tx,
      contactY: ty - tr,
    };
  }

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  return {
    collided: true,
    nx,
    ny,
    penetration: sumR - dist,
    contactX: tx + nx * tr,
    contactY: ty + ny * tr,
  };
}

/** Reflect velocity (vx, vy) across surface normal (nx, ny) when moving into surface. */
export function reflectVelocity(
  vx: number,
  vy: number,
  nx: number,
  ny: number
): { vx: number; vy: number } {
  const lenSq = nx * nx + ny * ny;
  if (lenSq <= EPS) return { vx, vy };
  const dot = vx * nx + vy * ny;
  if (dot >= 0) return { vx, vy };
  const scale = (2 * dot) / lenSq;
  return {
    vx: vx - scale * nx,
    vy: vy - scale * ny,
  };
}

/** Ensure |vy| >= speed * minRatio while preserving total speed magnitude. */
export function enforceMinVerticalVelocity(
  vx: number,
  vy: number,
  minRatio = 0.08
): { vx: number; vy: number } {
  const speed = Math.hypot(vx, vy);
  if (speed <= 1e-9 || minRatio <= 0) {
    return { vx, vy };
  }

  const clampedRatio = Math.min(minRatio, 0.99);
  const minVy = speed * clampedRatio;
  if (Math.abs(vy) >= minVy) {
    return { vx, vy };
  }

  const vySign = vy < 0 ? -1 : vy > 0 ? 1 : -1;
  const vxSign = vx < 0 ? -1 : 1;
  // Tiny bias guarantees |newVy| >= newSpeed * clampedRatio even after IEEE-754 rounding.
  const targetVyMag = Math.min(speed, minVy * (1 + 1e-9));
  const targetVxMag = Math.sqrt(Math.max(0, speed * speed - targetVyMag * targetVyMag));

  return {
    vx: vxSign * targetVxMag,
    vy: vySign * targetVyMag,
  };
}

function rayCastCircle(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number,
  maxT: number
): RayHit | null {
  const mx = ox - cx;
  const my = oy - cy;
  const b = mx * dx + my * dy;
  const c = mx * mx + my * my - r * r;
  if (c <= 0 || b >= 0) return null;

  const disc = b * b - c;
  if (disc < 0) return null;

  const t = -b - Math.sqrt(disc);
  if (t <= RAY_EPS || t >= maxT) return null;

  const hx = ox + t * dx;
  const hy = oy + t * dy;
  return {
    t,
    x: hx,
    y: hy,
    nx: (hx - cx) / r,
    ny: (hy - cy) / r,
  };
}

function rayCastConvexPolygon(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  verts: Point2D[],
  radius: number,
  maxT: number
): RayHit | null {
  let best: RayHit | null = null;
  let bestT = maxT;
  const count = verts.length;

  for (let i = 0; i < count; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % count];
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const len = Math.hypot(ex, ey);
    if (len <= 1e-9) continue;

    const enx = ey / len;
    const eny = -ex / len;

    // Test outward-offset face segment only when ray approaches from front side.
    if (dx * enx + dy * eny < -1e-9) {
      const ax = p.x + enx * radius;
      const ay = p.y + eny * radius;
      const denom = dx * ey - dy * ex;
      if (Math.abs(denom) > 1e-9) {
        const qpx = ax - ox;
        const qpy = ay - oy;
        const t = (qpx * ey - qpy * ex) / denom;
        const u = (qpx * dy - qpy * dx) / denom;
        if (t > RAY_EPS && t < bestT && u >= 0 && u <= 1) {
          bestT = t;
          best = {
            t,
            x: ox + t * dx,
            y: oy + t * dy,
            nx: enx,
            ny: eny,
          };
        }
      }
    }

    const cornerHit = rayCastCircle(ox, oy, dx, dy, p.x, p.y, radius, bestT);
    if (cornerHit) {
      bestT = cornerHit.t;
      best = cornerHit;
    }
  }

  return best;
}

export type PrimaryAimBall = {
  originX: number;
  angle: number;
  radius: number;
  barrel: AimTrack['barrel'];
};

export type AimTraceOptions = {
  gravity?: boolean;
  returnArc?: boolean;
  hoverAfter?: number;
  mayPierce?: boolean;
};

type AimHit = RayHit & { kind: AimContactKind | 'floor'; tile?: Tile };

export function launchBallCenterX(launchX: number, offset: number, radius: number, leadDistance = 0): number {
  return Math.min(BOARD_WIDTH - radius, Math.max(radius, launchX + offset + leadDistance));
}

export function getAimAngle(originX: number, originY: number, targetX: number, targetY: number): number | null {
  if (![originX, originY, targetX, targetY].every(Number.isFinite)) return null;
  const dx = targetX - originX;
  const dy = targetY - originY;
  const distance = Math.hypot(dx, dy);
  return distance < 6 || dy >= -MIN_AIM_SIN * distance ? null : Math.atan2(dy, dx);
}

function isBrick(tile: Tile): boolean {
  const kind = tile.kind;
  return kind === 'square' || kind === 'boss_core' || kind === 'bomb' ||
    kind === 'tri_tl' || kind === 'tri_tr' || kind === 'tri_bl' || kind === 'tri_br';
}

function boardHit(
  ox: number, oy: number, dx: number, dy: number, radius: number,
  tiles: readonly Tile[], includeFloor: boolean, ignoreTile?: Tile,
): { first: AimHit; second?: AimHit } | null {
  const walls: AimHit[] = [];
  function addWall(t: number, nx: number, ny: number, kind: AimHit['kind']): void {
    if (t >= -RAY_EPS) walls.push({ t: Math.max(0, t), x: ox + Math.max(0, t) * dx, y: oy + Math.max(0, t) * dy, nx, ny, kind });
  }
  if (dx < -1e-9) addWall((radius - ox) / dx, 1, 0, 'left_wall');
  else if (dx > 1e-9) addWall((BOARD_WIDTH - radius - ox) / dx, -1, 0, 'right_wall');
  if (dy < -1e-9) addWall((radius - oy) / dy, 0, 1, 'ceiling');
  else if (includeFloor && dy > 1e-9) addWall((LAUNCH_Y - oy) / dy, 0, -1, 'floor');

  walls.sort((a, b) => a.t - b.t);
  let first = walls[0];
  let second = walls[1];
  if (!first) return null;
  // Only scan through the first boundary, plus a small seam-ambiguity window.
  const limit = first.t + AIM_CONTACT_STEP + RAY_EPS;
  const endX = ox + dx * limit;
  const endY = oy + dy * limit;

  for (const tile of tiles) {
    if (tile === ignoreTile) continue;
    const brick = isBrick(tile);
    const circleRadius = tile.kind === 'black_hole' ? BLACK_HOLE_RADIUS : tile.kind === 'bumper' ? BUMPER_RADIUS : 0;
    if ((brick && tile.hp <= 0) || (!brick && !circleRadius)) continue;
    const rect = tileRect(tile);
    if (rect.x - radius > Math.max(ox, endX) || rect.x + rect.w + radius < Math.min(ox, endX) ||
        rect.y - radius > Math.max(oy, endY) || rect.y + rect.h + radius < Math.min(oy, endY)) continue;

    const maxT = Math.min(limit, first.t + AIM_CONTACT_STEP + RAY_EPS);
    const kind = tile.kind;
    let contact: RayHit | null;
    if (circleRadius) {
      contact = rayCastCircle(ox, oy, dx, dy, rect.x + rect.w / 2, rect.y + rect.h / 2, radius + circleRadius, maxT);
    } else {
      const vertices = kind === 'tri_tl' || kind === 'tri_tr' || kind === 'tri_bl' || kind === 'tri_br'
        ? triangleVertices(rect.x, rect.y, rect.w, kind)
        : [{ x: rect.x, y: rect.y }, { x: rect.x + rect.w, y: rect.y },
           { x: rect.x + rect.w, y: rect.y + rect.h }, { x: rect.x, y: rect.y + rect.h }];
      contact = rayCastConvexPolygon(ox, oy, dx, dy, vertices, radius, maxT);
    }
    if (!contact) continue;
    const hit: AimHit = {
      ...contact, tile,
      kind: kind === 'black_hole' || kind === 'bumper' ? kind : 'brick',
    };
    if (hit.t < first.t) {
      second = first;
      first = hit;
    } else if (!second || hit.t < second.t) second = hit;
  }
  return { first, second };
}

function sampledContact(hit: AimHit, dx: number, dy: number, radius: number): CollisionHit | undefined {
  const tile = hit.tile;
  if (!tile) return undefined;
  const x = hit.x + dx * AIM_CONTACT_STEP;
  const y = hit.y + dy * AIM_CONTACT_STEP;
  const rect = tileRect(tile);
  const kind = tile.kind;
  if (kind === 'black_hole' || kind === 'bumper') {
    return collideCircleCircle(x, y, radius, rect.x + rect.w / 2, rect.y + rect.h / 2,
      kind === 'black_hole' ? BLACK_HOLE_RADIUS : BUMPER_RADIUS);
  }
  if (kind === 'tri_tl' || kind === 'tri_tr' || kind === 'tri_bl' || kind === 'tri_br') {
    return collideCircleTriangle(x, y, radius, rect.x, rect.y, rect.w, kind);
  }
  return collideCircleAABB(x, y, radius, rect.x, rect.y, rect.w, rect.h);
}

type MotionBoundary = { t: number; reason: AimUncertainty };

function firstMotionChange(
  ox: number, oy: number, dx: number, dy: number, radius: number, limit: number,
  tiles: readonly Tile[], options: AimTraceOptions,
): MotionBoundary | undefined {
  let nearest: MotionBoundary | undefined;
  const note = (t: number, reason: AimUncertainty): void => {
    if (t >= 0 && t <= limit && (!nearest || t < nearest.t)) nearest = { t, reason };
  };
  if (options.returnArc && dy < -1e-9) {
    // Boomerang begins to bend the upward flight before it reaches the ceiling.
    note(Math.max(0, (BOARD_HEIGHT * 0.45 - oy) / dy), 'return_arc');
  }
  if (options.hoverAfter !== undefined) note(options.hoverAfter, 'hover');

  for (const tile of tiles) {
    const gravity = options.gravity && tile.hp > 0 && (tile.isElite || tile.kind === 'boss_core');
    const device = tile.kind === 'add_ball' || tile.kind === 'splitter' ||
      tile.kind === 'laser_h' || tile.kind === 'laser_v' || tile.kind === 'laser_cross';
    if (!gravity && !device) continue;
    const rect = tileRect(tile);
    const x = rect.x + rect.w / 2;
    const y = rect.y + rect.h / 2;
    const range = gravity ? 120 : BOARD_DEVICE_RADIUS + radius;
    const reason = gravity ? 'gravity' : 'device';
    if ((x - ox) ** 2 + (y - oy) ** 2 <= range ** 2) note(0, reason);
    else {
      const hit = rayCastCircle(ox, oy, dx, dy, x, y, range, Math.min(nearest?.t ?? Infinity, limit + RAY_EPS));
      if (hit) note(hit.t, reason);
    }
  }
  return nearest;
}

/** Trace the actual launch geometry against the current board, without rolling or mutating combat. */
export function traceAimTrack(
  ball: PrimaryAimBall, tiles: readonly Tile[], options: AimTraceOptions = {}, originY = LAUNCH_Y,
): AimTrack {
  const { originX: ox, angle, radius, barrel } = ball;
  const oy = originY;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const track: AimTrack = { points: [{ x: ox, y: oy }], radius, barrel };
  const contacts = boardHit(ox, oy, dx, dy, radius, tiles, false);
  if (!contacts) return track;
  const { first, second } = contacts;
  const change = firstMotionChange(ox, oy, dx, dy, radius, first.t, tiles, options);
  if (change) {
    track.points.push({ x: ox + dx * change.t, y: oy + dy * change.t });
    track.uncertainty = change.reason;
    return track;
  }
  track.points.push({ x: first.x, y: first.y });

  const sampled = sampledContact(first, dx, dy, radius);
  if ((sampled && !sampled.collided) || (second && second.t - first.t <= AIM_CONTACT_STEP)) {
    track.uncertainty = 'edge';
    return track;
  }
  if (first.kind === 'floor') return track;
  track.first = { kind: first.kind, tileId: first.tile?.id };

  if (first.kind === 'black_hole') return track;
  if (first.kind === 'brick' && options.mayPierce) {
    track.uncertainty = 'pierce';
    return track;
  }
  if (sampled && sampled.nx * first.nx + sampled.ny * first.ny < 0.99) {
    // Contact is reliable but a quantized hit on the rounded corner can change its outgoing angle.
    track.uncertainty = 'corner';
    return track;
  }
  let reflected = reflectVelocity(dx, dy, first.nx, first.ny);
  if (first.kind === 'bumper') reflected = enforceMinVerticalVelocity(reflected.vx, reflected.vy, 0.1);
  const magnitude = Math.hypot(reflected.vx, reflected.vy);
  if (magnitude <= EPS) return track;
  const rx = reflected.vx / magnitude;
  const ry = reflected.vy / magnitude;
  const next = boardHit(first.x, first.y, rx, ry, radius, tiles, true, first.tile)?.first;
  if (!next || next.t <= RAY_EPS) return track;
  const reflectedOptions = options.hoverAfter === undefined
    ? options : { ...options, hoverAfter: Math.max(0, options.hoverAfter - first.t) };
  const after = firstMotionChange(first.x, first.y, rx, ry, radius, next.t, tiles, reflectedOptions);
  track.points.push(after
    ? { x: first.x + rx * after.t, y: first.y + ry * after.t }
    : { x: next.x, y: next.y });
  return track;
}

/** Single centered-ball entry point. The reflected segment is a guide, not a second target lock. */
export function castAimRay(
  originX: number, originY: number, targetX: number, targetY: number,
  tiles: readonly Tile[], reflectionEmphasis = BASE_REFLECTION_EMPHASIS,
): AimPreview {
  const angle = getAimAngle(originX, originY, targetX, targetY);
  if (angle === null) return { valid: false, angle: 0, points: [] };
  const track = traceAimTrack({ originX, angle, radius: BALL_RADIUS, barrel: 0 }, tiles, {}, originY);
  return { valid: true, angle, points: track.points, tracks: [track], reflectionEmphasis };
}
