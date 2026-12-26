import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { bundleOptions, parseBuild, profiles } from './minigame-build.mjs';
import { checkGraph, checkPackageBudget, PACKAGE_BUDGET, compilePackage, reviewFiles, writePackage } from './factory/package.mjs';
import { inventory, latestRun, publishRun, sourceInventory, verifyPackage, verifySource } from './factory/evidence.mjs';
import { validateAsset } from './factory/assets.mjs';
import { launch } from './factory/runtime.mjs';
import { impact } from './factory/impact.mjs';

const preview = '--cohesion-preview';
const siege = '--protocol-siege';
const social = '--wechat-social';
const trial = '--trial';
const matrix = {
  release: [], trial: [trial], preview: [preview], siege: [preview, siege],
  social: [preview, social], 'siege-social': [preview, siege, social],
};

function scratch(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'neon-')));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  return dir;
}

test('only supported profiles can be selected', () => {
  assert.deepEqual(profiles.map(item => item.name), Object.keys(matrix));
  for (const args of [[trial, preview], [social], [siege], [trial, siege],
    [preview, '--force-assets'], [trial, '--force-assets'], ['--protcol-siege'], ['--trial=false'], ['release']]) {
    assert.throws(() => parseBuild(args), args.join(' '));
  }
});

for (const [name, args] of Object.entries(matrix)) {
  test('entry and flags: ' + name, () => {
    const profile = parseBuild(args.toReversed());
    assert.equal(profile.name, name);
    const options = bundleOptions(profile);
    assert.deepEqual(options.define, {
      __WX_TRIAL__: String(args.includes(trial)),
      __WX_COHESION__: String(args.includes(preview)),
      __WX_SIEGE__: String(args.includes(siege)),
      __WX_SOCIAL__: String(args.includes(social)),
      'process.env.NODE_ENV': '"production"',
    });
    assert.equal(options.entryPoints.game, 'src/minigame/' + (args.includes(preview) ? 'preview' : 'main') + '.ts');
    assert.equal(!!options.entryPoints['openDataContext/index'], args.includes(social));
  });
}

test('rejects forbidden runtime dependencies', () => {
  const release = parseBuild([]);
  const edge = (from, to) => ({ ['src/' + from]: { imports: [{ path: 'src/' + to }] } });
  assert.throws(() => checkGraph(edge('game/engine.ts', 'minigame/wxShim.ts'), release));
  assert.throws(() => checkGraph(edge('render/renderer.ts', 'minigame/wxHud.ts'), release));
  assert.throws(() => checkGraph(edge('minigame/wxHud.ts', 'game/protocolRandom.ts'), release));
  assert.throws(() => checkGraph(edge('game/protocolTutorial.ts', 'game/protocolRandom.ts'), release));
  assert.throws(() => checkGraph(edge('practice/p2/game/board.ts', 'game/board.ts'), release));
  assert.throws(() => checkGraph(edge('net/api.ts', 'game/types.ts'), release));
});

test('impact distinguishes live, practice, open data and shared dependencies', async () => {
  const practice = await impact(['src/practice/p2/game/engine.ts']);
  assert.deepEqual(practice.builds, ['preview', 'siege', 'social', 'siege-social']);
  assert(practice.tests.includes('tests/wxPracticeDeck.test.ts'));
  const friends = await impact(['src/minigame/openDataFriends.ts']);
  assert.deepEqual(friends.builds, ['social', 'siege-social']);
  const legacy = await impact(['src/minigame/openDataContext.js']);
  assert.deepEqual(legacy.builds, ['release', 'trial', 'preview', 'siege']);
  const audio = await impact(['./src/minigame/wxAudio.ts']);
  assert.deepEqual(audio.builds, Object.keys(matrix));
  assert(audio.tests.includes('tests/wxAudio.test.ts'));
  assert(audio.manual.some(task => task.includes('静音')));
  assert.deepEqual((await impact(['minigame/assets/audio/nb-13.m4a'])).builds, Object.keys(matrix));
  assert.deepEqual((await impact(['minigame/assets/art/districts.jpg'])).builds, Object.keys(matrix));
});

test('accounts for every raw package byte, including a second execution context', () => {
  const mock = new Map([['game.js', Buffer.alloc(PACKAGE_BUDGET - 1)], ['openDataContext/index.js', Buffer.alloc(1)]]);
  assert.equal(checkPackageBudget(mock), PACKAGE_BUDGET);
  mock.set('game.json',Buffer.from('{}'));
  assert.throws(() => checkPackageBudget(mock), /exceeds local budget by 2 bytes/);
});

test('rejects truncated art, sound effects and music', () => {
  for (const file of ['equip.png', 'court.jpg', 'hit.wav', 'bgm.m4a']) {
    assert.throws(() => validateAsset(file, Buffer.alloc(64)));
  }
});

test('rejects an altered, incomplete, linked or contaminated package', t => {
  const dir = scratch(t);
  const files = new Map([['game.js', Buffer.from('original')]]);
  writePackage(dir, files);
  verifyPackage(dir, files);
  const target = path.join(dir, 'game.js');
  fs.writeFileSync(target, 'modified');
  assert.throws(() => verifyPackage(dir, files), /mismatch/);
  fs.unlinkSync(target);
  assert.throws(() => verifyPackage(dir, files), /missing/);
  writePackage(dir, files);
  fs.writeFileSync(path.join(dir, 'private.key'), 'fixture');
  assert.throws(() => verifyPackage(dir, files), /Unexpected/);
  fs.symlinkSync(target, path.join(dir, 'shortcut'));
  assert.throws(() => verifyPackage(dir, files), /link/);
});

test('input inventory reports drift without including local credentials or generated projects', () => {
  const source = sourceInventory();
  verifySource(source);
  const paths = Object.keys(source.files);
  assert(paths.includes('src/minigame/main.ts') && paths.includes('tests/fixtures/d484d8d-weekly.json'));
  assert(paths.includes('worker/src/validation.ts'));
  assert(!paths.some(file => file.startsWith('.factory/') || file.endsWith('.key') || file.includes('project.config.json')));
  assert(!paths.includes('minigame/game.js'));
  delete source.files['src/game/engine.ts'];
  source.sha256 = 'previous';
  assert.throws(() => verifySource(source), /Inputs changed \(1\).*\n.*src\/game\/engine\.ts/);
});

test('publication preserves the previous run and detects report tampering', t => {
  const root = scratch(t);
  const stage = () => fs.mkdtempSync(path.join(root, '.stage-1-'));
  const report = {
    schema: 2, createdAt: new Date().toISOString(), node: process.version,
    source: { revision: null, sha256: 'input' }, packages: {},
    checks: { testFiles: 1, tests: 1, tooling: 1, simulation: { ladderResults: [{ runs: 3 }] } },
  };
  const previous = publishRun(stage(), report, root);
  const bad = stage();
  fs.writeFileSync(path.join(bad, 'report.json'), 'partial');
  assert.throws(() => publishRun(bad, {}, root));
  assert.equal(latestRun(root).dir, previous);
  const next = publishRun(stage(), report, root);
  assert.equal(latestRun(root).dir, next);
  assert(fs.existsSync(previous));
  const markdown = path.join(next, 'report.md');
  const summary = fs.readFileSync(markdown);
  fs.appendFileSync(markdown, 'changed');
  assert.throws(() => latestRun(root), /Summary integrity/);
  fs.writeFileSync(markdown, summary);
  fs.appendFileSync(path.join(next, 'report.json'), ' ');
  assert.throws(() => latestRun(root), /integrity/);
});

test('trial cannot replace a playable live checkpoint on the same device', async () => {
  const storage = new Map();
  const liveFiles = await compilePackage(parseBuild([]));
  const live = launch(liveFiles, 375, 812, storage);
  live.frame();
  live.tap('禅意泼墨');
  const before = new Map(storage);
  assert(before.has('neon_burst_wx_checkpoint_v1'));
  const trialFiles = await compilePackage(parseBuild([trial]));
  const trialGame = launch(trialFiles, 375, 812, storage);
  assert(trialGame.frame().includes('本机试玩'));
  const start = trialGame.tap('逆火协议').find(text => text.startsWith('开始挑战'));
  trialGame.tap(start);
  trialGame.tap('雷霆超导核');
  trialGame.events.Hide();
  for (const [k, value] of before) assert.equal(storage.get(k), value, k);
  for (const [files, mode] of [[liveFiles, '禅意泼墨'], [trialFiles, '逆火协议']]) {
    const pause = launch(files, 375, 812, storage).frame();
    assert(pause.includes('继续战斗') && pause.includes(mode));
  }
  assert.notEqual(inventory(liveFiles).sha256, inventory(trialFiles).sha256);
});

test('a parked run blocks locked practice and remains playable after the compact lobby', async () => {
  const files = await compilePackage(parseBuild([preview, siege, social]));
  const storage = new Map();
  const start = () => launch(files, 320, 568, storage, { isolated: true });
  const game = start();
  game.frame();
  game.tap('禅意泼墨');
  if (game.tap('开始 禅意泼墨').includes('跳过引导')) game.tap('跳过引导');
  game.events.Hide();
  const restored = start();
  assert(restored.frame().includes('继续战斗'));
  assert(restored.tap('暂存回大厅').includes('暂存 · 第 1 波'));
  const before = new Map(storage);
  const mode = restored.tap('逆火协议');
  assert(!mode.includes('试玩 · 不计榜'));
  assert.deepEqual(restored.tap('请先继续或结算暂存局'), mode);
  assert.deepEqual(storage, before);
  restored.tap('×');
  assert(restored.tap('继续').includes('拖动瞄准'));
  assert.deepEqual(storage, before);
});

test('memory warnings quiet the current session without persisting an effects or audio preference', async () => {
  const files = await compilePackage(parseBuild([preview, siege, social]));
  const storage = new Map();
  const run = () => launch(files, 320, 568, storage, { isolated: true });
  const client = run();
  client.frame();
  const before = new Map(storage);
  client.events.MemoryWarning({ level: 10 });
  assert(client.frame(1).includes('微信登录'));
  assert.deepEqual(client.frame(49), []);
  assert(client.frame(35).includes('好友榜'));
  assert(client.tap('设置').includes('精简特效已自动减弱闪烁'));
  assert.deepEqual(storage, before);
  const restarted = run();
  restarted.frame();
  assert(!restarted.tap('设置').includes('精简特效已自动减弱闪烁'));
});

test('WeChat ES6 conversion must not import outside the social open data domain', async () => {
  const files = await compilePackage(parseBuild([preview, siege, social]));
  const source = files.get('openDataContext/index.js').toString();
  // These constructs cause the WeChat compiler to inject @babel/runtime
  // imports after bundling. A VM-only smoke test cannot observe that step.
  assert.doesNotMatch(source, /\b(?:require|import)\s*\(|\.\.\.|\bfor\s*\([^)]*\sof\s|\btypeof\b[^;{}]{0,60}[!=]==?["']object["']/);
});

test('isolated builds cannot launch without an isolated store', async () => {
  for (const args of [[trial], [preview]]) {
    const files = await compilePackage(parseBuild(args));
    const game = launch(files, 320, 620, new Map(), { noStorage: true });
    assert(game.initialText.includes('此打开方式无法隔离存档'));
    assert.equal(game.events.TouchStart, undefined);
    assert.deepEqual(game.writes, []);
  }
});

test('only a review copy can receive the AppID of a bound Mini Game', async t => {
  const profile = parseBuild([trial]);
  const files = await compilePackage(profile);
  const source = scratch(t);
  const config = 'project.config.json';
  const bound = { compileType: 'game', appid: 'wx' + '0'.repeat(16), privateSetting: 'fixture' };
  const project = path.join(source, config);
  fs.writeFileSync(project, JSON.stringify(bound));
  const unbound = reviewFiles(files, profile);
  const copy = reviewFiles(files, profile, source);
  assert.equal(JSON.parse(unbound.get(config)).appid, undefined);
  assert.equal(JSON.parse(copy.get(config)).appid, bound.appid);
  assert.equal(JSON.parse(copy.get(config)).privateSetting, undefined);
  assert.equal(JSON.parse(files.get(config)).appid, 'touristappid');
  for (const [file, data] of files) if (file !== config) assert(copy.get(file).equals(data));
  assert.equal(fs.readFileSync(project, 'utf8'), JSON.stringify(bound));
  for (const patch of [{ compileType: 'miniprogram' }, { appid: 'touristappid' }]) {
    fs.writeFileSync(project, JSON.stringify({ ...bound, ...patch }));
    assert.throws(() => reviewFiles(files, profile, source), /bound Mini Game/);
  }
});

import { checkBinding, chooseVersion, verifyUpload } from './wechat-release.mjs';

test('WeChat IPv4 override is process-local and limited to the exact CI hostname', () => {
  // Exercise the actual preload in a separate process, without making requests.
  const script = `
    const dns = require('node:dns');
    const assert = require('node:assert/strict');
    dns.lookup = (host, options, cb) => {
      assert.equal(options.family, 4);
      cb(null, '127.0.0.1', 4);
    };
    require('./scripts/wechat-ipv4.cjs');
    const host = 'servicewechat.com';
    const addr = process.env.WX_CI_IPV4;
    let calls = 0;
    dns.lookup(host, (err, ip, family) => {
      assert.ifError(err); assert.equal(ip, addr); assert.equal(family, 4); calls++;
    });
    dns.lookup(host, {all:true}, (err, records) => {
      assert.ifError(err); assert.deepEqual(records, [{address:addr, family:4}]); calls++;
    });
    dns.lookup(host + '.example.org', (err, ip) => {
      assert.ifError(err); assert.equal(ip, '127.0.0.1'); calls++;
    });
    process.on('exit', () => assert.equal(calls, 3));
  `;
  const check = WX_CI_IPV4 => spawnSync(process.execPath, ['-e', script],
    {encoding: 'utf8', env: {...process.env, WX_CI_IPV4}});
  const ok = check('1.1.1.1');
  assert.equal(ok.status, 0, ok.stderr);
  for (const ip of ['::1', '127.0.0.1', '10.1.1.2', '198.18.0.1', '198.19.255.254', 'invalid']) {
    const bad = check(ip);
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /WX_CI_IPV4 must be a routable IPv4/);
  }
});

test('WeChat version ordering uses numeric components and local history', () => {
  const data = { list: [{user_version:'1.10.3'}, {user_version:'1.9.99'}] };
  assert.equal(chooseVersion(data), '1.10.4');
  assert.equal(chooseVersion(data, undefined, '2.0.0'), '2.0.1');
  assert.equal(chooseVersion(data, '2.1.0'), '2.1.0');
  for (const version of ['1.10.3','1.9.999','01.11.1','2.0','2.1.x','']) {
    assert.throws(() => chooseVersion(data, version));
  }
});

test('WeChat requires a verified game and readable version list', () => {
  for (const data of [{ list: [] }, { list: [{}] }, { list: [{user_version:'v1'}] },
    { authRequired:true, list:[{user_version:'1.2.34'}] }]) assert.throws(() => chooseVersion(data));
  const game = { appid:'wx99ac3a0c35e4c998', compileType:'game' };
  checkBinding(game);
  assert.throws(() => checkBinding(game, 'wx0000000000000000'));
  assert.throws(() => checkBinding({...game, appid:'touristappid'}));
  assert.throws(() => checkBinding({...game, compileType:'miniprogram'}));
});

test('WeChat requires matching IPv4 upload evidence and successful exit', () => {
  const stdout = 'https://servicewechat.com/wxa/ci/upload?type=miniGame&appid=wx99ac3a0c35e4c998&version=1.2.35\n[log] done';
  const receipt = { stdout, stderr:'CLI connection: IPv4', status:0 };
  verifyUpload(receipt, '1.2.35');
  for (const patch of [{status:1}, {stderr:''}, {stderr:'CLI connection: IPv6'},
    {stdout:stdout.replace('done','failed')}, {stdout:stdout.replace('wx99','wx00')}]) {
    assert.throws(() => verifyUpload({...receipt,...patch}, '1.2.35'));
  }
  assert.throws(() => verifyUpload(receipt, '1.2.36'));
});
