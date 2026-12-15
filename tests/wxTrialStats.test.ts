import { expect, it } from 'vitest';
import { WxTrialStats } from '../src/minigame/wxTrialStats';

it('keeps preview performance counters local and excludes paused time',()=>{
  const stats=new WxTrialStats(10);
  stats.painted(42);
  stats.painted(90);
  stats.warn();
  for(let i=0;i<=20;i++) stats.sample(200+i*16,52);
  stats.pause();
  for(let i=0;i<21;i++) {
    stats.sample(10_000+i*999,5);
    stats.pause();
  }
  expect(stats.lines()[0]).toBe('首帧 32 ms  ·  峰值 52 球  ·  内存告警 1');
  expect(stats.lines()[1]).toContain('P95  16 ms   ·   48 球以上 16 ms');
  for(let i=0;i<=60;i++) stats.sample(40_000+i*33,2);
  expect(stats.lines()[1]).toContain('P95  33 ms   ·   48 球以上 16 ms');
});
