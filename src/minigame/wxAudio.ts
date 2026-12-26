import type { GameEvent } from '../game/types';
import type { SealCue } from '../render/sealEcho';
import { getWx, type WxInnerAudioContext } from './wxShim';
import {WxOriginalScore,type ScoreCue} from './wxScore';

type BufferId =
  | 'bgm'
  | 'click'
  | 'launch'
  | SealCue
  | 'land'
  | 'guard'
  | 'hurt'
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
  launch: 'assets/audio/sfx_click.wav', // tiny native fallback; no additional asset
  snap: 'assets/audio/sfx_hit_3.wav',
  catch: 'assets/audio/sfx_pickup.wav',
  answer: 'assets/audio/sfx_laser.wav',
  land: 'assets/audio/sfx_pickup.wav',
  guard: 'assets/audio/sfx_hit_2.wav',
  hurt: 'assets/audio/sfx_bomb.wav',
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
  const { pow, sin, PI } = Math;
  const sustain = Math.max(1, len - atk);
  // The loop consists almost entirely of steady-pitch sines. Preserve its
  // phase accumulator and PCM, but avoid a power and per-sample type switch
  // for every sample of every chord. x^1.5 = x * sqrt(x) for these tails.
  if (wave === 'sine' && f0 === f1) {
    const increment = f0 / sampleRate;
    const end = Math.min(len, buf.length - startIdx);
    let phase = 0;
    for (let i = 0; i < end; i++) {
      phase += increment;
      const tail = 1 - (i - atk) / sustain;
      const env = i < atk ? i / atk : tail * Math.sqrt(tail);
      const idx = startIdx + i;
      buf[idx] = buf[idx]! + sin(phase * PI * 2) * env * peakGain;
    }
    return;
  }
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx >= buf.length) break;
    const t = i / len;
    const freq = f0 === f1 ? f0 : f0 * pow(f1 / f0, t);
    phase += freq / sampleRate;
    const env = i < atk ? i / atk : pow(1 - (i - atk) / sustain, 1.5);
    const sample =
      wave === 'triangle'
        ? triWave(phase)
        : wave === 'sawtooth'
          ? sawWave(phase)
          : sin(phase * PI * 2);
    buf[idx] = (buf[idx] ?? 0) + sample * env * peakGain;
  }
}

function normalizeBuffer(buf: Float32Array, targetPeak: number): Float32Array {
  let maxAbs = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]!;
    const a = x < 0 ? -x : x;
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
const padLevel = (bar: number): number => bar >= 8 ? .16 : .13;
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
      const padVol = padLevel(bar);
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
  // Prime the next chord with the last two beats of the previous bar. Its
  // first two long voices still come before the other two in the PCM; this
  // shifts work away from the first beat's bass, melody and percussion.
  if (endStep % 8 === 0 && endStep < 96) {
    const next = endStep / 8;
    const { chord } = BGM_PROGRESSION[next]!;
    const padVol = padLevel(next);
    const tStart = endStep * stepDur;
    addSweptNote(buf, sr, tStart, 2.38, chord[0]!, chord[0]!, 'sine', padVol, 0.22);
    addSweptNote(buf, sr, tStart, 2.38, chord[1]!, chord[1]!, 'sine', padVol * 0.8, 0.24);
  }
}

function finalizeBgmPcm(buf: Float32Array, sr: number): Float32Array {
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]! * 1.05;
    // Fast soft-clip approximation avoiding 600k+ Math.tanh calls on iOS JSC
    buf[i] = x / (1 + (x < 0 ? -x : x) * 0.65);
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
    case 'launch': {
      // Original 84 ms pluck: low G3 → G4 plus a short, softer glass overtone.
      // Resolves below the C5/E5/A5 impact notes; no external samples.
      const buf = new Float32Array(Math.floor(sr * 0.084));
      addSweptNote(buf, sr, 0, 0.082, 196, 392, 'sine', 0.72, 0.0035);
      addSweptNote(buf, sr, 0.002, 0.038, 784, 523.25, 'triangle', 0.24);
      return normalizeBuffer(buf, 0.82);
    }
    // One mechanical snap and one two-part phrase for the original score:
    // take a seal on G5→D6; its first real bonus hit answers D6→G5.
    case 'snap': {
      const buf = new Float32Array(Math.floor(sr * .238));
      addSweptNote(buf, sr, 0, .042, 740, 330, 'triangle', .62, .002);
      addSweptNote(buf, sr, .018, .090, 784, 784, 'sine', .52, .003);
      addSweptNote(buf, sr, .093, .139, 1567.98, 1567.98, 'sine', .54, .005);
      addSweptNote(buf, sr, .093, .104, 784, 784, 'triangle', .30, .005);
      return normalizeBuffer(buf, .86);
    }
    case 'catch':
    case 'answer': {
      const buf = new Float32Array(Math.floor(sr * .202));
      const a = id === 'catch' ? 784 : 1174.66;
      const b = id === 'catch' ? 1174.66 : 784;
      addSweptNote(buf, sr, 0, .106, a, a, 'triangle', .41, .003);
      addSweptNote(buf, sr, .061, .137, b, b, 'sine', .51, .003);
      addSweptNote(buf, sr, .061, .085, b / 2, b / 2, 'sine', .23, .004);
      return normalizeBuffer(buf, .81);
    }
    // Three original turn cues. Keep the original four-note flourish for a
    // milestone, not every return to the launcher (including a lost heart).
    case 'land': {
      // G4 answers the launch, then settles on E5.
      const buf = new Float32Array(Math.floor(sr * 0.19));
      addSweptNote(buf, sr, 0, 0.111, 392, 392, 'triangle', 0.37, 0.004);
      addSweptNote(buf, sr, 0.056, 0.13, 659.25, 659.25, 'sine', 0.54);
      addSweptNote(buf, sr, 0.056, 0.068, 1318.5, 1318.5, 'sine', 0.11);
      return normalizeBuffer(buf, 0.81);
    }
    case 'guard': {
      // Short metallic stop: one struck fifth, not two ascending pickup notes.
      const buf = new Float32Array(Math.floor(sr * 0.16));
      addSweptNote(buf, sr, 0, 0.115, 587.33, 554.37, 'triangle', 0.52, 0.003);
      addSweptNote(buf, sr, 0, 0.154, 880, 880, 'sine', 0.43, 0.004);
      addSweptNote(buf, sr, 0.024, 0.071, 1760, 1760, 'sine', 0.15, 0.003);
      return normalizeBuffer(buf, 0.83);
    }
    case 'hurt': {
      // E4 to A3 with a quiet upper partial that survives small phone speakers.
      const buf = new Float32Array(Math.floor(sr * 0.28));
      addSweptNote(buf, sr, 0, 0.109, 329.63, 293.66, 'triangle', 0.48, 0.003);
      addSweptNote(buf, sr, 0.071, 0.203, 233.08, 220, 'sine', 0.60, 0.004);
      addSweptNote(buf, sr, 0.071, 0.131, 466.16, 440, 'triangle', 0.21, 0.004);
      return normalizeBuffer(buf, 0.84);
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

export type MusicState = 'muted' | 'off' | 'idle' | 'starting' | 'playing' | 'paused' | 'blocked' | 'unavailable';

type SfxId = Exclude<BufferId, 'bgm'>;
type Voice = { volume: number; expires: number };
type Haptic = 'light' | 'medium' | 'heavy';
const WEB_MUSIC = 0.42;  // Original 28.8 s arrangement, original gain, independent bus.
const ALBUM_MUSIC = 0.34; // Bound the combined crossfade below the legacy FX headroom.
const INNER_MUSIC = 0.68; // The original 16 s AAC alternative has a quieter master.
const MAX_SFX_GAIN = 0.65; // 0.65 × 0.92 + max(0.42 × 0.65, 0.68 × 0.51) < 0.95
const START_GRACE = 1200;
const INTENSITY = { light: 1, medium: 2, heavy: 3 };
const LEVEL: Record<SfxId, number> = {
  snap: .48, catch: .44, answer: .44,
  land: 0.31, guard: 0.39, hurt: 0.42,
  click: 0.25, launch: 0.33, hit1: 0.29, hit2: 0.27, hit3: 0.25,
  destroy: 0.39, bomb: 0.48, laser: 0.215, pickup: 0.32, overdrive: 0.46,
};
const TAIL_MS: Record<SfxId, number> = {
  snap: 238, catch: 202, answer: 202,
  land: 190, guard: 160, hurt: 280,
  click: 50, launch: 84, hit1: 80, hit2: 80, hit3: 80, destroy: 140,
  bomb: 280, laser: 150, pickup: 160, overdrive: 420,
};

function webState(ctx: AudioContext): string {
  // Some wx base libraries don't implement state, iOS also reports 'interrupted'.
  return ctx.state || 'running';
}

/** BGM and action sounds share a master switch, not a limiter or music preference.
 * Preparing PCM is deliberately distinct from the user gesture that opens the device.
 * Prefer WebAudio; a failed music buffer must not take working action sounds with it.
 */
export class WxAudioPlayer {
  muted: boolean;
  private bgmMuted = false;
  private paused = false;
  private activated = false;
  private mode: 'uninit' | 'webaudio' | 'inner' | 'failed' = 'uninit';
  private lastError = '';
  private webCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private fxGain: GainNode | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private sampleRate = BGM_SYNTH_SR;
  private readonly buffers = new Map<BufferId, AudioBuffer>();
  private prepared: Float32Array | null = null;
  private bake: { rate: number } | null = null;
  private resumeSerial = 0;
  private resumingSince = -Infinity;
  private useInnerMusic = false;
  private innerBgm: WxInnerAudioContext | null = null;
  private innerPlaying = false;
  private retryOnReady = false;
  private innerStartedAt = -Infinity;
  private musicUnavailable = false;
  private readonly album:WxOriginalScore|null;

  private readonly voices = new Map<AudioBufferSourceNode, Voice & { gain: GainNode }>();
  private readonly innerSfx = new Map<FallbackSlotKey, WxInnerAudioContext>();
  private readonly innerVoices = new Map<WxInnerAudioContext, Voice>();
  private readonly lastChannelMs = {
    click: -Infinity, launch: -Infinity, hit: -Infinity, destroy: -Infinity,
    special: -Infinity, danger: -Infinity, ultimate: -Infinity, impact: -Infinity,
    reward: -Infinity, core: -Infinity, seal: -Infinity,
  };
  private hitThisTurn = false;
  private bossDownAt = -Infinity;
  private lastHaptic = -Infinity;
  private haptic: { type: Haptic; queued: number } | null = null;

  constructor(initialMuted = false, originalScore = false) {
    this.muted = initialMuted;
    this.album=originalScore?new WxOriginalScore():null;
  }

  setScore(id:ScoreCue){this.album?.setCue(id);}
  setEnergy(energy:number){this.album?.setEnergy(energy);}
  relieveMemory(){this.album?.relieveMemory();}
  currentTitle(){return this.album?.title??null;}

  getLastError(): string { return this.lastError; }

  private recordError(prefix: string, err: unknown): void {
    const msg = prefix + ': ' + formatErr(err);
    if (this.lastError !== msg) console.warn('[wxAudio]', msg);
    this.lastError = msg;
  }

  /** Pure UI query. 'playing' means an accepted loop on a running host, not that
   * the device's media volume or a third-party file preview is audible. */
  musicState(): MusicState {
    if (this.muted) return 'muted';
    if (this.bgmMuted) return 'off';
    if (this.paused) return 'paused';
    if (this.musicUnavailable || this.mode === 'failed') return 'unavailable';
    if (!this.activated) {
      const wx = getWx();
      return wx?.createWebAudioContext || wx?.createInnerAudioContext ? 'idle' : 'unavailable';
    }
    if(this.album){
      const state=this.album.state;
      return state==='idle'?this.recent(this.resumingSince,START_GRACE)?'starting':'blocked':state;
    }
    if (this.useInnerMusic) {
      if (this.innerPlaying && this.innerBgm?.paused !== true) return 'playing';
      return this.recent(this.innerStartedAt, START_GRACE) ? 'starting' : 'blocked';
    }
    if (this.webCtx && webState(this.webCtx) === 'running') {
      if (this.bgmSource) return 'playing';
      if (this.bake) return 'starting';
    }
    return this.recent(this.resumingSince, START_GRACE) ? 'starting' : 'blocked';
  }

  private get audible(): boolean { return this.activated && !this.muted && !this.paused; }
  private get wantsMusic(): boolean { return this.audible && !this.bgmMuted; }

  /** Warm samples only. Never create or resume a context, change the system
   * audio session, open a media file, vibrate, or emit sound on a timer. */
  prepare(): void {
    if (this.album) return; // packaged score starts on the first accepted gesture
    if (this.activated || this.paused || this.muted || this.bgmMuted || !getWx()?.createWebAudioContext) return;
    this.bakeMusic();
  }

  private writeBuffer(ctx: AudioContext, samples: Float32Array, sr: number): AudioBuffer {
    const ab = ctx.createBuffer(1, samples.length, sr);
    if (ab.length !== samples.length || (ab.sampleRate && ab.sampleRate !== sr)) throw Error('Unexpected PCM format');
    if (typeof ab.copyToChannel === 'function') {
      try {
        ab.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
        // A few shims expose a no-op copy method. Check one deterministic part
        // of our generated data instead of treating an all-zero loop as success.
        const probe = Math.floor(samples.length / 7);
        if (!ab.getChannelData || ab.getChannelData(0)[probe] === samples[probe]) return ab;
      } catch { /* Older runtimes expose a stub; the channel itself can still be writable. */ }
    }
    const data = ab.getChannelData(0);
    data.set(samples);
    const probe = Math.floor(samples.length / 7);
    if (ab.getChannelData(0)[probe] !== samples[probe]) throw Error('AudioBuffer not writable');
    return ab;
  }

  private bakeMusic(): void {
    const rate = this.sampleRate;
    if (this.prepared || this.bake?.rate === rate || this.buffers.has('bgm') || this.useInnerMusic) return;
    const job = this.bake = { rate };
    const rand = createNoiseGen();
    let endStep = 0; // first slice primes the opening chord
    let pcm: Float32Array;
    const fail = (err: unknown) => {
      this.bake = null;
      this.recordError('WebAudio music synthesis', err);
      this.useInnerMusic = true;
      if (this.wantsMusic) this.startInnerMusic();
    };
    const tick = () => {
      if (this.bake !== job) return;
      try {
        if (endStep <= 96) {
          synthesizeBgmChunk(pcm, rate, Math.max(0, endStep - 4), endStep, rand);
          endStep += 4;
          setTimeout(tick, this.wantsMusic ? 4 : 8);
          return;
        }
        this.prepared = finalizeBgmPcm(pcm, rate);
        this.bake = null;
        if (this.wantsMusic) this.startMusic();
      } catch (err) { fail(err); }
    };
    try {
      pcm = new Float32Array(Math.floor(rate * 96 * 0.3));
      setTimeout(tick, this.wantsMusic ? 4 : 8);
    } catch (err) { fail(err); }
  }

  private discardBake(): void {
    this.bake = null;
    this.prepared = null;
  }

  private initWeb(): boolean {
    const wx = getWx();
    if (!wx?.createWebAudioContext) return false;
    try {
      const ctx = wx.createWebAudioContext();
      if (!ctx || !ctx.createBuffer || !ctx.createBufferSource || !ctx.createGain) return false;
      this.webCtx = ctx;
      const master = this.masterGain = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      this.bgmGain = ctx.createGain();
      this.bgmGain.gain.value = this.bgmMuted ? 0 : this.album ? ALBUM_MUSIC : WEB_MUSIC;
      this.bgmGain.connect(master);
      this.fxGain = ctx.createGain();
      this.fxGain.gain.value = 1;
      this.fxGain.connect(master);
      try {
        const probe = ctx.createBuffer(1, 1, BGM_SYNTH_SR);
        if (probe.length !== 1 || (probe.sampleRate && probe.sampleRate !== BGM_SYNTH_SR)) throw Error();
      } catch {
        // Some native contexts only accept their hardware rate. Do not play a
        // 22 kHz pre-bake as 44/48 kHz: pitch and loop duration would both change.
        this.sampleRate = ctx.sampleRate || 44100;
        this.discardBake();
      }
      this.mode = 'webaudio';
      return true;
    } catch (err) {
      this.recordError('WebAudio init', err);
      return false;
    }
  }

  private useInnerDevice(): void {
    this.resumeSerial++;
    this.resumingSince = -Infinity;
    this.stopWebMusic();
    this.album?.stop();
    this.discardBake();
    this.stopVoices();
    this.buffers.clear();
    try { this.webCtx?.close?.()?.catch?.(() => {}); } catch { /* already closed */ }
    this.webCtx = this.masterGain = this.bgmGain = this.fxGain = null;
    this.mode = getWx()?.createInnerAudioContext ? 'inner' : 'failed';
    this.useInnerMusic = true;
    if (this.mode === 'inner') this.lastError = '';
    if (this.wantsMusic && this.mode === 'inner') this.startInnerMusic();
  }

  private stopWebMusic(): void {
    const src = this.bgmSource;
    if (!src) return;
    this.bgmSource = null;
    src.onended = null;
    try { src.stop(); } catch { /* already ended */ }
    try { src.disconnect?.(); } catch { /* host may have closed */ }
  }

  private startMusic(): void {
    if (!this.wantsMusic || this.musicUnavailable) return;
    if (this.useInnerMusic) { this.startInnerMusic(); return; }
    const ctx = this.webCtx;
    if(this.album){
      if(ctx&&this.bgmGain&&webState(ctx)==='running')this.album.start(ctx,this.bgmGain);
      return;
    }
    if (!ctx || !this.bgmGain || this.bgmSource || this.mode !== 'webaudio') return;
    try {
      let buffer = this.buffers.get('bgm');
      if (!buffer) {
        if (!this.prepared) { this.bakeMusic(); return; }
        buffer = this.writeBuffer(ctx, this.prepared, this.sampleRate);
        this.prepared = null;
        this.buffers.set('bgm', buffer);
      }
      if (webState(ctx) !== 'running') return;
      const src = this.bgmSource = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(this.bgmGain);
      src.onended = () => {
        if (this.bgmSource === src) this.bgmSource = null;
        try { src.disconnect?.(); } catch { /* already detached */ }
      };
      src.start(0);
      this.lastError = '';
    } catch (err) {
      this.stopWebMusic();
      this.discardBake();
      this.buffers.delete('bgm');
      this.recordError('WebAudio music', err);
      this.useInnerMusic = true;
      this.startInnerMusic();
    }
  }

  private createPlayer(loop: boolean): WxInnerAudioContext | null {
    const wx = getWx();
    if (!wx?.createInnerAudioContext) return null;
    let p: WxInnerAudioContext | null = null;
    if (!loop) {
      try { p = wx.createInnerAudioContext({ useWebAudioImplement: true }); } catch { /* older base library */ }
    }
    try {
      p ??= wx.createInnerAudioContext();
      if (!p) return null;
      p.autoplay = false;
      p.loop = loop;
      p.obeyMuteSwitch = false;
      return p;
    } catch (err) {
      try { p?.destroy?.(); } catch { /* partial init */ }
      this.recordError('InnerAudio init', err);
      return null;
    }
  }

  private pauseInnerMusic(): void {
    this.innerPlaying = this.retryOnReady = false;
    this.innerStartedAt = -Infinity;
    const p = this.innerBgm;
    if (!p) return;
    try { p.volume = 0; } catch { /* read-only volume */ }
    try { p.pause(); } catch { try { p.stop(); } catch { /* already stopped */ } }
  }

  private startInnerMusic(): void {
    if (!this.wantsMusic || this.musicUnavailable || this.mode === 'failed') return;
    if(this.album){this.album.start(null,null);return;}
    const state = this.musicState();
    if (state === 'playing' || state === 'starting') return;
    const p = this.innerBgm || this.createPlayer(true);
    if (!p) { this.musicUnavailable = true; return; }
    try {
      if (!this.innerBgm) {
        this.innerBgm = p;
        const stopped = () => {
          if (p.paused === false && this.innerPlaying && this.wantsMusic) return;
          this.innerPlaying = false;
          this.innerStartedAt = -Infinity;
        };
        p.onError?.(err => {
          this.innerPlaying = false;
          this.innerStartedAt = -Infinity;
          if (this.wantsMusic) this.recordError('InnerAudio music', err);
        });
        // Some native players ignore the first play() until a cached AAC has
        // decoded. Retry that single request, never a muted or cancelled one.
        p.onCanplay?.(() => {
          if (!this.retryOnReady || !this.wantsMusic || this.innerPlaying || p.paused === false) return;
          this.retryOnReady = false;
          this.innerStartedAt = -Infinity;
          this.startInnerMusic();
        });
        p.onPause?.(stopped);
        p.onStop?.(stopped);
        p.onEnded?.(stopped);
        p.onPlay?.(() => {
          if (!this.wantsMusic) { this.pauseInnerMusic(); return; }
          this.innerPlaying = true;
          this.retryOnReady = false;
          this.innerStartedAt = -Infinity;
          this.lastError = '';
        });
        // Attach callbacks before assigning src: cached assets may load synchronously.
        p.src = BGM_SRC;
        this.retryOnReady = true;
      }
      p.volume = INNER_MUSIC;
      this.innerStartedAt = Date.now();
      p.play();
      if (!p.onPlay && p.paused === false) {
        this.innerPlaying = true;
        this.retryOnReady = false;
        this.innerStartedAt = -Infinity;
      }
    } catch (err) {
      this.innerStartedAt = -Infinity;
      this.recordError('InnerAudio play', err);
    }
  }

  private resumeDevice(gesture = false): void {
    if (!this.audible) return;
    if (this.mode === 'inner') { this.startInnerMusic(); return; }
    const ctx = this.webCtx;
    if (this.mode !== 'webaudio' || !ctx) return;
    if (this.masterGain) this.masterGain.gain.value = 1;
    const state = webState(ctx);
    if (state === 'running') {
      this.resumingSince = -Infinity;
      this.startMusic();
      return;
    }
    if (state === 'closed' || !ctx.resume) { this.useInnerDevice(); return; }
    if (this.recent(this.resumingSince, gesture ? 20 : START_GRACE)) return;
    const serial = ++this.resumeSerial;
    this.resumingSince = Date.now();
    const settled = (err?: unknown) => {
      if (serial !== this.resumeSerial || this.webCtx !== ctx || !this.audible) return;
      this.resumingSince = -Infinity;
      if (err) this.recordError('WebAudio resume', err);
      if (webState(ctx) === 'running') this.startMusic();
    };
    try {
      const promise = ctx.resume();
      if (promise?.then) void promise.then(() => settled(), settled);
      // Some wx implementations are synchronous; others resolve later or
      // never settle at all. A fresh user gesture can always try again.
      if (webState(ctx) === 'running' || !promise?.then) settled();
    } catch (err) { settled(err); }
  }

  /** Call in an accepted gesture. Repeated calls never change saved preferences. */
  unlock(): void {
    if (this.muted || this.paused) return;
    if (!this.activated) {
      this.activated = true;
      try { getWx()?.setInnerAudioOption?.({ obeyMuteSwitch: false, mixWithOther: false }); }
      catch { /* Option is unavailable on older clients. */ }
      if (!this.initWeb()) { this.useInnerDevice(); return; }
    }
    this.resumeDevice(true);
  }

  isBgmMuted(): boolean { return this.bgmMuted; }

  setBgmMuted(muted: boolean): void {
    if (this.bgmMuted === muted) return;
    this.bgmMuted = muted;
    if (this.bgmGain) this.bgmGain.gain.value = muted ? 0 : this.album ? ALBUM_MUSIC : WEB_MUSIC;
    if (muted) {
      this.album?.stop();
      this.stopWebMusic();
      this.pauseInnerMusic();
      this.discardBake();
    } else this.resumeDevice();
  }

  setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    this.syncTransport();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.syncTransport();
  }

  private syncTransport(): void {
    if (this.audible) { this.resumeDevice(); return; }
    this.resumeSerial++;
    this.resumingSince = -Infinity;
    this.discardBake();
    this.haptic = null;
    // Silence is immediate even on hosts without suspend(), and short sounds
    // from the previous foreground session must never be replayed on return.
    if (this.masterGain) this.masterGain.gain.value = 0;
    this.album?.stop();
    this.stopVoices();
    this.pauseInnerMusic();
    if (!this.paused) {
      // User mute and app suspension are different states. Leave a silent
      // running context on screen so a later unmute is not autoplay-gated.
      this.stopWebMusic();
      return;
    }
    const ctx = this.webCtx;
    if (!ctx) return;
    try {
      const done = ctx.suspend?.();
      if (done?.then) void done.then(() => {
        if (this.webCtx === ctx && this.audible && webState(ctx) !== 'running') this.resumeDevice();
      }, () => {});
    } catch { /* Already silent via master gain. */ }
  }

  private recent(at: number, ms: number): boolean {
    const age = Date.now() - at;
    return age >= 0 && age < ms;
  }

  private canTrigger(channel: keyof WxAudioPlayer['lastChannelMs'], ms: number): boolean {
    if (this.recent(this.lastChannelMs[channel], ms)) return false;
    this.lastChannelMs[channel] = Date.now();
    return true;
  }

  private vibrate(type: Haptic): void {
    if (this.haptic) {
      if (INTENSITY[type] > INTENSITY[this.haptic.type]) this.haptic.type = type;
      return;
    }
    if (this.recent(this.lastHaptic, 130)) return;
    const request = this.haptic = { type, queued: Date.now() };
    const deliver = () => {
      if (this.haptic !== request) return;
      this.haptic = null;
      if (!this.audible || !this.recent(request.queued, 100)) return;
      this.lastHaptic = Date.now();
      vibrateShort(request.type);
    };
    // A single burst may destroy several tiles and a bomb in the same frame.
    if (typeof setTimeout === 'function') setTimeout(deliver, 0);
    else deliver();
  }

  /** Reserve headroom for the music and the sum of all audible one-shots, even
   * on a base library without a compressor. Never duck the music itself. */
  private balanceFx(): void {
    let sum = 0;
    for (const voice of this.voices.values()) sum += voice.volume;
    for (const voice of this.innerVoices.values()) sum += voice.volume;
    const factor = sum > MAX_SFX_GAIN ? MAX_SFX_GAIN / sum : 1;
    if (this.fxGain && this.fxGain.gain.value !== factor) this.fxGain.gain.value = factor;
    for (const [slot, voice] of this.innerVoices) {
      try { slot.volume = factor * voice.volume; } catch { /* old native slot */ }
    }
  }

  private release(src: AudioBufferSourceNode, stop = false): void {
    const voice = this.voices.get(src);
    if (!voice) return;
    this.voices.delete(src);
    src.onended = null;
    if (stop) try { src.stop(); } catch { /* already ended */ }
    try { src.disconnect?.(); voice.gain.disconnect?.(); } catch { /* old host */ }
    this.balanceFx();
  }

  private stopVoices(): void {
    for (const src of this.voices.keys()) this.release(src, true);
    this.innerVoices.clear();
    for (const slot of this.innerSfx.values()) {
      try { slot.volume = 0; slot.stop(); } catch { /* continue stopping other slots */ }
    }
  }

  private play(id: SfxId, volume = LEVEL[id], delayMs = 0): void {
    if (!this.audible || this.mode === 'failed') return;
    const now = Date.now();
    // Also reclaim if a base library never sends onended.
    for (const [src, v] of this.voices) if (now > v.expires) this.release(src, true);
    for (const [slot, v] of this.innerVoices) if (now > v.expires) this.innerVoices.delete(slot);
    const ctx = this.webCtx;
    if (!ctx || !this.fxGain) { this.playInnerSfx(id, volume); return; }
    if (webState(ctx) !== 'running' || this.voices.size >= MAX_ACTIVE_VOICES) return;
    let src: AudioBufferSourceNode | undefined;
    try {
      let buffer = this.buffers.get(id);
      if (!buffer) {
        buffer = this.writeBuffer(ctx, synthesizeSfxPcm(id, this.sampleRate), this.sampleRate);
        this.buffers.set(id, buffer);
      }
      src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      this.voices.set(src, { volume, gain, expires: now + delayMs + TAIL_MS[id] + 50 });
      this.balanceFx();
      src.connect(gain);
      gain.connect(this.fxGain);
      src.onended = () => this.release(src!);
      src.start(delayMs && Number.isFinite(ctx.currentTime) ? ctx.currentTime + delayMs / 1000 : 0);
    } catch (err) {
      if (src) this.release(src, true);
      this.recordError('WebAudio ' + id, err);
      this.playInnerSfx(id, volume);
    }
  }

  private playInnerSfx(id: SfxId, volume: number): void {
    const key: FallbackSlotKey = id === 'launch' ? 'click' :
      id === 'click' || id === 'hit1' || id === 'hit2' || id === 'hit3' || id === 'destroy' ? id : 'special';
    const p = this.innerSfx.get(key) || this.createPlayer(false);
    if (!p) return;
    try {
      if (!this.innerSfx.has(key)) {
        this.innerSfx.set(key, p);
        p.onError?.(err => this.recordError('InnerAudio effect', err));
        p.onPlay?.(() => {
          if (!this.audible || !this.innerVoices.has(p)) {
            try { p.stop(); } catch { /* late event after pause */ }
          }
        });
      } else {
        try { p.stop(); } catch { /* already stopped */ }
      }
      if (p.src !== SFX_SRCS[id]) p.src = SFX_SRCS[id];
      this.innerVoices.set(p, { volume, expires: Date.now() + TAIL_MS[id] + 20 });
      this.balanceFx();
      p.play();
    } catch (err) {
      this.innerVoices.delete(p);
      this.balanceFx();
      this.recordError('InnerAudio ' + id, err);
    }
  }

  playUiClick(): void {
    if (this.audible && this.canTrigger('click', 40)) this.play('click');
  }

  /** Only after the engine actually accepts a shot, never on aim/drag/cancel. */
  playLaunch(): void {
    this.hitThisTurn = false;
    this.bossDownAt = -Infinity;
    this.lastChannelMs.seal = -Infinity;
    if (this.audible && this.canTrigger('launch', 75)) this.play('launch');
  }

  /** A specific, small positive cue replaces the ordinary impact rather
   * than stacking a win fanfare on every explosion in a chain. */
  playSealCue(cue: SealCue): void {
    if (!this.audible || !this.canTrigger('seal', 98)) return;
    this.lastChannelMs.special = Date.now(); // leave room for the second note
    if (cue !== 'answer') this.vibrate('light');
    this.play(cue);
  }

  handleEvent(ev: GameEvent): void {
    if (!this.audible) return;
    switch (ev.type) {
      case 'brick_hit': {
        if (this.recent(this.lastChannelMs.seal, 130) || !this.canTrigger('hit', 52)) return;
        // Three original notes climb with the streak, then breathe instead of
        // hammering the same high note for every hit of a long volley.
        const alternate = ev.combo > 16 && ev.combo % 8 >= 5;
        const id = ev.combo < 6 ? 'hit1' : ev.combo < 14 || alternate ? 'hit2' : 'hit3';
        this.play(id, LEVEL[id] + (ev.crit ? 0.045 : 0));
        break;
      }
      case 'brick_destroy':
        if (ev.kind === 'boss_core') this.bossDownAt = Date.now();
        if (!this.recent(this.lastChannelMs.seal, 130) && this.canTrigger('destroy', 70)) { this.vibrate('light'); this.play('destroy'); }
        break;
      case 'core_damage':
        if (!ev.lost && !ev.blocked) break;
        this.hitThisTurn = true;
        if (this.canTrigger('core', 90)) {
          this.vibrate(ev.lost ? 'heavy' : 'medium');
          this.play(ev.lost ? 'hurt' : 'guard');
        }
        break;
      case 'bomb_explode':
      case 'boss_phase':
        if (this.canTrigger('danger', 140)) { this.vibrate('heavy'); this.play('bomb'); }
        break;
      case 'laser_fire':
      case 'lightning_arc':
        if (this.canTrigger('special', 95)) this.play('laser');
        break;
      case 'perk_prompt':
        // The engine emits perk_prompt in the very same step as a clear.
        // Don't answer a lost heart with a celebratory pickup instead.
        if (this.recent(this.lastChannelMs.core, 180) || this.recent(this.lastChannelMs.reward, 180)) break;
        // fall through
      case 'pickup_ball':
      case 'splitter_trigger':
      case 'bumper_hit':
      case 'shield_break':
        if (this.canTrigger('special', 80)) this.play('pickup');
        break;
      case 'overdrive_impact':
        if (this.canTrigger('impact', 90)) {
          this.play(ev.starterCore === 'fusion_core' ? 'bomb' : ev.starterCore === 'thunder_core' ? 'laser' : 'destroy');
          this.lastChannelMs.special = Date.now();
        }
        break;
      case 'overdrive_cast':
        if (this.canTrigger('ultimate', 120)) { this.vibrate('medium'); this.play('overdrive'); }
        break;
      case 'wave_clear': {
        // Always spend the one-shot marker, including on a costly clear.
        const quickKill = this.recent(this.bossDownAt, 150);
        this.bossDownAt = -Infinity;
        // This event means the turn ended, not that it was damage-free.
        if (this.hitThisTurn) { this.hitThisTurn = false; break; }
        if (this.canTrigger('reward', 230)) {
          // On a compressed kill, leave the impact its own beat before the existing chord.
          if (ev.wave % 5 === 0) this.play('overdrive', LEVEL.overdrive, quickKill ? 95 : 0);
          else this.play('land');
        }
        break;
      }
      case 'tier_victory':
        this.vibrate('medium');
        // fall through: do not play this twice if the same hit also cleared the wave
      case 'zen_shield':
      case 'synergy_unlock':
        if (this.canTrigger('reward', 230)) this.play('overdrive');
        break;
    }
  }
}
