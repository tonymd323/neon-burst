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
    icon: '🐙',
    name: '章鱼大魔王机甲 (Boss)',
    tag: '高危首领',
    accent: 'crimson',
    tip: '占据 2×2 格的章鱼机甲魔王，挥舞机械触手并自带狂暴倒计时，半血（50%）将赤眼露牙进入狂暴！限时击破可回复 +1 护盾、+1 刷新并进入战后奇遇。',
    counterTip: '倒计时归零或触底将直接战败，建议保留「霓虹超载」大招集火秒杀！',
  },
  shield_elite: {
    id: 'shield_elite',
    icon: '🫧',
    name: '泡泡头盔护盾怪',
    tag: '精英 · 触底-2护盾',
    accent: 'cyan',
    tip: '戴着透明泡泡太空头盔与右上角圆点护盾标记，普通弹珠命中时优先消耗泡泡护盾且不扣本体血量。',
    counterTip: '克制：「破盾重击」词条、暴躁炸弹怪或超载大招可瞬间震碎头盔并触发易伤！',
  },
  regen_elite: {
    id: 'regen_elite',
    icon: '🏥',
    name: '护士帽再生墨怪',
    tag: '精英 · 触底-2护盾',
    accent: 'lime',
    tip: '头戴绿十字小护士帽并贴着创可贴，若本回合未击破，回合结束将自动回复 22%~28% 最大生命值。',
    counterTip: '克制：集中火力单回合秒杀，或装备「腐蚀烙印」永久禁疗并易伤！',
  },
  blitz_elite: {
    id: 'blitz_elite',
    icon: '🔥',
    name: '热血头带疾行怪',
    tag: '精英 · 触底-2护盾',
    accent: 'gold',
    tip: '绑着燃烧热血头带且底部带金色双下箭头「▼▼」，每回合结束会高速冲刺下移 2 格（普通墨怪仅 1 格），极易突防！',
    counterTip: '克制：优先点杀，或装备「极寒冻结」使其暴击/受射线后冻结减速。',
  },
  black_hole: {
    id: 'black_hole',
    icon: '🕳️',
    name: '深渊贪吃漩涡怪',
    tag: '场地障碍',
    accent: 'violet',
    tip: '长着邪恶发光眯眯眼与锯齿大嘴的紫粉漩涡怪，会张嘴吞噬触碰到的幻影分身球及部分主弹珠（仅影响本轮弹道，不减少下回合总球数）。',
    counterTip: '技巧：利用墙壁或鲨鱼斜坡反弹路线绕开贪吃大嘴！',
  },
  add_ball: {
    id: 'add_ball',
    icon: '🧚',
    name: '小墨水妖精 (+球)',
    tag: '增益精灵',
    accent: 'lime',
    tip: '扇动发光小翅膀的荧光绿墨水妖精，弹珠触碰即可永久增加弹仓球数，并当场迸发 1 颗临时助战球！',
  },
  bomb: {
    id: 'bomb',
    icon: '💣',
    name: '暴躁爆裂炸弹怪',
    tag: '连锁爆破',
    accent: 'crimson',
    tip: '皱眉鼓腮、头顶滋滋冒火星引信的暴躁炸弹怪，血量归零时引爆 3×3 范围高伤冲击波，可震碎周围泡泡头盔并触发连环爆破！',
  },
  splitter: {
    id: 'splitter',
    icon: '🐙',
    name: '四爪小章鱼精灵',
    tag: '百球倍增',
    accent: 'cyan',
    tip: '四条喷墨触手欢快舞动的小章鱼精灵，弹珠穿过即分裂出幻影分身球，瞬间将火力翻倍！',
  },
  laser: {
    id: 'laser',
    icon: '👁️',
    name: '独眼射线怪',
    tag: '贯穿清屏',
    accent: 'violet',
    tip: '正中有一颗转动聚焦机械独眼的喷嘴怪，每次被弹珠擦碰都会从大耳朵喷嘴射出整行或整列贯穿墨水射线！',
  },
  bumper: {
    id: 'bumper',
    icon: '🐡',
    name: '弹跳胖河豚怪',
    tag: '弹珠台加速',
    accent: 'cyan',
    tip: '圆滚滚带小刺与腮红的胖河豚怪，弹珠撞上后会晕眩成圈圈眼并高速弹射，同时向最近敌怪劈出一道追踪电弧！',
  },
  triangle: {
    id: 'triangle',
    icon: '🦈',
    name: '大嘴锯齿鲨鱼怪',
    tag: '战术地形',
    accent: 'lime',
    tip: '斜边长满白晃晃锯齿牙与高弹黄条的斜坡鲨鱼怪，会将弹珠呈 45° 偏转折射，善用它把弹珠送入顶部缝隙即可疯狂洗屏！',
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
