import fs from 'node:fs';
import path from 'node:path';
import { parseBuild } from './minigame-build.mjs';
import { compilePackage } from './factory/package.mjs';

const profile = parseBuild(process.argv.slice(2));
const live = profile.name === 'release';
const dir = live ? 'minigame' : path.join('.factory', 'dev', profile.name);
if (profile.forceAssets) {
  const { refreshAssets } = await import('./refresh-minigame-assets.mjs');
  refreshAssets();
}

const files = await compilePackage(profile);
for (const [file, data] of files) {
  // The checkout owns the master assets. Only an explicit refresh changes them.
  if (live && file.startsWith('assets/')) continue;
  const target = path.join(dir, file);
  if (file === 'project.config.json' && fs.existsSync(target)) continue;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = target + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, data, { flag: 'wx' });
  fs.renameSync(temp, target);
}
console.log(profile.name + ' → ' + dir + ' (game.js ' + files.get('game.js').length + ' bytes)');
