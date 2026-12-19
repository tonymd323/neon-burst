import type { GameSnapshot } from '../game/types';
import type { WxHudCallbacks } from './wxHud';
import { COHESION } from './cohesionPolicy';
import { action, box, label, type AddHit } from './wxViews';

type Ctx = CanvasRenderingContext2D;
type MusicState = 'muted'|'off'|'idle'|'starting'|'playing'|'paused'|'blocked'|'unavailable';
type PauseCallbacks = WxHudCallbacks & { musicState?: () => MusicState; onActivateSound?: () => void };
export type PausePrompt = 'settle'|'abandon'|null;
interface PauseActions {
  resume: () => void;
  park?:()=>void;
  review: () => void;
  reference: () => void;
  question: (prompt:PausePrompt)=>void;
  confirm: (choice:NonNullable<PausePrompt>)=>void;
}
const ink='#101629', lime='#c4ff28', aqua='#81f5e8', cold='#d6e1fc';
export const PAUSE_HEIGHT=558;

// The master switch is separate from the remembered music preference. A
// paused audio session is not evidence that music or device sound is broken.
export function pauseSound(muted:boolean, bgmOff:boolean, state?:MusicState) {
  const silent=muted || state==='muted';
  if (silent) return { master:'恢复声音', music:'音乐 已静音', note:'已全部静音，恢复后沿用原来的音乐设置', disabled:true, retry:false };
  if (bgmOff || state==='off') return { master:'全部静音', music:'音乐 关', note:'背景音乐已关，击球等音效仍会播放', disabled:false, retry:false };
  if (state==='unavailable') return { master:'全部静音', music:'音乐 不可用', note:'当前环境不支持背景音乐', disabled:true, retry:false };
  const retry=state==='blocked' || state==='idle';
  return {
    master:'全部静音', music:'音乐 开', disabled:false, retry,
    note:retry ? '继续时会重试开启音乐' : state==='starting' ? '正在准备背景音乐' : '',
  };
}

function confirmPanel(c:Ctx,add:AddHit,s:GameSnapshot,choice:NonNullable<PausePrompt>,actions:PauseActions) {
  const settle=choice==='settle', victory=s.phase==='VICTORY_PROMPT';
  const title=settle ? (victory?'现在结算通关成绩？':'现在结束并结算？') : '放弃这局，返回大厅？';
  const reason = !settle ? '不进入结算，这局不能再继续。'
    : victory ? '这次将不再进入无尽挑战。'
    : s.phase==='FIRING' ? '球还在飞，只结算当前成绩。' : '按当前成绩结算，不能继续这局。';
  const detail = !settle ? '想保留成绩，请选「结束本局并结算」'
    : s.phase==='FIRING' ? '想打完这轮？点「先不」再继续。' : '想再打一会儿？点「先不」回到暂停。';
  box(c,6,142,388,270,'#17223e',settle?aqua:'#ff907e',23);
  label(c,title,200,188,24,'#fff','center',356);
  label(c,reason,200,236,18,cold,'center',360);
  label(c,detail,200,273,15.5,'#b4caed','center',358);
  // Neither button occupies the original exit targets. A double tap cannot
  // confirm an exit; cancelling by sliding off is handled by GuestPress.
  action(c,add,25,315,164,66,'先不',()=>actions.question(null),lime,ink,20);
  action(c,add,207,315,168,66,settle?'确认结算':'确认放弃',()=>actions.confirm(choice),
    settle?'#195456':'#5b2b40',settle?'#ddfffb':'#ffced4',19);
}

export function drawPause(
  c:Ctx, s:GameSnapshot, add:AddHit, cb:PauseCallbacks,
  prompt:PausePrompt, recovered:boolean, score:string, actions:PauseActions,
) {
  if (prompt) {confirmPanel(c,add,s,prompt,actions);return;}
  const stats=cb.trialStats?.lines() ?? [];
  const done=s.phase==='GAME_OVER';
  const simple=cb.reduced(), dim=simple || cb.reduceFlashes();
  const prefOff=cb.bgmMuted?.() ?? false;
  const sound=pauseSound(s.muted,prefOff,cb.musicState?.());
  const title=done?'声音与显示':'游戏暂停';
  const cleared=s.victoryAchieved && !s.protocol && !s.endlessAbyss && s.mode==='roguelite' && s.wave===16;
  const wave=cleared?'已过第 15 波':'第 '+s.wave+' 波';
  const mode=s.protocol?'逆火协议':s.mode==='zen'?'禅意泼墨':s.endlessAbyss?'无尽深渊':'涂地肉鸽';
  const height=PAUSE_HEIGHT+stats.length*24;
  const bg=c.createLinearGradient(0,0,330,height);
  bg.addColorStop(0,'#202f52');bg.addColorStop(.52,'#131d39');bg.addColorStop(1,'#10172d');
  box(c,5,4,390,height-8,bg,'#517096',24);
  box(c,25,24,5,25,aqua,undefined,2);
  label(c,title,40,36,24);
  label(c,mode,375,37,18,aqua,'right',170);
  label(c,done?'不影响当前战报':(recovered?'已恢复  ·  ':'')+wave+'  ·  '+score+' 分',26,69,16.5,cold,'left',268);
  label(c,COHESION?'离线私测':'v1.1.9',374,69,13,'#afbdd6','right');
  action(c,add,24,93,352,66,done?'返回结算':'继续战斗',()=>{
    if (sound.retry) cb.onActivateSound?.();
    actions.resume();
  },lime,ink,22);
  if (!done) {
    action(c,add,24,168,171,60,'重看引导',actions.review,'#20425b','#affff0',18);
    action(c,add,205,168,171,60,s.protocol?'逆火百科图鉴':'怪物图鉴',
      actions.reference,'#25365c','#c6e9ff',18);
  } else {
    label(c,'成绩已结算，不会重新开始对局',200,199,16,cold,'center',345);
  }
  const note=sound.note || (simple?'精简特效时，闪烁会自动减弱':'可单独关闭音乐，保留击球音效');
  label(c,note,200,253,15.5,'#c6d6ee','center',352);
  action(c,add,24,275,171,60,sound.master,cb.onToggleMute,'#253456',cold,18);
  action(c,add,205,275,171,60,sound.music,sound.disabled?null:cb.toggleBgm??null,
    prefOff?'#253456':'#174945',prefOff?cold:aqua,18);
  action(c,add,24,343,171,60,'特效 '+(simple?'简':'全'),cb.toggleEffects,
    simple?'#174945':'#253456',simple?aqua:cold,18);
  action(c,add,205,343,171,60,simple?'弱闪 · 随特效':'闪烁 '+(dim?'弱':'强'),simple?null:cb.toggleFlashes,
    dim?'#174945':'#253456',dim?aqua:cold,18);
  if (!done) {
    action(c,add,24,421,352,59,'结束本局并结算',()=>actions.question('settle'),'#233052','#ffffff',18);
    if(actions.park){
      const alone=!!s.protocol?.config.practice&&!(s.protocolUnlocked&&s.protocol.config.edition);
      const canPark=s.phase!=='FIRING'&&!alone;
      action(c,add,24,487,171,59,canPark?'暂存回大厅':alone?'试玩不可暂存':'球落地后可暂存',
        canPark?actions.park:null,'#244656','#b9eff3',17);
      action(c,add,205,487,171,59,'放弃本局并返回',()=>actions.question('abandon'),'#30253f','#ffb1bc',16);
    }else action(c,add,24,487,352,59,'放弃本局并返回',()=>actions.question('abandon'),'#30253f','#ffb1bc',17);
  } else {
    label(c,'静音与特效设置会在下一局沿用',200,466,16,cold,'center',345);
  }
  stats.forEach((line,i)=>label(c,line,200,PAUSE_HEIGHT+7+i*24,14,'#b6cbea','center',354));
}
