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
    name: '章鱼大魔王 (Boss)',
    tag: '👾 高危首领怪物',
    accent: 'crimson',
    tip: '占据 2×2 格的巨型机甲章鱼大魔王，自带狂暴回合倒计时，半血（50%）触发阶段狂化！限时击破可回复 +1 护盾、+1 刷新并进入战后奇遇。',
    counterTip: '倒计时归零或触底将直接战败，建议保留超载大招集火秒杀！',
  },
  shield_elite: {
    id: 'shield_elite',
    category: 'enemy',
    icon: '🛡️',
    name: '电盾精英怪',
    tag: '👾 精英怪物 · 触底-2护盾',
    accent: 'cyan',
    tip: '周身环绕青蓝电光泡泡护盾与右上角层数珠，普通弹珠命中时优先消耗护盾层数且不扣本体血量。',
    counterTip: '克制：「破盾重击」词条、聚变炸弹或超载大招可瞬间震碎护盾并触发易伤！',
  },
  regen_elite: {
    id: 'regen_elite',
    category: 'enemy',
    icon: '💚',
    name: '再生精英怪',
    tag: '👾 精英怪物 · 触底-2护盾',
    accent: 'lime',
    tip: '左上角带绿色「+」生物徽章，若本回合未击破，回合结束将自动回复 22%~28% 最大生命值。',
    counterTip: '克制：集中火力单回合秒杀，或装备「腐蚀烙印」永久禁疗并易伤！',
  },
  blitz_elite: {
    id: 'blitz_elite',
    category: 'enemy',
    icon: '⚡',
    name: '疾行突袭怪',
    tag: '👾 精英怪物 · 触底-2护盾',
    accent: 'gold',
    tip: '右上角闪动金色双向下箭头「▼▼」，每回合结束会高速下移 2 格（普通怪物仅 1 格），极易突防！',
    counterTip: '克制：优先点杀，或装备「极寒冻结」使其暴击/受激光后冻结减速。',
  },
  triangle: {
    id: 'triangle',
    category: 'enemy',
    icon: '🦈',
    name: '锯齿鲨鱼怪',
    tag: '👾 敌方怪物 · 45°斜坡',
    accent: 'cyan',
    tip: '斜边带黄白鲨鱼锯齿牙的三角怪物，会把弹珠呈 45° 偏转折射，善用斜边将弹珠送入顶部缝隙疯狂洗屏！',
  },
  black_hole: {
    id: 'black_hole',
    category: 'gadget',
    icon: '🕳️',
    name: '虚空引力黑洞',
    tag: '⚙️ 危险机关',
    accent: 'violet',
    tip: '旋转的紫粉引力奇点装置，会吞噬触碰到的幻影分身球及部分主弹珠（仅影响本轮弹道，不减少下回合总球数）。',
    counterTip: '技巧：利用墙壁或鲨鱼怪斜边反弹路线绕开奇点中心！',
  },
  bomb: {
    id: 'bomb',
    category: 'gadget',
    icon: '💣',
    name: '聚变警示炸弹',
    tag: '⚙️ 爆破机关',
    accent: 'crimson',
    tip: '黄黑工业警示外壳的战术炸弹，血量归零时引爆 3×3 范围高伤冲击波，可震碎周围精英护盾并触发连环爆破！',
  },
  splitter: {
    id: 'splitter',
    category: 'gadget',
    icon: '✳️',
    name: '全息分裂棱镜',
    tag: '⚙️ 增益机关',
    accent: 'cyan',
    tip: '旋转发光的四芒棱镜装置，弹珠穿过即分裂出幻影分身球，瞬间将全场火力翻倍！',
  },
  laser: {
    id: 'laser',
    category: 'gadget',
    icon: '⚡',
    name: '脉冲激光发射器',
    tag: '⚙️ 贯穿机关',
    accent: 'violet',
    tip: '带方向箭头的紫色激光塔装置，每次被弹珠擦碰都会向箭头指向的整行或整列射出贯穿激光削血！',
  },
  bumper: {
    id: 'bumper',
    category: 'gadget',
    icon: '🐡',
    name: '电弧河豚撞针',
    tag: '⚙️ 弹射机关',
    accent: 'cyan',
    tip: '环绕青色电弧圈的高弹撞针，弹珠撞上后会高速弹射并向最近敌方怪物劈出一道追踪闪电！',
  },
  add_ball: {
    id: 'add_ball',
    category: 'gadget',
    icon: '➕',
    name: '荧光加球胶囊',
    tag: '⚙️ 增益道具',
    accent: 'lime',
    tip: '旋转荧光能量球，弹珠触碰即可永久增加弹仓球数，并当场迸发 1 颗临时助战球！',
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
