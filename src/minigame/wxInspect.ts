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
// Keep normal touch noise (e.g. 3/4 px drift), but let a fine 7 px
// correction own the gesture before the information card takes over.
const MOVE_CANCEL_PX = 7;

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
    // The board and HUD share a canvas. Clearing the hole would erase
    // the very tile being inspected, leaving a black square on devices.
    const left = Math.max(0, tx - 2), right = Math.min(BOARD_WIDTH, tx + tw + 2);
    const top = Math.max(0, ty - 2), bottom = Math.min(BOARD_HEIGHT, ty + th + 2);
    ctx.fillRect(0, 0, BOARD_WIDTH, top);
    ctx.fillRect(0, bottom, BOARD_WIDTH, BOARD_HEIGHT - bottom);
    ctx.fillRect(0, top, left, bottom - top);
    ctx.fillRect(right, top, BOARD_WIDTH - right, bottom - top);
    ctx.strokeStyle = info.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(tx - 2, ty - 2, tw + 4, th + 4);
    ctx.restore();

    const cardW = 372;
    const cardX = (BOARD_WIDTH - cardW) / 2;
    const innerW = cardW - 28;
    const hasBadges = info.badges.length > 0;
    const hasNode = Boolean(info.nodeSection);
    const extraMech = info.mechanics.slice(0, 2);

    const cardH=48+(hasBadges?28:0)+(hasNode?60:0)+extraMech.length*21+50+78;
    const below=ty+th+9, above=ty-cardH-9, last=BOARD_HEIGHT-cardH-8;
    const cardY=(above<8 || ty+th/2<BOARD_HEIGHT/2)
      ? Math.min(last,Math.max(below,208)) : Math.min(last,above);

    box(ctx, cardX, cardY, cardW, cardH, '#121832', info.accent, 15);

    // Row 1: Title + HP/Shield
    label(ctx, info.title, cardX + 14, cardY + 23, 19, '#ffffff', 'left', 180);
    const stat = [info.hpText, info.shieldText].filter(Boolean).join(' · ') || info.subtitle;
    label(ctx, stat, cardX + cardW - 14, cardY + 23, 15, '#ffd985', 'right', 155);

    let y = cardY + 47;

    // Optional compact badges (max 4)
    if (hasBadges) {
      let bx = cardX + 14;
      for (const b of info.badges.slice(0, 4)) {
        const bw = Math.min(78, Math.max(42, b.length * 13 + 12));
        if (bx + bw > cardX + cardW - 14) break;
        box(ctx, bx, y - 6, bw, 21, '#232e54', '#4d6499', 6);
        label(ctx, b, bx + bw / 2, y + 4, 12.5, '#dce8ff', 'center', bw - 6);
        bx += bw + 5;
      }
      y += 28;
    }

    // Optional Trap Strip (ultra-concise 2 lines)
    if (info.nodeSection) {
      const ns = info.nodeSection;
      const nAccent = ns.alignment === 'friendly' ? '#58f8e0' : ns.alignment === 'inverted' ? '#e879ff' : '#ff8362';
      const nBg = ns.alignment === 'friendly' ? '#123442' : ns.alignment === 'inverted' ? '#361b47' : '#382032';
      box(ctx, cardX + 12, y - 2, cardW - 24, 52, nBg, nAccent, 9);
      label(ctx, ns.title, cardX + 20, y + 12, 15.5, nAccent, 'left', cardW - 40);
      label(ctx, `${ns.trigger} → ${ns.effect}`, cardX + 20, y + 35, 15, '#ffffff', 'left', innerW - 12);
      y += 60;
    }

    // Core mechanics (max 2 short lines)
    for (const m of extraMech) {
      label(ctx, '• ' + m, cardX + 14, y + 6, 15, '#e4eeff', 'left', innerW);
      y += 21;
    }

    // Danger & Counterplay (1 line each, high contrast)
    label(ctx, `⚠ ${info.consequence}`, cardX + 14, y + 11, 15.5, '#ff9c8a', 'left', innerW);
    label(ctx, `✓ ${info.counterTip}`, cardX + 14, y + 33, 16, '#c4ff6b', 'left', innerW);

    // Large enough to cancel or close reliably on a short phone.
    const btnY = cardY + cardH - 73;
    if (onOpenCodex) {
      action(ctx, addHit, cardX + 14, btnY, 128, 62, '百科图鉴', () => {
        this.close();
        onOpenCodex();
      }, '#233054', '#8ef6ff', 17);
      action(ctx, addHit, cardX + 151, btnY, cardW - 165, 62, '关闭', () => this.close(), '#58f8e0', '#101426', 18);
    } else {
      action(ctx, addHit, cardX + 14, btnY, cardW - 28, 62, '关闭', () => this.close(), '#58f8e0', '#101426', 18);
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
  quiet=false,
): void {
  let cardY = 478;
  if (tip.highlightColRow) {
    const { col, row, widthCells, heightCells } = tip.highlightColRow;
    const hx = GRID_OFFSET_X + col * CELL_SIZE;
    const hy = GRID_OFFSET_Y + row * CELL_SIZE;
    const hw = widthCells * CELL_SIZE;
    const hh = heightCells * CELL_SIZE;
    const pulse = quiet ? 1 : 0.55 + 0.45 * Math.sin(Date.now() / 220);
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
  const cardH = 76;

  box(ctx, cardX, cardY, cardW, cardH, 'rgba(15, 22, 46, 0.96)', tip.accent, 13);
  box(ctx, cardX + 10, cardY + 12, 4, 52, tip.accent, undefined, 2);

  const body=tip.id==='boss_w15'?'先拆橙标，最后阶段用大招':
    tip.id==='oath_intro'?'完成得本局奖励，失败受 1 伤':tip.body;
  label(ctx, tip.title, cardX + 22, cardY + 24, 16, tip.accent, 'left', 182);
  label(ctx, body, cardX + 22, cardY + 52, 14.5, '#ffffff', 'left', 182);

  action(ctx,addHit,cardX+210,cardY+8,78,60,'不再提示',onSkipAll,'#232d4e','#c7d7fa',15);
  action(ctx,addHit,cardX+296,cardY+8,63,60,'懂了',onDismiss,tip.accent,'#101426',17);
}
