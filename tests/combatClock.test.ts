import { describe, expect, it, vi } from 'vitest';
import { COMBAT_TICK_SEC, GameEngine } from '../src/game/engine';
import { COMBAT_RULESET } from '../src/game/ruleset';
import { PRESETS } from '../src/game/protocol';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type StarterCoreId, type Tile } from '../src/game/types';
import { createMulberry32 } from '../src/game/waveGenerator';

type Playback = { dt: () => number; speed?: boolean; quick?: boolean };
const fixed = (hz: number, speed = false, quick = false): Playback => ({ dt: () => 1 / hz, speed, quick });
const cores: StarterCoreId[] = ['thunder_core', 'phantom_core', 'fusion_core'];

function fixedEngine(onEvent?: ConstructorParameters<typeof GameEngine>[0]): GameEngine {
  const e = new GameEngine(onEvent);
  expect(e.useCombatRuleset(COMBAT_RULESET)).toBe(true);
  return e;
}

function battleState(engine: GameEngine) {
  const s = engine.getSnapshot();
  const b = engine.board.checkpoint();
  return {
    tick: engine.combatTick, phase: s.phase, wave: s.wave, score: s.score,
    shield: s.coreShield, health: s.coreHealth, launchX: s.launchX, totalBalls: s.totalBalls,
    maxCombo: s.maxCombo, overdriveCharge: s.overdriveCharge, defeatReason: s.defeatReason,
    protocol: s.protocol, pending: s.ballsPendingLaunch, flying: s.ballsInFlight,
    boardRng: [b.random, b.buffs, b.nextId],
    tiles: b.tiles.map(({ hitFlash, squash, displayHp, ...authoritative }) => authoritative),
  };
}

function finish(engine: GameEngine, playback: Playback) {
  if (playback.speed) engine.toggleFastForward();
  if (playback.quick) engine.quickFinishVolley();
  for (let frame = 0; frame < 8000 && engine.getSnapshot().phase === 'FIRING'; frame++) {
    engine.update(playback.dt());
  }
  const state = battleState(engine);
  expect(state.phase).not.toBe('FIRING');
  expect(state.pending).toBe(0);
  expect(state.flying).toBe(0);
  return state;
}

function seededProtocol(seed: number, preset: number, core: StarterCoreId, x: number) {
  const engine = fixedEngine();
  engine.unlockProtocol();
  expect(engine.startProtocol({ ...PRESETS[preset]!.config, seed })).toBe(true);
  engine.selectStarterCore(core);
  engine.updateAim(x, 155);
  expect(engine.launchAim()).toBe(true);
  return engine;
}

function byExactTick(engine: GameEngine, tick: number, action: () => void) {
  const internal = engine as unknown as { advanceFixedCombatTick(): void };
  const advance = internal.advanceFixedCombatTick.bind(engine);
  internal.advanceFixedCombatTick = () => {
    if (engine.combatTick === tick) action();
    if (engine.getSnapshot().phase === 'FIRING') advance();
  };
}

function deviceTile(id: number, kind: Tile['kind'], col: number, row: number): Tile {
  return {
    id, kind, col, row, hp: 50000, maxHp: 50000, value: 0, hue: 185,
    hitFlash: 0, squash: 0, triggeredThisTurn: false, widthCells: 1, heightCells: 1,
  };
}

describe('fixed authoritative combat clock', () => {
  it('waits for a complete simulation tick and accumulates half ticks without a partial collision', () => {
    const engine = seededProtocol(15031, 0, 'thunder_core', 200);
    const ready = engine.getSnapshot().ballsPendingLaunch;
    engine.update(COMBAT_TICK_SEC / 2);
    expect(engine.combatTick).toBe(0);
    expect(engine.getSnapshot().ballsPendingLaunch).toBe(ready);
    engine.update(COMBAT_TICK_SEC / 2);
    expect(engine.combatTick).toBe(1);
    expect(engine.getSnapshot().ballsPendingLaunch).toBe(ready - 1);
  });

  it('replays all 144 original audit openings across playback schedules', () => {
    const modes = [
      fixed(30), fixed(40), fixed(120), fixed(60, true), fixed(120, true),
      fixed(60, false, true), fixed(30, true, true),
      (() => {
        let frame = 0;
        return { dt: () => [1 / 60, 1 / 50, 1 / 24, 1 / 60, 1 / 35][frame++ % 5]! };
      })(),
    ];
    for (let i = 0; i < 8; i++) {
      const seed = 15031 + i * 97;
      for (const core of cores) for (const preset of [0, 1]) for (const x of [72, 200, 323]) {
        const expected = finish(seededProtocol(seed, preset, core, x), fixed(60));
        for (const [mode, playback] of modes.entries()) {
          const actual = finish(seededProtocol(seed, preset, core, x), playback);
          expect(actual, [seed, core, preset, x, mode].join('/')).toEqual(expected);
        }
      }
    }
  }, 30000);

  it.each(['roguelite', 'zen'] as const)('compares %s with test-only seed control', mode => {
    function play(playback: Playback) {
      const rng = vi.spyOn(Math, 'random').mockImplementation(createMulberry32(17317));
      try {
        const e = fixedEngine();
        const reset = e.board.reset.bind(e.board);
        e.board.reset = (seed = 29213) => reset(seed);
        e.startGame(mode, { promptStarter: mode === 'roguelite' });
        if (mode === 'roguelite') e.selectStarterCore('fusion_core');
        e.updateAim(323, 155);
        expect(e.launchAim()).toBe(true);
        return finish(e, playback);
      } finally {
        rng.mockRestore();
      }
    }
    const expected = play(fixed(60));
    for (const playback of [fixed(30), fixed(120), fixed(60, true), fixed(120, true, true)]) {
      expect(play(playback)).toEqual(expected);
    }
  });

  it('honors a real Overdrive at the same tick and keeps manual recall a distinct action', () => {
    const play = (playback: Playback, manualRecall = false) => {
      const e = seededProtocol(15031, 0, 'thunder_core', 200);
      Object.assign(e, { overdriveCharge: 100 });
      let castTick = -1;
      byExactTick(e, 37, () => {
        if (e.activateOverdrive()) castTick = e.combatTick;
      });
      if (manualRecall) byExactTick(e, 41, () => e.recallBalls());
      return { end: finish(e, playback), castTick };
    };

    const canonical = play(fixed(60));
    expect(canonical.castTick).toBe(37);
    expect(play(fixed(30))).toEqual(canonical);
    expect(play(fixed(120, true))).toEqual(canonical);
    expect(play(fixed(60, false, true))).toEqual(canonical);
    const cut = play(fixed(60), true);
    expect(cut.end.tick).toBeLessThan(canonical.end.tick);
    expect(cut.end).not.toEqual(canonical.end);
  });

  it.each([30, 60, 120])('keeps laser eligibility on logical ticks at %s Hz regardless of visual flash', hz => {
    const triggers: number[] = [];
    const e = fixedEngine(ev => { if (ev.type === 'laser_fire') triggers.push(e.combatTick); });
    e.startGame('zen');
    const laser = deviceTile(21, 'laser_h', 2, 4);
    e.board.tiles = [laser, deviceTile(22, 'square', 4, 4)];
    e.updateAim(200, 180);
    expect(e.launchAim()).toBe(true);
    Object.assign(e, { launchQueue: [], launchQueueIndex: 0 });
    Object.assign(e.balls[0]!, {
      active: true, x: GRID_OFFSET_X + 2.5 * CELL_SIZE, y: GRID_OFFSET_Y + 4.5 * CELL_SIZE,
      vx: 0, vy: 0, damage: 1,
    });
    for (let frame = 0; frame < hz / 2; frame++) {
      laser.hitFlash = frame % 2 ? 1 : 0;
      e.update(1 / hz);
    }
    expect(triggers).toEqual([1, 8, 15, 22, 29]);
  });

  it('bounds a stuck volley on the same game tick across modes without early Quick Finish recall', () => {
    const run = (playback: Playback) => {
      const events: string[] = [];
      const e = fixedEngine(ev => events.push(ev.type));
      e.startGame('zen');
      e.board.tiles = [];
      e.updateAim(200, 100);
      expect(e.launchAim()).toBe(true);
      Object.assign(e, { launchQueue: [], launchQueueIndex: 0 });
      Object.assign(e.balls[0]!, { active: true, x: 200, y: 400, vx: 0, vy: 0 });
      const end = finish(e, playback);
      return { tick: end.tick, x: end.launchX, wave: end.wave, clears: events.filter(x => x === 'wave_clear').length };
    };
    const state = run(fixed(30));
    expect(state).toEqual({ tick: 3600, x: 200, wave: 2, clears: 1 });
    expect(run(fixed(60, true))).toEqual(state);
    expect(run(fixed(120, true, true))).toEqual(state);
  });
});
