import './ui/styles.css';
import { LAUNCH_Y, type GameEvent, type GameMode, type PerkId } from './game/types';
import { GameEngine } from './game/engine';
import { NeonRenderer } from './render/renderer';
import { SoundSynth } from './audio/synth';
import { GameHUD } from './ui/hud';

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

let renderer: NeonRenderer | null = null;
let synth: SoundSynth | null = null;

const engine = new GameEngine((ev: GameEvent) => {
  renderer?.handleEvent(ev);
  synth?.handleEvent(ev);
});

const activeRenderer = new NeonRenderer(canvas);
const activeSynth = new SoundSynth(engine.getSnapshot().muted);
renderer = activeRenderer;
synth = activeSynth;

let activePointerId: number | null = null;

const hud = new GameHUD(hudRoot, {
  onStartMode: (mode: GameMode) => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    activePointerId = null;
    engine.startGame(mode);
    hud.sync(engine.getSnapshot());
  },
  onReturnMenu: () => {
    activeSynth.unlock();
    activeSynth.playUiClick();
    activePointerId = null;
    engine.returnToMenu();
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
  const phase = engine.getSnapshot().phase;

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
      engine.startGame('roguelite');
    } else if (phase === 'FIRING') {
      ev.preventDefault();
      activeSynth.unlock();
      activeSynth.playUiClick();
      engine.toggleFastForward();
    } else if (phase === 'GAME_OVER') {
      ev.preventDefault();
      activeSynth.unlock();
      activeSynth.playUiClick();
      engine.startGame(engine.getSnapshot().mode);
    }
  }
});

let lastTime = performance.now();

function frame(now: number): void {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(Math.max(rawDt, 0), 0.05);

  engine.update(dt);
  activeRenderer.render(engine, dt);
  hud.sync(engine.getSnapshot());

  requestAnimationFrame(frame);
}

hud.sync(engine.getSnapshot());
requestAnimationFrame(frame);
