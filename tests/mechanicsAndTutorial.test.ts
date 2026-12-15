import { beforeEach, describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import {
  BOSS_GUIDES,
  RELIC_SYNERGIES,
  TRAP_DETAILS,
  analyzeDefeat,
  getActiveRelicSynergies,
  getPerkSynergyHint,
  getRelicSynergyHint,
  inspectTileAt,
} from '../src/game/mechanics';
import { TRAPS } from '../src/game/protocol';
import { ProtocolTutorialManager } from '../src/game/protocolTutorial';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type Tile } from '../src/game/types';
import { BoardInspector } from '../src/minigame/wxInspect';

function makeTile(overrides: Partial<Tile>): Tile {
  return {
    id: 1,
    kind: 'square',
    col: 2,
    row: 3,
    widthCells: 1,
    heightCells: 1,
    hp: 30,
    maxHp: 30,
    value: 0,
    hue: 180,
    hitFlash: 0,
    squash: 0,
    triggeredThisTurn: false,
    ...overrides,
  };
}

function startProtocolRun(seed = 42): GameEngine {
  const engine = new GameEngine();
  engine.unlockProtocol();
  expect(engine.startProtocol({ levels: { armor: 1, extreme: 3 }, buffs: [], seed })).toBe(true);
  engine.selectStarterCore('thunder_core');
  return engine;
}

describe('统一机制元数据与棋盘即时查询', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') localStorage.clear();
  });

  it('covers all 12 protocol traps with complete enemy/friendly/counter metadata', () => {
    const trapIds = Object.keys(TRAPS).sort();
    expect(Object.keys(TRAP_DETAILS).sort()).toEqual(trapIds);
    for (const id of trapIds) {
      const detail = TRAP_DETAILS[id]!;
      expect(detail.name).toBe(TRAPS[id]!.name);
      expect(detail.enemyTrigger.length).toBeGreaterThanOrEqual(2);
      expect(detail.enemyEffect.length).toBeGreaterThan(2);
      expect(detail.friendlyTrigger.length).toBeGreaterThanOrEqual(2);
      expect(detail.friendlyEffect.length).toBeGreaterThan(2);
      expect(detail.counterTip.length).toBeGreaterThanOrEqual(4);
    }
    expect(BOSS_GUIDES.length).toBeGreaterThanOrEqual(4);
    expect(RELIC_SYNERGIES.length).toBe(6);
  });

  it('inspects combined elite + armor + enemy trap on a single tile', () => {
    const engine = startProtocolRun();
    const snap = engine.getSnapshot();
    const p = snap.protocol!;
    const tile = makeTile({
      id: 99,
      col: 3,
      row: 4,
      hp: 45,
      maxHp: 60,
      isElite: true,
      shieldHp: 2,
      maxShieldHp: 2,
      fastStep: true,
      buff: 'shell',
    });
    p.armor.push(tile.id);
    p.nodes = [{ id: 'bomb', col: 3, row: 4, friendly: false, broken: false, tileId: tile.id }];
    p.relics.push('破印长矛');

    const info = inspectTileAt([tile], 3, 4, snap);
    expect(info).not.toBeNull();
    expect(info!.title).toContain('精英');
    expect(info!.hpText).toContain('45/60');
    expect(info!.shieldText).toContain('2/2');
    expect(info!.badges).toContain('正面装甲');
    expect(info!.badges).toContain('疾行×2');
    expect(info!.nodeSection?.alignment).toBe('enemy');
    expect(info!.nodeSection?.title).toContain('倒计时炸弹');
    expect(info!.mechanics.some(m => m.includes('破印长矛'))).toBe(true);
  });

  it('identifies inverted friendly seals and 2x2 boss cells accurately', () => {
    const engine = startProtocolRun();
    Object.assign(engine, { wave: 15, bossTurnsLeft: 5 });
    const snap = engine.getSnapshot();
    const p = snap.protocol!;
    p.owned = ['hole'];
    p.phase = 1;
    p.hint = '反转！己方节点被劫持';
    const host = makeTile({ id: 50, col: 1, row: 5 });
    const boss = makeTile({
      id: 60,
      kind: 'boss_core',
      bossName: '零界·噬星者',
      col: 3,
      row: 1,
      widthCells: 2,
      heightCells: 2,
      hp: 400,
      maxHp: 800,
    });
    p.nodes = [{ id: 'hole', col: 1, row: 5, friendly: false, broken: false, tileId: 50 }];

    const hostInfo = inspectTileAt([host, boss], 1, 5, snap);
    expect(hostInfo?.nodeSection?.alignment).toBe('inverted');

    // All 4 cells of the 2x2 boss should resolve to the boss
    for (const [c, r] of [[3, 1], [4, 1], [3, 2], [4, 2]] as const) {
      const bInfo = inspectTileAt([host, boss], c, r, snap);
      expect(bInfo?.title).toBe('零界·噬星者');
      expect(bInfo?.mechanics.some(m => m.includes('极限'))).toBe(true);
    }
  });

  it('arbitrates long-press inspection vs aiming drag without accidental launches', () => {
    const engine = startProtocolRun();
    const snap = engine.getSnapshot();
    const tile = makeTile({ id: 77, col: 2, row: 3 });
    const lx = GRID_OFFSET_X + 2.5 * CELL_SIZE;
    const ly = GRID_OFFSET_Y + 3.5 * CELL_SIZE;

    const inspector = new BoardInspector();

    // Case 1: Dragging to aim (>=14px) cancels pending inspection
    inspector.beginPress(1, 100, 200, lx, ly, [tile], snap, 1000);
    expect(inspector.isPending).toBe(true);
    expect(inspector.onMove(1, 120, 205)).toBe(false);
    expect(inspector.isPending).toBe(false);
    expect(inspector.tick(1500)).toBe(false);
    expect(inspector.isOpen).toBe(false);
    expect(inspector.endPress(1)).toBe(false); // Normal launch allowed

    // Case 2: Holding steady >= 300ms activates inspection and blocks launch on release
    inspector.beginPress(2, 100, 200, lx, ly, [tile], snap, 2000);
    expect(inspector.onMove(2, 104, 203)).toBe(false);
    expect(inspector.tick(2299)).toBe(false);
    expect(inspector.tick(2310)).toBe(true);
    expect(inspector.isOpen).toBe(true);
    expect(inspector.getInfo()?.tileId).toBe(77);
    expect(inspector.onMove(2, 180, 250)).toBe(true); // Swallows further drags
    expect(inspector.endPress(2)).toBe(true); // Must NOT launch balls!
  });

  it('progresses protocol tutorials without altering combat RNG and supports skip/reset', () => {
    const engine = startProtocolRun(741);
    const snap = engine.getSnapshot();
    const rngBefore = snap.protocol!.rng;

    const tut = new ProtocolTutorialManager();
    tut.reset();

    const tip1 = tut.evaluate(snap, engine.board.tiles);
    expect(tip1?.id).toBe('protocol_intro');
    tut.dismissCurrent();

    const tip2 = tut.evaluate(snap, engine.board.tiles);
    expect(tip2?.id).toBe('enemy_seal');
    tut.dismissCurrent();

    // RNG untouched
    expect(snap.protocol!.rng).toBe(rngBefore);

    tut.skipAll();
    expect(tut.isDisabled()).toBe(true);
    expect(tut.evaluate(snap, engine.board.tiles)).toBeNull();

    tut.reset();
    expect(tut.isDisabled()).toBe(false);
    expect(tut.evaluate(snap, engine.board.tiles)?.id).toBe('protocol_intro');
  });

  it('produces targeted defeat analysis and build synergy hints', () => {
    const engine = startProtocolRun();
    const snap = engine.getSnapshot();
    snap.defeatReason = 'boss_enrage';
    snap.protocol!.history = [{
      wave: 5,
      turn: 8,
      kills: 1,
      casts: 1,
      seals: 0,
      totalSeals: 2,
      sources: ['首领狂暴 −3'],
      shield: 0,
      health: 0,
      rescued: false,
    }];
    const analysis = analyzeDefeat(snap);
    expect(analysis.headline).toContain('狂暴');
    expect(analysis.tips.length).toBeGreaterThan(0);

    // Perk synergy progress hint
    const perkHint = getPerkSynergyHint(snap, 'thunder_crit');
    expect(perkHint).toContain('雷暴矩阵');

    // Relic synergy hint
    expect(getRelicSynergyHint(['折射法则'], '斜角弹匣')).toContain('激活【镜面奇袭】');
    expect(getActiveRelicSynergies(['折射法则', '斜角弹匣']).map(s => s.name)).toEqual(['镜面奇袭']);
  });
});
