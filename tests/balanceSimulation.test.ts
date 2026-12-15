import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { EQUIP_LIST, HERO_LIST } from '../src/game/meta';
import { PRESETS, type ProtocolConfig } from '../src/game/protocol';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type StarterCoreId } from '../src/game/types';

function runBotProtocol(core: StarterCoreId, presetIndex: number, seed: number) {
  const engine = new GameEngine();
  engine.unlockProtocol();
  const base = PRESETS[presetIndex]!.config;
  const config: ProtocolConfig = {
    levels: { ...base.levels },
    buffs: [...base.buffs],
    seed,
  };
  expect(engine.startProtocol(config)).toBe(true);
  engine.selectStarterCore(core);

  let steps = 0;
  const maxSteps = 220;
  while (steps++ < maxSteps) {
    const snap = engine.getSnapshot();
    if (snap.phase === 'GAME_OVER' || snap.phase === 'VICTORY_PROMPT') break;

    if (snap.phase === 'PERK_SELECT') {
      const pick = snap.perkChoices[0];
      if (pick) engine.selectPerk(pick.id);
      continue;
    }
    if (snap.phase === 'REMODEL_SELECT') {
      const pick = snap.remodelChoices[0];
      if (pick) engine.selectWeaponRemodel(pick.id);
      continue;
    }
    if (snap.phase === 'PROTOCOL_SELECT') {
      const p = snap.protocol!;
      // Prefer non-oath stable choices or relic/supply/forge
      const preferred =
        p.choices.find(c => c.id.startsWith('take:')) ??
        p.choices.find(c => c.id.startsWith('relic:')) ??
        p.choices.find(c => c.id === 'supply' || c.id === 'forge' || c.id === 'elite') ??
        p.choices[0];
      if (preferred) expect(engine.chooseProtocol(preferred.id)).toBe(true);
      continue;
    }
    if (snap.phase === 'AIMING') {
      if (snap.overdriveReady && (snap.bossName || snap.dangerWarning || snap.wave >= 12)) {
        engine.activateOverdrive();
      }
      const tiles = engine.board.tiles;
      const p = snap.protocol!;
      const enemyNode = p.nodes.find(n => !n.broken && !n.friendly);
      const boss = tiles.find(t => t.kind === 'boss_core');
      const target =
        (enemyNode && tiles.find(t => t.id === enemyNode.tileId)) ||
        boss ||
        tiles.find(t => t.hp > 0);
      if (target) {
        // Bank off wall when targeting Wave 5 armored boss
        const tx =
          snap.wave === 5 && target.kind === 'boss_core'
            ? 14
            : GRID_OFFSET_X + (target.col + target.widthCells * 0.5) * CELL_SIZE;
        const ty = GRID_OFFSET_Y + (target.row + target.heightCells * 0.5) * CELL_SIZE;
        engine.updateAim(tx, ty);
      } else {
        engine.updateAim(200, 120);
      }
      engine.launchAim();
      for (let f = 0; f < 420 && engine.getSnapshot().phase === 'FIRING'; f++) {
        engine.update(1 / 30);
      }
      if (engine.getSnapshot().phase === 'FIRING') {
        engine.recallBalls();
      }
    }
  }

  const end = engine.getSnapshot();
  return {
    wave: end.wave,
    turns: end.protocol?.turns ?? 0,
    score: end.score,
    health: end.coreHealth,
    shield: end.coreShield,
    victory: end.victoryAchieved,
    phase: end.phase,
  };
}

describe('多热力多核心自动化平衡与确定性模拟', () => {
  it('reproduces identical combat results for the same seed and strategy', () => {
    const a = runBotProtocol('thunder_core', 0, 2026);
    const b = runBotProtocol('thunder_core', 0, 2026);
    expect(a).toEqual(b);
    expect(a.wave).toBeGreaterThanOrEqual(5);
  });

  it('validates all 3 starter cores across 0-heat and 8-heat presets without stalls or NaN', () => {
    const cores: StarterCoreId[] = ['thunder_core', 'phantom_core', 'fusion_core'];
    for (const core of cores) {
      const r0 = runBotProtocol(core, 0, 777);
      const r8 = runBotProtocol(core, 1, 777);
      expect(Number.isFinite(r0.score)).toBe(true);
      expect(Number.isFinite(r8.score)).toBe(true);
      expect(r0.wave).toBeGreaterThanOrEqual(5);
      expect(r8.wave).toBeGreaterThanOrEqual(3);
    }
  });

  it('initializes all 6 heroes x 5 weapons cleanly at uniform Lv.3 Protocol baseline', () => {
    const weapons = EQUIP_LIST.filter(e => e.slot === 'weapon');
    expect(HERO_LIST.length).toBe(6);
    expect(weapons.length).toBe(5);
    for (const hero of HERO_LIST) {
      for (const weapon of weapons) {
        const engine = new GameEngine();
        engine.unlockProtocol();
        expect(
          engine.startProtocol({ levels: {}, buffs: [], seed: 1, hero: hero.id, weapon: weapon.id }),
        ).toBe(true);
        engine.selectStarterCore('thunder_core');
        const snap = engine.getSnapshot();
        expect(snap.heroId).toBe(hero.id);
        expect(snap.equippedWeapon).toBe(weapon.id);
        expect(snap.protocol?.bonuses.damageMult).toBeGreaterThan(0);
      }
    }
  });
});
