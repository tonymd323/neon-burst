import type {GameSnapshot} from '../game/types';
import {SIEGE_EDITION} from '../game/protocolSiege';
import {joinLoop,loopSeconds,SCORE_GRID,writePulse,type PulseKind} from './wxPulse';
import {getWx, readPackagedScore, type WxInnerAudioContext} from './wxShim';

export const ORIGINAL_SCORE = {
 '01':'霓虹余光', '02':'墨落玻璃', '03':'纸灯浮流', '04':'雨后蓝线',
 '05':'泼彩上场', '06':'连锁引擎', '07':'无尽的另一面', '08':'逆向钥匙',
 '09':'契约越界', '10':'反击临界', '11':'天际弹道', '12':'裂隙鼓阵', '13':'星屑回信',
} as const;
export type ScoreCue=keyof typeof ORIGINAL_SCORE;
export const scorePath=(id:ScoreCue)=>'assets/audio/nb-'+id+'.m4a';
export const scoreForPractice=(mode:string|null|undefined):ScoreCue=>
 mode==='zen'?'02':mode==='crisis'||mode==='encore'?'05':'01';

export function scoreForGame(s:Pick<GameSnapshot,'mode'|'phase'|'wave'|'protocol'|'endlessAbyss'|'bossName'>,parked:boolean,workshop=false):ScoreCue{
 if(parked||s.phase==='MENU')return workshop?'01':'11';
 if(s.phase==='GAME_OVER'||s.phase==='VICTORY_PROMPT')return '13';
 if(s.protocol){
  if(s.bossName||s.wave%5===0||s.wave>=15)return '10';
  // A crowded board may have no valid relay. Stay on the same scene even
  // when the engine omits that wave's optional link plan.
  if(s.wave>=3&&s.protocol.config?.edition===SIEGE_EDITION)return '12';
  return s.wave>=6?'09':'08';
 }
 if(s.mode==='zen')return s.wave>=8?'04':s.wave>=4?'03':'02';
 if(s.bossName&&!s.endlessAbyss)return '12';
 return s.wave>=10||s.endlessAbyss?'07':s.wave>=4?'06':'05';
}

type Voice={source:AudioBufferSourceNode;gain:GainNode};
type Node=Voice&{
 id:ScoreCue;ctx:AudioContext;started:number;offset:number;duration:number;
 parts:Partial<Record<PulseKind,Voice|null>>;
};
type Player={id:ScoreCue;device:WxInnerAudioContext;starts:number;active:boolean;retried:boolean};
type Flight={ctx:AudioContext;id:ScoreCue;timer:ReturnType<typeof setTimeout>;generation:number};
type WebPort={ctx:AudioContext;bus:GainNode};
type AlbumState='idle'|'starting'|'playing'|'blocked'|'unavailable';

const FADE=.55, INNER_VOLUME=.34;
const clearVoice=(n:Voice)=>{
 try{n.source.onended=null;n.source.stop();}catch{/* suspended or played */}
 try{n.source.disconnect?.();n.gain.disconnect?.();}catch{/* older audio shim */}
};
function clearParts(n:Node){
 for(const layer of Object.values(n.parts))if(layer)clearVoice(layer);
 n.parts={};
}
function clearNode(n:Node){clearParts(n);clearVoice(n);}
function scheduleGain(g:AudioParam,value:number,at:number){
 g.cancelScheduledValues?.(at);
 if(g.setValueAtTime)g.setValueAtTime(value,at);else g.value=value;
}
function usableRamp(g:AudioParam){return typeof g.linearRampToValueAtTime==='function';}

// One bar, phase-locked to the current score. The same gain envelope owns the
// scene and both optional parts, including when a crossfade gets interrupted.
function startPart(n:Node,kind:PulseKind):Voice|null {
 const ctx=n.ctx, period=n.duration/SCORE_GRID[n.id][2];
 let part:Voice|undefined;
 try{
  const rate=16000, frames=Math.round(period*rate);
  const buffer=ctx.createBuffer(1,frames,rate);
  if(buffer.length!==frames||buffer.sampleRate!==rate)return null;
  writePulse(buffer.getChannelData(0),n.id,kind);
  const source=ctx.createBufferSource(),gain=ctx.createGain();
  part={source,gain};
  source.buffer=buffer;source.loop=true;
  const ratio=source.playbackRate?frames/rate/period:1;
  if(source.playbackRate)source.playbackRate.value=ratio;
  source.loopEnd=period*ratio;
  const when=ctx.currentTime+.012;
  const phase=(n.offset+Math.max(0,when-n.started))%period;
  gain.gain.value=0;source.connect(gain);gain.connect(n.gain);
  source.start(when,phase*ratio);
  return part;
 }catch{
  // Some hosts only allow buffers at their hardware rate. Keep the original
  // recording running and remember the unsupported part for this scene.
  if(part)clearVoice(part);
  return null;
 }
}
function mixPart(n:Node,kind:PulseKind,target:number){
 if(target>0 && n.parts[kind]===undefined)n.parts[kind]=startPart(n,kind);
 const layer=n.parts[kind];
 if(!layer)return;
 try{
  const at=n.ctx.currentTime, g=layer.gain.gain;
  if(usableRamp(g)){
   const previous=g.value;
   scheduleGain(g,previous,at);
   g.linearRampToValueAtTime(target,at+(target>previous ? .115 : .32));
  }else g.value=target;
 }catch{clearVoice(layer);n.parts[kind]=null;}
}

/** One current player and one optional, bounded retiring WebAudio node.
 * The user-gesture and master preferences stay in WxAudioPlayer.
 * Only packaged, enumerated cues are read. No network, gameplay RNG, or storage.
 */
export class WxOriginalScore {
 private want:ScoreCue='01';
 private enabled=false;
 private generation=0;
 private port:WebPort|null=null;
 private loading:Flight|null=null;
 private current:Node|null=null;
 private retiring:Node|null=null;
 private retirement:ReturnType<typeof setTimeout>|null=null;
 private native:Player|null=null;
 private nativeRamp:ReturnType<typeof setTimeout>|null=null;
 private nativeFailure=false;
 private nativeLeaving:Player|null=null;
 private failedWeb=new Set<ScoreCue>();
 private resume:{id:ScoreCue;t:number}|null=null;
 private startAt=-Infinity;
 private energy=0;
 private compact=false;

 setEnergy(energy:number){
  if(this.compact||energy===this.energy)return;
  this.energy=energy;
  if(this.current?.id===this.want)this.mix(this.current);
 }
 relieveMemory(){
  this.compact=true;this.energy=0;
  if(this.current)clearParts(this.current);
  this.clearRetiring();
  // A read or host decode may already be in flight. Detach its callback so
  // it cannot replace the lightweight player after the warning.
  if(this.loading&&getWx()?.createInnerAudioContext){
   clearTimeout(this.loading.timer);
   this.loading=null;
   this.advance();
  }
 }
 private mix(n:Node){
  if(this.compact||n.id==='01'||n.id==='11'||n.id==='13')return;
  mixPart(n,'drums',this.energy*.28);
  mixPart(n,'spark',Math.max(0,this.energy-.58)*.39);
 }

 setCue(id:ScoreCue){
  if(id===this.want)return;
  this.want=id; this.resume=null; this.nativeFailure=false; this.startAt=Date.now();
  if(this.enabled)this.advance();
 }
 get cue(){return this.current?.id??(this.native?.active?this.native.id:null);}
 get title(){const c=this.cue;return c?ORIGINAL_SCORE[c]:null;}
 get state():AlbumState{
  if(!this.enabled)return 'idle';
  const native=this.native;
  if(this.current&&(!this.current.ctx.state||this.current.ctx.state==='running')||native?.active&&native.device.paused!==true)return 'playing';
  if(this.loading||native&&Date.now()-native.starts<1400)return 'starting';
  return this.nativeFailure?'unavailable':Date.now()-this.startAt<1400?'starting':'blocked';
 }
 start(ctx:AudioContext|null,bus:GainNode|null){
  const newPort=ctx&&bus?{ctx,bus}:null;
  if(!this.enabled){this.enabled=true;this.startAt=Date.now();this.nativeFailure=false;}
  // A restored audio context is not interchangeable with decoded buffers.
  if(this.port?.ctx!==newPort?.ctx){
   if(this.current){clearNode(this.current);this.current=null;}
   this.clearRetiring();
   this.generation++;
   this.failedWeb.clear();this.nativeFailure=false;
  }
  this.port=newPort;
  this.advance();
 }
 stop(){
  this.enabled=false; this.generation++;
  if(this.current){
   const n=this.current;
   if(n.id===this.want)this.resume={id:n.id,t:(n.offset+Math.max(0,n.ctx.currentTime-n.started))%n.duration};
   clearNode(n);this.current=null;
  }else if(this.native?.id===this.want){
   const t=this.native.device.currentTime;
   if(typeof t==='number'&&Number.isFinite(t)&&t>=0)this.resume={id:this.want,t};
  }
  this.clearRetiring();this.clearNative();
 }
 private clearRetiring(){
  if(this.retirement!==null){clearTimeout(this.retirement);this.retirement=null;}
  if(this.retiring){clearNode(this.retiring);this.retiring=null;}
 }
 private clearNative(){
  if(this.nativeRamp!==null){clearTimeout(this.nativeRamp);this.nativeRamp=null;}
  const p=this.native?.device;this.native=null;this.nativeLeaving=null;
  if(!p)return;
  try{p.volume=0;}catch{/* volume is optional on very old hosts */}
  try{p.pause();}catch{/* already stopped */}
  try{p.stop?.();}catch{/* already stopped */}
  try{p.destroy?.();}catch{/* older host */}
 }
 private advance(){
  if(!this.enabled)return;
  const p=this.port, id=this.want;
  if(this.current?.id===id||this.native?.id===id&&this.native.active)return;
  if(!p?.ctx.decodeAudioData||this.failedWeb.has(id)||this.compact&&getWx()?.createInnerAudioContext){
   this.startNative(id);return;
  }
  if(p.ctx.state&&p.ctx.state!=='running')return;
  // Never decode multiple large buffers in parallel on a memory-limited phone.
  // New requests supersede the prior, even if it is still reading from disk.
  if(this.loading)return;
  const gen=this.generation;
  const work:Flight={ctx:p.ctx,id,generation:gen,timer:setTimeout(()=>finish(null),2500)};
  this.loading=work;
  const finish=(decoded:AudioBuffer|null)=>{
   if(this.loading!==work)return;
   this.loading=null;clearTimeout(work.timer);
   if(this.enabled&&this.port?.ctx===p.ctx&&this.want===id&&this.generation===gen){
    if(decoded&&decoded.length>0&&Number.isFinite(decoded.duration)&&decoded.duration>10){
     try{this.attachWeb(p,id,decoded);return;}catch{/* Fall back to the same packaged recording. */}
    }
    this.failedWeb.add(id);
   }
   this.advance();
  };
  readPackagedScore(id,bytes=>{
   if(this.loading!==work)return;
   if(!this.enabled||this.want!==id||this.generation!==gen||this.port?.ctx!==p.ctx){finish(null);return;}
   try{
    // wx base releases have implemented callback and promise styles. A host
    // may invoke both; the Flight identity makes completion strictly once.
    const done=p.ctx.decodeAudioData(bytes,b=>finish(b),()=>finish(null));
    if(done?.then) void done.then(b=>finish(b),()=>finish(null));
   }catch{finish(null);}
  },()=>finish(null));
 }
 private attachWeb(port:WebPort,id:ScoreCue,buffer:AudioBuffer){
  const {ctx,bus}=port, at=ctx.currentTime??0;
  this.clearNative();this.clearRetiring();
  const old=this.current;
  const s=ctx.createBufferSource(), g=ctx.createGain();
  const blend=!old||usableRamp(old.gain.gain)&&usableRamp(g.gain);
  const loop=Math.min(buffer.duration,loopSeconds(id));
  try{joinLoop(buffer,loop);}catch{/* read-only PCM still has the authored circular tail */}
  const n:Node={id,ctx,source:s,gain:g,started:at,parts:{},
    offset:this.resume?.id===id?this.resume.t%loop:0,duration:loop};
  s.buffer=buffer;s.loop=true;
  try{s.loopEnd=loop;}catch{/* older host uses the recorded local asset duration */}

  const ramp=usableRamp(g.gain);
  scheduleGain(g.gain,ramp?0:1,at);
  if(ramp)g.gain.linearRampToValueAtTime(1,at+(old&&blend?FADE:.22));
  s.connect(g);g.connect(bus);
  s.onended=()=>{
   clearParts(n);
   if(this.current===n)this.current=null;
   if(this.retiring===n)this.retiring=null;
   try{s.disconnect?.();g.disconnect?.();}catch{/* old host */}
  };
  // Start the incoming node before stopping the old player; failure never
  // strands a still-useful track or leaves an unaudited gain connection.
  try{s.start(0,n.offset);}catch(err){clearNode(n);throw err;}
  this.current=n;this.resume=null;this.nativeFailure=false;this.mix(n);
  if(old){
   if(blend&&usableRamp(old.gain.gain)){
    scheduleGain(old.gain.gain,old.gain.gain.value,at);
    old.gain.gain.linearRampToValueAtTime(0,at+FADE);
    this.retiring=old;
    try{old.source.stop(at+FADE+.025);}catch{/* fallback timer clears it */}
    this.retirement=setTimeout(()=>{if(this.retiring===old)this.clearRetiring();},(FADE+.075)*1000);
   }else clearNode(old);
  }
 }
 private startNative(id:ScoreCue){
  if(this.native?.id===id&&Date.now()-this.native.starts<1400)return;
  const old=this.native;
  if(old?.id===id&&old.active&&!old.device.paused)return;
  if(this.nativeFailure&&old?.id===id&&Date.now()-old.starts<4000)return;
  // Serial fade between native clips. No cross-mix or doubled gain when the
  // client only has InnerAudio; cover a pending change if a third cue arrives.
  if(old&&old.id!==id&&old.active){
   if(this.nativeLeaving===old)return;
   this.nativeLeaving=old;
   if(this.nativeRamp!==null)clearTimeout(this.nativeRamp);
   const vol=old.device.volume||0,start=Date.now();
   const lower=()=>{
    if(!this.enabled||this.native!==old||this.nativeLeaving!==old)return;
    // A rapid return to the original cue cancels the pending swap.
    if(this.want===old.id){
     try{old.device.volume=INNER_VOLUME;}catch{/* read only */}
     this.nativeLeaving=null;return;
    }
    const progress=Math.min(1,(Date.now()-start)/165);
    try{old.device.volume=vol*(1-progress);}catch{/* read only */}
    if(progress<1){this.nativeRamp=setTimeout(lower,22);return;}
    this.clearNative();this.advance();
   };lower();return;
  }
  this.clearNative();
  if(this.current){clearNode(this.current);this.current=null;}
  this.clearRetiring();
  const wx=getWx(), make=wx?.createInnerAudioContext;
  if(!make){this.nativeFailure=true;return;}
  let device:WxInnerAudioContext;
  try{device=make();}catch{this.nativeFailure=true;return;}
  if(!device){this.nativeFailure=true;return;}
  const p:Player={id,device,starts:Date.now(),active:false,retried:false};
  this.native=p;this.nativeFailure=false;
  const live=()=>this.enabled&&this.want===id&&this.native===p;
  try{
   device.autoplay=false;device.loop=true;device.obeyMuteSwitch=false;device.volume=0;
   const began=()=>{
    if(!live())return;
    p.active=true;this.nativeFailure=false;
    const start=Date.now();
    if(this.nativeRamp!==null)clearTimeout(this.nativeRamp);
    const grow=()=>{if(!live()||!p.active)return;
     const q=Math.min(1,(Date.now()-start)/240);
     try{device.volume=INNER_VOLUME*q;}catch{/* old host */}
     if(q<1)this.nativeRamp=setTimeout(grow,24);
    }; grow();
   };
   const stopped=()=>{if(live())p.active=false;};
   device.onPlay?.(began);device.onPause?.(stopped);device.onStop?.(stopped);
   device.onError?.(()=>{if(live()){p.active=false;this.nativeFailure=true;p.starts=-Infinity;}});
   device.onCanplay?.(()=>{
    if(!live()||p.retried)return;
    const resume=this.resume;
    if(resume?.id===id){try{device.seek(resume.t);}catch{/* host not seekable */}this.resume=null;}
    p.retried=true;
    if(!p.active&&device.paused!==false){try{device.play();}catch{/* one retry only */}}
   });
   device.src=scorePath(id);
   device.play();
   if(!device.onPlay&&device.paused===false)began();
  }catch{if(live()){this.nativeFailure=true;p.starts=-Infinity;}}
 }
}
