import { describe,expect,it } from 'vitest';
import { aims,drillPerkName,WxPlaythrough } from '../src/minigame/wxPlaythrough';
import { BOARD_WIDTH,BALL_RADIUS,type AimPreview,type GameSnapshot,type GameEvent } from '../src/game/types';
const a=(x:number,y:number,change=true):AimPreview=>({valid:true,angle:-1.27,points:[
 {x:200,y:604},{x,y},{x:change?x+29:x,y:change?y-16:y},
]});
const hit=(damage=1):GameEvent=>({type:'brick_hit',x:77,y:144,hue:70,combo:1,crit:false,damage});
const s=(mode:'roguelite'|'zen'='zen',arg:Partial<GameSnapshot>={})=>({phase:'AIMING',mode,perks:{},assisted:false,
 protocol:null,...arg} as GameSnapshot);

describe('practice to an unchanged formal run',()=>{
 it('unambiguously distinguishes direct, left, right, top and duplicate aim points',()=>{
  expect(aims(a(180,310))).toBe('direct');
  expect(aims(a(BALL_RADIUS,240))).toBe('left');
  expect(aims(a(BOARD_WIDTH-BALL_RADIUS,240))).toBe('right');
  expect(aims(a(200,BALL_RADIUS))).toBeNull();
  expect(aims(a(200,208,false))).toBeNull();
  expect(aims({...a(200,205),valid:false})).toBeNull();
 });
 it('only confirms the reused method after a real positive impact',()=>{
  const b=new WxPlaythrough();b.begin({mode:'zen',aim:'left'});
  b.aim(s(),a(BALL_RADIUS,300),true);expect(b.marker?.x).toBe(BALL_RADIUS);
  b.fired(s(),a(200,180));b.event(hit());expect(b.completed).toBe(false);
  b.fired(s(),a(BALL_RADIUS,220));b.event(hit(0));expect(b.completed).toBe(false);
  b.event(hit());expect(b.completed).toBe(true);
  expect(b.note(s())).toBe('正式局已复现 · 左墙折返');
 });
 it('needs an actually equipped original skill, not merely a recommendation',()=>{
  const b=new WxPlaythrough();b.begin({mode:'roguelite',skills:['breach','split']});
  expect(b.recommendation).toBe('phantom_core');
  expect(b.matchesPerk('twin_volley')).toBe(true);
  b.fired(s('roguelite'),a(180,120));b.event(hit());expect(b.completed).toBe(false);
  const equipped=s('roguelite',{perks:{phase_pierce:1} as GameSnapshot['perks']});
  b.fired(equipped,a(180,120));b.event(hit());expect(b.completed).toBe(true);
  expect(b.performedDescription).toBe('开孔');
  const two={...equipped,perks:{phase_pierce:1,twin_volley:1} as GameSnapshot['perks']};
  b.fired(two,a(180,120));b.event(hit());expect(b.performedDescription).toBe('开孔＋分流');
 });
 it('never applies training to a different, assisted, end of run or Protocol session',()=>{
  const b=new WxPlaythrough();b.begin({mode:'roguelite',skills:['breach']});
  const withSkill={perks:{phase_pierce:1} as GameSnapshot['perks']};
  for(const snap of [
   s('zen',withSkill),s('roguelite',{...withSkill,phase:'GAME_OVER'}),
   s('roguelite',{...withSkill,assisted:true}),s('roguelite',{...withSkill,protocol:{} as NonNullable<GameSnapshot['protocol']>}),
  ]){b.fired(snap,a(180,120));b.event(hit());expect(b.completed).toBe(false);}
 });
 it('reloads a validated receipt but rejects corrupt or differently scoped sidecars',()=>{
  const b=new WxPlaythrough(),p={plan:{mode:'zen',aim:'right'},performed:true};
  b.restore(p,s());expect(b.completed).toBe(true);
  b.restore(p,s('roguelite'));expect(b.stamp).toBeNull();
  b.restore({plan:{mode:'roguelite',skills:['constructor']},performed:true},s('roguelite'));expect(b.stamp).toBeNull();
  b.restore({plan:{mode:'zen',aim:'left'},performed:'true'},s());expect(b.stamp).toBeNull();
 });
 it('does not transfer result of a past shot to a later unaimed round',()=>{
  const b=new WxPlaythrough();b.begin({mode:'zen',aim:'direct'});
  b.fired(s(),a(180,170));b.event({type:'wave_clear',wave:1});b.event(hit());
  expect(b.completed).toBe(false);
 });
});

describe('real card names and evidence of a formal hit', () => {
  const plan = { mode: 'roguelite' as const, skills: ['breach', 'split'] as ('breach' | 'split')[] };
  const one = s('roguelite', { wave: 1, perks: { phase_pierce: 1 } as GameSnapshot['perks'] });
  const two = { ...one, wave: 3, perks: { ...one.perks, twin_volley: 1 } };
  it('gives the actual draft labels when Fusion has no EMP perk', () => {
    const b = new WxPlaythrough();
    b.begin({ mode: 'roguelite', skills: ['hold-line', 'splash'] });
    expect(b.recommendation).toBe('fusion_core');
    expect(b.note(s('roguelite', { perks: { heavy_impact: 1 } as GameSnapshot['perks'] })))
      .toBe('留意强化 · 破盾重击 / 爆裂余波');
    expect(drillPerkName('breach')).toBe('穿透幽灵');
    expect(drillPerkName('split')).toBe('散射双子');
  });
  it('keeps the second pick discoverable after the first equipped hit', () => {
    const b = new WxPlaythrough(); b.begin(plan);
    expect(b.note(one)).toBe('练习词条已上场 · 击中试试');
    b.fired(one, a(180, 120)); b.event(hit());
    expect(b.note(one)).toBe('同款构筑已命中 · 开孔');
    expect(b.note({ ...one, wave: 3 })).toBe('已带开孔 · 留意散射双子');
    expect(b.note(two)).toBe('散射双子已上场 · 击中试试');
    b.fired(two, a(180, 120)); b.event(hit());
    expect(b.note(two)).toBe('同款构筑已命中 · 开孔＋分流');
    const again = new WxPlaythrough(); again.restore(b.stamp, two);
    expect(again.note(two)).toBe(b.note(two));
  });
  it('does not recommend or count side shots disabled by 贯星狙击管', () => {
    const b = new WxPlaythrough(); b.begin(plan);
    const lance = s('roguelite', { wave: 7, weaponRemodels: ['remodel_pierce_lance'],
      perks: { twin_volley: 1 } as GameSnapshot['perks'] });
    expect(b.matchesPerk('twin_volley', lance)).toBe(false);
    expect(b.matchesPerk('phase_pierce', lance)).toBe(true);
    expect(b.equipped(lance)).toBe(false);
    b.fired(lance, a(180, 120)); b.event(hit());
    expect(b.completed).toBe(false);
    expect(b.note(lance)).toBe('侧射已关闭 · 留意穿透幽灵');
    const both = { ...two, weaponRemodels: lance.weaponRemodels };
    b.fired(both, a(180, 120)); b.event(hit());
    expect(b.performedDescription).toBe('开孔');
    expect(b.note(both)).toBe('已带开孔 · 狙击管关闭侧射');
    // A later remodel must not revoke a real hit already made before it.
    b.restore({ plan, performed: true, applied: ['breach', 'split'] }, both);
    expect(b.performedDescription).toBe('开孔＋分流');
    expect(b.note(both)).toBe('先前已带分流 · 当前侧射关闭');
    // Normal new runs have no previous remodel and can choose it again.
    b.begin(plan);
    const fresh = { ...lance, weaponRemodels: [] };
    expect(b.matchesPerk('twin_volley', fresh)).toBe(true);
    b.fired(fresh, a(180, 120)); b.event(hit());
    expect(b.performedDescription).toBe('分流');
  });
  it('never calls a stale or malformed hit confirmed', () => {
    const b = new WxPlaythrough(); b.begin(plan);
    b.fired(one, { ...a(180, 120), valid: false }); b.event(hit());
    expect(b.completed).toBe(false);
    b.fired(one, a(180, 120)); b.event(hit(Infinity));
    expect(b.completed).toBe(false);
    for (const stamp of [
      { plan, performed: true, applied: ['split'] },
      { plan, performed: false, applied: ['breach'] },
      { plan, performed: true, applied: ['breach', 'breach'] },
    ]) {
      b.restore(stamp, one);
      expect(b.completed).toBe(false);
    }
    expect(aims(a(BALL_RADIUS, 250, false))).toBeNull();
  });
});
