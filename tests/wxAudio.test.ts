import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../src/game/types';
import { WxAudioPlayer } from '../src/minigame/wxAudio';

const hit: GameEvent = { type: 'brick_hit', hue: 1, combo: 1, x: 5, y: 10, crit: false, damage: 1 };
const destroy: GameEvent = { type: 'brick_destroy', hue: 1, combo: 1, x: 5, y: 10, kind: 'square' };
const bomb: GameEvent = { type: 'bomb_explode', x: 1, y: 2, radius: 20 };

function pcm(c: number, n: number, sr: number) {
  const samples = new Float32Array(n);
  return { length: n, sampleRate: sr, duration: n / sr,
    getChannelData: () => samples, copyToChannel: (v: Float32Array) => samples.set(v) };
}
function source() {
  return {
    buffer: null as ReturnType<typeof pcm> | null, loop: false, onended: null as null | (() => void),
    connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(),
  };
}
function fallback() {
  const events = { play: () => {}, pause: () => {}, canplay: () => {}, error: (_e?: unknown) => {} };
  const player = {
    src: '', paused: true, loop: false, volume: 1, events,
    onPlay: (f: () => void) => { events.play = f; },
    onPause: (f: () => void) => { events.pause = f; },
    onError: (f: (e?: unknown) => void) => { events.error = f; },
    onCanplay: (f: () => void) => { events.canplay = f; },
    play: vi.fn(() => { player.paused = false; events.play(); }),
    pause: vi.fn(() => { player.paused = true; events.pause(); }),
    stop: vi.fn(() => { player.paused = true; }),
  };
  return player;
}
function fixture(web = true, inner = true) {
  const players: ReturnType<typeof fallback>[] = [];
  const sources: ReturnType<typeof source>[] = [];
  const gains: { gain: { value: number } }[] = [];
  const ctx = {
    state: 'suspended', sampleRate: 44100, destination: {},
    createGain() {
      const g = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
      gains.push(g);
      return g;
    },
    createBuffer: vi.fn(pcm),
    createBufferSource: vi.fn(() => { const s = source(); sources.push(s); return s; }),
    resume: vi.fn(() => { ctx.state = 'running'; return Promise.resolve(); }),
    suspend: vi.fn(() => { ctx.state = 'suspended'; return Promise.resolve(); }),
  };
  const wx = {
    createWebAudioContext: web ? vi.fn(() => ctx) : undefined,
    createInnerAudioContext: inner ? vi.fn(() => { const p = fallback(); players.push(p); return p; }) : undefined,
    setInnerAudioOption: vi.fn(), vibrateShort: vi.fn(),
  };
  vi.stubGlobal('wx', wx);
  const player = new WxAudioPlayer();
  return { player, ctx, gains, wx, sources, players, loops: () => sources.filter(s => s.loop) };
}
const baked = () => vi.advanceTimersByTime(800);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Neon audio session', () => {
  it('prepares silently; a gesture starts exactly one original 28.8 s score', () => {
    const { player, wx, loops, ctx } = fixture();
    player.prepare(); player.prepare(); baked();
    player.setPaused(false);
    expect(player.musicState()).toBe('idle');
    expect(wx.createWebAudioContext).not.toHaveBeenCalled();
    expect(wx.createInnerAudioContext).not.toHaveBeenCalled();
    expect(wx.setInnerAudioOption).not.toHaveBeenCalled();
    expect(loops()).toHaveLength(0);
    player.unlock(); player.unlock(); player.unlock();
    expect(player.musicState()).toBe('playing');
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(wx.setInnerAudioOption).toHaveBeenCalledTimes(1);
    expect(loops()).toHaveLength(1);
    const b = loops()[0]!.buffer!;
    expect(b.duration).toBeCloseTo(28.8);
    expect(b.getChannelData()[2200]).toBeCloseTo(-0.148726046, 6);
    expect(b.getChannelData()[b.length - 1]).toBe(0);
  });

  it('splits the cold bake without dropping a voice at any chord boundary', () => {
    const { player, loops } = fixture();
    player.setMuted(true);
    player.prepare();
    expect(loops()).toHaveLength(0);
    player.setMuted(false);
    player.unlock();
    vi.advanceTimersByTime(150); // timer budget only; real render cost is measured separately
    expect(loops()).toHaveLength(1);
    const pcm = loops()[0]!.buffer!.getChannelData();
    // Sample all twelve chord attacks against the unchanged 22,050 Hz original.
    const expected = [
      -0.26485226, -0.04261573, -0.24487637, -0.14514168,
      -0.03084931, -0.26189521, -0.1256094, -0.28346249,
       0.10570393, -0.36452568,  0.25663403, -0.27688166,
    ];
    expected.forEach((sample, i) => {
      expect(pcm[Math.floor(22050 * (i * 2.4 + .335))]).toBeCloseTo(sample, 6);
    });
  });

  it('does not play, vibrate, or override either preference on cold mute, baking, or reactivation', () => {
    const { player, wx, sources, loops } = fixture();
    player.setMuted(true); player.setBgmMuted(true); player.prepare(); player.unlock();
    player.handleEvent(destroy); player.playUiClick(); baked();
    expect(player.musicState()).toBe('muted');
    expect(wx.setInnerAudioOption).not.toHaveBeenCalled();
    expect(wx.vibrateShort).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
    player.setMuted(false); player.unlock(); player.playLaunch();
    expect(player.musicState()).toBe('off');
    expect(sources[0]!.loop).toBe(false);
    player.setBgmMuted(false);
    expect(player.musicState()).toBe('starting');
    player.setBgmMuted(true); baked();
    expect(loops()).toHaveLength(0);
    player.setBgmMuted(false); baked();
    expect(player.musicState()).toBe('playing');
    const oldEnd = loops()[0]!.onended;
    player.setBgmMuted(true);
    player.setPaused(true); player.setPaused(false);
    player.setMuted(true); player.setMuted(false);
    oldEnd?.();
    expect(player.isBgmMuted()).toBe(true);
    expect(player.musicState()).toBe('off');
    expect(loops()).toHaveLength(1);
    player.handleEvent(hit);
    expect(sources.at(-1)!.buffer!.duration).toBeCloseTo(0.08);
  });

  it('blocks late resumes and retries a hanging host on a subsequent gesture', async () => {
    const { player, ctx, loops } = fixture();
    let resolve!: () => void;
    ctx.resume.mockImplementationOnce(() => new Promise<void>(ok => { resolve = ok; }));
    player.prepare(); baked(); player.unlock();
    expect(player.musicState()).toBe('starting');
    vi.advanceTimersByTime(1300);
    expect(player.musicState()).toBe('blocked');
    expect(loops()).toHaveLength(0);
    player.unlock();
    expect(player.musicState()).toBe('playing');
    player.setPaused(true); resolve(); await Promise.resolve();
    expect(player.musicState()).toBe('paused');
    player.setPaused(false);
    expect(player.musicState()).toBe('playing');
    expect(loops()).toHaveLength(1);
  });

  it('does not report playback after denial; recovers from interrupted and closed contexts', async () => {
    const { player, ctx, loops, players } = fixture();
    ctx.resume.mockRejectedValueOnce(Error('gesture required'));
    player.unlock(); await Promise.resolve();
    expect(player.musicState()).toBe('blocked');
    expect(loops()).toHaveLength(0);
    ctx.state = 'interrupted'; player.unlock(); baked();
    expect(player.musicState()).toBe('playing');
    ctx.state = 'closed'; player.unlock();
    expect(loops()[0]!.stop).toHaveBeenCalledTimes(1);
    expect(players.filter(p => p.loop && !p.paused)).toHaveLength(1);
  });

  it('hard mutes when suspend fails and does not replay action tails', async () => {
    const { player, ctx, sources, gains, wx } = fixture();
    player.unlock(); baked(); player.handleEvent(destroy); player.playLaunch();
    const sfx = sources.filter(s => !s.loop);
    ctx.suspend.mockRejectedValueOnce(Error('no suspend'));
    player.setPaused(true); await Promise.resolve(); baked();
    expect(gains[0]!.gain.value).toBe(0);
    expect(wx.vibrateShort).not.toHaveBeenCalled();
    for (const s of sfx) expect(s.stop).toHaveBeenCalledTimes(1);
    player.setPaused(false);
    expect(gains[0]!.gain.value).toBe(1);
    expect(sources).toHaveLength(sfx.length + 1);
  });

  it('rechecks a slow suspend which completes after the game has already resumed', async () => {
    const { player, ctx, loops } = fixture();
    player.unlock(); baked();
    ctx.suspend.mockImplementationOnce(async () => { await Promise.resolve(); ctx.state = 'suspended'; });
    player.setPaused(true); player.setPaused(false);
    await Promise.resolve(); await Promise.resolve();
    expect(player.musicState()).toBe('playing');
    expect(loops()).toHaveLength(1);
  });

  it('rebakes only when hardware forces a different sample rate', () => {
    const { player, ctx, loops } = fixture();
    ctx.createBuffer.mockImplementation((c, n) => pcm(c, n, ctx.sampleRate));
    player.prepare(); baked(); player.unlock(); baked();
    expect(loops()[0]!.buffer).toMatchObject({ sampleRate: 44100, length: 1270080 });
    expect(loops()[0]!.buffer!.duration).toBeCloseTo(28.8);
  });

  it('keeps WebAudio action sounds if only the large music buffer fails', () => {
    const { player, ctx, players, sources } = fixture();
    ctx.createBuffer.mockImplementation((c, n, sr) => {
      if (n > 100_000) throw Error('buffer too large');
      return pcm(c, n, sr);
    });
    player.unlock(); baked(); player.playLaunch();
    expect(players[0]).toMatchObject({ src: 'assets/audio/bgm.m4a', loop: true, paused: false });
    expect(sources).toHaveLength(1);
    expect(sources[0]!.buffer!.duration).toBeCloseTo(0.084);
    player.setMuted(true); expect(players[0]!.paused).toBe(true);
    player.setMuted(false); expect(players[0]!.paused).toBe(false);
    expect(player.musicState()).toBe('playing');
  });

  it('falls back to writing channel data if copyToChannel is a no-op', () => {
    const { ctx, player, loops } = fixture();
    ctx.createBuffer.mockImplementation((c, n, sr) => ({ ...pcm(c, n, sr), copyToChannel: () => {} }));
    player.unlock(); baked();
    expect(loops()[0]!.buffer!.getChannelData()[2200]).toBeCloseTo(-0.148726046, 6);
  });

  it('honors a single delayed native canplay after an ignored request but not after pause', () => {
    for (const pause of [true, false]) {
      const { wx, player } = fixture(false);
      const delayed = fallback();
      delayed.play.mockImplementationOnce(() => {});
      wx.createInnerAudioContext!.mockReturnValueOnce(delayed);
      player.unlock();
      expect(player.musicState()).toBe('starting');
      if (pause) player.setPaused(true);
      delayed.events.canplay(); delayed.events.canplay();
      expect(delayed.play).toHaveBeenCalledTimes(pause ? 1 : 2);
      expect(player.musicState()).toBe(pause ? 'paused' : 'playing');
    }
  });

  it('does not show a false positive on a device without audio or music decoding', () => {
    const { player } = fixture(false, false);
    player.prepare(); player.unlock(); player.handleEvent(hit); baked();
    expect(player.musicState()).toBe('unavailable');
    const low = fixture(true, false);
    low.ctx.createBuffer.mockImplementation(() => { throw Error('no buffer'); });
    low.player.unlock(); baked();
    expect(low.player.musicState()).toBe('unavailable');
    expect(() => low.player.handleEvent(hit)).not.toThrow();
  });

  it('starts native audio only on touch; late play callbacks honor both switches and pause', () => {
    const { player, players } = fixture(false);
    player.prepare(); baked();
    expect(players).toHaveLength(0);
    player.unlock(); player.unlock(); player.playLaunch();
    const [music, click] = players;
    expect(music!.play).toHaveBeenCalledTimes(1);
    expect(music!.loop).toBe(true);
    expect(click!.src).toMatch(/click/);
    player.setPaused(true); music!.events.play(); click!.events.play();
    expect(music!.paused).toBe(true); expect(click!.paused).toBe(true);
    player.setPaused(false);
    expect(player.musicState()).toBe('playing');
    player.setBgmMuted(true); music!.events.play();
    expect(music!.paused).toBe(true);
    player.handleEvent(hit);
    expect(players.at(-1)!.paused).toBe(false);
    player.setBgmMuted(false); music!.events.error(Error('host interrupted'));
    expect(player.musicState()).toBe('blocked');
    player.unlock();
    expect(player.musicState()).toBe('playing');
    expect(players.filter(p => p.loop)).toHaveLength(1);
  });
});

describe('Neon impact mix', () => {
  it('limits only the action bus; coalesces explosions and feedback on one physical hit', () => {
    const { player, wx, sources, gains } = fixture();
    player.unlock(); baked();
    for (let i = 0; i < 20; i++) {
      player.handleEvent(hit);
      player.handleEvent(destroy);
      player.handleEvent(bomb);
      player.handleEvent({ type: 'wave_clear', wave: 1 });
      player.handleEvent({ type: 'tier_victory', tier: 1, wave: 15, unlockedTier: 2 });
      player.handleEvent({ type: 'overdrive_impact', starterCore: 'thunder_core', x: 1, y: 1 });
    }
    expect(sources.filter(s => !s.loop)).toHaveLength(5);
    expect(gains[1]!.gain.value).toBe(0.42);
    expect(gains[2]!.gain.value * gains.slice(3).reduce((n, g) => n + g.gain.value, 0)).toBeCloseTo(0.65);
    vi.advanceTimersByTime(20);
    expect(wx.vibrateShort).toHaveBeenCalledTimes(1);
    expect(wx.vibrateShort).toHaveBeenCalledWith({ type: 'heavy' });
    vi.advanceTimersByTime(75); player.handleEvent(destroy);
    vi.advanceTimersByTime(20);
    expect(wx.vibrateShort).toHaveBeenCalledTimes(1);
    for (const src of sources.filter(s => !s.loop)) src.onended?.();
    expect(gains[2]!.gain.value).toBe(1);
    expect(gains[1]!.gain.value).toBe(0.42);
  });

  it('releases failed and orphaned voices instead of permanently silencing hits', () => {
    const { player, ctx, sources } = fixture(true, false);
    player.setBgmMuted(true); player.unlock();
    const failed = source();
    failed.start.mockImplementation(() => { throw Error('voice'); });
    ctx.createBufferSource.mockReturnValueOnce(failed);
    player.playLaunch();
    expect(failed.disconnect).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 50; i++) {
      player.handleEvent(hit);
      vi.advanceTimersByTime(70);
    }
    expect(sources).toHaveLength(50);
    expect(sources[0]!.disconnect).toHaveBeenCalledTimes(1);
    expect(player.musicState()).toBe('off');
  });
});

describe('Turn-end feedback', () => {
  it.each([
    { lost: 0, blocked: 0, ms: 190, native: 'sfx_pickup.wav' },
    { lost: 0, blocked: 1, ms: 160, native: 'sfx_hit_2.wav' },
    { lost: 1, blocked: 1, ms: 280, native: 'sfx_bomb.wav' },
  ])('plays one outcome for lost=$lost, blocked=$blocked even before a perk choice', ({ lost, blocked, ms, native }) => {
    for (const web of [true, false]) {
      const { player, sources, players } = fixture(web);
      player.setBgmMuted(true);
      player.unlock();
      if (blocked || lost) player.handleEvent({ type: 'core_damage', amount: lost + blocked, lost, blocked,
        shieldLeft: 0, maxShield: 2, reason: 'turn', source: 'tile' });
      player.handleEvent({ type: 'wave_clear', wave: 2 });
      player.handleEvent({ type: 'perk_prompt', choices: [] });
      if (web) {
        expect(sources).toHaveLength(1);
        expect(sources[0]!.buffer!.length).toBe(Math.floor(22050 * (ms / 1000)));
      } else {
        expect(players).toHaveLength(1);
        expect(players[0]!.play).toHaveBeenCalledTimes(1);
        expect(players[0]!.src).toBe('assets/audio/' + native);
      }
      player.setMuted(true);
      vi.advanceTimersByTime(300);
      player.handleEvent({ type: 'wave_clear', wave: 3 });
      expect(sources.length + players.length).toBe(1);
      if (!web) expect(players[0]!.play).toHaveBeenCalledTimes(1);
    }
  });

  it('leaves the real boss impact clear before the existing chord, never an extra voice', () => {
    const { player, ctx, sources, loops } = fixture();
    Object.assign(ctx, { currentTime: 9.75 });
    player.prepare(); baked(); player.unlock();
    player.handleEvent({ ...destroy, kind: 'boss_core' });
    vi.advanceTimersByTime(67);
    player.handleEvent({ type: 'wave_clear', wave: 15 });
    player.handleEvent({ type: 'tier_victory', tier: 1, wave: 15, unlockedTier: 2 });
    expect(loops()).toHaveLength(1);
    const notes = sources.filter(s => !s.loop);
    expect(notes.map(s => s.buffer!.length)).toEqual([0.14, 0.42].map(t => Math.floor(22050 * t)));
    expect(notes[0]!.start).toHaveBeenCalledWith(0);
    expect(notes[1]!.start).toHaveBeenCalledWith(9.845);
    // The scheduled note belongs to the current audio graph, not a JS timer.
    player.setMuted(true);
    expect(notes[1]!.stop).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(250);
    expect(sources).toHaveLength(3);
  });

  it.each(['ordinary', 'shield', 'late', 'new shot', 'lost', 'legacy clock'])(
    'keeps the old ending with no deferred chord on %s', reason => {
      const { player, ctx, sources } = fixture();
      if (reason !== 'legacy clock') Object.assign(ctx, { currentTime: 6 });
      player.setBgmMuted(true); player.unlock();
      if (reason === 'shield') player.handleEvent({ type: 'shield_break', x: 3, y: 4, fullBreak: true });
      else if (reason !== 'ordinary') player.handleEvent({ ...destroy, kind: 'boss_core' });
      if (reason === 'shield') expect(sources.map(s => s.buffer!.length)).toEqual([Math.floor(22050 * .16)]);
      if (reason === 'new shot') player.playLaunch();
      if (reason === 'lost') player.handleEvent({ type: 'core_damage', amount: 1, lost: 1, blocked: 0,
        shieldLeft: 0, maxShield: 2, reason: 'turn', source: 'tile' });
      vi.advanceTimersByTime(reason === 'late' ? 150 : 30);
      const count = sources.length;
      if (reason !== 'shield') player.handleEvent({ type: 'wave_clear', wave: 5 });
      expect(sources.length - count).toBe(reason === 'shield' || reason === 'lost' ? 0 : 1);
      for (const voice of sources) expect(voice.start).toHaveBeenCalledWith(0);
    });

  it('does not carry a boss hit across shots or double a true clear and victory', () => {
    const { player, sources } = fixture();
    player.setBgmMuted(true);
    player.unlock();
    player.handleEvent({ type: 'core_damage', amount: 1, lost: 1, blocked: 0,
      shieldLeft: 0, maxShield: 2, reason: 'turn', source: 'tile' });
    vi.advanceTimersByTime(300);
    player.playLaunch();
    vi.advanceTimersByTime(300);
    player.handleEvent({ type: 'wave_clear', wave: 15 });
    player.handleEvent({ type: 'tier_victory', tier: 1, wave: 15, unlockedTier: 2 });
    expect(sources.map(s => s.buffer!.length)).toEqual([0.28, 0.084, 0.42].map(t => Math.floor(22050 * t)));
  });
});

describe('Protocol seal responses', () => {
  it.each(['snap', 'catch', 'answer'] as const)('keeps %s readable, muted and native-safe', cue => {
    for (const web of [true, false]) {
      const { player, sources, players } = fixture(web);
      player.setBgmMuted(true);
      player.unlock();
      player.playSealCue(cue);
      player.handleEvent(destroy);
      player.handleEvent(hit);
      player.playSealCue(cue);
      if (web) {
        expect(sources).toHaveLength(1);
        expect(sources[0]!.buffer!.length).toBe(Math.floor(22050 * (cue === 'snap' ? .238 : .202)));
      } else {
        expect(players).toHaveLength(1);
        expect(players[0]!.play).toHaveBeenCalledTimes(1);
      }
      vi.advanceTimersByTime(320);
      player.setPaused(true);
      player.playSealCue(cue);
      player.setMuted(true);
      player.setPaused(false);
      player.playSealCue(cue);
      expect(sources.length + players.length).toBe(1);
      if (!web) expect(players[0]!.play).toHaveBeenCalledTimes(1);
    }
  });
});
