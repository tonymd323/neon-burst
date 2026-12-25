import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { profiles } from './minigame-build.mjs';
import { compilePackage, reviewFiles, writePackage } from './factory/package.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const appid = 'wx99ac3a0c35e4c998';
const profile = profiles.find(p => p.name === 'siege-social');
const floor = '1.2.34';
const ipv4 = { ...process.env, NODE_OPTIONS:
  '--require=' + JSON.stringify(path.join(root, 'scripts/wechat-ipv4.cjs')) + ' --dns-result-order=ipv4first' };

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 180000, ...options });
  assert(result.status === 0, command + ' ' + args[0] + ' 执行失败，请检查工具、权限或网络');
  return result.stdout?.trim();
}
const git = (...args) => run('git', args);

function baseline() {
  git('fetch', 'origin', 'main');
  const head = git('rev-parse', 'HEAD');
  assert(!git('status', '--porcelain'), '工作树有未提交的改动');
  assert(head === git('rev-parse', 'origin/main') && head === git('rev-parse', 'FETCH_HEAD'),
    '当前提交与远端 main 不一致，停止发布');
  git('merge-base', '--is-ancestor', '85df3507d8835d4ee5ab9586e715c48e385c2240', head);
  return head;
}

function parts(version) {
  assert(typeof version === 'string' && /^(0|[1-9]\d{0,8})(\.(0|[1-9]\d{0,8})){2}$/.test(version),
    '版本号必须是三段十进制数字，不能有前导零');
  return version.split('.').map(Number);
}
function compare(a, b) {
  const x = parts(a), y = parts(b);
  return x[0]-y[0] || x[1]-y[1] || x[2]-y[2];
}

export function chooseVersion(response, requested, previous = floor) {
  assert(!response.error && !response.authRequired && response.success !== false &&
    Array.isArray(response.list) && response.list.length,
    '无法确认微信开发版列表。请在当前微信小游戏助手扫码登录并核对项目');
  const versions = response.list.map(row => row.user_version);
  versions.forEach(parts);
  const latest = [floor, previous, ...versions].sort(compare).at(-1);
  const [major, minor, patch] = parts(latest);
  const next = requested ?? [major, minor, patch+1].join('.');
  assert(compare(next, latest) > 0, '版本必须高于 ' + latest);
  return next;
}

export function checkBinding(config, expected = appid) {
  assert(config.compileType === 'game' && config.appid === appid && expected === appid,
    '小游戏 AppID 与霓虹爆裂不匹配');
}

function helper(workspace, ...args) {
  const output = run('minigame-helper', ['onboarding', ...args, '--workspace', workspace], { env: ipv4 });
  try { return JSON.parse(output); } catch { throw Error('微信助手返回格式异常'); }
}

function remote(workspace, binding) {
  const active = helper(workspace, 'active-project');
  assert(active.hasActiveGame && active.hasGameJson && fs.realpathSync(active.gamePath) === fs.realpathSync(binding),
    '微信助手当前项目与绑定目录不一致');
  checkBinding(JSON.parse(fs.readFileSync(path.join(binding, 'project.config.json'))), process.env.WX_APPID);
  const data = helper(workspace, 'api', 'get_dev_version_list');
  for (const item of [data, ...(Array.isArray(data.list) ? data.list : [])]) {
    for (const id of [item.appid, item.appId]) assert(id === undefined || id === appid, '后台 AppID 不匹配');
  }
  return data;
}

export function verifyUpload(result, version) {
  const log = result.stdout + '\n' + result.stderr;
  const url = log.match(/https:\/\/servicewechat\.com\/wxa\/ci\/upload\?[^\s]+/)?.[0];
  const params = url && new URL(url).searchParams;
  assert(result.status === 0 && log.includes('CLI connection: IPv4') && !log.includes('CLI connection: IPv6') &&
    /\[log\] done\s*$/m.test(log) && params?.get('appid') === appid && params.get('version') === version &&
    params.get('type') === 'miniGame', '上传失败或回执不完整，请核对微信后台、IPv4 白名单及签名，禁止直接重试');
}

async function main() {
  process.chdir(root);
  const { values } = parseArgs({ options: {
    'dry-run': { type: 'boolean' }, version: { type: 'string' }, desc: { type: 'string' },
  } });
  const dry = values['dry-run'] || process.env.npm_config_dry_run === 'true';
  const head = baseline();
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  const workspace = path.dirname(common);
  const binding = path.join(workspace, 'minigame');
  checkBinding(JSON.parse(fs.readFileSync(path.join(binding, 'project.config.json'))), process.env.WX_APPID);
  const key = process.env.WX_KEY_PATH ?? path.join(workspace, 'private.' + appid + '.key');
  assert(path.isAbsolute(key) && fs.statSync(key, { throwIfNoEntry: false })?.isFile(), '缺少本地上传密钥，请设置 WX_KEY_PATH');
  fs.accessSync(key, fs.constants.R_OK);
  const ci = path.join(run('npm', ['root', '-g']), '@weadmin/minigame-helper/node_modules/.bin/miniprogram-ci');
  fs.accessSync(ci, fs.constants.X_OK);
  const requested = values.version ?? process.env.WX_VERSION;
  const desc = values.desc ?? process.env.WX_DESC ?? '霓虹爆裂 siege-social ' + head.slice(0, 8);
  assert(desc.trim(), '发布说明不能为空');
  const receipt = path.join(common, 'wechat-' + appid + '.json');
  const last = fs.existsSync(receipt) ? JSON.parse(fs.readFileSync(receipt)).version : floor;
  const lock = receipt + '.lock';
  const fd = fs.openSync(lock, 'wx', 0o600);
  try {
    console.log('main', head, profile.name, appid);
    const version = dry ? undefined : chooseVersion(remote(workspace, binding), requested, last);
    if (dry && requested !== undefined) parts(requested);
    run('npm', ['run', 'check'], { stdio: 'inherit', timeout: 900000 });
    const files = reviewFiles(await compilePackage(profile), profile, binding);
    checkBinding(JSON.parse(files.get('project.config.json')));
    assert(JSON.parse(files.get('game.json')).openDataContext === 'openDataContext');
    assert(files.get('game.js').includes('scope.WxFriendInteraction') && files.get('game.js').includes('checkSession'));
    for (const api of ['getFriendCloudStorage','setUserCloudStorage']) assert(files.get('openDataContext/index.js').includes(api));
    const dir = fs.mkdtempSync(path.join(root, '.factory/siege-social-'));
    try {
      writePackage(dir, files);
      assert(baseline() === head, '构建期间基线已改变');
      if (dry) {
        run(ci, ['upload', '--help'], { env: ipv4 });
        console.log('演练通过，未查微信后台版本、未上传');
        return;
      }
      assert(chooseVersion(remote(workspace, binding), requested, last) === version, '后台版本已变化，请重新检查');
      console.log('上传开发版', version);
      const result = spawnSync(ci, ['upload', '--appid', appid, '--pp', dir, '--pkp', key,
        '--pt', 'miniGame', '--uv', version, '--ud', desc, '--robot', '1', '--threads', '2', '--verbose=false'],
        { env: ipv4, encoding: 'utf8', timeout: 300000, maxBuffer: 8388608 });
      verifyUpload(result, version);
      fs.writeFileSync(receipt + '.tmp', JSON.stringify({ version, head, appid }));
      fs.renameSync(receipt + '.tmp', receipt);
      console.log('IPv4 上传回执已确认', version, head);
      const after = remote(workspace, binding);
      assert(!after.error && !after.authRequired && after.success !== false && after.list?.some(row => row.user_version === version),
        '后台尚未确认新版本，请人工核对，勿重复上传');
      console.log('微信开发版列表已确认', version);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.code === 'EEXIST' ? '发布锁已存在，请先检查其他发布进程和后台版本' :
      error.code && error.code !== 'ERR_ASSERTION' ? '发布中止 ' + error.code : error.message);
    process.exitCode = 1;
  });
}
