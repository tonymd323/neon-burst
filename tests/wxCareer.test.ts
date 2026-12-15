import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProtocol } from '../src/game/protocol';
import type { GameSnapshot } from '../src/game/types';
import { WxCareerManager } from '../src/minigame/wxCareer';

const memory = new Map<string, string>();
const wxMock = {
  getStorageSync: (k: string) => memory.get(k),
  setStorageSync: (k: string, v: string) => { memory.set(k, v); },
};

function makeSnap(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  const protocol = createProtocol({ levels: { elite: 1, clock: 2, traps: 2, extreme: 3 }, buffs: [], seed: 100 }, 'abyss_valkyrie', 'thunderfury_nozzle');
  protocol.relics = ['折射法则', '斜角弹匣'];
  protocol.oathsWon = [2, 8];
  return {
    mode: 'roguelite',
    phase: 'GAME_OVER',
    wave: 15,
    score: 12000,
    maxCombo: 165,
    runDurationSec: 420,
    coreHealth: 1,
    coreShield: 0,
    victoryAchieved: true,
    assisted: false,
    defeatReason: null,
    heroId: 'abyss_valkyrie',
    equippedWeapon: 'thunderfury_nozzle',
    starterCore: 'phantom_core',
    protocol,
    ...overrides,
  } as GameSnapshot;
}

describe('生涯统计与挑战成就系统', () => {
  beforeEach(() => {
    memory.clear();
    vi.stubGlobal('wx', wxMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('records formal protocol clears, unlocks achievements idempotently and prevents double claims', () => {
    const career = new WxCareerManager('ranked');
    const snap = makeSnap();

    const unlocked = career.recordRun(snap, 'run-1');
    expect(unlocked).toContain('first_protocol_clear');
    expect(unlocked).toContain('heat_16_clear');
    expect(unlocked).toContain('hero_valkyrie_win');
    expect(unlocked).toContain('relic_resonance_first');
    expect(unlocked).toContain('oath_sweeper');
    expect(unlocked).toContain('combo_150');
    expect(unlocked).toContain('clutch_1hp');

    // Duplicate runId must be ignored
    expect(career.recordRun(snap, 'run-1')).toEqual([]);
    const state = career.getState();
    expect(state.totalRuns).toBe(1);
    expect(state.protocolClears).toBe(1);
    expect(state.discoveredSynergies).toContain('mirror_ambush');

    // Claiming grants crystals once and cannot be double-claimed
    let crystals = 0;
    const grant = (n: number) => { crystals += n; return true; };
    expect(career.claimAchievement('clutch_1hp', grant)).toBe(8);
    expect(crystals).toBe(8);
    expect(career.claimAchievement('clutch_1hp', grant)).toBe(0);
    expect(crystals).toBe(8);
  });

  it('counts practice and assisted in independent categories and blocks formal honors', () => {
    const career = new WxCareerManager('ranked');

    const practiceSnap = makeSnap();
    practiceSnap.protocol!.config.practice = true;
    expect(career.recordRun(practiceSnap, 'run-practice')).toEqual([]);
    expect(career.getState()).toMatchObject({ totalRuns: 1, practiceRuns: 1, protocolRuns: 0 });

    const assistedSnap = makeSnap({ assisted: true });
    const unlocked = career.recordRun(assistedSnap, 'run-assisted');
    expect(unlocked).not.toContain('first_protocol_clear');
    expect(unlocked).not.toContain('heat_16_clear');
    expect(unlocked).not.toContain('hero_valkyrie_win');
    expect(unlocked).not.toContain('clutch_1hp');
    expect(career.getState().assistedRuns).toBe(1);
    expect(career.getState().protocolClears).toBe(0);
    expect(unlocked).not.toContain('relic_resonance_first');
    expect(career.getState().discoveredSynergies).toEqual([]);
  });
  it('does not mix two Zen runs or a manual exit into a formal win rate', () => {
    const career = new WxCareerManager('ranked');
    const zen = makeSnap({ mode: 'zen', protocol: null, victoryAchieved: false });
    career.recordRun(zen, 'zen-a');
    career.recordRun(zen, 'zen-b');
    career.recordRun(makeSnap({ victoryAchieved: false, defeatReason: 'manual_settle' }), 'leave');
    career.recordRun(makeSnap(), 'win');
    const state = career.getState();
    expect(state).toMatchObject({ totalRuns: 4, zenRuns: 2, manualExits: 1, protocolRuns: 1, protocolClears: 1 });
    expect(state.heroRuns.abyss_valkyrie).toBe(1);
    expect(state.heroWins.abyss_valkyrie).toBe(1);
    expect(state.defeatCauses).not.toHaveProperty('manual_settle');
  });

  it('reads old receipts, does not invent migrated stats or grant private achievements', () => {
    const raw = JSON.stringify({ totalRuns: 8, protocolRuns: 5, protocolClears: 3, heroRuns: { abyss_valkyrie: 8 },
      unlockedAchievements: ['clutch_1hp'], claimedAchievements: ['clutch_1hp'] });
    memory.set('neon_burst_wx_career_v1', raw);
    const career = new WxCareerManager();
    expect(career.recordRun(makeSnap(), 'private-clear')).toEqual([]);
    expect(career.getState()).toMatchObject({ totalRuns: 1, protocolRuns: 0, privateRuns: 1,
      heroRuns: {}, claimedAchievements: ['clutch_1hp'] });
    expect(career.getLegacyState().totalRuns).toBe(8);
    expect(memory.get('neon_burst_wx_career_v1')).toBe(raw);
    expect(career.claimAchievement('clutch_1hp', () => true)).toBe(0);
  });
});
