import type { AimPreview, Tile } from './types';
import { createMulberry32 } from './waveGenerator';

export interface VolleyMarks {
  kills: number;
  balls: number;
  combo: number;
  score: number;
  boss?: { id: number; start: number; delta: number };
}

// Only replace the pickup comparison if there was no pickup to choose.
// Keep a reference to THIS volley’s tile: destruction is zero HP AND removal,
// not a missing tile, a shield hit, or a different boss in a later wave.
export function observeVolleyBoss(tiles: readonly Tile[]) {
  const target = tiles.find(t => t.kind === 'boss_core' && t.hp > 0);
  if (!target || tiles.some(t => t.kind === 'add_ball' ||
    (t !== target && (t.id === target.id || t.kind === 'boss_core')))) return;
  const { id, hp: start } = target;
  return (current: readonly Tile[]) => {
    if (target.id !== id || target.kind !== 'boss_core' || target.hp < 0) return;
    const active = current.find(t => t.id === id || t.kind === 'boss_core');
    if (target.hp === 0 ? active !== undefined : active !== target) return;
    return { id, start, delta: target.hp - start };
  };
}

export interface VolleyComparison {
  angle: number;
  path: AimPreview['points'];
  before: VolleyMarks;
  current: VolleyMarks;
}

// This clip never leaves memory. A partial clip would be a misleading second
// chance, so drop it instead of approximating an unusually long original shot.
export const MAX_ECHO_STEPS = 4800;
export const MAX_ECHO_ROLLS = 16384;
export const ECHO_CAST = -1;
export class VolleyClip {
  readonly steps: number[] = [];
  // Laser tiles share a cooldown with their flash. A quick-finish batch
  // advances many contact steps but the cooldown ticks just once per frame.
  readonly frameTimes: number[] = [];
  readonly rolls: number[] = [];
  result: VolleyMarks | null = null;
  constructor(readonly start: {
    checkpoint: string; meta: string; slot: number; stolen: boolean;
    angle: number; path: AimPreview['points']; runId: string;
    balls: number; kills: number; score: number;
  }) {}
  marks(kills: number, balls: number, combo: number, score: number): VolleyMarks {
    return { kills: kills - this.start.kills, balls: balls - this.start.balls, combo, score: score - this.start.score };
  }
}

/** Another angle can take more frames or proc more crits. Continue only the
 * extra part at 60 Hz with a private deterministic generator. Never consume
 * gameplay entropy or patch the page's clock or storage. */
export class VolleyPlayback {
  private frame = 0;
  private random = 0;
  private elapsed = 0;
  private readonly extra: ReturnType<typeof createMulberry32>;
  constructor(readonly clip: VolleyClip) {
    this.extra = createMulberry32(0x72d69c87 ^ clip.start.score ^ clip.steps.length);
  }
  roll() { return this.clip.rolls[this.random++] ?? this.extra(); }

  // The user's new display rate (including quick finish) affects playback
  // speed only. Reuse the actual integration intervals of the original shot.
  play(dt: number, fast: boolean, advance: (step: number, frameTime: number) => boolean, stop: () => void) {
    this.elapsed += dt;
    const until = Date.now() + 6;
    for (let i = 0; i < 120; i++) {
      if (this.frame >= this.clip.steps.length + 1800) { stop(); return; }
      const step = this.clip.steps[this.frame] ?? 1 / 60;
      if (!fast && step > this.elapsed) break;
      if (!fast && step > 0) this.elapsed -= step;
      const frameTime = this.frame < this.clip.steps.length ? this.clip.frameTimes[this.frame] ?? 0 : step;
      this.frame++;
      if (!advance(step, frameTime) || Date.now() >= until) break;
    }
  }
}
