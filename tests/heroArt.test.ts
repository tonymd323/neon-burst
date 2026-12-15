import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { EQUIP_LIST, HERO_LIST, BALL_SKIN_LIST } from '../src/game/meta';
import { drawHeroPortrait, type HeroMood } from '../src/render/heroArt';
import { drawShotGlyph, drawShotPreview } from '../src/render/shotArt';
import { NeonRenderer } from '../src/render/renderer';

// Record paint operations, including styles, without a platform canvas or fonts.
function trace(draw: (ctx: CanvasRenderingContext2D) => void) {
  let depth = 0;
  const ops: string[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(_, method: string) {
      return (...args: unknown[]) => {
        if (method === 'save') depth++;
        if (method === 'restore' && --depth < 0) throw new Error('unbalanced restore');
        if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) throw new Error('bad ' + method);
        ops.push(method, args.join(','));
        if (method.includes('Gradient'))
          return { addColorStop: (offset: number, style: string) => ops.push(offset + style) };
        if (method === 'measureText') return { width: 20 };
      };
    },
    set(_, key: string, v: unknown) {
      ops.push(key, String(v));
      return true;
    },
  });
  draw(ctx);
  expect(depth).toBe(0);
  return ops.join(';');
}

describe('WeChat hero and projectile art', () => {
  it('distinguishes every pose, including in static low-effects mode', () => {
    const poses: HeroMood[] = ['idle', 'focus', 'proud', 'hurt', 'power', 'victory'];
    const result = new Set<string>();
    for (const h of HERO_LIST)
      for (const mood of poses) {
        result.add(trace((ctx) => drawHeroPortrait(ctx, h.id, 0, 0, 192, { mood, reduced: true })));
      }
    expect(result.size).toBe(36);
    const glance = (lookX: number) =>
      trace((ctx) => drawHeroPortrait(ctx, 'gold_captain', 0, 0, 32, { lookX, reduced: true }));
    expect(glance(-1)).not.toEqual(glance(1));
  });

  it('keeps each of the 180 studio combinations distinct without spending game randomness', () => {
    const result = new Set<string>();
    const random = vi.spyOn(Math, 'random');
    try {
      for (const h of HERO_LIST)
        for (const w of EQUIP_LIST.filter((w) => w.slot === 'weapon'))
          for (const s of BALL_SKIN_LIST) {
            result.add(trace((ctx) => drawShotPreview(ctx, h.id, w.id, s.id, 25, 274, 350, 75, 1.2)));
          }
      expect(result.size).toBe(180);
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });

  it('keeps actual shot flags visible in a dense swarm', () => {
    const shot = {
      x: 33,
      y: 24,
      radius: 5.5,
      id: 14,
      vx: 0,
      vy: -300,
      isOverdrive: false,
      isPhantom: false,
      echoed: false,
      isVoltOrb: false,
      isMagmaShell: false,
      isHeavySlug: false,
      isSplatEmpower: false,
    };
    const draw = (key?: string) =>
      trace((ctx) =>
        drawShotGlyph(
          ctx,
          'octo_punk',
          'splat_nozzle',
          'void_star',
          key ? { ...shot, [key]: true } : shot,
          3,
          true,
        ),
      );
    const marks = [
      'isOverdrive',
      'isPhantom',
      'isHeavySlug',
      'isVoltOrb',
      'isMagmaShell',
      'isSplatEmpower',
    ].map(draw);
    expect(new Set([draw(), ...marks]).size).toBe(7);
  });

  it.each(['zen', 'roguelite'] as const)(
    'renders %s without changing the live volley or consuming combat rolls',
    (mode) => {
      const engine = new GameEngine();
      engine.startGame(mode);
      engine.updateAim(155, 140);
      expect(engine.launchAim()).toBe(true);
      for (let n = 0; n < 8; n++) engine.update(1 / 60);
      const snap = engine.getSnapshot();
      const before = JSON.stringify(engine.balls.filter((b) => b.active));
      const rng = vi.spyOn(Math, 'random');
      try {
        trace((ctx) => {
          const renderer = new NeonRenderer({
            width: 400,
            height: 640,
            getContext: () => ctx,
          } as unknown as HTMLCanvasElement);
          for (const reduced of [false, true]) {
            renderer.setHeroEffects(true, reduced);
            renderer.handleEvent({ type: 'overdrive_cast' });
            renderer.render(engine, 1 / 60, {
              ...snap,
              heroId: 'abyss_valkyrie',
              equippedWeapon: 'hellfire_cannon',
              ballSkin: 'toxic_plasma',
            });
          }
        });
        expect(rng).not.toHaveBeenCalled();
      } finally {
        rng.mockRestore();
      }
      expect(JSON.stringify(engine.balls.filter((b) => b.active))).toBe(before);
      expect(engine.getSnapshot()).toEqual(snap);
    },
  );
});
