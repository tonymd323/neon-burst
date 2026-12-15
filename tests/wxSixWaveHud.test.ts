import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import type { GameSnapshot } from '../src/game/types';
import { SIX_WAVE_PRACTICE_RULES } from '../src/game/sixWavePractice';
import { WxSixWaveHud, type SixWaveView } from '../src/minigame/wxSixWaveHud';
import type { WxHudLayout } from '../src/minigame/wxHud';

const base = new GameEngine().getSnapshot();
const practice: SixWaveView = {
  seed: 1, totalWaves: 6, turns: 0, bossTurnsUsed: 0, bossTurnsLimit: 3,
  goal: '找薄弱处，先打出一个缺口', targetTileId: null, choices: [], selectedRuleIds: [],
  outcome: null, bricksDestroyed: 0, breaches: 0, failureReason: null,
};
function sample(phase: string, wave: number, shot?: Partial<SixWaveView>, snap?: Partial<GameSnapshot>): GameSnapshot {
  return { ...base, ...snap, phase, wave, sixWavePractice: { ...practice, ...shot } } as unknown as GameSnapshot;
}
function makeLayout(cssWidth = 390, cssHeight = 844): WxHudLayout {
  return { cssWidth, cssHeight, dpr: 2, scale: cssWidth / 400,
    offsetX: 0, offsetY: 129, safeTop: 44, safeBottom: 34, menuBottom: 80 };
}
function host(layout = makeLayout()) {
  const texts: Array<{ text: string; x: number; y: number; px: number; maxWidth?: number }> = [];
  const callbacks = {
    start: vi.fn(), pick: vi.fn(), retry: vi.fn(), abandon: vi.fn(), home: vi.fn(),
    legacy: vi.fn(), pause: vi.fn(), finishShot: vi.fn(),
  };
  const methods: Record<string, unknown> = {
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText: (text: string, x: number, y: number, maxWidth?: number) => {
      const px = Number(/(\d+)px/.exec(String(methods.font))?.[1] ?? '0');
      texts.push({ text, x, y, px, maxWidth });
    },
  };
  const ctx = new Proxy(methods, { get: (o, k) => o[k as string] ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  const hud = new WxSixWaveHud(callbacks);
  function render(s: GameSnapshot) { texts.length = 0; hud.render(ctx, layout, s, []); }
  function tap(text: string) {
    const t = texts.find(value => value.text === text);
    if (!t) throw new Error('No painted label: ' + text);
    return hud.tap(t.x, t.y);
  }
  return { hud, callbacks, render, texts, tap, labels: () => texts.map(t => t.text) };
}

describe('Six-wave practice Canvas HUD', () => {
  it.each([[320, 620], [390, 844], [768, 1024]])('fits its two home actions inside safe bounds at %sx%s', (w, h) => {
    const layout = makeLayout(w, h);
    const t = host(layout);
    t.render(base);
    expect(t.labels()).toContain('六波短局');
    expect(t.labels()).not.toContain('微信登录');
    for (const label of t.texts) {
      expect(label.x).toBeGreaterThanOrEqual(0);
      expect(label.x).toBeLessThanOrEqual(w);
      expect(label.y).toBeGreaterThanOrEqual(layout.menuBottom);
      expect(label.y).toBeLessThanOrEqual(h - layout.safeBottom);
    }
    expect(t.tap('开一局')).toBe(true);
    expect(t.callbacks.start).toHaveBeenCalledOnce();
    t.render(base);
    expect(t.tap('原有模式')).toBe(true);
    expect(t.callbacks.legacy).toHaveBeenCalledOnce();
  });

  it('lets the player aim immediately and pauses without leaving the round', () => {
    const t = host();
    const aiming = sample('AIMING', 1, undefined, { score: 7, coreShield: 2, totalBalls: 9 });
    t.render(aiming);
    expect(t.labels()).toContain('第 1 / 6 波');
    expect(t.labels()).toContain(practice.goal);
    expect(t.labels()).toContain('护盾 2');
    expect(t.labels()).toContain('球 9');
    expect(t.labels()).toContain('得分 7');
    expect(t.hud.blocks(aiming)).toBe(false);
    expect(t.tap('暂停')).toBe(true);
    expect(t.hud.blocks(aiming)).toBe(true);
    t.render(aiming);
    expect(t.labels()).toContain('短局已暂停');
    expect(t.tap('继续短局')).toBe(true);
    expect(t.hud.blocks(aiming)).toBe(false);
    expect(t.callbacks.pause.mock.calls).toEqual([[true], [false]]);
    expect(t.callbacks.home).not.toHaveBeenCalled();
  });

  it('exposes the two choice IDs once apiece, never an old reroll or reward', () => {
    const t = host();
    const start = sample('PRACTICE_SELECT', 2, { choices: [
      { id: 'hold-line', title: '守线', description: '没有漏怪就补一盾' },
      { id: 'breach', title: '开孔', description: '领头弹先开一个口' },
    ] });
    t.render(start);
    expect(t.hud.blocks(start)).toBe(true);
    expect(t.labels()).toContain('选一个打法');
    expect(t.tap('暂停')).toBe(true);
    t.render(start);
    expect(t.labels()).toContain('短局已暂停');
    expect(t.labels()).not.toContain('开孔');
    expect(t.tap('继续短局')).toBe(true);
    t.render(start);
    expect(t.tap('开孔')).toBe(true);
    expect(t.tap('开孔')).toBe(false);
    expect(t.callbacks.pick).toHaveBeenCalledTimes(1);
    expect(t.callbacks.pick).toHaveBeenCalledWith('breach');
    expect(t.labels().some(s => /广告|刷新|火种/.test(s))).toBe(false);
  });

  it('fits complete real W2 shield and ball descriptions on the narrow board', () => {
    const t = host(makeLayout(320, 568));
    t.render(sample('PRACTICE_SELECT', 2, { choices: SIX_WAVE_PRACTICE_RULES[2] }));
    for (const card of SIX_WAVE_PRACTICE_RULES[2]) {
      const line = t.texts.find(e => e.text === card.description)!;
      expect(line).toBeDefined();
      const estimatedWidth = [...line.text].reduce((w, glyph) => w + (glyph.codePointAt(0)! > 127 ? 1 : .62) * line.px, 0);
      expect(line.px).toBeGreaterThanOrEqual(12);
      expect(line.maxWidth).toBeGreaterThanOrEqual(estimatedWidth + 10);
    }
  });

  it('renders distinct shield and ball gains without shifting controls on a narrow phone', () => {
    const t = host(makeLayout(320, 568));
    const w3 = (coreShield: number, totalBalls: number) => sample('AIMING', 3, undefined,
      { score: 181, coreShield, totalBalls });
    t.render(w3(4, 9));
    const guarded = t.texts.filter(e => /^(护盾 |球 |得分 |暂停$)/.test(e.text));
    expect(guarded.map(e => e.text)).toEqual(['护盾 4', '球 9', '得分 181', '暂停']);
    expect(guarded.every((entry, i) => i === 0 || entry.x > guarded[i - 1]!.x)).toBe(true);
    t.render(w3(3, 10));
    const pierced = t.texts.filter(e => /^(护盾 |球 |得分 |暂停$)/.test(e.text));
    expect(pierced.map(e => e.text)).toEqual(['护盾 3', '球 10', '得分 181', '暂停']);
    expect(pierced.map(e => e.x)).toEqual(guarded.map(e => e.x));
  });

  it('shows only the real W6 attempts, result fact and two separate actions', () => {
    const t = host();
    t.render(sample('FIRING', 6, { bossTurnsUsed: 1 }, { score: 81 }));
    expect(t.labels()).toContain('剩 2 发');
    expect(t.labels()).toContain('得分 81');
    expect(t.tap('速结')).toBe(true);
    expect(t.callbacks.finishShot).toHaveBeenCalledOnce();
    const result = sample('GAME_OVER', 6, {
      outcome: 'failed', failureReason: 'defense-depleted', breaches: 2, bricksDestroyed: 6,
    });
    t.render(result);
    expect(t.labels()).toContain('防线被突破 2 次。');
    expect(t.tap('同盘再试')).toBe(true);
    expect(t.callbacks.retry).toHaveBeenCalledOnce();
    t.render(result);
    expect(t.tap('今天到这')).toBe(true);
    expect(t.callbacks.home).toHaveBeenCalledOnce();
    expect(t.labels()).not.toContain('继续无尽深渊');
    t.render(sample('GAME_OVER', 6, { outcome: 'failed', bossTurnsUsed: 3, failureReason: 'boss-remaining' }));
    expect(t.labels()).toContain('3 发已用完，首领没有击破。');
  });

  it('reports the reason play stopped, not an earlier leak with a full core', () => {
    const t = host(makeLayout(320, 568));
    const health = { coreHealth: 3, coreShield: 3 };
    t.render(sample('GAME_OVER', 6, { outcome: 'failed', failureReason: 'boss-remaining',
      bossTurnsUsed: 3, turns: 8, breaches: 1 }, health));
    expect(t.labels()).toContain('3 发已用完，首领没有击破。');
    expect(t.labels()).not.toContain('防线被突破 1 次。');
    t.render(sample('GAME_OVER', 6, { outcome: 'cleared', bossTurnsUsed: 2, breaches: 1 },
      { ...health, maxCombo: 9 }));
    expect(t.labels()).toContain('六波通关');
    expect(t.labels()).toContain('这一局最高 9 连击。');
    expect(t.labels()).not.toContain('防线被突破 1 次。');
    t.render(sample('GAME_OVER', 6, { outcome: 'abandoned', turns: 5, breaches: 1 }, health));
    expect(t.labels()).toContain('已提前结束 · 不计成绩');
    expect(t.labels()).toContain('这一局出手 5 次。');
    expect(t.labels()).not.toContain('防线被突破 1 次。');
  });
});
