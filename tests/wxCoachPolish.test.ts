import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { castAimRay, tileRect } from '../src/game/physics';
import { BALL_RADIUS, LAUNCH_Y, type GameSnapshot, type Tile } from '../src/game/types';
import { aimCue, coachAimLayout, coachPointer, teachingTarget } from '../src/minigame/firstRun';
import { coachFrame } from '../src/minigame/wxCoachFrame';
import { coreCopy, eventCopy } from '../src/minigame/wxCardHints';
import { PAUSE_HEIGHT, pauseSound } from '../src/minigame/wxPause';
import { protocolChoiceLines } from '../src/minigame/wxViews';

const origin={x:200,y:LAUNCH_Y};
const target={x:200,y:198,kind:'enemy' as const,bounce:null,blocked:false};
const tile=(id:number,kind:Tile['kind'],col:number,row:number):Tile=>
  ({id,kind,col,row,widthCells:1,heightCells:1,hp:8}) as Tile;

function protocol(seed=26) {
  const game=new GameEngine();game.unlockProtocol();
  expect(game.startProtocol({levels:{},buffs:[],seed})).toBe(true);
  game.selectStarterCore('thunder_core');
  return game;
}

describe('First-turn gestures use the actual board',()=>{
  it('has different cues for a first touch, live alignment, correction and withdrawing a shot',()=>{
    expect(aimCue(origin,target,null,false).cancel).toBe(false);
    expect(aimCue(origin,target,castAimRay(200,604,198,600,[]),true)).toMatchObject({hint:'松手取消',cancel:true});
    expect(aimCue(origin,target,castAimRay(200,604,244,300,[]),true).title).toContain('左');
    expect(aimCue(origin,target,castAimRay(200,604,150,300,[]),true).title).toContain('右');
    const onsight={valid:true,angle:-Math.PI/2,points:[origin,target]};
    expect(aimCue(origin,target,onsight,true).aligned).toBe(true);
    expect(aimCue(origin,{...target,blocked:true},onsight,true).aligned).toBe(false);
    expect(aimCue(origin,target,{...onsight,points:[origin,{x:200,y:345}]},true).aligned).toBe(false);
  });
  it('keeps the animated hand on the ray and inside the board at both walls',()=>{
    for(const start of [{x:28,y:604},{x:372,y:604}]) {
      for(const dest of [{x:5.5,y:422},{x:394.5,y:422}]) {
        const flip=coachPointer(start,dest,0).flip;
        for(const t of [0,.1,.25,.5,.75,1]) {
          const p=coachPointer(start,dest,t);
          expect(p.x).toBeGreaterThanOrEqual(15.99);
          expect(p.x).toBeLessThanOrEqual(384.01);
          expect(p.flip).toBe(flip);
          expect((p.x-start.x)*(dest.y-start.y)).toBeCloseTo((dest.x-start.x)*(p.y-start.y),5);
        }
      }
    }
  });
  it('does not make the help card jump sides at the midline',()=>{
    const a=coachAimLayout(origin,target,238,true,castAimRay(200,604,199,250,[]));
    const b=coachAimLayout(origin,target,238,true,castAimRay(200,604,201,250,[]));
    expect(a.panel).toEqual(b.panel);
    expect(a.panel.y).toBeGreaterThan(238);
  });
  it('keeps the exit and tooltip clear of both segments of a bank shot',()=>{
    const a={x:208,y:604}, bounce={x:5.5,y:450}, b={...target,bounce,x:315,y:215};
    const layout=coachAimLayout(a,b,238,false);
    for (const [p,q] of [[a,bounce],[bounce,b]] as const) {
      for(let i=0;i<=100;i++) {
        const x=p.x+(q.x-p.x)*i/100, y=p.y+(q.y-p.y)*i/100;
        for(const r of [layout.panel,layout.button]) {
          expect(x<r.x || x>r.x+r.w || y<r.y || y>r.y+r.h).toBe(true);
        }
      }
    }
    const crowded=coachAimLayout(a,b,560,false);
    expect(crowded.tight).toBe(true);
    expect(crowded.button.y+crowded.button.h).toBeLessThanOrEqual(640);
  });
  it('does not point through a wall of enemies when a seal is blocked',()=>{
    const game=protocol(), s=game.getSnapshot();
    const board=[tile(84,'square',3,1),...Array.from({length:8},(_,i)=>tile(i+1,'square',i,4))];
    s.protocol!.nodes=[{id:'time',tileId:84,friendly:false,broken:false,col:3,row:1}];
    const t=teachingTarget(s,board);
    expect(t?.blocked).toBe(true);
    expect(t!.stop!.y).toBeGreaterThan(t!.y);
    expect(t!.stop!.y).toBeLessThan(LAUNCH_Y);
  });
  it('validates a triangle seal by actual contact, not proximity to its adjacent tile',()=>{
    // Seed 26: the old left-wall cue ended on (288.5,148), the adjacent
    // enemy, while the orange triangle alone would be hit at (311,127).
    const game=protocol(), snap=game.getSnapshot(), before=game.saveCheckpoint();
    const t=teachingTarget(snap,game.board.tiles)!;
    expect(t.kind).toBe('seal');
    const tile=game.board.tiles.find(q=>q.id===snap.protocol!.nodes.find(n=>!n.friendly)!.tileId)!;
    expect(tile.kind).toBe('tri_tr');
    if (!t.blocked) {
      const dest=t.bounce ?? t.aim ?? t;
      const cast=(list:Tile[])=>castAimRay(snap.launchX,LAUNCH_Y,dest.x,dest.y,list,1000).points[t.bounce?2:1]!;
      const hit=cast(game.board.tiles), expected=cast([tile]), r=tileRect(tile);
      expect(hit.x).toBeCloseTo(expected.x,3);
      expect(hit.y).toBeCloseTo(expected.y,3);
      expect(hit.x).toBeGreaterThanOrEqual(r.x-BALL_RADIUS-.01);
      expect(hit.x).toBeLessThanOrEqual(r.x+r.w+BALL_RADIUS+.01);
    } else expect(t.stop).toBeDefined();
    expect(game.saveCheckpoint()).toEqual(before);
  });
});

describe('Readable mobile controls with independent sound preferences',()=>{
  it.each([[320,568,76,34],[320,568,0,0],[390,844,79,33],[768,1024,69,28],[568,640,71,32]])(
    'fits both 400-wide modal layouts inside %d×%d', (cssWidth,cssHeight,menuBottom,safeBottom)=>{
      const layout={cssWidth,cssHeight,menuBottom,safeBottom,dpr:2,safeTop:24,offsetX:0,offsetY:menuBottom+44,scale:.55};
      for(const [height,keepTop] of [[PAUSE_HEIGHT,false],[534,true],[640,true]] as const) {
        const {left,top,scale}=coachFrame(layout,height,keepTop);
        expect(left).toBeGreaterThanOrEqual(3.99);
        expect(left+400*scale).toBeLessThanOrEqual(cssWidth-3.99);
        expect(top).toBeGreaterThanOrEqual(Math.max(24,menuBottom)+(keepTop?42:4.99));
        expect(top+height*scale).toBeLessThanOrEqual(cssHeight-safeBottom-4.99);
        if(height===PAUSE_HEIGHT)expect(scale*59).toBeGreaterThanOrEqual(44);
        if(height===534)expect(scale*59).toBeGreaterThanOrEqual(43);
      }
    });
  it('distinguishes master mute, BGM preference and playback unavailability',()=>{
    expect(pauseSound(true,false,'blocked')).toMatchObject({disabled:true,retry:false,master:'恢复声音'});
    expect(pauseSound(false,true,'idle')).toMatchObject({music:'音乐 关',retry:false,disabled:false});
    expect(pauseSound(false,false,'paused').retry).toBe(false);
    expect(pauseSound(false,false,'blocked').retry).toBe(true);
    expect(pauseSound(false,false,'unavailable')).toMatchObject({disabled:true,retry:false});
  });
});

describe('Night market copy follows actual payouts, even in stale saved offers',()=>{
  const offer=(s:GameSnapshot,id:string)=>protocolChoiceLines(s,{id,desc:'旧说明',tag:'交易',name:'夜市'});
  it.each([[0,20,65],[1,14,46],[2,9,30]])('applies ration level %d exactly once',(ration,market,blood)=>{
    const s=protocol().getSnapshot();
    s.protocol!.config.levels.ration=ration;s.protocol!.embers=37;
    s.overdriveCharge=78.9;
    expect(offer(s,'market')[0]).toBe('先领 '+market+' 火种');
    expect(offer(s,'buy:blood_pact')).toEqual(['用 1 盾换 '+blood+' 火种','超载 78% → 100%']);
    expect(s.protocol!.embers).toBe(37);
    s.overdriveCharge=28.9;
    expect(offer(s,'buy:blood_pact')[1]).toBe('超载 28% → 68%');
    s.overdriveCharge=100;
    expect(offer(s,'buy:blood_pact')[1]).toContain('已满');
    expect(offer(s,'supply')[0]).toContain('本局');
  });
});

describe('Choice summaries do not sell a benefit the player cannot receive',()=>{
  it('shows the fusion bonus and full-meter/full-health alternatives',()=>{
    const s=protocol().getSnapshot();
    expect(coreCopy('fusion_core')).toContain('15%');
    expect(eventCopy({...s,coreHealth:s.maxCoreHealth,coreShield:s.maxCoreShield},'nano_repair')).toContain('已满');
    expect(eventCopy({...s,coreHealth:s.maxCoreHealth,coreShield:0,maxCoreShield:1},'nano_repair')).toContain('回复 1 护盾');
    expect(eventCopy({...s,coreHealth:1,maxCoreHealth:2},'nano_repair')).toContain('回复 1 生命');
    expect(eventCopy({...s,circuitSlots:[null,null,null],overdriveCharge:87},'circuit_overclock')).toContain('87% → 100%');
    expect(eventCopy({...s,weaponRemodels:['remodel_heavy_slug','remodel_pierce_lance']},'forge_anvil')).toContain('主球 +3');
  });
  it('does not promise another immediate shield for keeping the same endless stance',()=>{
    const s={...protocol().getSnapshot(),endlessAbyss:true,coreShield:0,maxCoreShield:1};
    expect(eventCopy({...s,abyssPower:'nano_repair'},'nano_repair')).toContain('续用不补盾');
    expect(eventCopy({...s,abyssPower:'core_expand'},'nano_repair')).toContain('切换补 1 盾');
    expect(eventCopy({...s,coreHealth:1},'abyss_bargain')).toContain('保留最后');
  });
});
