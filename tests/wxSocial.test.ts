import {afterEach,describe,expect,it,vi} from 'vitest';
import {WxSocial,type WxSocialHost} from '../src/minigame/wxSocial';
import * as policy from '../src/minigame/cohesionPolicy';
import {compareFriendRows,existingFriendValue,friendKey,readFriendRow,sealFriendRow} from '../src/minigame/wxFriendRankData';

const synthetic=(overrides:Partial<WxSocialHost>={})=>{
 const canvas={width:0,height:0} as HTMLCanvasElement, post=vi.fn();
 const host:WxSocialHost={
  checkSession:({success})=>success(null),
  login:({success})=>success(null),
  getPrivacySetting:({success})=>success({needAuthorization:false}),
  getSetting:({success})=>success({authSetting:{'scope.WxFriendInteraction':true}}),
  authorize:({success})=>success(),
  getOpenDataContext:()=>({canvas,postMessage:post}),
  ...overrides,
 };
 return {social:new WxSocial(host),post,host,canvas};
};
const size={width:553,height:521};
afterEach(()=>vi.useRealTimers());
describe('WeChat hosted mini-game session and isolated transport',()=>{
 it('only rechecks a previously verified session on return, never renews or opens the board',async()=>{
  const login=vi.fn(),authorize=vi.fn(),getOpenDataContext=vi.fn(),getSetting=vi.fn();
  const check=vi.fn<NonNullable<WxSocialHost['checkSession']>>()
   .mockImplementationOnce(({success})=>success(null))
   .mockImplementationOnce(({success})=>success(null))
   .mockImplementationOnce(({fail})=>fail({errMsg:'expired'}));
  const {social}=synthetic({checkSession:check,login,authorize,getOpenDataContext,getSetting});
  social.hide();
  expect(await social.resume()).toBe(false);
  expect(check).not.toHaveBeenCalled();
  expect(await social.login()).toBe(true);
  social.hide();
  expect(social.view.session).toBe('guest');
  const returning=social.resume();
  expect(social.view.session).toBe('checking');
  expect(await returning).toBe(true);
  expect(social.view.session).toBe('ready');
  social.hide();
  expect(await social.resume()).toBe(false);
  expect(social.view.session).toBe('unverified');
  social.hide();await social.resume();
  expect(check).toHaveBeenCalledTimes(3);
  for(const f of [login,authorize,getOpenDataContext,getSetting])expect(f).not.toHaveBeenCalled();
 });
 it('discards a superseded foreground check, coalesces callers and defers checks in a private trial',async()=>{
  const isolated=vi.spyOn(policy,'privateSampleActive').mockReturnValue(false);
  try{
   let done!:()=>void;
   const check=vi.fn<NonNullable<WxSocialHost['checkSession']>>()
    .mockImplementationOnce(({success})=>success(null))
    .mockImplementationOnce(({success})=>{done=()=>success(null);})
    .mockImplementationOnce(({success})=>success(null));
   const {social,post}=synthetic({checkSession:check});
   expect(await social.login()).toBe(true);
   social.hide();
   const a=social.resume(),b=social.resume();
   expect(check).toHaveBeenCalledTimes(2);
   social.hide();done();
   expect(await Promise.all([a,b])).toEqual([false,false]);
   expect(social.view.session).toBe('guest');
   isolated.mockReturnValue(true);
   expect(await social.resume()).toBe(false);
   expect(check).toHaveBeenCalledTimes(2);
   isolated.mockReturnValue(false);
   expect(await social.resume()).toBe(true);
   expect(check).toHaveBeenCalledTimes(3);
   expect(social.view.session).toBe('ready');
   expect(post).not.toHaveBeenCalled();
  }finally{isolated.mockRestore();}
 });
 it('re-enables the lobby action when a session check completes inside private practice',async()=>{
  const isolated=vi.spyOn(policy,'privateSampleActive').mockReturnValue(false);
  try{
   const {social,post}=synthetic();
   const attempt=social.login();
   expect(social.view.session).toBe('checking');
   isolated.mockReturnValue(true);
   expect(await attempt).toBe(false);
   expect(social.view.session).toBe('guest');
   expect(await social.login()).toBe(false);
   isolated.mockReturnValue(false);
   expect(await social.login()).toBe(true);
   expect(social.view.session).toBe('ready');
   expect(post).not.toHaveBeenCalled();
  }finally{isolated.mockRestore();}
 });
 it('is unavailable without a native host rather than authenticating in an offline preview',async()=>{
  const s=new WxSocial(null);
  expect(s.view).toMatchObject({session:'unavailable',available:false,login:false});
  expect(await s.login()).toBe(false);
  await s.display('zen',size);expect(s.canvas).toBeNull();
 });
 it('responds only on an explicit session action; discards credentials and requires the second host check',async()=>{
  const token=new Proxy({}, {get(){throw Error('must never access the login callback payload');}});
  const check=vi.fn<NonNullable<WxSocialHost['checkSession']>>()
   .mockImplementationOnce(({fail})=>fail({errMsg:'expired'}))
   .mockImplementationOnce(({success})=>success(null));
  const login=vi.fn<NonNullable<WxSocialHost['login']>>(({success})=>success(token));
  const {social,post}=synthetic({checkSession:check,login});
  expect(check).not.toHaveBeenCalled();expect(login).not.toHaveBeenCalled();
  expect(await social.login()).toBe(true);
  expect(social.view.session).toBe('ready');
  expect(check).toHaveBeenCalledTimes(2);expect(login).toHaveBeenCalledTimes(1);expect(post).not.toHaveBeenCalled();
 });
 it('does not show connected when login succeeded but the platform session cannot be verified',async()=>{
  const check=vi.fn<NonNullable<WxSocialHost['checkSession']>>(({fail})=>fail());
  const auth=vi.fn();const {social,post}=synthetic({checkSession:check,authorize:auth});
  expect(await social.login()).toBe(false);
  expect(social.view.session).toBe('unverified');
  await social.display('protocol',size);
  expect(auth).not.toHaveBeenCalled();expect(post).not.toHaveBeenCalled();
  expect(social.view.friends).toBe('retry');expect(social.canvas).toBeNull();
 });
 it('uses a host-confirmed session without logging in again or asking for profile info',async()=>{
  const login=vi.fn();const auth=vi.fn();const {social,post,canvas}=synthetic({login,authorize:auth});
  await social.display('zen',size);
  expect(login).not.toHaveBeenCalled();expect(auth).not.toHaveBeenCalled();
  expect(social.canvas).toBe(canvas);expect(canvas).toEqual(size);
  expect(post).toHaveBeenCalledOnce();expect(post).toHaveBeenCalledWith({type:'nb_friends_v2',op:'read',mode:'zen',...size});
 });
 it('orders platform privacy and friend scope; applies no extra permissions',async()=>{
  const seq:string[]=[];
  const {social,post}=synthetic({
    getPrivacySetting:({success})=>{seq.push('privacy');success({needAuthorization:true});},
    requirePrivacyAuthorize:({success})=>{seq.push('dialog');success(null);},
    getSetting:({success})=>{seq.push('settings');success({authSetting:{}});},
    authorize:({scope,success})=>{seq.push(scope);success();},
  });
  await social.display('roguelite',size);
  expect(seq).toEqual(['privacy','dialog','settings','scope.WxFriendInteraction']);
  expect(post).toHaveBeenCalledWith({type:'nb_friends_v2',op:'read',mode:'roguelite',...size});
 });
 it('handles a declined privacy dialog and missing platform declaration without requesting data',async()=>{
  for(const [err,expected] of [[{errMsg:'user disagree'},'privacy-declined'],[{errno:112},'privacy-config']] as const){
   const auth=vi.fn(),get=vi.fn();
   const {social,post}=synthetic({authorize:auth,getSetting:get,
    getPrivacySetting:({success})=>success({needAuthorization:true}),
    requirePrivacyAuthorize:({fail})=>fail(err)});
   await social.display('zen',size);
   expect(social.view.friends).toBe(expected);expect(social.canvas).toBeNull();
   expect(auth).not.toHaveBeenCalled();expect(get).not.toHaveBeenCalled();expect(post).not.toHaveBeenCalled();
  }
 });
 it('only launches settings on a new explicit tap; settings returning never starts a read on its own',async()=>{
  let granted=false;
  const open=vi.fn<NonNullable<WxSocialHost['openSetting']>>(({success})=>{granted=true;success({authSetting:{'scope.WxFriendInteraction':true}});});
  const {social,post}=synthetic({getSetting:({success})=>success({authSetting:{'scope.WxFriendInteraction':granted}}),openSetting:open});
  await social.display('zen',size);
  expect(social.view.friends).toBe('denied');expect(open).not.toHaveBeenCalled();expect(post).not.toHaveBeenCalled();
  await social.settings();expect(open).toHaveBeenCalledOnce();expect(post).not.toHaveBeenCalled();
  await social.display('zen',size);expect(post).toHaveBeenCalledOnce();
 });
 it('never sends data after leaving the leaderboard during a delayed permission response',async()=>{
  let allow!:()=>void;
  const {social,post}=synthetic({getSetting:({success})=>success({authSetting:{}}),
    authorize:({success})=>{allow=success;}});
  const load=social.display('protocol',size);
  for(let i=0;i<16&&!allow;i++)await Promise.resolve();
  expect(allow).toBeTypeOf('function');
  social.clear();allow();await load;
  expect(post).not.toHaveBeenCalled();expect(social.view.friends).toBe('idle');expect(social.canvas).toBeNull();
 });
 it('clears older shared pixels on tab change/hide and sends a sync packet only when an explicit score is given',async()=>{
  const {social,post}=synthetic();
  await social.display('zen',size);
  const entry=sealFriendRow('protocol',{score:0,wave:15,health:2,turns:19,points:600},123000)!;
  await social.display('protocol',size,entry);
  expect(post.mock.calls.map(([msg])=>msg.op)).toEqual(['read','clear','sync']);
  expect(post).toHaveBeenLastCalledWith({type:'nb_friends_v2',op:'sync',mode:'protocol',...size,entry});
  social.hide();expect(social.view.session).toBe('guest');expect(social.canvas).toBeNull();
  expect(post).toHaveBeenLastCalledWith({type:'nb_friends_v2',op:'clear'});
 });
 it('moves to a retry state on a native check timeout and does not renew blindly',async()=>{
  vi.useFakeTimers();
  const login=vi.fn(),check=vi.fn();
  const {social}=synthetic({login,checkSession:check});
  const answer=social.login();expect(social.view.session).toBe('checking');
  await vi.advanceTimersByTimeAsync(6800);expect(await answer).toBe(false);
  expect(login).not.toHaveBeenCalled();expect(social.view.session).toBe('unverified');
 });
 it('recognizes native absence of the share canvas without reporting a board read',async()=>{
   const {social,post}=synthetic({getOpenDataContext:()=>{throw new Error('unsupported')}});
   await social.display('zen',{width:30,height:2900});
   expect(post).not.toHaveBeenCalled();expect(social.view.friends).toBe('unsupported');
 });
});
describe('legacy WeChat key and scoring contract',()=>{
 it('keeps all three historic keys and accepts the score-alone v1 format',()=>{
  expect(['zen','roguelite','protocol'].map(m=>friendKey(m as 'zen'))).toEqual(['nb_best_zen','nb_best_roguelite','nb_best_protocol']);
  expect(readFriendRow('zen','{"score":25,"wave":4}')).toEqual({score:25,wave:4});
  expect(readFriendRow('roguelite','{"wxgame":{"score":42},"wave":20}')).toEqual({score:42,wave:20});
  expect(readFriendRow('zen','{"score":25,"wave":4,"assisted":true}')).toBeNull();
  expect(readFriendRow('zen','{"score":25,"wave":4,"practice":true}')).toBeNull();
  expect(readFriendRow('zen','{"score":9007199254740992}')).toBeNull();
 });
 it('keeps 0-heat wins and original four-key tie order',()=>{
  const initial={score:0,wave:15,health:1,turns:4,points:100};
  const data=sealFriendRow('protocol',initial,123000);
  expect(data).toBe('{"wxgame":{"score":0,"update_time":123},"wave":15,"cleared":true,"health":1,"turns":4,"points":100}');
  expect(readFriendRow('protocol',data)).toEqual(initial);
  expect(readFriendRow('protocol',data?.replace('"cleared":true','"cleared":false'))).toBeNull();
  expect(readFriendRow('protocol',data?.replace('"wave":15','"wave":14'))).toBeNull();
  expect(compareFriendRows('protocol',{...initial,score:1},initial)).toBeLessThan(0);
  expect(compareFriendRows('protocol',{...initial,health:2},initial)).toBeLessThan(0);
  expect(compareFriendRows('protocol',{...initial,turns:3},initial)).toBeLessThan(0);
  expect(compareFriendRows('protocol',{...initial,points:105},initial)).toBeLessThan(0);
  expect(compareFriendRows('zen',{score:99,wave:44},{score:99,wave:45})).toBeGreaterThan(0);
 });
 it('refuses to treat a malformed or duplicate remote record as missing',()=>{
  expect(existingFriendValue([],friendKey('zen'))).toEqual({state:'missing'});
  expect(existingFriendValue([{key:'nb_best_zen',value:''}],friendKey('zen'))).toEqual({state:'present',value:''});
  expect(existingFriendValue(undefined,friendKey('zen'))).toEqual({state:'invalid'});
  expect(existingFriendValue([{key:'nb_best_zen',value:'x'},{key:'nb_best_zen',value:'y'}],friendKey('zen'))).toEqual({state:'invalid'});
 });
});
