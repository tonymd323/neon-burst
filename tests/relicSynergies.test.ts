import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { CELL_SIZE, GRID_OFFSET_X, LAUNCH_Y, type StarterCoreId, type Tile } from '../src/game/types';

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
    hp: 200, maxHp: 200, value: 0, hue: 0,
    hitFlash: 0, squash: 0, triggeredThisTurn: false,
  };
}

function launch(engine: GameEngine, tilt = 0): void {
  engine.updateAim(engine.getSnapshot().launchX + 100 * Math.tan(tilt * Math.PI / 180), LAUNCH_Y - 100);
  expect(engine.launchAim()).toBe(true);
}

describe('逆火协议遗物共鸣联动与风险交易', () => {
  it('activates 过载熔炉 (超导回路 + 烈火引信): reduces backlash by 1 and boosts first overdrive', () => {
    const run = (synergy: boolean) => {
      const engine = open(1, 'thunder_core');
      const target = tile(1);
      engine.board.tiles = [target];
      const p = engine.getSnapshot().protocol!;
      p.relics.push('烈火引信');
      if (synergy) p.relics.push('超导回路');
      Object.assign(engine, { overdriveCharge: 100 });
      expect(engine.activateOverdrive()).toBe(true);
      expect(target.hp).toBe(target.maxHp);
      launch(engine);
      for (let i=0;i<240 && target.hp===target.maxHp;i++) engine.update(1/120);
      return { dmg: target.maxHp - target.hp, feedback: p.feedback };
    };
    const base = run(false);
    const synced = run(true);
    expect(base.feedback).toBe(2);
    expect(synced.feedback).toBe(1);
    expect(synced.dmg).toBeGreaterThan(base.dmg);
  });

  it('activates 电容闭环 (破晓核心 + 应急电容): lowers energy cost to 25 and grants +2 next-turn balls', () => {
    const engine = open(1);
    const p = engine.getSnapshot().protocol!;
    p.relics.push('应急电容', '破晓核心');
    p.nodes = [{ id: 'hole', tileId: 99, row: 4, col: 2, friendly: false, broken: false }];
    engine.board.tiles = [tile(1, 9, 1)]; // breaches for 1 damage
    Object.assign(engine, { overdriveCharge: 25, coreShield: 3 });
    launch(engine);
    engine.recallBalls();
    const snap = engine.getSnapshot();
    expect(snap.coreShield).toBe(3); // Damage prevented at 25 energy!
    expect(snap.overdriveCharge).toBe(0);
    expect(p.extraBalls).toBe(2);
  });

  it('activates 劫印奇兵 (破印长矛 + 反向工程) and 时空打捞 (余烬回收 + 时间锚点)', () => {
    const engine = open(1);
    const p = engine.getSnapshot().protocol!;
    p.relics.push('破印长矛', '反向工程', '余烬回收', '时间锚点');
    p.nodes = [{ id: 'prism', tileId: 99, row: 4, col: 2, friendly: false, broken: false }];
    engine.board.tiles = [tile(1, 2, 1)]; // tile 99 is missing -> counts as broken enemy seal
    Object.assign(engine, { overdriveCharge: 0 });
    const embersBefore = p.embers;
    launch(engine);
    engine.recallBalls();
    // 14 (wave clear) + 8 (余烬回收) + 6 (劫印奇兵) = 28 embers; 8 (时空打捞) + 15 (劫印奇兵) = 23 overdriveCharge
    expect(p.embers - embersBefore).toBe(28);
    expect(engine.getSnapshot().overdriveCharge).toBeGreaterThanOrEqual(23);
  });

  it('activates 绝境穿心 (精准主义 + 孤注一掷) at 1 HP for bonus pierce', () => {
    const engine = open(1);
    const p = engine.getSnapshot().protocol!;
    p.relics.push('精准主义', '孤注一掷');
    Object.assign(engine, { coreHealth: 1 });
    engine.board.tiles = [tile(1, 4, 3)];
    Object.assign(engine, { launchX: GRID_OFFSET_X + 3.5 * CELL_SIZE });
    launch(engine, 0);
    // Advance until first ball spawns
    engine.update(1 / 60);
    const activeBall = engine.balls.find(b => b.active);
    expect(activeBall).toBeDefined();
    // Base pierce 0 + 绝境穿心 (+1)
    expect(activeBall!.pierceLeft).toBeGreaterThanOrEqual(1);
  });

  it('offers 护盾献祭 risk trade in market when player has >= 2 shield and low embers', () => {
    const engine = open(1);
    const p = engine.getSnapshot().protocol!;
    p.embers = 0;
    Object.assign(engine, { coreShield: 3, overdriveCharge: 0, wave: 1 });
    // Trigger market route
    p.choices = [{ id: 'market', name: '夜市', desc: '测试', tag: '交易' }];
    Object.assign(engine, { phase: 'PROTOCOL_SELECT' });
    expect(engine.chooseProtocol('market')).toBe(true);
    // Market gives 20 embers -> only 'refresh' (20 embers) is affordable, so 'buy:blood_pact' appears!
    const pact = p.choices.find(c => c.id === 'buy:blood_pact');
    expect(pact).toBeDefined();
    expect(engine.chooseProtocol('buy:blood_pact')).toBe(true);
    expect(engine.getSnapshot().coreShield).toBe(2);
    expect(p.embers).toBeGreaterThanOrEqual(85);
    expect(engine.getSnapshot().overdriveCharge).toBe(40);
  });

  it('summons trap-bearer guards on Boss Turn 2+ after adds are cleared so traps stay active', () => {
    const engine = open(1);
    const p = engine.getSnapshot().protocol!;
    p.owned = ['hole'];
    p.inherited = ['bomb', 'lava'];
    p.phase = 1;
    Object.assign(engine, { wave: 15, bossTurnsLeft: 5 });
    const boss = tile(1, 0, 3);
    boss.kind = 'boss_core';
    boss.widthCells = 2;
    boss.heightCells = 2;
    boss.hp = boss.maxHp = 500;
    // Board has ONLY the boss (all small adds were cleared); simulate entering bossTurn=2 (Phase 2)
    p.bossTurn = 1;
    engine.board.tiles = [boss];
    p.nodes = [];
    launch(engine);
    engine.recallBalls();
    // After turn ends, Boss advances to bossTurn=2 and summons 2 trap-pylons (1 enemy + 1 friendly)!
    const snap = engine.getSnapshot();
    expect(snap.protocol!.nodes.length).toBeGreaterThanOrEqual(2);
    expect(engine.board.tiles.filter(t => t.kind === 'square' && t.hp > 0).length).toBeGreaterThanOrEqual(2);
  });

  it('guarantees Market appears in Wave 14 pre-final-Boss route choices across seeds', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const engine = open(seed);
      const p = engine.getSnapshot().protocol!;
      Object.assign(engine, { wave: 13 });
      engine.board.tiles = [];
      p.nodes = [];
      launch(engine);
      engine.recallBalls();
      expect(engine.getSnapshot().phase).toBe('PROTOCOL_SELECT');
      expect(p.choices.some(c => c.id === 'market')).toBe(true);
    }
  });
});
