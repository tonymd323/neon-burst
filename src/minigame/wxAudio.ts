import type { GameEvent } from '../game/types';
import { getWx, type WxInnerAudioContext } from './wxShim';

type BufferId =
  | 'bgm'
  | 'click'
  | 'hit1'
  | 'hit2'
  | 'hit3'
  | 'destroy'
  | 'bomb'
  | 'laser'
  | 'pickup'
  | 'overdrive';

type FallbackSlotKey = 'click' | 'hit1' | 'hit2' | 'hit3' | 'destroy' | 'special';

const BGM_SRC = 'assets/audio/bgm.m4a';
const SFX_SRCS: Record<Exclude<BufferId, 'bgm'>, string> = {
  click: 'assets/audio/sfx_click.wav',
  hit1: 'assets/audio/sfx_hit_1.wav',
  hit2: 'assets/audio/sfx_hit_2.wav',
  hit3: 'assets/audio/sfx_hit_3.wav',
  destroy: 'assets/audio/sfx_destroy.wav',
  bomb: 'assets/audio/sfx_bomb.wav',
  laser: 'assets/audio/sfx_laser.wav',
  pickup: 'assets/audio/sfx_pickup.wav',
  overdrive: 'assets/audio/sfx_overdrive.wav',
};

const MAX_ACTIVE_VOICES = 16;

function vibrateShort(type: 'light' | 'medium' | 'heavy'): void {
  try {
    getWx()?.vibrateShort?.({ type });
  } catch {
    // Ignore unsupported vibration errors
  }
}

function triWave(phase: number): number {
  const p = phase - Math.floor(phase);
  return 4 * Math.abs(p - 0.5) - 1;
}

function sawWave(phase: number): number {
  const p = phase - Math.floor(phase);
  return 2 * p - 1;
}

function addSweptNote(
  buf: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec: number,
  f0: number,
  f1: number,
  wave: 'sine' | 'triangle' | 'sawtooth',
  peakGain: number,
  attackSec = 0.006,
): void {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const len = Math.max(1, Math.floor(durSec * sampleRate));
  const atk = Math.max(1, Math.floor(Math.min(attackSec, durSec * 0.25) * sampleRate));
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx >= buf.length) break;
    const t = i / len;
    const freq = f0 === f1 ? f0 : f0 * Math.pow(f1 / f0, t);
    phase += freq / sampleRate;
    const env = i < atk ? i / atk : Math.pow(1 - (i - atk) / Math.max(1, len - atk), 1.5);
    const sample =
      wave === 'triangle'
        ? triWave(phase)
        : wave === 'sawtooth'
          ? sawWave(phase)
          : Math.sin(phase * Math.PI * 2);
    buf[idx] = (buf[idx] ?? 0) + sample * env * peakGain;
  }
}

function normalizeBuffer(buf: Float32Array, targetPeak: number): Float32Array {
  let maxAbs = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]!);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 1e-6) {
    const scale = targetPeak / maxAbs;
    for (let i = 0; i < buf.length; i++) {
      buf[i] = buf[i]! * scale;
    }
  }
  return buf;
}

function createNoiseGen(): () => number {
  let seed = 1337;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
}

const BGM_SYNTH_SR = 22050;
const BGM_PROGRESSION = [
  // Section A: warm & grounded
  { chord: [220.0, 261.63, 329.63, 392.0], bass: 110.0 },   // Am7
  { chord: [174.61, 220.0, 261.63, 329.63], bass: 87.31 },  // Fmaj7
  { chord: [196.0, 246.94, 293.66, 392.0], bass: 98.0 },    // G6
  { chord: [261.63, 329.63, 392.0, 493.88], bass: 130.81 }, // Cmaj7
  // Section B: brighter lift
  { chord: [146.83, 220.0, 261.63, 329.63], bass: 73.42 },  // Dm9
  { chord: [196.0, 246.94, 329.63, 392.0], bass: 98.0 },    // G13
  { chord: [261.63, 329.63, 392.0, 440.0], bass: 130.81 },  // C6
  { chord: [220.0, 261.63, 329.63, 440.0], bass: 110.0 },   // Am
  // Section C: ambient floating breakdown (rest for the ears)
  { chord: [174.61, 220.0, 261.63, 392.0], bass: 87.31 },   // Fmaj9
  { chord: [196.0, 246.94, 293.66, 329.63], bass: 98.0 },   // G6
  { chord: [164.81, 246.94, 293.66, 392.0], bass: 82.41 },  // Em7
  { chord: [196.0, 246.94, 293.66, 392.0], bass: 98.0 },    // G
] as const;
const MELODY_A: readonly number[] = [2, -1, 3, -1, 1, 2, -1, -1];
const MELODY_B: readonly number[] = [3, -1, 2, 3, -1, 1, 2, -1];
const MELODY_C: readonly number[] = [3, -1, -1, -1, 2, -1, -1, -1];

function synthesizeBgmChunk(
  buf: Float32Array,
  sr: number,
  startStep: number,
  endStep: number,
  rand: () => number,
): void {
  const stepDur = 0.3; // 100 BPM eighth-note
  for (let s = startStep; s < endStep; s++) {
    const bar = Math.floor(s / 8);
    const beatStep = s % 8;
    const section = Math.floor(bar / 4);
    const { chord, bass } = BGM_PROGRESSION[bar]!;
    const tStart = s * stepDur;

    if (beatStep === 0) {
      const padVol = section === 2 ? 0.16 : 0.13;
      addSweptNote(buf, sr, tStart, 2.38, chord[0]!, chord[0]!, 'sine', padVol, 0.22);
      addSweptNote(buf, sr, tStart, 2.38, chord[1]!, chord[1]!, 'sine', padVol * 0.8, 0.24);
      addSweptNote(buf, sr, tStart, 2.38, chord[2]!, chord[2]!, 'sine', padVol * 0.72, 0.26);
      addSweptNote(buf, sr, tStart, 2.38, chord[3]!, chord[3]!, 'sine', padVol * 0.55, 0.28);
    }

    const pat = section === 0 ? MELODY_A : section === 1 ? MELODY_B : MELODY_C;
    const noteIdx = pat[beatStep]!;
    if (noteIdx >= 0) {
      const freq = chord[noteIdx]! * (section === 1 && beatStep === 3 ? 2 : 1);
      const dur = section === 2 ? 0.85 : 0.42;
      const vol = section === 2 ? 0.14 : section === 1 ? 0.19 : 0.16;
      addSweptNote(buf, sr, tStart, dur, freq, freq, 'sine', vol, 0.018);
      addSweptNote(buf, sr, tStart, dur * 0.6, freq * 2, freq * 2, 'sine', vol * 0.18, 0.012);
    }

    if ((section < 2 && beatStep % 4 === 0) || (section === 2 && beatStep === 0)) {
      const bassDur = section === 2 ? 2.2 : 1.05;
      addSweptNote(buf, sr, tStart, bassDur, bass, bass, 'sine', 0.19, 0.03);
      addSweptNote(buf, sr, tStart, bassDur * 0.8, bass * 2, bass * 2, 'sine', 0.12, 0.03);
    }

    if (section < 2) {
      if (beatStep === 0 || (section === 1 && beatStep === 4)) {
        addSweptNote(buf, sr, tStart, 0.13, 135, 52, 'sine', 0.21, 0.005);
      }
      if (section === 1 && beatStep % 2 === 1) {
        const hatStart = Math.floor(tStart * sr);
        const hatLen = Math.floor(0.045 * sr);
        let lp = 0;
        let prev = 0;
        for (let i = 0; i < hatLen; i++) {
          const idx = hatStart + i;
          if (idx >= buf.length) break;
          const n = rand();
          const hp = n - prev * 0.78;
          prev = n;
          lp = lp * 0.55 + hp * 0.45;
          const env = Math.pow(1 - i / hatLen, 2.8);
          buf[idx] = (buf[idx] ?? 0) + lp * env * 0.035;
        }
      }
    }
  }
}

function finalizeBgmPcm(buf: Float32Array, sr: number): Float32Array {
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]! * 1.05;
    // Fast soft-clip approximation avoiding 600k+ Math.tanh calls on iOS JSC
    buf[i] = x / (1 + Math.abs(x) * 0.65);
  }

  const seam = Math.min(buf.length >> 1, Math.floor(0.04 * sr));
  for (let i = 0; i < seam; i++) {
    const k = i / seam;
    buf[i] = buf[i]! * k;
    buf[buf.length - 1 - i] = buf[buf.length - 1 - i]! * k;
  }
  return normalizeBuffer(buf, 0.65);
}

function synthesizeSfxPcm(id: Exclude<BufferId, 'bgm'>, sr: number): Float32Array {
  switch (id) {
    case 'click': {
      const buf = new Float32Array(Math.floor(sr * 0.05));
      addSweptNote(buf, sr, 0, 0.048, 760, 1120, 'triangle', 0.85);
      return normalizeBuffer(buf, 0.88);
    }
    case 'hit1':
    case 'hit2':
    case 'hit3': {
      const freq = id === 'hit1' ? 523.25 : id === 'hit2' ? 659.25 : 880.0;
      const buf = new Float32Array(Math.floor(sr * 0.08));
      addSweptNote(buf, sr, 0, 0.078, freq, freq * 1.01, 'triangle', 0.72);
      addSweptNote(buf, sr, 0, 0.072, freq * 2, freq * 2, 'sine', 0.28);
      addSweptNote(buf, sr, 0, 0.06, freq * 3, freq * 3, 'sine', 0.16);
      return normalizeBuffer(buf, 0.88);
    }
    case 'destroy': {
      const buf = new Float32Array(Math.floor(sr * 0.14));
      addSweptNote(buf, sr, 0, 0.12, 587.33, 620, 'triangle', 0.65);
      addSweptNote(buf, sr, 0.012, 0.12, 880.0, 880.0, 'sine', 0.48);
      addSweptNote(buf, sr, 0.025, 0.11, 1174.66, 1174.66, 'sine', 0.42);
      return normalizeBuffer(buf, 0.9);
    }
    case 'bomb': {
      const rand = createNoiseGen();
      const buf = new Float32Array(Math.floor(sr * 0.28));
      addSweptNote(buf, sr, 0, 0.27, 130, 32, 'sine', 0.72);
      addSweptNote(buf, sr, 0, 0.22, 220, 70, 'sine', 0.6);
      let lp = 0;
      let bp = 0;
      for (let i = 0; i < buf.length; i++) {
        const n = rand();
        const t = i / buf.length;
        const alpha = 0.25 - 0.18 * t;
        lp += alpha * (n - lp);
        bp += 0.55 * (lp - bp);
        const env = Math.pow(1 - t, 1.8);
        buf[i] = (buf[i] ?? 0) + (lp - bp * 0.4) * env * 0.72;
      }
      return normalizeBuffer(buf, 0.92);
    }
    case 'laser': {
      const buf = new Float32Array(Math.floor(sr * 0.15));
      addSweptNote(buf, sr, 0, 0.145, 1100, 240, 'sawtooth', 0.58);
      addSweptNote(buf, sr, 0, 0.14, 1100, 240, 'sine', 0.46);
      return normalizeBuffer(buf, 0.88);
    }
    case 'pickup': {
      const buf = new Float32Array(Math.floor(sr * 0.16));
      addSweptNote(buf, sr, 0, 0.085, 659.25, 659.25, 'sine', 0.68);
      addSweptNote(buf, sr, 0.055, 0.1, 880.0, 885.0, 'triangle', 0.78);
      return normalizeBuffer(buf, 0.88);
    }
    case 'overdrive': {
      const buf = new Float32Array(Math.floor(sr * 0.42));
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        const start = i * 0.045;
        const f = notes[i]!;
        addSweptNote(buf, sr, start, 0.36 - start * 0.5, f, f * 1.005, 'triangle', 0.52);
        addSweptNote(buf, sr, start + 0.01, 0.32 - start * 0.5, f * 2, f * 2, 'sine', 0.26);
      }
      return normalizeBuffer(buf, 0.9);
    }
  }
}

function formatErr(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (err && typeof err === 'object' && 'errMsg' in err) {
    const code = 'errCode' in err ? `(${String((err as { errCode?: unknown }).errCode)}) ` : '';
    return `${code}${String((err as { errMsg?: unknown }).errMsg)}`;
  }
  return String(err ?? 'Unknown audio error');
}

/**
 * Dual-path WeChat Minigame audio engine:
 * 1) Primary: `wx.createWebAudioContext()` + pure in-memory PCM `AudioBuffer` + `AudioBufferSourceNode`
 *    (zero oscillator/ramp quirks, zero external file decoding).
 * 2) Fallback: `wx.createInnerAudioContext()` with proper `onCanplay` / `onPlay` state tracking.
 */
export class WxAudioPlayer {
  muted: boolean;
  private bgmMuted = false;

  private paused = false;
  private mode: 'uninit' | 'webaudio' | 'inner' | 'failed' = 'uninit';
  private lastError = '';

  // Primary WebAudio state
  private webCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private buffers = new Map<BufferId, AudioBuffer>();
  private bgmBaking = false;
  private activeVoices = 0;
  private resumingWeb = false;

  // Fallback InnerAudioContext state
  private innerBgm: WxInnerAudioContext | null = null;
  private innerBgmReady = false;
  private innerBgmPlaying = false;
  private innerSfx: Partial<Record<FallbackSlotKey, WxInnerAudioContext | null>> = {};
  private innerSpecialSrc: string = SFX_SRCS.overdrive;

  private lastChannelMs: Record<'click' | 'hit' | 'destroy' | 'special' | 'ultimate', number> = {
    click: -Infinity,
    hit: -Infinity,
    destroy: -Infinity,
    special: -Infinity,
    ultimate: -Infinity,
  };

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  getLastError(): string {
    return this.lastError;
  }

  private recordError(prefix: string, err: unknown): void {
    const msg = `${prefix}: ${formatErr(err)}`;
    if (!this.lastError) this.lastError = msg;
    console.warn('[wxAudio]', msg);
  }

  private setAudioOptions(): void {
    try {
      getWx()?.setInnerAudioOption?.({
        obeyMuteSwitch: false,
        mixWithOther: false,
      });
    } catch {
      // Ignore on unsupported base libraries
    }
  }

  private writePcmToBuffer(ctx: AudioContext, samples: Float32Array, sr: number): AudioBuffer {
    const ab = ctx.createBuffer(1, samples.length, sr);
    if (typeof ab.copyToChannel === 'function') {
      ab.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    } else {
      ab.getChannelData(0).set(samples);
    }
    return ab;
  }

  private resolveSynthSampleRate(ctx: AudioContext): number {
    try {
      const probe = ctx.createBuffer(1, 1, BGM_SYNTH_SR);
      if (probe && probe.length === 1) return BGM_SYNTH_SR;
    } catch {
      // Fallback to native context sampleRate if custom rate is rejected
    }
    return ctx.sampleRate || 44100;
  }

  private getOrBakeSfx(id: Exclude<BufferId, 'bgm'>): AudioBuffer | null {
    const existing = this.buffers.get(id);
    if (existing) return existing;
    const ctx = this.webCtx;
    if (!ctx) return null;
    try {
      const sr = this.resolveSynthSampleRate(ctx);
      const ab = this.writePcmToBuffer(ctx, synthesizeSfxPcm(id, sr), sr);
      this.buffers.set(id, ab);
      return ab;
    } catch (err) {
      this.recordError(`WebAudio bake(${id})`, err);
      return null;
    }
  }

  private scheduleBgmBake(): void {
    if (this.bgmBaking || this.buffers.has('bgm') || !this.webCtx) return;
    const ctx = this.webCtx;
    this.bgmBaking = true;
    const sr = this.resolveSynthSampleRate(ctx);
    const totalSteps = 96; // 12 bars x 8 steps = 28.8s
    const chunkSteps = 16; // 2 bars per tick to avoid blocking any frame
    const buf = new Float32Array(Math.floor(sr * totalSteps * 0.3));
    const rand = createNoiseGen();
    let step = 0;

    const tick = (): void => {
      if (this.webCtx !== ctx || this.mode !== 'webaudio') {
        this.bgmBaking = false;
        return;
      }
      try {
        if (step < totalSteps) {
          const next = Math.min(totalSteps, step + chunkSteps);
          synthesizeBgmChunk(buf, sr, step, next, rand);
          step = next;
          setTimeout(tick, 16);
          return;
        }
        finalizeBgmPcm(buf, sr);
        this.buffers.set('bgm', this.writePcmToBuffer(ctx, buf, sr));
        this.bgmBaking = false;
        if (!this.muted && !this.bgmMuted && !this.paused && !this.bgmSource) {
          this.startWebBgm();
        }
      } catch (err) {
        this.bgmBaking = false;
        this.recordError('WebAudio BGM bake', err);
      }
    };
    setTimeout(tick, 24);
  }

  private initWebAudio(): boolean {
    const wx = getWx();
    if (!wx || typeof wx.createWebAudioContext !== 'function') return false;
    try {
      const ctx = wx.createWebAudioContext();
      if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
        return false;
      }
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : 1.0;
      masterGain.connect(ctx.destination);

      const bgmGain = ctx.createGain();
      bgmGain.gain.value = this.bgmMuted ? 0 : 0.42;
      bgmGain.connect(masterGain);

      this.webCtx = ctx;
      this.masterGain = masterGain;
      this.bgmGain = bgmGain;
      this.mode = 'webaudio';
      if (!this.muted && !this.bgmMuted) {
        this.scheduleBgmBake();
      }
      return true;
    } catch (err) {
      this.webCtx = null;
      this.masterGain = null;
      this.bgmGain = null;
      this.buffers.clear();
      this.bgmBaking = false;
      this.recordError('WebAudio init failed', err);
      return false;
    }
  }

  private createFallbackSlot(src: string, volume: number, loop = false): WxInnerAudioContext | null {
    const wx = getWx();
    if (!wx || typeof wx.createInnerAudioContext !== 'function') return null;
    let ctx: WxInnerAudioContext | null = null;
    if (!loop) {
      try {
        ctx = wx.createInnerAudioContext({ useWebAudioImplement: true });
      } catch {
        ctx = null;
      }
    }
    if (!ctx) {
      try {
        ctx = wx.createInnerAudioContext();
      } catch (err) {
        this.recordError('createInnerAudioContext failed', err);
        return null;
      }
    }
    ctx.autoplay = false;
    ctx.loop = loop;
    ctx.volume = volume;
    ctx.obeyMuteSwitch = false;
    ctx.onError?.((err) => {
      this.recordError(`InnerAudio(${src})`, err);
    });
    ctx.src = src;
    return ctx;
  }

  private initFallbackInnerAudio(): boolean {
    const wx = getWx();
    if (!wx || typeof wx.createInnerAudioContext !== 'function') return false;
    const bgm = this.createFallbackSlot(BGM_SRC, 0.45, true);
    if (!bgm) return false;

    bgm.onCanplay?.(() => {
      this.innerBgmReady = true;
      if (!this.muted && !this.bgmMuted && !this.paused && !this.innerBgmPlaying) {
        try {
          bgm.play();
        } catch (err) {
          this.recordError('InnerAudio BGM canplay', err);
        }
      }
    });
    bgm.onPlay?.(() => {
      this.innerBgmPlaying = true;
    });
    bgm.onPause?.(() => {
      this.innerBgmPlaying = false;
    });
    bgm.onStop?.(() => {
      this.innerBgmPlaying = false;
    });

    this.innerBgm = bgm;
    this.innerSfx.click = this.createFallbackSlot(SFX_SRCS.click, 0.9);
    this.innerSfx.hit1 = this.createFallbackSlot(SFX_SRCS.hit1, 0.85);
    this.innerSfx.hit2 = this.createFallbackSlot(SFX_SRCS.hit2, 0.85);
    this.innerSfx.hit3 = this.createFallbackSlot(SFX_SRCS.hit3, 0.88);
    this.innerSfx.destroy = this.createFallbackSlot(SFX_SRCS.destroy, 0.92);
    this.innerSfx.special = this.createFallbackSlot(this.innerSpecialSrc, 1.0);
    this.mode = 'inner';
    // Fallback succeeded so clear any WebAudio-only fallback notice.
    this.lastError = '';
    return true;
  }

  private startWebBgm(): void {
    if (this.muted || this.bgmMuted || this.paused || !this.webCtx || !this.bgmGain || this.bgmSource) return;
    const bgmBuf = this.buffers.get('bgm');
    if (!bgmBuf) {
      this.scheduleBgmBake();
      return;
    }
    try {
      const src = this.webCtx.createBufferSource();
      src.buffer = bgmBuf;
      src.loop = true;
      src.connect(this.bgmGain);
      src.onended = () => {
        if (this.bgmSource === src) {
          this.bgmSource = null;
          if (!this.muted && !this.paused && this.mode === 'webaudio') {
            this.startWebBgm();
          }
        }
      };
      src.start(0);
      this.bgmSource = src;
    } catch (err) {
      this.recordError('WebAudio BGM start', err);
    }
  }

  private ensureWebRunningAndBgm(): void {
    const ctx = this.webCtx;
    if (!ctx) return;

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      if (!this.resumingWeb) {
        this.resumingWeb = true;
        try {
          const p = ctx.resume();
          if (p && typeof (p as Promise<void>).then === 'function') {
            void (p as Promise<void>)
              .then(() => {
                this.resumingWeb = false;
                if (!this.muted && !this.paused && !this.bgmSource) {
                  this.startWebBgm();
                }
              })
              .catch((err) => {
                this.resumingWeb = false;
                this.recordError('WebAudio resume', err);
              });
          } else {
            this.resumingWeb = false;
            if (!this.muted && !this.paused && !this.bgmSource) {
              this.startWebBgm();
            }
          }
        } catch (err) {
          this.resumingWeb = false;
          this.recordError('WebAudio resume', err);
        }
      }
      return;
    }

    if (!this.muted && !this.paused && !this.bgmSource) {
      this.startWebBgm();
    }
  }

  /** Unlocks audio inside a user gesture (safe to call on every touch). */
  unlock(): void {
    this.setAudioOptions();

    if (this.mode === 'uninit') {
      if (!this.initWebAudio() && !this.initFallbackInnerAudio()) {
        this.mode = 'failed';
        return;
      }
    }

    if (this.mode === 'webaudio') {
      if (this.masterGain) {
        this.masterGain.gain.value = this.muted ? 0 : 1.0;
      }
      if (!this.muted && !this.paused) {
        this.ensureWebRunningAndBgm();
      }
    } else if (this.mode === 'inner') {
      if (!this.muted && !this.bgmMuted && !this.paused && this.innerBgm && !this.innerBgmPlaying) {
        try {
          this.innerBgm.play();
        } catch (err) {
          if (this.innerBgmReady) this.recordError('InnerAudio BGM play', err);
        }
      }
    }
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    if (this.bgmGain) {
      this.bgmGain.gain.value = muted ? 0 : 0.42;
    }
    if (muted) {
      if (this.bgmSource) {
        try { this.bgmSource.stop(); } catch { /* ignore */ }
        this.bgmSource = null;
      }
      if (this.innerBgm) {
        try { this.innerBgm.pause(); } catch { /* ignore */ }
      }
    } else if (!this.muted && !this.paused) {
      if (this.mode === 'webaudio') this.startWebBgm();
      else if (this.mode === 'inner' && this.innerBgm && this.innerBgmReady) {
        try { this.innerBgm.play(); } catch { /* ignore */ }
      }
    }
  }

  isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.mode === 'webaudio') {
      if (this.masterGain) {
        this.masterGain.gain.value = muted ? 0 : 1.0;
      }
      if (!muted && !this.paused) {
        this.ensureWebRunningAndBgm();
      }
      return;
    }
    if (this.mode === 'inner') {
      if (muted) {
        try {
          this.innerBgm?.pause();
          this.innerBgmPlaying = false;
          for (const slot of Object.values(this.innerSfx)) {
            slot?.stop();
          }
        } catch {
          // Ignore stop failure
        }
      } else if (!this.bgmMuted && !this.paused && this.innerBgm && !this.innerBgmPlaying) {
        try {
          this.innerBgm.play();
        } catch {
          // Wait for touch unlock
        }
      }
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.mode === 'webaudio') {
      if (!this.webCtx) return;
      if (paused) {
        try {
          const p = this.webCtx.suspend?.();
          if (p && typeof (p as Promise<void>).catch === 'function') {
            void (p as Promise<void>).catch(() => {});
          }
        } catch {
          // Ignore suspend error
        }
      } else if (!this.muted) {
        this.ensureWebRunningAndBgm();
      }
      return;
    }
    if (this.mode === 'inner') {
      if (paused) {
        try {
          this.innerBgm?.pause();
          this.innerBgmPlaying = false;
        } catch {
          // Ignore pause error
        }
      } else if (!this.muted && !this.bgmMuted && this.innerBgm && !this.innerBgmPlaying) {
        try {
          this.innerBgm.play();
        } catch {
          // Wait for touch unlock
        }
      }
    }
  }

  private playWebSfx(id: Exclude<BufferId, 'bgm'>, volume: number): void {
    const ctx = this.webCtx;
    const master = this.masterGain;
    const buf = this.getOrBakeSfx(id);
    if (!ctx || !master || !buf) return;
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return;

    if (ctx.state === 'suspended') {
      this.ensureWebRunningAndBgm();
    }

    try {
      const gain = ctx.createGain();
      gain.gain.value = volume;
      gain.connect(master);

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gain);

      this.activeVoices++;
      let released = false;
      const release = (): void => {
        if (released) return;
        released = true;
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      src.onended = release;
      src.start(0);
    } catch (err) {
      this.recordError(`WebAudio SFX(${id})`, err);
    }
  }

  private playInnerSfx(slotKey: FallbackSlotKey, srcOverride?: string): void {
    const slot = this.innerSfx[slotKey];
    if (!slot) return;
    try {
      slot.stop();
      if (srcOverride && srcOverride !== this.innerSpecialSrc) {
        this.innerSpecialSrc = srcOverride;
        slot.src = srcOverride;
      }
      slot.play();
    } catch {
      // Ignore transient playback failure
    }
  }

  private canTrigger(channel: keyof WxAudioPlayer['lastChannelMs'], minMs: number): boolean {
    const now = Date.now();
    if (now - this.lastChannelMs[channel] < minMs) return false;
    this.lastChannelMs[channel] = now;
    return true;
  }

  playUiClick(): void {
    if (this.muted || this.paused) return;
    if (this.mode === 'uninit') this.unlock();
    if (!this.canTrigger('click', 25)) return;

    if (this.mode === 'webaudio') {
      this.playWebSfx('click', 0.95);
    } else if (this.mode === 'inner') {
      this.playInnerSfx('click');
    }
  }

  handleEvent(ev: GameEvent): void {
    if (this.muted || this.paused) return;
    if (this.mode === 'uninit') return;

    switch (ev.type) {
      case 'brick_hit': {
        if (!this.canTrigger('hit', 35)) return;
        const id: 'hit1' | 'hit2' | 'hit3' =
          ev.combo >= 14 ? 'hit3' : ev.combo >= 6 ? 'hit2' : 'hit1';
        if (this.mode === 'webaudio') this.playWebSfx(id, 0.82);
        else if (this.mode === 'inner') this.playInnerSfx(id);
        break;
      }
      case 'brick_destroy':
        vibrateShort('light');
        if (!this.canTrigger('destroy', 40)) return;
        if (this.mode === 'webaudio') this.playWebSfx('destroy', 0.92);
        else if (this.mode === 'inner') this.playInnerSfx('destroy');
        break;
      case 'bomb_explode':
      case 'core_damage':
      case 'boss_phase':
        vibrateShort('heavy');
        if (!this.canTrigger('special', 50)) return;
        if (this.mode === 'webaudio') this.playWebSfx('bomb', 1.0);
        else if (this.mode === 'inner') this.playInnerSfx('special', SFX_SRCS.bomb);
        break;
      case 'laser_fire':
      case 'lightning_arc':
        if (!this.canTrigger('special', 50)) return;
        if (this.mode === 'webaudio') this.playWebSfx('laser', 0.92);
        else if (this.mode === 'inner') this.playInnerSfx('special', SFX_SRCS.laser);
        break;
      case 'pickup_ball':
      case 'splitter_trigger':
      case 'bumper_hit':
      case 'shield_break':
      case 'perk_prompt':
        if (!this.canTrigger('special', 50)) return;
        if (this.mode === 'webaudio') this.playWebSfx('pickup', 0.92);
        else if (this.mode === 'inner') this.playInnerSfx('special', SFX_SRCS.pickup);
        break;
      case 'overdrive_impact': {
        const sound = ev.starterCore === 'fusion_core' ? 'bomb' : ev.starterCore === 'thunder_core' ? 'laser' : 'destroy';
        if (this.mode === 'webaudio') this.playWebSfx(sound,0.88);
        else if (this.mode === 'inner') this.playInnerSfx('special', SFX_SRCS[sound]);
        this.lastChannelMs.special = Date.now();
        break;
      }
      case 'overdrive_cast':
      case 'zen_shield':
      case 'synergy_unlock':
      case 'wave_clear':
      case 'tier_victory':
        if (ev.type === 'overdrive_cast' || ev.type === 'tier_victory') {
          vibrateShort('medium');
        }
        if (!this.canTrigger(ev.type === 'overdrive_cast' ? 'ultimate' : 'special', 50)) return;
        if (this.mode === 'webaudio') this.playWebSfx('overdrive', 1.0);
        else if (this.mode === 'inner') this.playInnerSfx('special', SFX_SRCS.overdrive);
        break;
    }
  }
}
