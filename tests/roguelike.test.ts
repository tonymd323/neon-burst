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
import {
  computeActiveSynergies,
  computePerkStats,
  createEmptyPerks,
  getSynergyHintForPerk,
} from '../src/game/perks';
import {
  TUTORIAL_DISPLAY_ORDER,
  TutorialTracker,
  detectBoardTutorialIds,
} from '../src/game/tutorial';
import { createTutorialSampleTile } from '../src/render/tileArt';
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

    board.damageTile(shielded, 4, (ev) => events.push(ev), false, { empMult: 1.6 });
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

    // Glass cannon cuts shield cap by 1 and boosts damage 1.9x; chaotic_split multiplies ball count 1.45x
    const perks = createEmptyPerks();
    perks.glass_cannon = 1;
    perks.chaotic_split = 1;
    const stats = computePerkStats(perks);
    expect(stats.damageMultiplier).toBe(1.9);
    expect(stats.shieldCapPenalty).toBe(1);
    expect(stats.ballCountMultiplier).toBe(1.45);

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

  it('awakens Build Synergies, previews synergy hints, and supports perk rerolls', () => {
    const perks = createEmptyPerks();
    perks.thunder_crit = 1;
    perks.overdrive_surge = 1;
    expect(computeActiveSynergies(perks)).toEqual([]);

    const hint = getSynergyHintForPerk(perks, 'thunder_crit');
    expect(hint?.id).toBe('storm_matrix');

    perks.thunder_crit = 2;
    expect(computeActiveSynergies(perks)).toContain('storm_matrix');
    const stats = computePerkStats(perks);
    expect(stats.hasStormMatrix).toBe(true);
    expect(stats.lightningJumps).toBe(3);

    const engine = new GameEngine();
    engine.startGame('roguelite');
    for (let w = 0; w < 2; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
    }
    expect(engine.getSnapshot().phase).toBe('PERK_SELECT');
    expect(engine.getSnapshot().rerollsLeft).toBe(3);

    expect(engine.rerollPerks()).toBe(true);
    expect(engine.getSnapshot().rerollsLeft).toBe(2);
    expect(engine.rerollPerks()).toBe(true);
    expect(engine.rerollPerks()).toBe(true);
    expect(engine.getSnapshot().rerollsLeft).toBe(0);
    expect(engine.rerollPerks()).toBe(false);
  });

  it('Plasma Burn deals end-of-turn true damage and Boss 50% HP phase shift activates named archetypes', () => {
    const board = new BoardManager();
    const events: GameEvent[] = [];
    board.spawnWave(5, 'roguelite', 10, { crisisTier: 1 });
    const boss = board.getBossTile();
    expect(boss).not.toBeNull();
    expect(boss!.bossName).toBe('守卫巨核');
    expect(boss!.bossArchetype).toBe('aegis');
    expect(boss!.shieldHp).toBeGreaterThanOrEqual(1);

    // Strip shield then drop boss below 50% HP to trigger phase shift
    boss!.shieldHp = 0;
    const halfDamage = Math.ceil(boss!.maxHp * 0.55);
    board.damageTile(boss!, halfDamage, (ev) => events.push(ev), false, { burnStacks: 2 });
    expect(events.some((e) => e.type === 'boss_phase')).toBe(true);
    expect(boss!.bossPhaseTriggered).toBe(true);
    expect(boss!.burnStacks).toBe(2);

    const hpBeforeBurn = boss!.hp;
    board.advanceRoguelikeTurn((ev) => events.push(ev));
    expect(events.some((e) => e.type === 'burn_tick')).toBe(true);
    expect(boss!.hp).toBeLessThan(hpBeforeBurn);
  });

  it('Starter Core exclusive Overdrive Ultimates trigger column lasers (thunder) and bonus bombs (fusion)', () => {
    const thunderEvents: GameEvent[] = [];
    const thunderEngine = new GameEngine((ev) => thunderEvents.push(ev));
    thunderEngine.startGame('roguelite', { promptStarter: true });
    thunderEngine.selectStarterCore('thunder_core');

    // Dense ceiling to quickly fill 100% Overdrive charge
    thunderEngine.board.tiles.length = 0;
    let id = 800;
    for (let r = 4; r <= 6; r++) {
      for (let c = 1; c <= 6; c++) {
        thunderEngine.board.tiles.push(makeTile({ id: id++, kind: 'square', col: c, row: r, hp: 500, maxHp: 500 }));
      }
    }
    let guard = 0;
    while (!thunderEngine.getSnapshot().overdriveReady && guard < 12) {
      guard++;
      const s = thunderEngine.getSnapshot();
      thunderEngine.updateAim(s.launchX + 20, LAUNCH_Y - 140);
      thunderEngine.launchAim();
      let st = 0;
      while (thunderEngine.getSnapshot().phase === 'FIRING' && st < 900) {
        thunderEngine.update(0.016);
        st++;
      }
      if (thunderEngine.getSnapshot().phase === 'PERK_SELECT') {
        thunderEngine.selectPerk(thunderEngine.getSnapshot().perkChoices[0]!.id);
      }
    }
    expect(thunderEngine.getSnapshot().overdriveReady).toBe(true);
    thunderEvents.length = 0;
    expect(thunderEngine.activateOverdrive()).toBe(true);
    expect(thunderEvents.filter((e) => e.type === 'laser_fire').length).toBeGreaterThanOrEqual(3);

    const fusionEngine = new GameEngine();
    fusionEngine.startGame('roguelite', { promptStarter: true });
    fusionEngine.selectStarterCore('fusion_core');
    fusionEngine.board.tiles.length = 0;
    for (let r = 4; r <= 6; r++) {
      for (let c = 1; c <= 6; c++) {
        fusionEngine.board.tiles.push(makeTile({ id: id++, kind: 'square', col: c, row: r, hp: 500, maxHp: 500 }));
      }
    }
    guard = 0;
    while (!fusionEngine.getSnapshot().overdriveReady && guard < 12) {
      guard++;
      const s = fusionEngine.getSnapshot();
      fusionEngine.updateAim(s.launchX - 20, LAUNCH_Y - 140);
      fusionEngine.launchAim();
      let st = 0;
      while (fusionEngine.getSnapshot().phase === 'FIRING' && st < 900) {
        fusionEngine.update(0.016);
        st++;
      }
      if (fusionEngine.getSnapshot().phase === 'PERK_SELECT') {
        fusionEngine.selectPerk(fusionEngine.getSnapshot().perkChoices[0]!.id);
      }
    }
    expect(fusionEngine.getSnapshot().overdriveReady).toBe(true);
    const bombsBefore = fusionEngine.board.tiles.filter((t) => t.kind === 'bomb').length;
    expect(fusionEngine.activateOverdrive()).toBe(true);
    const bombsAfter = fusionEngine.board.tiles.filter((t) => t.kind === 'bomb').length;
    expect(bombsAfter).toBeGreaterThanOrEqual(bombsBefore + 2);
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

describe('First-Encounter Tutorial & Codex', () => {
  it('detects special tiles, boss core, and elite affixes in canonical priority order', () => {
    const tiles: Tile[] = [
      makeTile({ id: 1, kind: 'add_ball', col: 0, row: 1 }),
      makeTile({ id: 2, kind: 'tri_tl', col: 1, row: 1 }),
      makeTile({ id: 3, kind: 'square', col: 2, row: 1, shieldHp: 2, maxShieldHp: 2, isElite: true }),
      makeTile({ id: 4, kind: 'square', col: 3, row: 1, regenRate: 0.25, isElite: true }),
      makeTile({ id: 5, kind: 'square', col: 4, row: 1, fastStep: true, isElite: true }),
      makeTile({ id: 6, kind: 'black_hole', col: 5, row: 1 }),
      makeTile({ id: 7, kind: 'boss_core', col: 2, row: 2, widthCells: 2, heightCells: 2, shieldHp: 2 }),
      makeTile({ id: 8, kind: 'laser_cross', col: 6, row: 1 }),
      makeTile({ id: 9, kind: 'bomb', col: 0, row: 2 }),
      makeTile({ id: 10, kind: 'splitter', col: 1, row: 2 }),
      makeTile({ id: 11, kind: 'bumper', col: 6, row: 2 }),
    ];

    const detected = detectBoardTutorialIds(tiles);
    expect(detected).toEqual(TUTORIAL_DISPLAY_ORDER);
  });

  it('tracks unseen items once per encounter and supports resetting tutorials', () => {
    const tracker = new TutorialTracker([]);
    const wave1Tiles: Tile[] = [
      makeTile({ id: 1, kind: 'bomb', col: 1, row: 1 }),
      makeTile({ id: 2, kind: 'add_ball', col: 2, row: 1 }),
    ];

    const firstUnseen = tracker.getUnseenOnBoard(wave1Tiles);
    expect(firstUnseen.map((item) => item.id)).toEqual(['bomb', 'add_ball']);

    tracker.markSeen(firstUnseen.map((item) => item.id));
    expect(tracker.getSeenCount()).toBe(2);
    expect(tracker.hasSeen('bomb')).toBe(true);
    expect(tracker.getUnseenOnBoard(wave1Tiles)).toEqual([]);

    // Wave 5 Boss should appear alone without re-triggering bomb/add_ball
    const wave5Tiles: Tile[] = [
      ...wave1Tiles,
      makeTile({ id: 3, kind: 'boss_core', col: 3, row: 1, widthCells: 2, heightCells: 2 }),
    ];
    const bossUnseen = tracker.getUnseenOnBoard(wave5Tiles);
    expect(bossUnseen.map((item) => item.id)).toEqual(['boss_core']);

    tracker.reset();
    expect(tracker.getSeenCount()).toBe(0);
    expect(tracker.getUnseenOnBoard(wave1Tiles).map((item) => item.id)).toEqual(['bomb', 'add_ball']);
  });

  it('sample tiles for live canvas codex previews match every TutorialItemId 1:1', () => {
    for (const id of TUTORIAL_DISPLAY_ORDER) {
      const sample = createTutorialSampleTile(id);
      const detected = detectBoardTutorialIds([sample]);
      expect(detected).toContain(id);
    }
  });
});
