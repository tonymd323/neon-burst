import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { PRESETS, type ProtocolConfig } from '../src/game/protocol';
import { recommendPerk, recommendRemodel } from '../src/game/recommend';
import type { GameEvent } from '../src/game/types';
import { NeonRenderer } from '../src/render/renderer';

// The renderer only needs the canvas calls it makes; this records them without
// requiring browser canvas or spending time rasterizing every combat frame.
function canvasTrace() {
  let depth = 0;
  const calls: string[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(_, key: string) {
      return (...args: unknown[]) => {
        if (key === 'save') depth++;
        if (key === 'restore') depth--;
        calls.push(key, ...args.map(String));
        if (key.includes('Gradient')) return { addColorStop: () => undefined };
        if (key === 'measureText') return { width: 12 };
      };
    },
    set(_, key: string, value: unknown) { calls.push(key, String(value)); return true; },
  });
  return { ctx, calls, balanced: () => depth === 0 };
}

const config = (seed: number): ProtocolConfig => ({ ...PRESETS[0]!.config, seed });

function play(reduced: boolean) {
  const events: GameEvent[] = [];
  const e = new GameEngine(ev => events.push(ev));
  e.unlockProtocol();
  expect(e.startProtocol(config(741))).toBe(true);
  e.selectStarterCore('thunder_core');
  const canvas = canvasTrace();
  const renderer = new NeonRenderer({ width: 400, height: 640, getContext: () => canvas.ctx } as unknown as HTMLCanvasElement);
  renderer.setHeroEffects(true, reduced);
  const sampled: unknown[] = [];
  const select = () => {
    const s = e.getSnapshot();
    if (s.phase === 'PERK_SELECT') e.selectPerk(recommendPerk(s)?.id ?? s.perkChoices[0]!.id);
    else if (s.phase === 'REMODEL_SELECT') e.selectWeaponRemodel(recommendRemodel(s)?.id ?? s.remodelChoices[0]!.id);
    else if (s.phase === 'PROTOCOL_SELECT') {
      const choices = s.protocol!.choices;
      const pick = ['forge', 'supply', 'market', 'elite', 'buy:relic', 'buy:life', 'take:ward']
        .find(id => choices.some(c => c.id === id)) ?? choices[0]!.id;
      e.chooseProtocol(pick);
    } else throw new Error(`unexpected phase ${s.phase}`);
  };
  for (let turn = 0; turn < 100 && e.getSnapshot().phase !== 'GAME_OVER'; turn++) {
    const s = e.getSnapshot();
    if (s.phase !== 'AIMING') { select(); continue; }
    if (s.overdriveReady) e.activateOverdrive();
    const boss = e.board.getBossTile();
    const target = boss ?? e.board.tiles.find(t => s.protocol!.nodes.some(n => n.tileId === t.id && ['bomb', 'lava', 'gate'].includes(n.id)))
      ?? e.board.tiles.slice().sort((a, b) => b.row - a.row)[0];
    let x = target ? 16 + (target.col + target.widthCells * .5) * 46 : 200;
    if (boss && s.wave === 5 && s.protocol!.bossTurn % 2 === 0) x = x < 200 ? 11 - x : 789 - x;
    e.updateAim(x,
      target ? 54 + (target.row + target.heightCells * .5) * 46 : 160);
    if (!e.launchAim()) { e.updateAim(s.launchX, 90); expect(e.launchAim()).toBe(true); }
    for (let frame = 0; frame < 1400 && e.getSnapshot().phase === 'FIRING'; frame++) {
      e.update(1 / 40);
      // Sample one frame in twenty; decoration is varied while engine state is live.
      if (frame % 20 === 0) {
        const snap = e.getSnapshot();
        sampled.push(e.balls.filter(b => b.active).map(b => [b.id, b.x, b.y, b.vx, b.vy, b.damage]));
        renderer.render(e, 1 / 40, { ...snap,
          heroId: reduced ? 'abyss_valkyrie' : 'inkling_ace',
          equippedWeapon: reduced ? 'hellfire_cannon' : 'splat_nozzle',
          ballSkin: reduced ? 'toxic_plasma' : snap.ballSkin,
        });
      }
    }
    if (e.getSnapshot().phase === 'FIRING') e.recallBalls();
  }
  expect(canvas.balanced()).toBe(true);
  expect(e.getSnapshot()).toMatchObject({ phase: 'GAME_OVER', wave: 15, victoryAchieved: true });
  e.settleCurrentRun();
  return { events, sampled, snapshot: e.getSnapshot(), protocol: e.getSnapshot().protocol };
}

describe('WeChat visual parity', () => {
  it('keeps a full seeded 15-wave protocol run identical across skins and reduced effects', () => {
    const standard = play(false);
    const alternate = play(true);
    expect(standard.sampled.length).toBeGreaterThan(100);
    expect(standard.events).toEqual(alternate.events);
    expect(standard.sampled).toEqual(alternate.sampled);
    expect(standard.protocol?.heat).toBe(alternate.protocol?.heat);
    expect(standard.protocol).toEqual(alternate.protocol);
    expect(standard.snapshot).toEqual(alternate.snapshot);
    expect(standard.snapshot).toMatchObject({ phase: 'GAME_OVER', wave: 15, victoryAchieved: true });
    expect(alternate.snapshot).toMatchObject({ phase: 'GAME_OVER', wave: 15, victoryAchieved: true });
    for (const type of ['brick_hit', 'pickup_ball', 'wave_clear', 'game_over'] as const)
      expect(standard.events.some(ev => ev.type === type)).toBe(true);
  });
});
