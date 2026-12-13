import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  LAUNCH_Y,
  type GameEvent,
  type Tile,
} from '../src/game/types';
import { BoardManager, pendingBreach } from '../src/game/board';
import { GameEngine } from '../src/game/engine';
import {
  PERK_DEFS,
  rollPerkChoices,
  abyssTrial,
  planTrial,
  rollBossCurse,
  getStageInfo,
  computeActiveSynergies,
  computePerkStats,
  createEmptyPerks,
  getSynergyHintForPerk,
} from '../src/game/perks';
import {
  HERO_DEFS,
  EQUIP_DEFS,
  AFFIX_REFORGE_COST,
  BALL_SKIN_LIST,
  CAPSULE_FIVE_COST,
  CAPSULE_PITY_LIMIT,
  OVERCLOCK_BOOST_COST,
  TACTICAL_DRINK_DEFS,
  calculateRunInkCoins,
  computeMetaBonuses,
  createDefaultMetaState,
  getUnspentParagonPoints,
  grantParagonXp,
  rollMysteryCapsule,
} from '../src/game/meta';
import {
  TUTORIAL_DISPLAY_ORDER,
  TutorialTracker,
  detectBoardTutorialIds,
} from '../src/game/tutorial';
import {
  ensureSeasonStorage,
  getActiveStorageSeasonId,
  getSeasonState,
  getSeasonStorageKeys,
  listVisibleSeasonWindows,
} from '../src/game/season';
import { AccountClient } from '../src/net/api';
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

function resolveIntermissionChoices(engine: GameEngine): void {
  const cur = engine.getSnapshot();
  if (cur.phase === 'PERK_SELECT') {
    // Glass Cannon changes the starting shield under test.
    engine.selectPerk(cur.perkChoices.find(p => p.id !== 'glass_cannon')!.id);
  } else if (cur.phase === 'REMODEL_SELECT') {
    engine.selectWeaponRemodel(cur.remodelChoices[0]!.id);
  } else if (cur.phase === 'EVENT_SELECT') {
    engine.selectBossEvent('core_expand');
  }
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

    const initialBalls = engine.getSnapshot().totalBalls;
    expect(initialBalls).toBe(8);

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
    expect(engine.getSnapshot().totalBalls).toBe(initialBalls);
  });
});

describe('Roguelike Defeat Conditions, Boss Timer & Stepped Progression', () => {
  it('shields absorb normal and elite breaches before HP, and escapes give no kill credit', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    expect(engine.getSnapshot().coreShield).toBe(3);

    // Normal breach (-1 -> 2 left)
    engine.board.tiles = [makeTile({ id: 101, kind: 'square', col: 0, row: 9 })];
    runEmptyVolley(engine);
    expect(engine.getSnapshot().coreShield).toBe(2);
    expect(engine.getSnapshot().phase).toBe('AIMING');

    // Losing the last shield leaves health intact and charges the counterattack.
    engine.board.tiles = [makeTile({ id: 102, kind: 'square', col: 1, row: 9, isElite: true })];
    runEmptyVolley(engine);
    const snap = engine.getSnapshot();
    expect(snap.coreShield).toBe(0);
    expect(snap.coreHealth).toBe(3);
    expect(snap.overdriveCharge).toBe(62);
    expect(snap.score).toBe(0);
    expect(snap.phase).toBe('PERK_SELECT');
    engine.selectPerk(snap.perkChoices[0]!.id);
    engine.board.tiles = [0, 1, 2].map(col => makeTile({ id: 105 + col, kind: 'square', col, row: 9 }));
    runEmptyVolley(engine);
    expect(engine.getSnapshot()).toMatchObject({ phase: 'GAME_OVER', coreHealth: 0, defeatReason: 'health_depleted' });
  });

  it('boss ram costs four points and pushes back the boss if the player survives', () => {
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
    expect(snap).toMatchObject({ phase: 'AIMING', coreShield: 0, coreHealth: 2 });
    const boss = engine.board.getBossTile()!;
    expect(boss.row).toBeLessThan(8);
    boss.row = 8;
    engine.board.tiles = [boss];
    runEmptyVolley(engine);
    expect(engine.getSnapshot().defeatReason).toBe('boss_breach');
  });

  it('boss enrage escalates from two damage to three and four, allowing a comeback', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');

    // Clear waves 1..4 to spawn Wave 5 Boss
    for (let w = 1; w <= 4; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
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

    expect(engine.getSnapshot()).toMatchObject({ coreShield: 1, coreHealth: 3, bossAttack: 3 });
    runEmptyVolley(engine);
    expect(engine.getSnapshot()).toMatchObject({ coreShield: 0, coreHealth: 1, bossAttack: 4 });
    runEmptyVolley(engine);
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
    expect(snap.totalBalls).toBe(9);
    expect(snap.perks.phase_pierce).toBe(1);
    expect(snap.perks.twin_volley).toBe(0);

    // Glass cannon cuts shield cap by 1 and boosts damage 1.48x; chaotic_split multiplies ball count 1.25x
    const perks = createEmptyPerks();
    perks.glass_cannon = 1;
    perks.chaotic_split = 1;
    const stats = computePerkStats(perks);
    expect(stats.damageMultiplier).toBe(1.48);
    expect(stats.shieldCapPenalty).toBe(1);
    expect(stats.ballCountMultiplier).toBe(1.25);

    // Advance rapidly through wave 14 -> wave 15 Boss, then defeat Boss 15
    for (let w = 1; w <= 14; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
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
    expect(engine.getSnapshot().phase).toBe('EVENT_SELECT');
    expect(engine.getSnapshot().eventChoices.map(e => e.name)).toEqual(['反击壁垒', '轨道齐射', '燃血引擎']);
    engine.selectBossEvent('core_expand');
    snap = engine.getSnapshot();
    expect(snap.abyssPower).toBe('core_expand');
    expect(snap.phase).toBe('AIMING');
    expect(snap.endlessAbyss).toBe(true);
    expect(snap.wave).toBe(16);
    expect(snap.stageChapter).toBe(4);
  });

  it('awakens Build Synergies, previews synergy hints, and supports perk rerolls', () => {
    const perks = createEmptyPerks();
    perks.thunder_crit = 1;
    perks.overdrive_surge = 2;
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
    for (let r = 2; r <= 4; r++) {
      for (let c = 1; c <= 6; c++) {
        thunderEngine.board.tiles.push(makeTile({ id: id++, kind: 'square', col: c, row: r, hp: 500, maxHp: 500 }));
      }
    }
    let guard = 0;
    while (!thunderEngine.getSnapshot().overdriveReady && guard < 20) {
      guard++;
      const s = thunderEngine.getSnapshot();
      thunderEngine.updateAim(s.launchX + 20, LAUNCH_Y - 140);
      thunderEngine.launchAim();
      let st = 0;
      while (thunderEngine.getSnapshot().phase === 'FIRING' && st < 900) {
        thunderEngine.update(0.016);
        st++;
      }
      resolveIntermissionChoices(thunderEngine);
    }
    expect(thunderEngine.getSnapshot().overdriveReady).toBe(true);
    thunderEvents.length = 0;
    expect(thunderEngine.activateOverdrive()).toBe(true);
    expect(thunderEvents.filter((e) => e.type === 'laser_fire').length).toBeGreaterThanOrEqual(3);

    const fusionEvents: GameEvent[] = [];
    const fusionEngine = new GameEngine((ev) => fusionEvents.push(ev));
    fusionEngine.startGame('roguelite', { promptStarter: true });
    fusionEngine.selectStarterCore('fusion_core');
    fusionEngine.board.tiles.length = 0;
    for (let r = 2; r <= 4; r++) {
      for (let c = 1; c <= 6; c++) {
        fusionEngine.board.tiles.push(makeTile({ id: id++, kind: 'square', col: c, row: r, hp: 500, maxHp: 500 }));
      }
    }
    guard = 0;
    while (!fusionEngine.getSnapshot().overdriveReady && guard < 20) {
      guard++;
      const s = fusionEngine.getSnapshot();
      fusionEngine.updateAim(s.launchX - 20, LAUNCH_Y - 140);
      fusionEngine.launchAim();
      let st = 0;
      while (fusionEngine.getSnapshot().phase === 'FIRING' && st < 900) {
        fusionEngine.update(0.016);
        st++;
      }
      resolveIntermissionChoices(fusionEngine);
    }
    expect(fusionEngine.getSnapshot().overdriveReady).toBe(true);
    // Leave 1 controlled bomb to verify detonation + 2 newly air-dropped bombs
    fusionEngine.board.tiles = fusionEngine.board.tiles.filter((t) => t.kind !== 'bomb');
    fusionEngine.board.tiles.push(makeTile({ id: id++, kind: 'bomb', col: 0, row: 1, hp: 5, maxHp: 5 }));
    fusionEvents.length = 0;
    expect(fusionEngine.activateOverdrive()).toBe(true);
    expect(fusionEvents.some((e) => e.type === 'bomb_explode')).toBe(true);
    const bombsAfter = fusionEngine.board.tiles.filter((t) => t.kind === 'bomb').length;
    expect(bombsAfter).toBeGreaterThanOrEqual(2);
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

describe('Meta Progression: Heroes, Starting Equipment & Ink Coins', () => {
  it('initializes default hero/equipment bonuses and reflects heroId, heroInkHue & inkCoins in snapshot', () => {
    const engine = new GameEngine();
    const meta = engine.getMetaState();
    expect(meta.inkCoins).toBe(120);
    expect(meta.selectedHero).toBe('inkling_ace');
    expect(meta.equippedWeapon).toBe('splat_nozzle');
    expect(meta.equippedCharm).toBe('ink_tank_plus');

    engine.startGame('roguelite');
    let snap = engine.getSnapshot();
    expect(snap.heroId).toBe('inkling_ace');
    expect(snap.heroInkHue).toBe(HERO_DEFS.inkling_ace.inkHue);
    expect(snap.inkCoins).toBe(120);
    expect(snap.lastRunCoinsEarned).toBe(0);
    expect(snap.totalBalls).toBe(8);
    expect(snap.overdriveCharge).toBe(12);

    engine.startGame('zen');
    snap = engine.getSnapshot();
    expect(snap.totalBalls).toBe(32);
  });

  it('supports unlocking, upgrading, selecting heroes and equipping weapons/charms with coin checks', () => {
    const engine = new GameEngine();

    // Cannot select or equip locked items
    expect(engine.selectHero('octo_punk')).toBe(false);
    expect(engine.equipItem('heavy_roller')).toBe(false);
    // Insufficient coins for octo_punk (costs 150 > 120)
    expect(engine.unlockOrUpgradeHero('octo_punk')).toBe(false);

    // Upgrade inkling_ace Lv.1 -> Lv.2 (costs 80 -> 40 coins left)
    expect(engine.unlockOrUpgradeHero('inkling_ace')).toBe(true);
    let meta = engine.getMetaState();
    expect(meta.inkCoins).toBe(40);
    expect(meta.heroLevels.inkling_ace).toBe(2);

    engine.startGame('roguelite');
    expect(engine.getSnapshot().totalBalls).toBe(8); // 6 + 1 (inkling Lv.2) + 1 (splat_nozzle Lv.1)

    // Earn a run's worth of coins to unlock heavy_roller (100) and octo_punk (150)
    engine.board.tiles = [makeTile({ id: 501, kind: 'boss_core', col: 3, row: 8, widthCells: 2, heightCells: 2, hp: 999, maxHp: 999 })];
    engine.board.tiles.push(...[0, 1].map(col => makeTile({ id: 911 + col, kind: 'square', col, row: 9, isElite: true })));
    runEmptyVolley(engine);
    // Wait until enough coins via a high-score victory run
    const coinsAfterLoss = engine.getMetaState().inkCoins;
    expect(coinsAfterLoss).toBeGreaterThan(40);
    expect(engine.getSnapshot().lastRunCoinsEarned).toBe(coinsAfterLoss - 40);

    // Simulate a rich victory payout by clearing Wave 15 Boss and settling
    engine.startGame('roguelite');
    for (let w = 1; w <= 15; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
    }
    expect(engine.getSnapshot().phase).toBe('VICTORY_PROMPT');
    const coinsBeforeVictory = engine.getMetaState().inkCoins;
    engine.settleVictory();
    const afterSettleSnap = engine.getSnapshot();
    expect(afterSettleSnap.phase).toBe('GAME_OVER');
    expect(afterSettleSnap.lastRunCoinsEarned).toBeGreaterThanOrEqual(75);
    expect(afterSettleSnap.inkCoins).toBe(coinsBeforeVictory + afterSettleSnap.lastRunCoinsEarned);

    // Unlock and auto-equip heavy_roller & unlock octo_punk
    expect(engine.unlockOrUpgradeEquip('heavy_roller')).toBe(true);
    meta = engine.getMetaState();
    expect(meta.equippedWeapon).toBe('heavy_roller');
    expect(meta.equipLevels.heavy_roller).toBe(1);

    // Switch weapon back to splat_nozzle and back to heavy_roller
    expect(engine.equipItem('splat_nozzle')).toBe(true);
    expect(engine.getMetaState().equippedWeapon).toBe('splat_nozzle');
    expect(engine.equipItem('heavy_roller')).toBe(true);
    expect(engine.getMetaState().equippedWeapon).toBe('heavy_roller');

    expect(engine.unlockOrUpgradeHero('octo_punk')).toBe(true);
    meta = engine.getMetaState();
    expect(meta.selectedHero).toBe('octo_punk');
    expect(meta.heroLevels.octo_punk).toBe(1);
    expect(engine.selectHero('inkling_ace')).toBe(true);
    expect(engine.selectHero('octo_punk')).toBe(true);

    engine.startGame('roguelite');
    const octoSnap = engine.getSnapshot();
    expect(octoSnap.heroId).toBe('octo_punk');
    expect(octoSnap.heroInkHue).toBe(HERO_DEFS.octo_punk.inkHue);
    expect(octoSnap.totalBalls).toBe(6); // octo_punk + heavy_roller have 0 bonusBalls
  });

  it('applies meta bonuses (shield, rerolls, damageMult, scoreBonusMult, coinMult) and never double-awards run coins', () => {
    const engine = new GameEngine();

    // Advance to Wave 15 victory to fund unlocking heroes and starting equipment
    for (let runs = 0; runs < 6; runs++) {
      engine.startGame('roguelite');
      for (let w = 1; w <= 15; w++) {
        engine.board.tiles.length = 0;
        runEmptyVolley(engine);
        resolveIntermissionChoices(engine);
      }
      engine.settleVictory();
    }

    expect(engine.unlockOrUpgradeHero('gold_captain')).toBe(true);
    expect(engine.unlockOrUpgradeHero('gold_captain')).toBe(true);
    expect(engine.unlockOrUpgradeHero('gold_captain')).toBe(true); // Lv.3 => +1 shield, +35% damage, +1 reroll
    expect(engine.unlockOrUpgradeEquip('bubbler_badge')).toBe(true); // Lv.1 => +1 shield
    expect(engine.unlockOrUpgradeEquip('heavy_roller')).toBe(true); // Lv.1 => +18% damage

    engine.startGame('roguelite');
    const boostedSnap = engine.getSnapshot();
    expect(boostedSnap.maxCoreShield).toBe(5); // 3 base + 1 gold_captain + 1 bubbler_badge
    expect(boostedSnap.coreShield).toBe(5);
    expect(boostedSnap.rerollsLeft).toBe(4); // 3 base + 1 gold_captain Lv.3
    expect(boostedSnap.heroInkHue).toBe(HERO_DEFS.gold_captain.inkHue);

    // Damage bonus applies to volley hits (6 balls with +53% damage deal >= 9 damage vs 6 baseline)
    engine.board.tiles = [
      makeTile({ id: 700, kind: 'square', col: 4, row: 5, hp: 100, maxHp: 100 }),
    ];
    const targetX = GRID_OFFSET_X + 4 * CELL_SIZE + CELL_SIZE * 0.5;
    const targetY = GRID_OFFSET_Y + 5 * CELL_SIZE + CELL_SIZE * 0.5;
    engine.updateAim(targetX, targetY);
    expect(engine.launchAim()).toBe(true);
    let steps = 0;
    while (engine.getSnapshot().phase === 'FIRING' && steps < 1200) {
      engine.update(0.016);
      steps++;
    }
    const targetAfter = engine.board.tiles.find((t) => t.id === 700);
    expect(targetAfter).toBeDefined();
    expect(100 - targetAfter!.hp).toBeGreaterThanOrEqual(8);

    // Golden Egg Charm boosts scoreMultiplier and coinMult, and coins are paid out exactly once per run
    expect(engine.unlockOrUpgradeEquip('golden_egg_charm')).toBe(true);
    expect(EQUIP_DEFS.golden_egg_charm.slot).toBe('charm');

    engine.startGame('roguelite');
    const eggSnap = engine.getSnapshot();
    expect(eggSnap.scoreMultiplier).toBeCloseTo(1.08, 4);

    // Trigger boss breach defeat
    engine.board.tiles = [
      makeTile({ id: 701, kind: 'boss_core', col: 3, row: 8, widthCells: 2, heightCells: 2, hp: 999, maxHp: 999 }),
    ];
    const coinsBefore = engine.getMetaState().inkCoins;
    engine.board.tiles.push(...[0, 1].map(col => makeTile({ id: 911 + col, kind: 'square', col, row: 9, isElite: true })));
    runEmptyVolley(engine);

    const gameOverSnap = engine.getSnapshot();
    expect(gameOverSnap.phase).toBe('GAME_OVER');
    const expectedCoins = calculateRunInkCoins(
      gameOverSnap.wave,
      gameOverSnap.score,
      gameOverSnap.crisisTier,
      false,
      1.35,
    );
    expect(gameOverSnap.lastRunCoinsEarned).toBe(expectedCoins);
    expect(gameOverSnap.inkCoins).toBe(coinsBefore + expectedCoins);

    // Calling settleVictory / triggerGameOver again must NOT duplicate coins
    engine.settleVictory();
    (engine as unknown as { triggerGameOver: () => void }).triggerGameOver();
    expect(engine.getSnapshot().inkCoins).toBe(coinsBefore + expectedCoins);

    // Unlock reef_tech (220) and verify startOverdriveCharge combines hero (16) + ink_tank_plus (12) = 28
    expect(engine.equipItem('ink_tank_plus')).toBe(true);
    expect(engine.unlockOrUpgradeHero('reef_tech')).toBe(true);
    engine.startGame('roguelite');
    const reefSnap = engine.getSnapshot();
    expect(reefSnap.heroId).toBe('reef_tech');
    expect(reefSnap.heroInkHue).toBe(HERO_DEFS.reef_tech.inkHue);
    expect(reefSnap.overdriveCharge).toBe(28);

    // Unlock dual_squelcher (160) + octo_punk (150) and verify crit bonus applies via computeDamage
    expect(engine.unlockOrUpgradeEquip('dual_squelcher')).toBe(true);
    expect(engine.unlockOrUpgradeHero('octo_punk')).toBe(true);
    expect(engine.unlockOrUpgradeHero('octo_punk')).toBe(true); // Lv.2 => +18% crit, +0.15x critMult
    const critDmg = (engine as unknown as {
      computeDamage: (baseAmount: number, isCrit: boolean, bonusCritMult?: number) => number;
    }).computeDamage(2, true, 0.15);
    expect(critDmg).toBe(4); // 2 * 2.15 + 0.5 = 4.8 -> 4
  });

  it('Weekly season clock enforces S0 read-only, Sunday 00:00 -> Saturday 23:00 (UTC+8) seasons, and storage rollover', () => {
    // 1. Tonight (Sat 2026-12-12 22:55 +08:00): S0 archived read-only, S1 launches tomorrow Sun 00:00
    const beforeS1 = Date.parse('2026-12-12T22:55:00+08:00');
    const st0 = getSeasonState(beforeS1);
    expect(st0.seasonNumber).toBe(0);
    expect(st0.seasonId).toBe('s0');
    expect(st0.isSettling).toBe(true);
    expect(st0.writableSeasonId).toBeNull();
    expect(st0.nextSeasonId).toBe('s1');
    expect(listVisibleSeasonWindows(beforeS1).map((w) => w.seasonId)).toEqual(['s0']);
    expect(getActiveStorageSeasonId(beforeS1)).toBe('s1');

    // 2. Tomorrow Sun 2026-12-13 00:00:00 +08:00: S1 officially opens!
    const s1Open = Date.parse('2026-12-13T00:00:00+08:00');
    const st1 = getSeasonState(s1Open);
    expect(st1.seasonNumber).toBe(1);
    expect(st1.seasonId).toBe('s1');
    expect(st1.isSettling).toBe(false);
    expect(st1.writableSeasonId).toBe('s1');
    expect(listVisibleSeasonWindows(s1Open).map((w) => w.seasonId)).toEqual(['s1', 's0']);

    // 3. Sat 2026-12-19 22:59:59 +08:00: last active second of S1
    const s1LastSec = Date.parse('2026-12-19T22:59:59+08:00');
    expect(getSeasonState(s1LastSec).isSettling).toBe(false);
    expect(getSeasonState(s1LastSec).writableSeasonId).toBe('s1');

    // 4. Sat 2026-12-19 23:00:00 +08:00: S1 enters 1-hour settlement (read-only), S2 queued
    const s1Settle = Date.parse('2026-12-19T23:00:00+08:00');
    const stSettle = getSeasonState(s1Settle);
    expect(stSettle.seasonId).toBe('s1');
    expect(stSettle.isSettling).toBe(true);
    expect(stSettle.writableSeasonId).toBeNull();
    expect(stSettle.nextSeasonId).toBe('s2');

    // 5. Sun 2026-12-20 00:00:00 +08:00: S2 opens, S1 + S0 remain visible read-only
    const s2Open = Date.parse('2026-12-20T00:00:00+08:00');
    const st2 = getSeasonState(s2Open);
    expect(st2.seasonNumber).toBe(2);
    expect(st2.seasonId).toBe('s2');
    expect(st2.isSettling).toBe(false);
    expect(st2.writableSeasonId).toBe('s2');
    expect(listVisibleSeasonWindows(s2Open).map((w) => w.seasonId)).toEqual(['s2', 's1', 's0']);

    // 6. Storage rollover clears legacy S0 scores/tiers while preserving login session & Meta progression
    const store = new Map<string, string>();
    const mockLocalStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };

    const prevLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockLocalStorage,
      configurable: true,
      writable: true,
    });

    try {
      store.set('neon_burst_best_score', '980000');
      store.set('neon_burst_best_roguelite', '980000');
      store.set('neon_burst_best_zen', '450000');
      store.set('neon_burst_unlocked_tier', '5');
      store.set('neon_burst_muted', 'true');
      store.set('neon_burst_splat_meta_v1', JSON.stringify({ inkCoins: 888 }));
      store.set(
        'neon_burst_sb_session',
        JSON.stringify({ accessToken: 'tok', refreshToken: 'ref', expiresAt: 9999999999 }),
      );
      store.set(
        'neon_burst_auth_user',
        JSON.stringify({
          id: 'uid-1',
          username: 'NeonAce',
          unlockedTier: 5,
          bestScores: { roguelite: 980000, zen: 450000 },
        }),
      );

      const activeSeason = ensureSeasonStorage();
      expect(store.get('neon_burst_season_id')).toBe(activeSeason);
      expect(store.has('neon_burst_best_roguelite')).toBe(false);
      expect(store.has('neon_burst_unlocked_tier')).toBe(false);
      expect(store.has('neon_burst_auth_user')).toBe(false);
      expect(store.get('neon_burst_muted')).toBe('true');
      expect(store.get('neon_burst_splat_meta_v1')).toContain('888');
      expect(store.has('neon_burst_sb_session')).toBe(true);

      const engine = new GameEngine();
      const snap = engine.getSnapshot();
      expect(snap.bestScore).toBe(0);
      expect(snap.bestRogueliteScore).toBe(0);
      expect(snap.bestZenScore).toBe(0);
      expect(snap.unlockedTier).toBe(1);
      expect(snap.muted).toBe(true);

      const client = new AccountClient();
      const user = client.getUser();
      expect(client.isLoggedIn()).toBe(true);
      expect(user).toEqual({
        id: 'uid-1',
        username: 'NeonAce',
        unlockedTier: 1,
        bestScores: { roguelite: 0, zen: 0 },
      });

      const keys = getSeasonStorageKeys(activeSeason);
      engine.syncCloudBestScores(12345, 6789);
      expect(store.get(keys.bestRoguelite)).toBe('12345');
      expect(store.get(keys.bestZen)).toBe('6789');

      // Rolling forward into S2 cleans S1 local scores while keeping identity intact
      const nextSeason = ensureSeasonStorage(s2Open);
      expect(nextSeason).toBe('s2');
      expect(store.has(keys.bestRoguelite)).toBe(false);
      expect(JSON.parse(store.get(getSeasonStorageKeys('s2').authUser) ?? '{}')).toEqual({
        id: 'uid-1',
        username: 'NeonAce',
        unlockedTier: 1,
        bestScores: { roguelite: 0, zen: 0 },
      });
    } finally {
      if (prevLocalStorage === undefined) {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', {
          value: prevLocalStorage,
          configurable: true,
          writable: true,
        });
      }
    }
  });

  it('Diablo-inspired seasonal heroes, legendary weapons, Mystic affix reforge, Kanai Cube, Paragon, and Season Journey work end-to-end', () => {
    const engine = new GameEngine();
    const internalMeta = (engine as unknown as { meta: ReturnType<GameEngine['getMetaState']> }).meta;
    internalMeta.inkCoins = 1600;

    // 1. Unlock S1 Seasonal Legendary Hero (Abyss Valkyrie) & Weapon (Thunderfury Nozzle)
    expect(engine.unlockOrUpgradeHero('abyss_valkyrie')).toBe(true);
    expect(engine.unlockOrUpgradeEquip('thunderfury_nozzle')).toBe(true);
    expect(engine.unlockOrUpgradeEquip('soulstone_relic')).toBe(true);

    engine.startGame('roguelite');
    const snap = engine.getSnapshot();
    expect(snap.heroId).toBe('abyss_valkyrie');
    expect(snap.heroInkHue).toBe(HERO_DEFS.abyss_valkyrie.inkHue);
    // Meta mastery & seasonal weapons grant draft affinity instead of free Wave-1 stacks
    expect(snap.perks.thunder_crit).toBe(0);
    expect(snap.perks.corrosion).toBe(0);
    expect(computeMetaBonuses(engine.getMetaState()).affinityPerks).toEqual(
      expect.arrayContaining(['thunder_crit', 'corrosion']),
    );

    // 2. Mystic Affix Reforge deducts 35 coins and never rolls identical affix back-to-back
    const coinsBeforeReforge = engine.getMetaState().inkCoins;
    const affix1 = engine.reforgeEquipAffix('thunderfury_nozzle');
    expect(affix1).not.toBeNull();
    expect(engine.getMetaState().inkCoins).toBe(coinsBeforeReforge - AFFIX_REFORGE_COST);
    const affix2 = engine.reforgeEquipAffix('thunderfury_nozzle');
    expect(affix2).not.toBeNull();
    expect(affix2).not.toBe(affix1);

    // 3. Kanai's Cube unlocks & equips powers in weapon + charm slots
    expect(engine.unlockOrEquipCubePower('cube_boss_bane')).toBe(true);
    expect(engine.unlockOrEquipCubePower('cube_reroll_tome')).toBe(true);
    let bonuses = computeMetaBonuses(engine.getMetaState());
    expect(bonuses.bossDamageMult).toBeGreaterThanOrEqual(1.1);
    expect(bonuses.bonusRerolls).toBeGreaterThanOrEqual(1);
    expect(bonuses.bonusPierce).toBe(1); // Abyss Valkyrie Lv.1 passive

    // Clicking active power toggles it off without charging coins again
    const coinsBeforeToggle = engine.getMetaState().inkCoins;
    expect(engine.unlockOrEquipCubePower('cube_boss_bane')).toBe(true);
    expect(engine.getMetaState().cubeWeaponPower).toBeNull();
    expect(engine.getMetaState().inkCoins).toBe(coinsBeforeToggle);

    // 4. Diablo Paragon Board XP, leveling, point allocation, and free respec
    const gainedLvls = grantParagonXp(internalMeta, 600);
    expect(gainedLvls).toBeGreaterThanOrEqual(2);
    expect(getUnspentParagonPoints(engine.getMetaState())).toBe(gainedLvls);
    const dmgBefore = computeMetaBonuses(engine.getMetaState()).damageMult;
    expect(engine.allocateParagonPoint('offense')).toBe(true);
    expect(computeMetaBonuses(engine.getMetaState()).damageMult).toBeCloseTo(dmgBefore + 0.01, 4);
    expect(engine.resetParagonPoints()).toBe(true);
    expect(getUnspentParagonPoints(engine.getMetaState())).toBe(gainedLvls);

    // 5. Season Journey claim: unlocking already-owned S1 weapon refunds its cost & prevents double-claim
    internalMeta.journey.runsPlayed = 5;
    internalMeta.journey.maxWave = 10;
    const coinsBeforeJourney = engine.getMetaState().inkCoins;
    expect(engine.claimJourneyMilestone('j_boss_slayer')).toBe(true);
    expect(engine.getMetaState().inkCoins).toBe(
      coinsBeforeJourney + EQUIP_DEFS.thunderfury_nozzle.unlockCost,
    );
    expect(engine.claimJourneyMilestone('j_boss_slayer')).toBe(false);

    // Claiming unowned S1 Hero milestone unlocks it for free if locked, or refunds if owned
    internalMeta.heroLevels.abyss_valkyrie = 0;
    internalMeta.selectedHero = 'inkling_ace';
    expect(engine.claimJourneyMilestone('j_wave_10')).toBe(true);
    expect(engine.getMetaState().heroLevels.abyss_valkyrie).toBe(1);
    expect(engine.getMetaState().selectedHero).toBe('abyss_valkyrie');
  });

  it('preserves the five-pull skin guarantee through early XP jackpots', () => {
    const meta = createDefaultMetaState();
    for (let n = 1; n < CAPSULE_PITY_LIMIT; n++) {
      expect(rollMysteryCapsule(meta, () => 0.24).kind).toBe('jackpot');
      expect(meta.capsulePity).toBe(n);
    }
    expect(rollMysteryCapsule(meta, () => 0.24).kind).toBe('skin');
    expect(meta.capsulePity).toBe(0);

    meta.unlockedSkins = BALL_SKIN_LIST.map(s => s.id);
    rollMysteryCapsule(meta, () => 0.9);
    expect(rollMysteryCapsule(meta, () => 0.24).kind).toBe('jackpot');
    expect(meta.capsulePity).toBe(0);
  });

  it('Ink Coin sinks: Mystery Blind Box pity, Ball Skins, Tactical Drinks consumption, Overclock Boost, and Lv.5 Gear', () => {
    const engine = new GameEngine();
    const internalMeta = (engine as unknown as { meta: ReturnType<GameEngine['getMetaState']> }).meta;
    internalMeta.inkCoins = 2500;

    // 1. Upgrade default weapon all the way to Lv.5
    expect(engine.unlockOrUpgradeEquip('splat_nozzle')).toBe(true); // Lv.2
    expect(engine.unlockOrUpgradeEquip('splat_nozzle')).toBe(true); // Lv.3
    expect(engine.unlockOrUpgradeEquip('splat_nozzle')).toBe(true); // Lv.4
    expect(engine.unlockOrUpgradeEquip('splat_nozzle')).toBe(true); // Lv.5
    expect(engine.unlockOrUpgradeEquip('splat_nozzle')).toBe(false); // Max Lv.5
    expect(engine.getMetaState().equipLevels.splat_nozzle).toBe(5);

    // 2. Direct Overclock Boost (100 coins -> +220 XP => Lv.0 -> Lv.1 immediately)
    const coinsBeforeBoost = engine.getMetaState().inkCoins;
    expect(engine.buyOverclockBoost()).toBe(true);
    expect(engine.getMetaState().inkCoins).toBe(coinsBeforeBoost - OVERCLOCK_BOOST_COST);
    expect(engine.getMetaState().paragon.level).toBeGreaterThanOrEqual(1);

    // 3. Mystery Blind Box 5-pull costs 360 and guarantees at least 1 unowned skin via 5-pull pity
    const coinsBeforePull = engine.getMetaState().inkCoins;
    const rewards = engine.openMysteryCapsules(5);
    expect(rewards).toHaveLength(5);
    expect(engine.getMetaState().inkCoins).toBe(coinsBeforePull - CAPSULE_FIVE_COST);
    expect(engine.getMetaState().unlockedSkins.length).toBeGreaterThanOrEqual(2);
    expect(engine.getSnapshot().ballSkin).toBe(engine.getMetaState().selectedBallSkin);

    // 4. Direct skin purchase & equip
    expect(engine.buyOrSelectBallSkin('prism_rainbow')).toBe(true);
    expect(engine.getSnapshot().ballSkin).toBe('prism_rainbow');

    // 5. Tactical Drinks: buy & arm 2 drinks, verify consumed & applied on roguelite startGame
    const coinsBeforeDrink = engine.getMetaState().inkCoins;
    expect(engine.buyTacticalDrink('drink_volt_soda', 1)).toBe(true);
    expect(engine.buyTacticalDrink('drink_lucky_fizz', 1)).toBe(true);
    expect(engine.getMetaState().inkCoins).toBe(
      coinsBeforeDrink -
        TACTICAL_DRINK_DEFS.drink_volt_soda.cost -
        TACTICAL_DRINK_DEFS.drink_lucky_fizz.cost,
    );
    expect(engine.getMetaState().armedDrinks).toEqual(['drink_volt_soda', 'drink_lucky_fizz']);

    const voltStockBeforeRun = engine.getMetaState().drinkInventory.drink_volt_soda;
    const fizzStockBeforeRun = engine.getMetaState().drinkInventory.drink_lucky_fizz;
    engine.startGame('roguelite');
    const runSnap = engine.getSnapshot();
    // Volt Soda adds +25% starting Overdrive (12% default ink_tank_plus + 25% = 37%)
    expect(runSnap.overdriveCharge).toBeGreaterThanOrEqual(37);
    // Lucky Fizz adds +2 starting rerolls (3 base + 2 = 5)
    expect(runSnap.rerollsLeft).toBeGreaterThanOrEqual(5);
    // Exactly 1 bottle of each armed drink is consumed on run start
    expect(engine.getMetaState().drinkInventory.drink_volt_soda).toBe(voltStockBeforeRun - 1);
    expect(engine.getMetaState().drinkInventory.drink_lucky_fizz).toBe(fizzStockBeforeRun - 1);
  });
});

describe('Climb decisions', () => {
  it('drafts diverse perk choices without forcing reactions and stops offering capped perks', () => {
    const perks = createEmptyPerks();
    perks.cryo_lock = 1;
    const rolled = rollPerkChoices(perks, 3, () => 0);
    expect(rolled).toHaveLength(3);
    expect(new Set(rolled.map((c) => c.id)).size).toBe(3);
    for (const def of Object.values(PERK_DEFS)) perks[def.id] = def.maxStacks;
    expect(rollPerkChoices(perks)).toEqual([]);
    expect(computeActiveSynergies(perks)).toHaveLength(12);
  });

  it('converts meta mastery into draft affinities with 0 free Wave-1 synergies without leaking into Zen', () => {
    const engine = new GameEngine();
    const m = createDefaultMetaState();
    m.heroLevels.inkling_ace = 5;
    m.equipLevels.splat_nozzle = 3;
    m.paragon.points.offense = 10;
    m.paragon.points.arcane = 10;
    engine.restoreProgress(m);
    engine.startGame('roguelite', { promptStarter: true });
    engine.selectStarterCore('thunder_core');
    expect(engine.getSnapshot().activeSynergies).toEqual([]);
    expect(computeMetaBonuses(engine.getMetaState()).affinityPerks).toEqual(
      expect.arrayContaining(['twin_volley', 'phase_pierce', 'prism_split', 'plasma_burn', 'frost_nova']),
    );
    engine.startGame('zen');
    expect(engine.getSnapshot().perks).toEqual(createEmptyPerks());
  });

  it('nano saves a lethal turn only once until a boss is killed', () => {
    const engine = new GameEngine();
    const m = createDefaultMetaState();
    m.drinkInventory.drink_nano_shield = 1;
    m.armedDrinks = ['drink_nano_shield'];
    engine.restoreProgress(m);
    engine.startGame('roguelite');
    const flank = () => [0, 1, 6, 7].map(col => makeTile({ id: 70 + col, kind: 'square', row: 9, col, isElite: true }));
    engine.board.tiles = flank();
    runEmptyVolley(engine);
    expect(engine.getSnapshot()).toMatchObject({coreShield: 0, coreHealth: 1, phase: 'AIMING'});
    engine.board.tiles = flank();
    runEmptyVolley(engine);
    expect(engine.getSnapshot().phase).toBe('GAME_OVER');
    engine.startGame('roguelite');
    expect(engine.getSnapshot().runDrinks).toEqual([]);
  });

  it('recharges and grants a bonus perk at boss milestones without consuming more bottles', () => {
    const engine = new GameEngine();
    const m = createDefaultMetaState();
    m.armedDrinks = ['drink_volt_soda', 'drink_lucky_fizz'];
    for (const drink of m.armedDrinks) m.drinkInventory[drink] = 2;
    engine.restoreProgress(m);
    engine.startGame('roguelite');
    for (let i = 0; i < 4; i++) {
      engine.board.tiles = [];
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
    }
    expect(engine.getSnapshot().overdriveCharge).toBe(100);
    engine.board.tiles = [];
    runEmptyVolley(engine);
    expect(Object.values(engine.getSnapshot().perks).reduce((a, b) => a + b)).toBe(3);
    expect(engine.getMetaState().drinkInventory.drink_volt_soda).toBe(1);
  });

  it('triggers a single ice explosion per target and turn when Thermal Shock Duo awakens', () => {
    const events: GameEvent[] = [];
    const engine = new GameEngine(ev => events.push(ev));
    engine.startGame('roguelite');
    engine.selectPerk('cryo_lock');
    engine.selectPerk('plasma_burn');
    engine.selectPerk('plasma_burn');
    engine.selectPerk('plasma_burn');
    expect(engine.getSnapshot().activeSynergies).toContain('thermal_shock');
    engine.board.tiles = [makeTile({ id: 88, kind: 'boss_core', widthCells: 2, heightCells: 2,
      hp: 10000, maxHp: 10000, col: 3, row: 5 })];
    runEmptyVolley(engine);
    expect(events.filter(e => e.type === 'bomb_explode')).toHaveLength(1);
    expect(engine.board.getBossTile()!.hp).toBeLessThan(9500);
  });

  it('rotates abyss objectives, and stage growth escalates challenge without overflowing finite bounds', () => {
    expect([16, 21, 26, 31].map(w => abyssTrial(w).id)).toEqual(['hunt','combo','elite','hunt']);
    expect(getStageInfo(16).mult).toBe(3.85);
    expect(getStageInfo(35).mult).toBeGreaterThan(14);
    expect(getStageInfo(100).mult).toBeGreaterThan(getStageInfo(30).mult);
    expect(getStageInfo(100).mult).toBeLessThan(120);
    expect(Number.isFinite(getStageInfo(10000).mult)).toBe(true);
  });
});

describe('Multi-Dimensional Roguelike Systems & Manual Run Settlement', () => {
  it('supports manual settlement from active phases, guards Wave-1 0-score farming, and preserves Wave-15 victory', () => {
    const events: GameEvent[] = [];
    const engine = new GameEngine((ev) => events.push(ev));

    // 1. Wave-1 0-score immediate settle -> awards 0 coins & 0 XP (anti-exploit)
    engine.startGame('roguelite');
    const coinsInitial = engine.getMetaState().inkCoins;
    expect(engine.settleCurrentRun()).toBe(true);
    let snap = engine.getSnapshot();
    expect(snap.phase).toBe('GAME_OVER');
    expect(snap.defeatReason).toBe('manual_settle');
    expect(snap.lastRunCoinsEarned).toBe(0);
    expect(snap.lastRunParagonXp).toBe(0);
    expect(engine.getMetaState().inkCoins).toBe(coinsInitial);

    // Settling while already GAME_OVER or MENU returns false cleanly
    expect(engine.settleCurrentRun()).toBe(false);

    // 2. Manual settle mid-run while FIRING -> stops balls, awards coins/XP, emits game_over, valid for leaderboard
    engine.startGame('roguelite', { promptStarter: true });
    engine.selectStarterCore('thunder_core');
    engine.board.tiles = [makeTile({ id: 901, kind: 'square', col: 3, row: 4, hp: 100, maxHp: 100 })];
    for (let w = 1; w <= 4; w++) {
      engine.board.tiles = [];
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
    }
    // Deal real damage & score on Wave 5 then manually settle mid-flight
    engine.updateAim(200, 140);
    expect(engine.launchAim()).toBe(true);
    for (let f = 0; f < 10; f++) engine.update(0.016);
    engine.update(3.5); // Ensure minimum duration passes
    events.length = 0;
    const coinsBeforeMidSettle = engine.getMetaState().inkCoins;
    expect(engine.settleCurrentRun()).toBe(true);
    snap = engine.getSnapshot();
    expect(snap.phase).toBe('GAME_OVER');
    expect(snap.defeatReason).toBe('manual_settle');
    expect(snap.ballsInFlight).toBe(0);
    expect(snap.victoryAchieved).toBe(false);
    expect(snap.lastRunCoinsEarned).toBeGreaterThan(0);
    expect(engine.getMetaState().inkCoins).toBe(coinsBeforeMidSettle + snap.lastRunCoinsEarned);
    expect(events.some((e) => e.type === 'game_over')).toBe(true);
    expect(
      validateScorePayload({
        mode: snap.mode,
        score: snap.score,
        wave: snap.wave,
        crisisTier: snap.crisisTier,
        starterCore: snap.starterCore ?? '',
        topPerks: snap.topPerksSummary,
        maxCombo: snap.maxCombo,
        victory: snap.victoryAchieved,
        durationSec: Math.max(1, snap.runDurationSec),
      }).ok,
    ).toBe(true);

    // 3. Manual settle during Endless Abyss (Wave 16+) preserves victoryAchieved: true
    engine.startGame('roguelite');
    for (let w = 1; w <= 15; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
    }
    engine.continueEndlessAbyss();
    engine.selectBossEvent('core_expand');
    expect(engine.getSnapshot().wave).toBe(16);
    expect(engine.settleCurrentRun()).toBe(true);
    expect(engine.getSnapshot()).toMatchObject({
      phase: 'GAME_OVER',
      defeatReason: 'manual_settle',
      victoryAchieved: true,
    });
  });

  it('auto-slots Magicraft 3-slot Circuit, supports hot-swapping, and casts downstream payload spells', () => {
    const events: GameEvent[] = [];
    const engine = new GameEngine((ev) => events.push(ev));
    engine.startGame('roguelite');
    engine.selectPerk('wall_ricochet_trigger');
    engine.selectPerk('plasma_burn');
    engine.selectPerk('frost_nova');
    engine.selectPerk('echo_bounce');

    let snap = engine.getSnapshot();
    // Auto-slotted first Modifier, Trigger, Payload
    expect(snap.circuitSlots).toEqual(['echo_bounce', 'wall_ricochet_trigger', 'plasma_burn']);
    // Hot-swap Payload slot to frost_nova; rejecting wrong role in Slot 2
    expect(engine.setCircuitSlot(2, 'echo_bounce')).toBe(false);
    expect(engine.setCircuitSlot(2, 'frost_nova')).toBe(true);
    expect(engine.getSnapshot().circuitSlots[2]).toBe('frost_nova');

    // Bank off left wall to arm wall_ricochet_trigger and verify frost_nova payload freezes blitz target (1 row instead of 2)
    const target = makeTile({
      id: 950,
      kind: 'square',
      col: 1,
      row: 4,
      hp: 400,
      maxHp: 400,
      fastStep: true,
      isElite: true,
    });
    engine.board.tiles = [target];
    engine.updateAim(6, 375);
    expect(engine.launchAim()).toBe(true);
    for (let s = 0; s < 500 && engine.getSnapshot().phase === 'FIRING'; s++) {
      engine.update(0.016);
    }
    expect(target.row).toBe(5);
  });

  it('offers Daedalus Weapon Remodels at Wave 3 & Wave 9 and applies weapon/remodel trade-offs', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    for (let w = 1; w <= 2; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
    }
    engine.board.tiles.length = 0;
    runEmptyVolley(engine);
    const wave3Snap = engine.getSnapshot();
    expect(wave3Snap.phase).toBe('REMODEL_SELECT');
    expect(wave3Snap.remodelChoices).toHaveLength(3);
    expect(new Set(wave3Snap.remodelChoices.map((c) => c.id)).size).toBe(3);

    expect(engine.selectWeaponRemodel('remodel_heavy_slug')).toBe(true);
    expect(engine.getSnapshot().weaponRemodels).toEqual(['remodel_heavy_slug']);

    // Advance through Wave 9 for the second remodel
    for (let w = 4; w <= 8; w++) {
      engine.board.tiles.length = 0;
      runEmptyVolley(engine);
      resolveIntermissionChoices(engine);
    }
    engine.board.tiles.length = 0;
    runEmptyVolley(engine);
    const wave9Snap = engine.getSnapshot();
    expect(wave9Snap.phase).toBe('REMODEL_SELECT');
    expect(wave9Snap.remodelChoices.some((c) => c.id === 'remodel_heavy_slug')).toBe(false);
    expect(engine.selectWeaponRemodel(wave9Snap.remodelChoices[0]!.id)).toBe(true);
    expect(engine.getSnapshot().weaponRemodels).toHaveLength(2);
  });

  it('caps per-turn shield sustain and reinforces Boss Phase-2 emergency shield on late waves', () => {
    const engine = new GameEngine();
    engine.startGame('roguelite');
    // Chip 1 shield
    engine.board.tiles = [makeTile({ id: 970, kind: 'square', col: 0, row: 9 })];
    runEmptyVolley(engine);
    expect(engine.getSnapshot().coreShield).toBe(2);

    // Killing 4 bricks in a single turn NO LONGER grants an instant free shield
    engine.board.tiles = [0, 1, 2, 3].map((col) =>
      makeTile({ id: 980 + col, kind: 'square', col, row: 4, hp: 1, maxHp: 1 }),
    );
    engine.updateAim(GRID_OFFSET_X + 1.5 * CELL_SIZE, GRID_OFFSET_Y + 4.5 * CELL_SIZE);
    engine.launchAim();
    for (let s = 0; s < 500 && engine.getSnapshot().phase === 'FIRING'; s++) {
      engine.update(0.016);
    }
    expect(engine.getSnapshot().coreShield).toBe(2);

    // Wave 15 Boss Phase-2 adds +2 emergency shield
    const board = new BoardManager();
    board.spawnWave(15, 'roguelite', 20, { crisisTier: 1 });
    const boss = board.getBossTile()!;
    boss.shieldHp = 0;
    board.damageTile(boss, Math.ceil(boss.maxHp * 0.55));
    expect(boss.bossPhaseTriggered).toBe(true);
    expect(boss.shieldHp).toBeGreaterThanOrEqual(2);
  });
});

describe('Hammer and pact routes', () => {
  function arena() {
    const events: GameEvent[] = [];
    const e = new GameEngine(ev => events.push(ev));
    e.startGame('roguelite');
    e.board.tiles = [makeTile({ id: 99, kind: 'boss_core', widthCells: 2, heightCells: 2,
      hp: 10000, maxHp: 10000, col: 3, row: 5 })];
    return { e, events };
  }

  it('sends a single shock per target on shield break, then resets next volley', () => {
    const { e, events } = arena();
    e.board.tiles[0]!.shieldHp = 2;
    e.board.tiles.push(makeTile({id: 100, kind: 'square', col: 2, row: 5, hp: 100}));
    for (let i = 0; i < 2; i++) {
      e.selectPerk('heavy_impact');
      e.selectPerk('emp_breaker');
    }
    runEmptyVolley(e);
    expect(events.filter(ev => ev.type === 'bomb_explode')).toHaveLength(1);
    expect(e.board.tiles.find(t => t.id === 100)!.hp).toBeLessThan(100);
    runEmptyVolley(e);
    expect(events.filter(ev => ev.type === 'bomb_explode')).toHaveLength(2);
  });

  it('guarantees a critical opening hit with glass cannon and hammer', () => {
    const { e, events } = arena();
    e.selectPerk('glass_cannon');
    for (let i = 0; i < 3; i++) e.selectPerk('heavy_impact');
    runEmptyVolley(e);
    expect(events.find(ev => ev.type === 'brick_hit')).toMatchObject({crit: true});
  });

  it.each([true, false])('grants pierce when casting before launch = %s', before => {
    const { e } = arena();
    e.selectPerk('blood_overdrive');
    for (let i = 0; i < 3; i++) e.selectPerk('overdrive_surge');
    (e as unknown as { overdriveCharge: number }).overdriveCharge = 100;
    if (before) expect(e.activateOverdrive()).toBe(true);
    e.updateAim(200, 100);
    expect(e.launchAim()).toBe(true);
    e.update(0.016);
    if (!before) expect(e.activateOverdrive()).toBe(true);
    e.update(0.12);
    const balls = e.balls.filter(b => b.active);
    expect(balls.length).toBeGreaterThan(1);
    expect(balls.every(b => b.pierceLeft === 1)).toBe(true);
  });

  it('creates only two guaranteed wall clones', () => {
    const { e, events } = arena();
    e.board.tiles = [];
    e.selectPerk('chaotic_split');
    for (let i = 0; i < 3; i++) e.selectPerk('wall_ricochet_trigger');
    runEmptyVolley(e);
    expect(events.filter(ev => ev.type === 'splitter_trigger')).toHaveLength(2);
  });
});

describe('Incoming damage and abyss pressure', () => {
  it('predicts normal, blitz and boss breaches and ignores frozen or dying enemies', () => {
    const board = new BoardManager();
    board.tiles = [
      makeTile({id: 1, col: 0, row: 9, kind: 'square'}),
      makeTile({id: 2, col: 1, row: 8, kind: 'square', fastStep: true, isElite: true}),
      makeTile({id: 3, col: 2, row: 8, kind: 'square', fastStep: true, cryoFrozen: true, isElite: true}),
      makeTile({id: 4, col: 3, row: 9, kind: 'square', burnStacks: 2, hp: 4}),
      makeTile({id: 5, col: 5, row: 8, kind: 'boss_core', widthCells: 2, heightCells: 2}),
    ];
    expect(board.tiles.map(pendingBreach)).toEqual([1, 2, 0, 0, 4]);
    expect(board.advanceRoguelikeTurn(undefined, true)).toMatchObject({
      shieldDamage: 7, bossBreached: true, breachedCount: 3, eliteBreaches: 1,
    });
  });

  it('resolves simultaneous hits once, with a breakdown matching shield and life lost', () => {
    const events: GameEvent[] = [];
    const e = new GameEngine(ev => events.push(ev));
    e.startGame('roguelite');
    e.board.tiles = [
      makeTile({id: 41, col: 0, row: 9, kind: 'square'}),
      makeTile({id: 42, col: 1, row: 9, kind: 'square', isElite: true}),
      makeTile({id: 43, col: 6, row: 1, kind: 'square', chargeTurns: 1, chargeDamage: 1}),
    ];
    e.updateAim(200, 120);
    e.launchAim();
    e.recallBalls();
    expect(events.filter(ev => ev.type === 'core_damage')).toMatchObject([{
      amount: 4, blocked: 3, lost: 1, source: '普通突破 −1 · 精英突破 −2 · 闪电蓄力 −1',
    }]);
    expect(e.getSnapshot()).toMatchObject({coreHealth: 2, coreShield: 0});
  });

  it('gives a charged enemy one attack, cancelled by destruction or a breach', () => {
    const board = new BoardManager();
    const target = makeTile({id: 1, col: 0, row: 1, kind: 'square', chargeTurns: 2, chargeDamage: 2});
    board.tiles = [target];
    expect(board.advanceRoguelikeTurn().chargedDamage).toBe(0);
    expect(board.advanceRoguelikeTurn().chargedDamage).toBe(2);
    expect(board.advanceRoguelikeTurn().chargedDamage).toBe(0);
    board.tiles = [{...target, chargeTurns: 1, row: 9}];
    expect(board.advanceRoguelikeTurn()).toMatchObject({chargedDamage: 0, shieldDamage: 1});
    board.tiles = [{...target, chargeTurns: 1}];
    board.damageTile(board.tiles[0]!, 999);
    expect(board.advanceRoguelikeTurn().chargedDamage).toBe(0);
  });

  it('scales the warning window and damage only in the abyss', () => {
    const board = new BoardManager();
    for (const [wave, turns, damage] of [[12, 0, 0], [17, 2, 1], [34, 1, 1], [42, 2, 2], [47, 1, 2]] as const) {
      board.reset(91);
      board.spawnWave(wave, 'roguelite', 35);
      const marked = board.tiles.filter(t => t.chargeTurns);
      expect(marked).toHaveLength(turns ? 1 : 0);
      if (turns) expect(marked[0]).toMatchObject({chargeTurns: turns, chargeDamage: damage});
    }
    board.reset(91);
    board.spawnWave(47, 'zen', 35);
    expect(board.tiles.some(t => t.chargeTurns)).toBe(false);
  });

  it.each([[20, 5], [25, 4], [45, 3], [80, 3]])('warns before wave %i enrage', (wave, turns) => {
    const e = new GameEngine();
    e.startGame('roguelite');
    Object.assign(e, {wave: wave - 1, endlessAbyss: true});
    e.board.tiles = [];
    runEmptyVolley(e);
    expect(e.getSnapshot()).toMatchObject({wave, bossTurnsLeft: turns, bossAttack: 2});
  });
});

describe('Encounter balance', () => {
  function game() {
    const e = new GameEngine();
    e.startGame('roguelite');
    e.board.tiles = [];
    return e;
  }
  function skip(e: GameEngine) {
    e.updateAim(200, 180);
    expect(e.launchAim()).toBe(true);
    e.recallBalls();
  }

  it('stops automatic repairs after wave ten and never refreshes a used rescue', () => {
    for (const wave of [5, 10, 15, 20]) {
      const e = game();
      Object.assign(e, {wave, bossTurnsLeft: 1, coreShield: 0, coreHealth: 1,
        endlessAbyss: wave > 15, runDrinks: new Set(['drink_nano_shield'])});
      skip(e);
      expect(e.getSnapshot().coreShield).toBe(wave <= 10 ? 1 : 0);
      expect(e).toMatchObject({rescueReady: false});
      if (wave === 20) {
        e.selectBossEvent('nano_repair');
        expect(e.getSnapshot()).toMatchObject({coreHealth: 1, coreShield: 1});
      }
    }
  });

  it('only gives the immediate barrier shield when switching to it', () => {
    const e = game();
    Object.assign(e, {phase: 'EVENT_SELECT', endlessAbyss: true, coreShield: 0, coreHealth: 1});
    e.selectBossEvent('nano_repair');
    expect(e.getSnapshot().coreShield).toBe(1);
    Object.assign(e, {phase: 'EVENT_SELECT', barrierUsed: true});
    e.selectBossEvent('nano_repair');
    expect(e.getSnapshot()).toMatchObject({coreHealth: 1, coreShield: 1});
    expect(e).toMatchObject({barrierUsed: false});
  });

  it('only reduces earned energy during drain', () => {
    function energy(drain: boolean) {
      const e = game();
      Object.assign(e, {lastCurse: 'drain', curseTurns: Number(drain), overdriveCharge: 0});
      const meter = e as unknown as {chargeOverdrive: (amount: number) => void; overdriveCharge: number};
      meter.chargeOverdrive(20);
      return meter.overdriveCharge;
    }
    expect(energy(true)).toBeCloseTo(energy(false) * 0.65);
  });

  it('keeps enhancement counts bounded without stacking fury on blitz or lightning', () => {
    const b = new BoardManager();
    const found = new Set<string>();
    for (const wave of [7, 8, 16, 32, 47]) {
      for (let seed = 1; seed <= 12; seed++) {
        b.reset(seed);
        b.spawnWave(wave, 'roguelite', 35);
        const enhanced = b.tiles.filter(t => t.buff);
        expect(enhanced.length).toBeLessThanOrEqual(wave < 8 ? 0 : wave < 16 ? 1 : wave < 31 ? 2 : wave < 46 ? 3 : 4);
        expect(enhanced.filter(t => t.buff === 'fury').length).toBeLessThanOrEqual(1);
        for (const t of enhanced) {
          expect(t.chargeTurns).toBeUndefined();
          if (t.buff === 'fury') expect(t.fastStep).toBeFalsy();
          found.add(t.buff!);
          found.add(t.isElite ? 'elite' : 'ordinary');
        }
      }
    }
    expect(found).toEqual(new Set(['ordinary','elite','shell','ward','fury']));
    b.reset(1);
    b.spawnWave(47, 'zen', 35);
    expect(b.tiles.some(t => t.buff)).toBe(false);
  });

  it.each([[2, 3, 0], [3, 3, 1]])('picks one repair at %i health', (hp, health, shield) => {
    const e = game();
    Object.assign(e, {phase: 'EVENT_SELECT', coreShield: 0, coreHealth: hp});
    e.selectBossEvent('nano_repair');
    expect(e.getSnapshot()).toMatchObject({coreHealth: health, coreShield: shield});
  });

  it('rotates curses and removes them on phase change or timeout', () => {
    for (const id of ['weaken','shortage','drain'] as const) {
      for (const x of [0, 0.99]) expect(rollBossCurse(id, () => x)).not.toBe(id);
    }
    for (const half of [true, false]) {
      const e = game();
      Object.assign(e, {wave: 19, endlessAbyss: true});
      skip(e);
      expect(e.getSnapshot().curseTurns).toBe(2);
      const boss = e.board.getBossTile()!;
      e.board.tiles = [boss];
      if (half) {
        boss.shieldHp = 0;
        e.board.damageTile(boss, Math.ceil(boss.maxHp * 0.55));
      }
      skip(e);
      expect(e.getSnapshot().curseTurns).toBe(half ? 0 : 1);
      skip(e);
      expect(e.getSnapshot().bossCurse).toBeNull();
    }
  });

  it('changes launch power or ammo only for affected volleys', () => {
    function launch(lastCurse: string | null) {
      const e = game();
      Object.assign(e, {lastCurse, curseTurns: 1, totalBalls: 40});
      e.selectPerk('heavy_impact');
      e.updateAim(200, 180);
      e.launchAim();
      e.update(0.01);
      return { count: e.getSnapshot().ballsPendingLaunch, damage: e.balls.find(b => b.active)!.damage };
    }
    const normal = launch(null);
    expect(launch('shortage').count).toBe(normal.count - 6);
    expect(launch('weaken').damage).toBeCloseTo(normal.damage * 0.88);
  });

  it('scales goals to enemies and ammo, with no free elite objective', () => {
    const tiles = [0,1,2].map(col => makeTile({id: col, col, row: 2, kind: 'square'}));
    expect(planTrial(21, tiles, 6)).toEqual({id: 'combo', target: 6});
    expect(planTrial(26, tiles, 30)).toEqual({id: 'hunt', target: 2});
    tiles[0]!.isElite = true;
    expect(planTrial(26, tiles, 30)).toEqual({id: 'elite', target: 1});
    expect(planTrial(20, tiles, 30)).toBeNull();
    expect(planTrial(16, [{...tiles[0]!, kind:'bomb'}], 30)).toBeNull();
  });

  it.each([false,true])('does not stack a trial penalty with breach damage (%s)', breach => {
    const e = game();
    Object.assign(e, {wave: 16, endlessAbyss: true, trial: {id:'hunt',target:1}});
    e.board.tiles = [makeTile({id: 80, kind: 'square', col: 0, row: 1})];
    if (breach) e.board.tiles.push(makeTile({id: 81, kind: 'square', col: 2, row: 9, isElite: true}));
    skip(e);
    expect(e.getSnapshot().coreShield).toBe(breach ? 1 : 2);
  });

  it('consumes armor, grows a ward once, and accounts for fury in both preview and damage', () => {
    const b = new BoardManager();
    const a = makeTile({id: 1, col: 1, row: 1, kind:'square', hp:100, buff:'shell', armorHits:3});
    const w = makeTile({id: 2, col: 2, row: 1, kind:'square', buff:'ward'});
    const f = makeTile({id: 3, col: 3, row: 9, kind:'square', buff:'fury', isElite:true});
    b.tiles = [a,w,f];
    for (let i=0; i<4; i++) b.damageTile(a,10);
    expect(a.hp).toBe(72);
    expect(pendingBreach(f)).toBe(3);
    expect(b.advanceRoguelikeTurn()).toMatchObject({shieldDamage:3, furyDamage:1});
    expect(w.shieldHp).toBe(1);
    b.damageTile(w,10);
    b.advanceRoguelikeTurn();
    expect(w.shieldHp).toBe(0);
  });
});

describe('overdrive recasts', () => {
  function setup() {
    const e = new GameEngine();
    e.startGame('roguelite');
    const target = makeTile({ id: 500, kind: 'square', col: 0, row: 3, hp: 10000, maxHp: 10000 });
    e.board.tiles = [target];
    const meter = e as unknown as { overdriveCharge: number; chargeOverdrive: (gain: number) => void };
    meter.overdriveCharge = 100;
    return { e, meter, target };
  }

  it('scales repeat hits without a cast cap, self-charging or stacking gold damage', () => {
    const { e, meter, target } = setup();
    e.updateAim(200, 180);
    e.launchAim();
    e.update(0.016);
    const ball = e.balls.find(b => b.active)!;
    let gold = 0;
    let full = 0;
    for (const power of [100, 50, 25, 12, 12]) {
      meter.overdriveCharge = 100;
      const hp = target.hp;
      expect(e.getSnapshot()).toMatchObject({overdriveReady: true, overdrivePower: power});
      expect(e.activateOverdrive()).toBe(true);
      expect(e.activateOverdrive()).toBe(false);
      if (!full) {
        full = hp - target.hp;
        gold = ball.damage;
      }
      expect(target.hp).toBe(hp - Math.round(full * power / 100));
      expect(ball.damage).toBe(gold);
      expect(meter.overdriveCharge).toBe(0);
    }
  });

  it('counts a pre-launch cast, slows repeated refills and banks unused charge at full power', () => {
    const { e, meter } = setup();
    expect(e.activateOverdrive()).toBe(true);
    e.updateAim(200, 180);
    e.launchAim();
    meter.chargeOverdrive(20);
    const second = meter.overdriveCharge;
    meter.chargeOverdrive(500);
    expect(e.getSnapshot().overdriveReady).toBe(true);
    expect(e.activateOverdrive()).toBe(true);
    meter.chargeOverdrive(20);
    expect(meter.overdriveCharge).toBeCloseTo(second / 12);
    meter.chargeOverdrive(5000);
    expect(e.getSnapshot().overdriveReady).toBe(true);
    e.recallBalls();
    expect(e.getSnapshot()).toMatchObject({overdriveReady: true, overdrivePower: 100, overdriveCharge: 100});
    expect(e.activateOverdrive()).toBe(true);
  });
});

describe('phantom_core balance & overdrive strikes', () => {
  it('fires 3 phantom piercing strikes on full overdrive and 1 strike on recast, cracking boss shields', () => {
    const e = new GameEngine();
    e.startGame('roguelite', { promptStarter: true });
    e.selectStarterCore('phantom_core');
    const boss = makeTile({
      id: 901,
      kind: 'boss_core',
      col: 3,
      row: 2,
      widthCells: 2,
      heightCells: 2,
      hp: 500,
      maxHp: 500,
      shieldHp: 2,
      maxShieldHp: 2,
      isElite: true,
    });
    const guardA = makeTile({ id: 902, kind: 'square', col: 1, row: 2, hp: 100, maxHp: 100 });
    const guardB = makeTile({ id: 903, kind: 'square', col: 6, row: 2, hp: 100, maxHp: 100 });
    e.board.tiles = [boss, guardA, guardB];

    const meter = e as unknown as { overdriveCharge: number };
    meter.overdriveCharge = 100;
    const bossHpBefore = boss.hp;
    expect(e.activateOverdrive()).toBe(true);
    // Boss gets priority strikes and loses shields + takes strike damage beyond bare wave
    expect(boss.shieldHp).toBe(0);
    expect(boss.hp).toBeLessThan(bossHpBefore);
    expect(guardA.hp < 100 || guardB.hp < 100).toBe(true);
    expect(e.lasers.filter((l) => l.active).length).toBeGreaterThanOrEqual(2);

    // Recast during firing deals 1 additional phantom strike
    e.updateAim(200, 140);
    e.launchAim();
    e.update(0.016);
    e.lasers.forEach((l) => { l.active = false; });
    meter.overdriveCharge = 100;
    expect(e.activateOverdrive()).toBe(true);
    expect(e.lasers.filter((l) => l.active).length).toBe(1);
  });

  it('spends phantom pierce charges to crack elite shields and deal armor-piercing damage', () => {
    const e = new GameEngine();
    e.startGame('roguelite', { promptStarter: true });
    e.selectStarterCore('phantom_core');
    const elite = makeTile({
      id: 910,
      kind: 'square',
      col: 3,
      row: 3,
      hp: 80,
      maxHp: 80,
      shieldHp: 2,
      maxShieldHp: 2,
      isElite: true,
    });
    e.board.tiles = [elite];
    e.updateAim(16 + 3.5 * 46, 54 + 3.5 * 46);
    e.launchAim();
    for (let i = 0; i < 90 && e.getSnapshot().phase === 'FIRING'; i++) {
      e.update(0.016);
    }
    expect(elite.shieldHp).toBe(0);
    expect(elite.hp).toBeLessThan(80);
  });
});
