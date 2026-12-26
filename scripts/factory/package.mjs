import assert from 'node:assert/strict';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { bundleOptions } from '../minigame-build.mjs';
import { assetsFor } from './assets.mjs';

const gameJson = {
  deviceOrientation: 'portrait',
  showStatusBar: false,
  resizable: true,
  openDataContext: 'openDataContext',
};

const projectConfig = {
  description: '霓虹爆裂 微信小游戏工程',
  setting: {
    urlCheck: true,
    es6: true,
    enhance: true,
    postcss: false,
    minified: true,
    newFeature: true,
    babelSetting: {
      ignore: [],
      disablePlugins: [],
      outputPath: '',
    },
  },
  compileType: 'game',
  libVersion: '3.4.0',
  appid: 'touristappid',
  projectname: 'neon-burst-minigame',
  packOptions: {
    ignore: [
      { value: '.weixin-minigame-helper', type: 'folder' },
      { value: 'icon-512.png', type: 'file' },
    ],
  },
  condition: {},
};

const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export function checkGraph(inputs, profile) {
  const names = Object.keys(inputs);
  assert.equal(names.includes('src/practice/p2/game/engine.ts'), profile.preview, 'Unexpected practice engine');
  for (const [file, input] of Object.entries(inputs)) {
    assert.match(file, /^src\/(game\/|render\/|minigame\/|practice\/|ui\/choiceText\.ts$|buildFlags\.ts$)/, file);
    if (!profile.preview) assert(!file.startsWith('src/practice/'), 'Practice leaked into ' + profile.name + ': ' + file);
    for (const dep of input.imports) {
      if (dep.path === '<runtime>') continue;
      assert(!dep.external, 'External dependency: ' + dep.path);
      const edge = file + ' -> ' + dep.path;
      if (dep.path === 'src/game/protocolRandom.ts') assert.match(file, /^src\/game\/(engine|protocol)\.ts$/, edge);
      if (file.startsWith('src/game/')) assert.match(dep.path, /^src\/(game\/|buildFlags\.ts$)/, edge);
      if (file.startsWith('src/practice/')) assert.match(dep.path, /^src\/practice\//, edge);
      if (file.startsWith('src/render/')) assert.doesNotMatch(dep.path, /^src\/minigame\//, edge);
    }
  }
}

// Conservative raw-byte budget for the whole local candidate, including
// configuration and the separately executed friend canvas. No compression credit.
export const PACKAGE_BUDGET = 4 * 1024 * 1024;
export function checkPackageBudget(files) {
  const bytes = [...files.values()].reduce((total, data) => total + data.byteLength, 0);
  assert(bytes <= PACKAGE_BUDGET, 'Mini Game exceeds local budget by ' + (bytes - PACKAGE_BUDGET) + ' bytes');
  return bytes;
}

// Build into memory before touching the destination, including the selected friend leaderboard.
export async function compilePackage(profile) {
  const result = await build({
    ...bundleOptions(profile), outdir: 'minigame', write: false, metafile: true,
  });
  checkGraph(result.metafile.inputs, profile);
  for (const output of Object.values(result.metafile.outputs)) assert.deepEqual(output.imports, []);
  const files = new Map(result.outputFiles.map(file => [
    path.relative('minigame', file.path).split(path.sep).join('/'), Buffer.from(file.contents),
  ]));
  if (!profile.social) files.set('openDataContext/index.js', fs.readFileSync('src/minigame/openDataContext.js'));
  assert.deepEqual([...files.keys()].sort(), ['game.js', 'openDataContext/index.js']);
  files.set('game.json', json(gameJson));
  files.set('project.config.json', json(projectConfig));
  for (const [file, data] of assetsFor()) files.set(file, data);
  checkPackageBudget(files);
  return files;
}

export function writePackage(dir, files) {
  for (const [file, data] of files) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data, { flag: 'wx' });
  }
}

// DevTools rejects the tourist placeholder for Mini Games. Only an explicit
// local project may supply an AppID, and only to this disposable working copy.
export function reviewFiles(files, profile, project) {
  const copy = new Map(files);
  const config = JSON.parse(copy.get('project.config.json').toString());
  config.projectname = '霓虹爆裂 - ' + profile.name;
  delete config.appid;
  if (project) {
    const file = path.join(project, 'project.config.json');
    assert(fs.lstatSync(file).isFile(), 'Expected a regular project.config.json');
    const binding = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert(binding.compileType === 'game' && typeof binding.appid === 'string' &&
      /^wx[0-9a-f]{16}$/i.test(binding.appid), 'Select a bound Mini Game project');
    config.appid = binding.appid;
  }
  copy.set('project.config.json', json(config));
  return copy;
}
