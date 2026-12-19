import { BOARD_HEIGHT, BOARD_WIDTH, LAUNCH_Y } from '../game/types';
import type { WxTouch } from './wxShim';

type Point = { x: number; y: number };
type Sample = { id: number; clientX: number; clientY: number; point: Point | null };

// This is screen-space lift tolerance, not a dead zone. Every move, including
// subpixel corrections, updates the actual aim. No smoothing or target snapping.
const LIFT_SLOP_PX = 6;
const insideBoard = (p: Point) =>
  p.x >= 0 && p.x <= BOARD_WIDTH && p.y >= 0 && p.y <= BOARD_HEIGHT;
const inAimArea = (p: Point) => insideBoard(p) && p.y < LAUNCH_Y - 10;
const finiteTouch = (t: WxTouch) => Number.isFinite(t.clientX) && Number.isFinite(t.clientY);

/** One finger, one launch. An empty margin is not an invisible fire button.
 * Starting on the launcher is allowed; dragging back there always cancels. */
export class AimTouch {
  private last: Sample | null = null;

  get active(): boolean { return !!this.last; }
  get id(): number | null { return this.last?.id ?? null; }
  get point(): Point | null { return this.last?.point ?? null; }

  begin(t: WxTouch, p: Point): boolean {
    if (this.last || !insideBoard(p) || !finiteTouch(t)) return false;
    this.sample(t, p);
    return true;
  }

  move(t: WxTouch, p: Point): Point | null {
    if (this.id !== t.identifier) return null;
    this.sample(t, p);
    return this.point;
  }

  release(t: WxTouch, p: Point): Point | null {
    const last = this.last;
    if (!last || last.id !== t.identifier) return null;
    this.cancel();
    // A deliberate cancellation always wins, even inside lift tolerance.
    if (!inAimArea(p) || !finiteTouch(t)) return null;
    const dx = t.clientX - last.clientX, dy = t.clientY - last.clientY;
    // Some devices deliver the last stroke only with touchend. Keep large
    // changes, but never turn lift wobble into a different shot or a re-arm.
    return dx * dx + dy * dy <= LIFT_SLOP_PX * LIFT_SLOP_PX ? last.point : p;
  }

  cancel(): void { this.last = null; }

  private sample(t: WxTouch, p: Point): void {
    this.last = {
      id: t.identifier, clientX: t.clientX, clientY: t.clientY,
      point: finiteTouch(t) && inAimArea(p) ? p : null,
    };
  }
}
