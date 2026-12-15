import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { RELICS } from '../src/game/protocol';
import { CELL_SIZE, GRID_OFFSET_X, LAUNCH_Y, type StarterCoreId, type Tile } from '../src/game/types';

const newRelics = ['破印长矛', '斜角弹匣', '烈火引信', '应急电容'];

function open(seed = 1, core: StarterCoreId = 'fusion_core'): GameEngine {
  const engine = new GameEngine();
  engine.unlockProtocol();
  expect(engine.startProtocol({ levels: {}, buffs: [], seed })).toBe(true);
  engine.selectStarterCore(core);
  return engine;
}

function tile(id: number, row = 4, col = 3): Tile {
  return {
    id, row, col, kind: 'square', widthCells: 1, heightCells: 1,
    hp: 100, maxHp: 100, value: 0, hue: 0,
    hitFlash: 0, squash: 0, triggeredThisTurn: false,
  };
}

function launch(engine: GameEngine, tilt = 0): void {
  engine.updateAim(engine.getSnapshot().launchX + 100 * Math.tan(tilt * Math.PI / 180), LAUNCH_Y - 100);
  expect(engine.launchAim()).toBe(true);
}

describe('逆火协议遗物', () => {
  it('offers the new relics through boss rewards and equips the chosen relic', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 32 && seen.size < newRelics.length; seed++) {
      const engine = open(seed);
      Object.assign(engine, { wave: 5, bossTurnsLeft: 4 });
      const protocol = engine.getSnapshot().protocol!;
      protocol.nodes = [];
      engine.board.tiles = [];
      launch(engine);
      engine.recallBalls();
      expect(engine.chooseProtocol('take:' + protocol.deck[0]!)).toBe(true);
      const choice = protocol.choices.find(option => newRelics.includes(option.name) && !seen.has(option.name));
      if (!choice) continue;
      expect(choice.desc).toBe(RELICS[choice.name]);
      expect(engine.chooseProtocol(choice.id)).toBe(true);
      expect(protocol.relics).toContain(choice.name);
      seen.add(choice.name);
    }
    expect([...seen].sort()).toEqual([...newRelics].sort());
  });

  it('boosts hits on hostile seals, weakens hits on friendly seals and leaves unmarked enemies alone', () => {
    const firstHit = (relic: boolean, friendly?: boolean): number => {
      const engine = open();
      const target = tile(1);
      engine.board.tiles = [target];
      const protocol = engine.getSnapshot().protocol!;
      protocol.bonuses.damageMult = 8;
      protocol.nodes = friendly === undefined ? [] : [{ id: 'hole', tileId: target.id, row: target.row, col: target.col, friendly, broken: false }];
      if (relic) protocol.relics.push('破印长矛');
      Object.assign(engine, { launchX: GRID_OFFSET_X + (target.col + 0.5) * CELL_SIZE });
      launch(engine);
      for (let frame = 0; frame < 120 && target.hp === target.maxHp; frame++) engine.update(1 / 60);
      expect(target.hp).toBeLessThan(target.maxHp);
      return target.maxHp - target.hp;
    };
    const ordinary = firstHit(false);
    expect(firstHit(true, false)).toBeGreaterThan(ordinary);
    expect(firstHit(true, true)).toBeLessThan(ordinary);
    expect(firstHit(true)).toBe(ordinary);
  });

  it('rewards banking angles to either side and reduces the ammo of near-vertical shots', () => {
    const queuedBalls = (tilt: number, relic: boolean): number => {
      const engine = open();
      if (relic) engine.getSnapshot().protocol!.relics.push('斜角弹匣');
      launch(engine, tilt);
      return engine.getSnapshot().ballsPendingLaunch;
    };
    expect(queuedBalls(34, true)).toBe(queuedBalls(34, false) - 2);
    for (const tilt of [-36, 36]) {
      expect(queuedBalls(tilt, true)).toBe(Math.min(14, queuedBalls(tilt, false) + 3));
    }
  });

  it('boosts only the first overdrive and lets broken seals absorb its backlash', () => {
    const castTwice = (relic: boolean, breakSeal: boolean) => {
      const engine = open(1, 'thunder_core');
      const target = tile(1);
      target.hp = target.maxHp = 10000;
      const host = tile(2, 4, 2);
      if (breakSeal) host.hp = 1;
      engine.board.tiles = [target, host];
      const protocol = engine.getSnapshot().protocol!;
      protocol.nodes = [{ id: 'hole', tileId: host.id, row: host.row, col: host.col, friendly: false, broken: false }];
      if (relic) protocol.relics.push('烈火引信');
      const initialShield = engine.getSnapshot().coreShield;
      Object.assign(engine, { overdriveCharge: 100 });
      expect(engine.activateOverdrive()).toBe(true);
      expect(target.hp).toBe(target.maxHp);
      launch(engine);
      for (let i=0;i<240 && target.hp===target.maxHp;i++) engine.update(1/120);
      const first = target.maxHp - target.hp;
      Object.assign(engine, { overdriveCharge: 100 });
      const beforeSecond = target.hp;
      expect(engine.activateOverdrive()).toBe(true);
      // Recast resolves on the last live contact in the same input frame.
      const second = beforeSecond - target.hp;
      expect(second).toBeGreaterThan(0);
      expect(protocol.feedback).toBe(relic ? 2 : 0);
      engine.recallBalls();
      expect(protocol.feedback).toBe(0);
      return { first, second, shieldLost: initialShield - engine.getSnapshot().coreShield };
    };
    const normal = castTwice(false, false);
    const fused = castTwice(true, false);
    expect(fused.first).toBeGreaterThan(normal.first);
    expect(fused.second).toBe(normal.second);
    expect(fused.shieldLost).toBe(2);
    expect(castTwice(true, true).shieldLost).toBe(1);
  });

  it('spends 40 energy to prevent only one point of damage after a hostile seal is broken', () => {
    const defend = (charge: number, { friendly = false, breach = true, broken = true } = {}) => {
      const engine = open();
      const protocol = engine.getSnapshot().protocol!;
      protocol.relics.push('应急电容');
      protocol.nodes = [{ id: 'hole', tileId: 3, row: 4, col: 2, friendly, broken: false }];
      engine.board.tiles = breach ? [tile(1, 9, 1), tile(2, 9, 2)] : [tile(1, 4, 1)];
      if (!broken) engine.board.tiles.push(tile(3, 4, 2));
      Object.assign(engine, { overdriveCharge: charge, coreShield: 3 });
      launch(engine);
      engine.recallBalls();
      const result = engine.getSnapshot();
      return [result.coreShield, result.overdriveCharge];
    };
    expect(defend(40)).toEqual([2, 0]);
    expect(defend(39)).toEqual([1, 39]);
    expect(defend(40, { friendly: true })).toEqual([1, 40]);
    expect(defend(40, { breach: false })).toEqual([3, 40]);
    expect(defend(40, { broken: false })).toEqual([1, 40]);
  });
});
