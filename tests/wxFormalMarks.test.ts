import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { markForResult, WxMilestones } from '../src/minigame/wxMilestones';

const key = 'neon_burst_wx_challenge_marks_v1';
function fixture(raw?: string, deny = false) {
  const slots = new Map<string, string>();
  if (raw) slots.set(key, raw);
  const write = vi.fn((k:string, x:string) => { if (!deny) slots.set(k, x); });
  vi.stubGlobal('wx', { getStorageSync: (k:string) => slots.get(k) ?? '', setStorageSync: write });
  return { slots, write, marks: new WxMilestones() };
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('formal results: a local acknowledgement, never a second reward', () => {
  it('recognises just the original unlock and stores no run ids or receipts', () => {
    const { marks, write, slots } = fixture();
    expect(marks.award('zen', 'first')).toBe(true);
    expect(marks.newFormalMark('first')?.name).toBe('流光落墨');
    expect(marks.newFormalMark('elsewhere')).toBeNull();
    expect(marks.selected).toBeUndefined();
    expect([...slots]).toEqual([[key, JSON.stringify({ schema: 1, earned: ['zen'], active: null })]]);
    // Repaint or duplicate terminal event for this run, then settle another run.
    expect(marks.award('zen', 'first')).toBe(true);
    expect(marks.newFormalMark('first')?.id).toBe('zen');
    expect(marks.award('zen', 'next')).toBe(true);
    expect(marks.newFormalMark('next')).toBeNull();
    expect(marks.newFormalMark('first')).toBeNull();
    expect(new WxMilestones().newFormalMark('first')).toBeNull();
    expect(write).toHaveBeenCalledTimes(1);
  });
  it('does not re-announce a practice unlock, an existing selection, or a missing run id', () => {
    const old = JSON.stringify({ schema: 1, earned: ['zen'], active: 'zen' });
    const { marks, slots, write } = fixture(old);
    marks.award('zen', 'new');
    expect(marks.newFormalMark('new')).toBeNull();
    expect(slots.get(key)).toBe(old);
    expect(marks.awardPractice('crisis')?.status).toBe('ready');
    marks.award('crisis', 'full');
    expect(marks.newFormalMark('full')).toBeNull();
    marks.award('weekly', 'not-a-formal-mode');
    expect(marks.newFormalMark('not-a-formal-mode')).toBeNull();
    marks.award('protocol', '');
    expect(marks.newFormalMark('')).toBeNull();
    expect(marks.selected?.id).toBe('zen');
    expect(write).toHaveBeenCalledTimes(3);
  });
  it('never congratulates on a denied, malformed, or superseded slot', () => {
    for (const raw of ['{', undefined]) {
      const { marks, slots } = fixture(raw, true);
      expect(marks.award('crisis', 'lost')).toBe(false);
      expect(marks.newFormalMark('lost')).toBeNull();
      expect(slots.get(key)).toBe(raw);
    }
    const { marks, slots, write } = fixture();
    slots.set(key, JSON.stringify({ schema: 1, earned: ['weekly'], active: null }));
    expect(marks.award('zen', 'stale')).toBe(false);
    expect(marks.newFormalMark('stale')).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });
  it('requires settlement, not the wave-15 choice between endless and cashing out', () => {
    const game = new GameEngine();
    game.startGame('roguelite');
    const win = { ...game.getSnapshot(), score: 4200, wave: 15, victoryAchieved: true };
    expect(markForResult({ ...win, phase: 'VICTORY_PROMPT' })).toBeNull();
    expect(markForResult({ ...win, phase: 'AIMING', wave: 16, endlessAbyss: true })).toBeNull();
    for (const wave of [15, 16]) {
      const settled = { ...win, phase: 'GAME_OVER' as const, wave, endlessAbyss: wave > 15 };
      expect(markForResult(settled)).toBe('crisis');
      expect(markForResult({ ...settled, assisted: true })).toBeNull();
    }
  });
  it('allows a real protocol win but not a trial, a loss or an earlier wave', () => {
    const game = new GameEngine();
    game.unlockProtocol();
    expect(game.startProtocol({ levels: {}, buffs: [], seed: 14 })).toBe(true);
    const win = { ...game.getSnapshot(), score: 4200, phase: 'GAME_OVER' as const, wave: 15, victoryAchieved: true };
    const p = win.protocol!;
    expect(markForResult({ ...win, protocol: { ...p, config: { ...p.config, practice: true } } })).toBeNull();
    expect(markForResult({ ...win, victoryAchieved: false })).toBeNull();
    expect(markForResult({ ...win, wave: 14 })).toBeNull();
    const { marks } = fixture();
    const id = markForResult(win);
    expect(id).toBe('protocol');
    expect(marks.award(id!, 'victory')).toBe(true);
    expect(marks.newFormalMark('victory')?.name).toBe('逆火破阵');
  });
});
