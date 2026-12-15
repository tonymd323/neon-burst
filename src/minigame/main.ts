import {
  getSafeLayoutInsets,
  getWindowMetrics,
  getWx,
  installWxStorageShim,
  type WxTouchEvent,
} from './wxShim';

// Must install wx storage bridge before GameEngine reads persisted progress.
installWxStorageShim();

import { WX_TRIAL } from '../game/protocol';
import { WxTrialStats } from './wxTrialStats';
import { recordWeekly } from './wxWeekly';
import { LAUNCH_Y, type GameEvent, type GameSnapshot } from '../game/types';
import { GameEngine } from '../game/engine';
import { computeMetaBonuses } from '../game/meta';
import { NeonRenderer } from '../render/renderer';
import { getArtLoadErrors } from '../render/artAssets';
import { WxAudioPlayer } from './wxAudio';
import { WxProfileManager } from './wxProfile';
import { WxPassiveAds } from './wxPassiveAds';
import { WxRewardedAdManager } from './wxAd';
import { WxLeaderboardManager } from './wxRank';
import { clearCheckpoint, loadCheckpoint, readWxText, saveCheckpoint, writeWxText } from './wxCheckpoint';
import { wxCollection } from './wxCollection';
import { wxCareer } from './wxCareer';
import { WxCanvasHud } from './wxHud';

function bootstrapWeChatMinigame(): void {
  const stats=WX_TRIAL ? new WxTrialStats() : undefined;
  const wx = getWx();
  if (stats) wx?.onMemoryWarning?.(()=>stats.warn());
  const canvas = wx
    ? wx.createCanvas()
    : (document.getElementById('game-canvas') as HTMLCanvasElement);

  let win = getWindowMetrics();
  let insets = getSafeLayoutInsets(win);

  const renderer = new NeonRenderer(canvas);
  const effectKey = 'neon_wx_reduced_fx';
  let reduced = readWxText(effectKey)==='1';
  const flashKey = 'neon_wx_reduce_flashes';
  let reduceFlashes = readWxText(flashKey)==='1';
  const bgmMuteKey = 'neon_wx_bgm_muted';
  let bgmMuted = readWxText(bgmMuteKey)==='1';
  renderer.setHeroEffects(true,reduced,reduceFlashes);
  const applyViewport = (override?: { width?: number; height?: number }): void => {
    win = getWindowMetrics();
    insets = getSafeLayoutInsets(win);
    const cssW = override?.width && override.width > 0 ? override.width : win.windowWidth;
    const cssH = override?.height && override.height > 0 ? override.height : win.windowHeight;
    const dpr = Math.min(2, Math.max(1, win.pixelRatio || 2));
    const topReserve = Math.max(insets.safeTop + 6, insets.menuBottom + 6) + 38;
    const bottomReserve = insets.safeBottom + 46;
    renderer.setViewportPadding(topReserve, bottomReserve);
    renderer.resize(cssW, cssH, dpr);
  };
  applyViewport();

  const passiveAds = new WxPassiveAds();
  const adManager = new WxRewardedAdManager(undefined,()=>passiveAds.rewarded());
  const rankManager = new WxLeaderboardManager();
  const profileManager = new WxProfileManager((profile) => {
    rankManager.backfillPlayerProfile(profile.nickName, profile.avatarUrl);
  });
  const synth = new WxAudioPlayer(false);
  let runId = '';
  let firstCast = true;
  let lastPhase = 'MENU';
  let pendingScore = false;
  let hud: WxCanvasHud;

  const engine = new GameEngine((ev: GameEvent) => {
    hud?.hero.event(ev,firstCast);
    if (ev.type==='overdrive_cast') firstCast=false;
    if (ev.type==='tier_victory') rankManager.markVictory(engine.getSnapshot());
    renderer.handleEvent(ev);
    synth.handleEvent(ev);
    if (ev.type === 'game_over') {
      const result=engine.getSnapshot();
      const eligible=result.score>0 && !result.protocol?.config.practice;
      if (eligible) adManager.finishRun();
      passiveAds.finishRun(eligible && result.defeatReason!=='manual_settle' && !result.assisted);
      recordWeekly(result);
      wxCollection.grantRun(result,runId);
      wxCareer.recordRun(result,runId);
      pendingScore=result.canRevive && adManager.canShow('revive_shield');
      if (pendingScore && !saveCheckpoint({runId,pendingRank:result})) pendingScore=false;
      if (!pendingScore) {
        rankManager.recordRun(result,profileManager.getProfile(),runId);
        clearCheckpoint();
      }
    }
  });
  engine.enableHeroReactions();
  synth.setMuted(engine.getSnapshot().muted);
  synth.setBgmMuted(bgmMuted);
  // Defer audio context creation & PCM baking past first frame to keep code injection fast.
  if (typeof setTimeout === 'function') {
    setTimeout(() => {
      if (!hidden && !engine.getSnapshot().muted) synth.unlock();
    }, 180);
  }

  if (rankManager.isProtocolUnlocked()) engine.unlockProtocol();

  function recordPendingScore() {
    if (!pendingScore) return;
    rankManager.recordRun(engine.getSnapshot(),profileManager.getProfile(),runId);
    pendingScore=false;
    clearCheckpoint();
  }
  function checkpoint() {
    if (!runId) return;
    const payload=engine.saveCheckpoint();
    if (payload && !saveCheckpoint({runId,payload})) {
      clearCheckpoint();
      wx?.showToast?.({title:'本局未能保存',icon:'none'});
    }
  }
  function newRun() {
    clearCheckpoint();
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
    runId:()=>runId, adManager,
    trialStats:stats,
    onStartProtocol: config => {
      recordPendingScore();
      if(!engine.startProtocol(config)) return false;
      synth.unlock(); synth.playUiClick(); newRun();
      return true;
    },
    onChooseProtocol:id=>{ if(engine.chooseProtocol(id)) synth.playUiClick(); },
    bgmMuted:()=>bgmMuted,
    toggleBgm:()=>{
      bgmMuted = !bgmMuted;
      if ('setBgmMuted' in synth) synth.setBgmMuted(bgmMuted);
      writeWxText(bgmMuteKey, bgmMuted ? '1' : '0');
    },
    getBestHeat:core=>rankManager.getBestHeat(core),
    reduced:()=>reduced,
    toggleEffects:()=>{
      reduced=!reduced;
      renderer.setHeroEffects(true,reduced,reduceFlashes);
      writeWxText(effectKey,reduced?'1':'0');
    },
    reduceFlashes:()=>reduceFlashes,
    toggleFlashes:()=>{
      reduceFlashes=!reduceFlashes;
      renderer.setHeroEffects(true,reduced,reduceFlashes);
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
      recordPendingScore();
      clearCheckpoint();
      runId='';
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

  const saved=loadCheckpoint<{runId:string;payload?:string;pendingRank?:GameSnapshot}>();
  if (saved) {
    const validId=typeof saved.runId==='string' && !!saved.runId;
    if (validId && saved.pendingRank?.phase==='GAME_OVER') {
      const result=saved.pendingRank;
      if ((result.mode==='zen' || result.mode==='roguelite') && (!result.protocol || result.protocol.config)) {
        rankManager.recordRun(result,profileManager.getProfile(),saved.runId);
      }
      clearCheckpoint();
    } else if(validId && typeof saved.payload==='string' &&
       engine.restoreCheckpoint(saved.payload)) {
      runId=saved.runId;
      engine.bindRun(runId);
      adManager.resetRunCaps(runId);
      passiveAds.beginRun(runId);
      firstCast=!engine.getSnapshot().overdriveArmed;
      hud.pauseOnRecovery();
    } else clearCheckpoint();
  }

  let activeTouchId: number | null = null;
  let hidden = false;
  let dirtyRender = true;

  const onTouchStart = (ev: WxTouchEvent): void => {
    dirtyRender = true;
    const touch = ev.changedTouches?.[0] ?? ev.touches?.[0];
    if (!touch || activeTouchId!==null || hud.hero.pressed || hidden || adManager.isShowing() || passiveAds.isShowing()) return;
    synth.unlock();
    if (hud.hero.begin(touch.clientX,touch.clientY,touch.identifier)) return;
    if (hud.handleTapScreen(touch.clientX, touch.clientY)) {
      activeTouchId = null;
      checkpoint();
      return;
    }
    const snap = engine.getSnapshot();
    if (hud.inspector.isOpen) {
      hud.inspector.close();
      activeTouchId = null;
      return;
    }
    if (hud.isBlockingPlayfield(snap) || snap.phase !== 'AIMING') return;
    const pos = renderer.clientToLogical(touch.clientX, touch.clientY);
    activeTouchId = touch.identifier;
    hud.inspector.beginPress(
      touch.identifier,
      touch.clientX,
      touch.clientY,
      pos.x,
      pos.y,
      engine.board.tiles,
      snap,
    );
    if (pos.y < LAUNCH_Y - 12) {
      engine.updateAim(pos.x, pos.y);
    }
  };

  const onTouchMove = (ev: WxTouchEvent): void => {
    if (activeTouchId === null) return;
    dirtyRender = true;
    const touch = ev.touches?.find((t) => t.identifier === activeTouchId) ?? ev.changedTouches?.find((t)=>t.identifier===activeTouchId);
    if (!touch) return;
    if (hud.inspector.onMove(activeTouchId, touch.clientX, touch.clientY)) {
      engine.cancelAim();
      return;
    }
    const snap = engine.getSnapshot();
    if (snap.phase !== 'AIMING' || hud.isBlockingPlayfield(snap)) return;
    const pos = renderer.clientToLogical(touch.clientX, touch.clientY);
    if (pos.y < LAUNCH_Y - 10) {
      engine.updateAim(pos.x, pos.y);
    } else {
      engine.cancelAim();
    }
  };

  const onTouchEnd = (ev: WxTouchEvent): void => {
    dirtyRender = true;
    for (const t of ev.changedTouches ?? []) hud.hero.end(t.identifier);
    if (activeTouchId === null) return;
    const ended = ev.changedTouches?.find((t) => t.identifier === activeTouchId);
    if (!ended) return;
    const endedId = activeTouchId;
    activeTouchId = null;
    if (hud.inspector.endPress(endedId)) {
      engine.cancelAim();
      return;
    }
    const snap = engine.getSnapshot();
    if (snap.phase !== 'AIMING' || hud.isBlockingPlayfield(snap)) {
      engine.cancelAim();
      return;
    }
    const pos = renderer.clientToLogical(ended.clientX, ended.clientY);
    if (pos.y < LAUNCH_Y - 10) {
      engine.updateAim(pos.x, pos.y);
      checkpoint();
      engine.launchAim();
    } else {
      engine.cancelAim();
    }
  };

  const onTouchCancel = (): void => {
    activeTouchId = null;
    hud.hero.end();
    hud.inspector.cancel();
    engine.cancelAim();
  };

  if (wx) {
    wx.onTouchStart?.(onTouchStart);
    wx.onTouchMove?.(onTouchMove);
    wx.onTouchEnd?.(onTouchEnd);
    wx.onTouchCancel?.(onTouchCancel);
    wx.onHide?.(() => {
      hidden = true;
      stats?.pause();
      passiveAds.setHidden(true);
      onTouchCancel();
      checkpoint();
      synth.setPaused(true);
      profileManager.syncAuthButton(null);
    });
    wx.onShow?.(() => {
      hidden = false;
      dirtyRender = true;
      passiveAds.setHidden(false);
      applyViewport();
      synth.setPaused(false);
    });
    wx.onAudioInterruptionBegin?.(() => {
      synth.setPaused(true);
    });
    wx.onAudioInterruptionEnd?.(() => {
      synth.setPaused(false);
    });
    let resizeSettleTimer: ReturnType<typeof setTimeout> | null = null;
    wx.onWindowResize?.((res) => {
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
  let lastTs = Date.now();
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

    const snapBefore = engine.getSnapshot();
    const playing = !adManager.isShowing() && !hud.isBlockingPlayfield(snapBefore);
    // Throttle static menus/modals to ~24fps to cut idle CPU while keeping touch instant.
    const isActiveGameplay = playing && (snapBefore.phase === 'FIRING' || snapBefore.phase === 'AIMING');
    if (!isActiveGameplay && !dirtyRender && now - lastRenderTs < 42) {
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
    if (snap.phase!==lastPhase) {
      if (lastPhase==='FIRING') firstCast=true;
      lastPhase=snap.phase;
      dirtyRender = true;
      checkpoint();
    }
    hud.hero.setAim(engine.aimPreview.valid ? engine.aimPreview.angle : null);
    try {
      renderer.render(engine, dt, snap);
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
        if (hud.collectionVisible && !adManager.isShowing()) {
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

bootstrapWeChatMinigame();
