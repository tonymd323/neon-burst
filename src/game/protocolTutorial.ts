import { readLocal, writeLocal } from './progress';
import { getActiveRelicSynergies } from './mechanics';
import type { GameSnapshot, Tile } from './types';

export type ProtocolTipId =
  | 'protocol_intro'
  | 'enemy_seal'
  | 'friendly_seal'
  | 'seal_invert'
  | 'armor_enemy'
  | 'boss_w5'
  | 'boss_w10'
  | 'boss_w15'
  | 'oath_intro'
  | 'relic_synergy';

export interface ProtocolTipDef {
  id: ProtocolTipId;
  title: string;
  body: string;
  accent: string;
  highlightColRow?: { col: number; row: number; widthCells: number; heightCells: number };
}

const STORAGE_KEY = 'nb_wx_protocol_tutorial_v1';

interface TutorialSave {
  seen: ProtocolTipId[];
  disabled: boolean;
}

const BASE_TIPS: Record<ProtocolTipId, Omit<ProtocolTipDef, 'highlightColRow'>> = {
  protocol_intro: {
    id: 'protocol_intro',
    title: '逆火协议 · 守住 15 波',
    body: '长按棋盘上任意怪，看它怕什么',
    accent: '#58f8e0',
  },
  enemy_seal: {
    id: 'enemy_seal',
    title: '橙标怪 = 陷阱！',
    body: '这回合必须打死它，不然会受罚',
    accent: '#ff8362',
  },
  friendly_seal: {
    id: 'friendly_seal',
    title: '青标怪 = 福利！',
    body: '打死这只怪，直接送你强力增益',
    accent: '#58f8e0',
  },
  seal_invert: {
    id: 'seal_invert',
    title: '紫标变坏了！',
    body: '首领把你的福利怪变陷阱了，快打死',
    accent: '#e879ff',
  },
  armor_enemy: {
    id: 'armor_enemy',
    title: '银甲怪怕反弹！',
    body: '直接打伤害减半，瞄左右墙反弹打它',
    accent: '#9bd2ff',
  },
  boss_w5: {
    id: 'boss_w5',
    title: '首领怕反弹！',
    body: '别直射！瞄左右墙反弹打裂轨守卫',
    accent: '#ff5d7d',
  },
  boss_w10: {
    id: 'boss_w10',
    title: '先清小怪！',
    body: '场上留小怪会让首领每回合回血',
    accent: '#ff5d7d',
  },
  boss_w15: {
    id: 'boss_w15',
    title: '最终首领 · 3 阶段',
    body: '先打橙标怪，最后血薄时开大招秒掉',
    accent: '#ff5d7d',
  },
  oath_intro: {
    id: 'oath_intro',
    title: '金框 = 额外挑战',
    body: '完成了送永久强化，失败扣 1 点盾/血',
    accent: '#ffcf66',
  },
  relic_synergy: {
    id: 'relic_synergy',
    title: '遗物组合生效！',
    body: '两件遗物凑成一对，触发额外特效',
    accent: '#ffdf6b',
  },
};

export class ProtocolTutorialManager {
  private seen = new Set<ProtocolTipId>();
  private disabled = false;
  private currentTip: ProtocolTipDef | null = null;

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const raw = readLocal(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<TutorialSave>;
      if (Array.isArray(parsed.seen)) {
        for (const id of parsed.seen) {
          if (typeof id === 'string' && id in BASE_TIPS) {
            this.seen.add(id as ProtocolTipId);
          }
        }
      }
      this.disabled = Boolean(parsed.disabled);
    } catch {
      // Ignore malformed storage
    }
  }

  private save(): void {
    try {
      const data: TutorialSave = { seen: [...this.seen], disabled: this.disabled };
      writeLocal(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  isDisabled(): boolean {
    return this.disabled;
  }

  setDisabled(value: boolean): void {
    this.disabled = value;
    if (value) this.currentTip = null;
    this.save();
  }

  reset(): void {
    this.seen.clear();
    this.disabled = false;
    this.currentTip = null;
    this.save();
  }

  hasSeen(id: ProtocolTipId): boolean {
    return this.seen.has(id);
  }

  getSeenCount(): number {
    return this.seen.size;
  }

  getActiveTip(): ProtocolTipDef | null {
    return this.currentTip;
  }

  dismissCurrent(): void {
    if (!this.currentTip) return;
    this.seen.add(this.currentTip.id);
    this.currentTip = null;
    this.save();
  }

  skipAll(): void {
    for (const id of Object.keys(BASE_TIPS) as ProtocolTipId[]) {
      this.seen.add(id);
    }
    this.disabled = true;
    this.currentTip = null;
    this.save();
  }

  evaluate(snapshot: GameSnapshot, tiles: readonly Tile[]): ProtocolTipDef | null {
    if (this.disabled || !snapshot.protocol) {
      this.currentTip = null;
      return null;
    }
    if (this.currentTip) {
      if (snapshot.phase !== 'AIMING' && snapshot.phase !== 'PROTOCOL_SELECT') {
        this.dismissCurrent();
      }
      return this.currentTip;
    }

    const p = snapshot.protocol;

    if (snapshot.phase === 'PROTOCOL_SELECT') {
      if (!this.seen.has('oath_intro') && p.choices.some(c => c.id === 'oath')) {
        this.currentTip = { ...BASE_TIPS.oath_intro };
        return this.currentTip;
      }
      return null;
    }

    if (snapshot.phase !== 'AIMING') return null;

    const boss = tiles.find(t => t.kind === 'boss_core');
    if (boss) {
      const bossTipId: ProtocolTipId | null =
        snapshot.wave === 5 ? 'boss_w5' : snapshot.wave === 10 ? 'boss_w10' : snapshot.wave === 15 ? 'boss_w15' : null;
      if (bossTipId && !this.seen.has(bossTipId)) {
        this.currentTip = {
          ...BASE_TIPS[bossTipId],
          highlightColRow: {
            col: boss.col,
            row: boss.row,
            widthCells: boss.widthCells,
            heightCells: boss.heightCells,
          },
        };
        return this.currentTip;
      }
    }

    if (snapshot.wave === 1 && !this.seen.has('protocol_intro')) {
      this.currentTip = { ...BASE_TIPS.protocol_intro };
      return this.currentTip;
    }

    if (!this.seen.has('relic_synergy') && getActiveRelicSynergies(p.relics).length > 0) {
      const active = getActiveRelicSynergies(p.relics)[0]!;
      this.currentTip = {
        ...BASE_TIPS.relic_synergy,
        title: `共鸣 · ${active.name}`,
        body: active.desc,
      };
      return this.currentTip;
    }

    if (!this.seen.has('seal_invert') && p.hint.includes('反转')) {
      const invNode = p.nodes.find(n => !n.broken && !n.friendly && p.owned.includes(n.id));
      this.currentTip = {
        ...BASE_TIPS.seal_invert,
        highlightColRow: invNode ? { col: invNode.col, row: invNode.row, widthCells: 1, heightCells: 1 } : undefined,
      };
      return this.currentTip;
    }

    if (!this.seen.has('enemy_seal')) {
      const foeNode = p.nodes.find(n => !n.broken && !n.friendly);
      if (foeNode) {
        this.currentTip = {
          ...BASE_TIPS.enemy_seal,
          highlightColRow: { col: foeNode.col, row: foeNode.row, widthCells: 1, heightCells: 1 },
        };
        return this.currentTip;
      }
    }

    if (!this.seen.has('friendly_seal')) {
      const allyNode = p.nodes.find(n => !n.broken && n.friendly);
      if (allyNode) {
        this.currentTip = {
          ...BASE_TIPS.friendly_seal,
          highlightColRow: { col: allyNode.col, row: allyNode.row, widthCells: 1, heightCells: 1 },
        };
        return this.currentTip;
      }
    }

    if (!this.seen.has('armor_enemy') && p.armor.length > 0) {
      const armoredTile = tiles.find(t => p.armor.includes(t.id) && t.hp > 0);
      if (armoredTile) {
        this.currentTip = {
          ...BASE_TIPS.armor_enemy,
          highlightColRow: {
            col: armoredTile.col,
            row: armoredTile.row,
            widthCells: armoredTile.widthCells,
            heightCells: armoredTile.heightCells,
          },
        };
        return this.currentTip;
      }
    }

    return null;
  }
}
