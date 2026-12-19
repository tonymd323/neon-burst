import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import type { GameSnapshot } from '../src/game/types';
import { ORIGINAL_SCORE,WxOriginalScore,scoreForGame,scoreForPractice,scorePath,type ScoreCue } from '../src/minigame/wxScore';
import { WxAudioPlayer } from '../src/minigame/wxAudio';

const makeBuffer=(key:ScoreCue)=>({length:102_400,duration:45+Number(key),sampleRate:32_000, key}) as unknown as AudioBuffer;
const flush=()=>Promise.resolve().then(()=>Promise.resolve());
const hits: {type:'brick_hit';x:number;y:number;hue:number;damage:number;crit:boolean;combo:number}
 ={type:'brick_hit',x:1,y:2,hue:32,damage:1,crit:false,combo:1};

function fixture(web=true,fs=true,inner=true){
 const loaded:ScoreCue[]=[]; const request:{id:ScoreCue;ok:(r:{data:ArrayBuffer})=>void;fail:()=>void}[]=[];
 const sources:{start:ReturnType<typeof vi.fn>;stop:ReturnType<typeof vi.fn>;buffer:AudioBuffer;loop:boolean;onended:null|(()=>void);connect:ReturnType<typeof vi.fn>}[]=[];
 const gains:ReturnType<typeof fakeGain>[]=[];
 const players:ReturnType<typeof makeDevice>[]=[];
 const ctx={
  state:'running',currentTime:10,sampleRate:44100,destination:{},
  createGain(){const x=fakeGain();gains.push(x);return x;},
  createBufferSource(){const x={loop:false,buffer:undefined as unknown as AudioBuffer,start:vi.fn(),stop:vi.fn(),onended:null,connect:vi.fn(),disconnect:vi.fn()};sources.push(x);return x;},
  createBuffer(_channels:number,len:number,rate:number){
   const data=new Float32Array(len);return {length:len,sampleRate:rate,getChannelData:()=>data};
  },
  decodeAudioData:vi.fn((b:ArrayBuffer,done?:(ab:AudioBuffer)=>void)=>{
   const id=String(new Uint8Array(b)[0]).padStart(2,'0') as ScoreCue;
   loaded.push(id);
   const result=makeBuffer(id);done?.(result);return Promise.resolve(result);
  }),
  resume:vi.fn(()=>Promise.resolve()),suspend:vi.fn(()=>Promise.resolve()),
 } as unknown as AudioContext;
 const opts={
  createWebAudioContext:web?vi.fn(()=>ctx):undefined,
  createInnerAudioContext:inner?vi.fn(()=>{const p=makeDevice();players.push(p);return p;}):undefined,
  setInnerAudioOption:vi.fn(),
  getFileSystemManager:fs?vi.fn(()=>({readFile(q:{filePath:string;success:(r:{data:ArrayBuffer})=>void;fail:()=>void}){
   request.push({id:q.filePath.slice(-6,-4) as ScoreCue,ok:q.success,fail:q.fail});
  }})):undefined,
 };
 vi.stubGlobal('wx',opts);
 const complete=(i=0)=>{const f=request.splice(i,1)[0]!;f.ok({data:new Uint8Array([Number(f.id)]).buffer});};
 return {ctx,opts,sources,gains,players,loaded,request,complete};
}
function fakeGain(){return {gain:{value:1,
 setValueAtTime:vi.fn(), linearRampToValueAtTime:vi.fn(),cancelScheduledValues:vi.fn(),
 },connect:vi.fn(),disconnect:vi.fn()};}
function makeDevice(){
 const events={play:()=>{},error:()=>{},pause:()=>{},canplay:()=>{}};
 const p={volume:1,currentTime:0, paused:true,loop:false,autoplay:false,src:'',events,
  seek:vi.fn((t:number)=>{p.currentTime=t;}),
  play:vi.fn(()=>{p.paused=false;events.play();}),pause:vi.fn(()=>{p.paused=true;events.pause();}),
  stop:vi.fn(()=>{p.paused=true;}),destroy:vi.fn(),
  onPlay:(fn:()=>void)=>{events.play=fn;},onError:(fn:()=>void)=>{events.error=fn;},
  onPause:(fn:()=>void)=>{events.pause=fn;},onCanplay:(fn:()=>void)=>{events.canplay=fn;},
 };
 return p;
}

beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(10000);vi.spyOn(console,'warn').mockImplementation(()=>{});});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});

describe('Ten original scene cues',()=>{
 it('maps the exact ten recordings, with mode and phase changing music only town-safe',()=>{
  const snapshot=(mode:GameSnapshot['mode'],wave=1,bossName:string|null=null,reverse=false)=>
   ({mode,wave,bossName,phase:'AIMING',protocol:reverse?{}:null,endlessAbyss:false}) as GameSnapshot;
  const cue=(x:GameSnapshot)=>scoreForGame(x,false);
  expect(new Set([
   scoreForGame(snapshot('zen'),true),cue(snapshot('zen',1)),cue(snapshot('zen',4)),cue(snapshot('zen',8)),
   cue(snapshot('roguelite',1)),cue(snapshot('roguelite',4)),cue(snapshot('roguelite',10)),
   cue(snapshot('roguelite',1,null,true)),cue(snapshot('roguelite',7,null,true)),cue(snapshot('roguelite',5,'守卫',true)),
  ])).toEqual(new Set(Object.keys(ORIGINAL_SCORE)));
  expect(scoreForPractice('zen')).toBe('02');expect(scoreForPractice('crisis')).toBe('05');
  expect(scoreForGame({...snapshot('roguelite',16),endlessAbyss:true},false)).toBe('07');
  expect(cue(snapshot('roguelite',15,null,true))).toBe('10');
 });
 it('loads no music, resumes no context and calls no device API before a gesture',()=>{
  const f=fixture();const a=new WxAudioPlayer(false,true);
  a.setScore('08');a.prepare();vi.advanceTimersByTime(4000);
  expect(a.musicState()).toBe('idle');expect(f.request).toHaveLength(0);
  expect(f.opts.createWebAudioContext).not.toHaveBeenCalled();expect(f.opts.setInnerAudioOption).not.toHaveBeenCalled();
  a.unlock();expect(f.request[0]?.id).toBe('08');f.complete();
  expect(a.currentTitle()).toBe('逆向钥匙');expect(a.musicState()).toBe('playing');expect(f.sources).toHaveLength(1);
 });
 it('crossfades only one outgoing and incoming loop, with bounded complementary gains',()=>{
  const f=fixture();const a=new WxAudioPlayer(false,true);
  a.unlock();f.complete();expect(f.loaded).toEqual(['01']);
  a.setScore('05');expect(a.currentTitle()).toBe('霓虹余光');f.complete();
  expect(a.currentTitle()).toBe('泼彩上场');expect(f.sources[0]!.stop.mock.calls[0]![0]).toBeCloseTo(10.575);
  const [prev,next]=f.gains.slice(-2);
  expect(prev!.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,10.55);
  expect(next!.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(1,10.55);
  a.setScore('06');f.complete();vi.advanceTimersByTime(1000);
  expect(f.sources.filter(s=>s.loop&&!s.stop.mock.calls.length)).toHaveLength(1);
  expect(a.currentTitle()).toBe('连锁引擎');
 });
 it('drops an old async load and decodes only the latest cue, never parallel',async()=>{
  const f=fixture(); const a=new WxAudioPlayer(false,true);
  a.unlock();a.setScore('02');a.setScore('08');expect(f.request).toHaveLength(1);
  f.complete();expect(f.loaded).toEqual([]);expect(f.request[0]!.id).toBe('08');
  f.complete();await flush();expect(f.loaded).toEqual(['08']);expect(f.sources).toHaveLength(1);
 });
 it('hard mutes both sides of the fade; independent effects and mute preference survive',()=>{
  const f=fixture();const a=new WxAudioPlayer(false,true);
  a.unlock();f.complete();a.setScore('07');f.complete();
  a.setBgmMuted(true);expect(a.musicState()).toBe('off');
  const loops=f.sources.filter(s=>s.loop);expect(loops.every(x=>x.stop.mock.calls.length)).toBe(true);
  a.playLaunch();expect(f.sources.some(s=>!s.loop)).toBe(true);
  a.setMuted(true);a.setMuted(false);expect(a.musicState()).toBe('off');
  a.setBgmMuted(false);f.complete();expect(a.currentTitle()).toBe('无尽的另一面');
 });
 it('restores position after hiding and invalidates a late decode in the background',()=>{
  const f=fixture();const a=new WxAudioPlayer(false,true);
  a.unlock();f.complete();Object.defineProperty(f.ctx,'currentTime',{value:22.25,writable:true});
  a.setPaused(true);expect(a.musicState()).toBe('paused');a.setPaused(false);
  f.complete();expect(f.sources.at(-1)!.start).toHaveBeenLastCalledWith(0,12.25);
  a.setScore('03');a.setMuted(true);f.complete();
  expect(f.loaded).not.toContain('03');expect(a.musicState()).toBe('muted');
  a.setMuted(false);f.complete();expect(a.currentTitle()).toBe('纸灯浮流');
 });
 it('plays the identical scene recording using InnerAudio if decoding fails',()=>{
  const f=fixture();const a=new WxAudioPlayer(false,true);
  a.setScore('08');a.unlock();f.request.shift()!.fail();
  expect(f.players[0]!.src).toBe(scorePath('08'));expect(a.musicState()).toBe('playing');
  expect(f.sources).toHaveLength(0);
  vi.advanceTimersByTime(500);expect(f.players[0]!.volume).toBeCloseTo(.34);
  a.playUiClick();expect(f.sources.some(s=>!s.loop)).toBe(true);
  a.setBgmMuted(true);expect(f.players[0]!.volume).toBe(0);expect(f.players[0]!.destroy).toHaveBeenCalledTimes(1);
 });
 it('uses one native track at a time, with a serialized fade and rapid route cancellation',()=>{
  const f=fixture(false,false,true),a=new WxAudioPlayer(false,true);
  a.unlock();vi.advanceTimersByTime(500);
  a.setScore('04');vi.advanceTimersByTime(80);expect(f.players).toHaveLength(1);
  a.setScore('01');vi.advanceTimersByTime(400);expect(f.players).toHaveLength(1);expect(f.players[0]!.volume).toBeCloseTo(.34);
  a.setScore('10');vi.advanceTimersByTime(550);
  expect(f.players[0]!.destroy).toHaveBeenCalledTimes(1);expect(f.players[0]!.paused).toBe(true);
  expect(f.players[1]!.src).toBe(scorePath('10'));expect(f.players[1]!.volume).toBeCloseTo(.34);
 });
 it('does not report already stopped native audio after an error',()=>{
  const f=fixture(false,false,true),a=new WxAudioPlayer(false,true);
  a.unlock();f.players[0]!.events.error();
  expect(a.musicState()).toBe('unavailable');
  a.unlock();expect(f.players).toHaveLength(2);expect(a.musicState()).toBe('playing');
 });
 it('does not re-send a timed-out file result or throw on hosts with no device',()=>{
  const f=fixture(true,true,false);const a=new WxAudioPlayer(false,true);
  a.unlock();vi.advanceTimersByTime(3000);expect(a.musicState()).toBe('unavailable');
  f.complete();expect(f.sources).toHaveLength(0);expect(f.loaded).toHaveLength(0);
  a.handleEvent(hits);expect(f.sources.some(s=>s.loop)).toBe(false);
 });
});
