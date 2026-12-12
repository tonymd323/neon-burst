import { describe, expect, it } from 'vitest';
import {
  BALL_RADIUS,
  BASE_BALL_SPEED,
  BOARD_WIDTH,
  CELL_SIZE,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  LAUNCH_Y,
  type Tile,
} from '../src/game/types';
import {
  castAimRay,
  collideCircleAABB,
  collideCircleCircle,
  collideCircleTriangle,
  enforceMinVerticalVelocity,
  reflectVelocity,
  tileRect,
} from '../src/game/physics';

function makeTile(overrides: Partial<Tile> & Pick<Tile, 'kind' | 'col' | 'row'>): Tile {
  return {
    id: 1,
    widthCells: 1,
    heightCells: 1,
    hp: 10,
    maxHp: 10,
    value: 1,
    hue: 185,
    hitFlash: 0,
    squash: 0,
    triggeredThisTurn: false,
    ...overrides,
  };
}

describe('physics geometry & collision', () => {
  it('computes tileRect matching the 2px inset cell contract', () => {
    const single = tileRect({ col: 2, row: 3, widthCells: 1, heightCells: 1 });
    expect(single).toEqual({
      x: GRID_OFFSET_X + 2 * CELL_SIZE + 2,
      y: GRID_OFFSET_Y + 3 * CELL_SIZE + 2,
      w: CELL_SIZE - 4,
      h: CELL_SIZE - 4,
    });

    const boss = tileRect({ col: 3, row: 1, widthCells: 2, heightCells: 2 });
    expect(boss).toEqual({
      x: GRID_OFFSET_X + 3 * CELL_SIZE + 2,
      y: GRID_OFFSET_Y + 1 * CELL_SIZE + 2,
      w: 2 * CELL_SIZE - 4,
      h: 2 * CELL_SIZE - 4,
    });
  });

  describe('collideCircleAABB', () => {
    const rx = 100;
    const ry = 100;
    const rw = 42;
    const rh = 42;
    const r = BALL_RADIUS;

    it('detects horizontal and vertical face collisions with unit outward normals', () => {
      const leftHit = collideCircleAABB(rx - 4, ry + 21, r, rx, ry, rw, rh);
      expect(leftHit.collided).toBe(true);
      expect(leftHit.nx).toBeCloseTo(-1, 5);
      expect(leftHit.ny).toBeCloseTo(0, 5);
      expect(leftHit.penetration).toBeCloseTo(r - 4, 5);

      const rightHit = collideCircleAABB(rx + rw + 4, ry + 21, r, rx, ry, rw, rh);
      expect(rightHit.collided).toBe(true);
      expect(rightHit.nx).toBeCloseTo(1, 5);
      expect(rightHit.ny).toBeCloseTo(0, 5);
      expect(rightHit.penetration).toBeCloseTo(r - 4, 5);

      const topHit = collideCircleAABB(rx + 21, ry - 4, r, rx, ry, rw, rh);
      expect(topHit.collided).toBe(true);
      expect(topHit.nx).toBeCloseTo(0, 5);
      expect(topHit.ny).toBeCloseTo(-1, 5);
      expect(topHit.penetration).toBeCloseTo(r - 4, 5);

      const bottomHit = collideCircleAABB(rx + 21, ry + rh + 4, r, rx, ry, rw, rh);
      expect(bottomHit.collided).toBe(true);
      expect(bottomHit.nx).toBeCloseTo(0, 5);
      expect(bottomHit.ny).toBeCloseTo(1, 5);
      expect(bottomHit.penetration).toBeCloseTo(r - 4, 5);
    });

    it('detects corner collision with diagonal normal', () => {
      const cornerHit = collideCircleAABB(rx - 3, ry - 3, r, rx, ry, rw, rh);
      expect(cornerHit.collided).toBe(true);
      expect(cornerHit.nx).toBeCloseTo(-Math.SQRT1_2, 4);
      expect(cornerHit.ny).toBeCloseTo(-Math.SQRT1_2, 4);
      expect(cornerHit.penetration).toBeCloseTo(r - Math.hypot(3, 3), 4);
    });

    it('returns collided=false when separated beyond radius', () => {
      const missFace = collideCircleAABB(rx - 8, ry + 21, r, rx, ry, rw, rh);
      expect(missFace.collided).toBe(false);

      const missCorner = collideCircleAABB(rx - 4, ry - 4, r, rx, ry, rw, rh);
      // distance = sqrt(32) ~= 5.657 > 5.5
      expect(missCorner.collided).toBe(false);
    });
  });

  describe('collideCircleTriangle & reflectVelocity', () => {
    const rx = 100;
    const ry = 100;
    const size = 42;
    const r = BALL_RADIUS;
    const midX = rx + size / 2;
    const midY = ry + size / 2;

    it('tri_tl hypotenuse yields (+SQRT1_2, +SQRT1_2) normal and reflects upward shot rightward', () => {
      const hit = collideCircleTriangle(midX + 2, midY + 2, r, rx, ry, size, 'tri_tl');
      expect(hit.collided).toBe(true);
      expect(hit.nx).toBeCloseTo(Math.SQRT1_2, 4);
      expect(hit.ny).toBeCloseTo(Math.SQRT1_2, 4);

      const reflected = reflectVelocity(0, -BASE_BALL_SPEED, hit.nx, hit.ny);
      expect(reflected.vx).toBeCloseTo(BASE_BALL_SPEED, 3);
      expect(reflected.vy).toBeCloseTo(0, 3);
    });

    it('tri_tr hypotenuse yields (-SQRT1_2, +SQRT1_2) normal and reflects upward shot leftward', () => {
      const hit = collideCircleTriangle(midX - 2, midY + 2, r, rx, ry, size, 'tri_tr');
      expect(hit.collided).toBe(true);
      expect(hit.nx).toBeCloseTo(-Math.SQRT1_2, 4);
      expect(hit.ny).toBeCloseTo(Math.SQRT1_2, 4);

      const reflected = reflectVelocity(0, -BASE_BALL_SPEED, hit.nx, hit.ny);
      expect(reflected.vx).toBeCloseTo(-BASE_BALL_SPEED, 3);
      expect(reflected.vy).toBeCloseTo(0, 3);
    });

    it('tri_bl hypotenuse yields (+SQRT1_2, -SQRT1_2) normal and reflects downward shot rightward', () => {
      const hit = collideCircleTriangle(midX + 2, midY - 2, r, rx, ry, size, 'tri_bl');
      expect(hit.collided).toBe(true);
      expect(hit.nx).toBeCloseTo(Math.SQRT1_2, 4);
      expect(hit.ny).toBeCloseTo(-Math.SQRT1_2, 4);

      const reflected = reflectVelocity(0, BASE_BALL_SPEED, hit.nx, hit.ny);
      expect(reflected.vx).toBeCloseTo(BASE_BALL_SPEED, 3);
      expect(reflected.vy).toBeCloseTo(0, 3);
    });

    it('tri_br hypotenuse yields (-SQRT1_2, -SQRT1_2) normal and reflects downward shot leftward', () => {
      const hit = collideCircleTriangle(midX - 2, midY - 2, r, rx, ry, size, 'tri_br');
      expect(hit.collided).toBe(true);
      expect(hit.nx).toBeCloseTo(-Math.SQRT1_2, 4);
      expect(hit.ny).toBeCloseTo(-Math.SQRT1_2, 4);

      const reflected = reflectVelocity(0, BASE_BALL_SPEED, hit.nx, hit.ny);
      expect(reflected.vx).toBeCloseTo(-BASE_BALL_SPEED, 3);
      expect(reflected.vy).toBeCloseTo(0, 3);
    });

    it('returns collided=false when circle is outside triangle hypotenuse', () => {
      const miss = collideCircleTriangle(midX + 10, midY + 10, r, rx, ry, size, 'tri_tl');
      expect(miss.collided).toBe(false);
    });
  });

  it('collideCircleCircle resolves bumper hits accurately', () => {
    const hit = collideCircleCircle(110, 100, 5.5, 100, 100, 14);
    expect(hit.collided).toBe(true);
    expect(hit.nx).toBeCloseTo(1, 5);
    expect(hit.ny).toBeCloseTo(0, 5);
    expect(hit.penetration).toBeCloseTo(9.5, 5);

    const miss = collideCircleCircle(130, 100, 5.5, 100, 100, 14);
    expect(miss.collided).toBe(false);
  });

  describe('enforceMinVerticalVelocity', () => {
    it('nudges nearly-horizontal positive vy so |vy| >= speed * 0.08 while preserving speed', () => {
      const inputSpeed = Math.hypot(680, 1);
      const nudged = enforceMinVerticalVelocity(680, 1, 0.08);
      const outputSpeed = Math.hypot(nudged.vx, nudged.vy);

      expect(Math.abs(nudged.vy)).toBeGreaterThanOrEqual(outputSpeed * 0.08 - 1e-4);
      expect(outputSpeed).toBeCloseTo(inputSpeed, 3);
      expect(nudged.vx).toBeGreaterThan(0);
      expect(nudged.vy).toBeGreaterThan(0);
    });

    it('nudges nearly-horizontal negative vy preserving upward direction and speed', () => {
      const inputSpeed = Math.hypot(-680, -1);
      const nudged = enforceMinVerticalVelocity(-680, -1, 0.08);
      const outputSpeed = Math.hypot(nudged.vx, nudged.vy);

      expect(Math.abs(nudged.vy)).toBeGreaterThanOrEqual(outputSpeed * 0.08 - 1e-4);
      expect(outputSpeed).toBeCloseTo(inputSpeed, 3);
      expect(nudged.vx).toBeLessThan(0);
      expect(nudged.vy).toBeLessThan(0);
    });

    it('leaves sufficiently steep velocities unchanged', () => {
      const res = enforceMinVerticalVelocity(400, -500, 0.08);
      expect(res.vx).toBeCloseTo(400, 5);
      expect(res.vy).toBeCloseTo(-500, 5);
    });
  });

  describe('castAimRay', () => {
    it('rejects downward and too-flat aims with valid=false', () => {
      const downward = castAimRay(BOARD_WIDTH / 2, LAUNCH_Y, BOARD_WIDTH / 2 + 40, LAUNCH_Y + 50, []);
      expect(downward.valid).toBe(false);
      expect(downward.points).toEqual([]);

      const flat = castAimRay(BOARD_WIDTH / 2, LAUNCH_Y, BOARD_WIDTH / 2 + 120, LAUNCH_Y - 5, []);
      expect(flat.valid).toBe(false);
      expect(flat.points).toEqual([]);
    });

    it('casts upward ray against left and right walls returning 3 points [origin, hit1, reflectedEnd]', () => {
      const leftAim = castAimRay(200, LAUNCH_Y, 100, LAUNCH_Y - 120, []);
      expect(leftAim.valid).toBe(true);
      expect(leftAim.points).toHaveLength(3);
      expect(leftAim.points[0]).toEqual({ x: 200, y: LAUNCH_Y });
      expect(leftAim.points[1].x).toBeCloseTo(BALL_RADIUS, 1);
      expect(leftAim.points[1].y).toBeLessThan(LAUNCH_Y);
      expect(leftAim.points[2].x).toBeGreaterThan(leftAim.points[1].x);
      expect(leftAim.points[2].y).toBeLessThan(leftAim.points[1].y);

      const rightAim = castAimRay(200, LAUNCH_Y, 300, LAUNCH_Y - 120, []);
      expect(rightAim.valid).toBe(true);
      expect(rightAim.points).toHaveLength(3);
      expect(rightAim.points[1].x).toBeCloseTo(BOARD_WIDTH - BALL_RADIUS, 1);
      expect(rightAim.points[2].x).toBeLessThan(rightAim.points[1].x);
      expect(rightAim.points[2].y).toBeLessThan(rightAim.points[1].y);
    });

    it('hits a square brick and reflects downward', () => {
      const brick = makeTile({ id: 10, kind: 'square', col: 4, row: 4 });
      const rect = tileRect(brick);
      const targetX = rect.x + rect.w / 2;
      const targetY = rect.y + rect.h / 2;

      const aim = castAimRay(targetX, LAUNCH_Y, targetX, targetY, [brick]);
      expect(aim.valid).toBe(true);
      expect(aim.points).toHaveLength(3);
      expect(aim.points[0].x).toBeCloseTo(targetX, 3);
      expect(aim.points[0].y).toBeCloseTo(LAUNCH_Y, 3);
      expect(aim.points[1].y).toBeCloseTo(rect.y + rect.h + BALL_RADIUS, 1);
      // Reflected ray bounces back downward from the bottom face of the brick
      expect(aim.points[2].y).toBeGreaterThan(aim.points[1].y);
    });
  });
});
