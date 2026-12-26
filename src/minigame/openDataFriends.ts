/* Runs only in WeChat's isolated open-data context. Never sends identity,
 * nickname, scores, or failure raw data back to the main game or a server. */
import { compareFriendRows, existingFriendValue, friendFields as raw, friendKey, isFriendMode, readFriendRow, sealFriendRow,
  type FriendMode, type FriendRow } from './wxFriendRankData';

interface OdcHost{
 getSharedCanvas():HTMLCanvasElement;
 onMessage(cb:(msg:unknown)=>void):void;
 getFriendCloudStorage?(opts:{keyList:string[];success:(r:{data?:unknown})=>void;fail:(e?:unknown)=>void}):void;
 getUserCloudStorage?(opts:{keyList:string[];success:(r:{KVDataList?:unknown})=>void;fail:(e?:unknown)=>void}):void;
 setUserCloudStorage?(opts:{KVDataList:{key:string;value:string}[];success:()=>void;fail:(e?:unknown)=>void}):void;
}
declare const wx:OdcHost;
const canvas=wx.getSharedCanvas();
const c=canvas.getContext('2d');
let revision=0;
const syncing=new Set<FriendMode>();

function detail(e:unknown):string{
 const err=raw(e);
 const msg=String(err?.errMsg??'').toLowerCase();
 if(err?.errno===112||/not declared.*privacy|privacy.*not declared/.test(msg))return '当前版本未开通微信朋友关系';
 if(/auth|privacy|deny|denied/.test(msg))return '好友授权未完成，请检查微信设置';
 return '暂时无法读取微信好友榜，请稍后重试';
}
function name(s:unknown):string{
 if(typeof s!=='string')return '微信好友';
 return Array.from(s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').trim())
  .slice(0,32).join('')||'微信好友';
}
function fit(label:string,max:number):string{
 if(!c||c.measureText(label).width<=max)return label;
 let s='';
 const chars=Array.from(label);
 for(let i=0;i<chars.length;i++){
  const ch=chars[i]!;
  if(c.measureText(s+ch+'…').width>max)break;
  s+=ch;
 }
 return s+'…';
}
function score(n:number):string{
 return n>=1e6?(n/1e6).toFixed(1).replace(/\.0$/,'')+'M':n>=1e5?(n/1e4).toFixed(1).replace(/\.0$/,'')+'万':String(n);
}
function prepare(w:number,h:number):void{
 if(!c)return;
 // The entire pane is painted; a stalled transport cannot present stale rows.
 c.setTransform(1,0,0,1,0,0);
 c.clearRect(0,0,w,h);
 c.fillStyle='#101c37';c.fillRect(0,0,w,h);
}
function status(w:number,h:number,title:string,note=''):void{
 prepare(w,h);
 if(!c)return;
 c.textBaseline='middle';c.textAlign='center';
 c.fillStyle='#ecf5ff';c.font='700 27px sans-serif';
 c.fillText(fit(title,w-38),w/2,h*.40);
 if(note){ c.fillStyle='#aebfdc';c.font='600 23px sans-serif';c.fillText(fit(note,w-37),w/2,h*.40+46); }
}
function render(mode:FriendMode,data:unknown,w:number,h:number,note:string):void{
 if(!Array.isArray(data)){status(w,h,'微信未返回有效榜单','本地战绩仍可查看');return;}
 const key=friendKey(mode);
 const list:{who:string;value:FriendRow}[]=[];
 for(let i=0;i<data.length;i++){
  const info=raw(data[i]);
  if(!info)continue;
  const kv=existingFriendValue(info.KVDataList,key);
  const valid=kv.state==='present'?readFriendRow(mode,kv.value):null;
  if(valid)list.push({who:name(info.nickname),value:valid});
 }
 list.sort((a,b)=>compareFriendRows(mode,a.value,b.value));
 if(!list.length){
  status(w,h,'暂无同玩好友战绩',note||'好友在同一游戏分享成绩后会显示');
  return;
 }
 prepare(w,h);
 if(!c)return;
 c.textBaseline='middle';c.textAlign='left';
 c.fillStyle=note?'#aaffdc':'#aebfdc';c.font='600 23px sans-serif';
 c.fillText(fit(note||'同玩好友 · 按本模式规则排序',w-44),20,22);
 const gap=10,rowH=78,start=47;
 const max=Math.max(1,Math.floor((h-start-3)/(rowH+gap)));
 list.slice(0,max).forEach(({who,value:q},index)=>{
  const y=start+index*(rowH+gap);
  c.fillStyle=index===0?'#302b46':'#1b2b4b';c.fillRect(10,y,w-20,rowH);
  c.fillStyle=index===0?'#ffdf7c':'#67f4ed';
  c.fillRect(11,y+rowH-4,(w-22)*q.score/Math.max(1,list[0]!.value.score),3);
  c.fillStyle=index===0?'#ffdf7c':'#c2d0ed';c.font='900 29px sans-serif';c.textAlign='left';
  c.fillText('#'+(index+1),25,y+rowH*.50);
  c.fillStyle='#7bf5ff';c.font='900 29px sans-serif';c.textAlign='right';
  const total=mode==='protocol'?q.score+' 热':score(q.score);
  const totalW=c.measureText(total).width;
  c.fillText(total,w-26,y+rowH*.50);
  const avail=w-117-totalW;
  c.textAlign='left';c.fillStyle='#ffffff';c.font='800 26px sans-serif';
  c.fillText(fit(who,avail),87,y+25);
  c.fillStyle='#b0c1e2';c.font='600 21px sans-serif';
  c.fillText(fit(mode==='protocol'?score(q.points??0)+'分 · 剩'+q.health+'血 · '+q.turns+'发':
   q.wave>0?'抵达第 '+q.wave+' 波':'已记录正式战绩',avail),87,y+53);
 });
}
function read(mode:FriendMode,w:number,h:number,id:number,note=''):void{
 const current=()=>id===revision;
 status(w,h,'正在读取微信好友战绩…',note);
 if(!wx.getFriendCloudStorage){status(w,h,'当前微信环境无法读取好友榜',note||'可继续查看本地战绩');return;}
 let settled=false;
 const timer=setTimeout(()=>finish(()=>status(w,h,'微信暂未返回好友榜',note||'请稍后刷新')),9000);
 function finish(f:()=>void){if(settled)return;settled=true;clearTimeout(timer);if(current())f();}
 try{
  wx.getFriendCloudStorage({keyList:[friendKey(mode)],
    success:r=>finish(()=>render(mode,r?.data,w,h,note)),
    fail:e=>finish(()=>status(w,h,detail(e),note||'本地战绩不受影响'))});
 }catch{finish(()=>status(w,h,'当前微信环境无法读取好友榜',note||'可继续查看本地战绩'));}
}
function sync(mode:FriendMode,value:unknown,w:number,h:number,id:number):void{
 const current=()=>id===revision;
 const row=readFriendRow(mode,value);
 if(!row||!wx.getUserCloudStorage||!wx.setUserCloudStorage){
  status(w,h,'本机成绩未同步',!row?'没有符合本模式的正式战绩':'此微信环境不支持成绩同步');return;
 }
 const writer=wx.setUserCloudStorage;
 if(syncing.has(mode)){status(w,h,'上一笔成绩仍在同步','请稍后刷新好友榜');return;}
 syncing.add(mode);
 const finish=(note:string)=>{
  syncing.delete(mode);
  if(current())read(mode,w,h,id,note);
 };
 status(w,h,'正在核对微信上的原有成绩…','只有更好的成绩才会上传');
 const key=friendKey(mode);
 let checked=false,saved=false;
 const checkTimer=setTimeout(()=>check(()=>finish('没能核对原成绩，未覆盖微信记录')),9000);
 function check(f:()=>void){if(checked)return;checked=true;clearTimeout(checkTimer);if(!current()){syncing.delete(mode);return;}f();}
 try{
  wx.getUserCloudStorage({
   keyList:[key],
   fail:e=>check(()=>finish(detail(e).includes('授权')?'未授权，成绩未同步':'没能核对原成绩，未覆盖微信记录')),
   success:res=>check(()=>{
    const remote=existingFriendValue(res?.KVDataList,key);
    if(remote.state==='invalid'){finish('微信旧成绩无法识别，未覆盖');return;}
    if(remote.state==='present'){
     const previous=readFriendRow(mode,remote.value);
     if(!previous){finish('微信旧成绩无法识别，未覆盖');return;}
     if(compareFriendRows(mode,row,previous)>=0){finish('已保留微信上更好或相同的成绩');return;}
    }
    const next=sealFriendRow(mode,row);
    if(!next){finish('本机成绩不符合此榜单');return;}
    status(w,h,'正在把本模式最好成绩同步至微信…');
    // A timed-out write may finish later in the host. Keep the mode locked
    // until that acknowledgement rather than guessing or rewriting it.
    const writeTimer=setTimeout(()=>{
     if(!saved&&current())status(w,h,'微信尚未确认这次同步','请稍后刷新，不代表成绩已更新');
    },9000);
    const ack=(note:string)=>{if(saved)return;saved=true;clearTimeout(writeTimer);finish(note);};
    try{writer.call(wx,{KVDataList:[{key,value:next}],success:()=>ack('已同步本机最好成绩'),
       fail:()=>ack('微信未确认同步，原有成绩未主动删除')});}
    catch{ack('未能发起本次同步');}
   }),
  });
 }catch{check(()=>finish('没能核对原成绩，未覆盖微信记录'));}
}
wx.onMessage(input=>{
 const msg=raw(input);
 if(!msg||msg.type!=='nb_friends_v2')return;
 if(msg.op==='clear'){++revision;c?.clearRect(0,0,canvas.width,canvas.height);return;}
 const mode=msg.mode,w=msg.width,h=msg.height;
 if(!c||!isFriendMode(mode)||typeof w!=='number'||typeof h!=='number'||!Number.isInteger(w)||!Number.isInteger(h)||
    w<260||w>840||h<180||h>1200||(msg.op!=='read'&&msg.op!=='sync'))return;
 const id=++revision;
 if(msg.op==='sync')sync(mode,msg.entry,w,h,id);else read(mode,w,h,id);
});
