import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { BALL_RADIUS, BOARD_WIDTH, LAUNCH_Y, type EquipId, type HeroId, type Tile } from '../src/game/types';
import { GameEngine as Practice } from '../src/practice/p2/game/engine';
import { COMBAT_RULESET } from '../src/practice/p2/game/ruleset';
import { WEEKLY_SHOT_PUZZLES } from '../src/practice/p2/game/weeklyShotPuzzles';
import { leadGuide } from '../src/render/leadGuide';

function protocol(weapon: EquipId, buffs: string[] = [], hero: HeroId = 'inkling_ace') {
  const e = new GameEngine();
  e.unlockProtocol();
  expect(e.startProtocol({ levels: {}, buffs, weapon, hero, seed: 77 })).toBe(true);
  e.selectStarterCore('fusion_core');
  e.board.tiles = [];
  return e;
}
function obstacle(kind: Tile['kind']): Tile {
  return { id: 1, col: 3, row: 5, kind, hp: 1, maxHp: 1, widthCells: 1, heightCells: 1,
    hitFlash: 0, hue: 210, squash: 0, value: 1, triggeredThisTurn: false };
}
function trace(e: GameEngine, x: number, y: number) {
  e.updateAim(x, y);
  const state = e.getSnapshot();
  const before = e.saveCheckpoint();
  const aim = JSON.stringify(e.aimPreview);
  const random = vi.spyOn(Math, 'random');
  try {
    const line = leadGuide(e.aimPreview, state, e.board.tiles)!;
    expect(leadGuide(e.aimPreview, state, e.board.tiles)).toBe(line);
    expect(random).not.toHaveBeenCalled();
    expect(e.saveCheckpoint()).toBe(before);
    expect(JSON.stringify(e.aimPreview)).toBe(aim);
    return line;
  } finally {
    random.mockRestore();
  }
}

describe('read-only WeChat lead guide', () => {
  it.each(['splat_nozzle', 'dual_squelcher', 'heavy_roller'] as const)(
    'matches the live first projectile and side-wall radius of %s', weapon => {
      const e = protocol(weapon);
      const line = trace(e, 389, 507);
      expect(line.first?.kind).toBe('right_wall');
      const [origin, hit] = line.points;
      expect(hit!.x).toBeCloseTo(BOARD_WIDTH - line.radius, 6);
      expect(e.launchAim()).toBe(true);
      e.update(1 / 60);
      const ball = e.balls[0]!;
      expect(ball.active).toBe(true);
      expect(ball.radius).toBe(line.radius);
      expect(origin!.y).toBe(LAUNCH_Y);
      expect(origin!.x).toBeCloseTo(ball.x - (ball.y - LAUNCH_Y) * ball.vx / ball.vy, 6);
    },
  );

  it('shows the actual left-barrel hit in a narrow gap, not sky beyond the brick', () => {
    const e = new GameEngine();
    e.unlockProtocol();
    e.startProtocol({ levels: {}, buffs: [], weapon: 'dual_squelcher', seed: 97 });
    e.selectStarterCore('fusion_core');
    const line = trace(e, 65, 180);
    expect(line.first?.kind).toBe('brick');
    e.launchAim();
    const lead = e.balls[0]!;
    for (let i = 0; i < 200 && !lead.engaged && !lead.wallBounced; i++) e.update(1 / 240);
    expect(lead.engaged).toBe(true);
    expect(Math.hypot(line.points[1]!.x - lead.x, line.points[1]!.y - lead.y)).toBeLessThan(8);
  });

  it('keeps the short reflection and its Protocol extension within their original budgets', () => {
    for (const length of [160, 440]) {
      const e = protocol('heavy_roller', length === 440 ? ['aim'] : []);
      Object.assign(e, { weaponRemodels: ['remodel_heavy_slug'] });
      const line = trace(e, 200, 262);
      expect(line.radius).toBeCloseTo(BALL_RADIUS * 1.16 * 1.25, 6);
      expect(line.points[2]!.y - line.points[1]!.y).toBeCloseTo(length);
    }
  });

  it('ends at the mouth of a black hole instead of promising a rebound behind it', () => {
    const e = protocol('dual_squelcher');
    e.board.tiles = [obstacle('black_hole')];
    const line = trace(e, 177, 307);
    expect(line.first?.kind).toBe('black_hole');
    expect(line.points).toHaveLength(2);
    e.launchAim();
    e.update(1 / 60);
    const lead = e.balls[0]!;
    for (let i = 0; i < 75 && lead.active; i++) e.update(1 / 60);
    expect(lead.active).toBe(false);
    expect(Math.hypot(line.points[1]!.x - lead.x, line.points[1]!.y - lead.y)).toBeLessThan(8);
  });

  it('does not promise a ricochet from a pierced brick or a pass-through device', () => {
    const e = protocol('splat_nozzle', [], 'abyss_valkyrie');
    e.board.tiles = [obstacle('square')];
    const through = trace(e, 177, 307);
    expect(through.uncertainty).toBe('pierce');
    expect(through.points).toHaveLength(2);
    e.board.tiles = [obstacle('add_ball')];
    const pickup = trace(e, 177, 307);
    expect(pickup.uncertainty).toBe('device');
    expect(pickup.points).toHaveLength(2);
  });

  it('warns about the real left wall past a pickup, without promising a bounce', () => {
    const e = new GameEngine();
    e.unlockProtocol();
    e.startProtocol({ levels: {}, buffs: [], weapon: 'dual_squelcher', seed: 1 });
    e.selectStarterCore('fusion_core');
    const line = trace(e, 110, 380);
    expect(line.uncertainty).toBe('device');
    expect(line.points).toHaveLength(2);
    expect(line.through!.x).toBeCloseTo(line.radius, 6);
    expect(e.launchAim()).toBe(true);
    const lead = e.balls[0]!;
    for (let i = 0; i < 240 && !lead.wallBounced && !lead.engaged; i++) e.update(1 / 240);
    expect(lead.wallBounced).toBe(true);
    expect(lead.engaged).toBe(false);
    expect(Math.hypot(line.through!.x - lead.x, line.through!.y - lead.y)).toBeLessThan(8);
  });

  it('keeps Zen on the centred nozzle even when another mode equips dual barrels', () => {
    const e = new GameEngine();
    Object.assign(e, { meta: { ...e.getMetaState(), equippedWeapon: 'dual_squelcher' } });
    e.startGame('zen');
    expect(trace(e, 177, 307).points[0]!.x).toBe(BOARD_WIDTH / 2);
    e.cancelAim();
    expect(leadGuide(e.aimPreview, e.getSnapshot(), e.board.tiles)).toBeUndefined();
  });

  it('does not reinterpret the separate six-wave and weekly practice traces', () => {
    for (const puzzle of [null, ...WEEKLY_SHOT_PUZZLES]) {
      const e = new Practice();
      e.useCombatRuleset(COMBAT_RULESET);
      expect(puzzle ? e.startWeeklyShot(puzzle) : e.startSixWavePractice()).toBe(true);
      e.updateAim(23, 442);
      const track = e.aimPreview.tracks![0];
      expect(track).toBeDefined();
      const original = JSON.stringify(track);
      expect(leadGuide(e.aimPreview, e.getSnapshot(), e.board.tiles)).toBe(track);
      expect(JSON.stringify(track)).toBe(original);
    }
  });
});
