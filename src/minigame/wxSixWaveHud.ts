import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y,
  type GameSnapshot, type SixWavePracticeSnapshot, type Tile } from '../game/types';
import { getArtImage } from '../render/artAssets';
import { type WxHudLayout } from './wxHud';
import { action, box, label, type AddHit } from './wxViews';

/** Read-only short-run state; no account, storage or award API here. */
export type SixWaveView = SixWavePracticeSnapshot;

export interface SixWaveControls {
  start(): void;
  pick(id: string): void;
  retry(): void;
  abandon(): void;
  home(): void;
  legacy(): void;
  pause(paused: boolean): void;
  finishShot(): void;
}
type Ctx = CanvasRenderingContext2D;
type Hit = { x: number; y: number; w: number; h: number; click: () => void };

const AQUA = '#74ffe1';
const ICE = '#d7ecfb';
const VIOLET = '#c5b6ff';
const AMBER = '#ffdc97';
const TITLE = '#f6faff';
const SINK = '#07111e';
const SOFT = '#9cb8d3';
const PANE = '#183151';
const OUTLINE = '#385e7e';
const clamp = (v: number, l: number, h: number): number => Math.max(l, Math.min(h, v));
function roundArea(ctx: Ctx, x: number, y: number, w: number, h: number, color: string | CanvasGradient) {
  box(ctx, x, y, w, h, color, OUTLINE, 20);
}
const humanCount = (n: number): string => Number.isFinite(n) ? Math.max(0, Math.round(n)).toLocaleString('en-US') : '0';

export class WxSixWaveHud {
  private hits: Hit[] = [];
  private paused = false;
  constructor(private readonly controls: SixWaveControls) {}

  reset(): void {
    this.hits = [];
    this.paused = false;
  }

  get isPaused(): boolean { return this.paused; }
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.hits = [];
    this.controls.pause(paused);
  }

  blocks(snapshot: GameSnapshot): boolean {
    return this.paused || (snapshot.phase !== 'AIMING' && snapshot.phase !== 'FIRING');
  }

  tap(x: number, y: number): boolean {
    const hit = this.hits.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (!hit) return false;
    this.hits = [];
    hit.click();
    return true;
  }

  render(ctx: Ctx, layout: WxHudLayout, snapshot: GameSnapshot, tiles: readonly Tile[]): void {
    this.hits = [];
    const { cssWidth: width, cssHeight: height, dpr } = layout;
    const top = Math.max(layout.safeTop + 7, layout.menuBottom + 7);
    const bottom = height - Math.max(8, layout.safeBottom + 7);
    const add: AddHit = (x, y, w, h, click) => this.hits.push({ x, y, w, h, click });
    const trial = snapshot.sixWavePractice;
    ctx.save();
    try {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!trial) {
        this.drawHome(ctx, width, height, top, bottom, add);
      } else if (trial.outcome !== null) {
        this.drawResult(ctx, width, height, top, bottom, add, trial, snapshot);
      } else if (this.paused) {
        const panel = this.panel(ctx, width, height, top, bottom, 200, '短局已暂停', '这局暂留在游戏里。');
        action(ctx, add, panel.x + 17, panel.y + 86, panel.w - 34, 42,
          '继续短局', () => this.setPaused(false), AQUA, SINK, 16);
        action(ctx, add, panel.x + 17, panel.y + 139, panel.w - 34, 42,
          '结束短局', () => this.controls.abandon(), PANE, ICE, 14);
      } else if (trial.choices.length) {
        const panel = this.panel(ctx, width, height, top, bottom, 241, '选一个打法',
          '第 ' + snapshot.wave + ' / ' + trial.totalWaves + ' 波 · 下一发就能试');
        this.drawPauseButton(ctx, add, (width + Math.min(width - 24, 480)) / 2, top);
        for (let i = 0; i < trial.choices.length; i++) {
          const card = trial.choices[i]!;
          const y = panel.y + 80 + i * 70;
          box(ctx, panel.x + 16, y, panel.w - 32, 61, PANE, i ? '#7a72b0' : '#3d978e', 11);
          label(ctx, card.title, panel.x + 30, y + 19, 17, i ? VIOLET : AQUA);
          label(ctx, card.description, panel.x + 30, y + 41, width < 340 ? 12 : 13, ICE, 'left', panel.w - 60);
          add(panel.x + 16, y, panel.w - 32, 61, () => this.controls.pick(card.id));
        }
      } else {
        this.drawRun(ctx, width, top, bottom, layout, add, trial, snapshot, tiles);
      }
    } finally {
      ctx.restore();
    }
  }

  private drawHome(ctx: Ctx, width: number, height: number, top: number, bottom: number, add: AddHit): void {
    const cx = width / 2;
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#091828');
    bg.addColorStop(.6, '#101934');
    bg.addColorStop(1, '#0a1023');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const space = bottom - top;
    const w = Math.min(width - 28, 424);
    const x = (width - w) / 2;
    const bodyH = Math.min(space, clamp(space * .88, 330, 660));
    const y = top + (space - bodyH) / 2;
    const gradient = ctx.createLinearGradient(x, y, x + w, y + bodyH);
    gradient.addColorStop(0, '#19374c');
    gradient.addColorStop(.42, '#142847');
    gradient.addColorStop(1, '#111b33');
    roundArea(ctx, x, y, w, bodyH, gradient);
    const arena = getArtImage('arena_court');
    if (arena) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 2, y + 18, w - 4, bodyH * .45);
      ctx.clip();
      ctx.globalAlpha = .29;
      ctx.drawImage(arena, x + 2, y, w - 4, (w - 4) * 1.6);
      ctx.restore();
    }
    label(ctx, '霓虹爆裂', cx, y + bodyH * .123, clamp(w * .11, 28, 40), TITLE, 'center', w - 28);
    label(ctx, 'N E O N   B U R S T', cx, y + bodyH * .123 + 31, 12, AQUA, 'center', w - 30);

    // A single bank and ball glow express how the short game plays.
    const anchor = y + bodyH * .36;
    const orbit = Math.min(bodyH * .095, w * .19);
    const glow = ctx.createRadialGradient(cx - orbit * .12, anchor, 1, cx, anchor, orbit * 1.8);
    glow.addColorStop(0, 'rgba(68,238,233,.38)');
    glow.addColorStop(1, 'rgba(69,238,233,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 2 * orbit, anchor - 2 * orbit, 4 * orbit, 4 * orbit);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#92e8db';
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(cx + orbit * 1.34, anchor + orbit * .53);
    ctx.lineTo(cx - orbit * 1.24, anchor + orbit * .07);
    ctx.lineTo(cx - orbit * .17, anchor - orbit * .46);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx - orbit * .17, anchor - orbit * .46, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#b5fff0';
    ctx.fill();
    label(ctx, '六波短局', cx, y + bodyH * .52, clamp(w * .085, 22, 30), TITLE, 'center', w - 28);
    label(ctx, '拖动瞄准，松手发射', cx, y + bodyH * .52 + 36, 14, ICE, 'center', w - 28);
    label(ctx, '本机练习 · 不入榜 · 不存进度', cx, y + bodyH * .52 + 59, 11, SOFT, 'center', w - 28);

    const buttonY = y + bodyH - 115;
    action(ctx, add, x + 18, buttonY, w - 36, 49, '开一局', () => this.controls.start(), AQUA, SINK, 18);
    action(ctx, add, x + 18, buttonY + 57, w - 36, 39, '原有模式', () => this.controls.legacy(), PANE, ICE, 14);
  }

  private drawRun(ctx: Ctx, width: number, top: number, bottom: number, layout: WxHudLayout, add: AddHit,
    trial: SixWaveView, snapshot: GameSnapshot, tiles: readonly Tile[]): void {
    const panelW = Math.min(width - 24, 480);
    const left = (width - panelW) / 2;
    const labelsW = panelW - 69;
    // Fixed, separate columns keep the real shield/ball trade readable on narrow screens.
    label(ctx, '第 ' + snapshot.wave + ' / ' + trial.totalWaves + ' 波', left + 3, top + 21, 15, AQUA, 'left', labelsW * .36);
    label(ctx, '护盾 ' + humanCount(snapshot.coreShield), left + labelsW * .48, top + 21, 11, ICE, 'center', labelsW * .20);
    label(ctx, '球 ' + humanCount(snapshot.totalBalls), left + labelsW * .665, top + 21, 11, ICE, 'center', labelsW * .17);
    label(ctx, '得分 ' + humanCount(snapshot.score), left + labelsW * .873, top + 21, 11, ICE, 'center', labelsW * .235);
    this.drawPauseButton(ctx, add, left + panelW, top);
    const isFinal = snapshot.wave === trial.totalWaves;
    const goal = trial.goal;
    if (goal) label(ctx, goal, isFinal ? left + 2 : width / 2, top + 49, 13, ICE,
      isFinal ? 'left' : 'center', panelW - (isFinal ? 60 : 4));
    if (isFinal) label(ctx, '剩 ' + Math.max(0, trial.bossTurnsLimit - trial.bossTurnsUsed) + ' 发',
      left + panelW - 2, top + 49, 12, AMBER, 'right', 57);

    if (snapshot.phase === 'FIRING') {
      action(ctx, add, width / 2 - 58, bottom - 41, 116, 41,
        snapshot.finishingVolley ? '速结中' : '速结',
        snapshot.finishingVolley ? null : () => this.controls.finishShot(), PANE, ICE, 12);
    }
    if (snapshot.phase === 'AIMING' && trial.targetTileId !== null) {
      const tile = tiles.find(t => t.id === trial.targetTileId && t.hp > 0);
      if (tile) {
        const x = layout.offsetX + (GRID_OFFSET_X + tile.col * CELL_SIZE) * layout.scale;
        const y = layout.offsetY + (GRID_OFFSET_Y + tile.row * CELL_SIZE) * layout.scale;
        const w = tile.widthCells * CELL_SIZE * layout.scale;
        const h = tile.heightCells * CELL_SIZE * layout.scale;
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([3, 4]);
        ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
        ctx.setLineDash([]);
      }
    }
  }

  private drawPauseButton(ctx: Ctx, add: AddHit, right: number, top: number): void {
    action(ctx, add, right - 60, top, 60, 42, '暂停', () => this.setPaused(true), PANE, ICE, 13);
  }

  private panel(ctx: Ctx, width: number, height: number, top: number, bottom: number,
    h: number, heading: string, sub: string): { x: number; y: number; w: number } {
    ctx.fillStyle = 'rgba(5, 9, 22, .76)';
    ctx.fillRect(0, 0, width, height);
    const w = Math.min(width - 24, 425);
    const x = (width - w) / 2;
    const y = Math.max(top + 3, (top + bottom - h) / 2);
    const gradient = ctx.createLinearGradient(x, y, x + w, y + h);
    gradient.addColorStop(0, '#193850');
    gradient.addColorStop(1, '#111b32');
    roundArea(ctx, x, y, w, h, gradient);
    ctx.fillStyle = AQUA;
    ctx.fillRect(x + 19, y + 19, 3, 17);
    label(ctx, heading, x + 29, y + 28, 21, TITLE);
    label(ctx, sub, x + 19, y + 55, 12, SOFT, 'left', w - 38);
    return { x, y, w };
  }

  private drawResult(ctx: Ctx, width: number, height: number, top: number, bottom: number, add: AddHit,
    trial: SixWaveView, snapshot: GameSnapshot): void {
    const won = trial.outcome === 'cleared';
    const opened = trial.outcome === 'abandoned';
    const sub = opened ? '已提前结束 · 不计成绩' : '本局得分 ' + humanCount(snapshot.score) + ' · 不入榜';
    const panel = this.panel(ctx, width, height, top, bottom, 231, won ? '六波通关' : '短局结束', sub);
    let fact: string;
    if (trial.outcome === 'failed' && trial.failureReason === 'boss-remaining') {
      fact = humanCount(trial.bossTurnsUsed) + ' 发已用完，首领没有击破。';
    } else if (trial.outcome === 'failed' && trial.failureReason === 'target-unavailable') {
      fact = '最后目标未出现，这局不计成绩。';
    } else if (trial.outcome === 'failed' && trial.failureReason === 'defense-depleted') {
      fact = trial.breaches > 0
        ? '防线被突破 ' + humanCount(trial.breaches) + ' 次。'
        : '核心耐久已耗尽。';
    } else if (opened) {
      fact = '这一局出手 ' + humanCount(trial.turns) + ' 次。';
    } else if (snapshot.maxCombo > 0) {
      fact = '这一局最高 ' + humanCount(snapshot.maxCombo) + ' 连击。';
    } else {
      fact = '这一局击破 ' + humanCount(trial.bricksDestroyed) + ' 块。';
    }
    label(ctx, fact, panel.x + panel.w / 2, panel.y + 99, 16, won ? AQUA : ICE, 'center', panel.w - 30);
    action(ctx, add, panel.x + 17, panel.y + 128, panel.w - 34, 43, '同盘再试', () => this.controls.retry(), AQUA, SINK, 16);
    action(ctx, add, panel.x + 17, panel.y + 181, panel.w - 34, 35, '今天到这', () => this.controls.home(), PANE, ICE, 14);
  }
}
