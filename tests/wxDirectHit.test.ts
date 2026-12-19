import { describe, expect, it } from 'vitest';
import { GameEngine, type DirectHit } from '../src/game/engine';
import { BOARD_WIDTH, BALL_RADIUS, type GameEvent, type Tile } from '../src/game/types';

type Setup = 'plain' | 'shield' | 'bomb' | 'phantom' | 'skip' | 'zen' | 'roguelite';

function volley(x = 23, y = 280, setup: Setup = 'plain', build: 'base' | 'cell' | 'fang' | 'both' = 'base') {
  const hits: DirectHit[] = [];
  const events: GameEvent[] = [];
  const e: GameEngine = new GameEngine((event) => {
    events.push(event);
    const hit = e.directHit(event);
    if (hit) hits.push(hit);
  });
  if (setup === 'zen' || setup === 'roguelite') {
    e.startGame(setup);
    if (setup === 'roguelite') e.selectStarterCore('fusion_core');
  } else {
    e.unlockProtocol();
    expect(e.startProtocol({ levels: {}, buffs: [], weapon: 'splat_nozzle', seed: 77 })).toBe(true);
    e.selectStarterCore('fusion_core');
    e.getSnapshot().protocol!.strike = 3;
  }
  e.board.tiles = Array.from({ length: 8 }, (_, col): Tile => ({
    id: col + 1, col, row: 1, kind: setup === 'bomb' ? 'bomb' : 'square',
    hp: setup === 'bomb' ? 1 : 100, maxHp: 100, shieldHp: setup === 'shield' ? 400 : 0,
    widthCells: 1, heightCells: 1, value: 1, hue: 105, hitFlash: 0, squash: 0, triggeredThisTurn: false,
  }));
  if (build !== 'base') {
    const perks = { ...e.getSnapshot().perks, wall_ricochet_trigger: build === 'fang' ? 0 : 2 };
    Object.assign(e, { perks, weaponRemodels: build === 'cell' ? [] : ['remodel_ricochet_fang'] });
  }
  e.updateAim(x, y);
  expect(e.launchAim()).toBe(true);
  if (setup === 'skip') e.quickFinishVolley();
  if (setup === 'phantom') {
    e.update(1 / 60);
    e.balls[0]!.isPhantom = true;
  }
  let firstObservedY: number | undefined;
  for (let i = 0; i < 700 && e.getSnapshot().phase === 'FIRING'; i++) {
    e.update(1 / 240);
    if (firstObservedY === undefined && e.balls[0]!.wallBounced) firstObservedY = e.balls[0]!.y;
  }
  return { e, events, hits, banks: hits.filter(h => h.bank), firstObservedY };
}

describe('read-only first contact, not a predicted shot', () => {
  it.each([[23, BALL_RADIUS, 1], [377, BOARD_WIDTH - BALL_RADIUS, 8]])(
    'returns the actual side reflection on a lead hit at aim X=%i only', (x, edge, tileId) => {
      const { e, events, hits, banks, firstObservedY } = volley(x);
      expect(hits.length).toBeGreaterThan(1);
      expect(banks).toHaveLength(1);
      expect(hits[0]).toMatchObject({ tileId, first: true, wallBounced: true, strike: 3, bank: { x: edge } });
      // Observation is after one or two physics substeps, not a preview computed from the aim.
      expect(Math.abs(banks[0]!.bank!.y - firstObservedY!)).toBeLessThan(2.5);
      expect(events.every(ev => e.directHit(ev) === null)).toBe(true);
    },
  );

  it.each(['cell', 'fang', 'both'] as const)('marks the %s build only on an actual amplified impact', build => {
    expect(volley(23).hits[0]!.wallBoost).toBe(false);
    expect(volley(200, 280, 'plain', build).hits[0]!.wallBoost).toBe(false);
    expect(volley(23, 280, 'plain', build).banks[0]!.wallBoost).toBe(true);
    expect(volley(23, 280, 'shield', build).hits).toHaveLength(0);
  });

  it('only attributes the direct bonus to an unbanked hit', () => {
    const { hits, banks } = volley(200);
    expect(hits[0]).toMatchObject({ first: true, wallBounced: false, strike: 1, bank: null });
    expect(banks).toHaveLength(0);
  });

  it('does not take credit for a chain reaction or for an absorbed shield impact', () => {
    const chain = volley(23, 280, 'bomb');
    expect(chain.events.filter(ev => ev.type === 'brick_hit')).toHaveLength(8);
    expect(chain.hits.map(h => h.tileId)).toEqual([1]);
    const shield = volley(23, 280, 'shield');
    expect(shield.events.some(ev => ev.type === 'shield_break')).toBe(true);
    expect(shield.hits).toHaveLength(0);
  });

  it('does not invent a one-cushion line from a multi-wall, phantom or skipped volley', () => {
    const wide = volley(23, 550);
    expect(wide.hits[0]).toMatchObject({ first: true, wallBounced: true, strike: 3, bank: null });
    expect(wide.banks).toHaveLength(0);
    expect(volley(23, 280, 'phantom').banks).toHaveLength(0);
    expect(volley(23, 280, 'skip').banks).toHaveLength(0);
  });

  it('supports the original roguelite without claiming a protocol bonus; Zen is untouched', () => {
    const rogue = volley(23, 280, 'roguelite');
    expect(rogue.banks).toHaveLength(1);
    expect(rogue.banks[0]!.strike).toBe(0);
    const zen = volley(23, 280, 'zen');
    expect(zen.events.some(ev => ev.type === 'brick_hit')).toBe(true);
    expect(zen.hits).toHaveLength(0);
  });
});
