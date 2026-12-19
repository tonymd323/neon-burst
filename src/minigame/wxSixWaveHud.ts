import { drawEmblem } from '../render/emblems';
import { DRILL_SKILLS, drillPerkName, isDrillSkill, type DrillSkill } from './wxPlaythrough';
import { buttonKey } from './wxGuestPress';
import { drawNewPracticeMark, type NewPracticeMark, type SixBestReceipt } from './wxMilestones';
import { pendingBreach } from '../practice/p2/game/board';
import { CELL_SIZE, GRID_COLS, GRID_OFFSET_X, GRID_OFFSET_Y,
  type GameSnapshot, type SixWavePracticeSnapshot, type Tile } from '../practice/p2/game/types';
import { type WxHudLayout } from './wxHud';
import { action, box, label, type AddHit } from './wxViews';

/** Read-only short-run state; no account, storage or award API here. */
export type SixWaveView = SixWavePracticeSnapshot;
export type SixWaveReceipt = { best: SixBestReceipt | null; mark: NewPracticeMark | null };

export interface SixWaveControls {
  pick(id: string): void;
  retry(): void;
  abandon(): void;
  home(): void;
  pause(paused: boolean): void;
  finishShot(): void;
  link?():string|null;
  advance?():void;
}
type Ctx = CanvasRenderingContext2D;
type Hit = { x: number; y: number; w: number; h: number; click: () => void };

const AQUA = '#ff9bc9';
const ICE = '#d7ecfb';
const VIOLET = '#c5b6ff';
const AMBER = '#ffdc97';
const TITLE = '#f6faff';
const SINK = '#07111e';
const SOFT = '#9cb8d3';
const PANE = '#281e49';
const OUTLINE = '#6a4269';
function roundArea(ctx: Ctx, x: number, y: number, w: number, h: number, color: string | CanvasGradient) {
  box(ctx, x, y, w, h, color, OUTLINE, 20);
}
const humanCount = (n: number): string => Number.isFinite(n) ? Math.max(0, Math.round(n)).toLocaleString('en-US') : '0';

const effect: Record<DrillSkill, string> = {
  'hold-line': '护盾上限也加一，一击拆掉整层盾',
  breach: '击碎目标后，球能再穿一层',
  splash: '打碎一只，用碎片溅伤旁边的怪',
  split: '多一颗斜射的侧球，能打到旁边',
};

// Use live, surviving geometry. A prior enemy may occupy an authored spawn.
function focusFor(snapshot: GameSnapshot, trial: SixWaveView, tiles: readonly Tile[]) {
  const { wave, coreShield } = snapshot;
  if (snapshot.phase !== 'AIMING') return;
  if (wave === trial.totalWaves) {
    // Damage at the line resolves before the last target's victory check.
    const pressure = tiles.reduce((sum, tile) => sum + pendingBreach(tile), 0);
    if (pressure >= coreShield + snapshot.coreHealth) {
      const target = tiles.find(t => pendingBreach(t) > 0);
      if (target) return { hint: '可先守红线', target };
    }
    return;
  }
  if (wave !== 3 && wave !== 5) return;
  const skill = trial.selectedRuleIds[wave === 3 ? 0 : 1];
  if (!isDrillSkill(skill)) return;
  const middle = GRID_COLS / 2;
  const enemies = tiles.filter(t => t.kind === 'square' && t.hp > 0);
  const prefix = drillPerkName(skill) + ' · ';
  const urgent = enemies.find(t => pendingBreach(t) > 0);
  if (urgent && wave === 5) return { hint: prefix + '可先清贴线怪', target: urgent };
  if (urgent && skill === 'breach' && coreShield <= 2) {
    return { hint: '可先保盾 · 打贴近红线的怪', target: urgent };
  }
  if (skill === 'hold-line') {
    const shield = enemies.find(t => t.col >= middle && (t.shieldHp ?? 0) > 0);
    if (shield) return { hint: prefix + '试打右下的盾', target: shield };
  } else if (skill === 'breach') {
    const thin = enemies.find(t => t.col < middle && t.hp === 1 && !t.shieldHp);
    if (thin) return { hint: urgent ? '左侧试穿 · 右下保盾' : prefix + '试穿左侧薄靶', target: thin };
  } else {
    for (const weak of enemies) {
      if (weak.col < middle || weak.hp !== 1 || weak.shieldHp) continue;
      const right = enemies.find(n => n.row === weak.row && n.col === weak.col + 1);
      if (!right) continue;
      return skill === 'splash'
        ? { hint: prefix + '试打右侧 1 点靶', target: weak }
        : { hint: prefix + '瞄最右，试扫两只', target: right };
    }
  }
}

// Two open corners, never a solid lock-on. The original drag preview owns aim.
function markPracticeTarget(c: Ctx, layout: WxHudLayout, tile: Tile) {
  const x = layout.offsetX + (GRID_OFFSET_X + tile.col * CELL_SIZE) * layout.scale;
  const y = layout.offsetY + (GRID_OFFSET_Y + tile.row * CELL_SIZE) * layout.scale;
  const right = x + tile.widthCells * CELL_SIZE * layout.scale;
  const bottom = y + tile.heightCells * CELL_SIZE * layout.scale;
  const arm = Math.min(9, CELL_SIZE * layout.scale * .31);
  c.beginPath();
  c.moveTo(x, y + arm); c.lineTo(x, y); c.lineTo(x + arm, y);
  c.moveTo(right - arm, bottom); c.lineTo(right, bottom); c.lineTo(right, bottom - arm);
  c.strokeStyle = AMBER;
  c.lineWidth = 2;
  c.stroke();
}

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

  buttonAt(x:number,y:number): string | null {
    const key=buttonKey(this.hits,x,y);
    return key && (this.paused ? 'paused' : 'active') + ':' + key;
  }
  tap(x: number, y: number): boolean {
    const hit = this.hits.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    if (!hit) return false;
    this.hits = [];
    hit.click();
    return true;
  }

  render(ctx: Ctx, layout: WxHudLayout, snapshot: GameSnapshot, tiles: readonly Tile[],
    receipt: SixWaveReceipt | null = null, dragging = false): void {
    this.hits = [];
    const { cssWidth: width, cssHeight: height, dpr } = layout;
    const top = Math.max(layout.safeTop + 7, layout.menuBottom + 7);
    const bottom = height - Math.max(8, layout.safeBottom + 7);
    const add: AddHit = (x, y, w, h, click) => this.hits.push({ x, y, w, h, click });
    const trial = snapshot.sixWavePractice;
    ctx.save();
    try {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!trial) return;
      if (trial.outcome !== null) {
        this.drawResult(ctx, width, height, top, bottom, add, trial, snapshot, receipt, tiles);
      } else if (this.paused) {
        const panel = this.panel(ctx, width, height, top, bottom, 200, '短局已暂停', '六波练习不计正式榜；退出后不能续玩。');
        action(ctx, add, panel.x + 17, panel.y + 86, panel.w - 34, 42,
          '继续短局', () => this.setPaused(false), AQUA, SINK, 16);
        action(ctx, add, panel.x + 17, panel.y + 139, panel.w - 34, 42,
          '结束短局', () => this.controls.abandon(), PANE, ICE, 14);
      } else if (trial.choices.length) {
        const panel = this.panel(ctx, width, height, top, bottom, 241, '选一个打法',
          '第 ' + snapshot.wave + ' / ' + trial.totalWaves + ' 波 · 练习不计正式榜');
        this.drawPauseButton(ctx, add, (width + Math.min(width - 24, 480)) / 2, top);
        for (let i = 0; i < trial.choices.length; i++) {
          const card = trial.choices[i]!;
          const y = panel.y + 80 + i * 70;
          box(ctx, panel.x + 16, y, panel.w - 32, 61, PANE, i ? '#7a72b0' : '#3d978e', 11);
          const id = isDrillSkill(card.id) ? card.id : null;
          const icon = id && panel.w >= 278 &&
            drawEmblem(ctx, DRILL_SKILLS[id].perk, panel.x + 24, y + 13, 35);
          const x = panel.x + (icon ? 66 : 28), right = panel.x + panel.w - 27;
          label(ctx, card.title, x, y + 19, 17, i ? VIOLET : AQUA);
          if (id) {
            const bonus = id === 'hold-line' ? '盾 ' + snapshot.coreShield + '→' + (snapshot.coreShield + 1)
              : id === 'breach' ? '球 ' + snapshot.totalBalls + '→' + (snapshot.totalBalls + 1) : '';
            label(ctx, drillPerkName(id), x + 44, y + 19, 12, TITLE, 'left', right - x - (bonus ? 111 : 44));
            if (bonus) label(ctx, bonus, right, y + 19, 12, AMBER, 'right', 61);
          }
          label(ctx, id ? effect[id] : card.description, x, y + 43, width < 340 ? 12 : 13, ICE, 'left', right - x);
          add(panel.x + 16, y, panel.w - 32, 61, () => this.controls.pick(card.id));
        }
      } else {
        this.drawRun(ctx, width, top, bottom, layout, add, trial, snapshot, tiles, dragging);
      }
    } finally {
      ctx.restore();
    }
  }

  private drawRun(ctx: Ctx, width: number, top: number, bottom: number, layout: WxHudLayout, add: AddHit,
    trial: SixWaveView, snapshot: GameSnapshot, tiles: readonly Tile[], dragging: boolean): void {
    const panelW = Math.min(width - 24, 480);
    const left = (width - panelW) / 2;
    const labelsW = panelW - 69;
    // Fixed, separate columns keep the real shield/ball trade readable on narrow screens.
    label(ctx, '第 ' + snapshot.wave + ' / ' + trial.totalWaves + ' 波', left + 3, top + 21, 15, AQUA, 'left', labelsW * .36);
    const shield = snapshot.coreShield > 0;
    label(ctx, shield ? '护盾 ' + humanCount(snapshot.coreShield) : '生命 ' + humanCount(snapshot.coreHealth),
      left + labelsW * .48, top + 21, 11, shield ? ICE : AMBER, 'center', labelsW * .20);
    label(ctx, '球 ' + humanCount(snapshot.totalBalls), left + labelsW * .665, top + 21, 11, ICE, 'center', labelsW * .17);
    label(ctx, '得分 ' + humanCount(snapshot.score), left + labelsW * .873, top + 21, 11, ICE, 'center', labelsW * .235);
    this.drawPauseButton(ctx, add, left + panelW, top);
    const isFinal = snapshot.wave === trial.totalWaves;
    const focus = focusFor(snapshot, trial, tiles);
    if (focus && !dragging) markPracticeTarget(ctx, layout, focus.target);
    const boss = isFinal && tiles.find(t => t.id === trial.targetTileId && t.hp > 0);
    const hasShield = boss && tiles.some(t => t.hp > 0 && (t.shieldHp ?? 0) > 0);
    const hint = focus?.hint ?? (hasShield && trial.bossTurnsUsed === 0 ? '拆盾或借墙绕后' : '瞄准金框');
    const goal = boss ? '大靶 ' + humanCount(boss.hp) + ' 点' + (snapshot.phase === 'FIRING' ? '' : ' · ' + hint)
      : snapshot.phase === 'FIRING' ? '' : focus?.hint ?? trial.goal;
    if (goal) label(ctx, goal, isFinal ? left + 2 : width / 2, top + 49, 13, focus ? AMBER : ICE,
      isFinal ? 'left' : 'center', panelW - (isFinal ? 60 : 4));
    if (isFinal) label(ctx, '剩 ' + Math.max(0, trial.bossTurnsLimit - trial.bossTurnsUsed) + ' 发',
      left + panelW - 2, top + 49, 12, AMBER, 'right', 57);

    if (snapshot.phase === 'FIRING') {
      action(ctx, add, width / 2 - 58, bottom - 41, 116, 41,
        snapshot.finishingVolley ? '速结中' : '速结',
        snapshot.finishingVolley ? null : () => this.controls.finishShot(), PANE, ICE, 12);
    }
    if (snapshot.phase === 'AIMING' && boss) {
      const x = layout.offsetX + (GRID_OFFSET_X + boss.col * CELL_SIZE) * layout.scale;
      const y = layout.offsetY + (GRID_OFFSET_Y + boss.row * CELL_SIZE) * layout.scale;
      const w = boss.widthCells * CELL_SIZE * layout.scale;
      const h = boss.heightCells * CELL_SIZE * layout.scale;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([3, 4]);
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      ctx.setLineDash([]);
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
    trial: SixWaveView, snapshot: GameSnapshot, receipt: SixWaveReceipt | null, tiles: readonly Tile[]): void {
    const won = trial.outcome === 'cleared';
    const opened = trial.outcome === 'abandoned';
    const unavailable = trial.failureReason === 'target-unavailable';
    const best = receipt?.best;
    const record = !best ? '本机未保存' : best.updated ? '本机新纪录'
      : '最佳 ' + best.waves + '/6 波 ' + humanCount(best.score) + ' 分';
    const sub = opened ? '已提前结束 · 不计成绩' : unavailable ? '目标异常 · 不计成绩'
      : humanCount(snapshot.score) + ' 分 · ' + record + ' · 不入榜';
    const link = !opened && !unavailable && trial.turns > 2 ? this.controls.link?.() : null;
    const panel = this.panel(ctx, width, height, top, bottom, link ? 284 : 231, won ? '六波通关' : '短局结束', sub);
    drawNewPracticeMark(ctx, add, receipt?.mark, panel.x + panel.w - 14, panel.y + 7, panel.w - 146);
    let fact: string;
    if (trial.outcome === 'failed' && trial.failureReason === 'boss-remaining') {
      const boss = tiles.find(t => t.id === trial.targetTileId && t.hp > 0);
      fact = boss ? '大靶还剩 ' + humanCount(boss.hp) + ' 点，试试借墙绕后'
        : humanCount(trial.bossTurnsUsed) + ' 发已用完，首领没有击破。';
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
    if(link) {
      action(ctx, add, panel.x + 17, panel.y + 123, panel.w - 34, 49, '带「'+link+'」打正式危机',
        this.controls.advance ?? null, AQUA, SINK, 16);
      label(ctx,'延续打法，不带练习数值',panel.x+panel.w/2,panel.y+190,12,SOFT,'center',panel.w-34);
      action(ctx,add,panel.x+17,panel.y+212,(panel.w-45)/2,48,'同盘再试',this.controls.retry,PANE,ICE,14);
      action(ctx,add,panel.x+(panel.w+11)/2,panel.y+212,(panel.w-45)/2,48,'返回肉鸽入口',this.controls.home,PANE,ICE,13);
    } else {
      action(ctx, add, panel.x + 17, panel.y + 128, panel.w - 34, 43, '同盘再试', () => this.controls.retry(), AQUA, SINK, 16);
      action(ctx, add, panel.x + 17, panel.y + 181, panel.w - 34, 35, '返回肉鸽入口', () => this.controls.home(), PANE, ICE, 14);
    }
  }
}
