import type { GameEngine } from '../game/engine';
import type { VolleyComparison, VolleyMarks } from '../game/lastVolley';
import type { GameEvent, GameSnapshot } from '../game/types';
import { leadGuide } from '../render/leadGuide';
import { buttonKey } from './wxGuestPress';
import type { WxHudLayout } from './wxHud';
import { action, box, label, type AddHit } from './wxViews';

interface Controls {
  drawField(engine: GameEngine, dt: number, snapshot: GameSnapshot): void;
  launch?(): void;
  pause(value: boolean): void;
  click(): void;
  event(e: GameEvent): void;
}
type Ctx = CanvasRenderingContext2D;
type Hit = { x: number; y: number; w: number; h: number; click: () => void };
const aqua = '#8ffbdf', lime = '#c4ff28', muted = '#c5cff8', dark = '#111833';

// The record is the actual volley when the final ball returned, not later
// end-of-wave burn, rewards, or score. Nothing here advances another wave.
export class WxEncore {
  private hits: Hit[] = [];
  private paused = false;
  private watching = false;
  private oldLine?: VolleyComparison['path'];

  private constructor(private game: GameEngine, private fork: () => GameEngine | null,
    private shell: Controls, private back: () => void) {}
  static open(origin: GameEngine, shell: Controls, back: () => void) {
    const fork = () => origin.tryLastVolley(e => shell.event(e));
    const game = fork();
    return game && new WxEncore(game, fork, shell, back);
  }
  get isPaused() { return this.paused; }
  canAim() { return !this.paused && this.game.getSnapshot().phase === 'AIMING'; }
  aim(x: number, y: number) { if (this.canAim()) this.game.updateAim(x, y); }
  cancel() { this.game.cancelAim(); }
  fire(x: number, y: number) {
    this.aim(x, y);
    if (this.canAim() && this.game.launchAim()) this.shell.launch?.();
  }
  hide() { this.cancel(); this.setPaused(true); }
  private setPaused(p: boolean) {
    this.hits = [];
    this.paused = p;
    this.shell.pause(p);
  }
  private again() {
    const fresh = this.fork();
    if (!fresh) { this.back(); return; }
    this.watching = false;
    this.game = fresh;
    this.oldLine = undefined;
    this.shell.click();
  }
  private watch(c: VolleyComparison) {
    if (!this.canAim()) return;
    this.game.aimPreview = { valid: true, angle: c.angle, points: c.path };
    if (this.game.launchAim()) { this.watching = true; this.shell.launch?.(); }
  }
  buttonAt(x: number, y: number) {
    const key = buttonKey(this.hits, x, y);
    return key && 'echo:' + (this.paused ? 'pause' : this.game.getSnapshot().phase) + ':' + key;
  }
  tap(x: number, y: number) {
    const hit = this.hits.find(b => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h);
    if (!hit) return false;
    this.hits = [];
    hit.click();
    return true;
  }

  render(c: Ctx, layout: WxHudLayout, dt: number) {
    const g = this.game;
    if (!this.paused) g.update(dt);
    const s = g.getSnapshot();
    this.shell.drawField(g, this.paused ? 0 : dt, s);
    const comparison = g.volleyComparison!;
    const { cssWidth: w, cssHeight: h, dpr } = layout;
    const top = Math.max(layout.safeTop, layout.menuBottom) + 6;
    const bottom = h - layout.safeBottom - 4;
    const width = Math.min(w - 18, Math.max(320, 400 * layout.scale));
    const x = (w - width) / 2;
    this.hits = [];
    const add: AddHit = (x, y, w, h, click) => this.hits.push({ x, y, w, h, click });
    c.save();
    try {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.paused) {
        c.fillStyle = 'rgba(6,10,24,.68)'; c.fillRect(0, 0, w, h);
        const y = (top + bottom) / 2 - 82;
        box(c, x + 6, y, width - 12, 166, dark, '#58639c', 18);
        label(c, '试打已暂停', w / 2, y + 26, 17, muted, 'center');
        action(c, add, x + 21, y + 48, width - 42, 45, '继续试打', () => this.setPaused(false), lime, dark, 16);
        action(c, add, x + 21, y + 102, width - 42, 45, '回原战报', this.back);
        return;
      }
      const { before, current } = comparison;
      const showBoss = before.boss && current.boss && before.boss.id === current.boss.id &&
        before.boss.start === current.boss.start;
      const aiming = s.phase === 'AIMING', done = s.phase === 'GAME_OVER';
      const line = (name: string, marks: VolleyMarks, y: number, other?: VolleyMarks) => {
        const span = width - 83;
        label(c, name, x + 2, y, 13, other ? '#fff' : muted, 'left', span * .2);
        const pill = (i: number, key: 'kills' | 'balls' | 'combo' | 'boss', text: string) => {
          const changed = key === 'boss' ? marks.boss?.delta !== other?.boss?.delta : marks[key] !== other?.[key];
          const color = !other ? muted : changed ? aqua : '#fff';
          label(c, text, x + span * (.34 + i * .26), y, 13, color, 'center', span * .25);
        };
        pill(0, 'kills', '破 ' + marks.kills);
        if (showBoss && marks.boss) {
          const { delta } = marks.boss;
          pill(1, 'boss', '首领' + (delta < 0 ? '−' : delta > 0 ? '+' : ' ') + Math.abs(delta));
        } else {
          pill(1, 'balls', marks.balls ? '+' + marks.balls + ' 球' : '未加球');
        }
        pill(2, 'combo', marks.combo + ' 连');
      };
      line('原杆', before, top + 12);
      if (aiming) {
        label(c, '第 ' + s.wave + ' 波 · 试打不改成绩', x + 2, top + 39, 14, aqua, 'left', width - 86);
        if (!g.aimPreview.valid) {
          // Use the same barrel and first uncertainty boundary as live aim.
          // Never put this display-only guide back into the recorded launch.
          this.oldLine ??= leadGuide({ valid: true, angle: comparison.angle, points: [] },
            s, g.board.tiles)?.points.slice(0, 2) ?? [];
          drawOldLine(c, layout, this.oldLine);
        }
      } else line(this.watching ? '重放' : '这杆', current, top + 39, before);
      action(c, add, x + width - 79, top + 3, 79, 44, done ? '回原战报' : '暂停',
        done ? this.back : () => this.setPaused(true), '#2b3558', muted, 14);
      if (aiming) {
        label(c, '拖动瞄准，换个角度', x + 3, bottom - 21, 14, '#f3f7ff', 'left', width - 126);
        action(c, add, x + width - 115, bottom - 42, 115, 42, '重放原杆', () => this.watch(comparison), '#2b3558', muted, 15);
      } else if (done) {
        const note = this.watching ? '轮到你换个角度' : '试打不改原成绩';
        label(c, note, x + 3, bottom - 21, 15, aqua, 'left', width - 136);
        action(c, add, x + width - 128, bottom - 42, 128, 42, '再试另一角度', () => this.again(), lime, dark, 17);
      } else {
        action(c, add, w / 2 - 66, bottom - 42, 132, 42, s.finishingVolley ? '速结中' : '速结',
          s.finishingVolley ? null : () => g.quickFinishVolley(), '#2b3558', '#ffe991', 15);
      }
    } finally { c.restore(); }
  }
}

// This was the line, not an instruction: only the first segment, and fade
// completely as soon as the player starts aiming somewhere else.
function drawOldLine(c: Ctx, layout: WxHudLayout, path: VolleyComparison['path']) {
  const [a, b] = path;
  if (!a || !b) return;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d < 12) return;
  c.fillStyle = 'rgba(210,199,255,.57)';
  for (let i = 20; i < d - 5; i += 13) {
    const x = layout.offsetX + (a.x + dx * i / d) * layout.scale;
    const y = layout.offsetY + (a.y + dy * i / d) * layout.scale;
    c.beginPath(); c.arc(x, y, 1.5, 0, Math.PI * 2); c.fill();
  }
}
