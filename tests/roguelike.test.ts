import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  LAUNCH_Y,
  type GameEvent,
  type Tile,
} from '../src/game/types';
import { BoardManager } from '../src/game/board';
import { GameEngine } from '../src/game/engine';
import { computePerkStats, createEmptyPerks } from '../src/game/perks';
import {
  isValidPassword,
  normalizeUsername,
  validateScorePayload,
} from '../worker/src/validation';

function makeTile(overrides: Partial<Tile> & Pick<Tile, 'id' | 'kind' | 'col' | 'row'>): Tile {
  return {
    widthCells: 1,
    heightCells: 1,
    hp: 20,
    maxHp: 20,
    value: 1,
    hue: 185,
    hitFlash: 0,
    squash: 0,
    triggeredThisTurn: false,
    ...overrides,
  };
}

function runEmptyVolley(engine: GameEngine): void {
  const snap = engine.getSnapshot();
  engine.updateAim(snap.launchX, LAUNCH_Y - 240);
  expect(engine.launchAim()).toBe(true);
  let steps = 0;
  while (engine.getSnapshot().phase === 'FIRING' && steps < 1500) {
    engine.update(0.016);
    steps++;
  }
}

describe('Roguelike Enemy Mechanics', () => {
  it('Energy Shield absorbs normal hits without HP loss, whereas EMP Breaker shatters shield and deals bonus HP damage', () => {
    const board = new BoardManager();
    const events: GameEvent[] = [];
    const shielded = makeTile({
      id: 1,
      kind: 'square',
      col: 2,
      row: 2,
      hp: 20,
      maxHp: 20,
      shieldHp: 2,
      maxShieldHp: 2,
      isElite: true,
    });
    board.tiles.push(shielded);

    board.damageTile(shielded, 4, (ev) => events.push(ev));
    expect(shielded.shieldHp).toBe(1);
    expect(shielded.hp).toBe(20);
    expect(events.some((e) => e.type === 'shield_break' && !e.fullBreak)).toBe(true);

    board.damageTile(shielded, 4, (ev) => events.push(ev), false, { empMult: 1.5 });
    expect(shielded.shieldHp).toBe(0);
    expect(shielded.hp).toBe(14);
    expect(events.some((e) => e.type === 'shield_break' && e.fullBreak)).toBe(true);
  });

  it('Regen Crystal heals at end of turn unless corroded, and corrosion amplifies damage', () => {
    const board = new BoardManager();
    const regenTile = makeTile({
      id: 2,
      kind: 'square',
      col: 3,
      row: 2,
      hp: 10,
      maxHp: 20,
      regenRate: 0.25,
      isElite: true,
    });
    board.tiles.push(regenTile);

    board.advanceRoguelikeTurn();
    expect(regenTile.hp).toBe(15);

    // Apply corrosion damage: 4 * 1.25 = 5 -> hp becomes 10 and corroded=true
    board.damageTile(regenTile, 4, undefined, false, { corrosionBonus: 0.25 });
    expect(regenTile.corroded).toBe(true);
    expect(regenTile.hp).toBe(10);

    // End of turn should NOT heal corroded tile
    board.advanceRoguelikeTurn();
    expect(regenTile.hp).toBe(10);
  });

  it('Blitz Striker advances 2 rows per turn unless frozen by Cryo Lock', () => {
    const board = new BoardManager();
    const blitz = makeTile({
      id: 3,
      kind: 'square',
      col: 1,
      row: 1,
      fastStep: true,
      isElite: true,
    });
    board.tiles.push(blitz);

    board.advanceRoguelikeTurn();
    expect(blitz.row).toBe(3);

    board.damageTile(blitz, 2, undefined, true, { applyCryo: true });
    expect(blitz.cryoFrozen).toBe(true);

    board.advanceRoguelikeTurn();
    expect(blitz.row).toBe(4);
    expect(blitz.cryoFrozen).toBe(false);
  });

  it('Black Hole swallows balls during FIRING without permanently reducing next-turn totalBalls', () => {
    const events: GameEvent[] = [];
    const engine = new GameEngine((ev) => events.push(ev));
    engine.startGame('roguelite');
    engine.board.tiles.length = 0;

    const hole = makeTile({
      id: 40,
      kind: 'black_hole',
      col: 4,
      row: 6,
      hp: 1,
      maxHp: 1,
    });
    engine.board.tiles.push(hole);

    const holeCenterX = GRID_OFFSET_X + 4 * CELL_SIZE + CELL_SIZE * 0.5;
    const holeCenterY = GRID_OFFSET_Y + 6 * CELL_SIZE + CELL_SIZE * 0.5;
    engine.updateAim(holeCenterX, holeCenterY);
    expect(engine.launchAim()).toBe(true);

    let steps = 0;
    while (engine.getSnapshot().phase === 'FIRING' && steps < 1200) {
      engine.update(0.016);
      steps++;
    }

    expect(events.some((e) => e.type === 'black_hole_swallow')).toBe(true);
    expect(engine.getSnapshot().totalBalls).toBe(6);
  });
});

describe('Roguelike Defeat Conditions, Boss Timer & Stepped Progression', () => {
  it('Core Shield loses 1 on normal breach, 2 on elite breach, and triggers shield_depleted defeat at 0', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    expect(engine.getSnapshot().coreShield).toBe(3);

    // Normal breach (-1 -> 2 left)
    engine.board.tiles = [makeTile({ id: 101, kind: 'square', col: 0, row: 9 })];
    runEmptyVolley(engine);
    expect(engine.getSnapshot().coreShield).toBe(2);
    expect(engine.getSnapshot().phase).toBe('AIMING');

    // Elite breach (-2 -> 0 -> GAME_OVER)
    engine.board.tiles = [makeTile({ id: 102, kind: 'square', col: 1, row: 9, isElite: true })];
    runEmptyVolley(engine);
    const snap = engine.getSnapshot();
    expect(snap.coreShield).toBe(0);
    expect(snap.phase).toBe('GAME_OVER');
    expect(snap.defeatReason).toBe('shield_depleted');
  });

  it('Boss breach triggers instant boss_breach defeat', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    engine.board.tiles = [
      makeTile({
        id: 201,
        kind: 'boss_core',
        col: 3,
        row: 8,
        widthCells: 2,
        heightCells: 2,
        hp: 999,
        maxHp: 999,
      }),
    ];
    runEmptyVolley(engine);
    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('GAME_OVER');
    expect(snap.defeatReason).toBe('boss_breach');
  });

  it('Boss 5-turn enrage countdown triggers boss_enrage defeat if not killed in time', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');

    // Clear waves 1..4 to spawn Wave 5 Boss
    for (let w = 1; w <= 4; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      if (engine.getSnapshot().phase === 'PERK_SELECT') {
        engine.selectPerk(engine.getSnapshot().perkChoices[0]!.id);
      }
    }

    expect(engine.getSnapshot().wave).toBe(5);
    expect(engine.getSnapshot().bossTurnsLeft).toBe(5);

    // Keep boss alive at row 1 across 5 turns
    for (let turn = 0; turn < 5; turn++) {
      const boss = engine.board.tiles.find((t) => t.kind === 'boss_core');
      expect(boss).toBeDefined();
      boss!.row = 1;
      boss!.hp = 99999;
      // Remove other bricks so only boss remains
      engine.board.tiles = [boss!];
      runEmptyVolley(engine);
    }

    const endSnap = engine.getSnapshot();
    expect(endSnap.phase).toBe('GAME_OVER');
    expect(endSnap.defeatReason).toBe('boss_enrage');
  });

  it('Starter core, cursed relics, Wave 15 victory unlock and endless abyss continuation work smoothly', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite', { crisisTier: 1, promptStarter: true });
    expect(engine.getSnapshot().phase).toBe('STARTER_SELECT');
    expect(engine.getSnapshot().starterChoices).toHaveLength(3);

    engine.selectStarterCore('phantom_core');
    let snap = engine.getSnapshot();
    expect(snap.phase).toBe('AIMING');
    expect(snap.starterCore).toBe('phantom_core');
    expect(snap.totalBalls).toBe(8);
    expect(snap.perks.phase_pierce).toBe(1);
    expect(snap.perks.twin_volley).toBe(1);

    // Glass cannon cuts shield cap by 1 and doubles damage; chaotic_split multiplies ball count
    const perks = createEmptyPerks();
    perks.glass_cannon = 1;
    perks.chaotic_split = 1;
    const stats = computePerkStats(perks);
    expect(stats.damageMultiplier).toBe(2);
    expect(stats.shieldCapPenalty).toBe(1);
    expect(stats.ballCountMultiplier).toBe(1.4);

    // Advance rapidly through wave 14 -> wave 15 Boss, then defeat Boss 15
    for (let w = 1; w <= 14; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      const cur = engine.getSnapshot();
      if (cur.phase === 'PERK_SELECT') {
        engine.selectPerk(cur.perkChoices[0]!.id);
      } else if (cur.phase === 'EVENT_SELECT') {
        engine.selectBossEvent('core_expand');
      }
    }

    expect(engine.getSnapshot().wave).toBe(15);
    expect(engine.getSnapshot().bossTurnsLeft).toBe(5);

    // Defeat Boss 15
    engine.board.tiles.length = 0;
    runEmptyVolley(engine);

    snap = engine.getSnapshot();
    expect(snap.phase).toBe('VICTORY_PROMPT');
    expect(snap.victoryAchieved).toBe(true);
    expect(snap.unlockedTier).toBe(2);

    // Continue into endless abyss (wave 16)
    engine.continueEndlessAbyss();
    snap = engine.getSnapshot();
    expect(snap.phase).toBe('AIMING');
    expect(snap.endlessAbyss).toBe(true);
    expect(snap.wave).toBe(16);
    expect(snap.stageChapter).toBe(4);
  });
});

describe('Worker Auth & Anti-Cheat Validation', () => {
  it('validates usernames and passwords safely', () => {
    expect(normalizeUsername('  霓虹高手_01  ')).toBe('霓虹高手_01');
    expect(normalizeUsername('a')).toBeNull();
    expect(normalizeUsername('bad name!')).toBeNull();
    expect(isValidPassword('1234')).toBe(true);
    expect(isValidPassword('123')).toBe(false);
  });

  it('accepts plausible scores and rejects impossible speedhack or tampered scores', () => {
    const valid = validateScorePayload({
      mode: 'roguelite',
      score: 18500,
      wave: 15,
      crisisTier: 2,
      starterCore: 'thunder_core',
      topPerks: '⚡🔨🩸',
      maxCombo: 48,
      victory: true,
      durationSec: 240,
    });
    expect(valid.ok).toBe(true);

    const cheatedScore = validateScorePayload({
      mode: 'roguelite',
      score: 999_999_999,
      wave: 2,
      crisisTier: 1,
      durationSec: 60,
    });
    expect(cheatedScore.ok).toBe(false);

    const speedhack = validateScorePayload({
      mode: 'roguelite',
      score: 12000,
      wave: 15,
      crisisTier: 1,
      durationSec: 1,
    });
    expect(speedhack.ok).toBe(false);

    const fakeVictory = validateScorePayload({
      mode: 'roguelite',
      score: 3000,
      wave: 4,
      crisisTier: 1,
      victory: true,
      durationSec: 60,
    });
    expect(fakeVictory.ok).toBe(false);
  });
});
