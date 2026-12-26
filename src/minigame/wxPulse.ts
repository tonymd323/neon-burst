import type { GameSnapshot } from '../game/types';
import type { ScoreCue } from './wxScore';

// [BPM, quarter notes per bar, bars, tonal centre (MIDI)].
// Validate this small runtime table against the mastering manifest in tests.
// The notes and the audio clock are independent of frame rate and gameplay RNG.
export const SCORE_GRID: Record<ScoreCue, readonly [number, number, number, number]> = {
  '01':[110,4,24,54], '02':[72,4,16,50], '03':[82,3,24,57], '04':[80,4,16,53],
  '05':[128,4,24,55], '06':[118,4,24,56], '07':[111,4,24,48], '08':[108,3.5,28,50],
  '09':[124,4,24,52], '10':[100,4,24,47], '11':[120,4,16,51], '12':[125,4,12,49],
  '13':[90,3,12,56],
};

export function loopSeconds(id:ScoreCue) {
  const [bpm,meter,bars]=SCORE_GRID[id];
  return 60*meter*bars/bpm;
}

export type PulseKind='drums'|'spark';
type Combat=Pick<GameSnapshot,'phase'|'mode'|'overdriveBoost'|'overdriveArmed'|'overdrivePending'|
  'bossName'|'dangerWarning'|'combo'|'finishingVolley'>;

/** Discrete thresholds avoid automating a gain on every frame of a long chain. */
export function combatEnergy(s:Combat) {
  const firing=s.phase==='FIRING';
  if(!firing&&s.phase!=='AIMING')return 0;
  if(s.finishingVolley)return 0;
  if(s.overdriveArmed||s.overdrivePending||s.overdriveBoost)return s.mode==='zen' ? .62 : 1;
  if(s.mode==='zen')return firing&&s.combo>=8 ? .28 : 0;
  if(!firing)return (s.bossName||s.dangerWarning) ? .19 : 0;
  return s.combo>=22 ? .94 : s.combo>=10 ? .75 : s.bossName ? .58 : .43;
}

// Mono, one bar per voice. The second voice only enters at a long chain
// or overdrive. Neither part borrows PCM from the scene recording.
const TAU=2*Math.PI;
export function writePulse(data:Float32Array,id:ScoreCue,kind:PulseKind){
  const [bpm,meter,,root]=SCORE_GRID[id], beat=60/bpm;
  const rate=data.length/(beat*meter);
  const soft=id==='02'||id==='03'||id==='04';
  const place=(q:number,seconds:number,amplitude:number,sample:(t:number)=>number)=>{
    const from=Math.round(q*beat*rate), len=Math.round(seconds*rate);
    for(let i=0;i<len;i++){
      const t=i/rate;
      const e=Math.min(1,t/.004,(len-1-i)/(rate*.022));
      const index=(from+i)%data.length;
      data[index]=data[index]!+amplitude*sample(t)*e;
    }
  };
  if(kind==='drums'){
    const hits=meter===3?[0,1.5]:meter===3.5?[0,1,2,2.75]:id==='12'?[0,.75,1.5,3]:
      id==='07'||id==='10'?[0,1+1/3,2+2/3]:[0,1.5,2.75];
    hits.forEach((q,i)=>{
      const pitch=(soft?110:79)+(i%2)*21;
      place(q,.225,i===0 ? .78 : .51,t=>Math.sin(TAU*(pitch*t+.94*(1-Math.exp(-38*t))))*Math.exp(-16*t));
    });
    // A dry struck rim and a quiet, filtered sand-like backbeat.
    for(let q=.5;q<meter;q+=1){
      let seed=173+Math.round(q*23),last=0;
      place(q,.09,soft ? .11 : .24,t=>{
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const v=seed/2147483648-1, hi=(v-last)*.5;last=v;
        return (hi+.4*Math.sin(TAU*826*t))*Math.exp(-36*t);
      });
    }
  }else{
    // An airy, syncopated open fifth over the scene's tonal centre.
    const steps=meter===3?[.33,1.66,2.33]:meter===3.5?[.25,1.5,2.5,3.25]:
      id==='12'?[.5,1.25,2,2.75,3.5]:[.25,1.25,2.5,3.75];
    steps.forEach((q,i)=>{
      const pitch=root+[12,19,24,19,12][i]!, hz=440*2**((pitch-69)/12);
      place(q,Math.min(.32,beat*.52),i%2 ? .46 : .62,t=>{
        const p=TAU*hz*t;
        return (Math.sin(p+.46*Math.exp(-19*t)*Math.sin(2*p))+.14*Math.sin(2.005*p))*Math.exp(-10*t);
      });
    });
  }
}

/** A decoder may round or pad its last AAC packet. Smooth only a two-ms
 * edge at the musical wrap, using the same value at both sides. */
export function joinLoop(buffer:AudioBuffer,duration:number){
  if(!buffer.getChannelData)return;
  const end=Math.min(buffer.length,Math.round(duration*buffer.sampleRate))-1;
  const width=Math.min(Math.floor(end/2),Math.round(.002*buffer.sampleRate));
  if(width<2)return;
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch), delta=(data[end]!-data[0]!)*.5;
    for(let i=0;i<width;i++){
      const d=delta*(1-i/(width-1))**2;
      data[i]=data[i]!+d;data[end-i]=data[end-i]!-d;
    }
  }
}
