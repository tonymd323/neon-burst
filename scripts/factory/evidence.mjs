import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { baseAssets, tracks, sha256 } from './assets.mjs';

function listFiles(root) {
  const names = [];
  function walk(relative) {
    const dir = path.join(root, relative);
    assert(fs.lstatSync(dir).isDirectory(), 'Expected a real directory: ' + dir);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) walk(file);
      else {
        assert(entry.isFile(), 'Unexpected link or special file: ' + file);
        names.push(file);
      }
    }
  }
  walk('');
  return names.sort();
}

// Tests also import shared code outside src/ (for example score validation).
// Follow the TypeScript project, including type-only dependencies, independently
// of the Git index. npm ci supplies external packages from the lock file.
function typescriptInputs() {
  const output = execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--listFilesOnly'], { encoding: 'utf8' });
  return output.trim().split(/\r?\n/).map(file => path.relative('.', file).split(path.sep).join('/'))
    .filter(file => !file.split('/').includes('node_modules'));
}

export function sourceInventory() {
  const names = [
    'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'soundtrack/track-manifest.json', 'soundtrack/render_score.py',
    ...typescriptInputs(),
    ...[...baseAssets, ...tracks].map(file => 'minigame/' + file),
    ...['src', 'tests', 'scripts'].flatMap(dir => listFiles(dir)
      .filter(name => /\.(mjs|js|json)$/.test(name)).map(name => dir + '/' + name)),
  ];
  const entries = [...new Set(names)].sort().map(name => {
    assert(!path.isAbsolute(name) && !name.startsWith('../'), 'Input outside project: ' + name);
    assert(fs.lstatSync(name).isFile() && fs.realpathSync(name) === path.resolve(name), 'Unexpected input link: ' + name);
    return [name, sha256(fs.readFileSync(name))];
  });
  return { sha256: sha256(JSON.stringify(entries)), files: Object.fromEntries(entries) };
}

export function verifySource(expected) {
  const current = sourceInventory();
  if (expected.sha256 === current.sha256) return;
  const before = expected.files ?? {};
  const names = new Set([...Object.keys(before), ...Object.keys(current.files)]);
  const changes = [...names].filter(file => before[file] !== current.files[file]);
  const sample = changes.slice(0, 8).map(file => '  ' + JSON.stringify(file)).join('\n');
  throw new Error('Inputs changed (' + changes.length + '). Run npm run factory\n' + sample);
}

export function inventory(files) {
  const hashes = Object.fromEntries([...files.keys()].sort().map(file => [file, sha256(files.get(file))]));
  return {
    bytes: [...files.values()].reduce((sum, data) => sum + data.length, 0),
    gameBytes: files.get('game.js').length,
    sha256: sha256(JSON.stringify(hashes)),
    files: hashes,
  };
}

// Verification uses the expected files from a fresh build, never paths supplied by a report.
export function verifyPackage(dir, expected) {
  assert.deepEqual(listFiles(dir), [...expected.keys()].sort(), 'Unexpected or missing files in ' + dir);
  for (const [file, data] of expected) {
    const target = path.join(dir, file);
    assert(fs.readFileSync(target).equals(data), 'Package content mismatch: ' + target);
  }
}

export function renderReport({ createdAt, node, source, checks, packages }) {
  const revision = source.revision ? source.revision.slice(0, 12) + (source.dirty ? '（含未提交改动）' : '') : '无 Git 信息';
  const games = checks.simulation.ladderResults.reduce((sum, row) => sum + row.runs, 0);
  const table = Object.entries(packages).map(([profile, item]) =>
    '| ' + [profile, item.gameBytes, item.bytes, item.sha256.slice(0, 16)].join(' | ') + ' |');
  return [
    '# 霓虹爆裂 · 本地候选包', '',
    [createdAt, 'Node ' + node, revision, '输入 ' + source.sha256.slice(0, 16)].join(' · '), '',
    '类型检查通过，' + checks.testFiles + ' 个文件的 ' + checks.tests + ' 项测试、' +
      checks.tooling + ' 项构建测试和 ' + games + ' 局固定种子模拟通过。', '',
    '| 构建 | game.js 字节 | 目录总字节 | 清单 SHA-256 前 16 位 |',
    '| --- | ---: | ---: | --- |', ...table, '',
    '各包已复编并逐文件比对。已在模拟微信环境运行主程序与开放数据域。详细样本和文件摘要保存在同批次的 `report.json`。', '',
    '## 待验收', '',
    '- 在微信开发者工具或真机检查触控、遮挡、教学与声音。社交版本另验双账号授权和好友榜。',
    '- 候选包均使用游客配置。发布前核对 release、绑定信息和广告开关，取得发布授权。', '',
  ].join('\n');
}

export function publishRun(stage, report, root) {
  const id = path.basename(stage).replace(/^\.stage-/, '');
  const dest = path.join(root, 'runs', id);
  const text = JSON.stringify(report, null, 2) + '\n';
  fs.writeFileSync(path.join(stage, 'report.json'), text, { flag: 'wx' });
  fs.writeFileSync(path.join(stage, 'report.md'), renderReport(report), { flag: 'wx' });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  assert.equal(fs.realpathSync(path.dirname(dest)), path.resolve(path.dirname(dest)), 'Runs directory is a link');
  fs.renameSync(stage, dest);
  const pointer = path.join(root, '.latest-' + id);
  fs.writeFileSync(pointer, JSON.stringify({ id, sha256: sha256(text) }) + '\n', { flag: 'wx' });
  fs.renameSync(pointer, path.join(root, 'latest.json'));
  return dest;
}

export function latestRun(root) {
  const pointer = path.join(root, 'latest.json');
  assert(fs.existsSync(pointer), 'No local candidates. Run npm run factory');
  assert(fs.lstatSync(pointer).isFile(), 'Expected a regular latest.json');
  const { id, sha256: digest } = JSON.parse(fs.readFileSync(pointer, 'utf8'));
  assert.match(id, /^\d+-[A-Za-z0-9]{6}$/);
  const dir = path.join(root, 'runs', id);
  assert.equal(fs.realpathSync(dir), path.resolve(dir), 'Run directory is a link');
  const json = path.join(dir, 'report.json');
  assert(fs.lstatSync(json).isFile(), 'Expected a regular report.json');
  const text = fs.readFileSync(json, 'utf8');
  assert.equal(sha256(text), digest, 'Report integrity check failed');
  const report = JSON.parse(text);
  assert.equal(report.schema, 2, 'Outdated report. Run npm run factory');
  const md = path.join(dir, 'report.md');
  assert(fs.lstatSync(md).isFile() && fs.readFileSync(md, 'utf8') === renderReport(report),
    'Summary integrity check failed');
  return { dir, report };
}
