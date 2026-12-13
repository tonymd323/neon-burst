import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { BOSS_EVENTS, createEmptyPerks, PERK_DEFS, SYNERGY_LIST, WEAPON_REMODEL_DEFS } from '../src/game/perks';
import { levelsToAwaken, nextPerks, perkRoutes, recommendEvent, recommendPerk, recommendRemodel } from '../src/game/recommend';

function start() {
  const engine = new GameEngine();
  engine.startGame('roguelite', { promptStarter: true });
  engine.selectStarterCore('thunder_core');
  return engine;
}

describe('In-run advice', () => {
  it('requires one qualifying support and recommends an immediate awakening without changing the roll', () => {
    const s = start().getSnapshot();
    s.perks = { ...s.perks, thunder_crit: 2, overdrive_surge: 1, combo_overclock: 1 };
    s.perkChoices = [PERK_DEFS.thunder_crit, PERK_DEFS.overdrive_surge];
    const syn = SYNERGY_LIST.find(x => x.keyPerk === 'thunder_crit')!;
    expect(levelsToAwaken(s.perks, syn)).toBe(1);
    const before = JSON.stringify(s);
    expect(recommendPerk(s)?.id).toBe('overdrive_surge');
    expect(JSON.stringify(s)).toBe(before);
    expect(levelsToAwaken({ ...s.perks, overdrive_surge: 2 }, syn)).toBe(0);
  });

  it('connects the equipped trigger and avoids conflicting upgrades and pacts', () => {
    const s = start().getSnapshot();
    s.perkChoices = [PERK_DEFS.prism_split, PERK_DEFS.plasma_burn, PERK_DEFS.glass_cannon];
    expect(recommendPerk(s)?.id).toBe('plasma_burn');
    s.weaponRemodels = ['remodel_pierce_lance'];
    s.perkChoices = [PERK_DEFS.twin_volley, PERK_DEFS.glass_cannon];
    expect(recommendPerk(s)).toBeUndefined();
    s.perks = { ...s.perks, twin_volley: 1 };
    s.remodelChoices = [WEAPON_REMODEL_DEFS.remodel_pierce_lance, WEAPON_REMODEL_DEFS.remodel_orbit_turret];
    expect(recommendRemodel(s)?.id).toBe('remodel_orbit_turret');
  });

  it('prioritizes repair only if offered', () => {
    const s = start().getSnapshot();
    s.coreHealth = 1;
    s.eventChoices = BOSS_EVENTS;
    expect(recommendEvent(s)).toBe('nano_repair');
    s.eventChoices = BOSS_EVENTS.filter(x => x.id === 'core_expand');
    expect(recommendEvent(s)).toBe('core_expand');
  });
});

it('banks a second full charge for the next volley', () => {
  const e = start();
  const meter = e as unknown as { overdriveCharge: number };
  meter.overdriveCharge = 100;
  expect(e.activateOverdrive()).toBe(true);
  e.updateAim(200, 180);
  expect(e.launchAim()).toBe(true);
  meter.overdriveCharge = 100;
  expect(e.activateOverdrive()).toBe(false);
  expect(e.getSnapshot().overdriveReady).toBe(false);
  e.recallBalls();
  expect(e.getSnapshot().overdriveReady).toBe(true);
  expect(e.activateOverdrive()).toBe(true);
});

it('each perk can start a reachable awakening without exceeding any level cap', () => {
  for (const { id } of Object.values(PERK_DEFS)) {
    const perks = createEmptyPerks();
    perks[id]++;
    const reachable = perkRoutes(perks, id).some(syn => {
      const build = { ...perks };
      if (levelsToAwaken(build, syn) >= syn.minTotalStacks) return false;
      for (let i = 0; i < syn.minTotalStacks; i++) {
        const pick = nextPerks(build, syn)[0];
        if (!pick) break;
        build[pick]++;
      }
      return levelsToAwaken(build, syn) === 0;
    });
    expect(reachable, id).toBe(true);
  }
});
