import { afterEach, describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { PREVIEW_KEY, TRIAL_KEY, isOldGameplayKey, previewStore } from '../src/minigame/cohesionPolicy';
import { GuestPress } from '../src/minigame/wxGuestPress';
import { WxMilestones, markForResult } from '../src/minigame/wxMilestones';
import { enablePrivateWxStorage } from '../src/minigame/wxStorage';
import { listWeeklyShotIssues } from '../src/practice/p2/game/weeklyShotRotation';
import { WEEKLY_SHOT_PUZZLES } from '../src/practice/p2/game/weeklyShotPuzzles';
import { readWeeklyShotBest,openWeeklyShotAttempt,recordWeeklyShotResult } from '../src/minigame/wxWeeklyShotStore';

const mk='neon_burst_wx_challenge_marks_v1',rank='neon_burst_wx_local_rank_v1';
const w='nb_private_fixed-step-v2:neon_burst_wx_weekly_shot_best_v1:fixed-step-v2:2026-12-14:clean-hit:v1';
const wx=globalThis as unknown as {wx?:object};
const prior=wx.wx;
afterEach(()=>{if(prior)wx.wx=prior;else delete wx.wx;});
function mock(s:Map<string,unknown>,deny=false){
 wx.wx={getStorageSync:(k:string)=>s.get(k)??'',setStorageSync:(k:string,v:unknown)=>{if(!deny)s.set(k,v);}};
}
describe('cohesion storage and game contracts',()=>{
 it('reads old qualified gameplay keys but never reads account or authorization data',()=>{
  for(const x of ['neon_burst_splat_meta_v1','neon_burst_splat_meta_v1:protocol','neon_burst_s1_best_zen','neon_burst_wx_weekly_v1_3',rank,w])
   expect(isOldGameplayKey(x),x).toBe(true);
  for(const x of ['neon_burst_auth_user','neon_burst_s4_auth_user','neon_burst_wx_profile_v1','neon_burst_splat_meta_v1:other-person',PREVIEW_KEY+rank])
   expect(isOldGameplayKey(x),x).toBe(false);
 });
 it('reads originals once at use, only writes a separate scope; a preview deletion does not unmask old data',()=>{
  const m=new Map([[rank,'SAVED_RANK'],['neon_burst_s1_auth_user','NEVER_READ']]);
  const reads:string[]=[];
  const safe=previewStore(k=>{reads.push(k);return m.get(k);},(k,v)=>m.set(k,v));
  expect(safe.getStorageSync(rank)).toEqual('SAVED_RANK');
  expect(safe.getStorageSync('neon_burst_s1_auth_user')).toEqual('');
  expect(reads).not.toContain('neon_burst_s1_auth_user');
  safe.setStorageSync(rank,'IN_PREVIEW');
  expect(safe.getStorageSync(rank)).toEqual('IN_PREVIEW');
  safe.removeStorageSync(rank);
  expect(safe.getStorageSync(rank)).toEqual('');
  expect(m.get(rank)).toEqual('SAVED_RANK');
  safe.setStorageSync(rank,'');
  expect(safe.getStorageSync(rank)).toEqual('');
 });
 it('isolates trial checkpoint reads, writes and deletes from both other builds', () => {
   const key = 'neon_burst_wx_checkpoint_v1';
   const saves = new Map([[key, 'LIVE'], [PREVIEW_KEY + key, 'PREVIEW']]);
   const trial = previewStore(k => saves.get(k), (k, v) => saves.set(k, v), 'trial');
   expect(trial.getStorageSync(key)).toBe('');
   trial.setStorageSync(key, 'TRIAL');
   expect(saves.get(TRIAL_KEY + key)).toBe('TRIAL');
   expect(trial.getStorageSync(key)).toBe('TRIAL');
   trial.removeStorageSync(key);
   expect(trial.getStorageSync(key)).toBe('');
   expect(saves.get(key)).toBe('LIVE');
   expect(saves.get(PREVIEW_KEY + key)).toBe('PREVIEW');
 });
 it('detects silent native write rejection',()=>{
  const safe=previewStore(k=>k===rank?'OLD':'',()=>{});
  expect(()=>safe.setStorageSync(rank,'new')).toThrow(/save unavailable/);
  expect(()=>safe.removeStorageSync(rank)).toThrow(/save unavailable/);
  expect(safe.getStorageSync(rank)).toBe('OLD');
 });
 it('awards once and remembers a selected display-only badge',()=>{
  const s=new Map<string,unknown>([[rank,'OLD']]);mock(s);
  const a=new WxMilestones();
  expect(a.award('zen')).toBe(true);
  const receipt=s.get(mk);
  expect(a.award('zen')).toBe(true);
  expect(s.get(mk)).toBe(receipt);
  expect(a.setActive('crisis')).toBe(false);
  expect(a.setActive('zen')).toBe(true);
  expect(new WxMilestones().selected?.id).toBe('zen');
  expect(s.get(rank)).toBe('OLD');
 });
 it('does not overwrite invalid, stale, or unwritable collections',()=>{
  const s=new Map<string,unknown>([[mk,'{bad']]);mock(s);
  const protectedSet=new WxMilestones();
  expect(protectedSet.protected).toBe(true);expect(protectedSet.award('zen')).toBe(false);
  expect(s.get(mk)).toBe('{bad');
  s.delete(mk);
  const was=new WxMilestones(),winner=new WxMilestones();
  expect(winner.award('crisis')).toBe(true);
  expect(was.award('protocol')).toBe(false);
  expect(new WxMilestones().count).toBe(1);
  mock(s,true);
  const denied=new WxMilestones();
  expect(denied.award('weekly')).toBe(false);
  expect(denied.count).toBe(1);
 });
 it('treats the six-wave best as a separate local score, not a currency or rank',()=>{
  const s=new Map<string,unknown>([[rank,'KEEP']]);mock(s);
  const m=new WxMilestones();
  m.recordSix(5,100);m.recordSix(4,200);m.recordSix(6,99);m.recordSix(6,95);
  expect(m.best).toEqual({waves:6,score:99});
  expect(new WxMilestones().best).toEqual({waves:6,score:99});
  expect(s.get(rank)).toBe('KEEP');
 });
 it('uses actual original-engine terminal state, not ongoing, assisted or practice results, for normal mode marks',()=>{
  const e=new GameEngine();
  e.startGame('zen');
  const s=e.getSnapshot();
  expect(markForResult(s)).toBeNull();
  const sample={...s,phase:'GAME_OVER' as const,score:10,wave:4};
  expect(markForResult(sample)).toBe('zen');
  expect(markForResult({...sample,wave:3})).toBeNull();
  expect(markForResult({...sample,assisted:true})).toBeNull();
  expect(markForResult({...sample,mode:'roguelite',wave:7})).toBe('crisis');
 });
 it('cancels press on move-away, finger change, or page relayout',()=>{
  const p=new GuestPress();let calls=0,section='A';
  const layer={buttonAt:()=>section,tap:()=>{calls++;return true;}};
  const a={identifier:1,clientX:10,clientY:10};
  p.begin(layer,a);p.move([{...a,clientX:32}]);p.release([a]);expect(calls).toBe(0);
  p.begin(layer,a);p.release([{...a,identifier:2}]);expect(calls).toBe(0);
  p.begin(layer,a);section='B';p.release([a]);expect(calls).toBe(0);
  p.begin(layer,a);p.release([a]);expect(calls).toBe(1);
 });
 it('keeps prior issue identity after weekend and cannot downgrade an old best',()=>{
  enablePrivateWxStorage();
  const at=Date.UTC(2026,11,19,15,59);
  const [issue]=listWeeklyShotIssues(WEEKLY_SHOT_PUZZLES,at);
  const entries=new Map<string,unknown>([[w,'1']]);
  mock(entries);
  expect(readWeeklyShotBest(issue!)).toBe(1);
  const t=openWeeklyShotAttempt(issue!,at),p=issue!.puzzle;
  expect(recordWeeklyShotResult(t,{id:p.id,version:p.version,seed:p.seed,shotLimit:p.shotLimit,shotsUsed:1,targetHp:0,
    outcome:'cleared',failureReason:null},at+86400000)).toEqual('unchanged');
  expect(recordWeeklyShotResult(t,{id:p.id,version:p.version,seed:p.seed,shotLimit:p.shotLimit,shotsUsed:1,targetHp:0,
    outcome:'cleared',failureReason:null},at+86400000)).toEqual('ignored');
 });
});
