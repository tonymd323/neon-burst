import type { GameMode, GamePhase, GameSnapshot, PerkDef, PerkId } from '../game/types';

export interface HudCallbacks {
  onStartMode: (mode: GameMode) => void;
  onReturnMenu: () => void;
  onToggleMute: () => void;
  onToggleFastForward: () => void;
  onRecall: () => void;
  onOverdrive: () => void;
  onSelectPerk: (id: PerkId) => void;
}

interface PerkSlotRefs {
  button: HTMLButtonElement;
  icon: HTMLSpanElement;
  name: HTMLSpanElement;
  level: HTMLSpanElement;
  desc: HTMLSpanElement;
  perkId: PerkId | null;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function formatNumber(n: number): string {
  return Math.max(0, Math.floor(n)).toLocaleString('en-US');
}

export class GameHUD {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private readonly topBar: HTMLDivElement;
  private readonly wavePill: HTMLDivElement;
  private readonly waveValue: HTMLElement;
  private readonly scoreValue: HTMLElement;
  private readonly bestValue: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;

  private readonly comboPill: HTMLDivElement;

  private readonly bottomWrap: HTMLDivElement;
  private readonly firingControls: HTMLDivElement;
  private readonly ffBtn: HTMLButtonElement;
  private readonly recallBtn: HTMLButtonElement;
  private readonly overdriveBtn: HTMLButtonElement;
  private readonly overdriveFill: HTMLSpanElement;
  private readonly overdriveLabel: HTMLSpanElement;

  private readonly menuModal: HTMLDivElement;
  private readonly menuBestBadge: HTMLDivElement;

  private readonly perkModal: HTMLDivElement;
  private readonly perkSlots: PerkSlotRefs[] = [];

  private readonly gameOverModal: HTMLDivElement;
  private readonly gameOverMode: HTMLDivElement;
  private readonly overWaveValue: HTMLElement;
  private readonly overScoreValue: HTMLElement;
  private readonly overBestValue: HTMLElement;
  private readonly overMaxComboValue: HTMLElement;

  private currentMode: GameMode = 'roguelite';
  private popFlip = false;

  private prevPhase: GamePhase | null = null;
  private prevMode: GameMode | null = null;
  private prevWave = -1;
  private prevScore = -1;
  private prevBest = -1;
  private prevCombo = -1;
  private prevComboVisible: boolean | null = null;
  private prevMaxCombo = -1;
  private prevMuted: boolean | null = null;
  private prevFastForward: boolean | null = null;
  private prevRecallEmphasized: boolean | null = null;
  private prevOverdrivePct = -1;
  private prevOverdriveReady: boolean | null = null;
  private prevOverdriveArmed: boolean | null = null;
  private prevDanger: boolean | null = null;
  private prevPerkKey = '';

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    // 1. Top HUD bar
    this.topBar = el('div', 'hud-top is-hidden');
    const stats = el('div', 'hud-stats');

    this.wavePill = el('div', 'stat-pill is-wave');
    this.wavePill.append(el('span', 'stat-label', '波次'));
    this.waveValue = el('strong', 'stat-value', '1');
    this.wavePill.append(this.waveValue);

    const scorePill = el('div', 'stat-pill is-score');
    scorePill.append(el('span', 'stat-label', '分数'));
    this.scoreValue = el('strong', 'stat-value', '0');
    scorePill.append(this.scoreValue);

    const bestPill = el('div', 'stat-pill is-best');
    bestPill.append(el('span', 'stat-label', '最高'));
    this.bestValue = el('strong', 'stat-value', '0');
    bestPill.append(this.bestValue);

    stats.append(this.wavePill, scorePill, bestPill);

    const actions = el('div', 'hud-actions');
    this.muteBtn = el('button', 'icon-btn', '🔊');
    this.muteBtn.type = 'button';
    this.muteBtn.setAttribute('aria-label', '切换静音');
    this.muteBtn.addEventListener('click', () => {
      this.muteBtn.blur();
      this.callbacks.onToggleMute();
    });

    this.menuBtn = el('button', 'icon-btn', '☰');
    this.menuBtn.type = 'button';
    this.menuBtn.setAttribute('aria-label', '返回主菜单');
    this.menuBtn.addEventListener('click', () => {
      this.menuBtn.blur();
      this.callbacks.onReturnMenu();
    });

    actions.append(this.muteBtn, this.menuBtn);
    this.topBar.append(stats, actions);

    // 2. Floating animated Combo pill
    this.comboPill = el('div', 'combo-pill', 'COMBO ×2');

    // 3. Bottom controls (Firing Utility + Overdrive)
    this.bottomWrap = el('div', 'hud-bottom is-hidden');
    this.firingControls = el('div', 'firing-controls');

    this.ffBtn = el('button', 'pill-btn ff-btn', '⏩ 2.5× 加速');
    this.ffBtn.type = 'button';
    this.ffBtn.addEventListener('click', () => {
      this.ffBtn.blur();
      this.callbacks.onToggleFastForward();
    });

    this.recallBtn = el('button', 'pill-btn recall-btn', '⏬ 一键召回');
    this.recallBtn.type = 'button';
    this.recallBtn.addEventListener('click', () => {
      this.recallBtn.blur();
      this.callbacks.onRecall();
    });

    this.firingControls.append(this.ffBtn, this.recallBtn);

    this.overdriveBtn = el('button', 'overdrive-btn');
    this.overdriveBtn.type = 'button';
    this.overdriveBtn.disabled = true;
    this.overdriveFill = el('span', 'overdrive-fill');
    this.overdriveLabel = el('span', 'overdrive-label', '🔥 霓虹超载 0%');
    this.overdriveBtn.append(this.overdriveFill, this.overdriveLabel);
    this.overdriveBtn.addEventListener('click', () => {
      this.overdriveBtn.blur();
      this.callbacks.onOverdrive();
    });

    this.bottomWrap.append(this.firingControls, this.overdriveBtn);

    // 4. Start Menu Modal
    this.menuModal = el('div', 'modal-overlay menu-modal');
    this.menuModal.setAttribute('aria-hidden', 'true');
    const menuCard = el('div', 'modal-card');

    const menuHeader = el('div', 'menu-header');
    menuHeader.append(
      el('div', 'menu-kicker', 'NEON BURST · 百球狂潮'),
      el('h1', 'menu-title', '《霓虹爆裂》'),
      el('p', 'menu-subtitle', '百球连锁粉碎 · 极致解压手游'),
    );
    this.menuBestBadge = el('div', 'menu-best-badge is-hidden', '🏆 历史最高 0');
    menuHeader.append(this.menuBestBadge);

    const modeList = el('div', 'mode-list');
    modeList.append(
      this.createModeCard(
        'roguelite',
        'is-roguelite',
        '⚡ 霓虹闯关 (Roguelite)',
        '进阶挑战',
        '每3波3选1词条进化，每5波挑战巨型晶核',
      ),
      this.createModeCard(
        'zen',
        'is-zen',
        '🫧 禅意无尽 (Zen 解压)',
        '爽快解压',
        '开局30球爽快扫荡，触底免费脉冲护盾清屏',
      ),
    );

    const menuHint = el('div', 'menu-hint', '按住拖动瞄准，松手百球倾泻');
    menuCard.append(menuHeader, modeList, menuHint);
    this.menuModal.append(menuCard);

    // 5. Perk Select Modal
    this.perkModal = el('div', 'modal-overlay perk-modal');
    this.perkModal.setAttribute('aria-hidden', 'true');
    const perkWrap = el('div', 'modal-card');
    const perkHeader = el('div', 'perk-header');
    perkHeader.append(
      el('h2', 'perk-title', '⚡ 词条进化 · 3选1'),
      el('p', 'perk-subtitle', '点击词条立即装备并进入下一波'),
    );

    const perkList = el('div', 'perk-list');
    for (let i = 0; i < 3; i += 1) {
      const slot = this.createPerkSlot();
      this.perkSlots.push(slot);
      perkList.append(slot.button);
    }
    perkWrap.append(perkHeader, perkList);
    this.perkModal.append(perkWrap);

    // 6. Game Over Modal
    this.gameOverModal = el('div', 'modal-overlay gameover-modal');
    this.gameOverModal.setAttribute('aria-hidden', 'true');
    const overWrap = el('div', 'modal-card');
    const overPanel = el('div', 'gameover-panel');

    const overHeader = el('div', 'gameover-header');
    overHeader.append(el('h2', 'gameover-title', '霓虹崩解'));
    this.gameOverMode = el('div', 'gameover-mode', '霓虹闯关 (Roguelite)');
    overHeader.append(this.gameOverMode);

    const overGrid = el('div', 'gameover-grid');
    this.overWaveValue = this.appendSummaryCell(overGrid, '抵达波次', '1', false);
    this.overScoreValue = this.appendSummaryCell(overGrid, '最终得分', '0', false);
    this.overBestValue = this.appendSummaryCell(overGrid, '历史最高', '0', true);
    this.overMaxComboValue = this.appendSummaryCell(overGrid, '最高连击', '×0', false);

    const overActions = el('div', 'gameover-actions');
    const retryBtn = el('button', 'action-btn is-primary', '再来一局');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => {
      retryBtn.blur();
      this.callbacks.onStartMode(this.currentMode);
    });

    const switchBtn = el('button', 'action-btn is-secondary', '切换模式');
    switchBtn.type = 'button';
    switchBtn.addEventListener('click', () => {
      switchBtn.blur();
      this.callbacks.onReturnMenu();
    });

    overActions.append(retryBtn, switchBtn);
    overPanel.append(overHeader, overGrid, overActions);
    overWrap.append(overPanel);
    this.gameOverModal.append(overWrap);

    this.root.append(
      this.topBar,
      this.comboPill,
      this.bottomWrap,
      this.menuModal,
      this.perkModal,
      this.gameOverModal,
    );
  }

  private createModeCard(
    mode: GameMode,
    variantClass: string,
    title: string,
    tag: string,
    desc: string,
  ): HTMLButtonElement {
    const btn = el('button', `mode-card ${variantClass}`);
    btn.type = 'button';
    btn.dataset.mode = mode;

    const head = el('div', 'mode-card-head');
    head.append(el('span', 'mode-name', title), el('span', 'mode-tag', tag));
    btn.append(head, el('p', 'mode-desc', desc));
    btn.addEventListener('click', () => {
      btn.blur();
      this.callbacks.onStartMode(mode);
    });
    return btn;
  }

  private createPerkSlot(): PerkSlotRefs {
    const button = el('button', 'perk-card');
    button.type = 'button';
    const icon = el('span', 'perk-icon');
    const body = el('div', 'perk-body');
    const row = el('div', 'perk-row');
    const name = el('span', 'perk-name');
    const level = el('span', 'perk-level');
    row.append(name, level);
    const desc = el('p', 'perk-desc');
    body.append(row, desc);
    button.append(icon, body);

    const slot: PerkSlotRefs = { button, icon, name, level, desc, perkId: null };
    button.addEventListener('click', () => {
      button.blur();
      if (slot.perkId) {
        this.callbacks.onSelectPerk(slot.perkId);
      }
    });
    return slot;
  }

  private appendSummaryCell(
    grid: HTMLElement,
    label: string,
    initialValue: string,
    highlight: boolean,
  ): HTMLElement {
    const cell = el('div', highlight ? 'summary-cell is-highlight' : 'summary-cell');
    const valueEl = el('strong', 'summary-value', initialValue);
    cell.append(el('span', 'summary-label', label), valueEl);
    grid.append(cell);
    return valueEl;
  }

  sync(snapshot: GameSnapshot): void {
    this.currentMode = snapshot.mode;

    if (snapshot.phase !== this.prevPhase) {
      this.prevPhase = snapshot.phase;
      this.root.dataset.phase = snapshot.phase;

      const showTop = snapshot.phase !== 'MENU' && snapshot.phase !== 'GAME_OVER';
      this.topBar.classList.toggle('is-hidden', !showTop);

      const showBottom = snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING';
      this.bottomWrap.classList.toggle('is-hidden', !showBottom);

      const isFiring = snapshot.phase === 'FIRING';
      this.firingControls.classList.toggle('is-visible', isFiring);

      this.setModalOpen(this.menuModal, snapshot.phase === 'MENU');
      this.setModalOpen(this.perkModal, snapshot.phase === 'PERK_SELECT');
      this.setModalOpen(this.gameOverModal, snapshot.phase === 'GAME_OVER');
    }

    if (snapshot.mode !== this.prevMode) {
      this.prevMode = snapshot.mode;
      this.gameOverMode.textContent =
        snapshot.mode === 'zen' ? '禅意无尽 (Zen 解压)' : '霓虹闯关 (Roguelite)';
    }

    if (snapshot.wave !== this.prevWave) {
      this.prevWave = snapshot.wave;
      const waveText = String(snapshot.wave);
      this.waveValue.textContent = waveText;
      this.overWaveValue.textContent = waveText;
    }

    if (snapshot.score !== this.prevScore) {
      this.prevScore = snapshot.score;
      const scoreText = formatNumber(snapshot.score);
      this.scoreValue.textContent = scoreText;
      this.overScoreValue.textContent = scoreText;
    }

    if (snapshot.bestScore !== this.prevBest) {
      this.prevBest = snapshot.bestScore;
      const bestText = formatNumber(snapshot.bestScore);
      this.bestValue.textContent = bestText;
      this.overBestValue.textContent = bestText;
      this.menuBestBadge.textContent = `🏆 历史最高 ${bestText}`;
      this.menuBestBadge.classList.toggle('is-hidden', snapshot.bestScore <= 0);
    }

    if (snapshot.maxCombo !== this.prevMaxCombo) {
      this.prevMaxCombo = snapshot.maxCombo;
      this.overMaxComboValue.textContent = `×${Math.max(0, Math.floor(snapshot.maxCombo))}`;
    }

    if (snapshot.dangerWarning !== this.prevDanger) {
      this.prevDanger = snapshot.dangerWarning;
      this.wavePill.classList.toggle('is-danger', snapshot.dangerWarning);
    }

    if (snapshot.muted !== this.prevMuted) {
      this.prevMuted = snapshot.muted;
      this.muteBtn.textContent = snapshot.muted ? '🔇' : '🔊';
      this.muteBtn.classList.toggle('is-muted', snapshot.muted);
    }

    const comboVisible =
      (snapshot.phase === 'AIMING' || snapshot.phase === 'FIRING') && snapshot.combo >= 2;
    if (comboVisible !== this.prevComboVisible || snapshot.combo !== this.prevCombo) {
      this.prevComboVisible = comboVisible;
      const comboIncreased = snapshot.combo > this.prevCombo;
      this.prevCombo = snapshot.combo;

      this.comboPill.classList.toggle('is-visible', comboVisible);
      if (comboVisible) {
        this.comboPill.textContent = `COMBO ×${snapshot.combo}`;
        this.comboPill.classList.toggle('is-hot', snapshot.combo >= 20);
        if (comboIncreased) {
          this.popFlip = !this.popFlip;
          this.comboPill.classList.toggle('pop-a', this.popFlip);
          this.comboPill.classList.toggle('pop-b', !this.popFlip);
        }
      }
    }

    if (snapshot.fastForward !== this.prevFastForward) {
      this.prevFastForward = snapshot.fastForward;
      this.ffBtn.classList.toggle('is-active', snapshot.fastForward);
    }

    const recallEmphasized = snapshot.phase === 'FIRING' && snapshot.firingElapsed >= 1.8;
    if (recallEmphasized !== this.prevRecallEmphasized) {
      this.prevRecallEmphasized = recallEmphasized;
      this.recallBtn.classList.toggle('is-emphasized', recallEmphasized);
    }

    const pct = Math.max(0, Math.min(100, Math.floor(snapshot.overdriveCharge)));
    if (
      pct !== this.prevOverdrivePct ||
      snapshot.overdriveReady !== this.prevOverdriveReady ||
      snapshot.overdriveArmed !== this.prevOverdriveArmed
    ) {
      this.prevOverdrivePct = pct;
      this.prevOverdriveReady = snapshot.overdriveReady;
      this.prevOverdriveArmed = snapshot.overdriveArmed;

      this.overdriveBtn.classList.toggle('is-armed', snapshot.overdriveArmed);
      this.overdriveBtn.classList.toggle(
        'is-ready',
        snapshot.overdriveReady && !snapshot.overdriveArmed,
      );

      if (snapshot.overdriveArmed) {
        this.overdriveFill.style.width = '100%';
        this.overdriveLabel.textContent = '🔥 黄金火球已蓄能！';
        this.overdriveBtn.disabled = true;
      } else if (snapshot.overdriveReady) {
        this.overdriveFill.style.width = '100%';
        this.overdriveLabel.textContent = '🔥 霓虹超载 · 点击释放！';
        this.overdriveBtn.disabled = false;
      } else {
        this.overdriveFill.style.width = `${pct}%`;
        this.overdriveLabel.textContent = `🔥 霓虹超载 ${pct}%`;
        this.overdriveBtn.disabled = true;
      }
    }

    const perkKey =
      snapshot.phase === 'PERK_SELECT'
        ? snapshot.perkChoices
            .map((choice) => `${choice.id}:${snapshot.perks[choice.id] ?? 0}`)
            .join('|')
        : '';
    if (perkKey !== this.prevPerkKey) {
      this.prevPerkKey = perkKey;
      this.syncPerks(snapshot.perkChoices, snapshot.perks);
    }
  }

  private setModalOpen(modal: HTMLElement, open: boolean): void {
    modal.classList.toggle('is-open', open);
    modal.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  private syncPerks(choices: PerkDef[], perks: Record<PerkId, number>): void {
    for (let i = 0; i < this.perkSlots.length; i += 1) {
      const slot = this.perkSlots[i];
      const choice = choices[i];
      if (!choice) {
        slot.perkId = null;
        slot.button.classList.add('is-hidden');
        continue;
      }
      const currentLevel = perks[choice.id] ?? 0;
      const nextLevel = Math.min(currentLevel + 1, choice.maxStacks);
      slot.perkId = choice.id;
      slot.button.classList.remove('is-hidden');
      slot.icon.textContent = choice.icon;
      slot.name.textContent = choice.name;
      slot.level.textContent =
        nextLevel >= choice.maxStacks ? `Lv.${nextLevel} MAX` : `Lv.${nextLevel}`;
      slot.desc.textContent = choice.description;
    }
  }
}
