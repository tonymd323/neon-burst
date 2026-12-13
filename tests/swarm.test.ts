import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import {
  BALL_RADIUS, CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y,
  type GameEvent, type Tile, type TileKind,
} from '../src/game/types';
import { createMulberry32 } from '../src/game/waveGenerator';

function tile(id: number, kind: TileKind, col: number, row: number, hp = 100): Tile {
  return {
    id, kind, col, row, hp, maxHp: hp, widthCells: 1, heightCells: 1,
    value: 1, hue: 160, hitFlash: 0, squash: 0, triggeredThisTurn: false,
  };
}

const centerX = (col: number) => GRID_OFFSET_X + (col + 0.5) * CELL_SIZE;
const centerY = (row: number) => GRID_OFFSET_Y + (row + 0.5) * CELL_SIZE;
const bottom = (row: number) => GRID_OFFSET_Y + (row + 1) * CELL_SIZE - 2 + BALL_RADIUS;

function volley(tiles: Tile[]) {
  const events: GameEvent[] = [];
  const engine = new GameEngine(ev => events.push(ev));
  engine.startGame('roguelite');
  engine.toggleFastForward();
  engine.board.tiles = tiles;
  engine.updateAim(200, 150);
  expect(engine.launchAim()).toBe(true);
  const ball = (index: number, x: number, y: number) => {
    Object.assign(engine.balls[index]!, { active: true, x, y, vx: 0, vy: -300, damage: 4 });
  };
  return { engine, ball, events };
}

describe('dense volleys', () => {
  // Replay the same 60 frames as the original full-board collision scan.
  // Check outcomes instead of machine-dependent timing thresholds.
  it.each([
    { speed: 1, hits: 1923, arcs: 167, score: 8029, combo: 1756, ballsInFlight: 233 },
    { speed: 2.5, hits: 3914, arcs: 342, score: 16321, combo: 3572, ballsInFlight: 194 },
  ])('preserves the 240-ball replay at $speed×', expected => {
    let hits = 0, arcs = 0;
    const engine = new GameEngine(ev => {
      if (ev.type === 'brick_hit') hits++;
      if (ev.type === 'lightning_arc') arcs++;
    });
    engine.startGame('roguelite', { promptStarter: true });
    engine.selectStarterCore('thunder_core');
    if (expected.speed > 1) engine.toggleFastForward();
    engine.board.tiles.length = 0;
    for (let row = 1; row <= 8; row++) {
      for (let col = 0; col < 8; col++) {
        if (row === 4 || row === 5 || (row + col) % 7 === 4) continue;
        const kind = (row + col) % 6 === 0 ? 'tri_tl' : 'square';
        engine.board.tiles.push(tile(100 + row * 8 + col, kind, col, row, 100000));
      }
    }
    engine.updateAim(200, 150);
    expect(engine.launchAim()).toBe(true);
    const random = createMulberry32(74359);
    const roll = vi.spyOn(Math, 'random').mockImplementation(random);
    try {
      for (let i = 0; i < 240; i++) {
        Object.assign(engine.balls[i]!, {
          active: true, x: 35 + 330 * random(), y: 250 + 63 * random(), damage: 4,
          vx: (i % 2 ? -1 : 1) * (i % 5 ? 408 : 544),
          vy: (i % 4 < 2 ? -1 : 1) * (i % 5 ? 544 : 408),
        });
      }
      for (let frame = 0; frame < 60; frame++) engine.update(1 / 60);
    } finally {
      roll.mockRestore();
    }
    const { score, combo, ballsInFlight } = engine.getSnapshot();
    expect({ speed: expected.speed, hits, arcs, score, combo, ballsInFlight }).toEqual(expected);
    expect(engine.board.tiles.reduce((total, t) => total + t.hp, 0)).toBe(4200000 - expected.score);
  });

  it('keeps a queued shot when every slot is busy and resumes when one frees up', () => {
    const { engine, ball } = volley([]);
    const pending = engine.getSnapshot().ballsPendingLaunch;
    for (let i = 0; i < engine.balls.length; i++) ball(i, 200, 450);
    engine.update(1 / 60);
    expect(engine.getSnapshot().ballsPendingLaunch).toBe(pending);
    engine.balls[2]!.active = false;
    engine.update(1 / 60);
    expect(engine.getSnapshot().ballsPendingLaunch).toBe(pending - 1);
    expect(engine.balls[2]!.active).toBe(true);
  });

  it('collects a shared pickup once even when the bonus ball starts inside it', () => {
    const { engine, ball, events } = volley([tile(10, 'add_ball', 3, 5)]);
    const initial = engine.getSnapshot().totalBalls;
    for (let i = 0; i < 120; i++) ball(i, centerX(3), centerY(5));
    engine.update(0.001);
    expect(events.filter(e => e.type === 'pickup_ball')).toHaveLength(1);
    expect(engine.board.tiles).toHaveLength(0);
    expect(engine.getSnapshot().totalBalls).toBe(initial + 1);
  });

  it('does not bounce off targets destroyed earlier in the same step by a laser and two bombs', () => {
    const { engine, ball, events } = volley([
      tile(10, 'laser_h', 0, 4), tile(11, 'bomb', 2, 4, 1),
      tile(12, 'bomb', 3, 4, 5), tile(13, 'square', 4, 4, 4),
    ]);
    ball(0, centerX(0), centerY(4));
    ball(1, centerX(4), bottom(4));
    engine.update(0.001);
    expect(events.filter(e => e.type === 'bomb_explode')).toHaveLength(2);
    expect(engine.board.tiles.map(t => t.kind)).toEqual(['laser_h']);
    expect(engine.balls[1]!.vy).toBeLessThan(0);
  });

  it('hits a 2×2 boss once at its seam and sees the new phase hazard immediately', () => {
    const boss: Tile = { ...tile(10, 'boss_core', 3, 1), widthCells: 2, heightCells: 2,
      hp: 51, bossArchetype: 'sovereign' };
    const { engine, ball, events } = volley([boss]);
    ball(0, 200, bottom(2));
    ball(1, centerX(2), centerY(5));
    engine.update(0.001);
    expect(events.filter(e => e.type === 'brick_hit')).toHaveLength(1);
    expect(events.filter(e => e.type === 'boss_phase')).toHaveLength(1);
    expect(events.filter(e => e.type === 'black_hole_swallow')).toHaveLength(1);
    expect(engine.balls[1]!.active).toBe(false);
  });

  it('breaks a tie between adjacent targets in original placement order', () => {
    const { engine, ball, events } = volley([tile(10, 'square', 4, 4), tile(11, 'square', 3, 4)]);
    ball(0, 200, bottom(4) - 0.5);
    engine.update(0.001);
    expect(events.find(ev => ev.type === 'brick_hit')).toMatchObject({ x: centerX(4) });
  });
});

describe('quick finish', () => {
  it.each([1, 2.5])('keeps pending shots, damage and score at %s×', speed => {
    const play = (skip: boolean) => {
      const { engine } = volley([tile(90, 'square', 3, 4, 500), tile(91, 'square', 4, 4, 500)]);
      if (speed === 1) engine.toggleFastForward();
      const rng = vi.spyOn(Math, 'random').mockImplementation(createMulberry32(54));
      try {
        if (skip) engine.quickFinishVolley();
        for (let i = 0; i < 2000 && engine.getSnapshot().phase === 'FIRING'; i++) engine.update(1 / 60);
        const { score, wave, phase, fastForward, totalBalls, finishingVolley } = engine.getSnapshot();
        expect(score).toBeGreaterThan(0);
        expect(wave).toBe(2);
        expect(finishingVolley).toBe(false);
        return { score, wave, phase, fastForward, totalBalls, hp: engine.board.tiles.filter(t => t.id >= 90).map(t => t.hp) };
      } finally {
        rng.mockRestore();
      }
    };
    expect(play(true)).toEqual(play(false));
  });

  it('bounds a trapped ball even on repeated taps and resolves exactly one turn', () => {
    const { engine, ball, events } = volley([]);
    ball(0, 180, 390);
    engine.balls[0]!.vy = 0;
    for (let i = 0; i < 750 && engine.getSnapshot().phase === 'FIRING'; i++) {
      engine.quickFinishVolley();
      engine.update(1 / 60);
    }
    engine.quickFinishVolley();
    expect(engine.getSnapshot()).toMatchObject({
      wave: 2, phase: 'AIMING', ballsInFlight: 0, ballsPendingLaunch: 0, finishingVolley: false,
    });
    expect(events.filter(ev => ev.type === 'wave_clear')).toHaveLength(1);
    expect(events.some(ev => ev.type === 'game_over')).toBe(false);
  });
});
