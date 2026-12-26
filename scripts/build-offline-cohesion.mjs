import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

// One audited game.js. No second game loop or web-mode balance fork.
const [input='.factory/dev/preview', output='Neon-Burst-Cohesion-Offline.html'] = process.argv.slice(2);
const folder=resolve(input);
const source=fs.readFileSync(join(folder,'game.js'),'utf8');
const sha256=createHash('sha256').update(source).digest('hex');
if(!source.includes('nb_cohesion_preview_v1:') || /<\/script/i.test(source))
  throw Error('Build the private --cohesion-preview package first');
const art={};
for(const name of fs.readdirSync(join(folder,'assets/art')).sort()) {
  if(!/^[a-z0-9_]+\.(jpg|png)$/.test(name)) throw Error('Unexpected image file');
  const key='assets/art/'+name;
  art[key]='data:image/'+(name.endsWith('.png')?'png':'jpeg')+';base64,'+fs.readFileSync(join(folder,key)).toString('base64');
}
const sounds={};
for (const f of fs.readdirSync(join(folder,'assets/audio')).sort()){
  if(!/^(?:nb-(?:0[1-9]|1[0-3])\.m4a|sonata_[a-z]+\.mp3|tone_[a-z]+\.wav|sfx_[a-z_0-9]+\.wav|bgm\.(?:m4a|wav))$/.test(f)) continue;
  const path='assets/audio/'+f;
  sounds[path]='data:audio/'+(f.endsWith('wav')?'wav':f.endsWith('m4a')?'mp4':'mpeg')+';base64,'+fs.readFileSync(join(folder,path)).toString('base64');
}
if(Object.keys(sounds).length === 0) throw Error('No original audio files packaged.');
function adapter(art,sounds) {
  const canvas=document.querySelector('#game-canvas'),safe=document.querySelector('#safe');
  const rect=canvas.getBoundingClientRect.bind(canvas);
  const events=new Map(), prefix='neon-burst-cohesion-file:';
  let store;
  try { store=window.localStorage; } catch {}
  const inset=()=>getComputedStyle(safe);
  function size() {
    const box=rect(),w=Math.round(box.width),h=Math.round(box.height);
    const top=parseFloat(inset().paddingTop)||0,bottom=h-(parseFloat(inset().paddingBottom)||0);
    return {windowWidth:w,windowHeight:h,screenWidth:w,screenHeight:h,pixelRatio:devicePixelRatio||1,
      safeArea:{top,left:0,right:w,bottom,width:w,height:bottom-top},platform:'offline'};
  }
  // The engine expects WeChat coordinates relative to a full-window game canvas.
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:size().windowWidth,height:size().windowHeight});
  let issued=false;
  const wx=window.wx={
    createCanvas() {
      if (issued) return document.createElement('canvas');
      issued=true;
      return canvas;
    },
    createOffscreenCanvas(opts) {
      const a=document.createElement('canvas');a.width=opts.width||1;a.height=opts.height||1;
      return a;
    },
    createImage() {
      const image=new Image();
      const original=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
      Object.defineProperty(image,'src',{configurable:true,get(){return original.get.call(image);},
        set(value){
          if(Object.prototype.hasOwnProperty.call(art,value))original.set.call(image,art[value]);
          else image.onerror?.(new Event('error'));
        }});
      return image;
    },
    getFileSystemManager(){
      return {readFile({filePath,success,fail}){
        if(!/^assets\/audio\/nb-(0[1-9]|1[0-3])\.m4a$/.test(filePath)||!sounds[filePath]){fail?.();return;}
        try{
          const b=atob(sounds[filePath].split(',')[1]);const a=new Uint8Array(b.length);
          for(let j=0;j<b.length;j++)a[j]=b.charCodeAt(j);
          success?.({data:a.buffer});
        }catch{fail?.();}
      }};
    },
    createInnerAudioContext(){
      const player=new Audio(), map={};
      let key='',dead=false;
      player.preload='auto';player.autoplay=false;
      const arm=(event,fn)=>player.addEventListener(event, e=>{if(!dead)fn(e);});
      const fail=()=>{if(!dead)map.error?.({errMsg:'Offline audio could not play'});};
      player.addEventListener('error',fail);
      const self={
        get src(){return key;},
        set src(k){if(dead)return;key=k;
          if(Object.prototype.hasOwnProperty.call(sounds,k))player.src=sounds[k];else fail();
        },
        get loop(){return player.loop;},set loop(v){player.loop=v;},
        get volume(){return player.volume;},set volume(v){player.volume=v;},
        get paused(){return player.paused;},get currentTime(){return player.currentTime;},
        play(){if(!dead)player.play()?.catch?.(err=>{if(err.name!=='AbortError')fail();});},
        pause(){if(!dead)player.pause();},
        stop(){if(!dead){player.pause();player.currentTime=0;}},
        destroy(){dead=true;player.pause();player.removeAttribute('src');player.load();},
        seek(t){if(!dead)player.currentTime=t;},
        onError(fn){map.error=fn;},onPlay(fn){arm('play',fn);},
        onPause(fn){arm('pause',fn);},onCanplay(fn){arm('canplay',fn);},
        onEnded(fn){arm('ended',fn);},onStop(fn){arm('emptied',fn);},
      };
      return self;
    },
    getWindowInfo:size,
    getSystemInfoSync:size,
    canIUse:name=>typeof wx[name]==='function',
    getStorageSync(k) {
      if (!store) throw Error('Storage unavailable');
      const scoped=store.getItem(prefix+k);
      if(scoped!==null)return scoped;
      // Older offline builds used raw engine keys. Only the private facade
      // can request legacy raw reads, after its game-key allowlist validation.
      return !k.startsWith('nb_cohesion_preview_v1:')?store.getItem(k)??'':'';

    },
    setStorageSync(k,value) {
      if (!store) throw Error('Storage unavailable');
      store.setItem(prefix+k,String(value));
    },
    removeStorageSync(k) {store?.removeItem(prefix+k);},
    showToast({title}){
      const label=document.querySelector('#toast');
      label.textContent=title; label.hidden=false;
      clearTimeout(label.timer);label.timer=setTimeout(()=>label.hidden=true,2400);
    },
  };
  window.GameGlobal=window;
  const audio=window.AudioContext||window.webkitAudioContext;
  if(audio)wx.createWebAudioContext=()=>new audio();
  const emit=(name,val)=>events.get(name)?.(val);
  for(const k of ['TouchStart','TouchMove','TouchEnd','TouchCancel','WindowResize','Hide','Show'])wx['on'+k]=fn=>events.set(k,fn);
  let down=null, active=true;
  const cancel=()=>{
    if(down===null)return;
    down=null;emit('TouchCancel',{touches:[],changedTouches:[]});
  };
  function pointer(type,event) {
    event.preventDefault();
    if(type==='TouchStart') {
      // Match wx: a second finger cancels the gesture; the old pointerup can't fire.
      if(down!==null){if(event.pointerId!==down)cancel();return;}
      if(!active || document.hidden || innerHeight<450 || event.button!==0 || !event.isPrimary)return;
      down=event.pointerId;
      try{canvas.setPointerCapture(down);}catch{}
    }
    if(event.pointerId!==down)return;
    const box=rect(),touch={identifier:event.pointerId,clientX:event.clientX-box.left,clientY:event.clientY-box.top};
    if(type==='TouchEnd'||type==='TouchCancel')down=null;
    emit(type,{touches:down===null?[]:[touch],changedTouches:[touch],timeStamp:event.timeStamp});
  }
  for(const [key,event] of [['down','TouchStart'],['move','TouchMove'],['up','TouchEnd'],['cancel','TouchCancel']])
    canvas.addEventListener('pointer'+key,e=>pointer(event,e),{passive:false});
  // Wide windows have gutters outside the canvas. They still count as a
  // second touch while aiming. Ignore delayed capture losses from older ids.
  window.addEventListener('pointerdown',e=>{
    if(down!==null && e.target!==canvas && e.pointerId!==down)cancel();
  },true);
  canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===down)cancel();});
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  const visibility=()=>{
    const flag=!document.hidden && innerHeight>=450;
    if(active!==flag){active=flag;cancel();emit(flag?'Show':'Hide',{});}
  };
  window.addEventListener('blur',cancel);
  window.addEventListener('resize',()=>{cancel();emit('WindowResize',size());visibility()});
  document.addEventListener('visibilitychange',visibility);
}
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="game-sha256" content="${sha256}"><title>霓虹爆裂 · 原版风格融合私测</title>
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#060c1a;color:#ecf9ff;font:16px system-ui,sans-serif}
body{display:grid;place-items:center;overscroll-behavior:none;user-select:none;-webkit-user-select:none}
canvas{display:block;width:min(100vw,540px);height:100vh;height:100dvh;touch-action:none;-webkit-tap-highlight-color:transparent}
#safe{position:fixed;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
#toast{position:fixed;z-index:2;pointer-events:none;left:50%;top:max(24px,calc(env(safe-area-inset-top) + 18px));transform:translateX(-50%);background:#141c33f2;padding:12px 16px;border:1px solid #60f2dc;border-radius:12px}
#rotate{display:none}@media(max-height:449px){#rotate{display:grid;place-items:center;position:fixed;inset:0;background:#080f23;text-align:center}}
</style></head><body><canvas id="game-canvas" aria-label="霓虹爆裂，拖动瞄准，松手发射"></canvas>
<div id="safe"></div><div id="toast" hidden></div><div id="rotate">请竖起手机，或把窗口调高一些</div>
<noscript>请在启用 JavaScript 的浏览器中打开此文件。</noscript>
<script>(${adapter.toString()})(${JSON.stringify(art)},${JSON.stringify(sounds)});</script>
<script id="frozen-game">${source}</script>
</body></html>`;
fs.writeFileSync(output,html);
console.log(JSON.stringify({sha256,images:Object.keys(art).length,sounds:Object.keys(sounds).length,bytes:Buffer.byteLength(html)}));
