import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CELL_SIZE,
  GRID_COLS,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GRID_ROWS,
  type GameSnapshot,
  type Tile,
} from '../game/types';
import { inspectTileAt, type TileInspectInfo } from '../game/mechanics';
import type { ProtocolTipDef } from '../game/protocolTutorial';
import { action, box, label, type AddHit } from './wxViews';

type Ctx = CanvasRenderingContext2D;

const HOLD_MS = 300;
const MOVE_CANCEL_PX = 14;

export class BoardInspector {
  private pending: {
    touchId: number;
    startX: number;
    startY: number;
    startAt: number;
    info: TileInspectInfo;
  } | null = null;
  private activeInfo: TileInspectInfo | null = null;
  private holdTriggered = false;

  get isOpen(): boolean {
    return this.activeInfo !== null;
  }

  get isPending(): boolean {
    return this.pending !== null;
  }

  getInfo(): TileInspectInfo | null {
    return this.activeInfo;
  }

  close(): void {
    this.activeInfo = null;
    this.pending = null;
    this.holdTriggered = false;
  }

  beginPress(
    touchId: number,
    clientX: number,
    clientY: number,
    logicalX: number,
    logicalY: number,
    tiles: readonly Tile[],
    snapshot: GameSnapshot,
    now = Date.now(),
  ): boolean {
    if (this.activeInfo) {
      this.close();
      return true;
    }
    const col = Math.floor((logicalX - GRID_OFFSET_X) / CELL_SIZE);
    const row = Math.floor((logicalY - GRID_OFFSET_Y) / CELL_SIZE);
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
      this.pending = null;
      return false;
    }
    const info = inspectTileAt(tiles, col, row, snapshot);
    if (!info) {
      this.pending = null;
      return false;
    }
    this.pending = { touchId, startX: clientX, startY: clientY, startAt: now, info };
    this.holdTriggered = false;
    return false;
  }

  onMove(touchId: number, clientX: number, clientY: number): boolean {
    if (this.activeInfo) return true;
    if (!this.pending || this.pending.touchId !== touchId) return false;
    const dx = clientX - this.pending.startX;
    const dy = clientY - this.pending.startY;
    if (dx * dx + dy * dy >= MOVE_CANCEL_PX * MOVE_CANCEL_PX) {
      this.pending = null;
      return false;
    }
    return false;
  }

  tick(now = Date.now()): boolean {
    if (!this.pending || this.activeInfo) return false;
    if (now - this.pending.startAt >= HOLD_MS) {
      this.activeInfo = this.pending.info;
      this.holdTriggered = true;
      this.pending = null;
      return true;
    }
    return false;
  }

  endPress(touchId: number): boolean {
    if (this.pending && this.pending.touchId === touchId) {
      this.pending = null;
    }
    if (this.holdTriggered) {
      this.holdTriggered = false;
      return true;
    }
    return this.activeInfo !== null;
  }

  cancel(): void {
    this.pending = null;
    this.holdTriggered = false;
  }

  /**
   * Glanceable 1-second card: Title + HP/Shield + optional Trap Strip + 2 key action lines.
   */
  draw(ctx: Ctx, addHit: AddHit, onOpenCodex?: () => void): void {
    const info = this.activeInfo;
    if (!info) return;

    const tx = GRID_OFFSET_X + info.col * CELL_SIZE;
    const ty = GRID_OFFSET_Y + info.row * CELL_SIZE;
    const tw = info.widthCells * CELL_SIZE;
    const th = info.heightCells * CELL_SIZE;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 24, 0.42)';
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    ctx.clearRect(tx - 2, ty - 2, tw + 4, th + 4);
    ctx.strokeStyle = info.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(tx - 2, ty - 2, tw + 4, th + 4);
    ctx.restore();

    const cardW = 356;
    const cardX = (BOARD_WIDTH - cardW) / 2;
    const innerW = cardW - 28;
    const hasBadges = info.badges.length > 0;
    const hasNode = Boolean(info.nodeSection);
    const extraMech = info.mechanics.slice(0, 2);

    const cardH =
      44 +
      (hasBadges ? 24 : 0) +
      (hasNode ? 54 : 0) +
      extraMech.length * 18 +
      44 +
      40;

    const tileCenterY = ty + th / 2;
    let cardY: number;
    if (tileCenterY < BOARD_HEIGHT * 0.46) {
      cardY = Math.min(BOARD_HEIGHT - cardH - 22, Math.max(ty + th + 16, 220));
    } else {
      cardY = Math.max(28, Math.min(ty - cardH - 16, BOARD_HEIGHT - cardH - 22));
    }

    box(ctx, cardX, cardY, cardW, cardH, '#121832', info.accent, 15);

    // Row 1: Title + HP/Shield
    label(ctx, info.title, cardX + 14, cardY + 21, 16, '#ffffff', 'left', 180);
    const stat = [info.hpText, info.shieldText].filter(Boolean).join(' · ') || info.subtitle;
    label(ctx, stat, cardX + cardW - 14, cardY + 21, 12.5, '#ffd985', 'right', 155);

    let y = cardY + 42;

    // Optional compact badges (max 4)
    if (hasBadges) {
      let bx = cardX + 14;
      for (const b of info.badges.slice(0, 4)) {
        const bw = Math.min(78, Math.max(42, b.length * 11 + 12));
        if (bx + bw > cardX + cardW - 14) break;
        box(ctx, bx, y - 6, bw, 18, '#232e54', '#4d6499', 6);
        label(ctx, b, bx + bw / 2, y + 3, 10, '#dce8ff', 'center', bw - 6);
        bx += bw + 5;
      }
      y += 24;
    }

    // Optional Trap Strip (ultra-concise 2 lines)
    if (info.nodeSection) {
      const ns = info.nodeSection;
      const nAccent = ns.alignment === 'friendly' ? '#58f8e0' : ns.alignment === 'inverted' ? '#e879ff' : '#ff8362';
      const nBg = ns.alignment === 'friendly' ? '#123442' : ns.alignment === 'inverted' ? '#361b47' : '#382032';
      box(ctx, cardX + 12, y - 2, cardW - 24, 46, nBg, nAccent, 9);
      label(ctx, ns.title, cardX + 20, y + 12, 12.5, nAccent, 'left', cardW - 40);
      label(ctx, `${ns.trigger} → ${ns.effect}`, cardX + 20, y + 31, 12, '#ffffff', 'left', innerW - 12);
      y += 54;
    }

    // Core mechanics (max 2 short lines)
    for (const m of extraMech) {
      label(ctx, '• ' + m, cardX + 14, y + 4, 12, '#e4eeff', 'left', innerW);
      y += 18;
    }

    // Danger & Counterplay (1 line each, high contrast)
    label(ctx, `⚠ ${info.consequence}`, cardX + 14, y + 8, 12, '#ff9c8a', 'left', innerW);
    label(ctx, `✓ ${info.counterTip}`, cardX + 14, y + 27, 12.5, '#c4ff6b', 'left', innerW);

    // Compact footer
    const btnY = cardY + cardH - 36;
    if (onOpenCodex) {
      action(ctx, addHit, cardX + 14, btnY, 96, 28, '百科图鉴', () => {
        this.close();
        onOpenCodex();
      }, '#233054', '#8ef6ff', 11.5);
      action(ctx, addHit, cardX + 118, btnY, cardW - 132, 28, '关闭', () => this.close(), '#58f8e0', '#101426', 12);
    } else {
      action(ctx, addHit, cardX + 14, btnY, cardW - 28, 28, '关闭', () => this.close(), '#58f8e0', '#101426', 12);
    }
  }
}

/**
 * Compact 1-line glanceable tutorial strip (~68px tall, zero prose).
 */
export function drawProtocolTutorialBanner(
  ctx: Ctx,
  tip: ProtocolTipDef,
  addHit: AddHit,
  onDismiss: () => void,
  onSkipAll: () => void,
): void {
  let cardY = 478;
  if (tip.highlightColRow) {
    const { col, row, widthCells, heightCells } = tip.highlightColRow;
    const hx = GRID_OFFSET_X + col * CELL_SIZE;
    const hy = GRID_OFFSET_Y + row * CELL_SIZE;
    const hw = widthCells * CELL_SIZE;
    const hh = heightCells * CELL_SIZE;
    const pulse = 0.55 + 0.45 * Math.sin(Date.now() / 220);
    ctx.save();
    ctx.strokeStyle = tip.accent;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 3.2;
    ctx.strokeRect(hx - 3, hy - 3, hw + 6, hh + 6);
    ctx.restore();
    if (hy + hh > 440) cardY = 86;
  }

  const cardW = 368;
  const cardX = (BOARD_WIDTH - cardW) / 2;
  const cardH = 66;

  box(ctx, cardX, cardY, cardW, cardH, 'rgba(15, 22, 46, 0.96)', tip.accent, 13);
  box(ctx, cardX + 10, cardY + 12, 4, 42, tip.accent, undefined, 2);

  label(ctx, tip.title, cardX + 22, cardY + 22, 13.5, tip.accent, 'left', 218);
  label(ctx, tip.body, cardX + 22, cardY + 44, 12.5, '#ffffff', 'left', 228);

  action(ctx, addHit, cardX + cardW - 118, cardY + 18, 44, 30, '跳过', onSkipAll, '#232d4e', '#9cb2dc', 11);
  action(ctx, addHit, cardX + cardW - 68, cardY + 18, 58, 30, '懂了', onDismiss, tip.accent, '#101426', 12);
}
