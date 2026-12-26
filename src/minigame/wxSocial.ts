import { WX_SOCIAL } from '../buildFlags';
import type { FriendMode } from './wxFriendRankData';
import { privateSampleActive } from './cohesionPolicy';

export { WX_SOCIAL };

const scope = 'scope.WxFriendInteraction';
type NativeError = {errMsg?:string; errno?:number};
type Native<T> = (callbacks:{success:(res:T)=>void; fail:(err?:NativeError)=>void})=>void;
type RankSurface = {canvas:HTMLCanvasElement; postMessage:(data:Record<string,string|number>)=>void};
export interface WxSocialHost {
  // Never retain, print, or transfer wx.login's callback payload.
  login?:Native<unknown>;
  checkSession?:Native<unknown>;
  getAccountInfoSync?:()=>{miniProgram?:{appId?:string;envVersion?:string}};
  getPrivacySetting?:Native<{needAuthorization?:boolean}>;
  requirePrivacyAuthorize?:Native<unknown>;
  getSetting?:Native<{authSetting?:Record<string,boolean>}>;
  authorize?:(o:{scope:string;success:()=>void;fail:(err?:NativeError)=>void})=>void;
  openSetting?:Native<{authSetting?:Record<string,boolean>}>;
  getOpenDataContext?:(o?:{sharedCanvasMode:'offscreenCanvas'})=>RankSurface;
}
type Outcome<T>={ok:true; result:T}|{ok:false; reason:'unavailable'|'timeout'|'privacy-config'|'denied'|'failure'};
type Failure=Exclude<Outcome<never>,{ok:true}>['reason'];
export type WxSessionState='unavailable'|'guest'|'checking'|'ready'|'unverified';
export type FriendViewState='idle'|'checking'|'surface'|'denied'|'privacy-config'|'privacy-declined'|'retry'|'unsupported';
export interface SocialView {available:boolean; login:boolean; session:WxSessionState; friends:FriendViewState; settings:boolean}
function classify(e?:NativeError):Failure{
  const msg=String(e?.errMsg??'').toLowerCase();
  if(e?.errno===112||/not declared in.*privacy|privacy.*not declared/.test(msg))return 'privacy-config';
  if(e?.errno===104||/deny|denied|reject|cancel|disagree/.test(msg))return 'denied';
  return 'failure';
}
/** Restrict Wx passthrough to this controller and a bound Mini Game. We do not
 * restore remote APIs in the general COHESION shim or retain the project AppID. */
export function getSocialHost():WxSocialHost|null{
  if(!WX_SOCIAL)return null;
  const raw=(globalThis as {wx?:WxSocialHost}).wx;
  try{
    const p=raw?.getAccountInfoSync?.()?.miniProgram;
    if(!/^wx[0-9a-f]{16}$/i.test(p?.appId??'')||!['develop','trial','release'].includes(p?.envVersion??''))return null;
    // Neither the ordinary browser nor a tourist build implements this.
    return raw??null;
  }catch{return null;}
}
function invoke<T>(host:WxSocialHost,method:Native<T>|undefined,wait=7500,discard=false):Promise<Outcome<T>>{
  if(typeof method!=='function')return Promise.resolve({ok:false,reason:'unavailable'});
  return new Promise(out=>{
    let done=false;
    const finish=(v:Outcome<T>)=>{if(done)return;done=true;clearTimeout(timer);out(v);};
    const timer=setTimeout(()=>finish({ok:false,reason:'timeout'}),wait);
    const success=discard
      ? ()=>finish({ok:true,result:undefined as T}) // No access to credential callback arguments.
      : (result:T)=>finish({ok:true,result});
    try{method.call(host,{success,fail:e=>finish({ok:false,reason:classify(e)})});}
    catch{finish({ok:false,reason:'failure'});}
  });
}

export class WxSocial {
  private surface:RankSurface|null=null;
  private session:WxSessionState='guest';
  private friends:FriendViewState='idle';
  private request=0;
  private sessionAttempt=0;
  private recheckOnShow=false;
  private pendingSession:Promise<boolean>|null=null;
  private viewMode:FriendMode|null=null;
  constructor(private readonly host:WxSocialHost|null=getSocialHost()){}
  get view():SocialView{
    const login=typeof this.host?.login==='function'&&typeof this.host?.checkSession==='function';
    return { login, session:login?this.session:'unavailable', available:
      login&&typeof this.host?.getOpenDataContext==='function'&&
      typeof this.host?.getSetting==='function'&&typeof this.host?.authorize==='function',
      friends:this.friends, settings:typeof this.host?.openSetting==='function' };
  }
  /** Native open data only. The caller can draw the surface but cannot see the
   * underlying identity, rows or cloud response. */
  get canvas():HTMLCanvasElement|null{return this.friends==='surface'?this.surface?.canvas??null:null;}
  login():Promise<boolean>{return this.checkSession(true);}
  /** Foregrounding can only revalidate a previously verified in-memory
   * session. A new login or a leaderboard read still needs a player action. */
  resume():Promise<boolean>{
    return this.recheckOnShow?this.checkSession(false):Promise.resolve(false);
  }
  private async checkSession(allowRenewal:boolean):Promise<boolean>{
    const host=this.host;
    if(!host||!this.view.login||privateSampleActive())return false;
    if(this.pendingSession)return this.pendingSession;
    const id=++this.sessionAttempt;
    this.session='checking';
    const active=()=>this.sessionAttempt===id&&!privateSampleActive();
    const job=async()=>{
      let current=await invoke(host,host.checkSession,6500,true);
      if(!active())return false;
      if(!current.ok){
        // Do not destructively renew on an ambiguous timeout.
        if(!allowRenewal||current.reason==='timeout'){this.session='unverified';return false;}
        const renewed=await invoke(host,host.login,9000,true);
        if(!active())return false;
        if(!renewed.ok){this.session='unverified';return false;}
        current=await invoke(host,host.checkSession,7000,true);
        if(!active())return false;
      }
      this.session=current.ok?'ready':'unverified';
      return current.ok;
    };
    const pending=job();
    this.pendingSession=pending;
    try{return await pending;}
    finally{
      if(this.pendingSession===pending){
        this.pendingSession=null;
        // Starting an isolated trial while the host is checking a session
        // suppresses the result. Leave a usable login button on return.
        if(this.session==='checking')this.session='guest';
        else this.recheckOnShow=false;
      }
    }
  }
  clear():void{
    ++this.request;
    this.viewMode=null;
    this.friends='idle';
    try{this.surface?.postMessage({type:'nb_friends_v2',op:'clear'});}catch{/* surface already gone */}
  }
  hide():void{
    this.clear();
    // Keep the flag across a second interruption while checkSession is pending.
    if(this.session==='ready')this.recheckOnShow=true;
    ++this.sessionAttempt;
    this.pendingSession=null;
    if(this.session!=='guest')this.session='guest';
  }
  async settings():Promise<void>{
    const host=this.host;
    if(!host?.openSetting||privateSampleActive())return;
    const id=this.request;
    this.friends='checking';
    const opened=await invoke(host,host.openSetting,70_000);
    if(id!==this.request||privateSampleActive())return;
    this.friends=opened.ok&&opened.result?.authSetting?.[scope]===true?'idle':'denied';
    // Reading the board is always a separate tap after returning.
  }
  async display(mode:FriendMode, size:{width:number;height:number}, encoded?:string):Promise<void>{
    const host=this.host;
    if(!host||!this.view.available||privateSampleActive())return;
    this.clear();
    const id=this.request;
    this.viewMode=mode;
    this.friends='checking';
    const active=()=>id===this.request&&this.viewMode===mode&&!privateSampleActive();
    if(!await this.login()){
      if(active())this.friends='retry';
      return;
    }
    if(!active())return;
    // Official generic privacy dialog, on explicit action only. This is not
    // profile authorization and not consent to share the player's score.
    if(host.getPrivacySetting){
      const privacy=await invoke(host,host.getPrivacySetting);
      if(!active())return;
      if(!privacy.ok){
        this.friends=privacy.reason==='privacy-config'?'privacy-config':'retry';
        return;
      }
      if(privacy.result?.needAuthorization===true){
        const authorized=await invoke(host,host.requirePrivacyAuthorize,70_000,true);
        if(!active())return;
        if(!authorized.ok){
          this.friends=authorized.reason==='privacy-config'?'privacy-config':
            authorized.reason==='denied'?'privacy-declined':authorized.reason==='unavailable'?'unsupported':'retry';
          return;
        }
      }
    }
    const setting=await invoke(host,host.getSetting);
    if(!active())return;
    if(!setting.ok){this.friends=setting.reason==='privacy-config'?'privacy-config':'retry';return;}
    const flag=setting.result?.authSetting?.[scope];
    if(flag===false){this.friends='denied';return;}
    if(flag!==true){
      const authorize=host.authorize;
      const allow=await invoke(host,authorize&&((o)=>authorize.call(host,{scope,success:()=>o.success(undefined),fail:o.fail})),70_000,true);
      if(!active())return;
      if(!allow.ok){
        this.friends=allow.reason==='privacy-config'?'privacy-config':allow.reason==='denied'?'denied':'retry';
        return;
      }
    }
    try{
      if(!this.surface)this.surface=host.getOpenDataContext?.()??null;
      const surface=this.surface;
      if(!surface?.canvas||typeof surface.postMessage!=='function'){this.friends='unsupported';return;}
      const width=Math.max(260,Math.min(840,Math.round(size.width)||600));
      const height=Math.max(180,Math.min(1200,Math.round(size.height)||520));
      if(surface.canvas.width!==width)surface.canvas.width=width;
      if(surface.canvas.height!==height)surface.canvas.height=height;
      surface.postMessage({type:'nb_friends_v2',op:encoded===undefined?'read':'sync',mode,width,height,
        ...(encoded!==undefined&&{entry:encoded})});
      this.friends='surface'; // This means opened, not that the data read is successful.
    }catch{this.surface=null;this.friends='unsupported';}
  }
}
