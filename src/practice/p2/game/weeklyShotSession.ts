import { GRID_COLS, GRID_ROWS, type TileKind } from './types';
import type { WeeklyShotPuzzle } from './weeklyShotPuzzles';

const PUZZLE_TILE_KINDS = new Set<TileKind>(['square', 'tri_tl', 'tri_tr', 'tri_bl', 'tri_br', 'bumper']);

/** Validate the authored footprint before changing a live board, and pin a private copy. */
export function copyWeeklyShotPuzzle(puzzle: WeeklyShotPuzzle): WeeklyShotPuzzle | null {
  if (!puzzle || typeof puzzle.id !== 'string' || !puzzle.id.trim() ||
      typeof puzzle.title !== 'string' || !puzzle.title.trim() ||
      typeof puzzle.hint !== 'string' || !puzzle.hint.trim() ||
      !Number.isSafeInteger(puzzle.version) || puzzle.version < 1 ||
      !Number.isSafeInteger(puzzle.seed) || puzzle.seed < 0 || puzzle.seed > 0xffffffff ||
      (puzzle.shotLimit !== 1 && puzzle.shotLimit !== 2 && puzzle.shotLimit !== 3) ||
      !Array.isArray(puzzle.tiles) || puzzle.tiles.length < 1 || puzzle.tiles.length > GRID_COLS * GRID_ROWS) {
    return null;
  }

  const occupied = new Set<number>();
  const tiles: WeeklyShotPuzzle['tiles'][number][] = [];
  let targets = 0;
  for (const tile of puzzle.tiles) {
    if (!tile || !PUZZLE_TILE_KINDS.has(tile.kind) ||
        !Number.isSafeInteger(tile.col) || !Number.isSafeInteger(tile.row) ||
        !Number.isSafeInteger(tile.hp) || tile.hp < 1) return null;
    const width = tile.widthCells ?? 1;
    const height = tile.heightCells ?? 1;
    const shieldHp = tile.shieldHp ?? 0;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
        width < 1 || height < 1 || tile.col < 0 || tile.row < 0 ||
        tile.col + width > GRID_COLS || tile.row + height > GRID_ROWS ||
        (tile.kind !== 'square' && (width !== 1 || height !== 1)) ||
        !Number.isSafeInteger(shieldHp) || shieldHp < 0 || (tile.kind === 'bumper' && shieldHp !== 0)) return null;
    if (tile.target !== undefined) {
      if (tile.target !== true || tile.kind !== 'square' || ++targets > 1) return null;
    }
    for (let row = tile.row; row < tile.row + height; row++) {
      for (let col = tile.col; col < tile.col + width; col++) {
        const cell = row * GRID_COLS + col;
        if (occupied.has(cell)) return null;
        occupied.add(cell);
      }
    }
    tiles.push({ kind: tile.kind, col: tile.col, row: tile.row, hp: tile.hp,
      widthCells: width, heightCells: height, shieldHp, target: tile.target });
  }
  if (targets !== 1) return null;
  return { id: puzzle.id, version: puzzle.version, seed: puzzle.seed, title: puzzle.title,
    hint: puzzle.hint, shotLimit: puzzle.shotLimit, tiles };
}
