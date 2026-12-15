import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { createProtocol, TRAPS } from '../src/game/protocol';
import type { GameEvent, GameSnapshot } from '../src/game/types';
import { HeroHud } from '../src/minigame/wxHeroHud';
import { label } from '../src/minigame/wxViews';
import { drawHeroPortrait } from '../src/render/heroArt';

vi.mock('../src/render/heroArt', () => ({ drawHeroPortrait: vi.fn() }));
vi.mock('../src/minigame/wxViews', () => ({ box: vi.fn(), label: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function hudFor(options: Partial<GameSnapshot> = {}) {
  vi.useFakeTimers();
  const engine = new GameEngine();
  engine.startGame(options.mode ?? 'roguelite');
  const state = { ...engine.getSnapshot(), phase: 'AIMING', coreHealth: 3, ...options } satisfies GameSnapshot;
  const hud = new HeroHud();
  const ctx = {} as CanvasRenderingContext2D;
  function draw(reduced = false) {
    hud.draw(ctx, state, 8, 50, 34, reduced);
    const call = vi.mocked(drawHeroPortrait).mock.lastCall!;
    expect(call.slice(2, 5)).toEqual([9, 51, 32]);
    return call[5];
  }
  draw();
  return { hud, state, draw };
}

function hit(combo: number, crit = false): GameEvent {
  return { type: 'brick_hit', combo, crit, damage: 1, x: 4, y: 5, hue: 0 };
}

describe('WeChat hero reactions', () => {
  it('uses confirmed critical hits and keeps core damage above charge and celebration', () => {
    const { hud, state, draw } = hudFor({ heroId: 'octo_punk' });
    hud.event(hit(1), false);
    expect(draw()?.mood).toBe('idle');
    hud.event(hit(2, true), false);
    expect(draw()).toMatchObject({ mood: 'proud', signature: true });
    hud.event({type: 'core_damage', amount: 1, blocked: 0, lost: 1, shieldLeft: 0, maxShield: 2, reason: '', source: ''}, false);
    state.overdriveReady = true;
    expect(draw(true)).toMatchObject({ mood: 'hurt', reduced: true });
  });

  it('keeps the first overdrive gesture in the avatar and subsequent casts close up', () => {
    const { hud, state, draw } = hudFor();
    state.phase = 'FIRING';
    hud.event({type: 'overdrive_cast'}, true);
    expect(draw()).toMatchObject({ mood: 'power', closeUp: false });
    expect(draw(true)).toMatchObject({ mood: 'power', closeUp: true });
    vi.advanceTimersByTime(600);
    hud.event({type: 'overdrive_cast'}, false);
    expect(draw()).toMatchObject({ mood: 'power', closeUp: true });
    state.dangerWarning = true;
    expect(draw()?.mood).toBe('focus');
    expect(hud.begin(18, 61, 12)).toBe(false);
  });

  it('celebrates the Zen shield sweep and uses a lower combo threshold without a danger pose', () => {
    const { hud, draw } = hudFor({ mode: 'zen', coreHealth: 1, dangerWarning: true });
    hud.event(hit(12), false);
    expect(draw()).toMatchObject({ mood: 'proud', signature: false });
    vi.advanceTimersByTime(1000);
    expect(draw()?.mood).toBe('idle');
    hud.event({type: 'zen_shield'}, false);
    expect(draw()?.mood).toBe('proud');
  });

  it('throttles repeated flourishes in late Abyss waves but still celebrates trial completion', () => {
    const { hud, state, draw } = hudFor({ heroId: 'octo_punk', endlessAbyss: true, wave: 31, trial: { id: 'combo', target: 8 } });
    hud.event(hit(1, true), false);
    expect(draw()?.mood).toBe('proud');
    vi.advanceTimersByTime(1000);
    hud.event(hit(2, true), false);
    expect(draw()?.mood).toBe('idle');
    state.trialProgress = 8;
    expect(draw()?.mood).toBe('proud');
    vi.advanceTimersByTime(1000);
    expect(draw()?.mood).toBe('idle');
  });

  it.each([
    ['inkling_ace', 'wall_chain'],
    ['abyss_valkyrie', 'pierce'],
    ['inferno_reaper', 'elite_hit'],
  ] as const)('triggers %s from %s rather than an unrelated hit', (heroId, action) => {
    const { hud, draw } = hudFor({ heroId });
    hud.event(hit(25, true), false);
    hud.event({ type: 'brick_destroy', x: 4, y: 5, hue: 0, kind: 'boss_core', combo: 25, elite: true }, false);
    expect(draw()?.mood).toBe('idle');
    hud.event({ type: 'hero_action', action, x: 4, y: 5 }, false);
    expect(draw()).toMatchObject({ mood: 'proud', signature: true });
  });

  it('gives only the Captain a guard mark when a shield holds and only the Engineer charge lights', () => {
    const captain = hudFor({ heroId: 'gold_captain' });
    captain.hud.event({ type: 'core_damage', amount: 1, blocked: 1, lost: 0, shieldLeft: 1, maxShield: 2, reason: '', source: '' }, false);
    expect(captain.draw()).toMatchObject({ mood: 'focus', signature: true });

    const engineer = hudFor({ heroId: 'reef_tech', overdriveReady: false });
    engineer.state.overdriveReady = true;
    expect(engineer.draw()).toMatchObject({ mood: 'power', signature: true });
  });

  it('responds to actual Protocol ownership and victory state', () => {
    const protocol = createProtocol({ levels: {}, buffs: [], seed: 11 }, 'reef_tech', 'splat_nozzle');
    const { state, draw } = hudFor({ protocol });
    const id = protocol.deck[0]!;
    expect(TRAPS[id]).toBeDefined();
    protocol.owned.push(id);
    expect(draw()).toMatchObject({ mood: 'proud', closeUp: false });
    expect(vi.mocked(label).mock.lastCall?.[1]).toBe(TRAPS[id]?.icon);

    const inherited = protocol.deck[1]!;
    protocol.inherited.push(inherited);
    protocol.nodes.push({ id: inherited, col: 1, row: 1, tileId: 1, friendly: false, broken: false });
    state.wave = 15;
    vi.advanceTimersByTime(1200);
    draw(true);
    expect(vi.mocked(label).mock.lastCall?.[1]).toBe(TRAPS[inherited]?.icon);

    vi.mocked(label).mockClear();
    protocol.nodes[0]!.broken = true;
    draw(true);
    expect(label).not.toHaveBeenCalled();
    state.victoryAchieved = true;
    state.phase = 'GAME_OVER';
    expect(draw(true)).toMatchObject({ mood: 'victory', closeUp: true });
  });
});
