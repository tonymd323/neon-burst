import fs from 'node:fs';
import { changedFiles, impact } from './factory/impact.mjs';

const args = process.argv.slice(2);
const checkout = fs.existsSync('.git');
const files = args.length ? args : checkout ? changedFiles() : [];
if (!files.length) {
  console.log((checkout ? '工作区干净。' : '未找到 Git 记录。') + '可指定计划改动的文件，例如 npm run factory:plan -- src/minigame/wxAudio.ts');
} else {
  const plan = await impact(files);
  console.log(plan.changes + ' 个文件 · ' + (plan.builds.length ? plan.builds.join(' / ') : '未找到关联的小游戏构建'));
  if (plan.tests.length > 0 && plan.tests.length <= 10 && plan.tests.every(file => /^[\w./-]+$/.test(file))) {
    console.log('npm test -- ' + plan.tests.join(' '));
  } else {
    console.log(plan.tests.length ? '相关测试共 ' + plan.tests.length + ' 个文件，建议运行 npm run check' : '未匹配到直接关联的测试，建议运行 npm run check');
  }
  for (const task of plan.manual) console.log('· ' + task);
}
