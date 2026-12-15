import {
  AimPreview,
  BALL_RADIUS,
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
const AIM_BOUNCE_LENGTH = 160;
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

function rayCastFirstHit(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  tiles: Tile[],
  maxT: number,
  includeFloor: boolean
): RayHit | null {
  let best: RayHit | null = null;
  let bestT = maxT;

  const tryWall = (t: number, nx: number, ny: number): void => {
    if (t >= 0 && t < bestT) {
      bestT = t;
      best = {
        t,
        x: ox + t * dx,
        y: oy + t * dy,
        nx,
        ny,
      };
    }
  };

  if (dx < -1e-9) {
    tryWall((BALL_RADIUS - ox) / dx, 1, 0);
  } else if (dx > 1e-9) {
    tryWall((BOARD_WIDTH - BALL_RADIUS - ox) / dx, -1, 0);
  }

  if (dy < -1e-9) {
    tryWall((BALL_RADIUS - oy) / dy, 0, 1);
  } else if (includeFloor && dy > 1e-9) {
    tryWall((LAUNCH_Y - oy) / dy, 0, -1);
  }

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const kind = tile.kind;

    if (kind === 'square' || kind === 'bomb' || kind === 'boss_core') {
      const rect = tileRect(tile);
      const verts: Point2D[] = [
        { x: rect.x, y: rect.y },
        { x: rect.x + rect.w, y: rect.y },
        { x: rect.x + rect.w, y: rect.y + rect.h },
        { x: rect.x, y: rect.y + rect.h },
      ];
      const hit = rayCastConvexPolygon(ox, oy, dx, dy, verts, BALL_RADIUS, bestT);
      if (hit) {
        bestT = hit.t;
        best = hit;
      }
    } else if (kind === 'tri_tl' || kind === 'tri_tr' || kind === 'tri_bl' || kind === 'tri_br') {
      const rect = tileRect(tile);
      const verts = triangleVertices(rect.x, rect.y, rect.w, kind);
      const hit = rayCastConvexPolygon(ox, oy, dx, dy, verts, BALL_RADIUS, bestT);
      if (hit) {
        bestT = hit.t;
        best = hit;
      }
    } else if (kind === 'bumper') {
      const rect = tileRect(tile);
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      const hit = rayCastCircle(ox, oy, dx, dy, cx, cy, CELL_SIZE * 0.34 + BALL_RADIUS, bestT);
      if (hit) {
        bestT = hit.t;
        best = hit;
      }
    }
  }

  return best;
}

/** Cast an aim ray from launcher and compute a single-bounce trajectory preview. */
export function castAimRay(
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  tiles: Tile[],
  bounceLength = AIM_BOUNCE_LENGTH,
): AimPreview {
  if (
    !Number.isFinite(originX) ||
    !Number.isFinite(originY) ||
    !Number.isFinite(targetX) ||
    !Number.isFinite(targetY)
  ) {
    return { valid: false, angle: 0, points: [] };
  }

  const dx = targetX - originX;
  const dy = targetY - originY;
  const dist = Math.hypot(dx, dy);

  if (dist < 6 || dy >= -MIN_AIM_SIN * dist) {
    return { valid: false, angle: 0, points: [] };
  }

  const dirX = dx / dist;
  const dirY = dy / dist;
  const angle = Math.atan2(dy, dx);
  const origin: Point2D = { x: originX, y: originY };

  const hit1 = rayCastFirstHit(originX, originY, dirX, dirY, tiles, Infinity, false);
  if (!hit1) {
    return {
      valid: true,
      angle,
      points: [
        origin,
        { x: originX + dirX * bounceLength, y: originY + dirY * bounceLength },
        { x: originX + dirX * bounceLength, y: originY + dirY * bounceLength },
      ],
    };
  }

  const reflected = reflectVelocity(dirX, dirY, hit1.nx, hit1.ny);
  const rLen = Math.hypot(reflected.vx, reflected.vy) || 1;
  const rDirX = reflected.vx / rLen;
  const rDirY = reflected.vy / rLen;

  const hit2 = rayCastFirstHit(hit1.x, hit1.y, rDirX, rDirY, tiles, bounceLength, true);
  const end2: Point2D = hit2
    ? { x: hit2.x, y: hit2.y }
    : { x: hit1.x + rDirX * bounceLength, y: hit1.y + rDirY * bounceLength };

  return {
    valid: true,
    angle,
    points: [origin, { x: hit1.x, y: hit1.y }, end2],
  };
}
