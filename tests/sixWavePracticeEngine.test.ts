import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardManager } from '../src/game/board';
import { COMBAT_TICK_SEC, GameEngine } from '../src/game/engine';
import { createDefaultMetaState } from '../src/game/meta';
import { COMBAT_RULESET } from '../src/game/ruleset';
import { SIX_WAVE_PRACTICE_SEED, SIX_WAVE_PRACTICE_WAVES } from '../src/game/sixWavePractice';
import {
  BOARD_WIDTH, CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type GameEvent,
} from '../src/game/types';

type Route = 'right' | 'left';
type Playback = 'normal' | 'fast' | 'quick';

function newFixed(event?: (ev: GameEvent) => void) {
  const engine = new GameEngine(event);
  expect(engine.useCombatRuleset(COMBAT_RULESET)).toBe(true);
  return engine;
}

function shoot(e: GameEngine, x: number, y: number, playback: Playback = 'quick', recall = false) {
  e.updateAim(x, y);
  expect(e.launchAim()).toBe(true);
  if (recall) {
    e.recallBalls();
    return;
  }
  if (playback === 'fast' && !e.getSnapshot().fastForward) e.toggleFastForward();
  if (playback === 'quick') e.quickFinishVolley();
  const dt = playback === 'fast' ? COMBAT_TICK_SEC / 2 : COMBAT_TICK_SEC;
  for (let i = 0; i < 4000 && e.getSnapshot().phase === 'FIRING'; ++i) e.update(dt);
  expect(e.getSnapshot().phase).not.toBe('FIRING');
}

function actualState(e: GameEngine) {
  const s = e.getSnapshot();
  const b = e.board.checkpoint();
  return {
    wave: s.wave, phase: s.phase, launchX: s.launchX, score: s.score,
    health: s.coreHealth, shield: s.coreShield, shieldMax: s.maxCoreShield,
    balls: s.totalBalls, combo: s.maxCombo,
    practice: s.sixWavePractice,
    board: b.tiles.map(({ hitFlash, squash, displayHp, ...tile }) => tile),
    rng: b.random, nextId: b.nextId,
  };
}

function firstFive(e: GameEngine, route: Route, playback: Playback = 'quick') {
  const trace = [actualState(e)];
  shoot(e, 200, 304, playback);
  expect(e.getSnapshot()).toMatchObject({ phase: 'AIMING', wave: 2, launchX: 200 });
  trace.push(actualState(e));

  shoot(e, route === 'right' ? 300 : 35, 404, playback);
  expect(e.getSnapshot()).toMatchObject({ phase: 'PRACTICE_SELECT', wave: 2 });
  const decision = e.getSnapshot().sixWavePractice!;
  expect(decision.choices.map(c => c.id)).toEqual(['hold-line', 'breach']);
  expect(decision.turns).toBe(2);
  expect(e.saveCheckpoint()).toBeNull();
  expect(e.chooseSixWavePractice('split')).toBe(false);
  e.updateAim(200, 210);
  expect(e.launchAim()).toBe(false);
  trace.push(actualState(e));

  expect(e.chooseSixWavePractice(route === 'right' ? 'hold-line' : 'breach')).toBe(true);
  expect(e.chooseSixWavePractice('hold-line')).toBe(false);
  expect(e.getSnapshot()).toMatchObject({ phase: 'AIMING', wave: 3 });
  trace.push(actualState(e));
  shoot(e, 269, 491, playback);
  expect(e.getSnapshot()).toMatchObject({ phase: 'AIMING', wave: 4 });
  trace.push(actualState(e));

  shoot(e, 269, 445, playback);
  expect(e.getSnapshot()).toMatchObject({ phase: 'PRACTICE_SELECT', wave: 4 });
  expect(e.getSnapshot().sixWavePractice!.choices.map(c => c.id)).toEqual(['splash', 'split']);
  trace.push(actualState(e));
  const beforeWaveFourCard = e.getSnapshot();
  expect(e.chooseSixWavePractice(route === 'right' ? 'splash' : 'split')).toBe(true);
  expect(e.getSnapshot()).toMatchObject({
    phase: 'AIMING', wave: 5, coreShield: beforeWaveFourCard.coreShield,
    maxCoreShield: beforeWaveFourCard.maxCoreShield, totalBalls: beforeWaveFourCard.totalBalls,
  });
  shoot(e, 315, 445, playback);
  const s = e.getSnapshot();
  expect(s).toMatchObject({ phase: 'AIMING', wave: 6, bossName: null, protocol: null });
  expect(s.sixWavePractice).toMatchObject({
    turns: 5, bossTurnsUsed: 0, bossTurnsLimit: 3, totalWaves: 6,
    selectedRuleIds: route === 'right' ? ['hold-line', 'splash'] : ['breach', 'split'],
  });
  expect(e.board.tiles.find(t => t.id === s.sixWavePractice!.targetTileId)).toMatchObject({
    kind: 'square', widthCells: 2, heightCells: 2, hp: 14,
  });
  trace.push(actualState(e));
  return trace;
}

function finishBoss(e: GameEngine, playback: Playback, recall = false) {
  const trace: ReturnType<typeof actualState>[] = [];
  for (let i = 0; i < 3 && e.getSnapshot().phase === 'AIMING'; i++) {
    const id = e.getSnapshot().sixWavePractice!.targetTileId;
    const t = e.board.tiles.find(tile => tile.id === id)!;
    shoot(e, GRID_OFFSET_X + (t.col + .35) * CELL_SIZE,
      GRID_OFFSET_Y + (t.row + t.heightCells) * CELL_SIZE - 7, playback, recall);
    trace.push(actualState(e));
  }
  return trace;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('private six-wave practice engine', () => {
  it('opens directly with a fixed seed and nine balls, never replacing an existing old run', () => {
    const e = new GameEngine();
    expect(e.startSixWavePractice()).toBe(false);
    expect(e.useCombatRuleset(COMBAT_RULESET)).toBe(true);
    expect(e.startSixWavePractice(-1)).toBe(false);
    expect(e.startSixWavePractice(Number.NaN)).toBe(false);
    e.startGame('roguelite', { promptStarter: true });
    const oldCheckpoint = e.saveCheckpoint();
    expect(oldCheckpoint).toBeTruthy();
    expect(e.startSixWavePractice()).toBe(false);
    expect(e.saveCheckpoint()).toBe(oldCheckpoint);
    e.returnToMenu();
    expect(e.startSixWavePractice()).toBe(true);
    expect(e.getSnapshot()).toMatchObject({
      phase: 'AIMING', wave: 1, totalBalls: 9, launchX: BOARD_WIDTH / 2,
      heroId: 'inkling_ace', equippedWeapon: 'splat_nozzle', protocol: null,
      sixWavePractice: { seed: SIX_WAVE_PRACTICE_SEED, outcome: null, turns: 0 },
    });
    expect(e.restoreCheckpoint(oldCheckpoint!)).toBe(false);
    expect(e.saveCheckpoint()).toBeNull();
  });

  it.each(['right', 'left'] as const)('has a real W2 tradeoff and clears in two W6 shots via the %s route', route => {
    const events: GameEvent[] = [];
    const e = newFixed(ev => events.push(ev));
    expect(e.startSixWavePractice()).toBe(true);
    const trace = firstFive(e, route);
    const waveTwo = trace[2]!;
    expect([waveTwo.shield, waveTwo.balls, waveTwo.practice!.breaches]).toEqual(
      route === 'right' ? [3, 9, 0] : [2, 10, 1],
    );
    const boss = finishBoss(e, 'quick');
    expect(boss).toHaveLength(2);
    expect(e.getSnapshot()).toMatchObject({
      phase: 'GAME_OVER', wave: 6, victoryAchieved: false, lastRunCoinsEarned: 0, lastRunParagonXp: 0,
      sixWavePractice: { turns: 7, bossTurnsUsed: 2, outcome: 'cleared', failureReason: null },
    });
    expect(e.getSnapshot().score).toBeGreaterThan(0);
    expect(e.getSnapshot().sixWavePractice!.bricksDestroyed).toBe(events.filter(ev => ev.type === 'brick_destroy').length);
    expect(events.filter(ev => ev.type === 'game_over' || ev.type === 'tier_victory')).toHaveLength(0);
  });

  it('offers exclusive W2 rewards from the same full-shield double-benefit shot and preserves the real perks', () => {
    const guardEvents: GameEvent[] = [];
    const pierceEvents: GameEvent[] = [];
    const guard = newFixed(ev => guardEvents.push(ev));
    const pierce = newFixed(ev => pierceEvents.push(ev));
    for (const engine of [guard, pierce]) {
      expect(engine.startSixWavePractice()).toBe(true);
      shoot(engine, 200, 304);
      // A good angle may both destroy the threatening brick and collect the bonus ball.
      shoot(engine, 319.224, 404);
      expect(engine.getSnapshot()).toMatchObject({
        phase: 'PRACTICE_SELECT', wave: 2, coreShield: 3, maxCoreShield: 3, totalBalls: 10,
        sixWavePractice: { selectedRuleIds: [], breaches: 0 },
      });
      expect(engine.chooseSixWavePractice('split')).toBe(false);
    }
    expect(actualState(guard)).toEqual(actualState(pierce));
    expect(guard.chooseSixWavePractice('hold-line')).toBe(true);
    expect(pierce.chooseSixWavePractice('breach')).toBe(true);
    const grantShield = guard.getSnapshot();
    const grantBall = pierce.getSnapshot();
    expect(grantShield).toMatchObject({
      phase: 'AIMING', wave: 3, coreShield: 4, maxCoreShield: 4, totalBalls: 10,
      perks: { emp_breaker: 1, phase_pierce: 0 }, sixWavePractice: { selectedRuleIds: ['hold-line'] },
    });
    expect(grantBall).toMatchObject({
      phase: 'AIMING', wave: 3, coreShield: 3, maxCoreShield: 3, totalBalls: 11,
      perks: { emp_breaker: 0, phase_pierce: 1 }, sixWavePractice: { selectedRuleIds: ['breach'] },
    });
    expect(guard.chooseSixWavePractice('breach')).toBe(false);
    expect(pierce.chooseSixWavePractice('breach')).toBe(false);
    expect(guard.getSnapshot()).toEqual(grantShield);
    expect(pierce.getSnapshot()).toEqual(grantBall);

    for (const engine of [guard, pierce]) shoot(engine, 269, 491);
    expect(guardEvents.find(ev => ev.type === 'shield_break')).toMatchObject({ x: 269, y: 491, fullBreak: true });
    expect(pierceEvents.find(ev => ev.type === 'shield_break')).toMatchObject({ x: 269, y: 491, fullBreak: false });
  });

  it('ends after the third actual boss launch when the target is still alive, without a fourth attempt', () => {
    const e = newFixed();
    expect(e.startSixWavePractice()).toBe(true);
    firstFive(e, 'right');
    const attempts = finishBoss(e, 'quick', true);
    expect(attempts).toHaveLength(3);
    expect(attempts.map(a => a.practice?.bossTurnsUsed)).toEqual([1, 2, 3]);
    expect(e.getSnapshot()).toMatchObject({
      phase: 'GAME_OVER', wave: 6, sixWavePractice: { turns: 8, outcome: 'failed', failureReason: 'boss-remaining' },
    });
    e.updateAim(140, 248);
    expect(e.launchAim()).toBe(false);
    const stillThere = e.board.tiles.find(t => t.id === e.getSnapshot().sixWavePractice?.targetTileId)!;
    expect(stillThere.hp).toBe(14);
    expect(e.saveCheckpoint()).toBeNull();
  });

  it('loses naturally on three completed missed volleys without any recall or fourth shot', () => {
    const e = newFixed();
    expect(e.startSixWavePractice()).toBe(true);
    firstFive(e, 'right');
    const targetId = e.getSnapshot().sixWavePractice!.targetTileId;
    const hp = () => e.board.tiles.find(t => t.id === targetId)?.hp;
    expect(hp()).toBe(14);
    const log = [];
    for (let i = 1; i <= 3; ++i) {
      shoot(e, e.getSnapshot().launchX, 320, 'normal');
      const s = e.getSnapshot();
      expect(s.sixWavePractice!.bossTurnsUsed).toBe(i);
      log.push([s.phase, s.sixWavePractice!.outcome, hp()]);
    }
    expect(log).toEqual([['AIMING', null, 14], ['AIMING', null, 14], ['GAME_OVER', 'failed', 14]]);
    expect(e.getSnapshot().sixWavePractice).toMatchObject({ turns: 8, failureReason: 'boss-remaining' });
    e.updateAim(140, 248);
    expect(e.launchAim()).toBe(false);
  });

  it('replays the same board, RNG, two choices and final state after returning from the result', () => {
    const e = newFixed();
    expect(e.startSixWavePractice()).toBe(true);
    const first = [...firstFive(e, 'right', 'normal'), ...finishBoss(e, 'normal')];
    expect(e.getSnapshot().sixWavePractice?.outcome).toBe('cleared');
    expect(e.replaySixWavePractice()).toBe(true);
    expect(e.getSnapshot()).toMatchObject({
      phase: 'AIMING', wave: 1, score: 0, totalBalls: 9, launchX: 200, fastForward: false,
      coreShield: 3, maxCoreShield: 3,
      sixWavePractice: { turns: 0, bossTurnsUsed: 0, choices: [], selectedRuleIds: [], outcome: null },
    });
    expect([...firstFive(e, 'right', 'fast'), ...finishBoss(e, 'fast')]).toEqual(first);
  });

  it('classifies manual exit even from the choice gate as abandonment, not a win or term-limit loss', () => {
    const e = newFixed();
    expect(e.startSixWavePractice()).toBe(true);
    shoot(e, 200, 304);
    shoot(e, 300, 404);
    expect(e.getSnapshot().phase).toBe('PRACTICE_SELECT');
    expect(e.settleCurrentRun()).toBe(true); // Legacy controls cannot write an old result either.
    expect(e.getSnapshot()).toMatchObject({
      phase: 'GAME_OVER',
      victoryAchieved: false,
      sixWavePractice: { outcome: 'abandoned', failureReason: null, choices: [], turns: 2 },
    });
    expect(e.settleSixWavePractice()).toBe(false);
    expect(e.chooseSixWavePractice('hold-line')).toBe(false);
    e.returnToMenu();
    expect(e.getSnapshot()).not.toHaveProperty('sixWavePractice');
    expect(e.getSnapshot()).toMatchObject({ phase: 'MENU', score: 0, ballsInFlight: 0 });
  });

  it('does not read or write old buckets across a week boundary, even with authentic stronger profile state', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T14:59:50Z'));
    const store = new Map<string, string>();
    const io: string[] = [];
    vi.stubGlobal('localStorage', {
      getItem(key: string) { io.push('read:' + key); return store.get(key) ?? null; },
      setItem(key: string, text: string) { io.push('write:' + key); store.set(key, text); },
      removeItem(key: string) { io.push('remove:' + key); store.delete(key); },
      key(index: number) { return [...store.keys()][index] ?? null; },
      get length() { return store.size; },
    });
    const e = new GameEngine(undefined, null, undefined, () => 's1');
    expect(e.useCombatRuleset(COMBAT_RULESET)).toBe(true);
    const profile = createDefaultMetaState();
    profile.selectedHero = 'gold_captain';
    profile.heroLevels.gold_captain = 3;
    profile.equippedWeapon = 'heavy_roller';
    profile.equipLevels.heavy_roller = 5;
    profile.drinkInventory.drink_volt_soda = 4;
    profile.armedDrinks = ['drink_volt_soda'];
    profile.inkCoins = 777;
    profile.paragon.xp = 432;
    e.restoreProgress(profile);
    e.setUnlockedTier(4);
    store.set('existing-checkpoint', '{"retain":true}');
    const original = [...store.entries()];
    io.length = 0;
    expect(e.startSixWavePractice()).toBe(true);
    vi.setSystemTime(new Date('2026-12-19T16:00:10Z'));
    expect(e.getSnapshot()).toMatchObject({
      heroId: 'inkling_ace', equippedWeapon: 'splat_nozzle', inkCoins: 0, paragonLevel: 0,
      runDrinks: [], bestScore: 0, overdriveCharge: 0,
    });
    expect(e.getMetaState()).toMatchObject({ selectedHero: 'inkling_ace', inkCoins: 0, armedDrinks: [] });
    expect(e.buyOverclockBoost()).toBe(false);
    expect(e.equipItem('heavy_roller')).toBe(false);
    expect(e.buyTacticalDrink('drink_volt_soda')).toBe(false);
    expect(e.reviveWithAd()).toBe(false);
    expect(e.rerollWithAd()).toBe(false);
    expect(e.doubleRunCoins()).toBe(false);
    e.setUnlockedTier(5);
    e.unlockProtocol();
    e.setMuted(true);

    firstFive(e, 'right');
    finishBoss(e, 'quick');
    expect(e.getSnapshot()).toMatchObject({
      sixWavePractice: { outcome: 'cleared' }, bestScore: 0, bestRogueliteScore: 0, bestZenScore: 0,
      canAdReroll: false, canRevive: false, canDoubleCoins: false,
    });
    expect(e.saveCheckpoint()).toBeNull();
    expect(e.replaySixWavePractice()).toBe(true);
    expect(e.settleSixWavePractice()).toBe(true);
    e.returnToMenu();
    expect(io).toEqual([]);
    expect([...store.entries()]).toEqual(original);
    expect(e.getMetaState()).toMatchObject({
      selectedHero: 'gold_captain', equippedWeapon: 'heavy_roller', inkCoins: 777,
      drinkInventory: { drink_volt_soda: 4 }, armedDrinks: ['drink_volt_soda'], paragon: { xp: 432 },
    });
    expect(e.getSnapshot()).toMatchObject({ unlockedTier: 4, protocolUnlocked: false, muted: false });
  });
});

describe('authored target placement', () => {
  it('keeps a survivor and reserves the entire alternate 2×2 target footprint', () => {
    const b = new BoardManager();
    b.reset(SIX_WAVE_PRACTICE_SEED);
    const authored = SIX_WAVE_PRACTICE_WAVES[5]!.tiles.find(t => t.target)!;
    b.addSixWavePracticeTiles(5, [{ kind: 'square', col: authored.col + 1, row: authored.row + 1, hp: 25 }]);
    const blocker = b.tiles[0]!;
    const target = b.addSixWavePracticeTiles(6, SIX_WAVE_PRACTICE_WAVES[5]!.tiles)!;
    expect(target).toMatchObject({ kind: 'square', widthCells: 2, heightCells: 2 });
    expect([target.col, target.row]).not.toEqual([authored.col, authored.row]);
    expect(b.tiles).toContain(blocker);
    expect(new Set(b.tiles.map(t => t.id)).size).toBe(b.tiles.length);
    for (const t of b.tiles) if (t !== target) {
      expect(target.col < t.col + t.widthCells && target.col + 2 > t.col &&
        target.row < t.row + t.heightCells && target.row + 2 > t.row).toBe(false);
    }
  });
});
