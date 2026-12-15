import {
  getSafeLayoutInsets,
  getWindowMetrics,
  getWx,
  installWxStorageShim,
  type WxTouchEvent,
} from './wxShim';

import { WX_TRIAL } from '../game/protocol';
import { WxTrialStats } from './wxTrialStats';
import { recordWeekly } from './wxWeekly';
import { BOARD_HEIGHT, BOARD_WIDTH, LAUNCH_Y, type GameEvent, type GameSnapshot } from '../game/types';
import { GameEngine } from '../game/engine';
import { computeMetaBonuses } from '../game/meta';
import { NeonRenderer } from '../render/renderer';
import { getArtLoadErrors } from '../render/artAssets';
import { WxAudioPlayer } from './wxAudio';
import { COMBAT_RULESET, LEGACY_COMBAT_RULESET } from '../game/ruleset';
import { enablePrivateWxStorage } from './wxStorage';
import { createRunOrigin, isRunOrigin, WX_BUILD_POLICY, type WxRunOrigin } from './wxRunPolicy';
import { WxPassiveAds } from './wxPassiveAds';
import { WxRewardedAdManager } from './wxAd';
import { WxLeaderboardManager } from './wxRank';
import {
  backupCurrentCheckpoint, checkpointHasData, clearCheckpoint, loadCheckpoint,
  readWxText, saveCheckpoint, writeWxText,
} from './wxCheckpoint';
import { wxCollection } from './wxCollection';
import { wxCareer } from './wxCareer';
import { WxCanvasHud } from './wxHud';
import { WxSixWaveHud } from './wxSixWaveHud';

declare const __WX_P1_SHORT__: boolean;
const P1_SHORT = typeof __WX_P1_SHORT__ !== 'undefined' && __WX_P1_SHORT__;

function bootstrapWeChatMinigame(): void {
  const stats=WX_TRIAL ? new WxTrialStats() : undefined;
  const wx = getWx();
  if (WX_BUILD_POLICY.scope === 'private') enablePrivateWxStorage();
  if (!installWxStorageShim()) {
    wx?.showToast?.({ title: '隔离存档不可用，未读取旧数据', icon: 'none' });
    return;
  }
  if (stats) wx?.onMemoryWarning?.(()=>stats.warn());
  const canvas = wx
    ? wx.createCanvas()
    : (document.getElementById('game-canvas') as HTMLCanvasElement);

  let win = getWindowMetrics();
  let insets = getSafeLayoutInsets(win);
  // UI control is latched before engine events; it remains latched through exit.
  let shortActive = false;
  let legacyMenuVisible = false;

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
    const topReserve = Math.max(insets.safeTop + 6, insets.menuBottom + 6) + (shortActive ? 61 : 38);
    const bottomReserve = insets.safeBottom + 46;
    renderer.setViewportPadding(topReserve, bottomReserve);
    renderer.resize(cssW, cssH, dpr);
  };
  applyViewport();

  const passiveAds = new WxPassiveAds();
  const adManager = new WxRewardedAdManager(undefined,()=>passiveAds.rewarded());
  const rankManager = new WxLeaderboardManager(WX_BUILD_POLICY);
  const localProfile = { nickName: '本机玩家', avatarUrl: '', authorized: false };
  const synth = new WxAudioPlayer(false);
  let runId = '';
  let origin: WxRunOrigin | null = null;
  let protectCheckpoint = false;
  let firstCast = true;
  let lastPhase = 'MENU';
  let pendingScore = false;
  let hud: WxCanvasHud;

  const engine = new GameEngine((ev: GameEvent) => {
    if (shortActive) {
      renderer.handleEvent(ev);
      synth.handleEvent(ev);
      return; // No legacy reward, ranking, ads or checkpoint from a practice event.
    }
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
      recordWeekly(result, origin);
      if (origin?.scope === 'ranked') wxCollection.grantRun(result,runId);
      wxCareer.recordRun(result, runId, origin?.scope ?? 'legacy');
      pendingScore = !protectCheckpoint && result.canRevive && adManager.canShow('revive_shield');
      if (pendingScore && !saveCheckpoint({ runId, origin, pendingRank: result })) pendingScore = false;
      if (!pendingScore) {
        rankManager.recordRun(result, origin, runId);
        clearActiveCheckpoint();
      }
    }
  }, undefined, { read: readWxText, write: writeWxText },
  WX_BUILD_POLICY.scope === 'private' ? () => origin?.seasonId ?? null : undefined);
  // Only the explicitly enabled private entry point adopts the new combat
  // rules. A standalone C build still handles storage, but cannot rank legacy
  // physics as a new-rules run before P0-A has been integrated.
  const p0Engine = engine as GameEngine & {
    useCombatRuleset?: (ruleset: typeof COMBAT_RULESET) => boolean;
    readonly checkpointRuleset?: string;
    readonly checkpointIsLegacy?: boolean;
  };
  const usesCurrentRules = WX_BUILD_POLICY.scope === 'private' && p0Engine.useCombatRuleset?.(COMBAT_RULESET) === true;
  const shortAvailable = P1_SHORT && usesCurrentRules;
  const isShortHome = (snapshot: GameSnapshot) => shortAvailable && !legacyMenuVisible && snapshot.phase === 'MENU';
  const usesShortSurface = (snapshot: GameSnapshot) => shortActive || isShortHome(snapshot);
  engine.enableHeroReactions();
  synth.setMuted(engine.getSnapshot().muted);
  synth.setBgmMuted(bgmMuted);
  // Defer audio context creation & PCM baking past first frame to keep code injection fast.
  if (typeof setTimeout === 'function') {
    setTimeout(() => {
      if (!hidden && !engine.getSnapshot().muted) synth.unlock();
    }, 180);
  }

  if (rankManager.isProtocolUnlocked() || engine.getSnapshot().protocolUnlocked) {
    // Both old permanent flags came from verified Crisis V victories.
    engine.setUnlockedTier(5);
    engine.unlockProtocol();
  }

  function clearActiveCheckpoint(): void {
    if (!shortActive && !protectCheckpoint) clearCheckpoint();
  }

  function recordPendingScore() {
    if (shortActive || !pendingScore) return;
    rankManager.recordRun(engine.getSnapshot(), origin, runId);
    pendingScore = false;
    clearActiveCheckpoint();
  }
  function checkpoint() {
    if (shortActive || !runId || protectCheckpoint) return;
    const payload = engine.saveCheckpoint();
    if (payload && !saveCheckpoint({ runId, origin, payload })) {
      wx?.showToast?.({ title: '本次未保存，上次存档仍保留', icon: 'none' });
    }
  }

  function newRun(startedAt = Date.now()) {
    if (shortActive) return;
    if (protectCheckpoint) {
      if (backupCurrentCheckpoint()) protectCheckpoint = false;
      else wx?.showToast?.({ title: '旧存档保留，新局暂不保存', icon: 'none' });
    }
    clearActiveCheckpoint();
    origin = usesCurrentRules ? createRunOrigin(WX_BUILD_POLICY.scope, startedAt) : null;
    runId = startedAt.toString(36) + '-' + Math.random().toString(36).slice(2,10);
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
    ...(shortAvailable ? { onOpenSixWaveHome: () => {
      legacyMenuVisible = false;
      dirtyRender = true;
    } } : {}),
    runId:()=>runId, adManager,
    trialStats:stats,
    onStartProtocol: config => {
      const startedAt = Date.now();
      recordPendingScore();
      if(!engine.startProtocol(config)) return false;
      synth.unlock(); synth.playUiClick(); newRun(startedAt);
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
      const startedAt = Date.now();
      synth.unlock();
      synth.playUiClick();
      recordPendingScore();
      engine.startGame(mode, { crisisTier, promptStarter: mode === 'roguelite' });
      newRun(startedAt);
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
      clearActiveCheckpoint();
      runId = '';
      const finished=engine.getSnapshot().phase==='GAME_OVER';
      engine.returnToMenu();
      origin = null;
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
    getLocalRanks: (mode, source, season) => rankManager.getLocalEntries(mode, source, season),
    hasFriendRankSupport: () => rankManager.hasFriendRankSupport(),
    isFriendSyncEnabled: () => rankManager.isFriendSyncEnabled(),
    setFriendSyncEnabled: enabled => rankManager.setFriendSyncEnabled(enabled),
    canConfirmFriendSync: () => typeof wx?.showModal === 'function',
    confirmFriendSync: onConfirm => wx?.showModal?.({
      title: '本次加入好友榜？',
      content: '只在你打开好友榜时，同步当季本机正式最佳成绩并读取同榜好友成绩。可随时退出；重开游戏后默认仅本机。已同步的记录不会自动删除。',
      confirmText: '加入',
      cancelText: '仅本机',
      success: result => { if (result?.confirm) onConfirm(); },
    }),
    requestFriendRank: (mode, w, h) => rankManager.requestFriendRender(mode, w, h),
    getFriendRankCanvas: () => rankManager.getSharedCanvas(),
    getRunOrigin: () => origin,
    getCombatRulesetLabel: () => p0Engine.checkpointRuleset ?? LEGACY_COMBAT_RULESET,
    getMetaState: () => engine.getMetaState(),
    getAffinityPerks: () => computeMetaBonuses(engine.getMetaState()).affinityPerks,
    getPlayerProfile: () => localProfile,
    getPlayerAvatarImage: () => null,
    syncAuthButtonRect: () => {},
  });

  const shortHud = new WxSixWaveHud({
    start: () => {
      if (!shortAvailable || shortActive || engine.getSnapshot().phase !== 'MENU') return;
      shortActive = true;
      if (!engine.startSixWavePractice()) { shortActive = false; return; }
      shortHud.reset();
      legacyMenuVisible = false;
      synth.unlock();
      synth.setPaused(false);
      synth.playUiClick();
      applyViewport();
    },
    pick: id => {
      if (shortActive && engine.chooseSixWavePractice(id)) synth.playUiClick();
    },
    retry: () => {
      if (!shortActive || !engine.replaySixWavePractice()) return;
      shortHud.reset();
      synth.setPaused(false);
      synth.playUiClick();
    },
    abandon: () => {
      if (!shortActive || !engine.settleSixWavePractice()) return;
      shortHud.reset();
      synth.setPaused(false);
    },
    home: () => {
      if (!shortActive) return;
      engine.returnToMenu(); // The practice exit is not the legacy onReturnMenu handler.
      shortActive = false;
      legacyMenuVisible = false;
      lastPhase = 'MENU'; // Do not persist an unrelated old checkpoint on this transition.
      shortHud.reset();
      synth.setPaused(false);
      applyViewport();
    },
    legacy: () => { if (!shortActive) legacyMenuVisible = true; },
    pause: paused => { synth.setPaused(paused); },
    finishShot: () => { if (shortActive) engine.quickFinishVolley(); },
  });

  const saved = loadCheckpoint<{ runId?: unknown; origin?: unknown; payload?: unknown; pendingRank?: GameSnapshot }>();
  const savedOrigin = isRunOrigin(saved?.origin) && saved.origin.scope === WX_BUILD_POLICY.scope &&
    saved.origin.startedAt <= Date.now() ? saved.origin : null;
  const validId = typeof saved?.runId === 'string' && !!saved.runId;
  const settled = saved?.pendingRank;
  if (usesCurrentRules && saved && validId && savedOrigin && settled?.phase === 'GAME_OVER' &&
      (settled.mode === 'zen' || settled.mode === 'roguelite') &&
      Number.isSafeInteger(settled.score) && settled.score >= 0 &&
      Number.isSafeInteger(settled.wave) && settled.wave >= 1 &&
      (!settled.protocol || (settled.protocol.config && typeof settled.protocol.config.levels === 'object' &&
        Array.isArray(settled.protocol.config.buffs)))) {
    rankManager.recordRun(settled, savedOrigin, saved.runId as string);
    clearActiveCheckpoint();
  } else if (saved && validId && typeof saved.payload === 'string' && engine.restoreCheckpoint(saved.payload)) {
    runId = saved.runId as string;
    origin = usesCurrentRules && p0Engine.checkpointRuleset === COMBAT_RULESET &&
      !p0Engine.checkpointIsLegacy ? savedOrigin : null;
    if (!origin) protectCheckpoint = !backupCurrentCheckpoint();
    engine.bindRun(runId);
    adManager.resetRunCaps(runId);
    passiveAds.beginRun(runId);
    firstCast = !engine.getSnapshot().overdriveArmed;
    hud.pauseOnRecovery();
  } else if (checkpointHasData()) {
    protectCheckpoint = true;
    wx?.showToast?.({ title: '旧存档暂不能恢复，原件已保留', icon: 'none' });
  }

  let activeTouchId: number | null = null;
  let hidden = false;
  let dirtyRender = true;

  const shortPlayablePoint = (p: { x: number; y: number }) =>
    p.x >= 0 && p.x <= BOARD_WIDTH && p.y >= 0 && p.y <= BOARD_HEIGHT;
  const onTouchStart = (ev: WxTouchEvent): void => {
    dirtyRender = true;
    const touch = ev.changedTouches?.[0] ?? ev.touches?.[0];
    if (!touch || activeTouchId !== null || hidden) return;
    const initial = engine.getSnapshot();
    if (usesShortSurface(initial)) {
      if (shortHud.tap(touch.clientX, touch.clientY)) return;
      if (!shortActive || initial.phase !== 'AIMING' || shortHud.blocks(initial)) return;
      const p = renderer.clientToLogical(touch.clientX, touch.clientY);
      if (!shortPlayablePoint(p)) return;
      activeTouchId = touch.identifier;
      if (p.y < LAUNCH_Y - 12) engine.updateAim(p.x, p.y);
      return; // Never send a short-run touch through the legacy inspector.
    }
    if (hud.hero.pressed || adManager.isShowing() || passiveAds.isShowing()) return;
    synth.unlock();
    if (hud.hero.begin(touch.clientX,touch.clientY,touch.identifier)) return;
    if (hud.handleTapScreen(touch.clientX, touch.clientY)) {
      activeTouchId = null;
      if (!usesShortSurface(engine.getSnapshot())) checkpoint();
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
    if (shortActive) {
      const snapshot = engine.getSnapshot();
      if (snapshot.phase !== 'AIMING' || shortHud.blocks(snapshot)) return;
      const p = renderer.clientToLogical(touch.clientX, touch.clientY);
      if (shortPlayablePoint(p) && p.y < LAUNCH_Y - 10) engine.updateAim(p.x, p.y);
      else engine.cancelAim();
      return;
    }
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
    if (!shortActive) for (const t of ev.changedTouches ?? []) hud.hero.end(t.identifier);
    if (activeTouchId === null) return;
    const ended = ev.changedTouches?.find((t) => t.identifier === activeTouchId);
    if (!ended) return;
    const endedId = activeTouchId;
    activeTouchId = null;
    if (shortActive) {
      const snapshot = engine.getSnapshot();
      const p = renderer.clientToLogical(ended.clientX, ended.clientY);
      if (snapshot.phase === 'AIMING' && !shortHud.blocks(snapshot) && shortPlayablePoint(p) && p.y < LAUNCH_Y - 10) {
        engine.updateAim(p.x, p.y);
        engine.launchAim();
      } else engine.cancelAim();
      return;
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
    if (!shortActive) {
      hud.hero.end();
      hud.inspector.cancel();
    }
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
      const snapshot = engine.getSnapshot();
      if (!usesShortSurface(snapshot)) passiveAds.setHidden(true);
      onTouchCancel();
      if (shortActive) {
        if (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING') shortHud.setPaused(true);
      } else if (!isShortHome(snapshot)) checkpoint();
      synth.setPaused(true);
    });
    wx.onShow?.(() => {
      hidden = false;
      dirtyRender = true;
      const snapshot = engine.getSnapshot();
      if (!usesShortSurface(snapshot)) passiveAds.setHidden(false);
      applyViewport();
      synth.setPaused(shortActive && shortHud.isPaused);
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
    const playing = usesShortSurface(snapBefore)
      ? shortActive && !shortHud.blocks(snapBefore)
      : !adManager.isShowing() && !hud.isBlockingPlayfield(snapBefore);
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

    if (!usesShortSurface(snapBefore) && hud.inspector.tick(now)) {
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
      if (!usesShortSurface(snap)) checkpoint();
    }
    if (!usesShortSurface(snap)) hud.hero.setAim(engine.aimPreview.valid ? engine.aimPreview.angle : null);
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
        if (usesShortSurface(snap)) {
          shortHud.render(ctx, { ...m, ...insets }, snap, engine.board.tiles);
        } else {
          hud.render(ctx, snap, { ...m, ...insets });
          if (hud.collectionVisible && !adManager.isShowing()) {
            // Only use the spare space below the sheet, never shrink the controls.
            const top=Math.ceil(m.offsetY + 640*m.scale + 8);
            const height=Math.floor(m.cssHeight - insets.safeBottom - top - 8);
            const width=Math.min(360, Math.floor(m.cssWidth)-32);
            passiveAds.update('collection', height>=64 && width>=280
              ? {left:Math.floor((m.cssWidth-width)/2),top,width,height} : undefined);
          } else passiveAds.update(snap.phase==='GAME_OVER' ? 'results' : 'other');
        }
        if (stats) stats.painted(Date.now());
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
