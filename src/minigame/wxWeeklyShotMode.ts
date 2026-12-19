import type { GameEngine } from '../practice/p2/game/engine';
import type { AimKind } from './wxPlaythrough';
import type { GameSnapshot, AimPreview } from '../practice/p2/game/types';
import { WEEKLY_SHOT_PUZZLES, type WeeklyShotPuzzle } from '../practice/p2/game/weeklyShotPuzzles';
import { listWeeklyShotIssues, readWeeklyShotClock, weeklyShotIssueIdentity, type WeeklyShotIssue } from '../practice/p2/game/weeklyShotRotation';
import type { WxHudLayout } from './wxHud';
import type { NewPracticeMark } from './wxMilestones';
import { WxWeeklyShotHud, type WxWeeklyShotRow } from './wxWeeklyShotHud';
import { openWeeklyShotAttempt, readWeeklyShotBest, recordWeeklyShotResult } from './wxWeeklyShotStore';

type Issue = WeeklyShotIssue<WeeklyShotPuzzle>;
type Attempt = ReturnType<typeof openWeeklyShotAttempt>;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
type Picker = {
  kind: 'picker'; issues: readonly Issue[]; rows: readonly WxWeeklyShotRow[];
  clockValid: boolean; startsAtMs: number | null;
};
type Play = {
  kind: 'play';
  issue: Issue;
  attempt: Attempt;
  best: number | null;
  closed: boolean;
  saved: boolean;
  saveUnavailable: boolean;
  mark: NewPracticeMark | null;
  shotLine:AimKind|null;
  usable:AimKind|null;
};

interface Shell {
  fit(): void;
  startSound(): void;
  pauseSound(paused: boolean): void;
  home(): void;
  cleared?(): NewPracticeMark | null;
  advance?(aim:AimKind | null):void;
}

/** Private local challenge. No reference to legacy runs, saves, rewards, or rank APIs. */
export class WxWeeklyShotMode {
  private view: Picker | Play | null = null;
  private readonly hud: WxWeeklyShotHud;

  constructor(private readonly engine: GameEngine, private readonly shell: Shell) {
    this.hud = new WxWeeklyShotHud({
      open: index => this.begin(index),
      closePicker: () => {
        if (this.view?.kind !== 'picker') return;
        this.view = null;
        this.hud.reset();
        this.shell.home();
      },
      pause: paused => this.shell.pauseSound(paused),
      abandon: () => {
        if (this.view?.kind !== 'play' || !this.engine.settleWeeklyShot()) return;
        this.hud.reset();
        this.shell.pauseSound(false);
      },
      retry: () => this.retry(),
      advance: () => {
        const run = this.view;
        if (run?.kind !== 'play' || !run.closed || !this.shell.advance ||
            this.engine.getSnapshot().weeklyShot?.outcome !== 'cleared') return;
        // The deck and practice engine are reused after a formal run. Release this
        // page before handing off, otherwise openPicker() sees a stale closed board.
        this.view = null;
        this.hud.reset();
        this.shell.advance(run.usable);
      },
      returnToPicker: () => this.leaveBoard(),
      finishShot: () => {
        const run = this.view;
        if (run?.kind !== 'play' || this.hud.isPaused || run.closed) return;
        // The fixed-step clock drains the same authoritative shots; no recall.
        this.engine.quickFinishVolley();
        this.observe(run, this.engine.getSnapshot());
      },
    });
  }

  get isShowing(): boolean { return this.view !== null; }
  get onBoard(): boolean { return this.view?.kind === 'play'; }
  get isPaused(): boolean { return this.hud.isPaused; }
  get live(): boolean { return this.view?.kind === 'play' && !this.view.closed && !this.hud.isPaused; }

  openPicker(): void {
    if (this.view) return;
    // Only the primary private home offers this route; it starts no run.
    this.view = this.picker();
    this.hud.reset();
    this.shell.fit();
  }

  buttonAt(x:number, y:number): string | null {
    const v=this.view;
    if (!v) return null;
    const key=this.hud.buttonAt(x,y);
    const screen=v.kind==='picker' ? 'issue:'+v.startsAtMs : v.issue.issueId+':'+v.closed+':'+this.engine.getSnapshot().phase;
    return key && screen+':'+key;
  }

  tap(x: number, y: number): boolean {
    // A touch targeting the previous week's card is not consent to play a new one.
    if (this.refreshPicker(readWeeklyShotClock())) return true;
    return this.isShowing && this.hud.tap(x, y);
  }

  canAim(): boolean {
    if (!this.live) return false;
    const snapshot = this.engine.getSnapshot();
    return snapshot.phase === 'AIMING' && snapshot.weeklyShot?.outcome === null;
  }

  fired(a: AimPreview) {
    const v = this.view;
    if (v?.kind !== 'play' || v.closed) return;
    // The practice engine knows the first contact, even where an ambiguous
    // outgoing trajectory (e.g. a rounded corner) has no third point. A hit
    // on the blocker or an uncertain edge must not earn a "direct" cue.
    const first = a.valid && a.tracks?.[0]?.first;
    v.shotLine = !first ? null :
      first.kind === 'left_wall' ? 'left' :
      first.kind === 'right_wall' ? 'right' :
      first.kind === 'brick' && first.tileId !== undefined &&
        first.tileId === this.engine.getSnapshot().weeklyShot?.targetTileId ? 'direct' : null;
  }

  hide(): void {
    if (this.view?.kind !== 'play') return;
    this.engine.cancelAim();
    if (this.live) this.hud.setPaused(true);
  }

  show(): void {
    this.refreshPicker(readWeeklyShotClock());
  }

  step(dt: number): GameSnapshot | null {
    const run = this.view;
    if (run?.kind !== 'play') {
      this.refreshPicker(readWeeklyShotClock());
      return null;
    }
    let snapshot = this.engine.getSnapshot();
    if (this.live && (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING')) {
      this.engine.update(dt);
      snapshot = this.engine.getSnapshot();
    }
    this.observe(run, snapshot);
    return snapshot;
  }

  render(ctx: CanvasRenderingContext2D, layout: WxHudLayout, snapshot: GameSnapshot | null): void {
    const view = this.view;
    if (view?.kind === 'picker') {
      this.hud.render(ctx, layout, { kind: 'picker', rows: view.rows }, []);
    } else if (view?.kind === 'play' && snapshot?.weeklyShot) {
      this.hud.render(ctx, layout, {
        kind: 'play', shot: snapshot.weeklyShot, issueId: view.issue.issueId,
        best: view.best, saved: view.saved, saveUnavailable: view.saveUnavailable,
        method:view.usable, mark:view.mark,
        firing: snapshot.phase === 'FIRING', finishing: snapshot.finishingVolley,
      }, this.engine.board.tiles);
    }
  }

  private picker(now: number | null = readWeeklyShotClock()): Picker {
    const issues = listWeeklyShotIssues(WEEKLY_SHOT_PUZZLES, now ?? Number.NaN);
    return {
      kind: 'picker', issues, clockValid: now !== null,
      startsAtMs: weeklyShotIssueIdentity(issues[0])?.startsAtMs ?? null,
      rows: issues.map(issue => ({
        issueId: issue.issueId, title: issue.puzzle.title, shotLimit: issue.puzzle.shotLimit, best: readWeeklyShotBest(issue),
      })),
    };
  }

  private refreshPicker(now: number | null): boolean {
    const current = this.view;
    if (current?.kind !== 'picker') return false;
    if (now === null ? !current.clockValid : current.clockValid &&
        (current.startsAtMs === null || (now >= current.startsAtMs && now - current.startsAtMs < WEEK_MS))) {
      return false;
    }
    // Only the chooser rolls forward. An open board and any retry keep their issue.
    this.view = this.picker(now);
    this.hud.reset();
    return true;
  }

  private begin(index: number): void {
    const now = readWeeklyShotClock();
    if (this.refreshPicker(now) || now === null) return;
    const from = this.view;
    if (from?.kind !== 'picker') return;
    const issue = from.issues[index];
    if (!issue) return;
    const play: Play = {
      kind: 'play', issue, attempt: openWeeklyShotAttempt(issue, now),
      best: readWeeklyShotBest(issue), closed: false, saved: false, saveUnavailable: false,mark:null,shotLine:null,usable:null,
    };
    this.view = play; // Keep the private event route latched for entry and exit.
    if (!this.engine.startWeeklyShot(issue.puzzle)) {
      this.view = from;
      return;
    }
    this.hud.reset();
    this.shell.startSound();
    this.shell.fit();
  }

  private retry(): void {
    const run = this.view;
    if (run?.kind !== 'play' || !run.closed || !this.engine.replayWeeklyShot()) return;
    run.attempt = openWeeklyShotAttempt(run.issue);
    run.closed = run.saved = run.saveUnavailable = false;
    run.shotLine=run.usable=null;
    run.mark = null;
    this.hud.reset();
    this.shell.startSound();
  }

  private leaveBoard(): void {
    const run = this.view;
    if (run?.kind !== 'play' || !run.closed) return;
    this.engine.returnToMenu();
    this.view = this.picker();
    this.hud.reset();
    this.shell.pauseSound(false);
    this.shell.fit();
  }

  private observe(run: Play, snapshot: GameSnapshot): void {
    const finish = snapshot.weeklyShot;
    if (run.closed || !finish?.outcome) return;
    run.closed = true;
    if (finish.outcome !== 'cleared') return;
    run.usable=run.shotLine;
    const status = recordWeeklyShotResult(run.attempt, finish);
    if (status === 'saved' || status === 'unchanged') run.mark = this.shell.cleared?.() ?? null;
    if (status === 'saved') {
      run.saved = true;
      run.best = finish.shotsUsed;
    } else if (status === 'unchanged') {
      run.best = readWeeklyShotBest(run.issue) ?? run.best;
    } else {
      run.saveUnavailable = true;
    }
  }
}
