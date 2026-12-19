import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WxMilestones } from '../src/minigame/wxMilestones';
import { WxPracticeDeck } from '../src/minigame/wxPracticeDeck';
import { WxPlaythrough, type DrillLink } from '../src/minigame/wxPlaythrough';
import { enablePrivateWxStorage } from '../src/minigame/wxStorage';

// Drive the same deck through actual hit rectangles, launches and fixed-step updates.
// A fresh deck between practice and the return from a formal game masks stale views.
const now = Date.UTC(2026, 11, 15, 8);
const markKey = 'neon_burst_wx_challenge_marks_v1';
const compact = { cssWidth: 320, cssHeight: 568, safeTop: 42, menuBottom: 76,
  safeBottom: 34, offsetX: 52, offsetY: 143, scale: .54, dpr: 2 };
beforeEach(() => {
  enablePrivateWxStorage();
  vi.spyOn(Date, 'now').mockReturnValue(now);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function play(storage = new Map<string, string>(), reject = false) {
  vi.stubGlobal('wx', {
    getStorageSync: (k: string) => storage.get(k) ?? '',
    setStorageSync: (k: string, v: string) => { if (!reject) storage.set(k, v); },
  });
  const links: DrillLink[] = [];
  const launchSound = vi.fn();
  const deck = new WxPracticeDeck({
    fit() {}, click() {}, pause() {}, event() {}, drawField() {}, launch: launchSound,
    advance: link => links.push(link),
  }, new WxMilestones());
  const text = new Map<string, [number, number]>();
  let lineCount = 0;
  const c = new Proxy({
    lineTo: () => { lineCount++; },
    fillText: (title: string, x: number, y: number) => text.set(title, [x, y]),
    createLinearGradient: () => ({ addColorStop() {} }),
  }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  const frame = () => { lineCount = 0; text.clear(); deck.render(c, compact, 1 / 60); return lineCount; };
  const tap = (key: string) => {
    const xy = text.get(key);
    expect(xy, key + ' not in ' + [...text.keys()]).toBeDefined();
    expect(deck.buttonAt(...xy!)).not.toBeNull();
    expect(deck.tap(...xy!)).toBe(true);
    frame();
  };
  const launch = (x: number, y: number) => {
    expect(deck.canAim()).toBe(true);
    deck.aim(x, y);
    deck.fire(x, y);
    frame();
    tap('速结');
    for (let i = 0; i < 400 && text.has('速结中'); i++) frame();
    expect(text.has('速结中')).toBe(false);
  };
  const open = (mode: 'zen' | 'crisis') => { deck.open(mode); frame(); };
  return { deck, frame, tap, launch, open, text, links, storage, launchSound };
}

describe('same-session practice handoff', () => {
  it.each(['zen', 'crisis'] as const)('plays a single cue only for an accepted %s launch', mode => {
    const { open, tap, deck, launchSound } = play();
    open(mode);
    if (mode === 'zen') tap('挑战本周');
    deck.aim(200, 130);
    deck.cancelAim();
    tap('暂停'); deck.fire(200, 130);
    expect(launchSound).not.toHaveBeenCalled();
    tap(mode === 'zen' ? '继续本题' : '继续短局');
    deck.fire(200, 130);
    deck.fire(200, 130);
    expect(launchSound).toHaveBeenCalledTimes(1);
  });
  it('leaves the board on transfer and reopens the picker, not a stale result', () => {
    const { open, deck, frame, text, tap, launch, links, storage } = play();
    open('zen');
    tap('挑战本周'); launch(262, 404); tap('用「直线选靶」打禅意');
    expect(links).toEqual([{ mode: 'zen', aim: 'direct' }]);
    expect(deck.isShowing).toBe(false);
    expect(deck.canAim()).toBe(false);
    open('zen');
    expect(deck.onBoard).toBe(false);
    expect(text.has('本机最少 1 杆')).toBe(true);
    tap('挑战本周'); launch(131, 445);
    expect(text.has('本题未通过')).toBe(true);
    tap('同题重试'); launch(262, 404); tap('用「直线选靶」打禅意');
    open('crisis'); tap('暂停'); tap('结束短局'); tap('返回肉鸽入口');
    open('zen');
    deck.hide(); deck.show(); frame();
    tap('挑战上上周'); launch(200, 404); launch(60, 404);
    tap('用「左墙折返」打禅意');
    expect(links).toHaveLength(3);
    expect(links[2]).toEqual({ mode: 'zen', aim: 'left' });
    expect(JSON.parse(storage.get(markKey)!)).toEqual({ schema: 1, earned: ['weekly'], active: null });
    expect(storage.size).toBe(3);
  });
  it.each([
    [278, 110, 'direct'], // hits the corner of the actual target, no third point
    [240, 157, null], // first contact is the ceiling
    [89, 157, null], // first contact is a blocker, not the golden target
  ] as const)('offers an honest handoff after a winning shot at %i, %i', (x,y,skill) => {
    const { open, tap, launch, text, storage, links, deck } = play();
    open('zen'); tap('挑战本周'); launch(x,y);
    expect(text.has('本题通过')).toBe(true);
    const before = new Map(storage);
    expect(text.has('用「直线选靶」打禅意')).toBe(skill === 'direct');
    tap(skill ? '用「直线选靶」打禅意' : '接着玩禅意');
    expect(links).toEqual([{ mode: 'zen', aim: skill }]);
    expect(deck.isShowing).toBe(false);
    const bridge = new WxPlaythrough();
    bridge.begin(links[0]);
    expect(bridge.stamp).toEqual(skill ? { plan: links[0], performed: false } : null);
    open('zen');
    expect(text.has('本机最少 1 杆')).toBe(true);
    expect(storage).toEqual(before);
  });
  it('never offers a handoff after quitting or a genuine miss', () => {
    const { open, tap, launch, text } = play();
    open('zen'); tap('挑战本周'); launch(131,445);
    expect(text.has('本题未通过')).toBe(true);
    expect(text.has('接着玩禅意')).toBe(false);
    tap('同题重试'); tap('暂停'); tap('结束本题');
    expect(text.has('接着玩禅意')).toBe(false);
  });
  it('pins an open issue across midnight, then loads the correct week on return', () => {
    const { open, tap, launch, text, storage } = play();
    open('zen'); tap('挑战本周');
    vi.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 20, 16));
    launch(262, 404); tap('用「直线选靶」打禅意'); open('zen');
    expect(text.has('2026-12-21')).toBe(true);
    expect(text.has('本机最少 1 杆')).toBe(true);
    expect([...storage.keys()].some(key => key.includes('2026-12-14:clean-hit'))).toBe(true);
    expect([...storage.keys()].some(key => key.includes('2026-12-21'))).toBe(false);
    tap('挑战本周'); expect(text.has('剩 2 杆')).toBe(true);
  });
});

function playSix(game: ReturnType<typeof play>, lose = false) {
  const success = [[200,180], [41,404], [222,541], [251.0001,476.7208], [40,120], [222,541]];
  const failure = [[200,180], [335,404], [100,305], [293.9514,456.5526], [40,120], [269,491], [270,120], [224,120]];
  for (const [index, [x, y]] of (lose ? failure : success).entries()) {
    game.launch(x, y);
    if (index === 1) game.tap(lose ? '守线' : '开孔');
    if (index === 3) game.tap(lose ? '连爆' : '分流');
  }
  expect(game.text.has(lose ? '短局结束' : '六波通关')).toBe(true);
}

describe('practice results and the existing collection', () => {
  it('offers a first stamp once, changes the display by choice only, and keeps each score separate', () => {
    const game = play();
    const { open, tap, launch, text, storage, frame } = game;
    open('zen'); tap('挑战本周'); launch(262, 404);
    expect(text.has('新纪念 · 准星留痕')).toBe(true);
    expect(new WxMilestones().selected).toBeUndefined();
    tap('在大厅展示');
    expect(text.has('已在大厅展示')).toBe(true);
    expect(new WxMilestones().selected?.id).toBe('weekly');
    tap('同题重试'); launch(262, 404);
    expect(text.has('在大厅展示')).toBe(false);
    tap('返回题页'); tap('返回禅意入口');
    open('crisis'); playSix(game);
    expect(text.has('新纪念 · 六波守线')).toBe(true);
    expect([...text.keys()].some(line => line.includes('本机新纪录'))).toBe(true);
    expect(new WxMilestones().selected?.id).toBe('weekly');
    tap('在大厅展示');
    const best = new WxMilestones().best;
    expect(best?.waves).toBe(6);
    frame(); frame();
    tap('同盘再试'); playSix(game, true);
    expect([...text.keys()].some(line => line.includes('最佳 6/6 波 ' + best!.score))).toBe(true);
    expect(text.has('在大厅展示')).toBe(false);
    expect(new WxMilestones().best).toEqual(best);
    expect(new WxMilestones().selected?.id).toBe('crisis');
    expect(storage.size).toBe(3); // two practice receipts and the pre-existing display key
    expect(JSON.parse(storage.get(markKey)!)).toEqual({schema:1,earned:['weekly','crisis'],active:'crisis'});
  });
  it('never calls an abandoned game a record, even after replaying a win', () => {
    const game = play();
    game.open('crisis'); playSix(game);
    const before = new Map(game.storage);
    game.tap('同盘再试'); game.tap('暂停'); game.tap('结束短局');
    expect(game.text.has('已提前结束 · 不计成绩')).toBe(true);
    expect([...game.text.keys()].some(line => /新纪录|新纪念/.test(line))).toBe(false);
    expect(game.storage).toEqual(before);
  });
  it.each(['broken', 'denied'])('does not celebrate or overwrite a %s save', reason => {
    const storage = reason === 'broken'
      ? new Map([[markKey, '{bad'], [markKey + ':six-best', 'garbage']]) : new Map<string,string>();
    const before = new Map(storage), game = play(storage, reason === 'denied');
    game.open('crisis'); playSix(game);
    expect(game.text.has('纪念未保存')).toBe(true);
    expect([...game.text.keys()].some(line => line.includes('本机未保存'))).toBe(true);
    expect([...game.text.keys()].some(line => /新纪录|在大厅展示|新纪念/.test(line))).toBe(false);
    expect(storage).toEqual(before);
    game.tap('带「开孔＋分流」打正式危机');
    expect(game.links).toHaveLength(1);
  });
  it('treats an unreadable or non-text value as occupied and never writes over it', () => {
    for (const getStorageSync of [() => { throw Error('denied'); }, () => ({ schema: 99 }), undefined]) {
      const setStorageSync = vi.fn();
      vi.stubGlobal('wx', { getStorageSync, setStorageSync });
      const m = new WxMilestones();
      expect(m.recordSix(6, 900)).toBeNull();
      expect(m.awardPractice('crisis')?.status).toBe('unsaved');
      expect(setStorageSync).not.toHaveBeenCalled();
    }
  });
  it('does not write through a failing fallback storage reader', () => {
    const setItem = vi.fn();
    vi.stubGlobal('wx', null);
    vi.stubGlobal('localStorage', { getItem() { throw Error('read denied'); }, setItem });
    const m = new WxMilestones();
    expect(m.recordSix(6, 900)).toBeNull();
    expect(m.awardPractice('weekly')?.status).toBe('unsaved');
    expect(setItem).not.toHaveBeenCalled();
  });
  it('does not overwrite a concurrent best or switch the badge if state changed on another page', () => {
    const game = play();
    const marks = new WxMilestones();
    const receipt = marks.awardPractice('weekly')!;
    const other = new WxMilestones();
    other.award('crisis');
    other.setActive('crisis');
    receipt.show();
    expect(receipt.status).toBe('locked');
    expect(new WxMilestones().selected?.id).toBe('crisis');
    const setStorageSync = vi.fn();
    let reads = 0;
    vi.stubGlobal('wx', {
      getStorageSync: () => ++reads === 1 ? '' : '{"waves":6,"score":1200}', setStorageSync,
    });
    expect(marks.recordSix(6, 990)).toBeNull();
    expect(setStorageSync).not.toHaveBeenCalled();
    expect(game.storage.size).toBe(1);
  });
});

describe('practice teaching with live choices', () => {
  it.each([
    ['守线', '连爆', '护盾 3', '球 10', '破盾重击 · 试打右下的盾', '爆裂余波 · 试打右侧 1 点靶'],
    ['开孔', '分流', '护盾 2', '球 11', '可先保盾 · 打贴近红线的怪', '散射双子 · 瞄最右，试扫两只'],
  ])('offers honest bonuses and then the distinct %s / %s route', (a,b,shield,balls,hint,second) => {
    const { deck, open, tap, launch, frame, text } = play();
    open('crisis'); launch(200,180); launch(41,404);
    for (const t of ['守线','开孔','盾 2→3','球 10→11','破盾重击','穿透幽灵']) expect(text.has(t),t).toBe(true);
    tap(a);
    for (const t of [shield, balls, hint]) expect(text.has(t), t).toBe(true);
    const idle = frame();
    deck.aim(265, 485);
    expect(frame()).toBeLessThan(idle); // no coaching corners over a drag
    deck.cancelAim(); expect(frame()).toBe(idle);
    expect(deck.canAim()).toBe(true);
    launch(222,541); launch(251.0001,476.7208);
    for (const t of ['连爆','分流','爆裂余波','散射双子']) expect(text.has(t),t).toBe(true);
    tap(b); expect(text.has(second)).toBe(true);
    launch(40,120);
    expect(text.has('大靶 14 点 · 拆盾或借墙绕后')).toBe(true);
    expect(text.has('剩 3 发')).toBe(true);
  });
  it('shows surviving health and a red-line choice before a lethal breach, without auto-aim', () => {
    const { open, tap, launch, text } = play();
    open('crisis');
    for (const defend of [false, true]) {
      if (defend) tap('同盘再试');
      launch(192,187); launch(192,191); tap('开孔');
      launch(207,176); launch(200,171); tap('分流');
      launch(186,192);
      expect(text.has('生命 2')).toBe(true);
      expect(text.has('大靶 14 点 · 可先守红线')).toBe(true);
      expect(text.has('剩 3 发')).toBe(true);
      if (defend) launch(269,491); else launch(186,169);
      expect(text.has(defend ? '六波通关' : '短局结束')).toBe(true);
    }
  });
  it('allows the thin-target experiment when the previous wave was defended', () => {
    const { open, tap, launch, text } = play();
    open('crisis'); launch(200,180); launch(335,404);
    expect(text.has('盾 3→4')).toBe(true);
    expect(text.has('球 9→10')).toBe(true);
    tap('开孔');
    expect(text.has('左侧试穿 · 右下保盾')).toBe(true);
  });
});
