import './ui/styles.css';
import {
  LAUNCH_Y,
  type BallSkinId,
  type BossEventId,
  type CircuitSlotIndex,
  type CubePowerId,
  type EquipId,
  type GameEvent,
  type GameMode,
  type GameSnapshot,
  type HeroId,
  type JourneyMilestoneId,
  type ParagonBranchId,
  type PerkId,
  type StarterCoreId,
  type TacticalDrinkId,
  type WeaponRemodelId,
} from './game/types';
import { GameEngine } from './game/engine';
import { TutorialTracker } from './game/tutorial';
import { NeonRenderer } from './render/renderer';
import { SoundSynth } from './audio/synth';
import { GameHUD } from './ui/hud';
import { AccountClient, type AccountUser } from './net/api';
import { ProgressSync } from './net/progress';
import { getActiveStorageSeasonId } from './game/season';

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing required element #${id}`);
  }
  return element as T;
}

const stageFrame = getRequiredElement<HTMLDivElement>('stage-frame');
const canvas = getRequiredElement<HTMLCanvasElement>('game-canvas');
const hudRoot = getRequiredElement<HTMLDivElement>('hud-root');

const accountClient = new AccountClient();
const tutorialTracker = new TutorialTracker();
let lastTutorialCheckKey = '';
let renderer: NeonRenderer | null = null;
let synth: SoundSynth | null = null;
let hudRef: GameHUD | null = null;
let pendingLastRunUpload: GameSnapshot | null = null;
let runSeason = getActiveStorageSeasonId();

async function uploadRunToCloud(snapshot: GameSnapshot): Promise<void> {
  if (!hudRef) return;
  if (snapshot.score <= 0) {
    pendingLastRunUpload = null;
    if (!accountClient.isLoggedIn()) {
      hudRef.setCloudRankStatus('🌍 得分为 0 暂不上榜，登录账号可保存进度并查看全球榜', true);
    } else {
      hudRef.setCloudRankStatus('🏁 本局得分为 0，未计入赛季榜单', false);
    }
    return;
  }
  if (!accountClient.isLoggedIn()) {
    pendingLastRunUpload = snapshot;
    hudRef.setCloudRankStatus('🌍 登录后可将本局战绩计入全球榜', true);
    return;
  }

  pendingLastRunUpload = null;
  hudRef.setCloudRankStatus('☁️ 正在上传战绩至全球排行榜...', false);

  const owner = accountClient.getUser()?.id;
  const res = await accountClient.submitScore({
    seasonId: runSeason,
    mode: snapshot.mode,
    score: snapshot.score,
    wave: snapshot.wave,
    crisisTier: snapshot.crisisTier,
    starterCore: snapshot.starterCore ?? '',
    topPerks: snapshot.topPerksSummary,
    maxCombo: snapshot.maxCombo,
    victory: snapshot.victoryAchieved,
    durationSec: Math.max(1, snapshot.runDurationSec),
  });

  if (owner !== accountClient.getUser()?.id) return;
  if (!res.accepted) {
    hudRef.setCloudRankStatus(`⚠️ ${res.error ?? '暂未同步'}`, false);
    return;
  }

  if (typeof res.unlockedTier === 'number') {
    engine.setUnlockedTier(res.unlockedTier);
  }
  const latestUser = accountClient.getUser();
  if (latestUser) {
    engine.syncCloudBestScores(latestUser.bestScores.roguelite, latestUser.bestScores.zen);
  }
  hudRef.setAccountUser(latestUser);
  hudRef.sync(engine.getSnapshot());
  const rankStr = res.rank ? `全球排名 #${res.rank}` : '已记录';
  const pbStr = res.newPersonalBest ? ' · 🎉 新纪录！' : '';
  hudRef.setCloudRankStatus(`🌍 ${rankStr}${pbStr}`, false);
}

const engine = new GameEngine((ev: GameEvent) => {
  if (engine.finishingVolley) return;
  renderer?.handleEvent(ev);
  if (ev.type === 'core_damage') hudRef?.showDamage(ev);
  synth?.handleEvent(ev);
  if (ev.type === 'game_over') {
    void progress.flush();
    void uploadRunToCloud(engine.getSnapshot());
  }
}, accountClient.getUser()?.id ?? null);

const progress = new ProgressSync(engine, accountClient, status => {
  hudRef?.setSyncStatus(status);
  hudRef?.setAccountUser(accountClient.getUser());
  if (status === 'saved') {
    hudRef?.sync(engine.getSnapshot());
    hudRef?.refreshMetaIfOpen();
  }
});
progress.bind();

async function applyLogin(user: AccountUser): Promise<void> {
  if (accountClient.getUser()?.id !== user.id) return;
  progress.bind();
  engine.setUnlockedTier(user.unlockedTier);
  engine.syncCloudBestScores(user.bestScores.roguelite, user.bestScores.zen);
  hud.setAccountUser(user);
  hud.sync(engine.getSnapshot());
  hud.refreshMetaIfOpen();
  await progress.flush();
  if (accountClient.getUser()?.id !== user.id) return;
  if (pendingLastRunUpload && engine.getSnapshot().phase === 'GAME_OVER') {
    void uploadRunToCloud(pendingLastRunUpload);
  } else {
    void accountClient.retryScores().then(() => hud.setAccountUser(accountClient.getUser()));
  }
}

const activeRenderer = new NeonRenderer(canvas);
const activeSynth = new SoundSynth(engine.getSnapshot().muted);
renderer = activeRenderer;
synth = activeSynth;

let activePointerId: number | null = null;

const hud = new GameHUD(hudRoot, {
  onStartMode: (mode: GameMode, crisisTier: number) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    activePointerId = null;
    pendingLastRunUpload = null;
    runSeason = getActiveStorageSeasonId();
    engine.startGame(mode, {
      crisisTier,
      promptStarter: mode === 'roguelite',
    });
    hud.sync(engine.getSnapshot());
  },
  onSelectStarter: (id: StarterCoreId) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.selectStarterCore(id);
    hud.sync(engine.getSnapshot());
  },
  onSelectBossEvent: (id: BossEventId) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.selectBossEvent(id);
    hud.sync(engine.getSnapshot());
  },
  onContinueEndless: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.continueEndlessAbyss();
    hud.sync(engine.getSnapshot());
  },
  onSettleVictory: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.settleVictory();
    hud.sync(engine.getSnapshot());
  },
  onSettleRun: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    activePointerId = null;
    engine.settleCurrentRun();
    hud.sync(engine.getSnapshot());
  },
  onSelectRemodel: (id: WeaponRemodelId) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.selectWeaponRemodel(id);
    hud.sync(engine.getSnapshot());
  },
  onSetCircuitSlot: (slotIndex: CircuitSlotIndex, perkId: PerkId | null) => {
    activeSynth.unlock();
    const ok = engine.setCircuitSlot(slotIndex, perkId);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
    }
    return ok;
  },
  onReturnMenu: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    activePointerId = null;
    engine.returnToMenu();
    void progress.flush();
    hud.sync(engine.getSnapshot());
  },
  onToggleMute: () => {
    activeSynth.unlock();
    const nextMuted = !engine.getSnapshot().muted;
    engine.setMuted(nextMuted);
    activeSynth.setMuted(nextMuted);
    if (!nextMuted) {
      activeSynth.playUiClick();
    }
    hud.sync(engine.getSnapshot());
  },
  onToggleFastForward: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.toggleFastForward();
    hud.sync(engine.getSnapshot());
  },
  onQuickFinish: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.quickFinishVolley();
    hud.sync(engine.getSnapshot());
  },
  onRecall: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.recallBalls();
    hud.sync(engine.getSnapshot());
  },
  onOverdrive: () => {
    activeSynth.unlock();
    if (engine.activateOverdrive()) {
      activeSynth.playUiClick();
    }
    hud.sync(engine.getSnapshot());
  },
  onSelectPerk: (id: PerkId) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    engine.selectPerk(id);
    hud.sync(engine.getSnapshot());
  },
  onRerollPerks: () => {
    activeSynth.unlock();
    if (engine.rerollPerks()) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
    }
  },
  onOpenAuth: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    hud.openAuthModal();
  },
  onAuthRegister: async (username: string, password: string) => {
    const res = await accountClient.register(username, password);
    if (!res.ok || !res.user) {
      return res.error ?? '注册失败';
    }
    await applyLogin(res.user);
    return null;
  },
  onAuthLogin: async (username: string, password: string) => {
    const res = await accountClient.login(username, password);
    if (!res.ok || !res.user) {
      return res.error ?? '登录失败';
    }
    await applyLogin(res.user);
    return null;
  },
  onLogout: async () => {
    const owner = accountClient.getUser()?.id;
    await Promise.race([progress.flush(), new Promise(resolve => setTimeout(resolve, 1600))]);
    if (owner !== accountClient.getUser()?.id) return;
    accountClient.logout();
    progress.bind();
    pendingLastRunUpload = null;
    hud.setAccountUser(null);
    hud.sync(engine.getSnapshot());
    hud.refreshMetaIfOpen();
  },
  onOpenLeaderboard: (mode?: GameMode) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    hud.openLeaderboardModal(mode ?? engine.getSnapshot().mode);
  },
  onFetchLeaderboard: (mode: GameMode, seasonId?: string) =>
    accountClient.getLeaderboard(mode, seasonId),
  onDismissTutorial: (ids) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    tutorialTracker.markSeen(ids);
  },
  onResetTutorials: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    tutorialTracker.reset();
    lastTutorialCheckKey = '';
  },
  hasSeenTutorial: (id) => tutorialTracker.hasSeen(id),
  getMetaState: () => engine.getMetaState(),
  onSelectHero: (id: HeroId) => {
    activeSynth.unlock();
    const ok = engine.selectHero(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onUpgradeHero: (id: HeroId) => {
    activeSynth.unlock();
    const ok = engine.unlockOrUpgradeHero(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onEquipItem: (id: EquipId) => {
    activeSynth.unlock();
    const ok = engine.equipItem(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onUpgradeEquip: (id: EquipId) => {
    activeSynth.unlock();
    const ok = engine.unlockOrUpgradeEquip(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onReforgeEquip: (id: EquipId) => {
    activeSynth.unlock();
    const rolled = engine.reforgeEquipAffix(id);
    if (rolled) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return rolled !== null;
  },
  onToggleCubePower: (id: CubePowerId) => {
    activeSynth.unlock();
    const ok = engine.unlockOrEquipCubePower(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onAllocateParagon: (branch: ParagonBranchId) => {
    activeSynth.unlock();
    const ok = engine.allocateParagonPoint(branch);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onResetParagon: () => {
    activeSynth.unlock();
    const ok = engine.resetParagonPoints();
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onClaimJourney: (id: JourneyMilestoneId) => {
    activeSynth.unlock();
    const ok = engine.claimJourneyMilestone(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onBuyOverclockBoost: () => {
    activeSynth.unlock();
    const ok = engine.buyOverclockBoost();
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onOpenCapsules: (count: 1 | 5) => {
    activeSynth.unlock();
    const rewards = engine.openMysteryCapsules(count);
    if (rewards.length > 0) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return rewards;
  },
  onBuyOrSelectSkin: (id: BallSkinId) => {
    activeSynth.unlock();
    const ok = engine.buyOrSelectBallSkin(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onBuyDrink: (id: TacticalDrinkId, qty: number) => {
    activeSynth.unlock();
    const ok = engine.buyTacticalDrink(id, qty);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
  onToggleArmDrink: (id: TacticalDrinkId) => {
    activeSynth.unlock();
    const ok = engine.toggleArmDrink(id);
    if (ok) {
      activeSynth.playUiClick();
      hud.sync(engine.getSnapshot());
      hud.refreshMetaIfOpen();
    }
    return ok;
  },
});

hudRef = hud;
hud.setAccountUser(accountClient.getUser());
void accountClient.syncProfile().then(user => {
  if (user) return applyLogin(user);
  if (!accountClient.getUser()) {
    progress.bind();
    hud.setAccountUser(null);
  }
});
function syncOnResume(): void {
  if (!accountClient.isLoggedIn()) return;
  void progress.flush().then(() => accountClient.retryScores());
}
window.addEventListener('online', syncOnResume);
window.addEventListener('pagehide', () => void progress.flush());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) void progress.flush();
  else syncOnResume();
});

function syncCanvasSize(): void {
  const rect = stageFrame.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    activeRenderer.resize(rect.width, rect.height, window.devicePixelRatio || 1);
  }
}

const resizeObserver = new ResizeObserver(syncCanvasSize);
resizeObserver.observe(stageFrame);
window.addEventListener('resize', syncCanvasSize);
syncCanvasSize();

function releasePointer(pointerId: number): void {
  try {
    if (canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore if pointer capture is already released or unsupported.
  }
}

canvas.addEventListener('pointerdown', (ev: PointerEvent) => {
  activeSynth.unlock();
  if (activePointerId !== null) {
    return;
  }
  if (hud.isOverlayOpen()) {
    return;
  }
  if (engine.getSnapshot().phase !== 'AIMING') {
    return;
  }
  activePointerId = ev.pointerId;
  try {
    canvas.setPointerCapture(ev.pointerId);
  } catch {
    // Ignore if pointer capture is unsupported for synthetic events.
  }
  const pt = activeRenderer.clientToLogical(ev.clientX, ev.clientY);
  engine.updateAim(pt.x, pt.y);
});

canvas.addEventListener('pointermove', (ev: PointerEvent) => {
  if (activePointerId === null || ev.pointerId !== activePointerId) {
    return;
  }
  if (engine.getSnapshot().phase !== 'AIMING') {
    releasePointer(ev.pointerId);
    activePointerId = null;
    return;
  }
  const pt = activeRenderer.clientToLogical(ev.clientX, ev.clientY);
  if (pt.y > LAUNCH_Y + 10) {
    engine.cancelAim();
  } else {
    engine.updateAim(pt.x, pt.y);
  }
});

canvas.addEventListener('pointerup', (ev: PointerEvent) => {
  if (activePointerId === null || ev.pointerId !== activePointerId) {
    return;
  }
  releasePointer(ev.pointerId);
  activePointerId = null;
  if (engine.getSnapshot().phase !== 'AIMING') {
    return;
  }
  const pt = activeRenderer.clientToLogical(ev.clientX, ev.clientY);
  if (pt.y <= LAUNCH_Y + 10) {
    engine.launchAim();
  } else {
    engine.cancelAim();
  }
});

canvas.addEventListener('pointercancel', (ev: PointerEvent) => {
  if (activePointerId === null || ev.pointerId !== activePointerId) {
    return;
  }
  releasePointer(ev.pointerId);
  activePointerId = null;
  engine.cancelAim();
});

canvas.addEventListener('contextmenu', (ev: MouseEvent) => {
  ev.preventDefault();
});

window.addEventListener('keydown', (ev: KeyboardEvent) => {
  if (ev.repeat) {
    return;
  }
  if (
    document.activeElement instanceof HTMLInputElement ||
    document.activeElement instanceof HTMLTextAreaElement
  ) {
    return;
  }
  const snap = engine.getSnapshot();
  const phase = snap.phase;

  if (ev.code === 'Escape') {
    if (hud.isOverlayOpen()) {
      ev.preventDefault();
      hud.closeTopOverlay();
      return;
    }
    if (phase === 'AIMING' || phase === 'FIRING') {
      ev.preventDefault();
      activePointerId = null;
      engine.cancelAim();
      hud.togglePauseModal();
    }
    return;
  }

  if (hud.isOverlayOpen()) {
    return;
  }

  if (ev.code === 'Space') {
    if (phase === 'AIMING' || phase === 'FIRING') {
      ev.preventDefault();
      activeSynth.unlock();
      if (engine.activateOverdrive()) {
        activeSynth.playUiClick();
      }
    }
    return;
  }

  if (ev.code === 'Enter') {
    if (document.activeElement instanceof HTMLButtonElement) {
      return;
    }
    if (phase === 'MENU') {
      ev.preventDefault();
      activeSynth.unlock();
      activeSynth.playUiClick();
      engine.startGame('roguelite', { crisisTier: snap.unlockedTier, promptStarter: true });
    } else if (phase === 'FIRING') {
      ev.preventDefault();
      activeSynth.unlock();
      activeSynth.playUiClick();
      engine.toggleFastForward();
    } else if (phase === 'GAME_OVER') {
      ev.preventDefault();
      activeSynth.unlock();
      activeSynth.playUiClick();
      engine.startGame(snap.mode, {
        crisisTier: snap.crisisTier,
        promptStarter: snap.mode === 'roguelite',
      });
    }
  }
});

function maybeShowFirstEncounterTutorial(snap: GameSnapshot): void {
  if (snap.phase !== 'AIMING') {
    lastTutorialCheckKey = '';
    return;
  }
  if (hud.isOverlayOpen()) {
    return;
  }
  const key = `${snap.mode}:${snap.wave}:${engine.board.tiles.length}`;
  if (key === lastTutorialCheckKey) {
    return;
  }
  lastTutorialCheckKey = key;
  const unseen = tutorialTracker.getUnseenOnBoard(engine.board.tiles);
  if (unseen.length > 0) {
    activePointerId = null;
    engine.cancelAim();
    hud.showTutorialItems(unseen);
  }
}

let lastTime = performance.now();

function frame(now: number): void {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(Math.max(rawDt, 0), 0.05);

  const paused = hud.isGamePaused();
  if (!paused) {
    engine.update(dt);
  }
  const snap = engine.getSnapshot();
  activeRenderer.render(engine, paused ? 0 : dt, snap);
  hud.sync(snap);
  hud.tickPreviews(now * 0.001);
  maybeShowFirstEncounterTutorial(snap);

  requestAnimationFrame(frame);
}

hud.sync(engine.getSnapshot());
requestAnimationFrame(frame);
