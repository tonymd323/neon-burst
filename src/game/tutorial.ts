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
    icon: '👑',
    name: '首领巨核 (Boss)',
    tag: '高危首领',
    accent: 'crimson',
    tip: '占据 2×2 格的巨型核心，自带狂暴回合倒计时，半血（50%）将触发阶段狂化！限时击破可回复 +1 护盾、+1 刷新并进入战后奇遇。',
    counterTip: '倒计时归零或触底将直接战败，建议保留「霓虹超载」大招集火秒杀！',
  },
  shield_elite: {
    id: 'shield_elite',
    icon: '🛡️',
    name: '能量护盾块',
    tag: '精英 · 触底-2护盾',
    accent: 'cyan',
    tip: '外层包裹青蓝气泡大护盾与右上角圆点层数标记，普通弹珠命中时优先消耗护盾层数且不扣本体血量。',
    counterTip: '克制：「破盾重击」词条、聚变炸弹或超载大招可瞬间震碎护盾并触发易伤！',
  },
  regen_elite: {
    id: 'regen_elite',
    icon: '💚',
    name: '再生晶块',
    tag: '精英 · 触底-2护盾',
    accent: 'lime',
    tip: '左上角带绿色「+」号，若本回合未击破，回合结束将自动回复 22%~28% 最大生命值。',
    counterTip: '克制：集中火力单回合秒杀，或装备「腐蚀烙印」永久禁疗并易伤！',
  },
  blitz_elite: {
    id: 'blitz_elite',
    icon: '⚡',
    name: '疾行突袭块',
    tag: '精英 · 触底-2护盾',
    accent: 'gold',
    tip: '底部带金色双向下箭头「▼▼」，每回合结束会高速下移 2 格（普通方块仅 1 格），极易突防！',
    counterTip: '克制：优先点杀，或装备「极寒冻结」使其暴击/受激光后冻结减速。',
  },
  black_hole: {
    id: 'black_hole',
    icon: '🕳️',
    name: '虚空黑洞',
    tag: '场地障碍',
    accent: 'violet',
    tip: '旋转的紫粉异色漩涡黑洞，会吞噬触碰到的幻影分身球及部分主弹珠（仅影响本轮弹道，不减少下回合总球数）。',
    counterTip: '技巧：利用墙壁或斜坡反弹路线绕开黑洞核心！',
  },
  add_ball: {
    id: 'add_ball',
    icon: '➕',
    name: '能量加球',
    tag: '增益道具',
    accent: 'lime',
    tip: '绿色脉冲能量球，弹珠触碰即可永久增加弹仓球数，并当场迸发 1 颗临时助战球！',
  },
  bomb: {
    id: 'bomb',
    icon: '💣',
    name: '聚变炸弹',
    tag: '连锁爆破',
    accent: 'crimson',
    tip: '带警示条纹与熔融反应堆核心，血量归零时引爆 3×3 范围高伤冲击波，可震碎周围精英护盾并触发连环爆破！',
  },
  splitter: {
    id: 'splitter',
    icon: '✳️',
    name: '分裂棱镜',
    tag: '百球倍增',
    accent: 'cyan',
    tip: '青粉双色四喷嘴旋转洒墨器，弹珠穿过即分裂出幻影分身球，瞬间将火力翻倍！',
  },
  laser: {
    id: 'laser',
    icon: '⚡',
    name: '激光晶核',
    tag: '贯穿清屏',
    accent: 'violet',
    tip: '紫色横/纵/十字激光核，每次被弹珠擦碰都会向整行或整列射出贯穿激光削血！',
  },
  bumper: {
    id: 'bumper',
    icon: '🌀',
    name: '高能撞针',
    tag: '弹珠台加速',
    accent: 'cyan',
    tip: '热粉青黄配色圆形高弹撞针，弹珠撞上后会加速弹射并向最近敌方方块劈出一道追踪电弧！',
  },
  triangle: {
    id: 'triangle',
    icon: '📐',
    name: '45° 折射斜坡',
    tag: '战术地形',
    accent: 'lime',
    tip: '斜边带黄白高弹撞条，会将弹珠呈 45° 偏转折射，善用斜坡把弹珠送入顶部缝隙即可疯狂洗屏！',
  },
};

export const TUTORIAL_DISPLAY_ORDER: TutorialItemId[] = [
  'boss_core',
  'shield_elite',
  'regen_elite',
  'blitz_elite',
  'black_hole',
  'bomb',
  'splitter',
  'laser',
  'bumper',
  'triangle',
  'add_ball',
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
