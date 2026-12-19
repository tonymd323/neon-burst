import { AIM_NAME,type AimKind } from './wxPlaythrough';
import { buttonKey } from './wxGuestPress';
import { drawNewPracticeMark, type NewPracticeMark } from './wxMilestones';
import {
  CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type Tile,
} from '../practice/p2/game/types';
import type { WxHudLayout } from './wxHud';
import { action, box, label, type AddHit } from './wxViews';

export interface WxWeeklyShotRow {
  readonly issueId: string;
  readonly shotLimit?: number;
  readonly title: string;
  readonly best: number | null;
}

export interface WxWeeklyShotDetail {
  readonly title: string;
  readonly hint: string;
  readonly targetTileId: number | null;
  readonly targetHp: number;
  readonly targetMaxHp: number;
  readonly shotsUsed: number;
  readonly shotLimit: number;
  readonly outcome: 'cleared' | 'failed' | 'abandoned' | null;
  readonly failureReason: 'shots-exhausted' | 'target-unavailable' | null;
}

export type WxWeeklyShotScreen =
  | { readonly kind: 'picker'; readonly rows: readonly WxWeeklyShotRow[] }
  | {
    readonly kind: 'play';
    readonly issueId: string;
    readonly shot: WxWeeklyShotDetail;
    readonly method?:AimKind|null;
    readonly mark?: NewPracticeMark | null;
    readonly best: number | null;
    readonly saved: boolean;
    readonly saveUnavailable: boolean;
    readonly firing: boolean;
    readonly finishing: boolean;
  };

export interface WxWeeklyShotControls {
  open(index: number): void;
  closePicker(): void;
  pause(paused: boolean): void;
  abandon(): void;
  retry(): void;
  advance?():void;
  returnToPicker(): void;
  finishShot(): void;
}

type Ctx = CanvasRenderingContext2D;
type Hit = { x: number; y: number; w: number; h: number; onTap: () => void };
const MINT = '#c4ff54';
const TEXT = '#f3f8ff';
const SOFT = '#b5cfe7';
const DIM = '#8cabc4';
const PANEL = '#16283c';
const BORDER = '#3a5f80';
const INK = '#071822';
const GOLD = '#ffdc98';
const number = (v: number) => Math.max(0, Math.trunc(v));
const bestText = (best: number | null) => best === null ? '暂无本机纪录' : '本机最少 ' + number(best) + ' 杆';
const CTA = ['挑战本周', '挑战上周', '挑战上上周'];

export class WxWeeklyShotHud {
  private hits: Hit[] = [];
  private paused = false;

  constructor(private readonly controls: WxWeeklyShotControls) {}

  get isPaused(): boolean { return this.paused; }

  reset(): void {
    this.hits = [];
    this.paused = false;
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.hits = [];
    this.controls.pause(paused);
  }

  buttonAt(x:number,y:number): string | null {
    const key=buttonKey(this.hits,x,y);
    return key && (this.paused ? 'paused' : 'active') + ':' + key;
  }
  tap(x: number, y: number): boolean {
    const hit = this.hits.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    if (!hit) return false;
    this.hits = [];
    hit.onTap();
    return true;
  }

  render(c: Ctx, layout: WxHudLayout, screen: WxWeeklyShotScreen, tiles: readonly Tile[]): void {
    this.hits = [];
    const { cssWidth: w, cssHeight: h, dpr } = layout;
    const top = Math.max(layout.safeTop + 7, layout.menuBottom + 7);
    const bottom = h - Math.max(8, layout.safeBottom + 7);
    const add: AddHit = (x, y, hitW, hitH, onTap) => this.hits.push({ x, y, w: hitW, h: hitH, onTap });
    c.save();
    try {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (screen.kind === 'picker') {
        this.picker(c, w, h, top, bottom, add, screen.rows);
      } else if (screen.shot.outcome) {
        this.result(c, w, h, top, bottom, add, screen);
      } else if (this.paused) {
        const panel = this.plate(c, w, h, top, bottom, 190, '已暂停本题');
        label(c, '离开不会留存这次中途进度。', panel.x + 19, panel.y + 55, 12, SOFT);
        action(c, add, panel.x + 17, panel.y + 78, panel.w - 34, 44,
          '继续本题', () => this.setPaused(false), MINT, INK, 15);
        action(c, add, panel.x + 17, panel.y + 132, panel.w - 34, 43,
          '结束本题', () => this.controls.abandon(), PANEL, TEXT, 14);
      } else {
        this.play(c, layout, top, bottom, add, screen, tiles);
      }
    } finally {
      c.restore();
    }
  }

  private picker(c: Ctx, w: number, h: number, top: number, bottom: number, add: AddHit,
    rows: readonly WxWeeklyShotRow[]): void {
    const full = c.createLinearGradient(0, 0, w, h);
    full.addColorStop(0, '#09182a');
    full.addColorStop(1, '#0b1124');
    c.fillStyle = full;
    c.fillRect(0, 0, w, h);
    const rowH = Math.max(53, Math.min(75, Math.floor((bottom - top - 161) / 3)));
    const panel = this.plate(c, w, h, top, bottom, 156 + rows.length * (rowH + 8), '本周一杆', false);
    label(c, rows.length ? '松手算 1 杆，限杆内击破标靶' : '没有可用题目，请检查设备日期', panel.x + 19, panel.y + 55, 13, SOFT, 'left', panel.w - 38);
    label(c, rows.length ? '禅意瞄准练习 · 北京时间周一换题' : '校准时间后重新打开题页', panel.x + 19, panel.y + 73, 11, DIM, 'left', panel.w - 38);

    rows.forEach((row, i) => {
      const x = panel.x + 13, y = panel.y + 91 + i * (rowH + 8), width = panel.w - 26;
      box(c, x, y, width, rowH, i === 0 ? '#173e4d' : PANEL, i === 0 ? '#4d9c94' : BORDER, 12);
      label(c, i === 0 ? '本周' : '历史', x + 11, y + 14, 11, i === 0 ? MINT : DIM, 'left', 29);
      label(c, row.issueId, x + 42, y + 14, 11, DIM, 'left', 82);
      label(c, bestText(row.best), x + width - 11, y + 14, 11, SOFT, 'right', 112);
      label(c, row.title, x + 11, y + rowH * .69, 16, TEXT, 'left', width - (row.shotLimit ? 161 : 111));
      if (row.shotLimit) label(c,'限 '+row.shotLimit+' 杆',x+width-105,y+rowH*.69,11,GOLD,'right',48);
      const caption = CTA[i];
      if (caption) {
        const buttonW = 87, left = x + width - buttonW - 9;
        box(c, left, y + rowH * .69 - 14, buttonW, 28, i === 0 ? MINT : '#263b58', undefined, 7);
        label(c, caption, left + buttonW / 2, y + rowH * .69, 12, i === 0 ? INK : TEXT, 'center', buttonW - 8);
        add(x, y, width, rowH, () => this.controls.open(i));
      }
    });

    action(c, add, panel.x + 13, panel.y + 100 + rows.length * (rowH + 8), panel.w - 26, 43,
      '返回禅意入口', () => this.controls.closePicker(), PANEL, TEXT, 14);
  }

  private play(c: Ctx, layout: WxHudLayout, top: number, bottom: number, add: AddHit,
    screen: Extract<WxWeeklyShotScreen, { kind: 'play' }>, tiles: readonly Tile[]): void {
    const { shot } = screen, w = Math.min(layout.cssWidth - 24, 460), left = (layout.cssWidth - w) / 2;
    const available = w - 70;
    label(c, '剩 ' + number(shot.shotLimit - shot.shotsUsed) + ' 杆', left + 3, top + 21, 15, MINT, 'left', available * .43);
    label(c, '标靶 ' + number(shot.targetHp) + '/' + number(shot.targetMaxHp),
      left + available - 4, top + 21, 13, GOLD, 'right', available * .54);
    action(c, add, left + w - 60, top, 60, 42, '暂停', () => this.setPaused(true), PANEL, TEXT, 13);
    label(c, shot.hint, layout.cssWidth / 2, top + 49, 13, TEXT, 'center', w - 12);

    const target = tiles.find(tile => tile.id === shot.targetTileId && tile.hp > 0);
    if (target) {
      const x = layout.offsetX + (GRID_OFFSET_X + target.col * CELL_SIZE) * layout.scale;
      const y = layout.offsetY + (GRID_OFFSET_Y + target.row * CELL_SIZE) * layout.scale;
      const tileW = target.widthCells * CELL_SIZE * layout.scale;
      const tileH = target.heightCells * CELL_SIZE * layout.scale;
      c.strokeStyle = GOLD;
      c.lineWidth = 1.6;
      c.setLineDash([3, 4]);
      c.strokeRect(x + 1, y + 1, tileW - 2, tileH - 2);
      c.setLineDash([]);
    }
    if (screen.firing) {
      label(c, bestText(screen.best), left + 2, bottom - 20, 12, SOFT, 'left', w - 100);
      action(c, add, left + w - 88, bottom - 41, 88, 41, screen.finishing ? '速结中' : '速结',
        screen.finishing ? null : () => this.controls.finishShot(), PANEL, TEXT, 13);
    } else {
      label(c, bestText(screen.best), layout.cssWidth / 2, bottom - 20, 12, SOFT, 'center', w - 12);
    }
  }

  private result(c: Ctx, w: number, h: number, top: number, bottom: number, add: AddHit,
    screen: Extract<WxWeeklyShotScreen, { kind: 'play' }>): void {
    const { shot } = screen;
    let title = '本题未通过';
    let cause: string;
    if (shot.outcome === 'cleared') {
      title = '本题通过';
      cause = '用了 ' + number(shot.shotsUsed) + ' 杆击破标靶。';
    } else if (shot.outcome === 'abandoned') {
      title = '已结束本题';
      cause = '主动退出，本次不计成绩。';
    } else if (shot.failureReason === 'shots-exhausted') {
      cause = number(shot.shotsUsed) + ' 杆已用完，标靶没有击破。';
    } else {
      cause = '标靶异常，本次不计成绩。';
    }
    const advance = shot.outcome === 'cleared' && this.controls.advance;
    const method = screen.method;
    const panel = this.plate(c, w, h, top, bottom, advance ? 290 : 236, title);
    drawNewPracticeMark(c, add, screen.mark, panel.x + panel.w - 14, panel.y + 7, panel.w - 146);
    label(c, shot.title + ' · ' + screen.issueId, panel.x + 19, panel.y + 59, 12, DIM, 'left', panel.w - 38);
    label(c, cause, panel.x + 19, panel.y + 83, 15, TEXT, 'left', panel.w - 38);
    const best = screen.saved ? bestText(screen.best) + '（新纪录）'
      : screen.saveUnavailable && screen.best === null ? '本次未保存本机纪录'
      : screen.saveUnavailable ? bestText(screen.best) + '，本次未保存'
      : bestText(screen.best);
    label(c, best, panel.x + 19, panel.y + 108, 13, screen.saved ? MINT : SOFT, 'left', panel.w - 38);
    if (advance) {
      const cta = method ? '用「' + AIM_NAME[method] + '」打禅意' : '接着玩禅意';
      action(c,add,panel.x+17,panel.y+130,panel.w-34,48,cta,advance,MINT,INK,15);
      label(c,method ? '进原禅意局复现这一杆，只记录正式命中' : '自由开局，不限打法',
        panel.x+panel.w/2,panel.y+197,12,SOFT,'center',panel.w-36);
      action(c,add,panel.x+17,panel.y+216,(panel.w-45)/2,48,'同题重试',this.controls.retry,PANEL,TEXT,14);
      action(c,add,panel.x+(panel.w+11)/2,panel.y+216,(panel.w-45)/2,48,'返回题页',this.controls.returnToPicker,PANEL,TEXT,14);
      return;
    }
    action(c, add, panel.x + 17, panel.y + 130, panel.w - 34, 43,
      '同题重试', () => this.controls.retry(), MINT, INK, 15);
    action(c, add, panel.x + 17, panel.y + 184, panel.w - 34, 40,
      '返回题页', () => this.controls.returnToPicker(), PANEL, TEXT, 14);
  }

  private plate(c: Ctx, w: number, h: number, top: number, bottom: number, height: number,
    heading: string, dim = true): { x: number; y: number; w: number } {
    if (dim) {
      c.fillStyle = 'rgba(5,10,20,.79)';
      c.fillRect(0, 0, w, h);
    }
    const width = Math.min(w - 24, 432), x = (w - width) / 2;
    const y = Math.max(top + 1, (top + bottom - height) / 2);
    box(c, x, y, width, height, '#101f39', BORDER, 19);
    label(c, heading, x + 19, y + 29, 23, TEXT, 'left', width - 38);
    return { x, y, w: width };
  }
}
