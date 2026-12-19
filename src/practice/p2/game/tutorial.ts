import { scratchStorage as localStorage } from '../scratch';
import type { Tile } from './types';

export type TutorialItemId =
  | 'boss_core'
  | 'shield_elite'
  | 'regen_elite'
  | 'blitz_elite'
  | 'black_hole'
  | 'bomb'
  | 'splitter'
  | 'laser'
  | 'bumper'
  | 'triangle'
  | 'add_ball';

export interface TutorialItemDef {
  id: TutorialItemId;
  category: 'enemy' | 'gadget';
  icon: string;
  name: string;
  tag: string;
  accent: 'cyan' | 'lime' | 'gold' | 'violet' | 'crimson';
  tip: string;
  counterTip?: string;
}

const STORAGE_KEY = 'neon_burst_seen_tutorials';

export const TUTORIAL_ITEMS: Record<TutorialItemId, TutorialItemDef> = {
  boss_core: {
    id: 'boss_core',
    category: 'enemy',
    icon: '👑',
    name: '章鱼大魔王',
    tag: '首领 · 2×2',
    accent: 'crimson',
    tip: '半血进入第二阶段。狂暴从 2 点伤害起，每轮递增 1 点。触底撞击造成 4 点伤害。',
    counterTip: '先扣护盾再扣生命。破盾会回复能量，打赢首领能回盾。',
  },
  shield_elite: {
    id: 'shield_elite',
    category: 'enemy',
    icon: '🛡️',
    name: '电盾精英怪',
    tag: '触底 −2 护盾',
    accent: 'cyan',
    tip: '蓝色光圈能挡伤害，普通命中一次消耗一层。',
    counterTip: '用「破盾重击」或引爆旁边的炸弹，一次打掉全部护盾。',
  },
  regen_elite: {
    id: 'regen_elite',
    category: 'enemy',
    icon: '💚',
    name: '再生精英怪',
    tag: '触底 −2 护盾',
    accent: 'lime',
    tip: '带绿色加号的怪物每回合结束都会回血。',
    counterTip: '集中火力，或用「腐蚀烙印」阻止它回血。',
  },
  blitz_elite: {
    id: 'blitz_elite',
    category: 'enemy',
    icon: '⚡',
    name: '疾行突袭怪',
    tag: '触底 −2 护盾',
    accent: 'gold',
    tip: '金色双箭头表示它每回合最多能前进两格。',
    counterTip: '有「极寒冻结」时，用暴击或激光让它下回合只走一格。',
  },
  triangle: {
    id: 'triangle',
    category: 'enemy',
    icon: '🦈',
    name: '锯齿鲨鱼怪',
    tag: '反弹',
    accent: 'cyan',
    tip: '金色斜边会改变弹珠方向。瞄准斜边，让弹珠钻进怪群背后的空隙。',
  },
  black_hole: {
    id: 'black_hole',
    category: 'gadget',
    icon: '🕳️',
    name: '虚空引力黑洞',
    tag: '危险',
    accent: 'violet',
    tip: '会吞掉分身球和本轮的部分主球。下一轮的球数不受影响。',
    counterTip: '借侧墙或鲨鱼的斜边绕过中心。',
  },
  bomb: {
    id: 'bomb',
    category: 'gadget',
    icon: '💣',
    name: '聚变炸弹',
    tag: '范围爆破',
    accent: 'crimson',
    tip: '打空血量后，引爆周围 3×3 区域，破除护盾，还能引爆相邻的炸弹。',
  },
  splitter: {
    id: 'splitter',
    category: 'gadget',
    icon: '✳️',
    name: '分裂棱镜',
    tag: '增益',
    accent: 'cyan',
    tip: '弹珠穿过棱镜会分出临时助战球。每个棱镜每轮最多分出 18 颗。',
  },
  laser: {
    id: 'laser',
    category: 'gadget',
    icon: '⚡',
    name: '脉冲激光塔',
    tag: '贯穿',
    accent: 'violet',
    tip: '弹珠擦过时，激光沿箭头扫过整行或整列。十字塔可同时扫过两个方向。',
  },
  bumper: {
    id: 'bumper',
    category: 'gadget',
    icon: '🌟',
    name: '星芒撞针',
    tag: '弹射',
    accent: 'cyan',
    tip: '弹珠碰到星芒会反弹，还会引出一道闪电击中最近的目标。',
  },
  add_ball: {
    id: 'add_ball',
    category: 'gadget',
    icon: '➕',
    name: '加球胶囊',
    tag: '补给',
    accent: 'lime',
    tip: '碰到加号就按数字增加本局球数，另送一颗只在本轮出场的助战球。',
  },
};

export const TUTORIAL_DISPLAY_ORDER: TutorialItemId[] = [
  'boss_core',
  'shield_elite',
  'regen_elite',
  'blitz_elite',
  'triangle',
  'bomb',
  'splitter',
  'laser',
  'bumper',
  'add_ball',
  'black_hole',
];

export function detectBoardTutorialIds(tiles: readonly Tile[]): TutorialItemId[] {
  const found = new Set<TutorialItemId>();

  for (const tile of tiles) {
    if (tile.kind === 'boss_core') {
      found.add('boss_core');
    } else if (tile.kind === 'black_hole') {
      found.add('black_hole');
    } else if (tile.kind === 'bomb') {
      found.add('bomb');
    } else if (tile.kind === 'splitter') {
      found.add('splitter');
    } else if (
      tile.kind === 'laser_h' ||
      tile.kind === 'laser_v' ||
      tile.kind === 'laser_cross'
    ) {
      found.add('laser');
    } else if (tile.kind === 'bumper') {
      found.add('bumper');
    } else if (tile.kind === 'add_ball') {
      found.add('add_ball');
    } else if (
      tile.kind === 'tri_tl' ||
      tile.kind === 'tri_tr' ||
      tile.kind === 'tri_bl' ||
      tile.kind === 'tri_br'
    ) {
      found.add('triangle');
    }

    if (tile.kind !== 'boss_core') {
      if ((tile.shieldHp ?? 0) > 0) found.add('shield_elite');
      if ((tile.regenRate ?? 0) > 0) found.add('regen_elite');
      if (tile.fastStep) found.add('blitz_elite');
    }
  }

  return TUTORIAL_DISPLAY_ORDER.filter((id) => found.has(id));
}

function readSeenStorage(): TutorialItemId[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TutorialItemId =>
        typeof item === 'string' && item in TUTORIAL_ITEMS,
    );
  } catch {
    return [];
  }
}

function writeSeenStorage(ids: Set<TutorialItemId>): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
    }
  } catch {
    // Ignore storage errors
  }
}

export class TutorialTracker {
  private readonly seen: Set<TutorialItemId>;

  constructor(initialSeen?: Iterable<TutorialItemId>) {
    this.seen = new Set<TutorialItemId>(initialSeen ?? readSeenStorage());
  }

  getUnseenOnBoard(tiles: readonly Tile[]): TutorialItemDef[] {
    const present = detectBoardTutorialIds(tiles);
    const unseen: TutorialItemDef[] = [];
    for (const id of present) {
      if (!this.seen.has(id)) {
        unseen.push(TUTORIAL_ITEMS[id]);
      }
    }
    return unseen;
  }

  markSeen(ids: readonly TutorialItemId[]): void {
    let changed = false;
    for (const id of ids) {
      if (!this.seen.has(id)) {
        this.seen.add(id);
        changed = true;
      }
    }
    if (changed) {
      writeSeenStorage(this.seen);
    }
  }

  hasSeen(id: TutorialItemId): boolean {
    return this.seen.has(id);
  }

  getSeenCount(): number {
    return this.seen.size;
  }

  reset(): void {
    this.seen.clear();
    writeSeenStorage(this.seen);
  }
}
