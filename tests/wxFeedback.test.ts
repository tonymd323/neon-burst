import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { PRESETS } from '../src/game/protocol';
import type { GameSnapshot } from '../src/game/types';
import { NeonRenderer } from '../src/render/renderer';

const dt = 1 / 60;
function stage(lite = false, soft = false) {
  let depth = 0, color = '';
  const ops: { key: string; args: unknown[]; color: string }[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(_, key: string) {
      return (...args: unknown[]) => {
        if (key === 'save') depth++;
        if (key === 'restore' && --depth < 0) throw Error('restore underflow');
        if (args.some(a => typeof a === 'number' && !Number.isFinite(a))) throw Error('bad ' + key);
        ops.push({ key, args, color });
        if (key.includes('Gradient')) return { addColorStop: () => {} };
        if (key === 'measureText') return { width: 9 * String(args[0]).length };
      };
    },
    set(_, key: string, value: unknown) {
      if (key === 'fillStyle') color = String(value);
      return true;
    },
  });
  const r = new NeonRenderer({ width: 400, height: 640, getContext: () => ctx } as unknown as HTMLCanvasElement);
  r.setHeroEffects(true, lite, soft);
  const e = new GameEngine(ev => r.handleEvent(ev));
  e.startGame('zen');
  const paint = (changes: Partial<GameSnapshot> = {}, engine = e) => {
    ops.length = 0;
    r.render(engine, dt, { ...engine.getSnapshot(), ...changes });
    expect(depth).toBe(0);
    return ops.filter(o => o.key === 'fillText').map(o => o.args[0] as string);
  };
  const label = (i: number, text: string, x: number, y: number, age = 0) =>
    Object.assign(e.floatingTexts[i]!, { text, x, y: y - 40 * age, active: true, vy: -40, hue: 84,
      scale: 1, life: 0.65 - age, maxLife: 0.65 });
  return { e, r, ops, paint, label };
}

describe('Mobile combat readability', () => {
  it('draws a native number and paths instead of relying on an emoji font for crit and burn', () => {
    const { e, paint, label, ops } = stage();
    e.board.tiles = [];
    label(0, '🔥-3', 85, 123);
    label(1, '⚡-6', 177, 123);
    expect(paint({ phase: 'FIRING' }).filter(t => /^(🔥|⚡|-)/.test(t))).toEqual(['-3', '-6']);
    expect(ops.filter(o => o.key === 'strokeText').map(o => o.args[0])).toContain('-6');
    expect(ops.some(o => o.key === 'measureText' && /^(🔥|⚡)/.test(String(o.args[0])))).toBe(false);
  });

  it('keeps status and crit before sampled damage, without summing or hiding HP and bomb labels', () => {
    const { e, paint, label, ops } = stage();
    const tile = e.board.tiles[0]!;
    e.board.tiles = [
      { ...tile, kind: 'square', col: 1, row: 0, widthCells: 1, heightCells: 1, hp: 32, maxHp: 32 },
      { ...tile, kind: 'square', col: 1, row: 1, widthCells: 1, heightCells: 1, hp: 24, maxHp: 32 },
      { ...tile, kind: 'bomb', col: 2, row: 1, widthCells: 1, heightCells: 1, hp: 4, maxHp: 4 },
    ];
    for (let i = 0; i < 24; i++) label(i, '-1', 85, 123, i / 90);
    label(24, '⚡-4', 85, 123, 0.18);
    label(25, '-6', 131, 123);
    label(26, '+2 火种', 194, 214);
    label(27, '-3', 194, 220);
    const labels = paint({ phase: 'FIRING' });
    expect(labels.filter(t => /^(⚡|-|\+)/.test(t))).toEqual(['+2 火种', '-4']);
    const y = Number(ops.find(o => o.key === 'fillText' && o.args[0] === '-4')?.args[2]);
    expect(Math.abs(92 - y)).toBeGreaterThan(17);
    expect(Math.abs(138 - y)).toBeGreaterThan(17);
    expect(ops.filter(o => o.key === 'measureText').length).toBeLessThan(12);
  });

  it('retires the finished volley on the very next paint; never edits the shared pools or mutes a reused slot', () => {
    const { e, r, paint, label, ops } = stage();
    e.board.tiles = [];
    const last = label(0, '-17', 202, 265, 0.10);
    label(1, '+2 火种', 250, 163);
    const beam = Object.assign(e.lasers[0]!, { active: true, x1: 193.25, y1: 231.75, x2: 371, y2: 229,
      hue: 202, life: 0.12, maxLife: 0.26, width: 7 });
    const beamDrawn = () => ops.some(o => o.key === 'moveTo' && o.args[0] === 193.25 && o.args[1] === 231.75);
    const before = JSON.stringify([last, beam]);
    expect(paint({ phase: 'FIRING', combo: 87 })).toContain('-17');
    expect(beamDrawn()).toBe(true);
    r.handleEvent({ type: 'core_damage', amount: 1, shieldLeft: 0, maxShield: 3, reason: 'breach',
      source: 'tile', blocked: 0, lost: 1 });
    r.handleEvent({ type: 'wave_clear', wave: 1 });
    const labels = paint({ phase: 'AIMING', wave: 2, combo: 87 });
    expect(labels).not.toContain('-17');
    expect(labels).toContain('+2 火种');
    expect(beamDrawn()).toBe(false);
    expect(ops.some(o => o.key === 'fillRect' && o.color === '#ff617f' && o.args[1] === 610)).toBe(true);
    expect(JSON.stringify([last, beam])).toEqual(before);
    expect(paint({ phase: 'FIRING', wave: 2 })).not.toContain('-17');
    expect(beamDrawn()).toBe(false);
    label(0, '-19', 202, 265);
    beam.life = beam.maxLife;
    expect(paint({ phase: 'FIRING', wave: 2 })).toContain('-19');
    expect(beamDrawn()).toBe(true);
  });

  it('never draws a full-width combo over targets, hides boss copy under active aim and clears it on engine switch', () => {
    const { r, e, paint } = stage();
    expect(paint({ phase: 'FIRING', combo: 225 }).some(t => t.includes('连击高潮'))).toBe(false);
    expect(paint({ phase: 'AIMING', bossName: '试验首领' }).some(t => t.includes('试验首领'))).toBe(true);
    e.updateAim(202, 128);
    expect(e.aimPreview.valid).toBe(true);
    expect(paint({ phase: 'AIMING', bossName: '试验首领' }).some(t => t.includes('试验首领'))).toBe(false);
    const drill = new GameEngine();
    drill.startGame('zen');
    expect(paint({ phase: 'AIMING' }, drill).some(t => t.includes('试验首领'))).toBe(false);
    // A fresh unlock in the new scene can still paint on its first tick.
    r.handleEvent({ type: 'synergy_unlock', id: 'thermal_shock', name: '新练习', icon: '' });
    expect(paint({ phase: 'AIMING' }, drill).some(t => t.includes('新练习'))).toBe(true);
  });

  it('shows a boss once on entry, not on another angle of that volley; real phase changes still show', () => {
    const { r, paint } = stage();
    const e = new GameEngine();
    e.enableLastVolley();
    e.startGame('roguelite', { promptStarter: true });
    e.bindRun('banner-comparison');
    e.selectStarterCore('phantom_core');
    const boss = { bossName: '试验首领', phase: 'AIMING' as const, wave: 15 };
    const title = '首领登场 · 试验首领';
    expect(paint(boss, e)).toContain(title);
    e.updateAim(170, 215);
    expect(e.launchAim()).toBe(true);
    e.quickFinishVolley();
    for (let n = 0; n < 3200 && e.getSnapshot().phase === 'FIRING'; n++) e.update(dt);
    expect(e.settleCurrentRun()).toBe(true);
    for (let n = 0; n < 2; n++) {
      const trial = e.tryLastVolley()!;
      expect(trial.volleyComparison).not.toBeNull();
      expect(paint(boss, trial)).not.toContain(title);
      expect(paint({ ...boss, phase: 'FIRING' }, trial)).not.toContain(title);
      r.handleEvent({ type: 'boss_phase', x: 180, y: 155, name: boss.bossName });
      expect(paint({ ...boss, phase: 'FIRING' }, trial)).toContain('首领形态转换');
    }
    expect(paint(boss, e)).toContain(title);
  });

  it('soft and lite remove camera shake and full-screen pulses, while normal mode still gives impact', () => {
    const counts = [];
    for (const [lite, soft] of [[false, false], [false, true], [true, false]] as const) {
      const { e, r, paint, ops } = stage(lite, soft);
      e.board.tiles = [];
      for (let k = 0; k < 16; k++) {
        r.handleEvent({ type: 'brick_destroy', kind: 'square', x: 180, y: 270, hue: 88, combo: k });
      }
      r.handleEvent({ type: 'tier_victory', tier: 1, wave: 15, unlockedTier: 2 });
      paint({ phase: 'FIRING', combo: 127 });
      const camera = ops.filter(o => o.key === 'setTransform')[1]!.args.slice(4).map(Number);
      const flashes = ops.filter(o => o.key === 'fillRect' && o.args[2] === 400 && o.args[3] === 640).length;
      expect(camera.every(a => Math.abs(a) <= 4.5)).toBe(true);
      if (soft || lite) expect(camera).toEqual([0, 0]);
      counts.push({ flashes, paint: ops.length });
    }
    expect(counts[0]!.flashes).toBeGreaterThan(counts[1]!.flashes);
    expect(counts[1]!.flashes).toBe(counts[2]!.flashes);
    expect(counts[0]!.paint).toBeGreaterThan(counts[1]!.paint);
    expect(counts[1]!.paint).toBeGreaterThan(counts[2]!.paint);
  });

  it('preserves the first fresh tile reaction without reviving the prior flash on a fast re-aim', () => {
    const { e, paint, ops, r } = stage();
    const tile = e.board.tiles[0]!;
    e.board.tiles = [{ ...tile, kind: 'square', col: 1, row: 1, widthCells: 1, heightCells: 1,
      squash: 0.25, hitFlash: 1, hp: 5, maxHp: 5 }];
    const reacted = () => ops.some(o => o.key === 'scale' && Number(o.args[0]) > 1 && Number(o.args[1]) < 1);
    paint({ phase: 'FIRING' });
    expect(reacted()).toBe(true);
    paint({ phase: 'AIMING', wave: 2 });
    expect(reacted()).toBe(false);
    paint({ phase: 'FIRING', wave: 2 });
    expect(reacted()).toBe(false);
    r.handleEvent({ type: 'brick_hit', x: 85, y: 123, hue: 84, combo: 1, crit: false, damage: 1 });
    paint({ phase: 'FIRING', wave: 2 });
    expect(reacted()).toBe(true);
  });

  it('fast-finishes real zen shots into a clean next aim', () => {
    const { e, paint } = stage();
    for (const x of [228, 94, 275]) {
      e.updateAim(x, 209);
      expect(e.launchAim()).toBe(true);
      paint();
      e.quickFinishVolley();
      for (let i = 0; i < 1200 && e.getSnapshot().phase === 'FIRING'; i++) e.update(dt);
      expect(e.getSnapshot().phase).toBe('AIMING');
      expect(paint().filter(t => /^(⚡-|🔥-|-\d+)|连击高潮/.test(t))).toEqual([]);
    }
  });
});

describe('Protocol: pay for the actual move, not the proximity of an effect', () => {
  it.each([false, true])('gives the broken host one local cue (reduced=%s)', reduced => {
    const { r, paint } = stage(reduced, reduced);
    const heard: string[] = [];
    r.onSealCue = sound => heard.push(sound);
    const game = new GameEngine(ev => r.handleEvent(ev));
    game.unlockProtocol();
    expect(game.startProtocol({ ...PRESETS[0]!.config, seed: 3 })).toBe(true);
    game.selectStarterCore('phantom_core');
    paint({}, game);
    const target = game.getSnapshot().protocol!.nodes[0]!;
    game.updateAim(269, 215);
    expect(game.launchAim()).toBe(true);
    for (let i = 0; i < 200 && !target.broken; i++) {
      expect(heard).toEqual([]);
      game.update(dt);
    }
    expect(target.broken).toBe(true);
    expect(heard).toEqual(['snap']);
    // A second destruction on the same coordinates is not a second seal.
    r.handleEvent({ type: 'brick_destroy', x: 269, y: 123, hue: 5, kind: 'square', combo: 1 });
    const labels = paint({}, game);
    expect(labels).not.toContain('机关已拆');
    expect(heard).toEqual(['snap']);
  });

  it('does not fake a payout on aim, a plain wall touch, an angle relic or a post-turn burn', () => {
    const { r, paint } = stage();
    const heard: string[] = [];
    r.onSealCue = cue => heard.push(cue);
    const game = new GameEngine();
    game.unlockProtocol();
    game.startProtocol({ ...PRESETS[0]!.config, seed: 3 });
    game.selectStarterCore('phantom_core');
    paint({}, game);
    const p = game.getSnapshot().protocol!;
    const strike = { type: 'brick_hit', x: 85, y: 123, hue: 3, crit: false, damage: 4, combo: 1 } as const;
    p.nodes[0]!.broken = true;
    r.handleEvent({ type: 'brick_destroy', x: 269, y: 123, hue: 5, kind: 'square', combo: 1 });
    p.strike = 2;
    paint({}, game);
    r.handleEvent(strike);
    r.handleEvent(strike, { strike: 0 });
    r.handleEvent(strike, { strike: 4 });
    expect(heard).toEqual([]);
    r.handleEvent(strike, { strike: 2 });
    r.handleEvent(strike, { strike: 2 });
    paint({ phase: 'FIRING' }, game);
    expect(heard).toEqual(['answer']);
    paint({ phase: 'MENU' }, game);
    r.handleEvent(strike, { strike: 1 });
    expect(heard).toEqual(['answer']);
  });
});
