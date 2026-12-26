import { describe, expect, it, vi } from 'vitest';
import { createDefaultMetaState } from '../src/game/meta';
import { castAimRay } from '../src/game/physics';
import type { GameSnapshot } from '../src/game/types';
import { drawHub, hubGeometry, sessionLabel, type HubSpec } from '../src/minigame/wxHub';
import { MenuMotion, skyline } from '../src/minigame/wxSkyline';
import { aimBearing } from '../src/minigame/wxRunDisplay';
import type { WxSessionState } from '../src/minigame/wxSocial';
import type { Deck } from '../src/minigame/wxPanelKit';

function capture(w:number,h:number,session:WxSessionState='guest',enter=1,parked=false) {
  const rects:{x:number;y:number;w:number;h:number;tap:()=>void}[]=[];
  const labels:string[]=[];
  let depth=0;
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({
    save(){depth++;}, restore(){depth--;},
    measureText(t:string){return {width:Array.from(t).length*12};},
    createLinearGradient:gradient,createRadialGradient:gradient,
    fillText(t:string){labels.push(t);},
  },{get:(obj,k)=>Reflect.get(obj,k)??(()=>{})}) as unknown as CanvasRenderingContext2D;
  const deck:Deck={c:ctx,w,h,add:(x,y,w,h,tap)=>rects.push({x,y,w,h,tap})};
  const spec:HubSpec={
    motion:{time:41.2,enter,lean:-.47,quiet:false},meta:createDefaultMetaState(),
    snapshot:{protocolUnlocked:false,mode:'zen',wave:9} as GameSnapshot,
    session,profile:{nickName:'',avatarUrl:'',authorized:false},avatar:null,
    login:vi.fn(),utility:vi.fn(),details:vi.fn(),play:vi.fn(),nativeLogin:vi.fn(),
    tier:1,parked,bestHeat:null,lockedNotice:false,
  };
  skyline(ctx,w,h,hubGeometry(w,h).first,spec.motion,false);
  drawHub(deck,spec);
  const hit=(x:number,y:number)=>rects.find(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h);
  return {rects,labels,spec,depth,hit};
}

describe('WeChat lobby and combat presentation',()=>{
  it.each([[288,443],[288,380],[340,550],[358,716],[398,824],[440,944],[440,1210]])(
    'reserves distinct, stable controls in a %i × %i safe area',(w,h)=>{
      const a=capture(w,h,'guest',0),b=capture(w,h);
      expect(a.depth).toBe(0);
      expect(a.labels).toContain('霓虹爆裂'); // text fallback while artwork streams in
      const bounds=(r:typeof a.rects[number])=>[r.x,r.y,r.w,r.h];
      expect(a.rects.map(bounds)).toEqual(b.rects.map(bounds));
      for(const [i,r] of a.rects.entries()){
        expect(r.w>=44&&r.h>=44&&r.y>=0&&r.x>=0&&r.x+r.w<=w&&r.y+r.h<=h).toBe(true);
        const overlapping=a.rects.slice(i+1).filter(t=>r.x<t.x+t.w&&t.x<r.x+r.w&&r.y<t.y+t.h&&t.y<r.y+r.h);
        expect(overlapping.map(bounds)).toEqual([]);
      }
      const p=hubGeometry(w,h);
      for(const [i,mode] of ['crisis','zen','protocol'].entries()){
        const y=p.first+i*(p.rowH+p.rowGap)+p.rowH/2;
        a.hit(50,y)?.tap();
        expect(a.spec.details).toHaveBeenLastCalledWith(mode);
        a.hit(w-32,y)?.tap();
        expect(a.spec.play).toHaveBeenLastCalledWith(mode);
      }
      expect(a.spec.login).not.toHaveBeenCalled();
      expect(a.spec.nativeLogin).not.toHaveBeenCalled();
    });
  it.each(['guest','checking','ready','unverified','unavailable'] as const)(
    'keeps the direct friends tab independent in the %s session state',state=>{
      const {labels,spec,hit}=capture(288,443,state);
      expect(labels).toContain(sessionLabel(state));
      expect(labels.includes('游客')).toBe(state!=='ready');
      expect(spec.nativeLogin).not.toHaveBeenCalled();
      expect(spec.login).not.toHaveBeenCalled();
      hit(230,22)?.tap();
      expect(spec.utility).toHaveBeenCalledExactlyOnceWith('friends');
      expect(spec.login).not.toHaveBeenCalled();
      hit(125,22)?.tap();
      expect(spec.login).toHaveBeenCalledTimes(state==='checking'||state==='ready'?0:1);
    });
  it('only associates the resume marker with the parked mode',()=>{
    const {labels,spec,hit}=capture(358,716,'ready',1,true);
    expect(labels.filter(t=>t==='继续')).toHaveLength(1);
    expect(labels).toContain('暂存 · 第 9 波');
    const p=hubGeometry(358,716);
    hit(320,p.first+p.rowH*1.5+p.rowGap)?.tap();
    expect(spec.play).toHaveBeenCalledExactlyOnceWith('zen');
  });
  it('bounds catch-up, stops all motion and never consumes gameplay entropy',()=>{
    const motion=new MenuMotion();
    const random=vi.spyOn(Math,'random');
    try{
      const start=motion.sample(100,'hub',false,800,390);
      const inFlight=motion.sample(180,'hub',false,800,390);
      const after=motion.sample(90000,'hub',false,undefined,390);
      const count=random.mock.calls.length;
      expect(start.enter).toBe(0);
      expect(inFlight.enter).toBeGreaterThan(.5);
      expect(after.enter).toBe(1);
      expect(after.time-inFlight.time).toBeCloseTo(.08);
      expect(after.lean).toBeLessThan(inFlight.lean);
      expect(motion.sample(90005,'shop',true,-300,390)).toEqual({time:0,enter:1,lean:0,quiet:true});
      expect(motion.sample(90050,'friends',false,undefined,390).enter).toBe(0);
      expect(count).toBe(0);
    }finally{random.mockRestore();}
  });
  it('reads clockwise angles from the original simulation ray without changing the launch vector',()=>{
    for(const [x,label] of [[100,'左偏 45°'],[200,'正上 0°'],[300,'右偏 45°']] as const){
      const ray=castAimRay(200,550,x,450,[]);
      const saved=JSON.stringify(ray);
      expect(ray.valid).toBe(true);
      expect(aimBearing(ray.angle)).toBe(label);
      expect(JSON.stringify(ray)).toBe(saved);
    }
  });
});
