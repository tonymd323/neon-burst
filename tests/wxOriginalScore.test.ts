import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import type { GameSnapshot } from '../src/game/types';
import { ORIGINAL_SCORE,WxOriginalScore,scoreForGame,scoreForPractice,scorePath,type ScoreCue } from '../src/minigame/wxScore';
import { combatEnergy, joinLoop, loopSeconds, SCORE_GRID, writePulse } from '../src/minigame/wxPulse';
import { readPackagedScore } from '../src/minigame/wxShim';
import manifest from '../soundtrack/track-manifest.json';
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

describe('Original scene cues',()=>{
 it('uses each packaged recording and preserves practice and endless routing',()=>{
  const snapshot=(mode:GameSnapshot['mode'],wave=1,bossName:string|null=null,reverse=false)=>
   ({mode,wave,bossName,phase:'AIMING',protocol:reverse?{}:null,endlessAbyss:false}) as GameSnapshot;
  const cue=(x:GameSnapshot)=>scoreForGame(x,false);
  expect(new Set([
   scoreForGame(snapshot('zen'),true),scoreForGame(snapshot('zen'),true,true),
   cue(snapshot('roguelite',5,'兽核')),cue({...snapshot('roguelite',2),phase:'GAME_OVER'}),
   cue(snapshot('zen',1)),cue(snapshot('zen',4)),cue(snapshot('zen',8)),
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

describe('Score grid and live supporting parts',()=>{
 it('keeps every scene on the written downbeat even for 7/8 and decoder padding',()=>{
  expect(Object.keys(ORIGINAL_SCORE).sort()).toEqual(manifest.map(t=>t.id));
  for(const t of manifest){
   const id=t.id as ScoreCue;
   expect(ORIGINAL_SCORE[id]).toBe(t.title);
   expect(scorePath(id)).toBe('assets/audio/'+t.game);
   expect(SCORE_GRID[id].slice(0,3)).toEqual([t.bpm,t.barBeats,t.bars]);
   expect(Math.abs(loopSeconds(id)-t.seconds)).toBeLessThan(1/32000);
   expect(t.game_lufs).toBeGreaterThan(-18);expect(t.game_lufs).toBeLessThan(-16);
   expect(t.game_true_peak_dbfs).toBeLessThan(-1);
   if(Number(id)>10)expect(t.decoded_samples).toEqual(Math.round(loopSeconds(id)*32000));
  }
  const f=fixture(),a=new WxAudioPlayer(false,true);
  a.setScore('12');a.unlock();f.complete();
  expect(f.sources[0]).toMatchObject({loop:true,loopEnd:23.04});
 });
 it('leaves no trailing packet and changes only the two-ms edge of each channel',()=>{
  const channels=[1,-1].map(k=>Float32Array.from({length:525},(_,i)=>k*(i-110)/600));
  const before=channels.map(c=>c.slice());
  const buffer={length:525,numberOfChannels:2,sampleRate:32000,getChannelData:(n:number)=>channels[n]} as AudioBuffer;
  joinLoop(buffer,500/32000);
  for(let i=0;i<2;i++){
   expect(channels[i]![0]).toBeCloseTo(channels[i]![499]!,6);
   expect(channels[i]!.slice(64,436)).toEqual(before[i]!.slice(64,436));
   expect(channels[i]!.slice(500)).toEqual(before[i]!.slice(500));
  }
 });
 it('has distinct, bounded, deterministic drums and open fifths without game randomness',()=>{
  const rand=vi.spyOn(Math,'random');
  for(const key of ['02','03','05','08','10','12'] as const){
   const size=Math.round(16000*loopSeconds(key)/SCORE_GRID[key][2]);
   const drum=new Float32Array(size),again=new Float32Array(size),spark=new Float32Array(size);
   writePulse(drum,key,'drums');writePulse(again,key,'drums');writePulse(spark,key,'spark');
   expect(drum.every((n,i)=>n===again[i]&&Math.abs(n)<1)).toBe(true);
   expect(spark.every(n=>Number.isFinite(n)&&Math.abs(n)<1)).toBe(true);
   expect(drum.some(n=>Math.abs(n)>.35)).toBe(true);
   expect(spark.some((n,i)=>Math.abs(n-drum[i]!)>.25&&Math.abs(n)>.3)).toBe(true);
  }
  expect(rand).not.toHaveBeenCalled();
 });
 it('follows the current bar after late entry, can rise and release without restarting a source',()=>{
  const f=fixture(),a=new WxAudioPlayer(false,true);
  a.setScore('05');a.unlock();f.complete();
  Object.defineProperty(f.ctx,'currentTime',{value:15.35,writable:true});
  a.setEnergy(.43);
  expect(f.sources).toHaveLength(2);
  const bar=60*4/128;
  expect(f.sources[1]!.start.mock.calls[0]![0]).toBeCloseTo(15.362);
  expect(f.sources[1]!.start.mock.calls[0]![1]).toBeCloseTo(5.362%bar);
  const rhythm=f.gains.at(-1)!;
  const rms=rhythm.gain.linearRampToValueAtTime;
  for(let i=0;i<120;i++)a.setEnergy(.43);
  expect(rms).toHaveBeenCalledTimes(1);
  a.setEnergy(1);
  expect(f.sources).toHaveLength(3);
  expect(rms.mock.calls.at(-1)?.[0]).toBeCloseTo(.28);
  expect(f.sources[2]!.start.mock.calls[0]![1]).toBeCloseTo(5.362%bar);
  a.setEnergy(0);
  expect(rms.mock.calls.at(-1)?.[0]).toBe(0);
  expect(f.gains.at(-1)!.gain.linearRampToValueAtTime.mock.calls.at(-1)?.[0]).toBe(0);
  a.setEnergy(.94);expect(f.sources).toHaveLength(3);
  a.setScore('13');f.complete();vi.advanceTimersByTime(800);
  expect(f.sources.slice(0,3).every(s=>s.stop.mock.calls.length>0)).toBe(true);
  expect(f.sources).toHaveLength(4);expect(a.currentTitle()).toBe('星屑回信');
 });
 it('rejoins a running score at the same beat after hide, and releases all extra voices on a memory warning',()=>{
  const f=fixture(),a=new WxAudioPlayer(false,true);
  a.setScore('12');a.setEnergy(1);a.unlock();f.complete();
  expect(f.sources).toHaveLength(3);
  Object.defineProperty(f.ctx,'currentTime',{value:18.862,writable:true});
  a.setPaused(true);expect(f.sources.every(s=>s.stop.mock.calls.length)).toBe(true);
  a.setPaused(false);f.complete();
  expect(f.sources[3]!.start.mock.calls[0]![1]).toBeCloseTo(8.862);
  expect(f.sources[4]!.start.mock.calls[0]![1]).toBeCloseTo(8.874%(4*60/125));
  a.relieveMemory();a.setEnergy(0);a.setEnergy(1);
  expect(f.sources.filter(s=>!s.stop.mock.calls.length)).toHaveLength(1);
  a.setScore('13');
  expect(f.request).toHaveLength(0);
  expect(f.players[0]!.src).toBe(scorePath('13'));
  a.setMuted(true);expect(f.players[0]!.destroy).toHaveBeenCalledOnce();
 });
 it('detaches late package reads on memory pressure without reviving a muted track',()=>{
  const f=fixture(),a=new WxAudioPlayer(false,true);
  a.setScore('11');a.unlock();expect(f.request).toHaveLength(1);
  a.relieveMemory();a.relieveMemory();
  expect(f.players).toHaveLength(1);
  expect(f.players[0]!.src).toBe(scorePath('11'));
  a.setMuted(true);f.complete();vi.advanceTimersByTime(4000);
  expect(f.loaded).toHaveLength(0);expect(f.sources).toHaveLength(0);
  expect(a.musicState()).toBe('muted');
  expect(f.players[0]!.destroy).toHaveBeenCalledOnce();
 });
 it('retains the single recording on WebAudio-only devices under pressure',()=>{
  const f=fixture(true,true,false),a=new WxAudioPlayer(false,true);
  a.setScore('12');a.unlock();a.relieveMemory();f.complete();a.setEnergy(1);
  expect(f.sources).toHaveLength(1);
  expect(a.currentTitle()).toBe('裂隙鼓阵');
 });
 it('keeps music playing on hosts without a compatible pulse buffer and avoids repeated retries',()=>{
  const f=fixture(),a=new WxAudioPlayer(false,true);
  a.setScore('06');a.unlock();f.complete();
  const make=vi.spyOn(f.ctx,'createBuffer').mockImplementation(()=>{throw Error('rate');});
  for(let i=0;i<6;i++){a.setEnergy(1);a.setEnergy(0);}
  expect(make).toHaveBeenCalledTimes(2);
  expect(f.sources).toHaveLength(1);expect(a.musicState()).toBe('playing');
  expect(a.currentTitle()).toBe('连锁引擎');
  a.setBgmMuted(true);expect(f.sources[0]!.stop).toHaveBeenCalledOnce();
 });
 it('does not let a title, relative path or unknown number through the read facade',()=>{
  const f=fixture(),fail=vi.fn();
  for(const id of ['14','0','01x','../13','11/../../12','曲名'])readPackagedScore(id,vi.fn(),fail);
  expect(fail).toHaveBeenCalledTimes(6);expect(f.request).toHaveLength(0);
 });
 it('ramps from a quiet aim to volleys and long chains with restrained zen and a distinct siege cue',()=>{
  const s={mode:'roguelite',phase:'AIMING',combo:0,wave:3,protocol:{config:{edition:'siege-v1'}}} as GameSnapshot;
  expect(scoreForGame({...s,wave:2},false)).toBe('08');
  expect(scoreForGame(s,false)).toBe('12');
  expect(scoreForGame({...s,wave:6},false)).toBe('12');
  expect(scoreForGame({...s,wave:5},false)).toBe('10');
  expect(scoreForGame({...s,bossName:'守卫'},false)).toBe('10');
  expect(scoreForGame({...s,phase:'VICTORY_PROMPT'},false)).toBe('13');
  expect(combatEnergy(s)).toBe(0);
  const f={...s,phase:'FIRING' as const};
  const a=combatEnergy(f),b=combatEnergy({...f,combo:12});
  expect(a).toBeGreaterThan(0);expect(b).toBeGreaterThan(a);
  expect(combatEnergy({...f,combo:32})).toBeGreaterThan(b);
  expect(combatEnergy({...f,overdriveBoost:2})).toBe(1);
  expect(combatEnergy({...f,combo:32,mode:'zen'})).toBeLessThan(a);
  expect(combatEnergy({...f,combo:32,finishingVolley:true})).toBe(0);
 });
});
