import { describe, expect, it } from 'vitest';
import { BoardManager, isSolidTile } from '../src/game/board';
import { GRID_COLS, type Tile } from '../src/game/types';
import { createMulberry32 } from '../src/game/waveGenerator';
import { canPlaceBlackHole } from '../src/game/waveLayout';

function family(t: Tile): string {
  if (t.kind.startsWith('tri_')) return 'triangle';
  if (t.kind.startsWith('laser_')) return 'laser';
  return t.kind;
}

const monster = (t: Tile) => isSolidTile(t.kind) && t.kind !== 'bomb';
const blocks = (t: Tile) => isSolidTile(t.kind) || t.kind === 'bumper' || t.kind === 'black_hole';
const nearby = (a: Tile, b: Tile) => Math.max(
  a.col - b.col - b.widthCells + 1, b.col - a.col, a.row - b.row - b.heightCells + 1, b.row - a.row,
);

function checkWave(board: BoardManager, old: Set<Tile>, wave: number, zen: boolean, cursed: boolean, seed: number) {
  const tiles = board.tiles;
  const fresh = tiles.filter(t => !old.has(t));
  const boss = board.getBossTile();
  const bodies = fresh.filter(t => t !== boss && monster(t));
  const check = (ok: boolean, reason: string) => {
    if (!ok) throw new Error('seed ' + seed + ', wave ' + wave + ', ' + reason + ' ' +
      tiles.map(t => (old.has(t) ? '' : '+') + t.kind + '@' + t.col + ',' + t.row).join(' '));
  };
  const grid = new Map<number, Tile>();
  for (const t of tiles) {
    for (let y = t.row; y < t.row + t.heightCells; y++) {
      for (let x = t.col; x < t.col + t.widthCells; x++) {
        const key = y * GRID_COLS + x;
        check(x >= 0 && x < GRID_COLS && y >= 1 && y < 10 && !grid.has(key), 'overlap or bounds');
        grid.set(key, t);
      }
    }
  }
  const at = (x: number, y: number) => x < 0 || x >= GRID_COLS ? undefined : grid.get(y * GRID_COLS + x);
  check(!!boss === (!zen && wave % 5 === 0), 'boss schedule');
  if (boss) {
    check([boss.col, boss.col + 1].some(c => !at(c, 3) || !blocks(at(c, 3)!)), 'boss approach');
  } else {
    check(bodies.filter(t => t.row === 1).length >= 3, 'empty first row');
    check(bodies.some(t => t.col < 4) && bodies.some(t => t.col >= 4), 'empty flank');
  }
  check(bodies.some(t => !t.isElite), 'only elites');
  for (const kind of ['square', 'triangle']) {
    check(bodies.filter(t => family(t) === kind).length <= Math.ceil(bodies.length * 0.6), 'body share');
  }
  for (const [attr, cap] of [['shieldHp', 5], ['regenRate', 4], ['fastStep', 3]] as const) {
    check(tiles.filter(t => t !== boss && t[attr]).length <= cap, attr + ' pressure');
    check(bodies.filter(t => t[attr]).length <= 2, attr + ' wave cap');
  }
  const balls = fresh.filter(t => t.kind === 'add_ball');
  check(balls.length === (cursed ? 0 : wave === 1 ? 2 : 1), 'pickup count');
  if (wave === 1) {
    check(balls.some(t => t.col < 4) && balls.some(t => t.col >= 4), 'opening sides');
    check(nearby(balls[0]!, balls[1]!) >= 3, 'opening pickup separation');
    check(['bomb', 'bumper', 'laser', 'splitter'].every(k => fresh.some(t => family(t) === k)), 'opening devices');
  }
  for (const ball of balls) {
    check(!fresh.some(t => blocks(t) && t.row > ball.row && t.col <= ball.col &&
      ball.col < t.col + t.widthCells), 'blocked new pickup');
  }
  for (const [k, cap] of Object.entries({ laser: 4, splitter: 4, bumper: 4, bomb: 5, black_hole: 2 })) {
    check(tiles.filter(t => family(t) === k).length <= cap, k + ' board cap');
    check(fresh.filter(t => family(t) === k).length <= (k === 'black_hole' ? 1 : 2), k + ' wave cap');
  }
  for (const t of fresh) {
    if (!isSolidTile(t.kind)) {
      const distance = t.kind === 'black_hole' ? 3 : 2;
      check(!tiles.some(u => u !== t && family(t) === family(u) && nearby(t, u) < distance), 'device spacing');
    }
    if (t.kind === 'add_ball' || t.kind === 'black_hole') {
      check(!tiles.some(u => u.kind === (t.kind === 'add_ball' ? 'black_hole' : 'add_ball') && nearby(t, u) < 2), 'unsafe pickup');
    }
    if (t.kind === 'black_hole') check(!zen && wave >= 11, 'early hole');
    if (t.kind === 'bomb') {
      check(tiles.some(u => monster(u) && nearby(t, u) === 1), 'isolated bomb');
      check(tiles.filter(u => u.kind === 'bomb' && nearby(t, u) === 1).length <= 1, 'excess chain');
    }
    if (family(t) === 'laser') {
      if (t.kind !== 'laser_v') {
        check(tiles.some(u => monster(u) && t.row >= u.row && t.row < u.row + u.heightCells), 'empty laser row');
        check(!tiles.some(u => u !== t && u.row === t.row && family(u) === 'laser' && u.kind !== 'laser_v'), 'duplicate row');
      }
      if (t.kind !== 'laser_h') {
        check(tiles.some(u => monster(u) && t.col >= u.col && t.col < u.col + u.widthCells), 'empty laser column');
        check(!tiles.some(u => u !== t && u.col === t.col && family(u) === 'laser' && u.kind !== 'laser_h'), 'duplicate column');
      }
    }
    if (monster(t) && t !== boss) {
      const same = (dx: number, dy: number) => {
        const p = at(t.col + dx, t.row + dy);
        return p && family(p) === family(t);
      };
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        check(![-2, -1, 0].some(i => [i, i + 1, i + 2].every(k => same(dx * k, dy * k))), 'three identical bodies');
      }
      check(![-1, 1].some(dx => [-1, 1].some(dy => same(dx, 0) && same(0, dy) && same(dx, dy))), '2x2 clone block');
      for (const attr of ['shieldHp', 'regenRate', 'fastStep'] as const) {
        if (t[attr]) check(!tiles.some(u => u !== boss && u !== t && u[attr] && nearby(t, u) < 2), 'elite spacing');
      }
    }
  }
  for (let r = 1; r <= 3; r++) {
    if (!fresh.some(t => t.row === r && blocks(t))) continue;
    check(Array.from({ length: GRID_COLS }, (_, c) => at(c, r)).some(t => !t || !blocks(t)), 'sealed row');
  }
}

describe('placement with surviving tiles', () => {
  it('protects boss entrances, pickups and the last free cell during phase changes', () => {
    const board = new BoardManager();
    board.reset(29);
    board.spawnWave(15, 'roguelite', 23);
    const boss = board.getBossTile()!;
    const tile = (col: number, row: number, kind: Tile['kind']): Tile =>
      ({ ...boss, col, row, kind, widthCells: 1, heightCells: 1 });
    const cell = { col: 3, row: 5 };
    expect(canPlaceBlackHole(cell, [boss])).toBe(true);
    expect(canPlaceBlackHole({ col: boss.col + 1, row: 3 }, [boss])).toBe(false);
    expect(canPlaceBlackHole(cell, [tile(3, 5, 'square')])).toBe(false);
    expect(canPlaceBlackHole(cell, [tile(4, 6, 'add_ball')])).toBe(false);
    expect(canPlaceBlackHole(cell, [tile(1, 3, 'black_hole')])).toBe(false);
    expect(canPlaceBlackHole(cell, [tile(0, 5, 'black_hole'), tile(7, 5, 'black_hole')])).toBe(false);
    expect(canPlaceBlackHole(cell, [0, 1, 2, 4, 5, 6, 7].map(c => tile(c, 5, 'square')))).toBe(false);
  });

  it('keeps Fusion drops useful after clears and out of the next boss footprint', () => {
    for (let seed = 1; seed <= 32; seed++) {
      const board = new BoardManager();
      board.reset(seed);
      for (const wave of [3, 4]) {
        board.spawnWave(wave, 'roguelite', 16);
        board.triggerOverdriveWave(1, undefined, { detonateBombs: true });
        expect(board.spawnBonusBombs(2, 24)).toBe(2);
        const bombs = board.tiles.filter(t => t.kind === 'bomb');
        expect(bombs).toHaveLength(2);
        for (const bomb of bombs) {
          expect(board.tiles.some(t => monster(t) && nearby(bomb, t) === 1)).toBe(true);
        }
        board.advanceRoguelikeTurn();
      }
      const survivors = [...board.tiles];
      board.spawnWave(5, 'roguelite', 16);
      expect(survivors.every(t => board.tiles.includes(t))).toBe(true);
      checkWave(board, new Set(survivors), 5, false, false, seed);
      board.tiles.length = 0;
      expect(board.spawnBonusBombs(2, 24)).toBe(2);
    }
  });

  it('keeps supply, aim lanes, spacing and useful effects through dense and sparse runs', () => {
    // Include regressions where the old approach was blocked and 2 pickups touched.
    for (const seed of [...Array.from({ length: 60 }, (_, i) => i + 1), 104, 110, 221, 3295, 7673]) {
      const board = new BoardManager();
      board.reset(seed * 7919);
      const rng = createMulberry32(seed * 7919 + 14);
      const zen = seed % 3 === 0;
      const keep = [0, 0.3, 0.55, 0.8, 1][Math.floor(seed / 3) % 5]!;
      for (let wave = 1; wave <= 50; wave++) {
        if (wave > 1) {
          board.tiles = board.tiles.filter(t => t.kind !== 'boss_core' &&
            rng() < (isSolidTile(t.kind) ? keep : keep + 0.32));
          if (zen) board.advanceRows('zen');
          else board.advanceRoguelikeTurn();
        }
        const old = new Set(board.tiles);
        const cursed = !zen && seed % 4 === 0 && wave > 2;
        board.spawnWave(wave, zen ? 'zen' : 'roguelite', 8 + wave, {
          crisisTier: seed % 5 + 1, suppressFreeAddBall: cursed,
        });
        checkWave(board, old, wave, zen, cursed, seed);
      }
    }
  }, 15000);

  it('replays a seeded run, with all boss styles and intentional bomb pairs still possible', () => {
    const run = () => {
      const board = new BoardManager();
      board.reset(45214);
      const styles = new Set<string>();
      const layouts: string[] = [];
      let pairs = 0;
      for (let wave = 1; wave <= 100; wave++) {
        board.tiles.length = 0;
        board.spawnWave(wave, 'roguelite', wave + 8, { crisisTier: 4 });
        if (board.hasBoss()) styles.add(board.lastWaveMeta!.archetype);
        const bombs = board.tiles.filter(t => t.kind === 'bomb');
        if (bombs.length === 2 && nearby(bombs[0]!, bombs[1]!) === 1) pairs++;
        layouts.push(board.tiles.map(t => [t.kind, t.col, t.row, t.hp, t.isElite].join(':')).join('|'));
      }
      expect(styles.size).toBe(6);
      expect(pairs).toBeGreaterThan(0);
      return layouts;
    };
    expect(run()).toEqual(run());
  });
});
