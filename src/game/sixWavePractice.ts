import type { PerkId, TileKind } from './types';

export type SixWavePracticeRuleId = 'hold-line' | 'breach' | 'splash' | 'split';

export interface SixWavePracticeTile {
  readonly kind: TileKind;
  readonly col: number;
  readonly row: number;
  readonly hp: number;
  readonly value?: number;
  readonly widthCells?: number;
  readonly heightCells?: number;
  readonly shieldHp?: number;
  /** Only the final target has this tag. It still uses ordinary-brick collision and damage. */
  readonly target?: true;
}

export interface SixWavePracticeWave {
  readonly goal: string;
  readonly tiles: readonly SixWavePracticeTile[];
  readonly boss?: true;
}

export interface SixWavePracticeRule {
  readonly id: SixWavePracticeRuleId;
  readonly title: string;
  readonly description: string;
  readonly perkId: PerkId;
  /** W2 adds one local resource in addition to the chosen perk. */
  readonly reward?: 'shield' | 'ball';
}

export const SIX_WAVE_PRACTICE_SEED = 0x4e423601;

// Private unranked layouts. Only empty positions are occupied; survivors still advance.
// Rows/columns are zero-based. W2 shows two useful shots; one good shot can do both.
export const SIX_WAVE_PRACTICE_WAVES: readonly SixWavePracticeWave[] = [
  {
    goal: '瞄准宽砖，松手发射',
    tiles: [
      { kind: 'square', col: 3, row: 5, hp: 1, widthCells: 2 },
    ],
  },
  {
    goal: '直打前排，也可以借墙拿球',
    tiles: [
      { kind: 'square', col: 5, row: 9, hp: 2 },
      { kind: 'add_ball', col: 1, row: 4, hp: 1, value: 1 },
    ],
  },
  {
    goal: '右边拆盾，左边穿过薄门',
    tiles: [
      { kind: 'square', col: 5, row: 9, hp: 3, shieldHp: 2 },
      { kind: 'square', col: 0, row: 4, hp: 1 },
      { kind: 'square', col: 1, row: 3, hp: 2 },
    ],
  },
  {
    goal: '右边打相邻怪，左边绕进去',
    tiles: [
      { kind: 'square', col: 5, row: 8, hp: 2 },
      { kind: 'square', col: 6, row: 8, hp: 1 },
      { kind: 'add_ball', col: 1, row: 2, hp: 1, value: 1 },
    ],
  },
  {
    goal: '打碎右边一群，或分球到后排',
    tiles: [
      { kind: 'square', col: 5, row: 8, hp: 1 },
      { kind: 'square', col: 6, row: 8, hp: 2 },
      { kind: 'square', col: 2, row: 3, hp: 2 },
      { kind: 'square', col: 4, row: 3, hp: 2 },
    ],
  },
  {
    goal: '先打护卫，也能借墙打大靶',
    boss: true,
    tiles: [
      { kind: 'square', col: 2, row: 2, hp: 14, widthCells: 2, heightCells: 2, target: true },
      { kind: 'square', col: 3, row: 4, hp: 2, shieldHp: 1 },
      { kind: 'square', col: 5, row: 9, hp: 1 },
    ],
  },
];

export const SIX_WAVE_PRACTICE_RULES: Readonly<Record<2 | 4, readonly SixWavePracticeRule[]>> = {
  2: [
    { id: 'hold-line', title: '守线', description: '护盾与上限+1，命中带盾怪触发破盾重击', perkId: 'emp_breaker', reward: 'shield' },
    { id: 'breach', title: '开孔', description: '本局球数+1，击碎后可再穿一层', perkId: 'phase_pierce', reward: 'ball' },
  ],
  4: [
    { id: 'splash', title: '连爆', description: '击碎一只怪，碎片伤邻怪', perkId: 'shatter_shrapnel' },
    { id: 'split', title: '分流', description: '主轨旁多射侧弹，分开打', perkId: 'twin_volley' },
  ],
};
