import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { MAX_ECHO_STEPS, observeVolleyBoss } from '../src/game/lastVolley';
import { PRESETS } from '../src/game/protocol';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(capture = true, denied = false) {
  let state = 347881;
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 16, 1));
  const rng = vi.spyOn(Math, 'random').mockImplementation(() => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  });
  const data = new Map<string, string>();
  let writes = 0, reads = 0;
  const check = () => { if (denied) throw new Error('no storage'); };
  vi.stubGlobal('localStorage', {
    getItem(k: string) { reads++; check(); return data.get(k) ?? null; },
    setItem(k: string, v: string) { writes++; check(); data.set(k, v); },
    removeItem(k: string) { writes++; check(); data.delete(k); },
  });
  const events: string[] = [];
  const e = new GameEngine(ev => events.push(ev.type));
  if (capture) e.enableLastVolley();
  e.startGame('roguelite', { promptStarter: true });
  e.bindRun('test-run');
  e.selectStarterCore('phantom_core');
  const changes = () => JSON.stringify({
    draws: rng.mock.calls.length, reads, writes, data: [...data], events,
    report: e.getSnapshot(), layout: e.board.tiles, profile: e.getMetaState(),
  });
  return { e, changes };
}

function fire(e: GameEngine, x = 170, y = 215) {
  e.updateAim(x, y);
  expect(e.launchAim()).toBe(true);
}

function finish(e: GameEngine, quick = false) {
  if (quick) e.quickFinishVolley();
  for (let i = 0; i < 3200 && e.getSnapshot().phase === 'FIRING'; i++) {
    e.update(i % 2 ? 1 / 25 : 1 / 60);
  }
  expect(e.getSnapshot().phase).not.toBe('FIRING');
}

describe('settled crisis: try another angle', () => {
  it('compares only a tracked core’s net HP, not shields, pickups, or missing tiles', () => {
    const { e } = setup();
    const boss = { ...e.board.tiles[0], kind: 'boss_core' as const, hp: 240, maxHp: 250, shieldHp: 1 };
    const bank = [boss];
    expect(observeVolleyBoss([])).toBeUndefined();
    expect(observeVolleyBoss([boss, { ...boss, id: boss.id + 1 }])).toBeUndefined();
    expect(observeVolleyBoss([boss, { ...boss, kind: 'add_ball', id: boss.id + 1 }])).toBeUndefined();
    const read = observeVolleyBoss(bank)!;
    boss.shieldHp = 0;
    expect(read(bank)?.delta).toBe(0);
    boss.hp -= 105;
    boss.hp += 25; // W10 phase shift is an in-shot heal.
    expect(read(bank)).toEqual({ id: boss.id, start: 240, delta: -80 });
    expect(read([{ ...boss }])).toBeUndefined();
    expect(read([])).toBeUndefined();
    boss.hp = 0;
    expect(read(bank)).toBeUndefined();
    expect(read([])?.delta).toBe(-240);
  });
  it.each(['normal', 'fast', 'quick', 'both', 'denied'])('preserves physical timing and isolates a %s shot', timing => {
    const { e, changes } = setup(true, timing === 'denied');
    if (timing === 'fast' || timing === 'both') e.toggleFastForward();
    const original = e.getSnapshot(), layout = JSON.stringify(e.board.tiles);
    fire(e);
    expect(e.tryLastVolley()).toBeNull();
    finish(e, timing === 'quick' || timing === 'both');
    expect(e.tryLastVolley()).toBeNull();
    expect(e.settleCurrentRun()).toBe(true);
    const settled = changes();
    const attempts = [170, 361, 170].map((x, index) => {
      const events: string[] = [];
      const trial = e.tryLastVolley(ev => events.push(ev.type))!;
      expect(trial.getSnapshot()).toMatchObject({
        wave: original.wave, launchX: original.launchX, totalBalls: original.totalBalls,
        starterCore: original.starterCore, perks: original.perks,
      });
      expect(JSON.stringify(trial.board.tiles)).toBe(layout);
      expect(trial.saveCheckpoint()).toBeNull();
      expect(trial.settleCurrentRun()).toBe(false);
      fire(trial, x);
      finish(trial, index > 0);
      expect(trial.getSnapshot().phase).toBe('GAME_OVER');
      expect(trial.canTryLastVolley).toBe(false);
      expect(events).not.toContain('game_over');
      expect(changes()).toBe(settled);
      return trial.volleyComparison!;
    });
    for (const i of [0, 2]) expect(attempts[i].current).toEqual(attempts[i].before);
    expect(attempts[1].before).toEqual(attempts[0].before);
    if (timing === 'normal') expect(attempts[1].current).not.toEqual(attempts[0].before);
    e.returnToMenu();
    expect(e.canTryLastVolley).toBe(false);
  });

  it('uses the recorded laser cooldown, not the playback device frame rate', () => {
    const { e } = setup();
    const seed = e.board.tiles[0];
    e.board.tiles = [
      { ...seed, id: 1, kind: 'laser_v', col: 4, row: 6, hp: 1, hitFlash: 0, widthCells: 1, heightCells: 1 },
      { ...seed, id: 2, kind: 'square', col: 4, row: 2, hp: 500, maxHp: 500, widthCells: 1, heightCells: 1 },
    ];
    fire(e, 223, 353);
    finish(e, true);
    e.settleCurrentRun();
    const fork = e.tryLastVolley()!;
    fire(fork, 223, 353);
    finish(fork);
    const marks = fork.volleyComparison!;
    expect(marks.current).toEqual(marks.before);
    expect(marks.current.combo).toBeGreaterThan(0);
  });

  it('never turns a checkpoint into an unearned attempt', () => {
    const { e } = setup();
    fire(e);
    finish(e);
    const checkpoint = e.saveCheckpoint()!;
    expect(checkpoint).not.toMatch(/clip|frameTimes|rolls":\[/);
    const next = new GameEngine();
    next.enableLastVolley();
    expect(next.restoreCheckpoint(checkpoint)).toBe(true);
    expect(next.tryLastVolley()).toBeNull();
    next.settleCurrentRun();
    expect(next.tryLastVolley()).toBeNull();
  });

  it.each(['off', 'recall', 'interrupted', 'overflow'])('keeps the six-wave fallback when %s', reason => {
    const { e } = setup(reason !== 'off');
    fire(e);
    if (reason === 'overflow') {
      for (let k = 0; k <= MAX_ECHO_STEPS; k++) e.update(0);
    }
    if (reason === 'recall') e.recallBalls();
    if (reason !== 'interrupted') finish(e, true);
    e.settleCurrentRun();
    expect(e.canTryLastVolley).toBe(false);
    expect(e.tryLastVolley()).toBeNull();
  });

  it.each(['zen', 'protocol'])('does not borrow a crisis for %s', other => {
    const { e } = setup();
    fire(e); finish(e); e.settleCurrentRun();
    expect(e.canTryLastVolley).toBe(true);
    if (other === 'protocol') {
      e.unlockProtocol();
      expect(e.startProtocol({ ...PRESETS[0].config, seed: 42 })).toBe(true);
      e.selectStarterCore('fusion_core');
    } else e.startGame('zen');
    e.bindRun('another');
    fire(e); finish(e, true); e.settleCurrentRun();
    expect(e.tryLastVolley()).toBeNull();
  });
});
