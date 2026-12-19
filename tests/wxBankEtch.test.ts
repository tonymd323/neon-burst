import { describe, expect, it } from 'vitest';
import { GameEngine, type DirectHit } from '../src/game/engine';
import { BankEtch } from '../src/render/bankEtch';
import { BALL_RADIUS, BOARD_WIDTH, type GameSnapshot } from '../src/game/types';

const point: DirectHit = {
  x: 105, y: 169, ballId: 33, tileId: 6, wallBoost: false, wallBounced: true,
  first: true, strike: 0, bank: { x: BALL_RADIUS, y: 347.067814 },
};

const engine = new GameEngine();
engine.unlockProtocol();
engine.startProtocol({ levels: {}, buffs: [], weapon: 'splat_nozzle', seed: 77 });
engine.selectStarterCore('fusion_core');
const state = engine.getSnapshot();

function paint(etch: BankEtch, options: {
  aim?: number | null; time?: number; phase?: GameSnapshot['phase'];
  wall?: number; mode?: GameSnapshot['mode']; quiet?: boolean;
} = {}) {
  const { aim = null, time = 3, phase = 'AIMING', wall = 0, mode = 'roguelite', quiet = false } = options;
  const ops: string[] = [];
  const record = (name: string) => (...args: number[]) => ops.push([name, ...args].join('/'));
  const ctx = {
    globalAlpha: 1, save: record('save'), restore: record('restore'), closePath: record('close'),
    beginPath: record('begin'), moveTo: record('move'), lineTo: record('line'), translate: record('origin'),
    scale: record('scale'), fill: record('fill'), stroke: record('stroke'),
  } as unknown as CanvasRenderingContext2D;
  etch.draw(ctx, { ...state, mode, phase, protocol: { ...state.protocol!, wall } }, time, aim, quiet);
  return ops;
}

describe('one-shot cushion etch', () => {
  it('leaves one measured height, never a substitute line or persistent marker', () => {
    const etch = new BankEtch();
    etch.hit({ ...point, first: false }, 1);
    etch.hit({ ...point, wallBounced: false }, 1);
    etch.hit({ ...point, bank: null }, 1);
    expect(paint(etch)).toEqual([]);
    etch.hit(point, 1);
    etch.hit({ ...point, bank: { x: BALL_RADIUS, y: 297 } }, 2);
    const marks = paint(etch, { aim: BALL_RADIUS });
    expect(marks).toContain('origin/0/347.067814');
    expect(marks.at(-1)).toBe('restore');
    expect(marks).not.toContain('fill');
    expect(paint(etch, { aim: 220 })).toEqual([]);
    expect(paint(etch, { aim: BOARD_WIDTH - BALL_RADIUS })).toEqual([]);
    etch.reset();
    expect(paint(etch)).toEqual([]);
  });

  it('does not cue a blocked side, another mode, a reward panel or a completed run', () => {
    const etch = new BankEtch();
    etch.hit(point, 1);
    expect(paint(etch, { wall: -1 })).toEqual([]);
    expect(paint(etch, { wall: 2 }).length).toBeGreaterThan(0);
    expect(paint(etch, { mode: 'zen' })).toEqual([]);
    expect(paint(etch, { phase: 'PERK_SELECT' })).toEqual([]);
    expect(paint(etch, { phase: 'GAME_OVER' })).toEqual([]);
  });

  it('stamps a static vector bolt in quiet mode only when real wall equipment was spent', () => {
    const etch = new BankEtch();
    etch.hit(point, 1);
    expect(paint(etch, { phase: 'FIRING' })).not.toContain('fill');
    etch.reset();
    etch.hit({ ...point, wallBoost: true, bank: { x: BOARD_WIDTH - BALL_RADIUS, y: 456 } }, 1);
    const impact = paint(etch, { phase: 'FIRING', time: 1.01, quiet: true });
    expect(impact).toContain('origin/400/456');
    expect(impact).toContain('fill');
    expect(impact).toEqual(paint(etch, { phase: 'FIRING', time: 2, quiet: true }));
    expect(paint(etch, { phase: 'AIMING' })).not.toContain('fill');
  });
});
