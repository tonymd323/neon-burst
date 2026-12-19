import type { DirectHit } from '../game/engine';
import { BOARD_WIDTH, GRID_OFFSET_Y, LAUNCH_Y, type GameSnapshot } from '../game/types';

/** A reference height, not a recommended shot. No aiming, scoring or save state. */
export class BankEtch {
  private last: DirectHit | null = null;
  private time = 0;

  /** Called by the renderer on launch and on leaving a run. */
  reset(): void { this.last = null; }

  hit(source: DirectHit, t: number): void {
    if (!source.bank || !source.first || !source.wallBounced || this.last) return;
    this.last = source;
    this.time = t;
  }

  draw(ctx: CanvasRenderingContext2D, s: GameSnapshot, t: number,
    aimX: number | null, quiet: boolean): void {
    const p = this.last?.bank;
    if (!p || s.mode !== 'roguelite' || (s.phase !== 'AIMING' && s.phase !== 'FIRING')) return;
    const left = p.x < BOARD_WIDTH / 2;
    const wall = s.protocol?.wall ?? 0;
    if (p.y <= GRID_OFFSET_Y || p.y >= LAUNCH_Y - 20 ||
      (wall && (wall < 0) === left)) return;
    const comparing = aimX !== null;
    if (comparing && (left ? aimX > 10 : aimX < BOARD_WIDTH - 10)) return;
    // Stamp at the measured height; never project a second path into the board.
    const fired = s.phase === 'FIRING';
    const boosted = this.last?.wallBoost;
    const pulse = !quiet && fired ? Math.max(0, 1 - (t - this.time) / .45) : 0;
    const edge = Math.max(10, (left ? p.x : BOARD_WIDTH - p.x) + 4);
    const ink = boosted ? '#ffe581' : '#abf5ff';
    ctx.save();
    ctx.translate(left ? 0 : BOARD_WIDTH, p.y);
    if (!left) ctx.scale(-1, 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha *= comparing ? .98 : (boosted ? .82 : .68) + (boosted ? .16 : .3) * pulse;
    ctx.beginPath();
    ctx.moveTo(4, 0); ctx.lineTo(18 + 4 * pulse, 0);
    ctx.moveTo(4, -4); ctx.lineTo(edge, 0); ctx.lineTo(4, 4);
    ctx.lineWidth = 6; ctx.strokeStyle = '#091125'; ctx.stroke();
    ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.stroke();
    if (boosted && fired) {
      // A single cut of warm foil, only after the wall build's damage branch.
      // Draw the bolt directly so there is no dependency on emoji fonts.
      ctx.translate(19 + 4 * pulse, 0);
      const scale = .93 + pulse * .31;
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.moveTo(6, -10); ctx.lineTo(-4, 1); ctx.lineTo(1, 1);
      ctx.lineTo(-2, 10); ctx.lineTo(10, -2); ctx.lineTo(4, -2);
      ctx.closePath();
      ctx.lineWidth = 3; ctx.strokeStyle = '#2c1531'; ctx.stroke();
      ctx.fillStyle = ink; ctx.fill();
    }
    ctx.restore();
  }
}
