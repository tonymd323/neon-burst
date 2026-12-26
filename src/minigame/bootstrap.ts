import {
  getSafeLayoutInsets,
  getWindowMetrics,
  getWx,
  installWxStorageShim,
  type WxTouchEvent,
} from './wxShim';

// Must install wx storage bridge before GameEngine reads persisted progress.
const safeStorageReady=installWxStorageShim();

import { ISOLATED_STORAGE, WX_SOCIAL, WX_TRIAL } from '../buildFlags';
import { WxTrialStats } from './wxTrialStats';
import { recordWeekly } from './wxWeekly';
import type { GameEvent, GameSnapshot } from '../game/types';
import { GameEngine } from '../game/engine';
import { computeMetaBonuses } from '../game/meta';
import { NeonRenderer } from '../render/renderer';
import { getArtLoadErrors } from '../render/artAssets';
import { WxAudioPlayer } from './wxAudio';
import {scoreForGame,scoreForPractice} from './wxScore';
import {combatEnergy} from './wxPulse';
import { WxProfileManager } from './wxProfile';
import type { WxSocial } from './wxSocial';
import { WxPassiveAds } from './wxPassiveAds';
import { WxRewardedAdManager } from './wxAd';
import { WxLeaderboardManager,validPreviewPendingRank } from './wxRank';
import { clearCheckpoint, loadCheckpoint, readWxText, saveCheckpoint, writeWxText } from './wxCheckpoint';
import { wxCollection } from './wxCollection';
import { wxCareer } from './wxCareer';
import { WxCanvasHud } from './wxHud';
import { AimTouch } from './wxInputFeel';
import { COHESION,beginPrivateSample,endPrivateSample,privateSampleActive } from './cohesionPolicy';
import type { leadGuide } from '../render/leadGuide';
import { WxMilestones, markForResult } from './wxMilestones';
import type { WxPracticeDeck } from './wxPracticeDeck';
import { GuestPress } from './wxGuestPress';
import { WxPlaythrough, type DrillLink, type LinkStamp } from './wxPlaythrough';

interface PreviewFeatures {
  PracticeDeck: typeof WxPracticeDeck;
  leadGuide: typeof leadGuide;
  social?: WxSocial;
}

export function bootstrapWeChatMinigame(preview?: PreviewFeatures): void {
  if (COHESION !== Boolean(preview)) throw new Error('Incorrect WeChat entry point');
  const stats=WX_TRIAL ? new WxTrialStats() : undefined;
  const wx = getWx();
  const canvas = wx
    ? wx.createCanvas()
    : (document.getElementById('game-canvas') as HTMLCanvasElement);

  if (ISOLATED_STORAGE && !safeStorageReady) {
    // Don't instantiate an engine in an unsupported iframe/old webview:
    // it reads and eventually mutates Storage as early as the first wave.
    const win=getWindowMetrics();
    const w=Math.max(240,win.windowWidth),h=Math.max(280,win.windowHeight);
    const ratio=Math.max(1,Math.min(2,win.pixelRatio||1));
    canvas.width=w*ratio;canvas.height=h*ratio;
    const c=canvas.getContext('2d');
    if(c){
      c.setTransform(ratio,0,0,ratio,0,0);
      c.fillStyle='#10172b';c.fillRect(0,0,w,h);
      c.textAlign='center';c.font='bold 20px sans-serif';c.fillStyle='#deff9b';
      c.fillText('此打开方式无法隔离存档',w/2,h*.43,w-34);
      c.font='15px sans-serif';c.fillStyle='#e4eeff';
      c.fillText('没有启动游戏，也没有修改旧进度',w/2,h*.43+35,w-34);
      c.fillText(WX_TRIAL||WX_SOCIAL ? '请检查微信存储权限' : '请下载后用系统浏览器打开',w/2,h*.43+61,w-34);
    }
    return;
  }
  let win = getWindowMetrics();
  let insets = getSafeLayoutInsets(win);

  const renderer = new NeonRenderer(canvas, preview?.leadGuide);
  let practice: WxPracticeDeck|undefined;
  const marks=COHESION?new WxMilestones():undefined;
  const bridge=COHESION?new WxPlaythrough():undefined;
  const effectKey = 'neon_wx_reduced_fx';
  let reduced = readWxText(effectKey)==='1';
  let memoryLimited=false;
  const effectiveReduced=()=>reduced||memoryLimited;
  const flashKey = 'neon_wx_reduce_flashes';
  let reduceFlashes = readWxText(flashKey)==='1';
  const bgmMuteKey = 'neon_wx_bgm_muted';
  let bgmMuted = readWxText(bgmMuteKey)==='1';
  let sampleSettings: { muted:boolean; bgmMuted:boolean; reduced:boolean; reduceFlashes:boolean } | null = null;
  renderer.setHeroEffects(true,effectiveReduced(),reduceFlashes);
  const applyViewport = (override?: { width?: number; height?: number }): void => {
    win = getWindowMetrics();
    insets = getSafeLayoutInsets(win);
    const cssW = override?.width && override.width > 0 ? override.width : win.windowWidth;
    const cssH = override?.height && override.height > 0 ? override.height : win.windowHeight;
    const dpr = Math.min(2, Math.max(1, win.pixelRatio || 2));
    const topReserve = Math.max(insets.safeTop + 6, insets.menuBottom + 6) + (practice?.onBoard?61:38);
    const bottomReserve = insets.safeBottom + 46;
    renderer.setViewportPadding(topReserve, bottomReserve);
    renderer.resize(cssW, cssH, dpr);
  };
  applyViewport();

  const passiveAds = new WxPassiveAds();
  const adManager = new WxRewardedAdManager(undefined,()=>passiveAds.rewarded());
  const rankManager = new WxLeaderboardManager();
  const social = preview?.social;
  const profileManager = new WxProfileManager((profile) => {
    rankManager.backfillPlayerProfile(profile.nickName, profile.avatarUrl);
  });
  const synth = new WxAudioPlayer(false,true);
  if (COHESION) renderer.onSealCue = cue => synth.playSealCue(cue);
  let acceptedAudioGesture=false;
  function onGesture() {
    if(hidden||interruptedAudio||adManager.isShowing()||passiveAds.isShowing())return;
    acceptedAudioGesture=true;
    if(!practice?.isPaused)synth.setPaused(false);
    synth.unlock();
  }
  let runId = '';
  let firstCast = true;
  let lastPhase = 'MENU';
  let pendingScore = false;
  let hud: WxCanvasHud;

  const engine = new GameEngine((ev: GameEvent) => {
    hud?.hero.event(ev,firstCast);
    if (COHESION && ev.type === 'brick_destroy' && ev.kind === 'boss_core') {
      hud?.markBossDefeat(engine.getSnapshot().wave);
    }
    bridge?.event(ev);
    if (ev.type==='overdrive_cast') firstCast=false;
    if (ev.type==='tier_victory'&&!privateSampleActive()) rankManager.markVictory(engine.getSnapshot());
    if(COHESION)renderer.paintInkImpact(ev,engine);
    const source=COHESION&&ev.type==='brick_hit'?engine.directHit(ev):null;
    renderer.handleEvent(ev,source);
    synth.handleEvent(ev);
    if (ev.type === 'game_over') {
      if(privateSampleActive())return;
      const result=engine.getSnapshot();
      const eligible=result.score>0 && !result.protocol?.config.practice;
      if (eligible) adManager.finishRun();
      passiveAds.finishRun(eligible && result.defeatReason!=='manual_settle' && !result.assisted);
      recordWeekly(result);
      wxCollection.grantRun(result,runId);
      wxCareer.recordRun(result,runId);
      const mark=marks?markForResult(result):null;
      if(mark)marks!.award(mark,runId);
      pendingScore=result.canRevive && adManager.canShow('revive_shield');
      if (pendingScore && !saveCheckpoint({runId,pendingRank:result})) pendingScore=false;
      if (!pendingScore) {
        rankManager.recordRun(result,profileManager.getProfile(),runId);
        clearCheckpoint();
      }
    }
  });
  if(COHESION)engine.enableLastVolley();
  engine.enableHeroReactions();
  synth.setMuted(engine.getSnapshot().muted);
  synth.setBgmMuted(bgmMuted);
  // All WeChat variants use the same packaged score. The first accepted
  // gesture, never the startup timer, opens the device and reads a cue.
  if (rankManager.isProtocolUnlocked()) engine.unlockProtocol();

  function recordPendingScore() {
    if (!pendingScore) return;
    rankManager.recordRun(engine.getSnapshot(),profileManager.getProfile(),runId);
    pendingScore=false;
    clearCheckpoint();
  }
  function checkpoint() {
    if (!runId || privateSampleActive()) return;
    const payload=engine.saveCheckpoint();
    if (payload && !saveCheckpoint(bridge?.stamp?{runId,payload,link:bridge.stamp}:{runId,payload})) {
      clearCheckpoint();
      wx?.showToast?.({title:'本局未能保存',icon:'none'});
    }
  }
  function newRun(link?:DrillLink) {
    if(COHESION)renderer.resetInk();
    bridge?.begin(link);
    if(!privateSampleActive())clearCheckpoint();
    runId = Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
    engine.bindRun(runId);
    adManager.resetRunCaps(runId);
    passiveAds.beginRun(runId);
    firstCast = true;
    hud.resetRun();
    checkpoint();
  }
  async function watch(placement:'extra_reroll'|'double_coins'|'revive_shield') {
    const id=runId;
    const ok=await adManager.show(placement,()=>{
      if (id!==runId) return false;
      if (placement==='double_coins') {
        recordPendingScore();
        return engine.doubleRunCoins();
      }
      const applied=placement==='extra_reroll' ? engine.rerollWithAd() : engine.reviveWithAd();
      if (applied) {
        if (placement==='revive_shield') pendingScore=false;
        checkpoint();
      }
      return applied;
    });
    if (ok) synth.playUiClick();
    else wx?.showToast?.({title:'本次未获得奖励',icon:'none'});
  }

  hud = new WxCanvasHud({
    getTiles: () => engine.board.tiles,
    getBalls: () => engine.balls,
    milestones:marks,
    bridge,
    onOpenDrill:COHESION?route=>practice?.open(route):undefined,
    canTryLastVolley:()=>COHESION&&!!practice&&!pendingScore&&engine.canTryLastVolley,
    onTryLastVolley:()=>{
      if(!COHESION||pendingScore)return;
      if(!practice?.tryLastVolley(engine))wx?.showToast?.({title:'这一杆暂不能试打，原成绩保留',icon:'none'});
    },
    runId:()=>runId, adManager,
    onPark:COHESION?()=>{
      const cfg=engine.getSnapshot().protocol?.config;
      if(!runId||privateSampleActive()||(cfg?.practice&&!cfg.edition))return false;
      const payload=engine.saveCheckpoint();
      if(!payload)return false;
      const data=bridge?.stamp?{runId,payload,link:bridge.stamp}:{runId,payload};
      const ok=saveCheckpoint(data) && JSON.stringify(loadCheckpoint())===JSON.stringify(data);
      if(!ok)wx?.showToast?.({title:'本局未能暂存，仍停在暂停页',icon:'none'});
      return ok;
    }:undefined,
    trialStats:stats,
    onTryLockedProtocol: COHESION ? seed => {
      const before=engine.getSnapshot(),wasSample=privateSampleActive();
      if(before.protocolUnlocked || (wasSample ? before.phase!=='GAME_OVER' :
          before.phase!=='MENU' || pendingScore || !!loadCheckpoint())) return false;
      if(!wasSample){
        if(!beginPrivateSample())return false;
        sampleSettings={muted:before.muted,bgmMuted,reduced,reduceFlashes};
      }
      if(!engine.startLockedProtocolSample(seed)){
        if(!wasSample){sampleSettings=null;endPrivateSample();}
        return false;
      }
      synth.unlock();synth.playUiClick();newRun();
      return true;
    } : undefined,
    onStartProtocol: config => {
      if(privateSampleActive())return false;
      recordPendingScore();
      if(!engine.startProtocol(config)) return false;
      synth.unlock(); synth.playUiClick(); newRun();
      return true;
    },
    onChooseProtocol:id=>{ if(engine.chooseProtocol(id)) synth.playUiClick(); },
    bgmMuted:()=>bgmMuted,
    musicState:()=>synth.musicState(),
    soundtrackTitle:()=>synth.currentTitle(),
    onActivateSound:()=>onGesture(),
    onSoundUnavailable:()=>wx?.showToast?.({title:'暂时无法播放，请重新进入游戏',icon:'none'}),
    heldPress:()=>press.feedbackPoint,
    printZenInk:COHESION?(ctx,x,y,w,h,full)=>renderer.printInk(ctx,x,y,w,h,full):undefined,
    zenInkSheet:COHESION?()=>renderer.inkSheetSize:undefined,
    toggleBgm:()=>{
      bgmMuted = !bgmMuted;
      if ('setBgmMuted' in synth) synth.setBgmMuted(bgmMuted);
      writeWxText(bgmMuteKey, bgmMuted ? '1' : '0');
    },
    getBestHeat:core=>rankManager.getBestHeat(core),
    reduced:effectiveReduced,
    toggleEffects:()=>{
      reduced=!effectiveReduced();
      memoryLimited=false;
      renderer.setHeroEffects(true,effectiveReduced(),reduceFlashes);
      writeWxText(effectKey,reduced?'1':'0');
    },
    reduceFlashes:()=>reduceFlashes,
    toggleFlashes:()=>{
      reduceFlashes=!reduceFlashes;
      renderer.setHeroEffects(true,effectiveReduced(),reduceFlashes);
      writeWxText(flashKey,reduceFlashes?'1':'0');
    },
    canAdvertise:p=>adManager.canShow(p),
    onAdvertise:p=>{ void watch(p); },
    onStartMode: (mode, crisisTier) => {
      synth.unlock();
      synth.playUiClick();
      recordPendingScore();
      engine.startGame(mode, { crisisTier, promptStarter: mode === 'roguelite' });
      newRun();
    },
    onSelectStarter: (id) => {
      synth.unlock();
      synth.playUiClick();
      engine.selectStarterCore(id);
    },
    onSelectPerk: (id) => {
      synth.unlock();
      synth.playUiClick();
      engine.selectPerk(id);
    },
    onRerollPerks: () => {
      synth.unlock();
      if (engine.rerollPerks()) synth.playUiClick();
    },
    onSelectRemodel: (id) => {
      synth.unlock();
      synth.playUiClick();
      engine.selectWeaponRemodel(id);
    },
    onSelectBossEvent: (id) => {
      synth.unlock();
      synth.playUiClick();
      engine.selectBossEvent(id);
    },
    onContinueEndless: () => {
      synth.unlock();
      synth.playUiClick();
      engine.continueEndlessAbyss();
    },
    onSettleVictory: () => {
      synth.unlock();
      synth.playUiClick();
      engine.settleVictory();
    },
    onSettleRun: () => {
      synth.unlock();
      synth.playUiClick();
      engine.settleCurrentRun();
    },
    onReturnMenu: () => {
      synth.unlock();
      synth.playUiClick();
      if(privateSampleActive()){
        // Restore the visitor's starting display/audio settings while writes
        // still target the disposable overlay, not ordinary preview progress.
        if(sampleSettings){
          const s=sampleSettings;
          engine.setMuted(s.muted);synth.setMuted(s.muted);
          bgmMuted=s.bgmMuted;synth.setBgmMuted(bgmMuted);
          reduced=s.reduced;reduceFlashes=s.reduceFlashes;
          renderer.setHeroEffects(true,effectiveReduced(),reduceFlashes);
        }
        sampleSettings=null;
        engine.returnToMenu();
        runId='';bridge?.begin();hud.resetRun();
        endPrivateSample();
        void social?.resume();
        passiveAds.update('other');
        return;
      }
      recordPendingScore();
      clearCheckpoint();
      runId='';
      bridge?.begin();
      const finished=engine.getSnapshot().phase==='GAME_OVER';
      engine.returnToMenu();
      hud.resetRun();
      passiveAds.update('other');
      if (finished) passiveAds.tryInterstitial();
    },
    onToggleMute: () => {
      const nextMuted = !engine.getSnapshot().muted;
      engine.setMuted(nextMuted);
      synth.setMuted(nextMuted);
      if (!nextMuted) {
        synth.unlock();
        synth.playUiClick();
      }
    },
    onToggleFastForward: () => {
      synth.unlock();
      synth.playUiClick();
      engine.toggleFastForward();
    },
    onQuickFinish: () => {
      synth.unlock();
      engine.quickFinishVolley();
      synth.playUiClick();
    },
    onRecall: () => {
      synth.unlock();
      synth.playUiClick();
      engine.recallBalls();
    },
    onOverdrive: () => {
      synth.unlock();
      if (engine.activateOverdrive()) synth.playUiClick();
    },
    onSetCircuitSlot: (slotIndex, perkId) => {
      const ok = engine.setCircuitSlot(slotIndex, perkId);
      if (ok) synth.playUiClick();
      return ok;
    },
    onSelectHero: (id) => {
      const ok = engine.selectHero(id);
      if (ok) synth.playUiClick();
      return ok;
    },
    onUpgradeHero: (id) => {
      const ok = engine.unlockOrUpgradeHero(id);
      if (ok) synth.playUiClick();
      return ok;
    },
    onEquipItem: (id) => {
      const ok = engine.equipItem(id);
      if (ok) synth.playUiClick();
      return ok;
    },
    onUpgradeEquip: (id) => {
      const ok = engine.unlockOrUpgradeEquip(id);
      if (ok) synth.playUiClick();
      return ok;
    },
    isRewardedAdAvailable: () => adManager.canShow('extra_reroll'),
    onWatchAdReroll: () => { void watch('extra_reroll'); },
    getLocalRanks: (mode) => rankManager.getLocalEntries(mode),
    hasFriendRankSupport: () => rankManager.hasFriendRankSupport(),
    requestFriendRank: (mode, w, h) => rankManager.requestFriendRender(mode, w, h),
    getFriendRankCanvas: () => rankManager.getSharedCanvas(),
    ...(social&&{wechat:{
      status:()=>social.view, login:()=>{
        if(!social.view.login){wx?.showToast?.({title:'请在微信小游戏内登录，游客也可畅玩',icon:'none'});return;}
        void social.login();
      }, settings:()=>{void social.settings();},
      display:(mode,w,h,sync)=>{
        const entry=sync?rankManager.bestFriendRecord(mode):undefined;
        if(!sync||entry)void social.display(mode,{width:w,height:h},entry);
      },
      canSync:mode=>!!rankManager.bestFriendRecord(mode), canvas:()=>social.canvas, close:()=>social.clear(),
    }}),
    getMetaState: () => engine.getMetaState(),
    getAffinityPerks: () => computeMetaBonuses(engine.getMetaState()).affinityPerks,
    getPlayerProfile: () => profileManager.getProfile(),
    getPlayerAvatarImage: () => profileManager.getAvatarImage(),
    syncAuthButtonRect: (rect) => profileManager.syncAuthButton(rect),
    onShareScore: (snap) => {
      synth.unlock();
      synth.playUiClick();
      const tierLabel =
        ['I', 'II', 'III', 'IV', 'V'][Math.max(0, Math.min(4, snap.crisisTier - 1))] ?? 'I';
      const modeLabel = (snap.assisted ? '辅助局 · ' : snap.protocol?.config.practice ? '复盘 · ' : '') +
        (snap.protocol ? '逆火协议 '+snap.protocol.heat+' 热' : snap.mode === 'zen' ? '禅意解压' : `肉鸽危机${tierLabel}`);
      const scoreNum = Math.max(0, Math.floor(snap.score));
      const title = snap.victoryAchieved
        ? `我在《霓虹爆裂》${modeLabel}通关拿到 ${scoreNum} 分！快来挑战`
        : `我在《霓虹爆裂》${modeLabel}打到第 ${snap.wave} 波，得分 ${scoreNum}！来比比谁更强`;
      if (wx && typeof wx.shareAppMessage === 'function') {
        try {
          wx.shareAppMessage({ title });
        } catch {
          wx.showToast?.({ title: '请点击右上角「···」转发给好友', icon: 'none' });
        }
      } else {
        wx?.showToast?.({ title: '请在微信客户端内分享给好友', icon: 'none' });
      }
    },
  });

  const saved=loadCheckpoint<{runId:string;payload?:string;pendingRank?:GameSnapshot;link?:LinkStamp}>();
  if (saved) {
    const validId=typeof saved.runId==='string' && !!saved.runId;
    if (validId && saved.pendingRank?.phase==='GAME_OVER') {
      const result=saved.pendingRank;
      if (COHESION?validPreviewPendingRank(result,saved.runId):
        ((result.mode==='zen' || result.mode==='roguelite') && (!result.protocol || result.protocol.config))) {
        rankManager.recordRun(result,profileManager.getProfile(),saved.runId);
      }
      clearCheckpoint();
    } else if(validId && typeof saved.payload==='string' &&
       engine.restoreCheckpoint(saved.payload)) {
      runId=saved.runId;
      engine.bindRun(runId);
      bridge?.restore(saved.link,engine.getSnapshot());
      adManager.resetRunCaps(runId);
      passiveAds.beginRun(runId);
      firstCast=!engine.getSnapshot().overdriveArmed;
      hud.pauseOnRecovery();
    } else clearCheckpoint();
  }

  const aimTouch = new AimTouch();
  let hidden = false;
  let lastTs = Date.now();
  let dirtyRender = true;
  let interruptedAudio = false;
  const press=new GuestPress();
  const menuButtons={
    buttonAt:(x:number,y:number)=>hud.buttonAt(x,y),
    tap:(x:number,y:number)=>{
      const tapped=hud.handleTapScreen(x,y);
      if(tapped)synth.playUiClick();
      return tapped;
    },
  };
  if (marks && preview) practice = new preview.PracticeDeck({
   advance:plan=>{hud.confirmFreshStart(()=>{
    recordPendingScore();
    engine.startGame(plan.mode,{crisisTier:plan.mode==='roguelite'?hud.preferredCrisis:1,promptStarter:plan.mode==='roguelite'});
    newRun(plan);return true;
   });},
   fit:()=>{
    renderer.setTrainingCourt(practice?.mode==='zen'?'zen':practice?.mode==='crisis'?'crisis':null);
    dirtyRender=true;applyViewport();
   },
   pause:paused=>synth.setPaused(paused||hidden||interruptedAudio),
   click:()=>{synth.unlock();synth.playUiClick();},
   launch:()=>synth.playLaunch(),
   event:ev=>{renderer.handleEvent(ev);synth.handleEvent(ev);},
   drawField:(alternate,dt,snap)=>renderer.render(alternate,dt,snap),
  },marks);

  // Reuse the menu press guard on guide cards and skip buttons. The aiming gesture
  // still goes through the real engine and the regular checkpoint path.
  const guideButtons={
    buttonAt:(x:number,y:number)=>hud.coachButtonAt(x,y),
    tap:(x:number,y:number)=>{
      const screen = hud.coachButtonAt(x, y)?.startsWith('screen:');
      const before=engine.getSnapshot();
      const tapped=hud.handleTapScreen(x,y);
      const after=engine.getSnapshot();
      if (tapped && (screen || before.phase !== after.phase || before.rerollsLeft !== after.rerollsLeft ||
          before.overdriveArmed !== after.overdriveArmed || before.overdriveCharge !== after.overdriveCharge)) checkpoint();
      return tapped;
    },
  };
  const onTouchStart = (ev: WxTouchEvent): void => {
    dirtyRender = true;
    const touch = ev.changedTouches?.[0] ?? ev.touches?.[0];
    if (press.held || (ev.touches?.length ?? 0) > 1 || (ev.changedTouches?.length ?? 0) > 1 ||
        (aimTouch.active && touch?.identifier !== aimTouch.id)) {
      onTouchCancel();
      return;
    }
    if (!touch || aimTouch.active || hud.hero.pressed || hidden || adManager.isShowing() || passiveAds.isShowing()) return;
    if(practice?.isShowing){
      if(press.begin(practice,touch)||!practice.canAim())return;
      const p=renderer.clientToLogical(touch.clientX,touch.clientY);
      if (aimTouch.begin(touch, p) && aimTouch.point) practice.aim(p.x, p.y);
      return;
    }
    if(engine.getSnapshot().phase==='MENU'||hud.onHub){press.begin(menuButtons,touch);return;}
    if(acceptedAudioGesture)synth.unlock();
    if (press.begin(guideButtons,touch)) return;
    if (hud.hero.begin(touch.clientX,touch.clientY,touch.identifier)) return;
    if (hud.handleTapScreen(touch.clientX, touch.clientY)) {
      checkpoint();
      return;
    }
    const snap = engine.getSnapshot();
    if (hud.inspector.isOpen) {
      hud.inspector.close();
      return;
    }
    if (hud.isBlockingPlayfield(snap) || snap.phase !== 'AIMING') return;
    const pos = renderer.clientToLogical(touch.clientX, touch.clientY);
    if (!aimTouch.begin(touch, pos)) return;
    hud.inspector.beginPress(
      touch.identifier,
      touch.clientX,
      touch.clientY,
      pos.x,
      pos.y,
      engine.board.tiles,
      snap,
    );
    if (aimTouch.point) {
      engine.updateAim(pos.x, pos.y);
    }
  };

  const onTouchMove = (ev: WxTouchEvent): void => {
    if (press.held) {press.move(ev.touches ?? []);if(!press.held)dirtyRender=true;return;}
    const activeTouchId = aimTouch.id;
    if (activeTouchId === null) return;
    if ((ev.touches?.length ?? 0) > 1) { onTouchCancel(); return; }
    dirtyRender = true;
    const touch = ev.touches?.find((t) => t.identifier === activeTouchId) ?? ev.changedTouches?.find((t)=>t.identifier===activeTouchId);
    if (!touch) { onTouchCancel(); return; }
    const pos = aimTouch.move(touch, renderer.clientToLogical(touch.clientX, touch.clientY));
    if(practice?.isShowing){
      if (pos) practice.aim(pos.x, pos.y); else practice.cancelAim();
      return;
    }
    if (hud.inspector.onMove(activeTouchId, touch.clientX, touch.clientY)) {
      engine.cancelAim();
      return;
    }
    const snap = engine.getSnapshot();
    if (snap.phase !== 'AIMING' || hud.isBlockingPlayfield(snap)) return;
    if (pos) {
      engine.updateAim(pos.x, pos.y);
    } else {
      engine.cancelAim();
    }
  };

  const onTouchEnd = (ev: WxTouchEvent): void => {
    dirtyRender = true;
    const changed = ev.changedTouches ?? [];
    if (changed.length !== 1 || ev.touches?.some(t => t.identifier !== changed[0]!.identifier)) {
      onTouchCancel();
      return;
    }
    onGesture();
    if (press.held) {press.release(changed);return;}
    hud.hero.end(changed[0]!.identifier);
    const endedId = aimTouch.id;
    if (endedId === null) return;
    const ended = changed[0]!;
    if (ended.identifier !== endedId) { onTouchCancel(); return; }
    const pos = aimTouch.release(ended, renderer.clientToLogical(ended.clientX, ended.clientY));
    if(practice?.isShowing){
      if (pos) practice.fire(pos.x, pos.y); else practice.cancelAim();
      return;
    }
    if (hud.inspector.isPending) {
      // A slow frame must not turn a completed long press into a launch.
      hud.inspector.onMove(endedId, ended.clientX, ended.clientY);
      hud.inspector.tick();
    }
    if (hud.inspector.endPress(endedId)) {
      engine.cancelAim();
      return;
    }
    const snap = engine.getSnapshot();
    if (snap.phase !== 'AIMING' || hud.isBlockingPlayfield(snap)) {
      engine.cancelAim();
      return;
    }
    if (pos) {
      engine.updateAim(pos.x, pos.y);
      checkpoint();
      const line=engine.aimPreview;
      if (engine.launchAim()) {
        if(COHESION)renderer.startInk(snap);
        bridge?.fired(snap, line);
        synth.playLaunch();
      }
    } else {
      engine.cancelAim();
    }
  };

  const onTouchCancel = (): void => {
    press.cancel();practice?.cancelAim();
    dirtyRender=true;
    aimTouch.cancel();
    hud.hero.end();
    hud.inspector.cancel();
    engine.cancelAim();
  };

  if (wx) {
    wx.onMemoryWarning?.(()=>{
      stats?.warn();
      // Don't write a transient system condition into a player's preferences.
      memoryLimited=true;
      synth.relieveMemory();
      renderer.setHeroEffects(true,true,true);
      dirtyRender=true;
    });
    wx.onTouchStart?.(onTouchStart);
    wx.onTouchMove?.(onTouchMove);
    wx.onTouchEnd?.(onTouchEnd);
    wx.onTouchCancel?.(onTouchCancel);
    wx.onHide?.(() => {
      hidden = true;
      stats?.pause();
      passiveAds.setHidden(true);
      onTouchCancel();
      if(practice?.isShowing)practice.hide();else checkpoint();
      synth.setPaused(true);
      profileManager.syncAuthButton(null);
      social?.hide();
    });
    wx.onShow?.(() => {
      const resumed=hidden;
      hidden = false;
      if(resumed)void social?.resume();
      // If the host stopped RAF in the background, its time must not advance
      // the original, frame-sensitive volley on the first frame back.
      if(COHESION&&resumed)lastTs=Date.now();
      dirtyRender = true;
      passiveAds.setHidden(false);
      applyViewport();
      practice?.show();
      synth.setPaused(!acceptedAudioGesture||interruptedAudio||!!practice?.isPaused);
    });
    wx.onAudioInterruptionBegin?.(() => {
      interruptedAudio=true;
      synth.setPaused(true);
    });
    wx.onAudioInterruptionEnd?.(() => {
      interruptedAudio=false;
      synth.setPaused(!acceptedAudioGesture||hidden||!!practice?.isPaused);
    });
    let resizeSettleTimer: ReturnType<typeof setTimeout> | null = null;
    wx.onWindowResize?.((res) => {
      if (COHESION || hud.coach.active || press.held || aimTouch.active) onTouchCancel();
      const rw = res?.windowWidth ?? res?.size?.windowWidth;
      const rh = res?.windowHeight ?? res?.size?.windowHeight;
      applyViewport(rw && rh ? { width: rw, height: rh } : undefined);
      if (resizeSettleTimer !== null) clearTimeout(resizeSettleTimer);
      resizeSettleTimer = setTimeout(() => {
        resizeSettleTimer = null;
        applyViewport();
      }, 120);
    });
    try {
      wx.showShareMenu?.({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline'],
      });
      wx.onShareAppMessage?.(() => ({
        title: '霓虹爆裂 · 弹珠肉鸽，一发清屏超解压！',
      }));
      wx.onShareTimeline?.(() => ({
        title: '霓虹爆裂 · 弹珠肉鸽解压小游戏',
      }));
    } catch {
      // Ignore outside WeChat share runtime
    }
  }

  const ctx = canvas.getContext('2d');
  lastTs = Date.now();
  let lastRenderTs = 0;
  let viewportCheckFrame = 0;
  let renderErrorMsg = '';
  let hudErrorMsg = '';
  const loop = (): void => {
    const now = Date.now();
    if (hidden) {
      lastTs = now;
      requestAnimationFrame(loop);
      return;
    }

    if(practice?.isShowing){
      synth.setEnergy(0);
      synth.setScore(scoreForPractice(practice.mode??(practice.onBoard?'encore':null)));
      const dt=Math.min(.05,Math.max(0,(now-lastTs)/1000));
      lastTs=now;dirtyRender=false;
      try {
        if(ctx)practice.render(ctx,{...renderer.getLayoutMetrics(),...insets},dt);
      } catch {
        practice.closeAfterError();
        wx?.showToast?.({title:'练习暂不可用，原记录保留',icon:'none'});
      }
      requestAnimationFrame(loop);
      return; // A practice run never reaches the original save/reward/rank callbacks.
    }

    const snapBefore = engine.getSnapshot();
    const playing = !adManager.isShowing() && !hud.isBlockingPlayfield(snapBefore);
    // Throttle static menus/modals to ~24fps to cut idle CPU while keeping touch instant.
    const isActiveGameplay = playing && (snapBefore.phase === 'FIRING' || snapBefore.phase === 'AIMING');
    if (!isActiveGameplay && !dirtyRender && now - lastRenderTs < (effectiveReduced()?80:42)) {
      requestAnimationFrame(loop);
      return;
    }
    dirtyRender = false;
    lastRenderTs = now;

    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;

    viewportCheckFrame++;
    if (viewportCheckFrame >= 30) {
      viewportCheckFrame = 0;
      const curWin = getWindowMetrics();
      const curMetrics = renderer.getLayoutMetrics();
      if (
        Math.abs(curWin.windowWidth - curMetrics.cssWidth) > 2 ||
        Math.abs(curWin.windowHeight - curMetrics.cssHeight) > 2
      ) {
        applyViewport();
      }
    }

    if (hud.inspector.tick(now)) {
      engine.cancelAim();
    }
    if (stats) {
      if (playing && snapBefore.phase==='FIRING') stats.sample(now,snapBefore.ballsInFlight);
      else stats.pause();
    }
    if (playing) {
      try {
        engine.update(dt);
      } catch (err) {
        if (!renderErrorMsg) {
          const e = err instanceof Error ? `${eName(err)}: ${err.message}\n${(err.stack || '').slice(0, 260)}` : String(err);
          renderErrorMsg = `ENGINE ERR: ${e}`;
          console.error('[minigame]', renderErrorMsg);
        }
      }
    }
    const snap = engine.getSnapshot();
    // Do not replace the scene recording halfway through a volley. Only the
    // phase-locked supporting parts change intensity while balls are flying.
    if(snap.phase!=='FIRING'||hud.onHub)synth.setScore(scoreForGame(snap,hud.onHub,hud.browsingCollection));
    synth.setEnergy(playing?combatEnergy(snap):0);
    if (snap.phase!==lastPhase) {
      if (lastPhase==='FIRING') firstCast=true;
      lastPhase=snap.phase;
      dirtyRender = true;
      checkpoint();
    }
    hud.coach.setAim(engine.aimPreview,aimTouch.active);
    bridge?.aim(snap,engine.aimPreview,aimTouch.active);
    hud.hero.setAim(engine.aimPreview.valid ? engine.aimPreview.angle : null);
    try {
      renderer.render(engine, dt, snap, snap.phase==='MENU'||hud.onHub);
    } catch (err) {
      if (!renderErrorMsg) {
        const e = err instanceof Error ? `${eName(err)}: ${err.message}\n${(err.stack || '').slice(0, 260)}` : String(err);
        renderErrorMsg = `RENDER ERR: ${e}`;
        console.error('[minigame]', renderErrorMsg);
      }
    }
    if (ctx) {
      try {
        const m = renderer.getLayoutMetrics();
        hud.render(ctx, snap, { ...m, ...insets });
        if (stats) stats.painted(Date.now());
        if (hud.collectionVisible && !COHESION && !adManager.isShowing()) {
          // Only use the spare space below the sheet, never shrink the controls.
          const top=Math.ceil(m.offsetY + 640*m.scale + 8);
          const height=Math.floor(m.cssHeight - insets.safeBottom - top - 8);
          const width=Math.min(360, Math.floor(m.cssWidth)-32);
          passiveAds.update('collection', height>=64 && width>=280
            ? {left:Math.floor((m.cssWidth-width)/2),top,width,height} : undefined);
        } else passiveAds.update(snap.phase==='GAME_OVER' ? 'results' : 'other');
      } catch (err) {
        if (!hudErrorMsg) {
          const e = err instanceof Error ? `${eName(err)}: ${err.message}\n${(err.stack || '').slice(0, 260)}` : String(err);
          hudErrorMsg = `HUD ERR: ${e}`;
          console.error('[minigame]', hudErrorMsg);
        }
      }
      if (WX_TRIAL) {
        const artErrs = getArtLoadErrors();
        const audioErr = synth.getLastError();
        if (renderErrorMsg || hudErrorMsg || artErrs.length > 0 || audioErr) {
          const m = renderer.getLayoutMetrics();
          ctx.save();
          ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
          const msg =
            renderErrorMsg ||
            hudErrorMsg ||
            (audioErr ? `AUDIO ERR: ${audioErr}` : `ART ERR: ${artErrs.slice(0, 4).join(' | ')}`);
          const lines = msg.split('\n').slice(0, 6);
          const bx = Math.max(10, m.offsetX + 8);
          const by = m.offsetY + 44;
          const bw = Math.min(m.cssWidth - 20, 320);
          const bh = 18 + lines.length * 15;
          ctx.fillStyle = 'rgba(140, 12, 32, 0.92)';
          ctx.fillRect(bx, by, bw, bh);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          for (let i = 0; i < lines.length; i++) {
            ctx.fillText(lines[i]!.slice(0, 52), bx + 6, by + 8 + i * 15);
          }
          ctx.restore();
        }
      }
    }
    requestAnimationFrame(loop);
  };

  function eName(err: Error): string {
    return err.name || 'Error';
  }

  requestAnimationFrame(loop);
}
