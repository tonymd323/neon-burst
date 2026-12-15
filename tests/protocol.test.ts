import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { createDefaultMetaState } from '../src/game/meta';
import { PRESETS, CONTRACTS, BUFFS, TRAPS, createProtocol, protocolHeat, protocolError, setupProtocolNodes, type ProtocolConfig } from '../src/game/protocol';
import { recommendPerk, recommendRemodel } from '../src/game/recommend';
import { getWeeklyConfig } from '../src/minigame/wxWeekly';
import { type StarterCoreId, type Tile } from '../src/game/types';

const preset = (seed=1): ProtocolConfig => ({...PRESETS[0]!.config,seed});
function open(config = preset(), core:StarterCoreId='thunder_core'):GameEngine {
  const e = new GameEngine();
  e.unlockProtocol();
  expect(e.startProtocol(config)).toBe(true);
  e.selectStarterCore(core);
  return e;
}
function launch(e:GameEngine) {
  e.updateAim(e.getSnapshot().launchX,90);
  expect(e.launchAim()).toBe(true);
}
function select(e:GameEngine) {
  const s = e.getSnapshot();
  switch (s.phase) {
    case 'PERK_SELECT': e.selectPerk(recommendPerk(s)?.id ?? s.perkChoices[0]!.id); break;
    case 'REMODEL_SELECT': e.selectWeaponRemodel(recommendRemodel(s)?.id ?? s.remodelChoices[0]!.id); break;
    case 'PROTOCOL_SELECT': {
      const choices = s.protocol!.choices;
      const order = ['forge','supply','market','elite','buy:relic','buy:life','buy:perk','buy:shield',
        'take:time','take:bomb','take:lava','take:ward','relic:反向工程','relic:精准主义','relic:折射法则','relic:时间锚点'];
      const pick = order.find(id=>choices.some(c=>c.id===id)) ?? choices[0]!.id;
      expect(e.chooseProtocol(pick)).toBe(true);
      expect(e.chooseProtocol(pick)).toBe(false);
      break;
    }
    default: throw new Error(s.phase);
  }
}
function brick(id:number,row=9):Tile {
  return {id,row,col:0,kind:'square',widthCells:1,heightCells:1,hp:100,maxHp:100,value:0,hue:0,
    hitFlash:0,squash:0,triggeredThisTurn:false};
}
describe('逆火协议',()=>{
  it('distinguishes reaching crisis V from defeating the final boss without assistance',()=>{
    const e = new GameEngine();
    e.setUnlockedTier(5);
    expect(e.startProtocol(preset())).toBe(false);
    e.startGame('roguelite',{crisisTier:5});
    Object.assign(e,{wave:15,bossTurnsLeft:1,assisted:true});
    e.board.tiles = [];
    launch(e);e.recallBalls();
    expect(e.getSnapshot().protocolUnlocked).toBe(false);
    e.startGame('roguelite',{crisisTier:5});
    Object.assign(e,{wave:15,bossTurnsLeft:1});
    e.board.tiles = [];
    launch(e);e.recallBalls();
    expect(e.getSnapshot().protocolUnlocked).toBe(true);
  });

  it.each(['thunder_core','fusion_core','phantom_core'] as const)('waits for contact and leaves distant targets intact for %s',core=>{
    const e=open(preset(55),core);
    const near={...brick(1,5),col:3,hp:500,maxHp:500};
    const far={...brick(2,5),col:0};
    e.board.tiles=[near,far];
    Object.assign(e,{overdriveCharge:100});
    expect(e.activateOverdrive()).toBe(true);
    expect([near.hp,far.hp]).toEqual([500,100]);
    launch(e);
    for(let i=0;i<160 && near.hp===500;i++) e.update(1/120);
    expect(near.hp).toBeLessThan(500);
    expect(far.hp).toBe(100);
  });

  it.each(['thunder_core','fusion_core','phantom_core'] as const)('resolves a mid-flight %s tap immediately at the real hit',core=>{
    const e=open(preset(55),core);
    const near={...brick(1,5),col:3,hp:500,maxHp:500};
    const far=brick(2,5);
    e.board.tiles=[near,far];
    Object.assign(e,{overdriveCharge:99});
    launch(e);
    for(let i=0;i<160 && !e.getSnapshot().overdriveReady;i++) e.update(1/120);
    expect(e.getSnapshot().phase).toBe('FIRING');
    const before=near.hp;
    expect(before).toBeLessThan(500);
    expect(e.activateOverdrive()).toBe(true);
    expect(near.hp).toBeLessThan(before);
    expect(far.hp).toBe(100);
    expect(e.getSnapshot().overdrivePending).toBe(false);
    expect(e.activateOverdrive()).toBe(false);
  });

  it('shows the applied ball multiplier until recall and never stacks it on recast',()=>{
    const e=open(preset(41));
    expect(e.getSnapshot().overdriveBoost).toBeUndefined();
    Object.assign(e,{overdriveCharge:100});
    expect(e.activateOverdrive()).toBe(true);
    const armed=e.getSnapshot().overdriveBoost!;
    expect(armed).toBeCloseTo(2.24);
    const target={...brick(1,5),col:3,hp:500,maxHp:500};
    e.board.tiles=[target];
    launch(e);
    for(let i=0;i<160 && target.hp===500;i++) e.update(1/120);
    expect(e.getSnapshot().overdriveBoost).toBe(armed);
    const ball=e.balls.find(b=>b.active && b.isOverdrive)!;
    const damage=ball.damage;
    Object.assign(e,{overdriveCharge:100});
    expect(e.activateOverdrive()).toBe(true);
    expect(ball.damage).toBe(damage);
    expect(e.getSnapshot().overdriveBoost).toBe(armed);
    e.recallBalls();
    expect(e.getSnapshot().overdriveBoost).toBeUndefined();
  });

  it('returns unused energy after a late tap without locking onto a remote target',()=>{
    const e=open({levels:{},buffs:[],seed:55});
    const far=brick(2,5);
    e.board.tiles=[far];
    e.getSnapshot().protocol!.nodes=[];
    launch(e);
    Object.assign(e,{overdriveCharge:100});
    expect(e.activateOverdrive()).toBe(true);
    expect(e.getSnapshot().overdrivePending).toBe(true);
    e.recallBalls();
    expect(far.hp).toBe(100);
    expect(e.getSnapshot()).toMatchObject({overdrivePending:false,overdriveCharge:100,overdriveReady:true});
  });

  it('caps dual main shots after weapon bonuses and converts overflow to impact',()=>{
    const shot=(totalBalls:number)=>{
      const e=open({...preset(),weapon:'dual_squelcher'});
      Object.assign(e,{totalBalls});
      expect(e.getSnapshot().mainVolley).toBe(14);
      launch(e);
      expect(e.getSnapshot().ballsPendingLaunch).toBe(14);
      return (e as unknown as {launchQueue:{damage:number}[]}).launchQueue[0]!.damage;
    };
    expect(shot(30)).toBeCloseTo(2*shot(15));
  });

  it('adds visible pressure without removing earlier contracts or taxing repeated overdrive',()=>{
    PRESETS.forEach(({config}, index) => {
      expect(protocolError(config)).toBeNull();
      expect(config.levels.surge).toBeUndefined();
      expect(config.levels.fortify).toBeUndefined();
      if (!index) return;
      expect(config.buffs).toEqual([]);
      for (const [id, level] of Object.entries(PRESETS[index-1]!.config.levels)) {
        expect(config.levels[id]).toBeGreaterThanOrEqual(level);
      }
    });
  });

  it('validates only known heat sources, caps buffs and checks conflicts',()=>{
    expect(PRESETS.map(c=>protocolHeat(c.config))).toEqual([0,8,16,24,32,40]);
    expect(CONTRACTS).toHaveLength(15);
    expect(BUFFS).toHaveLength(8);
    const levels = Object.fromEntries(CONTRACTS.map(c=>[c.id,c.heat.length]));
    expect(protocolHeat({levels,buffs:[]})).toBe(62);
    expect(protocolHeat({levels,buffs:['rescue','shield']})).toBe(56);
    for (const config of [
      {levels:{unknown:1},buffs:[]}, {levels:{armor:4},buffs:[]}, {levels:{armor:-1},buffs:[]},
      {levels:{choice:2},buffs:['focus']},{levels:{},buffs:['shield','shield']},
      {levels:{},buffs:['aim','shield','rescue','forge']},
    ]) expect(protocolError(config as ProtocolConfig)).toBeTruthy();
  });

  it('standardizes account bonuses and leaves equipped drinks and profile untouched',()=>{
    const a = open(preset(57));
    const b = new GameEngine();
    b.unlockProtocol();
    const meta = createDefaultMetaState();
    meta.paragon.points.offense = 25;
    meta.cubeWeaponPower = 'cube_boss_bane';
    meta.equippedCharm = 'soulstone_relic';
    meta.equipLevels.splat_nozzle = 5;
    meta.heroLevels.inkling_ace = 5;
    meta.armedDrinks = ['drink_lucky_fizz'];
    meta.drinkInventory.drink_lucky_fizz = 4;
    b.restoreProgress(meta);
    b.startProtocol(preset(57));
    b.selectStarterCore('thunder_core');
    expect(a.getSnapshot().protocol).toEqual(b.getSnapshot().protocol);
    expect(a.board.tiles).toEqual(b.board.tiles);
    expect(b.getMetaState().drinkInventory.drink_lucky_fizz).toBe(4);
    expect(b.getSnapshot().runDrinks).toHaveLength(0);
    b.startProtocol({...preset(),weapon:'thunderfury_nozzle',hero:'gold_captain'});
    expect(b.getSnapshot()).toMatchObject({heroId:'gold_captain',equippedWeapon:'thunderfury_nozzle'});
    b.returnToMenu();
    expect(b.getSnapshot()).toMatchObject({heroId:'inkling_ace',equippedWeapon:'splat_nozzle',protocol:null});
  });

  it('draws four distinct traps per seed, differentiates both final phases and reverses only when contracted',()=>{
    const seen = new Set<string>();
    for(let seed=0;seed<256;seed++) {
      const p = createProtocol({levels:{extreme:3},buffs:[],seed},'inkling_ace','splat_nozzle');
      expect(new Set(p.deck).size).toBe(4);
      p.deck.forEach(id=>seen.add(id));
      p.owned = [p.deck[0]!,p.deck[2]!];
      p.inherited = [p.deck[1]!,p.deck[3]!];
      const tiles: Tile[] = [{...brick(1,1),kind:'boss_core'},brick(2,2),brick(3,3),brick(4,4),brick(5,5)];
      setupProtocolNodes(p,15,tiles);
      expect(p.active).toEqual([p.inherited[0]]);
      p.phase = 1;
      p.bossTurn = 1;
      setupProtocolNodes(p,15,tiles);
      expect(p.active).toEqual(p.inherited);
      expect(p.nodes.filter(n=>n.friendly)).toHaveLength(0);
      p.phase = 2;
      p.bossTurn++;
      setupProtocolNodes(p,15,tiles);
      expect(p.nodes.filter(n=>n.friendly)).toHaveLength(2);
    }
    expect(seen.size).toBe(Object.keys(TRAPS).length);
  });

  it('lets a broken seal cancel an armed bomb and leaves the other choice for the boss',()=>{
    const e = open({levels:{},buffs:[],seed:1});
    const p = e.getSnapshot().protocol!;
    const shield = e.getSnapshot().coreShield;
    p.nodes[0]!.id = 'bomb';
    e.board.tiles = e.board.tiles.filter(t=>t.id!==p.nodes[0]!.tileId);
    launch(e);e.recallBalls();
    expect(e.getSnapshot().coreShield).toBe(shield);
    select(e);
    while (e.getSnapshot().phase!=='AIMING') select(e);
    const second = e.getSnapshot().protocol!;
    second.nodes[0]!.id = 'bomb';
    launch(e);e.recallBalls();
    expect(e.getSnapshot().coreShield).toBe(shield-1);
  });

  it('resumes at a deterministic choice, rejects altered heat and separates practice rewards',()=>{
    const e = open({...preset(1),practice:true});
    launch(e);e.recallBalls();
    const payload = e.saveCheckpoint()!;
    const resume = open();
    expect(resume.restoreCheckpoint(payload)).toBe(true);
    const corrupt = JSON.parse(payload);
    corrupt.state.protocol.heat = 55;
    expect(resume.restoreCheckpoint(JSON.stringify(corrupt))).toBe(false);
    select(e);select(resume);
    expect(resume.board.tiles).toEqual(e.board.tiles);
    expect(resume.getSnapshot().protocol).toEqual(e.getSnapshot().protocol);
    const before = resume.getMetaState();
    resume.settleCurrentRun();
    expect(resume.getMetaState()).toEqual(before);
    expect(resume.getSnapshot().canDoubleCoins).toBe(false);
  });

  it('keeps both rewards and formal scores isolated after an assisted retry',()=>{
    const e = open();
    const initial = e.getMetaState();
    e.bindRun('with-revive');
    const before = e.saveCheckpoint()!;
    e.board.tiles = [brick(1)];
    Object.assign(e,{coreHealth:1,coreShield:0});
    launch(e);e.recallBalls();
    const dead = e.getSnapshot();
    expect(dead.canRevive).toBe(true);
    expect(dead.protocol!.history![0]).toMatchObject({health:0,shield:0,wave:1,turn:1});
    expect(dead.protocol!.history![0].sources.join(' ')).toContain('突破');
    expect(e.restoreCheckpoint(before)).toBe(false);
    expect(e.reviveWithAd()).toBe(true);
    expect(e.getSnapshot()).toMatchObject({phase:'AIMING',assisted:true,coreHealth:1,coreShield:2});
    expect(e.reviveWithAd()).toBe(false);
    expect(e.getSnapshot().protocol!.history ?? []).toHaveLength(0);
    const revived = e.saveCheckpoint()!;
    expect(e.restoreCheckpoint(revived)).toBe(true);
    e.settleCurrentRun();
    expect(e.restoreCheckpoint(revived)).toBe(false);
    expect(e.getMetaState().journey.runsPlayed).toBe(1);
    expect(e.getMetaState().inkCoins).toBe(initial.inkCoins+dead.lastRunCoinsEarned);
    expect(e.getSnapshot().bestRogueliteScore).toBe(0);
  });

  it('grants ad refresh with zero normal refreshes and doubles only coins once',()=>{
    const e = open();
    launch(e);e.recallBalls();
    while (e.getSnapshot().phase!=='PERK_SELECT') {
      if (e.getSnapshot().phase==='AIMING') {launch(e);e.recallBalls();}
      else select(e);
    }
    while (e.rerollPerks()) { /* consume free rerolls */ }
    const before = e.getSnapshot();
    expect(before.canAdReroll).toBe(true);
    expect(e.rerollWithAd()).toBe(true);
    expect(e.getSnapshot().perkChoices).not.toEqual(before.perkChoices);
    expect(e.getSnapshot()).toMatchObject({assisted:true,rerollsLeft:0});
    expect(e.rerollWithAd()).toBe(false);
    e.settleCurrentRun();
    const result = e.getSnapshot();
    expect(e.doubleRunCoins()).toBe(true);
    expect(e.doubleRunCoins()).toBe(false);
    expect(e.getSnapshot()).toMatchObject({inkCoins:result.inkCoins+result.lastRunCoinsEarned,score:result.score,
      lastRunParagonXp:result.lastRunParagonXp});
  });

  const heat40Levels = PRESETS[5]!.config.levels;
  it.each([
    ['thunder_core', 6, heat40Levels, 2, -21],
    ['phantom_core', 321, heat40Levels, 1, -27],
    ['fusion_core', 2, heat40Levels, 8, 0],
  ] as const)(
    'earns the 40 heat milestone with %s without ads or assistance', (core,seed,levels,delay,offset)=>{
      const e=open({levels,buffs:[],seed},core);
      playToEnd(e,delay,offset);
      expect(e.getSnapshot()).toMatchObject({
        phase:'GAME_OVER', wave:15, victoryAchieved:true, assisted:false, protocol:{heat:40},
      });
    },
  );

  function playToEnd(e:GameEngine,delay=0,openingOffset=0) {
    const seen = new Set<string>();
    for (let step=0;step<100;step++) {
      const s = e.getSnapshot();
      if (s.phase==='GAME_OVER') break;
      if (s.phase!=='AIMING') {select(e); continue;}
      const boss = e.board.getBossTile();
      if (boss) seen.add(boss.bossName!);
      if (s.overdriveReady) e.activateOverdrive();
      const target = boss ?? e.board.tiles.find(t=>s.protocol!.nodes.some(n=>n.tileId===t.id&&['bomb','lava','gate'].includes(n.id)))
        ?? e.board.tiles.slice().sort((a,b)=>b.row-a.row)[0];
      let x = target ? 16+(target.col+target.widthCells*.5)*46 : 200;
      const y = target ? 54+(target.row+target.heightCells*.5)*46 : 160;
      if (boss && s.wave === 5 && s.protocol!.bossTurn%2===0) {
        const wLock = s.protocol!.wall;
        x = wLock < 0 ? 386 : wLock > 0 ? 14 : (x<200 ? 11-x : 789-x);
      }
      e.updateAim(x+(s.wave===1?openingOffset:0),y);
      if (!e.launchAim()) launch(e);
      let readyFrames=0;
      for (let i=0;i<1400;i++) {
        e.update(1/40);
        const frame = e.getSnapshot();
        if (frame.phase!=='FIRING') break;
        if (frame.overdriveReady && ++readyFrames>delay) e.activateOverdrive();
      }
      if (e.getSnapshot().phase==='FIRING') e.recallBalls();
    }
    return seen;
  }

  it.each(Array.from({length:8},(_,i)=>i+1))('clears opening week %i with each core',week=>{
    const config = getWeeklyConfig(Date.UTC(2026,11,13+7*(week-1)));
    for (const core of ['thunder_core','phantom_core','fusion_core'] as const) {
      const engine = open(config,core);
      // Replay the same weekly layouts with a fixed cast timing per core (40 Hz ticks).
      const delays = {
        thunder_core: [0,0,40,1,4,100,12,10],
        phantom_core: [0,16,0,0,8,8,8,0],
        fusion_core: [1,0,3,0,0,0,0,0],
      };
      playToEnd(engine,delays[core][week-1]);
      expect(engine.getSnapshot(),core).toMatchObject({
        phase:'GAME_OVER', wave:15, victoryAchieved:true, assisted:false,
      });
    }
  });

  it('wins all 15 waves through real aim, launches and perk choices, without touching the crisis record',()=>{
    const e = open(preset(3));
    const seen = playToEnd(e);
    expect([...seen]).toEqual(['裂轨守卫','万象主脑','零界·噬星者']);
    const end = e.getSnapshot();
    expect(end).toMatchObject({phase:'GAME_OVER',wave:15,victoryAchieved:true,bestRogueliteScore:0});
    expect(end.protocol!.owned).toHaveLength(2);
    expect(end.protocol!.inherited).toHaveLength(2);
    expect(new Set([...end.protocol!.owned,...end.protocol!.inherited]).size).toBe(4);
    expect(end.protocol!.turns).toBeGreaterThanOrEqual(15);
    expect(end.protocol!.history).toHaveLength(4);
    expect(end.protocol!.history![0]).toMatchObject({wave:15,turn:end.protocol!.turns});
    e.continueEndlessAbyss();
    expect(e.getSnapshot().phase).toBe('GAME_OVER');
  });
});
