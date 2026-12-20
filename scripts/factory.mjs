import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { run as runTests } from 'node:test';
import { fileURLToPath } from 'node:url';
import { profiles } from './minigame-build.mjs';
import { compilePackage, reviewFiles, writePackage } from './factory/package.mjs';
import { inventory, latestRun, publishRun, sourceInventory, verifyPackage, verifySource } from './factory/evidence.mjs';
import { smokeGame, smokeLeaderboard } from './factory/runtime.mjs';

const root = '.factory';
const command = process.argv[2];
const run = (args, options) => execFileSync(process.execPath, args, { stdio: 'inherit', ...options });
const capture = (args, env) => JSON.parse(run(args, { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'inherit'] }));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

async function checkTooling() {
  let summary;
  for await (const { type, data } of runTests({ files: ['scripts/check-minigame.mjs'], execArgv: [] })) {
    if (type === 'test:fail') console.error(data.name, data.details.error);
    if (type === 'test:stderr') process.stderr.write(data.message);
    if (type === 'test:summary' && !data.file) summary = data;
  }
  assert(summary?.success && summary.counts.tests > 0 && summary.counts.tests === summary.counts.passed,
    'Incomplete tooling tests. Run node --test scripts/check-minigame.mjs');
  console.log('Tooling:', summary.counts.passed, 'tests passed');
  return summary.counts.passed;
}

async function checkSource(stage) {
  console.log('TypeScript');
  run(['node_modules/typescript/bin/tsc', '--noEmit']);
  const results = path.join(stage, 'vitest.json');
  run(['node_modules/vitest/vitest.mjs', 'run', '--reporter=default', '--reporter=json', '--outputFile.json=' + results]);
  const suite = JSON.parse(fs.readFileSync(results, 'utf8'));
  fs.unlinkSync(results);
  assert(suite.success && suite.numPassedTests > 0 && suite.numPassedTests === suite.numTotalTests, 'Incomplete Vitest run');
  const tooling = await checkTooling();
  const balance = capture([fileURLToPath(import.meta.resolve('vite-node/cli')), 'scripts/audit-balance.ts'], {
    ...process.env, AUDIT_SEED: '101', AUDIT_SEED_COUNT: '1', LADDER_ONLY: '1',
  });
  const { ladderResults, sample } = balance;
  assert.equal(ladderResults.length, 13);
  assert(ladderResults.every(row => row.runs === 3 && row.avgTurns > 0 && Number.isFinite(row.winRate)));
  console.log('Simulation:', ladderResults.length * 3, 'completed games');
  return { testFiles: suite.testResults.length, tests: suite.numPassedTests, tooling, simulation: { sample, ladderResults } };
}

async function packageMatrix(stage, previous) {
  const packages = {};
  for (const profile of profiles) {
    const dir = path.join(stage, profile.name);
    const files = await compilePackage(profile);
    if (!previous) writePackage(dir, files);
    const info = inventory(files);
    verifyPackage(dir, files);
    smokeGame(profile, files);
    if (profile.social) {
      const audit = capture(['scripts/verify-wx-social-open-data.mjs', dir]);
      assert.equal(audit.openDataSha256, info.files['openDataContext/index.js']);
      assert(audit.cases.length > 0);
      info.openDataCases = audit.cases;
    } else {
      smokeLeaderboard(files);
    }
    if (previous) assert.deepEqual(info, previous[profile.name], 'Inconsistent report: ' + profile.name);
    packages[profile.name] = info;
    console.log(profile.name.padEnd(13), info.bytes, 'bytes', info.sha256, 'OK');
  }
  assert.equal(new Set(Object.values(packages).map(item => item.files['game.js'])).size, profiles.length,
    'Build variants produced identical game.js files');
  return packages;
}

async function verify() {
  const { dir, report } = latestRun(root);
  verifySource(report.source);
  assert.deepEqual(Object.keys(report.packages), profiles.map(p => p.name));
  await packageMatrix(dir, report.packages);
  verifySource(report.source);
  console.log('Verified', dir);
  return dir;
}

async function review(profile, project) {
  // DevTools may edit the project settings or write a private config on import.
  const dir = await verify();
  const files = await compilePackage(profile);
  verifyPackage(path.join(dir, profile.name), files);
  const local = reviewFiles(files, profile, project);
  const copy = fs.mkdtempSync(path.join(root, 'review-' + profile.name + '-'));
  writePackage(copy, local);
  verifyPackage(copy, local);
  if (!project) console.log('导入时选择小游戏 AppID 或测试号。也可以加 --project <已绑定工程目录>。');
  console.log('微信开发者工具导入目录', path.resolve(copy));
}

async function build(keep) {
  fs.mkdirSync(root, { recursive: true });
  assert.equal(fs.realpathSync(root), path.resolve(root), 'Build root is a link');
  const stage = fs.mkdtempSync(path.join(root, '.stage-' + Date.now() + '-'));
  try {
    const checkout = fs.existsSync('.git');
    const source = {
      revision: checkout ? git('rev-parse', 'HEAD') : null,
      dirty: checkout ? Boolean(git('status', '--porcelain')) : null,
      ...sourceInventory(),
    };
    const checks = await checkSource(stage);
    const packages = await packageMatrix(stage);
    if (keep) {
      console.log('Rebuilding for byte comparison');
      for (const profile of profiles) {
        verifyPackage(path.join(stage, profile.name), await compilePackage(profile));
      }
    }
    verifySource(source);
    if (keep) {
      const dir = publishRun(stage, {
        schema: 2, createdAt: new Date().toISOString(), node: process.version, source, checks, packages,
        pending: ['device review', 'release approval'],
      }, root);
      console.log('Local candidates:', dir, '\nReport:', path.join(dir, 'report.md'));
    }
  } finally {
    // Only our private scratch directory is disposable. Successful runs have been renamed.
    if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true });
  }
}

const selected = profiles.find(p => p.name === process.argv[3]);
if (command === 'review' && selected && (process.argv.length === 4 ||
    (process.argv.length === 6 && process.argv[4] === '--project' && process.argv[5]))) await review(selected, process.argv[5]);
else if (command === 'verify' && process.argv.length === 3) await verify();
else if (['check', 'build'].includes(command) && process.argv.length === 3) await build(command === 'build');
else throw new Error('Usage: node scripts/factory.mjs check|build|verify|review <' + profiles.map(p => p.name).join('|') + '> [--project <dir>]');
