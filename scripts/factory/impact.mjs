import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { profiles, bundleOptions } from '../minigame-build.mjs';
import { baseAssets, tracks } from './assets.mjs';

const gitFiles = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean);

export function changedFiles() {
  return [...new Set([
    ...gitFiles('diff', '--name-only', '--no-renames', '-z', 'HEAD'),
    ...gitFiles('ls-files', '--others', '--exclude-standard', '-z'),
  ])].sort();
}

const reviews = [
  [/^src\/(?:game|practice)\//, '固定种子复盘、瞄准与碰撞、正式和练习成绩隔离'],
  [/^src\/(?:minigame|render|ui)\//, '窄屏和全面屏上的触控、遮挡、教学提示'],
  [/(?:[Ss]torage|[Pp]rogress|[Cc]heckpoint|[Ss]him|[Pp]olicy|bootstrap|engine)\.ts$/, '旧档续局、切后台和冷启动'],
  [/(?:[Ss]ocial|[Rr]ank|openData|[Pp]rofile)/, '双账号授权、拒绝授权与好友榜'],
  [/(?:[Aa]udio|wxScore|wxPulse|soundtrack)/, '首触开声、中断恢复和静音'],
];

// This is an editing aid. A missing runtime edge (for example a type-only
// import) must never remove a test or a build from the delivery gate.
export async function impact(files) {
  const changed = new Set(files.map(file => path.relative('.', file).split(path.sep).join('/')));
  const testEntries = fs.globSync('tests/**/*.test.ts').map(file => file.split(path.sep).join('/')).sort();
  const entries = profiles.flatMap(p => Object.values(bundleOptions(p).entryPoints));
  const result = await build({
    entryPoints: [...new Set([...entries, ...testEntries])], write: false, outdir: 'dist',
    bundle: true, platform: 'node', format: 'esm', packages: 'external', metafile: true,
  });
  const affected = new Set(Object.values(result.metafile.outputs)
    .filter(output => changed.has(output.entryPoint) || Object.keys(output.inputs).some(file => changed.has(file)))
    .map(output => output.entryPoint));
  const all = [...changed].some(file => /^(scripts\/|package(-lock)?\.json$|tsconfig\.json$|vite\.config\.ts$)/.test(file));
  const hits = names => names.some(file => changed.has(file));
  const builds = profiles.filter(profile => {
    const inputs = Object.values(bundleOptions(profile).entryPoints);
    return all || inputs.some(file => affected.has(file)) ||
      (!profile.social && changed.has('src/minigame/openDataContext.js')) ||
      hits(baseAssets.map(file => 'minigame/' + file)) ||
      hits(['soundtrack/track-manifest.json', 'soundtrack/render_score.py', ...tracks.map(file => 'minigame/' + file)]);
  }).map(p => p.name);
  return {
    changes: changed.size, builds,
    tests: testEntries.filter(file => all || affected.has(file)).sort(),
    manual: reviews.filter(([rule]) => [...changed].some(file => rule.test(file))).map(([, review]) => review),
  };
}
