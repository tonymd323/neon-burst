import type { GameSnapshot } from '../game/types';
import type { WxHudCallbacks } from './wxHud';
import { icon, palette, sheetSurface, surface } from './wxChrome';
import { settingSwitch } from './wxPanelKit';
import { action, label, type AddHit } from './wxViews';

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
const {ink,lime,aqua}=palette, cold='#d6e1fc';
export const PAUSE_HEIGHT=558;
export const pauseHeight=(s:Pick<GameSnapshot,'phase'>)=>s.phase==='GAME_OVER'?336:PAUSE_HEIGHT;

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
  sheetSurface(c,6,166,388,244,settle?aqua:'#ff907e');
  label(c,title,200,212,24,'#fff','center',356);
  label(c,reason,200,settle?267:254,18,cold,'center',360);
  if(!settle)label(c,'要保留成绩，请选「结束本局并结算」',200,285,15.5,'#b4caed','center',358);
  // Neither button occupies the original exit targets. A double tap cannot
  // confirm an exit; cancelling by sliding off is handled by GuestPress.
  action(c,add,25,315,164,66,'返回暂停',()=>actions.question(null),lime,ink,20);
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
  const status=cb.musicState?.(), sound=pauseSound(s.muted,prefOff,status);
  const title=done?'声音与显示':'游戏暂停';
  const cleared=s.victoryAchieved && !s.protocol && !s.endlessAbyss && s.mode==='roguelite' && s.wave===16;
  const wave=cleared?'已过第 15 波':'第 '+s.wave+' 波';
  const mode=s.protocol?'逆火协议':s.mode==='zen'?'禅意泼墨':s.endlessAbyss?'无尽深渊':'涂地肉鸽';
  const base=pauseHeight(s), height=base+stats.length*24;
  sheetSurface(c,5,4,390,height-8,aqua);
  icon(c,done?'settings':'pause',38,36,23,aqua,!done);
  label(c,title,58,36,24);
  label(c,mode,375,37,18,aqua,'right',170);
  const resumeY=done?250:93;
  action(c,add,24,resumeY,352,66,done?'返回结算':'继续战斗',()=>{
    if (sound.retry) cb.onActivateSound?.();
    actions.resume();
  },lime,ink,22);
  if (!done) {
    label(c,(recovered?'已恢复  ·  ':'')+wave+'  ·  '+score+' 分',26,69,16.5,cold,'left',333);
    icon(c,'play',133,126,22,ink,true);
    action(c,add,24,168,171,60,'重看引导',actions.review,'#20425b','#affff0',18);
    action(c,add,205,168,171,60,s.protocol?'逆火百科图鉴':'怪物图鉴',
      actions.reference,'#25365c','#c6e9ff',18);
  }
  const deck={c,add,w:400,h:height}, y=done?96:275;
  const track=status==='playing'?cb.soundtrackTitle?.():null;
  const note=sound.note || (simple?'精简特效已自动减弱闪烁':track?'正在播放「'+track+'」':'');
  if(note)label(c,note,200,y-22,15.5,cold,'center',352);
  surface(c,24,y,352,128,14,'#0a1632','#2e4365');
  c.fillStyle='#314369';
  c.fillRect(40,y+63,320,1);
  c.fillRect(199.5,y+13,1,102);
  settingSwitch(deck,24,y,171,60,s.muted?'muted':'sound','游戏声音',!s.muted,cb.onToggleMute);
  settingSwitch(deck,205,y,171,60,'music','背景音乐',!prefOff&&!sound.disabled,sound.disabled?null:cb.toggleBgm??null);
  settingSwitch(deck,24,y+68,171,60,'stars','精简特效',simple,cb.toggleEffects);
  settingSwitch(deck,205,y+68,171,60,'bolt','减弱闪烁',dim,simple?null:cb.toggleFlashes);
  if (!done) {
    action(c,add,24,421,352,59,'结束本局并结算',()=>actions.question('settle'),'#233052','#ffffff',18);
    if(actions.park){
      const alone=!!s.protocol?.config.practice&&!(s.protocolUnlocked&&s.protocol.config.edition);
      const canPark=s.phase!=='FIRING'&&!alone;
      action(c,add,24,487,171,59,canPark?'暂存回大厅':alone?'试玩不可暂存':'球落地后可暂存',
        canPark?actions.park:null,'#244656','#b9eff3',17);
      action(c,add,205,487,171,59,'放弃本局并返回',()=>actions.question('abandon'),'#30253f','#ffb1bc',16);
    }else action(c,add,24,487,352,59,'放弃本局并返回',()=>actions.question('abandon'),'#30253f','#ffb1bc',17);
  }
  stats.forEach((line,i)=>label(c,line,200,base+7+i*24,14,'#b6cbea','center',354));
}
