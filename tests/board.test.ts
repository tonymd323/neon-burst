import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  LAUNCH_Y,
  type GameEvent,
  type Tile,
} from '../src/game/types';
import { ObjectPool } from '../src/game/pool';
import { tileRect } from '../src/game/physics';
import { BoardManager, isSolidTile } from '../src/game/board';
import { GameEngine } from '../src/game/engine';
import {
  PERK_DEFS,
  computePerkStats,
  createEmptyPerks,
  rollPerkChoices,
} from '../src/game/perks';

interface PoolItem {
  id: number;
  active: boolean;
}

function makeTile(overrides: Partial<Tile> & Pick<Tile, 'id' | 'kind' | 'col' | 'row'>): Tile {
  return {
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

describe('ObjectPool', () => {
  it('acquires up to capacity, returns null when full, and reuses freed slots', () => {
    const pool = new ObjectPool<PoolItem>(3, (index) => ({ id: index, active: false }));
    const isActive = (item: PoolItem) => item.active;
    const activate = (item: PoolItem) => {
      item.active = true;
    };

    const a = pool.acquire(isActive, activate);
    const b = pool.acquire(isActive, activate);
    const c = pool.acquire(isActive, activate);
    const full = pool.acquire(isActive, activate);

    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(c).not.toBeNull();
    expect(full).toBeNull();
    expect(pool.countActive(isActive)).toBe(3);
    expect([a!.id, b!.id, c!.id]).toEqual([0, 1, 2]);

    // Deactivate slot 1 and verify it gets reused on next acquire
    b!.active = false;
    expect(pool.countActive(isActive)).toBe(2);

    const reused = pool.acquire(isActive, activate);
    expect(reused).toBe(b);
    expect(reused!.id).toBe(1);
    expect(reused!.active).toBe(true);
    expect(pool.countActive(isActive)).toBe(3);
    expect(pool.acquire(isActive, activate)).toBeNull();

    const visited: number[] = [];
    pool.forEachActive(isActive, (item) => visited.push(item.id));
    expect(visited).toEqual([0, 1, 2]);

    pool.resetAll((item) => {
      item.active = false;
    });
    expect(pool.countActive(isActive)).toBe(0);
  });
});

describe('perks', () => {
  it('defines all 16 perks and rolls choices without exceeding maxStacks', () => {
    expect(Object.keys(PERK_DEFS)).toHaveLength(16);
    const perks = createEmptyPerks();
    perks.twin_volley = PERK_DEFS.twin_volley.maxStacks;
    perks.thunder_crit = 1;

    const choices = rollPerkChoices(perks, 3, () => 0.25);
    expect(choices).toHaveLength(3);
    expect(new Set(choices.map((c) => c.id)).size).toBe(3);
    expect(choices.some((c) => c.id === 'twin_volley')).toBe(false);

    const stats = computePerkStats(perks);
    expect(stats.twinSideBalls).toBeGreaterThan(0);
    expect(stats.critChance).toBeGreaterThan(0);
  });
});

describe('BoardManager', () => {
  it('distinguishes solid tiles from gizmos via isSolidTile', () => {
    expect(isSolidTile('square')).toBe(true);
    expect(isSolidTile('tri_tl')).toBe(true);
    expect(isSolidTile('tri_tr')).toBe(true);
    expect(isSolidTile('tri_bl')).toBe(true);
    expect(isSolidTile('tri_br')).toBe(true);
    expect(isSolidTile('bomb')).toBe(true);
    expect(isSolidTile('boss_core')).toBe(true);

    expect(isSolidTile('add_ball')).toBe(false);
    expect(isSolidTile('splitter')).toBe(false);
    expect(isSolidTile('laser_h')).toBe(false);
    expect(isSolidTile('laser_v')).toBe(false);
    expect(isSolidTile('laser_cross')).toBe(false);
    expect(isSolidTile('bumper')).toBe(false);
  });

  it('triggers iterative 3x3 bomb chain explosion without stack overflow', () => {
    const board = new BoardManager();
    const events: GameEvent[] = [];

    const bomb1 = makeTile({ id: 9001, kind: 'bomb', col: 3, row: 4, hp: 1, maxHp: 8 });
    const bomb2 = makeTile({ id: 9002, kind: 'bomb', col: 4, row: 4, hp: 8, maxHp: 8 });
    const nearSquare = makeTile({ id: 9003, kind: 'square', col: 5, row: 4, hp: 6, maxHp: 6 });
    const farSquare = makeTile({ id: 9004, kind: 'square', col: 0, row: 0, hp: 10, maxHp: 10 });

    board.tiles.push(bomb1, bomb2, nearSquare, farSquare);

    const destroyed = board.damageTile(bomb1, 1, (ev) => events.push(ev));
    expect(destroyed).toBe(true);

    // Both bombs and the nearby brick within bomb2's 3x3 blast radius should be destroyed
    expect(board.tiles.find((t) => t.id === 9001)).toBeUndefined();
    expect(board.tiles.find((t) => t.id === 9002)).toBeUndefined();
    expect(board.tiles.find((t) => t.id === 9003)).toBeUndefined();
    // Distant brick outside both 3x3 blast zones remains intact
    expect(board.tiles.find((t) => t.id === 9004)?.hp).toBe(10);

    const bombEvents = events.filter((e) => e.type === 'bomb_explode');
    expect(bombEvents.length).toBeGreaterThanOrEqual(2);
  });

  it('handles large interconnected bomb grids iteratively without stack overflow', () => {
    const board = new BoardManager();
    let id = 10000;
    for (let r = 1; r <= 6; r++) {
      for (let c = 0; c < 8; c++) {
        board.tiles.push(
          makeTile({ id: id++, kind: 'bomb', col: c, row: r, hp: 5, maxHp: 5 }),
        );
      }
    }

    const first = board.tiles[0];
    expect(() => board.damageTile(first, 5)).not.toThrow();
    expect(board.tiles.filter((t) => t.kind === 'bomb')).toHaveLength(0);
  });

  it('laser_cross damages solid tiles along both its row and column', () => {
    const board = new BoardManager();
    const events: GameEvent[] = [];

    const laser = makeTile({ id: 9101, kind: 'laser_cross', col: 3, row: 4, hp: 1, maxHp: 1 });
    const sameRow = makeTile({ id: 9102, kind: 'square', col: 6, row: 4, hp: 20, maxHp: 20 });
    const sameCol = makeTile({ id: 9103, kind: 'square', col: 3, row: 1, hp: 20, maxHp: 20 });
    const offAxis = makeTile({ id: 9104, kind: 'square', col: 0, row: 0, hp: 20, maxHp: 20 });

    board.tiles.push(laser, sameRow, sameCol, offAxis);

    const beams = board.fireLaser(laser, 6, (ev) => events.push(ev));
    expect(beams.length).toBeGreaterThanOrEqual(2);
    expect(sameRow.hp).toBe(14);
    expect(sameCol.hp).toBe(14);
    expect(offAxis.hp).toBe(20);
    expect(events.some((e) => e.type === 'laser_fire')).toBe(true);
  });

  it('supports 2x2 boss_core dimensions, damage, and wave 5 roguelite spawn', () => {
    const board = new BoardManager();
    const boss = makeTile({
      id: 9201,
      kind: 'boss_core',
      col: 3,
      row: 1,
      widthCells: 2,
      heightCells: 2,
      hp: 100,
      maxHp: 100,
    });
    board.tiles.push(boss);

    const rect = tileRect(boss);
    expect(rect.w).toBe(2 * CELL_SIZE - 4);
    expect(rect.h).toBe(2 * CELL_SIZE - 4);

    const killed = board.damageTile(boss, 35);
    expect(killed).toBe(false);
    expect(boss.hp).toBe(65);

    // 2x2 boss_core at row 8 spans rows 8..9 -> advancing 1 row puts bottom at row 10 (breach)
    boss.row = 8;
    expect(board.advanceRows('roguelite')).toBe('breach');

    // Wave 5 in roguelite spawns a 2x2 boss_core
    const waveBoard = new BoardManager();
    waveBoard.spawnWave(5, 'roguelite', 12);
    const spawnedBoss = waveBoard.tiles.find((t) => t.kind === 'boss_core');
    expect(spawnedBoss).toBeDefined();
    expect(spawnedBoss!.widthCells).toBe(2);
    expect(spawnedBoss!.heightCells).toBe(2);
  });

  it('rescues lower rows in zen mode on row 10 and breaches in roguelite mode', () => {
    const zenBoard = new BoardManager();
    const zenEvents: GameEvent[] = [];
    const zenDanger = makeTile({ id: 9301, kind: 'square', col: 2, row: 9, hp: 10, maxHp: 10 });
    const zenSafe = makeTile({ id: 9302, kind: 'square', col: 2, row: 2, hp: 10, maxHp: 10 });
    zenBoard.tiles.push(zenDanger, zenSafe);

    const zenRes = zenBoard.advanceRows('zen', (ev) => zenEvents.push(ev));
    expect(zenRes).toBe('zen_shield');
    expect(zenEvents.some((e) => e.type === 'zen_shield')).toBe(true);
    expect(zenBoard.tiles.find((t) => t.id === 9301)).toBeUndefined();
    expect(zenBoard.tiles.find((t) => t.id === 9302)).toBeDefined();

    const rogueBoard = new BoardManager();
    const rogueDanger = makeTile({ id: 9303, kind: 'square', col: 2, row: 9, hp: 10, maxHp: 10 });
    rogueBoard.tiles.push(rogueDanger);

    const rogueRes = rogueBoard.advanceRows('roguelite');
    expect(rogueRes).toBe('breach');
  });
});

describe('GameEngine', () => {
  it('initializes zen with 30 + meta bonus balls and roguelite with 6 + meta bonus balls in AIMING phase', () => {
    const engine = new GameEngine();

    engine.startGame('zen');
    let snap = engine.getSnapshot();
    expect(snap.mode).toBe('zen');
    expect(snap.phase).toBe('AIMING');
    expect(snap.totalBalls).toBe(32);
    expect(engine.board.tiles.length).toBeGreaterThan(0);

    engine.startGame('roguelite');
    snap = engine.getSnapshot();
    expect(snap.mode).toBe('roguelite');
    expect(snap.phase).toBe('AIMING');
    expect(snap.totalBalls).toBe(8);
    expect(engine.board.tiles.length).toBeGreaterThan(0);
  });

  it('aims, launches volley into FIRING, updates balls, finishes volley and advances wave', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    // Keep board empty so volley returns deterministically and fast
    engine.board.tiles.length = 0;

    const initialSnap = engine.getSnapshot();
    engine.updateAim(initialSnap.launchX + 35, LAUNCH_Y - 220);
    expect(engine.aimPreview.valid).toBe(true);

    const launched = engine.launchAim();
    expect(launched).toBe(true);
    expect(engine.getSnapshot().phase).toBe('FIRING');

    // Step forward enough for balls to start launching
    for (let i = 0; i < 6; i++) {
      engine.update(0.016);
    }
    expect(engine.getSnapshot().ballsInFlight).toBeGreaterThan(0);

    // Simulate until volley completes
    let steps = 0;
    while (engine.getSnapshot().phase === 'FIRING' && steps < 1500) {
      engine.update(0.016);
      steps++;
    }

    const afterSnap = engine.getSnapshot();
    expect(afterSnap.phase).toBe('AIMING');
    expect(afterSnap.wave).toBe(2);
    expect(afterSnap.ballsInFlight).toBe(0);
    expect(afterSnap.ballsPendingLaunch).toBe(0);
  });

  it('activateOverdrive resets charge >= 100, damages tiles, and emits overdrive_cast', () => {
    const events: GameEvent[] = [];
    const engine = new GameEngine((ev) => events.push(ev));
    engine.startGame('zen');

    // Replace tiles with a dense brick ceiling close to launcher to charge overdrive quickly
    engine.board.tiles.length = 0;
    let id = 9500;
    for (let row = 5; row <= 7; row++) {
      for (let col = 1; col <= 6; col++) {
        engine.board.tiles.push(
          makeTile({ id: id++, kind: 'square', col, row, hp: 300, maxHp: 300 }),
        );
      }
    }

    // Cannot activate before charge reaches 100
    expect(engine.activateOverdrive()).toBe(false);

    const startSnap = engine.getSnapshot();
    engine.updateAim(startSnap.launchX + 25, LAUNCH_Y - 150);
    expect(engine.launchAim()).toBe(true);

    let steps = 0;
    while (!engine.getSnapshot().overdriveReady && steps < 1500) {
      engine.update(0.016);
      if (engine.getSnapshot().phase === 'AIMING' && !engine.getSnapshot().overdriveReady) {
        const s = engine.getSnapshot();
        engine.updateAim(s.launchX - 25, LAUNCH_Y - 150);
        engine.launchAim();
      }
      steps++;
    }

    expect(engine.getSnapshot().overdriveReady).toBe(true);
    expect(engine.getSnapshot().overdriveCharge).toBeGreaterThanOrEqual(100);

    const hpBefore = engine.board.tiles.reduce((sum, t) => sum + t.hp, 0);
    events.length = 0;

    const activated = engine.activateOverdrive();
    expect(activated).toBe(true);

    const afterSnap = engine.getSnapshot();
    expect(afterSnap.overdriveCharge).toBe(0);
    expect(afterSnap.overdriveReady).toBe(false);
    expect(events.some((e) => e.type === 'overdrive_cast')).toBe(true);

    const hpAfter = engine.board.tiles.reduce((sum, t) => sum + t.hp, 0);
    expect(hpAfter).toBeLessThan(hpBefore);
  });

  it('prompts PERK_SELECT after clearing wave 2 in roguelite and selectPerk increments stack and resumes AIMING', () => {
    const events: GameEvent[] = [];
    const engine = new GameEngine((ev) => events.push(ev));
    engine.startGame('roguelite');

    // Clear waves 1 and 2 quickly
    for (let waveIdx = 0; waveIdx < 2; waveIdx++) {
      engine.board.tiles.length = 0;
      const snap = engine.getSnapshot();
      engine.updateAim(snap.launchX, LAUNCH_Y - 240);
      expect(engine.launchAim()).toBe(true);

      let steps = 0;
      while (engine.getSnapshot().phase === 'FIRING' && steps < 1500) {
        engine.update(0.016);
        steps++;
      }
    }

    const perkSnap = engine.getSnapshot();
    expect(perkSnap.wave).toBe(3);
    expect(perkSnap.phase).toBe('PERK_SELECT');
    expect(perkSnap.perkChoices).toHaveLength(3);
    expect(events.some((e) => e.type === 'perk_prompt')).toBe(true);

    const chosen = perkSnap.perkChoices[0].id;
    expect(perkSnap.perks[chosen]).toBe(0);

    engine.selectPerk(chosen);

    const resumedSnap = engine.getSnapshot();
    expect(resumedSnap.phase).toBe('AIMING');
    expect(resumedSnap.perks[chosen]).toBe(1);
    expect(resumedSnap.perkChoices).toHaveLength(0);
  });
});
