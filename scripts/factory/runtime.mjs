import assert from 'node:assert/strict';
import vm from 'node:vm';

// Exercise the emitted IIFE with no browser, network or real user storage. We
// record text positions after the canvas transform so taps use actual hitboxes.
function makeCanvas(labels) {
  let a = 1, b = 0, c = 0, d = 1, x = 0, y = 0;
  const stack = [];
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({
    canvas,
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    measureText(text) { return { width: Array.from(String(text)).length * 12 }; },
    save() { stack.push([a,b,c,d,x,y]); },
    restore() { [a,b,c,d,x,y] = stack.pop(); },
    setTransform(...values) { [a,b,c,d,x,y] = values; },
    translate(px, py) { x += a*px + c*py; y += b*px + d*py; },
    scale(w, h) { a *= w; b *= w; c *= h; d *= h; },
    rotate(angle) {
      const cos = Math.cos(angle), sin = Math.sin(angle);
      [a,b,c,d] = [a*cos+c*sin, b*cos+d*sin, c*cos-a*sin, d*cos-b*sin];
    },
    fillText(label, px, py) {
      labels.push({ label: String(label), clientX: a*px + c*py + x, clientY: b*px + d*py + y });
    },
  }, { get: (target, key) => target[key] ?? (() => {}) });
  return canvas;
}

export function launch(files, width = 375, height = 812, storage = new Map(), { isolated = false, noStorage = false } = {}) {
  const labels = [], errors = [], reads = [], writes = [], toasts = [];
  const events = {}, timers = new Map();
  let now = Date.UTC(2026, 11, 17), timer = 0, nextFrame, seed = 101;
  const wx = {
    createCanvas: () => makeCanvas(labels),
    createImage: () => ({
      set src(file) {
        if (!files.has(file)) errors.push('Missing texture: ' + file);
        this.width = this.height = 144;
        this.onload?.();
      },
    }),
    getWindowInfo: () => ({ windowWidth: width, windowHeight: height, pixelRatio: 1 }),
    getStorageSync(key) { reads.push(key); return storage.get(key) ?? ''; },
    setStorageSync(key, data) { writes.push(key); storage.set(key, data); },
    removeStorageSync(key) { writes.push(key); storage.delete(key); },
    showToast({ title }) { toasts.push(title); },
  };
  if (noStorage) {
    delete wx.getStorageSync;
    delete wx.setStorageSync;
  }
  // Provide the APIs so accidental passthrough fails even on the development host.
  if (isolated) {
    wx.getAccountInfoSync = () => ({ miniProgram: { appId: 'wx' + '0'.repeat(16), envVersion: 'develop' } });
    for (const name of ['login', 'checkSession', 'authorize', 'getSetting', 'getUserProfile', 'getOpenDataContext', 'setUserCloudStorage',
      'createRewardedVideoAd', 'createBannerAd', 'createInterstitialAd', 'request', 'shareAppMessage']) {
      wx[name] = () => { errors.push('Unexpected wx.' + name); };
    }
  }
  for (const name of ['TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Show', 'Hide', 'MemoryWarning',
    'WindowResize', 'AudioInterruptionBegin', 'AudioInterruptionEnd']) {
    wx['on' + name] = handler => { events[name] = handler; };
  }
  const record = (...args) => errors.push(args.join(' '));
  const context = vm.createContext({
    wx, console: { error: record, warn: record, log() {}, info() {} },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    },
    Math: Object.assign(Object.create(Math), {
      random() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      },
    }),
    requestAnimationFrame: callback => { nextFrame = callback; },
    setTimeout(callback, delay) { timers.set(++timer, { callback, at: now + delay }); return timer; },
    clearTimeout: id => timers.delete(id),
  }, { codeGeneration: { strings: false, wasm: false } });
  vm.runInContext(files.get('game.js').toString(), context, { filename: 'game.js', timeout: 5000 });

  function frame(ms = 50) {
    now += ms;
    for (const [id, t] of [...timers]) {
      if (t.at <= now && timers.delete(id)) t.callback();
    }
    labels.length = 0;
    const draw = nextFrame;
    nextFrame = undefined;
    draw(now);
    assert.equal(typeof nextFrame, 'function', 'Game stopped scheduling frames');
    assert.deepEqual(errors, []);
    return labels.map(item => item.label);
  }

  function tap(label, index = 0) {
    const hit = labels.filter(item => item.label === label)[index];
    assert(hit, 'Missing control: ' + label + ' on ' + labels.map(l => l.label).join(' / '));
    const finger = { ...hit, identifier: 1 };
    events.TouchStart({ touches: [finger], changedTouches: [finger] });
    events.TouchEnd({ touches: [], changedTouches: [finger] });
    return frame();
  }
  return { frame, tap, events, storage, reads, writes, toasts, initialText: labels.map(item => item.label) };
}

function resume(game) {
  game.events.Hide();
  assert.deepEqual(game.frame(), []);
  game.events.Show();
  return game.frame(500);
}

function fire(game) {
  const start = { identifier: 1, clientX: 156, clientY: 435 };
  const finger = { identifier: 1, clientX: 189, clientY: 291 };
  game.events.TouchStart({ touches: [start], changedTouches: [start] });
  game.events.TouchMove({ touches: [finger], changedTouches: [finger] });
  game.frame();
  game.events.TouchEnd({ touches: [], changedTouches: [finger] });
  assert(game.frame().includes('速结'), 'Shot did not enter flight');
}

const checkpoint = 'neon_burst_wx_checkpoint_v1';

export function smokeGame(profile, files) {
  const storage = new Map();
  if (profile.trial) storage.set(checkpoint, 'keep-live-checkpoint');
  const host = { isolated: profile.trial || profile.preview };
  const game = launch(files, 375, 812, storage, host);
  const menu = game.frame();
  for (const key of ['霓虹爆裂', '逆火协议', '禅意泼墨', '涂地肉鸽挑战']) {
    assert(menu.includes(key), 'Missing menu item: ' + key);
  }
  assert.equal(menu.includes('私测'), profile.preview);
  assert.equal(menu.includes('试玩 · 不计排名'), profile.trial);
  assert.equal(menu.includes('好友榜'), profile.social);
  if (profile.social) {
    assert(menu.includes('微信登录') && menu.includes('游客'));
    const direct = game.tap('好友榜');
    assert(direct.includes('授权并查看') && direct.includes('微信好友榜'));
    // launch() deliberately fails the smoke test on any unexpected auth,
    // user profile, open domain or cloud API before explicit consent.
    game.tap('×');
  }
  for (const id of ['11','12','13']) assert(files.has('assets/audio/nb-' + id + '.m4a'));
  assert(!files.has('assets/audio/bgm.m4a'), 'Unused legacy music in ' + profile.name);
  if (profile.preview) {
    game.tap('排行榜');
    const friends = game.tap('微信好友榜');
    assert.equal(friends.includes('授权并查看'), profile.social, 'Wrong social capability in ' + profile.name);
    game.tap('×');
  }
  const conditions = game.tap('逆火协议');
  if (profile.preview) {
    assert(conditions.includes('试玩 · 不计榜'));
    assert.equal(conditions.some(text => text.includes('第三波起破阵')), profile.siege);
    const visitor = launch(files, 320, 568, new Map(), host);
    visitor.frame();
    const terms = visitor.tap('逆火协议');
    assert(terms.some(t => t.includes('不领奖')) && terms.some(t => t.includes('不保留进度')));
    const before = visitor.writes.length;
    assert(visitor.tap('试玩 · 不计榜').includes('选择初始流派'));
    visitor.tap('雷霆超导核');
    visitor.events.Hide();
    assert.deepEqual(visitor.writes.slice(before), [], 'Guest practice must not persist gameplay');
    game.tap('×');
    game.tap('涂地肉鸽挑战');
    assert(game.tap('六波练习').includes('第 1 / 6 波'));
    assert(resume(game).includes('继续短局'));
    game.tap('继续短局');
    fire(game);
    assert(game.writes.every(key => key.startsWith('nb_cohesion_preview_v1:')), 'Preview wrote to live storage');
    assert(!game.writes.some(key => key.endsWith(checkpoint)), 'Practice saved a formal run');
  } else {
    if (profile.trial) {
      const start = conditions.find(text => text.startsWith('开始挑战'));
      assert(start && game.tap(start).includes('选择初始流派'));
      assert(game.tap('雷霆超导核').includes('试玩'));
    } else {
      assert(conditions.includes('击败危机 V 第 15 波首领'));
      assert(game.tap('禅意泼墨').includes('第 1 波'));
    }
    resume(game);
    const key = (profile.trial ? 'nb_trial_v1:' : '') + checkpoint;
    const { data } = JSON.parse(storage.get(key));
    const { state } = JSON.parse(data.payload);
    assert.equal(state.mode, profile.trial ? 'roguelite' : 'zen');
    if (profile.trial) {
      assert.equal(state.protocol.config.practice, true);
      assert.equal(storage.get(checkpoint), 'keep-live-checkpoint');
      assert(game.writes.every(k => k.startsWith('nb_trial_v1:')), 'Trial wrote to live storage');
    }
    const cold = launch(files, 320, 620, storage, host);
    const pause = cold.frame();
    assert(pause.some(label => label.startsWith('已恢复')), 'Cold resume failed');
    assert.equal(pause.some(label => label.includes('P95')), profile.trial);
    const board = cold.tap('继续战斗');
    assert(board.some(label => label.startsWith('第 1 波')), 'Restored game did not resume');
    if (board.includes('跳过引导')) cold.tap('跳过引导');
    fire(cold);
    assert.deepEqual(cold.toasts, []);
    if (profile.trial) {
      assert([...game.reads, ...cold.reads, ...cold.writes].every(k => k.startsWith('nb_trial_v1:')),
        'Trial accessed another storage namespace');
    }
  }
  assert.deepEqual(game.toasts, []);
}

export function smokeLeaderboard(files) {
  const labels = [], requested = [];
  let receive;
  const wx = {
    getSharedCanvas: () => makeCanvas(labels),
    onMessage(fn) { receive = fn; },
    getFriendCloudStorage(options) {
      requested.push(...options.keyList);
      options.success({ data: [] });
    },
  };
  vm.runInNewContext(files.get('openDataContext/index.js').toString(), { wx }, { timeout: 2000 });
  receive({ type: 'render_friends', mode: 'zen', width: 560, height: 490 });
  assert.deepEqual(requested, ['nb_best_zen']);
  assert(labels.length > 0);
}
