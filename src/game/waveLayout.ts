import { GRID_COLS, type Tile, type TileKind } from './types';
import type { EliteAffix, GeneratedPlacement, OccupiedCheck } from './waveGenerator';

export type Cell = { col: number; row: number };
export type WaveSlot = Cell & { role: 'solid' | 'tri' | 'pocket' | 'open' };
type Piece = Cell & {
  kind: TileKind;
  widthCells?: number;
  heightCells?: number;
  elite?: EliteAffix;
  shieldHp?: number;
  regenRate?: number;
  fastStep?: boolean;
};
type Device = 'laser' | 'bumper' | 'black_hole' | 'bomb' | 'splitter';
type Family = Device | 'square' | 'triangle' | 'add_ball' | 'boss_core';

// The board scrolls by one row. Unused bumpers and holes can outlive several waves.
const DEVICE_LIMITS: Record<Device, { wave: number; board: number; gap: number }> = {
  laser:      { wave: 2, board: 4, gap: 2 },
  splitter:   { wave: 2, board: 4, gap: 2 },
  bumper:     { wave: 2, board: 4, gap: 2 },
  bomb:       { wave: 2, board: 5, gap: 2 },
  black_hole: { wave: 1, board: 2, gap: 3 },
};

// A fast enemy can cross the board in five turns. Leave time to clear its predecessors.
const ELITE_LIMITS: Record<EliteAffix, number> = { shield: 5, regen: 4, blitz: 3 };

function hasAffix(p: Piece, affix: EliteAffix): boolean {
  if (p.kind === 'boss_core') return false;
  if (p.elite === affix) return true;
  if (affix === 'shield') return !!p.shieldHp;
  if (affix === 'blitz') return !!p.fastStep;
  return !!p.regenRate;
}

function family(kind: TileKind): Family {
  switch (kind) {
    case 'laser_cross': case 'laser_h': case 'laser_v': return 'laser';
    case 'tri_tl': case 'tri_tr': case 'tri_bl': case 'tri_br': return 'triangle';
    default: return kind;
  }
}

function monster(piece: Piece): boolean {
  const group = family(piece.kind);
  return group === 'square' || group === 'triangle' || group === 'boss_core';
}

function blocks(kind: TileKind): boolean {
  return family(kind) !== 'laser' && kind !== 'add_ball' && kind !== 'splitter';
}

function coversRow(p: Piece, row: number): boolean {
  return p.row <= row && row < p.row + (p.heightCells ?? 1);
}

function coversCol(p: Piece, col: number): boolean {
  return p.col <= col && col < p.col + (p.widthCells ?? 1);
}

// Chebyshev distance to the nearest occupied cell, including the whole 2x2 boss.
function gap(a: Cell, b: Piece): number {
  return Math.max(
    b.col - a.col, a.col - b.col - (b.widthCells ?? 1) + 1,
    b.row - a.row, a.row - b.row - (b.heightCells ?? 1) + 1, 0,
  );
}

function nearest(cell: Cell, pieces: Piece[]): number {
  let distance = GRID_COLS;
  for (const other of pieces) distance = Math.min(distance, gap(cell, other));
  return distance;
}

export function canPlaceBlackHole(cell: Cell, tiles: readonly Tile[]): boolean {
  const holes = tiles.filter(t => t.kind === 'black_hole');
  const limit = DEVICE_LIMITS.black_hole;
  if (holes.length >= limit.board || nearest(cell, holes) < limit.gap) return false;
  if (tiles.some(t => gap(cell, t) === 0 || (t.kind === 'add_ball' && gap(cell, t) < 2))) return false;
  const boss = tiles.find(t => t.kind === 'boss_core');
  if (boss && coversCol(boss, cell.col) && cell.row === boss.row + boss.heightCells) return false;
  return tiles.reduce((n, t) => n + (coversRow(t, cell.row) && blocks(t.kind) ? t.widthCells : 0), 0) < GRID_COLS - 1;
}

function choose<T>(items: T[], score: (item: T) => number, rng: () => number): T | undefined {
  let winner: T | undefined;
  let best = -Infinity;
  for (const item of items) {
    const value = score(item);
    if (value === -Infinity) continue;
    const rank = value + rng();
    if (rank > best) {
      best = rank;
      winner = item;
    }
  }
  return winner;
}

export function chooseBossColumn(
  occupied: OccupiedCheck, row: number, recent: number[], rng: () => number,
): number {
  // Reserve the actual two columns one turn ahead. A free approach beats a novel anchor.
  return choose([2, 3, 4], col => {
    let score = recent.includes(col) ? -2 : 0;
    for (const c of [col, col + 1]) {
      for (let r = 1; r <= row; r++) if (occupied(c, r)) score -= 20;
    }
    if (occupied(col, row + 1) && occupied(col + 1, row + 1)) score -= 5;
    return score;
  }, rng)!;
}

/** Score only the available draft cells, with the current board as a fixed constraint. */
export class WaveLayout {
  readonly placements: GeneratedPlacement[] = [];
  private readonly pieces: Piece[];
  private readonly slots: WaveSlot[];
  private readonly lane: number;
  private readonly grid = new Map<number, Piece>();
  private readonly rng: () => number;
  private readonly bossCol?: number;
  private readonly nextBossCol?: number;

  constructor(
    draft: WaveSlot[],
    existing: readonly Tile[],
    rng: () => number,
    bossCol?: number,
    reservedCol?: number,
    nextBossCol?: number,
  ) {
    this.rng = rng;
    this.bossCol = bossCol;
    this.nextBossCol = nextBossCol;
    this.pieces = [...existing];
    if (bossCol !== undefined) {
      this.pieces.push({ col: bossCol, row: 1, kind: 'boss_core', widthCells: 2, heightCells: 2 });
    }
    for (const p of this.pieces) {
      for (let y = 0; y < (p.heightCells ?? 1); y++) {
        for (let x = 0; x < (p.widthCells ?? 1); x++) {
          this.grid.set((p.row + y) * GRID_COLS + p.col + x, p);
        }
      }
    }
    this.slots = draft.filter(s => !this.at(s.col, s.row));
    const columns = bossCol === undefined
      ? Array.from({ length: GRID_COLS }, (_, i) => i)
      : [bossCol, bossCol + 1];
    this.lane = reservedCol ?? choose(columns, col => {
      const start = bossCol === undefined ? 1 : 3;
      let score = 0;
      for (let row = start; row <= 4; row++) {
        const piece = this.at(col, row);
        if (piece && blocks(piece.kind)) score -= 6 - row;
      }
      for (const s of this.slots) {
        if (s.col === col && (s.role === 'open' || s.role === 'pocket')) score += 0.55;
      }
      return score;
    }, rng)!;
  }

  private at(col: number, row: number): Piece | undefined {
    if (col < 0 || col >= GRID_COLS || row < 0) return undefined;
    return this.grid.get(row * GRID_COLS + col);
  }

  private add(slot: WaveSlot, kind: TileKind, hpMult = 1, value = 0): GeneratedPlacement {
    const p = { col: slot.col, row: slot.row, kind, hpMult, value };
    this.pieces.push(p);
    this.placements.push(p);
    this.grid.set(slot.row * GRID_COLS + slot.col, p);
    this.slots.splice(this.slots.indexOf(slot), 1);
    return p;
  }

  private canBlock(s: WaveSlot): boolean {
    if (s.col === this.lane) return false;
    // Keep the approach to a pickup clear of anything we are adding this wave.
    for (let r = 1; r < s.row; r++) {
      if (this.at(s.col, r)?.kind === 'add_ball') return false;
    }
    for (let c = 0; c < GRID_COLS; c++) {
      if (c === s.col) continue;
      const p = this.at(c, s.row);
      if (!p || !blocks(p.kind)) return true;
    }
    return false;
  }

  pickup(value: number, opening: boolean): void {
    const isBoss = this.bossCol !== undefined;
    const pickups = this.pieces.filter(t => t.kind === 'add_ball');
    const holes = this.pieces.filter(t => t.kind === 'black_hole');
    const first = this.placements.find(t => t.kind === 'add_ball');
    const slot = choose(this.slots, s => {
      if (first && (first.col < GRID_COLS / 2) === (s.col < GRID_COLS / 2)) return -Infinity;
      // In a packed board the guaranteed pickup takes priority over preferred spacing.
      const distance = nearest(s, pickups);
      if (first && opening && distance < 3) return -Infinity;
      const clear = !this.pieces.some(p => p.row > s.row && coversCol(p, s.col) && blocks(p.kind));
      return (distance >= 2 ? 20 : 0) + (nearest(s, holes) >= 2 ? 25 : 0)
        + Math.min(4, distance) * 0.55 + (clear ? 3.5 : 0)
        + (s.col === this.lane ? 0.85 : 0) + (s.role === 'pocket' ? 0.5 : 0)
        + ((opening || isBoss) ? s.row * 0.7 : s.row === 1 ? 0.7 : 0);
    }, this.rng);
    if (slot) this.add(slot, 'add_ball', 1, value);
  }

  // Allow pairs (towers and flanks), never introduce a third identical body in a line
  // or a 2x2 block of the same body. Shark orientations count as a single family.
  private bodyScore(s: Cell, group: 'square' | 'triangle'): number {
    const same = (x: number, y: number) => {
      const neighbor = this.at(s.col + x, s.row + y);
      return neighbor && family(neighbor.kind) === group;
    };
    const left = same(-1, 0), right = same(1, 0), up = same(0, -1), down = same(0, 1);
    if ((left && (right || same(-2, 0))) || (right && same(2, 0))
      || (up && (down || same(0, -2))) || (down && same(0, 2))
      || (left && ((up && same(-1, -1)) || (down && same(-1, 1))))
      || (right && ((up && same(1, -1)) || (down && same(1, 1))))) return -Infinity;
    const adjacent = Number(!!left) + Number(!!right) + Number(!!up) + Number(!!down);
    const diagonals = Number(!!same(-1, -1)) + Number(!!same(-1, 1))
      + Number(!!same(1, -1)) + Number(!!same(1, 1));
    return -0.65 * adjacent - Math.max(0, adjacent + diagonals - 1) * 0.55;
  }

  monsters(
    target: number, minFront: number,
    bevel: (slot: WaveSlot) => TileKind,
    hp: (slot: WaveSlot, kind: TileKind) => number,
  ): void {
    let squares = 0, triangles = 0;
    const byRow = [0, 0, 0, 0];
    const bySide = [0, 0];
    const cap = Math.ceil(target * 0.6);
    const bodies: { tile: GeneratedPlacement; slot: WaveSlot }[] = [];
    const opening = this.bossCol === undefined && this.slots.some(s => s.row === 3);
    for (let i = 0; i < target; i++) {
      let best = -Infinity, triangle = false;
      let slot: WaveSlot | undefined;
      for (const s of this.slots) {
        if (!this.canBlock(s)) continue;
        const side = s.col < GRID_COLS / 2 ? 0 : 1;
        const shapeScore = s.role === 'solid' || s.role === 'tri' ? 2.8 : s.role === 'pocket' ? -0.5 : 0;
        const needsFlank = this.bossCol === undefined && bySide[side] === 0 && bySide[1 - side] > 0;
        const priority = (byRow[1] < minFront && s.row === 1 ? 24 : 0)
          + (opening && s.row > 1 && byRow[s.row] < 2 ? 6 : 0)
          + (needsFlank ? 9 : bySide[side] < bySide[1 - side] ? 0.75 : 0)
          + shapeScore - byRow[s.row] * 0.34 + this.rng() * 1.35;
        const a = squares >= cap ? -Infinity : this.bodyScore(s, 'square')
          + (s.role === 'solid' ? 1.2 : 0.2) - squares * 0.17;
        const b = triangles >= cap ? -Infinity : this.bodyScore(s, 'triangle')
          + (s.role === 'tri' ? 1.3 : 0) - triangles * 0.27;
        const score = priority + Math.max(a, b);
        if (score > best) {
          slot = s;
          best = score;
          triangle = b > a;
        }
      }
      if (!slot) break;
      const kind = triangle ? bevel(slot) : 'square';
      if (triangle) triangles++;
      else squares++;
      byRow[slot.row]++;
      bySide[slot.col < GRID_COLS / 2 ? 0 : 1]++;
      bodies.push({ slot, tile: this.add(slot, kind, hp(slot, kind)) });
    }

    // On a crowded board the last few slots can be unusable. Re-check the mix
    // against what actually fit. Only change a new body, never a survivor.
    const actualCap = Math.ceil(bodies.length * 0.6);
    if (Math.max(squares, triangles) > actualCap) {
      const replace = squares > triangles ? 'square' : 'triangle';
      const desired = replace === 'square' ? 'triangle' : 'square';
      let excess = Math.max(squares, triangles) - actualCap;
      for (const { tile, slot } of bodies) {
        if (family(tile.kind) !== replace || this.bodyScore(slot, desired) === -Infinity) continue;
        tile.kind = desired === 'square' ? 'square' : bevel(slot);
        tile.hpMult = hp(slot, tile.kind);
        if (--excess === 0) break;
      }
    }
  }

  eliteCount(affix: EliteAffix): number {
    return this.pieces.filter(p => hasAffix(p, affix)).length;
  }

  elite(affix: EliteAffix, power: number): boolean {
    const same = this.pieces.filter(p => hasAffix(p, affix));
    if (same.length >= ELITE_LIMITS[affix]) return false;
    const current = this.placements.filter(p => p.elite);
    // Even on high crisis tiers, leave at least one ordinary enemy in the group.
    if (current.length >= this.placements.filter(monster).length - 1) return false;
    if (current.filter(p => p.elite === affix).length >= 2) return false;
    const target = choose(this.placements, p => {
      if (!monster(p) || p.elite || nearest(p, same) < 2) return -Infinity;
      return Math.min(4, nearest(p, current)) * 0.65 + Math.min(4, nearest(p, same)) * 0.3
        + (affix === 'blitz' && p.row === 1 ? 0.8 : 0);
    }, this.rng);
    if (!target) return false;
    target.elite = affix;
    if (affix === 'shield') target.shieldHits = power;
    if (affix === 'regen') target.regenRate = power;
    return true;
  }

  private laserKind(s: Cell, preferred: TileKind): TileKind | undefined {
    let horizontal = false, vertical = false, rowUsed = false, colUsed = false;
    for (const p of this.pieces) {
      if (monster(p)) {
        if (coversRow(p, s.row)) horizontal = true;
        if (coversCol(p, s.col)) vertical = true;
      } else if (family(p.kind) === 'laser') {
        if (p.row === s.row && p.kind !== 'laser_v') rowUsed = true;
        if (p.col === s.col && p.kind !== 'laser_h') colUsed = true;
      }
    }
    if (horizontal && !rowUsed && vertical && !colUsed) return preferred;
    if (horizontal && !rowUsed) return 'laser_h';
    if (vertical && !colUsed) return 'laser_v';
    return undefined;
  }

  device(
    kind: TileKind, preferRow: number,
    { chain, preferCol, airdrop }: { chain?: boolean; preferCol?: number; airdrop?: boolean } = {},
  ): boolean {
    const group = family(kind);
    if (group === 'square' || group === 'triangle' || group === 'boss_core' || group === 'add_ball') return false;
    const limits = DEVICE_LIMITS[group];
    const siblings = this.pieces.filter(p => family(p.kind) === group);
    const newCount = this.placements.filter(p => family(p.kind) === group).length;
    if (newCount >= limits.wave || siblings.length >= limits.board) return false;
    const targets = this.pieces.filter(monster);
    const slot = choose(this.slots, s => {
      if (blocks(kind) && !this.canBlock(s)) return -Infinity;
      const dist = nearest(s, siblings);
      let score = (s.role === 'pocket' ? 0.65 : 0) + (s.row === preferRow ? 0.55 : 0)
        + (s.col === preferCol ? 1.6 : 0) + Math.min(4, dist) * 0.26;
      if (group === 'bomb') {
        const victims = targets.filter(p => gap(s, p) === 1);
        // A player-triggered drop may follow a full clear. Keep the promised
        // bonus then, but strongly prefer a live target whenever one survives.
        if (!victims.length && !airdrop) return -Infinity;
        if (airdrop) score += (victims.length ? 6 : 0) - 0.5 * Math.abs(s.row - preferRow);
        score += 0.35 * Math.min(4, victims.length);
        if (dist < limits.gap) {
          const nearby = siblings.filter(p => gap(s, p) === 1);
          if ((!chain && !airdrop) || nearby.length !== 1 || siblings.some(p => p !== nearby[0] && gap(p, nearby[0]!) === 1)) {
            return -Infinity;
          }
          score += chain ? 2.25 : -2.25;
        }
      } else if (dist < limits.gap) {
        return -Infinity;
      }
      if (group === 'laser') {
        const axis = this.laserKind(s, kind);
        if (!axis) return -Infinity;
        if (axis === kind) score += 0.9;
        for (const p of targets) {
          if ((axis !== 'laser_v' && coversRow(p, s.row)) || (axis !== 'laser_h' && coversCol(p, s.col))) {
            score += p.kind === 'boss_core' ? 1.6 : 0.22;
          }
        }
      }
      if (group === 'black_hole') {
        if (this.pieces.some(p => p.kind === 'add_ball' && gap(s, p) < 2)) return -Infinity;
        if (s.row === 1 && this.nextBossCol !== undefined) {
          // On the next turn this hole will sit in row 2. Keep one safe pickup
          // in row 1 outside the two columns that the boss is about to occupy.
          let free = false;
          for (let c = 0; c < GRID_COLS; c++) {
            if (c === this.nextBossCol || c === this.nextBossCol + 1 || Math.abs(c - s.col) < 2) continue;
            if (!this.pieces.some(p => p.row === 1 && p.kind === 'add_ball' && Math.abs(p.col - c) < 2)) {
              free = true;
              break;
            }
          }
          if (!free) return -Infinity;
        }
        if (s.col === 0 || s.col === GRID_COLS - 1) score -= 1;
      }
      if (group === 'splitter' || group === 'bumper') {
        if (nearest(s, targets) <= 2) score += 0.6;
        if (!this.pieces.some(p => p.row > s.row && coversCol(p, s.col) && blocks(p.kind))) score += 0.6;
      }
      return score;
    }, this.rng);
    if (!slot) return false;
    const finalKind = group === 'laser' ? this.laserKind(slot, kind)! : kind;
    this.add(slot, finalKind, group === 'bomb' ? 0.52 + this.rng() * 0.12 : 1);
    return true;
  }
}
