import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import {
  BALL_RADIUS, BOARD_WIDTH, GRID_OFFSET_X, GRID_OFFSET_Y, CELL_SIZE, LAUNCH_Y,
  type EquipId, type GameEvent, type Tile, type WeaponRemodelId,
} from '../src/game/types';
import { BLACK_HOLE_RADIUS, castAimRay, getAimAngle, tileRect, traceAimTrack } from '../src/game/physics';

function tile(id: number, kind: Tile['kind'], col: number, row: number, more: Partial<Tile> = {}): Tile {
  return {
    id, kind, col, row, widthCells: 1, heightCells: 1, hp: 200, maxHp: 200, value: 1,
    hue: 185, hitFlash: 0, squash: 0, triggeredThisTurn: false, ...more,
  };
}

function boot(weapon: EquipId = 'splat_nozzle', remodels: WeaponRemodelId[] = [], mode: 'roguelite' | 'zen' = 'roguelite') {
  const events: GameEvent[] = [];
  const engine = new GameEngine(ev => events.push(ev));
  const meta = engine.getMetaState();
  engine.restoreProgress({ ...meta, equippedWeapon: weapon, equipLevels: { ...meta.equipLevels, [weapon]: 1 } });
  engine.startGame(mode);
  Object.assign(engine, { weaponRemodels: remodels });
  engine.board.tiles.splice(0);
  return { engine, events };
}

function actualUntil(engine: GameEngine, stop: () => boolean): void {
  for (let i = 0; i < 200 && engine.getSnapshot().phase === 'FIRING' && !stop(); i++) engine.update(1 / 60);
  expect(stop()).toBe(true);
}

describe('WeChat aim preview and first-ball physics', () => {
  it.each([
    ['splat_nozzle', [], 1],
    ['heavy_roller', [], 1.16],
    ['splat_nozzle', ['remodel_heavy_slug'], 1.25],
    ['heavy_roller', ['remodel_heavy_slug'], 1.16 * 1.25],
  ] as const)('uses real radius and contact for %s / %j', (weapon, remodels, radiusScale) => {
    const target = tile(1, 'square', 4, 6);
    const behind = tile(2, 'square', 4, 1);
    const { engine, events } = boot(weapon, [...remodels]);
    engine.board.tiles.push(target, behind);
    const x = tileRect(target).x + 18;
    Object.assign(engine, { launchX: x });
    engine.updateAim(x, 210);
    const track = engine.aimPreview.tracks![0]!;
    const r = BALL_RADIUS * radiusScale;
    expect(track.radius).toBeCloseTo(r, 9);
    expect(track.first).toEqual({ kind: 'brick', tileId: target.id });
    expect(track.points[1]).toEqual({ x, y: tileRect(target).y + tileRect(target).h + r });
    expect(engine.launchAim()).toBe(true);
    actualUntil(engine, () => events.some(ev => ev.type === 'brick_hit'));
    const hit = events.find(ev => ev.type === 'brick_hit')!;
    expect(hit.y).toBe(GRID_OFFSET_Y + (6 + 0.5) * CELL_SIZE);
    expect(engine.balls.find(b => b.active)?.radius).toBeCloseTo(r, 9);
    expect(target.hp).toBeLessThan(target.maxHp);
    expect(behind.hp).toBe(behind.maxHp);
  });

  it('does not draw the old small-ball miss for a heavy plus slug corner graze that actually hits', () => {
    const target = tile(11, 'square', 4, 6);
    const x = tileRect(target).x - 6.8;
    const ordinary = boot();
    ordinary.engine.board.tiles.push({ ...target });
    Object.assign(ordinary.engine, { launchX: x });
    ordinary.engine.updateAim(x, 200);
    expect(ordinary.engine.aimPreview.tracks![0]!.first?.kind).toBe('ceiling');

    const heavy = boot('heavy_roller', ['remodel_heavy_slug']);
    heavy.engine.board.tiles.push(target);
    Object.assign(heavy.engine, { launchX: x });
    heavy.engine.updateAim(x, 200);
    expect(heavy.engine.aimPreview.tracks![0]!.first?.tileId).toBe(target.id);
    expect(heavy.engine.aimPreview.tracks![0]!.uncertainty).toBe('corner');
    expect(heavy.engine.aimPreview.tracks![0]!.points).toHaveLength(2);
    expect(heavy.engine.launchAim()).toBe(true);
    actualUntil(heavy.engine, () => heavy.events.some(ev => ev.type === 'brick_hit'));
    expect(target.hp).toBeLessThan(target.maxHp);
  });

  it('shows distinct real dual muzzles; cosmetic dual equipped in Zen still has one centered physics rail', () => {
    const dual = boot('dual_squelcher').engine;
    dual.updateAim(200, 50);
    const tracks = dual.aimPreview.tracks!;
    expect(tracks.map(t => [t.barrel, t.points[0]!.x])).toEqual([[-1, 193], [1, 207]]);
    dual.launchAim();
    actualUntil(dual, () => dual.balls.some(b => b.active && b.launchSide === 1));
    expect(dual.balls.filter(b => b.active).slice(0, 2).map(b => [b.launchSide, b.x])).toEqual([[-1,193], [1,207]]);

    const zen = boot('dual_squelcher', [], 'zen').engine;
    zen.updateAim(200, 50);
    expect(zen.aimPreview.tracks!.map(t => [t.barrel, t.points[0]!.x])).toEqual([[0, 200]]);
    zen.launchAim();
    actualUntil(zen, () => zen.balls.some(b => b.active));
    expect(zen.balls.find(b => b.active)!.launchSide).toBe(0);
  });

  it('only shows the left barrel when the real volley contains one main shot', () => {
    const { engine } = boot('dual_squelcher');
    Object.assign(engine, { totalBalls: 1 });
    engine.updateAim(200, 50);
    expect(engine.aimPreview.tracks!.map(t => t.barrel)).toEqual([-1]);
  });

  it('shows the real six repeating lanes of dual fan spread, not phantom center-cannon shots', () => {
    const { engine } = boot('dual_squelcher', ['remodel_scatter_fan']);
    engine.updateAim(200, 45);
    expect(engine.aimPreview.tracks).toHaveLength(6);
    expect(engine.aimPreview.tracks!.map(t => t.points[0]!.x)).toEqual([193, 207, 193, 207, 193, 207]);
    expect(engine.aimPreview.tracks!.map(t => {
      const dx = t.points[1]!.x - t.points[0]!.x;
      return Math.abs(dx) < 1e-8 ? 0 : Math.sign(dx);
    })).toEqual([0, -1, 1, 0, -1, 1]);
  });

  it.each([-1, 1])('keeps a playable 7.1° bank (%s), hits the radius-correct wall and shows the full first reflection', side => {
    const { engine } = boot('heavy_roller', ['remodel_heavy_slug']);
    const x = side === -1 ? 28 : BOARD_WIDTH - 28;
    const angle = (side === -1 ? -Math.PI + 7.1 * Math.PI / 180 : -7.1 * Math.PI / 180);
    Object.assign(engine, { launchX: x });
    expect(getAimAngle(x, LAUNCH_Y, x + 100 * side, LAUNCH_Y - 100 * Math.tan(6.9*Math.PI/180))).toBeNull();
    engine.updateAim(x + 100 * Math.cos(angle), LAUNCH_Y + 100 * Math.sin(angle));
    const track = engine.aimPreview.tracks![0]!;
    expect(track.first?.kind).toBe(side === -1 ? 'left_wall' : 'right_wall');
    expect(track.points[1]!.x).toBeCloseTo(side === -1 ? track.radius : BOARD_WIDTH - track.radius, 8);
    expect(track.points[2]!.x).toBeCloseTo(side === -1 ? BOARD_WIDTH - track.radius : track.radius, 8);
    expect(track.points[2]!.y).toBeLessThan(track.points[1]!.y);
    engine.launchAim();
    actualUntil(engine, () => engine.balls.some(b => b.active && b.wallBounced));
    expect(Math.sign(engine.balls.find(b => b.active && b.wallBounced)!.vx)).toBe(-side);
  });

  it('stops on a live black hole in front of a solid, skips dead bricks, and confirms real swallow', () => {
    const hole = tile(1, 'black_hole', 3, 6, { hp: 0, maxHp: 0 });
    const rear = tile(2, 'square', 3, 3);
    const gone = tile(3, 'square', 3, 8, { hp: 0 });
    const { engine, events } = boot();
    engine.board.tiles.push(hole, rear, gone);
    const x = GRID_OFFSET_X + (3.5 * CELL_SIZE);
    Object.assign(engine, { launchX: x });
    engine.updateAim(x, 180);
    const track = engine.aimPreview.tracks![0]!;
    expect(track.first).toEqual({ kind: 'black_hole', tileId: hole.id });
    expect(track.points).toHaveLength(2);
    expect(track.points[1]!.y).toBeCloseTo(GRID_OFFSET_Y + 6.5 * CELL_SIZE + BLACK_HOLE_RADIUS + BALL_RADIUS, 9);
    engine.launchAim();
    actualUntil(engine, () => events.some(ev => ev.type === 'black_hole_swallow'));
    expect(events.some(ev => ev.type === 'brick_hit')).toBe(false);
    expect(rear.hp).toBe(rear.maxHp);
  });

  it('suppresses false reticles at seams and keeps genuine triangle reflections directionally correct', () => {
    const x = GRID_OFFSET_X + CELL_SIZE * 4;
    const left = tile(1, 'square', 3, 6);
    const right = tile(2, 'square', 4, 6);
    const seam = castAimRay(x, LAUNCH_Y, x, 200, [left, right]).tracks![0]!;
    expect(seam.first).toBeUndefined();
    expect(seam.uncertainty).toBe('edge');
    expect(seam.points).toHaveLength(2);

    const tri = tile(3, 'tri_tl', 3, 5);
    const center = tileRect(tri).x + tileRect(tri).w / 2;
    const triTrack = castAimRay(center, LAUNCH_Y, center, 100, [tri]).tracks![0]!;
    expect(triTrack.first?.tileId).toBe(tri.id);
    expect(triTrack.points).toHaveLength(3);
    expect(triTrack.points[2]!.x).toBeCloseTo(BOARD_WIDTH - BALL_RADIUS, 6);
  });

  it('makes no target promise after actual gravity/boomerang/board devices or a possible pierced first brick', () => {
    const rear = tile(1, 'square', 4, 3, { isElite: true });
    const x = tileRect(rear).x + tileRect(rear).w / 2;
    const { engine } = boot();
    engine.board.tiles.push(rear);
    Object.assign(engine, { launchX: x, perks: { ...engine.getSnapshot().perks, gravity_well_shot: 1 } });
    engine.updateAim(x, 75);
    const gravity = engine.aimPreview.tracks![0]!;
    expect(gravity.uncertainty).toBe('gravity');
    expect(gravity.first).toBeUndefined();
    expect(gravity.points[1]!.y).toBeCloseTo(GRID_OFFSET_Y + 3.5 * CELL_SIZE + 120, 7);

    const trajectory = { originX: x, angle: -Math.PI / 2, radius: BALL_RADIUS, barrel: 0 } as const;
    const near = tile(2, 'square', 4, 8);
    expect(traceAimTrack(trajectory, [rear, near], { gravity: true }).first?.tileId).toBe(near.id);
    const arc = traceAimTrack(trajectory, [rear], { returnArc: true });
    expect(arc.uncertainty).toBe('return_arc');
    expect(arc.first).toBeUndefined();
    expect(arc.points[1]!.y).toBe(288);

    const beam = tile(3, 'laser_h', 4, 8);
    expect(traceAimTrack(trajectory, [rear, beam]).uncertainty).toBe('device');
    const pierce = traceAimTrack(trajectory, [near, rear], { mayPierce: true });
    expect(pierce.first?.tileId).toBe(near.id);
    expect(pierce.points).toHaveLength(2);
    expect(pierce.uncertainty).toBe('pierce');
  });

  it('does not consume combat RNG, damage, charge, or tiles during repeated aiming', () => {
    const { engine } = boot('dual_squelcher', ['remodel_scatter_fan']);
    engine.board.tiles.push(tile(1, 'square', 4, 6), tile(2, 'black_hole', 2, 2));
    const snap = engine.getSnapshot();
    const before = JSON.stringify(engine.board.tiles);
    const original = Math.random;
    Math.random = () => { throw new Error('Aim preview called the game RNG'); };
    try {
      for (let i = 0; i < 45; i++) engine.updateAim(20 + i * 8, 246);
    } finally {
      Math.random = original;
    }
    expect(engine.getSnapshot().overdriveCharge).toBe(snap.overdriveCharge);
    expect(engine.getSnapshot().score).toBe(snap.score);
    expect(JSON.stringify(engine.board.tiles)).toBe(before);
  });
});
