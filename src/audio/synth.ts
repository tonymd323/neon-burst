import type { GameEvent } from '../game/types';

// 16-note C-major pentatonic scale: C4..C7
const PENTATONIC_SCALE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66,// D6
  1318.51,// E6
  1567.98,// G6
  1760.0, // A6
  2093.0, // C7
] as const;

const MASTER_GAIN_LEVEL = 0.65;

type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

function nowMs(): number {
  return Date.now();
}

type WxAudioGlobal = {
  wx?: {
    createWebAudioContext?: () => AudioContext;
    vibrateShort?: (opts: { type: 'heavy' | 'medium' | 'light' }) => void;
  };
};

function vibrate(pattern: number | number[]): void {
  try {
    const wx = (globalThis as WxAudioGlobal).wx;
    if (wx && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: 'light' });
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration errors
  }
}

/** Procedural Web Audio synthesizer with compressor limiting and multi-hit throttling. */
export class SoundSynth {
  muted: boolean;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private lastHitMs = -Infinity;
  private lastDestroyMs = -Infinity;
  private lastLaserMs = -Infinity;
  private lastGizmoMs = -Infinity;
  private lastBombMs = -Infinity;
  private lastLightningMs = -Infinity;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;
  private bgmPaused = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  unlock(): void {
    try {
      const wx = (globalThis as WxAudioGlobal).wx;
      const createCtx = (): AudioContext | null => {
        if (wx && typeof wx.createWebAudioContext === 'function') {
          return wx.createWebAudioContext();
        }
        if (typeof window === 'undefined') return null;
        const AudioCtx = window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext;
        return AudioCtx ? new AudioCtx() : null;
      };

      if (!this.ctx) {
        const ctx = createCtx();
        if (!ctx) return;
        const masterGain = ctx.createGain();
        let compressor: DynamicsCompressorNode | null = null;
        if (typeof ctx.createDynamicsCompressor === 'function') {
          try {
            compressor = ctx.createDynamicsCompressor();
            compressor.threshold.setValueAtTime(-14, ctx.currentTime);
            compressor.knee.setValueAtTime(12, ctx.currentTime);
            compressor.ratio.setValueAtTime(10, ctx.currentTime);
            compressor.attack.setValueAtTime(0.002, ctx.currentTime);
            compressor.release.setValueAtTime(0.12, ctx.currentTime);
          } catch {
            compressor = null;
          }
        }

        masterGain.gain.setValueAtTime(this.muted ? 0 : MASTER_GAIN_LEVEL, ctx.currentTime);

        if (compressor) {
          masterGain.connect(compressor);
          compressor.connect(ctx.destination);
        } else {
          masterGain.connect(ctx.destination);
        }

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.compressor = compressor;
        try {
          this.noiseBuffer = this.createNoiseBuffer(ctx);
        } catch {
          this.noiseBuffer = null;
        }
      }

      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        const res = this.ctx.resume();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          void (res as Promise<void>).catch(() => {});
        }
      }
      if (!this.muted && !this.bgmPaused) {
        this.startBgm();
      }
    } catch {
      // AudioContext unavailable or blocked
    }
  }

  /** Starts a gentle neon arcade pentatonic BGM loop (procedural WebAudio, 0 KB assets). */
  startBgm(): void {
    if (this.bgmTimer !== null || this.muted || this.bgmPaused) return;
    const arp = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 392.0, 440.0, 523.25, 440.0, 392.0, 261.63, 329.63, 392.0, 440.0];
    const bass = [130.81, 130.81, 146.83, 146.83, 164.81, 164.81, 146.83, 130.81];
    this.bgmTimer = setInterval(() => {
      if (this.muted || this.bgmPaused || !this.ensureReady()) return;
      try {
        const step = this.bgmStep++;
        const note = arp[step % arp.length]!;
        this.playTone('triangle', note, note, 0.22, 0.036);
        if (step % 2 === 0) {
          const b = bass[Math.floor(step / 2) % bass.length]!;
          this.playTone('sine', b, b, 0.38, 0.045);
        }
      } catch {
        // Ignore transient audio scheduler errors
      }
    }, 280);
  }

  stopBgm(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  setPaused(paused: boolean): void {
    this.bgmPaused = paused;
    if (paused) {
      this.stopBgm();
    } else if (!this.muted && this.ctx) {
      this.startBgm();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopBgm();
    } else if (!this.bgmPaused && this.ctx) {
      this.startBgm();
    }
    try {
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(
          muted ? 0 : MASTER_GAIN_LEVEL,
          this.ctx.currentTime,
          0.015,
        );
      }
    } catch {
      // Ignore gain update errors
    }
  }

  playUiClick(): void {
    if (this.muted) return;
    this.unlock();
    try {
      if (!this.ensureReady()) return;
      this.playTone('triangle', 760, 1120, 0.036, 0.12);
    } catch {
      // Ignore audio errors
    }
  }

  handleEvent(ev: GameEvent): void {
    if (this.muted) return;
    try {
      if (!this.ensureReady()) return;
      const t = nowMs();

      switch (ev.type) {
        case 'brick_hit':
          this.onBrickHit(t, ev.combo, ev.crit);
          break;
        case 'brick_destroy':
          this.onBrickDestroy(t, ev.combo);
          break;
        case 'bomb_explode':
          this.onBombExplode(t);
          break;
        case 'laser_fire':
          this.onLaserFire(t);
          break;
        case 'pickup_ball':
          this.playTone('sine', 659.25, 659.25, 0.085, 0.14, 0);     // E5
          this.playTone('triangle', 880.0, 880.0, 0.12, 0.16, 0.055); // A5
          break;
        case 'splitter_trigger':
          if (t - this.lastGizmoMs < 22) return;
          this.lastGizmoMs = t;
          this.playTone('sine', 987.77, 1020, 0.085, 0.11); // B5 glassy ping
          break;
        case 'bumper_hit':
          if (t - this.lastGizmoMs < 20) return;
          this.lastGizmoMs = t;
          this.playTone('triangle', 1174.66, 1240, 0.09, 0.13); // D6 glassy ping
          this.playTone('sine', 1760, 1760, 0.065, 0.06);
          break;
        case 'lightning_arc':
          if (t - this.lastLightningMs < 45) return;
          this.lastLightningMs = t;
          this.playTone('sawtooth', 1650, 720, 0.055, 0.045);
          break;
        case 'overdrive_cast':
        case 'zen_shield':
          this.onChordSwell();
          break;
        case 'shield_break':
          this.playTone('sine', ev.fullBreak ? 1480 : 1180, 480, 0.095, 0.12);
          if (ev.fullBreak) {
            this.playTone('triangle', 1760, 880, 0.12, 0.08, 0.015);
          }
          break;
        case 'core_damage':
          vibrate([35, 30, 45]);
          this.playTone('sawtooth', 190, 62, 0.24, 0.16);
          this.playTone('sine', 130, 52, 0.3, 0.22);
          break;
        case 'black_hole_swallow':
          if (t - this.lastGizmoMs < 35) return;
          this.lastGizmoMs = t;
          this.playTone('sine', 320, 85, 0.11, 0.08);
          break;
        case 'burn_tick':
          if (t - this.lastGizmoMs < 40) return;
          this.lastGizmoMs = t;
          this.playTone('triangle', 420, 260, 0.075, 0.07);
          break;
        case 'boss_phase':
          vibrate([30, 35, 45]);
          this.playTone('sawtooth', 160, 440, 0.34, 0.14);
          this.playTone('sine', 220, 110, 0.36, 0.16, 0.08);
          break;
        case 'synergy_unlock':
          vibrate([15, 20, 30]);
          this.playTone('triangle', 659.25, 659.25, 0.16, 0.12, 0);
          this.playTone('triangle', 880, 880, 0.18, 0.12, 0.06);
          this.playTone('sine', 1318.51, 1318.51, 0.32, 0.13, 0.12);
          break;
        case 'tier_victory':
          vibrate([25, 40, 35, 40, 60]);
          this.onChordSwell();
          this.playTone('triangle', 1567.98, 1567.98, 0.35, 0.12, 0.22);
          break;
        case 'wave_clear':
          this.playTone('sine', 523.25, 523.25, 0.14, 0.1, 0);    // C5
          this.playTone('sine', 783.99, 783.99, 0.16, 0.1, 0.06); // G5
          this.playTone('triangle', 1046.5, 1046.5, 0.24, 0.11, 0.12); // C6
          break;
        case 'perk_prompt':
          this.playTone('triangle', 587.33, 587.33, 0.11, 0.1, 0);
          this.playTone('sine', 880.0, 880.0, 0.16, 0.1, 0.065);
          break;
        case 'game_over':
          this.playTone('triangle', 392.0, 261.63, 0.28, 0.14, 0);
          this.playTone('sine', 261.63, 146.83, 0.36, 0.14, 0.12);
          break;
      }
    } catch {
      // Never throw on Web Audio or haptic failures
    }
  }

  private ensureReady(): boolean {
    if (!this.ctx || !this.masterGain) return false;
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      const res = this.ctx.resume();
      if (res && typeof (res as Promise<void>).catch === 'function') {
        void (res as Promise<void>).catch(() => {});
      }
    }
    return this.ctx.state === undefined || this.ctx.state === 'running';
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private scaleNote(combo: number): number {
    const idx = Math.max(0, Math.min(PENTATONIC_SCALE.length - 1, Math.floor(combo)));
    return PENTATONIC_SCALE[idx];
  }

  private onBrickHit(now: number, combo: number, crit: boolean): void {
    if (now - this.lastHitMs < 20) return;
    this.lastHitMs = now;

    const freq = this.scaleNote(combo);
    this.playTone('triangle', freq, freq, 0.085, 0.11);
    this.playTone('sine', freq, freq, 0.085, 0.085);

    if (crit) {
      const chimeFreq = Math.min(4186, freq * 2);
      this.playTone('sine', chimeFreq, chimeFreq * 1.01, 0.14, 0.09);
    }
  }

  private onBrickDestroy(now: number, combo: number): void {
    vibrate(8);
    if (now - this.lastDestroyMs < 18) return;
    this.lastDestroyMs = now;

    const root = this.scaleNote(combo + 2);
    this.playTone('triangle', root, root * 1.02, 0.13, 0.11, 0);
    this.playTone('sine', root * 1.5, root * 1.5, 0.13, 0.075, 0.012);
    this.playTone('sine', Math.min(4186, root * 2), Math.min(4186, root * 2), 0.15, 0.065, 0.024);
  }

  private onBombExplode(now: number): void {
    vibrate([18, 25, 28]);
    if (now - this.lastBombMs < 35) return;
    this.lastBombMs = now;

    // Deep sub-bass pitch drop (130Hz -> 32Hz)
    this.playTone('sine', 130, 32, 0.34, 0.36);

    // Bandpassed noise burst
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(760, t0);
    filter.frequency.exponentialRampToValueAtTime(160, t0 + 0.28);
    filter.Q.setValueAtTime(1.1, t0);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.32, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(t0);
    src.stop(t0 + 0.3);
  }

  private onLaserFire(now: number): void {
    if (now - this.lastLaserMs < 25) return;
    this.lastLaserMs = now;

    if (!this.ctx || !this.masterGain) return;
    const t0 = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1100, t0);
    osc.frequency.exponentialRampToValueAtTime(240, t0 + 0.14);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, t0);
    filter.frequency.exponentialRampToValueAtTime(800, t0 + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.11, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + 0.15);

    this.playTone('sine', 1100, 240, 0.13, 0.09);
  }

  private onChordSwell(): void {
    vibrate([20, 30, 40]);
    const notes = [523.25, 659.25, 783.99, 880.0, 1046.5, 1318.51];
    for (let i = 0; i < notes.length; i++) {
      const freq = notes[i];
      const delay = i * 0.038;
      this.playTone('triangle', freq, freq * 1.005, 0.42, 0.1, delay);
      this.playTone('sine', freq * 2, freq * 2, 0.36, 0.045, delay + 0.01);
    }
  }

  private playTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const t0 = this.ctx.currentTime + delay;

    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(t0);
    osc.stop(t0 + duration + 0.012);
  }
}
