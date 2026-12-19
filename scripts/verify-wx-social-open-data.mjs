import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const folder=path.resolve(process.argv[2]??'.factory/dev/social');
const js=fs.readFileSync(path.join(folder,'openDataContext/index.js'),'utf8');
const sig=createHash('sha256').update(js).digest('hex');
const modeKey={zen:'nb_best_zen',protocol:'nb_best_protocol',roguelite:'nb_best_roguelite'};
const counts=[];
function box({
 rows=[],remoteRows=[],delay=false,late=false,friendError=false,readError=false,writeError=false,omitGet=false,
 compile=js,
}={}){
 let recv,clearCount=0,words=[],onFriend,onOwn,onWrite,clock=0,counter=0;
 const calls=[],writes=[],pending=new Map();
 const ctx={setTransform(){},clearRect(){words=[];clearCount++},fillRect(){},
  measureText:s=>({width:[...s].length*19}),fillText(s){words.push(String(s));}};
 const canvas={width:560,height:490,getContext(){return ctx}};
 const wx={getSharedCanvas:()=>canvas,onMessage:cb=>{recv=cb},
  getFriendCloudStorage(o){
   calls.push(['friend',...o.keyList]);onFriend=()=>friendError?o.fail(friendError):o.success({data:rows});
   if(!delay)onFriend();
  },
  getUserCloudStorage:omitGet?undefined:(o)=>{
   calls.push(['own',...o.keyList]);onOwn=()=>readError?o.fail(readError):o.success({KVDataList:remoteRows});
   if(!delay)onOwn();
  },
  setUserCloudStorage(o){
   calls.push(['write',o.KVDataList[0].key]);writes.push(structuredClone(o.KVDataList));
   onWrite=()=>writeError?o.fail(writeError):o.success();
   if(!delay&&!late)onWrite();
  }
 };
 // Independent VM: only WeChat's open-data callbacks and a canvas. No live
 // WeChat account, identifiers, network, main-domain player data or storage.
 vm.runInNewContext(compile,{wx,setTimeout:(cb,ms)=>{pending.set(++counter,[clock+ms,cb]);return counter;},
  clearTimeout:id=>pending.delete(id)},{timeout:2000});
 const send=(op,mode='zen',value)=>recv({type:'nb_friends_v2',op,mode,width:560,height:490,...(value===undefined?{}:{entry:value})});
 const tick=(n)=>{clock+=n;for(const [id,[due,cb]] of pending)if(due<=clock){pending.delete(id);cb();}};
 return{send,calls,writes,tick,words:()=>words,clearCount:()=>clearCount,friend:()=>onFriend?.(),own:()=>onOwn?.(),write:()=>onWrite?.()};
}
const points=(x,wave=8)=>JSON.stringify({wxgame:{score:x,update_time:900},wave});
const heat=(score=0,health=2,turns=4,pts=70)=>JSON.stringify({wxgame:{score,update_time:900},wave:15,cleared:true,health,turns,points:pts});
const kv=(value,mode='zen')=>({key:modeKey[mode],value});
const row=(nick,value,mode='zen')=>{
 const fixture={nickname:nick,KVDataList:[kv(value,mode)]};
 // If this were a live structure it would contain identifiers. No code
 // in this project may even access the synthetic identifier field.
 Object.defineProperty(fixture,'openid',{get(){throw Error('must not inspect openid');}});
 Object.defineProperty(fixture,'avatarUrl',{get(){throw Error('must not inspect avatarUrl');}});
 return fixture;
};
function check(label,fn){fn();counts.push(label);}
check('read opens only historic Zen key; no write; ranks numeric data',()=>{
 const x=box({rows:[row('QA-B',points(14)),row('QA-A','{"score":99,"wave":11}') ]});
 x.send('read');assert.deepEqual(x.calls,[['friend',modeKey.zen]]);assert.equal(x.writes.length,0);
 assert(x.words().indexOf('QA-A')<x.words().indexOf('QA-B'));
 assert(x.words().includes('抵达第 11 波'));
});
check('sparse old row, assisted, practice, duplicates, malformed name and invalid scope ignored',()=>{
 const x=box({rows:[
  row('bad-assisted','{"score":1000,"assisted":true}'),
  row('bad-practice','{"score":1000,"practice":true}'),
  row('bad-json','#%'),
  {nickname:'bad-duplicate',KVDataList:[kv(points(500)),kv(points(1000))]},
  {nickname:'valid',KVDataList:[kv('{"score":5}')]}
 ]});
 x.send('read');assert(x.words().includes('valid'));assert(!x.words().some(z=>z.startsWith('bad-')));
});
check('0-heat wins appear; health, turns and points tie-breakers preserved',()=>{
 const x=box({rows:[row('stone',heat(0,1,2,700),'protocol'),row('jade',heat(0,2,4,71),'protocol'),
  row('glass',heat(0,2,4,70),'protocol'),row('ink',heat(0,2,3,5),'protocol'),
  row('wrong',heat(0,2,3,5).replace('"cleared":true','"cleared":false'),'protocol')]});
 x.send('read','protocol');
 assert(x.words().includes('0 热'));assert.deepEqual(x.words().filter(v=>['ink','jade','glass','stone'].includes(v)),['ink','jade','glass','stone']);
 assert(!x.words().includes('wrong'));assert.equal(x.writes.length,0);
});
check('empty is distinct from denied, blocked, missing and transport timeout',()=>{
 const empty=box();empty.send('read');assert(empty.words().includes('暂无同玩好友战绩'));
 const denied=box({friendError:{errMsg:'auth deny'}});denied.send('read');assert(denied.words().includes('好友授权未完成，请检查微信设置'));
 const blocked=box({friendError:{errno:112,errMsg:'synthetic blocked'}});blocked.send('read');assert(blocked.words().includes('当前版本未开通微信朋友关系'));
 const broken=box({friendError:{errMsg:'network'}});broken.send('read');assert(broken.words().includes('暂时无法读取微信好友榜，请稍后重试'));
 const load=box({delay:true});load.send('read');load.tick(10_000);assert(load.words().includes('微信暂未返回好友榜'));
});
check('stronger or identical cloud record conserved, including old simple score format',()=>{
 for(const best of [points(99),points(99,9),'{"score":104,"wave":10}']){
  const x=box({remoteRows:[kv(best)]});x.send('sync','zen',points(99));
  assert.deepEqual(x.calls,[['own',modeKey.zen],['friend',modeKey.zen]]);
  assert.equal(x.writes.length,0);assert(x.words().includes('已保留微信上更好或相同的成绩'));
 }
});
check('invalid remote or blocked self read must not overwrite',()=>{
 for(const [remoteRows,readError] of [[null,false],[[kv('')],false],[[kv('garbage')],false],[[kv(points(1)),kv(points(1))],false],[[],{errMsg:'net'}]]){
  const x=box({remoteRows,readError});x.send('sync','zen',points(999));assert.equal(x.writes.length,0);
 }
});
check('explicit improved local row writes one historic key and no extra fields',()=>{
 for(const [mode,val,lower] of [['zen',points(60,4),points(60,3)],['roguelite',points(128,19),points(100,15)],
  ['protocol',heat(0,3,4,71),heat(0,2,5,80)]]){
   const x=box({remoteRows:[kv(lower,mode)]});x.send('sync',mode,val);
   assert.equal(x.writes.length,1);
   assert.deepEqual(x.calls,[['own',modeKey[mode]],['write',modeKey[mode]],['friend',modeKey[mode]]]);
   const [only]=x.writes[0];assert.deepEqual(Object.keys(only),['key','value']);
   const sent=JSON.parse(only.value);const old=JSON.parse(val);
   assert.deepEqual({...sent,wxgame:{score:sent.wxgame.score}}, {...old,wxgame:{score:old.wxgame.score}});
   assert(x.words().includes('已同步本机最好成绩'));
 }
});
check('a new best writes once only after cloud proves empty; invalid/assisted/practice never qualifies',()=>{
 const x=box();x.send('sync','zen',points(30));assert.equal(x.writes.length,1);
 for(const val of ['false','{"score":4,"assisted":true}','{"score":4,"practice":1}','{"score":0}']){
  const y=box();y.send('sync','zen',val);assert.deepEqual(y.calls,[]);
 }
 const y=box({omitGet:true});y.send('sync','zen',points(99));assert.deepEqual(y.calls,[]);
});
check('failure/late cloud callback not a success; no duplicate parallel write',()=>{
 const fails=box({writeError:{errMsg:'Synthetic write denied'}});fails.send('sync','zen',points(120));
 assert.equal(fails.writes.length,1);assert(!fails.words().includes('已同步本机最好成绩'));
 const late=box({late:true});late.send('sync','zen',points(79));late.tick(10_000);
 assert(late.words().includes('微信尚未确认这次同步'));
 late.send('sync','zen',points(80));assert(late.words().includes('上一笔成绩仍在同步'));assert.equal(late.writes.length,1);
 late.write();assert(!late.words().includes('已同步本机最好成绩'));assert.equal(late.writes.length,1);
});
check('leaving board while reading cancels paints and pre-write actions',()=>{
 const x=box({delay:true,rows:[row('outgoing',points(89))]});
 x.send('read');x.send('clear');x.friend();
 assert.deepEqual(x.words(),[]);
 x.send('sync','zen',points(70));x.send('clear');x.own();
 assert.equal(x.writes.length,0);assert.deepEqual(x.words(),[]);
});
check('does not support groups/all players/arbitrary key or legacy protocol messages',()=>{
 const x=box();x.send('read','all');x.send('sync','group',points(99));assert.deepEqual(x.calls,[]);
});
console.log(JSON.stringify({kind:'isolated open data runtime contract; synthetic payloads only',openDataSha256:sig,cases:counts},null,2));
