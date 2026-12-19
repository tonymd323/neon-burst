import {describe,expect,it} from 'vitest';
import {BoardManager} from '../src/game/board';
import {GameEngine} from '../src/game/engine';
import {createProtocol,protocolError,setupProtocolWave,type ProtocolConfig} from '../src/game/protocol';
import {BOARD_WIDTH,type Tile} from '../src/game/types';
import {makeSiegePlan, siegeApproach,siegeFloor,siegeLimit,siegeLinkLive,SIEGE_EDITION,validSiegePlan,type SiegePlan} from '../src/game/protocolSiege';

const old:ProtocolConfig={levels:{},buffs:[],seed:27};
const advanced:ProtocolConfig={...old,edition:SIEGE_EDITION,practice:true};
const tile=(id:number,col:number,row:number,hp=100,kind:Tile['kind']='square'):Tile=>
 ({id,col,row,hp,maxHp:hp,kind,widthCells:1,heightCells:1,value:0,hue:0,hitFlash:0,squash:0,triggeredThisTurn:false});
const plan:SiegePlan={wave:15,pressure:false,links:[{target:2,relay:3,bank:-1},{target:4,relay:5,bank:1}]};
const prototype=(config:ProtocolConfig)=>{
 const e=new GameEngine();e.unlockProtocol();expect(e.startProtocol(config)).toBe(true);
 e.selectStarterCore('phantom_core');return e;
};
const snap=(e:GameEngine)=>{
 const s=e.getSnapshot();
 return {wave:s.wave,score:s.score,health:s.coreHealth,shield:s.coreShield,balls:s.totalBalls,
  overdrive:s.overdriveCharge,active:s.protocol?.active,nodes:s.protocol?.nodes,rng:s.protocol?.rng};
};
function shot(e:GameEngine){
 e.updateAim(e.getSnapshot().launchX-25,278);expect(e.launchAim()).toBeTruthy();
 for(let f=0;f<1900&&e.getSnapshot().phase==='FIRING';f++)e.update(1/60);
 if(e.getSnapshot().phase==='FIRING')e.recallBalls();
}
describe('advanced Reverse Fire stays out of the established rules and ranks',()=>{
 it('requires trial and never modifies heat or practice authority on its own',()=>{
  expect(protocolError(old)).toBeNull();expect(protocolError(advanced)).toBeNull();
  expect(protocolError({...advanced,practice:false})).not.toBeNull();
  const e=new GameEngine();expect(e.startProtocol(advanced)).toBe(false);
 });
 it('keeps the first two waves and offered route seed-identical',()=>{
  const a=prototype(old),b=prototype(advanced);
  for(let i=1;i<=2;i++){
   expect(snap(a)).toEqual(snap(b));expect(a.board.tiles).toEqual(b.board.tiles);
   expect(b.getSnapshot().protocol?.siege).toBeUndefined();
   shot(a);shot(b);
   const q=a.getSnapshot(),r=b.getSnapshot();
   expect(q.protocol?.choices).toEqual(r.protocol?.choices);
   if(i===1){const id=q.protocol!.choices.find(c=>c.id==='supply')?.id??q.protocol!.choices[0]!.id;
    expect(a.chooseProtocol(id)).toBe(true);expect(b.chooseProtocol(id)).toBe(true);
    while((a.getSnapshot().phase as string)==='PROTOCOL_SELECT'){
     const x=a.getSnapshot().protocol!.choices[0]!.id;a.chooseProtocol(x);b.chooseProtocol(x);
    }
    if(a.getSnapshot().phase==='PERK_SELECT'){
     const x=a.getSnapshot().perkChoices[0]!.id;a.selectPerk(x);b.selectPerk(x);
    }
   }
  }
  const pre=b.getMetaState();
  b.settleCurrentRun();expect(b.getMetaState()).toEqual(pre);
 });
 it('allocates only existing reachable relays, leaves original HP and random state unchanged',()=>{
  let seen=0,dual=0;
  for(const wave of [3,6,8,10,12,15]){
   let rowHits=0;
   for(let seed=0;seed<64;seed++){
    const b=new BoardManager();b.reset(seed);b.spawnWave(wave,'roguelite',14,{crisisTier:5});
    const p=createProtocol({...advanced,seed},'inkling_ace','splat_nozzle');
    if(wave>=10){p.owned=[p.deck[0]!,p.deck[2]!];p.inherited=[p.deck[1]!,p.deck[3]!];}
    setupProtocolWave(p,wave,b.tiles,1);
    const before=JSON.stringify(b.tiles),rng=p.rng;
    const made=makeSiegePlan(p,wave,b.tiles,BOARD_WIDTH/2);
    expect(JSON.stringify(b.tiles)).toBe(before);expect(p.rng).toBe(rng);
    if(!made)continue;
    rowHits++;seen++;if(made.links.length===2)dual++;
    expect(makeSiegePlan(p,wave,b.tiles,BOARD_WIDTH/2)).toEqual(made);
    expect(validSiegePlan(made,wave)).toBeTruthy();
    for(const link of made.links){
     const target=b.tiles.find(t=>t.id===link.target)!,relay=b.tiles.find(t=>t.id===link.relay)!;
     expect(target.hp).toBeGreaterThan(0);
     expect(siegeApproach(relay,b.tiles,BOARD_WIDTH/2,0,7.25)).toBeTruthy();
     if(link.bank)expect(siegeApproach(target,b.tiles,BOARD_WIDTH/2,link.bank,7.25)).toBeTruthy();
     else if(wave!==10&&wave!==15)expect(siegeApproach(target,b.tiles.filter(t=>t!==relay),BOARD_WIDTH/2,0,7.25)).toBeTruthy();
    }
   }
   expect(rowHits).toBeGreaterThan(12);
  }
  expect(seen).toBeGreaterThan(130);expect(dual).toBeGreaterThan(1);
 });
 it('backs off instead of adding an uncounterable guard in an empty layout',()=>{
  const p=createProtocol(advanced,'inkling_ace','splat_nozzle');
  expect(makeSiegePlan(p,15,[tile(1,3,1,900,'boss_core')],200)).toBeUndefined();
  expect(makeSiegePlan(p,3,[tile(1,3,3)],200)).toBeUndefined();
  expect(makeSiegePlan({...p,config:old},15,[tile(1,3,3),tile(2,0,4)],200)).toBeUndefined();
 });
});
describe('boss guards and restored in-flight boundaries',()=>{
 it('caps large area damage at a visible threshold, cuts two separate nodes, and does not heal',()=>{
  const b=new BoardManager();
  const boss=tile(1,3,1,1000,'boss_core');
  b.tiles=[boss,tile(2,0,2),tile(3,1,4),tile(4,7,2),tile(5,6,4)];
  const current=structuredClone(plan);
  b.siegeLimit=(t,d)=>siegeLimit(current,t,b.tiles,d);
  b.damageTile(boss,10_000);expect(boss.hp).toBe(700);
  expect(b.damageTile(boss,10_000)).toBe(false);expect(boss.hp).toBe(700);
  expect(siegeFloor(current,boss,b.tiles)).toBe(700);
  b.damageTile(b.tiles[2]!,102);
  expect(siegeLinkLive(current.links[0]!,b.tiles)).toBe(false);
  b.damageTile(boss,10_000);expect(boss.hp).toBe(350);
  current.links[1]!.opened=true;
  expect(b.damageTile(boss,10_000,undefined,false,{empMult:2})).toBe(true);
 });
 it('incidentally destroying a relay cannot remove a boss cap mid-volley',()=>{
  const b=new BoardManager();
  const boss=tile(1,3,1,1000,'boss_core');
  b.tiles=[boss,tile(2,0,2),tile(3,1,4),tile(4,7,2),tile(5,6,4)];
  const run={...structuredClone(plan),heldMask:3};
  b.siegeLimit=(t,d)=>siegeLimit(run,t,b.tiles,d);
  b.damageTile(b.tiles[2]!,9999);b.damageTile(boss,9999);
  expect(boss.hp).toBe(700);
  run.heldMask=0;b.damageTile(boss,9999);expect(boss.hp).toBe(350);
  expect(validSiegePlan({...run,heldMask:1},15)).toBe(false);
 });
 it('does not let deferred fire DoT go through a closed threshold',()=>{
  const b=new BoardManager();
  const boss=tile(1,3,1,100,'boss_core');
  boss.hp=72;boss.burnStacks=5;
  b.tiles=[boss,tile(2,0,2),tile(3,1,4),tile(4,7,2),tile(5,6,4)];
  b.siegeLimit=(t,d)=>siegeLimit(plan,t,b.tiles,d);
  b.advanceRoguelikeTurn(undefined,false,false,0,true);
  expect(boss.hp).toBe(70);expect(boss.burnStacks).toBe(4);
  b.advanceRoguelikeTurn(undefined,false,false,0,true);
  expect(boss.hp).toBe(70);expect(boss.burnStacks).toBe(3);
 });
 it.each([{levels: []}, {levels: 'bad'}, {practice: 'false'}, {practice: 1}])(
  'rejects malformed settings at startup and restore %j', patch => {
   const engine = prototype(old);
   const saved = JSON.parse(engine.saveCheckpoint()!);
   Object.assign(saved.state.protocol.config, patch);
   expect(engine.startProtocol(saved.state.protocol.config)).toBe(false);
   expect(engine.restoreCheckpoint(JSON.stringify(saved))).toBe(false);
  });
 it('cold-restores one live boss threshold, never adds it to a classical checkpoint',()=>{
  const a=prototype(advanced), r=prototype(advanced);
  const edited=JSON.parse(a.saveCheckpoint()!);
  const boss=tile(1,3,1,1000,'boss_core');
  edited.state.wave=15; edited.state.bossTurnsLeft=5;
  edited.state.protocol.siege=plan;
  edited.board.tiles=[boss,tile(2,0,2),tile(3,1,4),tile(4,7,2),tile(5,6,4)];
  expect(r.restoreCheckpoint(JSON.stringify(edited))).toBe(true);
  r.board.damageTile(r.board.getBossTile()!,9999);
  expect(r.board.getBossTile()!.hp).toBe(700);
  expect(r.getSnapshot().protocol?.siege).toEqual(plan);
  edited.state.protocol.config=old;
  expect(r.restoreCheckpoint(JSON.stringify(edited))).toBe(false);
  delete edited.state.protocol.siege;
  expect(r.restoreCheckpoint(JSON.stringify(edited))).toBe(true);
  expect(r.board.siegeLimit).toBeUndefined();
 });
});
