import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { createProtocol, routeChoices } from '../src/game/protocol';
import type { GameEvent, HeroId, Tile } from '../src/game/types';

function run(hero: HeroId='inkling_ace', events: GameEvent[]=[]) {
  const e = new GameEngine(ev=>events.push(ev));
  e.enableHeroReactions();
  e.unlockProtocol();
  expect(e.startProtocol({hero,levels:{},buffs:[],seed:42})).toBe(true);
  e.selectStarterCore('phantom_core');
  return e;
}
function fire(e:GameEngine, fast=true) {
  e.updateAim(e.getSnapshot().launchX,70);
  expect(e.launchAim()).toBe(true);
  if (!fast) for(let i=0;i<200 && e.getSnapshot().phase==='FIRING';i++) e.update(1/40);
  e.recallBalls();
}
function enemy(id:number,row=3):Tile {
  return {id,row,col:3,kind:'square',widthCells:1,heightCells:1,hp:1,maxHp:1,value:0,hue:0,
    hitFlash:0,squash:0,triggeredThisTurn:false};
}
function offer(e:GameEngine, wave:number) {
  const p=e.getSnapshot().protocol!;
  Object.assign(e,{wave:wave-1});
  p.owned=p.deck.slice(0, Math.floor(wave/5));
  p.inherited=p.deck.slice(2,2+Math.floor(wave/5));
  p.nodes=[];
  e.board.tiles=[];
  fire(e);
  expect(p.choices).toHaveLength(4);
  expect(e.chooseProtocol('oath')).toBe(true);
  expect(e.chooseProtocol('oath')).toBe(false);
  return p;
}

describe('逆火险约',()=>{
  it('preserves all ordinary routes and future rolls',()=>{
    const config={levels:{},buffs:[],seed:123};
    const a=createProtocol(config,'inkling_ace','splat_nozzle');
    const b=createProtocol(config,'inkling_ace','splat_nozzle');
    expect(routeChoices(a,1,2).slice(0,3)).toEqual(routeChoices(b,1));
    expect(a.rng).toBe(b.rng);
  });
  it('restores a pledged route, grants the permanent bonus once and keeps heat unchanged',()=>{
    const source=run();
    offer(source,2);
    const e=run();
    expect(e.restoreCheckpoint(source.saveCheckpoint()!)).toBe(true);
    const p=e.getSnapshot().protocol!;
    const before=e.getSnapshot().totalBalls;
    e.board.tiles=[];
    fire(e);
    expect(p.oathsWon).toEqual([2]);
    expect(e.getSnapshot().totalBalls).toBe(before+3);
    expect(p.route).toBe('');
    expect(p.heat).toBe(0);
  });
  it('keeps pre-launch kills after restoring the armed state',()=>{
    const source=run();
    offer(source,2);
    Object.assign(source,{turnKills:2,runKills:2,overdriveArmed:true,volleyCasts:1});
    const e=run();
    expect(e.restoreCheckpoint(source.saveCheckpoint()!)).toBe(true);
    const p=e.getSnapshot().protocol!;
    p.nodes=[];
    e.board.tiles=[enemy(999)];
    fire(e);
    expect(p.oathsWon).toEqual([2]);
    expect(p.history![0]).toMatchObject({casts:1,kills:2});
  });
  it('charges exactly one damage for a missed pledge',()=>{
    const e=run(),p=offer(e,2);
    e.board.tiles=[enemy(999)];
    p.nodes=[];
    const shield=e.getSnapshot().coreShield;
    fire(e);
    expect(e.getSnapshot().coreShield).toBe(shield-1);
    expect(p.oathResult?.success).toBe(false);
    expect(p.history![0].sources).toEqual(['失约 −1']);
  });
  it('requires both seal colors when enemies remain',()=>{
    for (const success of [true,false]) {
      const e=run(),p=offer(e,8);
      const before=p.bonuses.bonusPierce;
      p.nodes=[false,true].map((friendly,i)=>({friendly,col:3,row:i+3,id:'hole',tileId:3+i,broken:false}));
      e.board.tiles=[enemy(5),...(success?[]:[enemy(4,4)])];
      fire(e);
      expect(p.bonuses.bonusPierce).toBe(before+Number(success));
      expect(p.oathResult?.success).toBe(success);
    }
  });
  it('remembers a pre-launch overdrive for the silent pledge',()=>{
    for (const cast of [true,false]) {
      const e=run(),p=offer(e,12);
      const before=p.bonuses.overdriveChargeMult;
      e.board.tiles=[];
      if(cast) {
        Object.assign(e,{overdriveCharge:100});
        expect(e.activateOverdrive()).toBe(true);
      }
      fire(e);
      expect(p.oathResult?.success).toBe(!cast);
      expect(p.bonuses.overdriveChargeMult).toBeCloseTo(before*(cast?1:1.35));
    }
  });
  it('extends only the final boss countdown for clearing hostile seals',()=>{
    const e=run(),p=offer(e,14);
    e.board.tiles=[];
    fire(e);
    expect(p.oathsWon).toEqual([14]);
    expect(e.getSnapshot()).toMatchObject({wave:15,bossTurnsLeft:8});
  });
});

describe('hero combat cues',()=>{
  it.each([['abyss_valkyrie','pierce'],['inferno_reaper','elite_hit']] as const)(
    'emits %s on a real projectile hit', (hero,action)=>{
      const events:GameEvent[]=[];
      const e=run(hero,events);
      e.board.tiles=[{...enemy(99,5),isElite:hero==='inferno_reaper',widthCells:2}];
      fire(e,false);
      expect(events).toContainEqual(expect.objectContaining({type:'hero_action',action}));
    });
  it('emits a wall chain once a projectile bounces twice',()=>{
    const events:GameEvent[]=[];
    const e=run('inkling_ace',events);
    e.board.tiles=[];
    e.updateAim(18,500);
    expect(e.launchAim()).toBe(true);
    for(let i=0;i<120;i++) e.update(1/40);
    expect(events).toContainEqual(expect.objectContaining({type:'hero_action',action:'wall_chain'}));
  });
});
