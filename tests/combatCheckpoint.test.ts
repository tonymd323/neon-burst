import { describe, expect, it } from 'vitest';
import { COMBAT_TICK_SEC, GameEngine } from '../src/game/engine';
import type { ProtocolState } from '../src/game/protocol';
import { COMBAT_RULESET, LEGACY_COMBAT_RULESET } from '../src/game/ruleset';

function fixedEngine() {
  const e = new GameEngine();
  expect(e.useCombatRuleset(COMBAT_RULESET)).toBe(true);
  e.unlockProtocol();
  return e;
}

function atBossReinforcement(wave: 5 | 10 | 15) {
  const e = fixedEngine();
  expect(e.startProtocol({ seed: 286, levels: { extreme: 3 }, buffs: [] })).toBe(true);
  e.selectStarterCore('thunder_core');
  e.board.reset(286);
  e.board.spawnWave(wave, 'roguelite', e.getSnapshot().totalBalls, { crisisTier: 5 });
  const boss = e.board.getBossTile()!;
  expect(boss).toBeTruthy();
  e.board.tiles = [boss];
  const firstFixtureId = e.board.nextTileIdMarker;
  Object.assign(e, { wave, bossTurnsLeft: 7 });
  const p = (e as unknown as { protocol: ProtocolState }).protocol;
  p.bossTurn = 1;
  p.nodes = [];
  if (wave === 15) {
    p.inherited = ['time', 'bomb'];
    p.phase = 1;
  }
  e.updateAim(200, 155);
  expect(e.launchAim()).toBe(true);
  // A legal explicit recall resolves the current boss turn and asks for its
  // reinforcement via exactly the same Engine/Board path as normal play.
  e.recallBalls();
  expect(e.getSnapshot()).toMatchObject({ wave, phase: 'AIMING' });
  expect(e.getSnapshot().protocol?.bossTurn).toBe(2);
  const reinforcements = e.board.tiles.filter(t => t.id >= firstFixtureId);
  expect(reinforcements.length).toBeGreaterThan(0);
  const ids = e.board.tiles.map(t => t.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(e.board.nextTileIdMarker).toBeGreaterThan(Math.max(...ids));
  return e;
}

function nextShot(e: GameEngine) {
  e.updateAim(155, 120);
  expect(e.launchAim()).toBe(true);
  for (let steps = 0; steps < 3600 && e.getSnapshot().phase === 'FIRING'; steps++) {
    e.update(COMBAT_TICK_SEC);
  }
  const s = e.getSnapshot();
  const board = e.board.checkpoint();
  return {
    tick: e.combatTick, wave: s.wave, phase: s.phase, score: s.score, shield: s.coreShield,
    health: s.coreHealth, launchX: s.launchX, balls: s.totalBalls, protocol: s.protocol,
    nextId: board.nextId, rng: board.random,
    tiles: board.tiles.map(({ hitFlash, squash, displayHp, ...tile }) => tile),
  };
}

describe('fixed-rules checkpoint integrity', () => {
  it.each([5, 10, 15] as const)('allocates unique IDs and resumes the next shot at boss wave %s', wave => {
    const live = atBossReinforcement(wave);
    const payload = live.saveCheckpoint()!;
    expect(JSON.parse(payload)).toMatchObject({ version: 2, ruleset: COMBAT_RULESET, originRuleset: COMBAT_RULESET });
    const loaded = fixedEngine();
    expect(loaded.restoreCheckpoint(payload)).toBe(true);
    expect(loaded.checkpointRuleset).toBe(COMBAT_RULESET);
    expect(loaded.checkpointIsLegacy).toBe(false);

    expect(nextShot(loaded)).toEqual(nextShot(live));
  });

  it('repairs a known v1 stale counter without reassigning IDs or giving the resumed run a new rules origin', () => {
    const source = atBossReinforcement(5);
    const original = JSON.parse(source.saveCheckpoint()!);
    const v1 = structuredClone(original);
    v1.version = 1;
    delete v1.ruleset;
    delete v1.originRuleset;
    v1.board.nextId = Math.max(...v1.board.tiles.map((t: { id: number }) => t.id));

    const loaded = fixedEngine();
    expect(loaded.restoreCheckpoint(JSON.stringify(v1))).toBe(true);
    expect(loaded.board.checkpoint()).toEqual(original.board);
    expect(loaded.getSnapshot().protocol?.nodes).toEqual(source.getSnapshot().protocol?.nodes);
    expect(loaded.getSnapshot().score).toBe(source.getSnapshot().score);
    expect(loaded.checkpointRuleset).toBe(LEGACY_COMBAT_RULESET);
    expect(loaded.checkpointIsLegacy).toBe(true);
    expect(loaded.useCombatRuleset(COMBAT_RULESET)).toBe(false);

    const savedAgain = loaded.saveCheckpoint()!;
    expect(JSON.parse(savedAgain)).toMatchObject({
      version: 2, ruleset: COMBAT_RULESET, originRuleset: LEGACY_COMBAT_RULESET,
    });
    const reloaded = fixedEngine();
    expect(reloaded.restoreCheckpoint(savedAgain)).toBe(true);
    expect(reloaded.checkpointIsLegacy).toBe(true);
    expect(nextShot(reloaded)).toEqual(nextShot(source));
    expect(reloaded.checkpointIsLegacy).toBe(true);
  });

  it('rejects duplicate IDs and stale modern counters without mutating the receiving engine', () => {
    const source = atBossReinforcement(15);
    const payload = source.saveCheckpoint()!;
    const loaded = fixedEngine();
    const initialBoard = loaded.board.checkpoint();
    const ambiguous = JSON.parse(payload);
    ambiguous.version = 1;
    delete ambiguous.ruleset;
    delete ambiguous.originRuleset;
    ambiguous.board.tiles[1].id = ambiguous.board.tiles[0].id;
    expect(loaded.restoreCheckpoint(JSON.stringify(ambiguous))).toBe(false);
    expect(loaded.getSnapshot().phase).toBe('MENU');
    expect(loaded.board.checkpoint()).toEqual(initialBoard);

    const stale = JSON.parse(payload);
    stale.board.nextId = Math.max(...stale.board.tiles.map((t: { id: number }) => t.id));
    expect(loaded.restoreCheckpoint(JSON.stringify(stale))).toBe(false);
    expect(loaded.board.checkpoint()).toEqual(initialBoard);
    expect(loaded.restoreCheckpoint(payload)).toBe(true);
  });

  it('does not open a fixed-rules snapshot in an engine still using legacy rules', () => {
    const source = atBossReinforcement(10);
    const legacy = new GameEngine();
    legacy.unlockProtocol();
    expect(legacy.checkpointRuleset).toBe(LEGACY_COMBAT_RULESET);
    expect(legacy.restoreCheckpoint(source.saveCheckpoint()!)).toBe(false);
    legacy.startGame('zen');
    expect(JSON.parse(legacy.saveCheckpoint()!).version).toBe(1);
  });
});
