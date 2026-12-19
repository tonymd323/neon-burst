import type { GameEngine } from '../game/engine';
import type { ProtocolNode } from '../game/protocol';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, LAUNCH_Y, type GameSnapshot } from '../game/types';

export type SealCue = 'snap' | 'catch' | 'answer';
type Ctx = CanvasRenderingContext2D;

/** The seal is attached to a real host, not an extra collider. We watch its
 * live broken flag. Never infer a clear from a nearby hit, damage or score. */
export class SealEcho {
  private nodes: ProtocolNode[] | null = null;
  private seen = new Set<ProtocolNode>();
  private marks: { node: ProtocolNode; at: number }[] = [];
  private sounded = 0;
  private answerAt = -1;
  private hitX = 0;
  private hitY = 0;

  bind(s: GameSnapshot): void {
    const nodes = s.phase === 'AIMING' || s.phase === 'FIRING' ? s.protocol?.nodes ?? null : null;
    if (nodes === this.nodes) return;
    this.nodes = nodes;
    this.seen.clear();
    this.marks.length = this.sounded = 0;
    this.answerAt = -1;
    if (nodes) for (const n of nodes) if (n.broken) this.seen.add(n);
  }

  breakHost(engine: GameEngine | null, time: number): SealCue | null {
    if (!this.nodes || !engine) return null;
    for (const node of this.nodes) {
      if (!node.broken || this.seen.has(node)) continue;
      this.seen.add(node);
      // End-of-turn burns can kill a host *after* its trap has already fired.
      // Ordinary ball hits, rays, blasts and cascades all occur before recall.
      if (!engine.balls.some(b => b.active)) return null;
      this.marks.push({ node, at: time });
      return node.friendly ? 'catch' : 'snap';
    }
    return null;
  }

  /** Bit 1: gate; bit 2: magnet after a wall. From the engine's direct damage
   * callback only. Aiming, mere bounces and the angle relic don't qualify. */
  answer(strike: number, time: number, x: number, y: number): boolean {
    const fresh = strike & 3 & ~this.sounded;
    if (!this.nodes || !fresh) return false;
    this.sounded |= fresh;
    this.hitX = x;
    this.hitY = y;
    this.answerAt = time;
    return true;
  }

  /** A floating minus over the exact same cell reads as "lost the reward". */
  covers(x: number, y: number, time: number): boolean {
    for (const m of this.marks) if (time - m.at < .46 &&
      Math.abs(x - GRID_OFFSET_X - (m.node.col + .5) * CELL_SIZE) < 22 &&
      Math.abs(y - GRID_OFFSET_Y - (m.node.row + .5) * CELL_SIZE) < 22) return true;
    return false;
  }

  draw(c: Ctx, s: GameSnapshot, time: number, gentle: boolean): void {
    if (!this.nodes || this.nodes !== s.protocol?.nodes) return;
    for (const mark of this.marks) {
      const age = time - mark.at;
      if (age >= .46) continue;
      const n = mark.node;
      c.save();
      c.translate(GRID_OFFSET_X + (n.col + .5) * CELL_SIZE, GRID_OFFSET_Y + (n.row + .5) * CELL_SIZE);
      c.globalAlpha = Math.min(1, (.46 - age) / .108);
      const t = gentle ? 1 : 1 - Math.max(0, 1 - age / .155) ** 3;
      // Match the orange angular brackets and the cyan round capture on the host.
      // Open a broken lock, close a collected one. No halo, banner or screen shake.
      const x = n.friendly ? 20 - t * 8 : 10 + t * 8;
      c.lineJoin = c.lineCap = 'round';
      c.beginPath();
      for (const d of [-1, 1]) {
        c.moveTo(d * (x - 5), -11);
        if (n.friendly) c.quadraticCurveTo(d * x, -11, d * x, -6);
        else c.lineTo(d * x, -11);
        c.lineTo(d * x, 11);
        c.lineTo(d * (x - 5), 11);
      }
      ink(c, n.friendly ? '#63fcf2' : '#ff986a', 3);
      c.beginPath();
      if (n.friendly) diamond(c, 0, 0, 7);
      else {
        c.moveTo(-8, 0);
        c.lineTo(-2, 6);
        c.lineTo(9, -7);
      }
      ink(c, n.friendly ? '#a8fff7' : '#ffe5a4', 4);
      c.restore();
    }
    // Reuse the captured diamond at the launcher. A straight line is the gate,
    // a kink is the bank-shot bonus. Lit only by real strike flags on this turn.
    const active = s.protocol.strike & 3;
    if (!active) return;
    const age = time - this.answerAt;
    const echo = gentle ? 0 : Math.max(0, 1 - age / .26);
    if (age < .34) {
      c.save();
      c.lineJoin = 'round';
      c.globalAlpha = Math.min(1, (.34 - age) / .11);
      c.beginPath();
      for (const d of [-1, 1]) diamond(c, this.hitX + d * (16 - 6 * echo ** 3), this.hitY, 4.5);
      ink(c, '#63fcf2', 2.9);
      c.restore();
    }
    c.save();
    c.translate(s.launchX, LAUNCH_Y + 24);
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    diamond(c, 0, 0, 6 + echo * 2);
    const x = 19 + echo * 7;
    for (const d of [-1, 1]) {
      c.moveTo(d * 9, 0);
      if (active & 2) c.lineTo(d * (x - 5), -5);
      c.lineTo(d * x, 0);
    }
    ink(c, '#63fcf2', 3);
    c.restore();
  }
}

function ink(c: Ctx, tint: string, width: number): void {
  c.strokeStyle = '#081627';
  c.lineWidth = width + 4;
  c.stroke();
  c.strokeStyle = tint;
  c.lineWidth = width;
  c.stroke();
}

function diamond(c: Ctx, x: number, y: number, r: number): void {
  c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y);
  c.closePath();
}
