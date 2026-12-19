import type { SixWavePracticeTile } from './sixWavePractice';

export type WeeklyShotTile = SixWavePracticeTile;

export interface WeeklyShotPuzzle {
  readonly id: string;
  readonly version: number;
  readonly seed: number;
  readonly title: string;
  readonly hint: string;
  readonly shotLimit: 1 | 2 | 3;
  readonly tiles: readonly WeeklyShotTile[];
}

// Published rotation order is stable. Change a puzzle's version when its geometry or shot limit changes.
// The marked target is an ordinary brick. Other bricks make routes, not extra win conditions.
export const WEEKLY_SHOT_PUZZLES = [
  {
    id: 'clean-hit', version: 1, seed: 0x4e425701, shotLimit: 1,
    title: '直线选靶', hint: '打碎标靶，别被旁边的砖带偏',
    tiles: [
      { kind: 'square', col: 5, row: 5, hp: 6, widthCells: 2, target: true },
      { kind: 'square', col: 2, row: 8, hp: 3 },
    ],
  },
  {
    id: 'left-wall', version: 1, seed: 0x4e425702, shotLimit: 2,
    title: '左墙折返', hint: '前面有挡砖，试着借左墙',
    tiles: [
      { kind: 'square', col: 1, row: 2, hp: 5, widthCells: 2, target: true },
      { kind: 'square', col: 3, row: 8, hp: 11, widthCells: 2 },
    ],
  },
  {
    id: 'three-stage', version: 1, seed: 0x4e425703, shotLimit: 3,
    title: '逐层拆阵', hint: '先拆挡砖，再找标靶的角度',
    tiles: [
      { kind: 'square', col: 6, row: 2, hp: 7, target: true },
      { kind: 'square', col: 0, row: 8, hp: 11, widthCells: 7 },
      { kind: 'square', col: 1, row: 5, hp: 11, widthCells: 7 },
    ],
  },
] as const satisfies readonly WeeklyShotPuzzle[];
