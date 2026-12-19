import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import type { GameSnapshot, Tile } from '../src/game/types';
import { FirstRun, guideKey, modeOf, sealResult, teachingTarget } from '../src/minigame/firstRun';

const store=vi.hoisted(()=>new Map<string,string>());
vi.mock('../src/minigame/wxCheckpoint',()=>({
  readWxText:(key:string)=>store.get(key) ?? null,
  writeWxText:(key:string,text:string)=>{store.set(key,text);return true;},
}));
const fresh=()=>false;
const modeNames=['zen','roguelite','protocol'] as const;
function open(mode:typeof modeNames[number]) {
  const game=new GameEngine();
  if (mode==='protocol') {
    game.unlockProtocol();
    expect(game.startProtocol({levels:{},buffs:[]})).toBe(true);
  } else game.startGame(mode,{promptStarter:mode==='roguelite'});
  return game;
}
beforeEach(()=>store.clear());

describe('Non-blocking onboarding, original WeChat modes',()=>{
  it.each(modeNames)('teaches %s once, restores only the same running lesson',mode=>{
    const game=open(mode),s=game.getSnapshot(),before=game.saveCheckpoint(),guide=new FirstRun();
    expect(modeOf(s)).toBe(mode);
    guide.observe(s,'A',false,fresh);
    expect(guide.active).toBe(true);
    const reload=new FirstRun();
    reload.observe(s,'A',true,fresh);
    expect(reload.active).toBe(true);
    const other=new FirstRun();
    other.observe(s,'B',false,fresh);
    expect(other.active).toBe(false);
    reload.close('skip');
    const next=new FirstRun();
    next.observe(s,'A',true,fresh);
    expect(next.active).toBe(false);
    next.review(s);
    expect(next.active).toBe(true);
    next.close('done');
    expect(JSON.parse(store.get(guideKey(mode))!)).toBe('skip');
    expect(Array.from(store.keys())).toEqual([guideKey(mode)]);
    expect(game.saveCheckpoint()).toEqual(before);
  });
  it.each(modeNames)('never forces a first lesson on a recovered or established %s profile',mode=>{
    const s=open(mode).getSnapshot(),resume=new FirstRun(),vet=new FirstRun();
    resume.observe(s,'old',true,fresh);
    vet.observe(s,'new',false,()=>true);
    expect(vet.active || resume.active).toBe(false);
    expect(store.size).toBe(0);
  });
  it('never attaches to a seeded challenge or an unranked replay',()=>{
    for(const config of [{seed:12},{practice:true}]) {
      const start=new GameEngine();start.unlockProtocol();
      start.startProtocol({...config,levels:{},buffs:[]});
      const guide=new FirstRun();
      guide.observe(start.getSnapshot(),'X',false,fresh);
      expect(guide.active).toBe(false);
      expect(store.size).toBe(0);
    }
  });
  it.each(['skip','done'] as const)('keeps locked hands-on %s in memory and teaches a real run separately',outcome=>{
    const sample=new GameEngine(),guide=new FirstRun();
    expect(sample.startLockedProtocolSample()).toBe(true);
    const first=sample.getSnapshot();
    guide.observe(first,'trial',false,fresh,true);
    expect(guide.active).toBe(true);
    if(outcome==='skip') guide.close('skip');
    else {
      guide.observe({...first,wave:2,phase:'AIMING'},'trial',false,fresh,true);
      expect(guide.active).toBe(true);
      guide.observe({...first,wave:2,phase:'FIRING'},'trial',false,fresh,true);
    }
    expect(guide.active).toBe(false);
    expect(guide.protocolSkipped).toBe(outcome==='skip');
    guide.observe(first,'next-trial',false,fresh,true);
    expect(guide.active).toBe(false);
    guide.review(first); guide.close('done');
    expect(store.size).toBe(0);
    guide.observe(open('protocol').getSnapshot(),'real',false,fresh);
    expect(guide.active).toBe(true);
    expect(store.has(guideKey('protocol'))).toBe(true);
  });
  it('will not coach seeded trial replays, unlocked practice or a stale trial without isolation',()=>{
    const locked=new GameEngine(),unlocked=open('protocol');
    expect(locked.startLockedProtocolSample(0)).toBe(true);
    expect(unlocked.startProtocol({practice:true,levels:{},buffs:[]})).toBe(true);
    for(const snapshot of [locked.getSnapshot(),unlocked.getSnapshot()]) {
      const guide=new FirstRun();
      guide.observe(snapshot,'test',false,fresh,true);
      expect(guide.active).toBe(false);
    }
    expect(locked.startLockedProtocolSample()).toBe(true);
    const plain=new FirstRun();
    plain.observe(locked.getSnapshot(),'plain',false,fresh);
    expect(plain.active).toBe(false);
    expect(store.size).toBe(0);
  });
  it('a skip on the protocol preview does not pre-dismiss other modes',()=>{
    const first=new FirstRun();first.skipSetup();
    const next=new FirstRun();
    expect(next.protocolSkipped).toBe(true);
    next.observe(open('zen').getSnapshot(),'zen',false,fresh);
    expect(next.active).toBe(true);
  });
  it('does not silently repair a malformed preference or write any other key',()=>{
    store.set(guideKey('zen'),'{');
    const next=new FirstRun();next.observe(open('zen').getSnapshot(),'A',false,fresh);
    expect(next.active).toBe(false);
    expect([...store]).toEqual([[guideKey('zen'),'{']]);
  });
  it('measures the first volley after the core, not before; firing on wave one is not completion',()=>{
    const game=open('roguelite'),guide=new FirstRun();
    guide.observe(game.getSnapshot(),'A',false,fresh);
    expect(guide.lesson?.balls).toBe(0);
    game.selectStarterCore('phantom_core');
    const aim=game.getSnapshot();
    guide.observe(aim,'A',false,fresh);
    expect(guide.lesson?.balls).toBe(aim.totalBalls);
    for(const wave of [1,2,3]){
      guide.observe({...aim,wave,phase:'FIRING'},'A',false,fresh);
      expect(guide.active).toBe(wave<3);
    }
    expect(store.get(guideKey('roguelite'))).toBe('"done"');
  });
  it('allows a review begun in flight to survive to the next aiming opportunity',()=>{
    const guide=new FirstRun();
    const s=open('zen').getSnapshot();
    const flying={...s,phase:'FIRING' as const};
    guide.observe(flying,'A',false,()=>true);
    guide.review(flying);
    guide.observe(flying,'A',false,fresh);
    guide.observe({...s,wave:2},'A',false,fresh);
    expect(guide.active).toBe(true);
    guide.observe({...flying,wave:2},'A',false,fresh);
    expect(guide.active).toBe(false);
  });
  it('derives feedback from the actual turn and does not call a friendly seal a kill',()=>{
    const s=open('protocol').getSnapshot();
    const turn={wave:1,turn:1,kills:1,casts:0,seals:0,totalSeals:1,sources:[],shield:1,health:3,rescued:false};
    const p=s.protocol!;
    p.history=[turn];
    p.nodes=[{id:'time',col:1,row:1,tileId:22,broken:false,friendly:false}];
    expect(sealResult(s)).toContain('没拆掉');
    turn.seals=1;
    expect(sealResult(s)).toContain('机关已拆');
    p.nodes[0]!.friendly=true;
    expect(sealResult(s)).not.toContain('机关已拆');
  });
  it('targets visible pluses before lower enemies without touching the engine state',()=>{
    const g=open('zen'),s=g.getSnapshot(),before=g.saveCheckpoint();
    const tile=(id:number,kind:Tile['kind'],col:number,row:number)=>({id,kind,col,row,widthCells:1,heightCells:1,hp:1}) as Tile;
    const plus=tile(1,'add_ball',4,2);
    const board=[tile(2,'square',0,4),plus];
    expect(teachingTarget(s,board)).toMatchObject({x:223,y:169,kind:'extra'});
    board.push(tile(3,'square',4,3));
    expect(teachingTarget(s,board)?.kind).toBe('enemy');
    const bank=teachingTarget(s,board,true);
    expect(bank?.bounce).not.toBeNull();
    expect(teachingTarget(s,[])).toBeNull();
    expect(g.saveCheckpoint()).toEqual(before);
  });
  it('locks onto the real enemy node, not the friend or its stale coordinates',()=>{
    const g=open('protocol'); g.selectStarterCore('fusion_core');
    const snapshot=g.getSnapshot();
    const target=snapshot.protocol!.nodes.find(n=>!n.friendly)!;
    const host=g.board.tiles.find(t=>t.id===target.tileId)!;
    const snap:GameSnapshot={...snapshot,protocol:{...snapshot.protocol!,nodes:[
      {...target,col:0,row:0,friendly:true,tileId:999}, {...target,col:7,row:0},
    ]}};
    expect(teachingTarget(snap,g.board.tiles)).toMatchObject({kind:'seal',x:16+(host.col+.5)*46,y:54+(host.row+.5)*46});
    expect(teachingTarget(snap,g.board.tiles.filter(t=>t!==host))?.kind).not.toBe('seal');
  });
});
