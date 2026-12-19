import {
  CELL_SIZE,
  GRID_COLS,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GRID_ROWS,
  type BossArchetype,
  type EnemyBuff,
  type GameEvent,
  type GameMode,
  type Tile,
  type TileKind,
} from './types';
import { tileRect } from './physics';
import type { SixWavePracticeTile } from './sixWavePractice';
import { canPlaceBlackHole, chooseBossColumn, WaveLayout, type WaveSlot } from './waveLayout';
import { getCrisisTierConfig, getStageInfo } from './perks';
import {
  createEntropySeed,
  createMulberry32,
  createWaveHistory,
  generateBossWavePlan,
  generateNormalWavePlan,
  type GeneratedPlacement,
  type WaveGenerationMeta,
  type WaveHistory,
} from './waveGenerator';

const SOLID_KINDS = new Set<TileKind>([
  'square',
  'tri_tl',
  'tri_tr',
  'tri_bl',
  'tri_br',
  'bomb',
  'boss_core',
]);

export function isSolidTile(kind: TileKind): boolean {
  return SOLID_KINDS.has(kind);
}

function tileCenter(tile: Tile): { x: number; y: number } {
  const rect = tileRect(tile);
  return {
    x: rect.x + rect.w * 0.5,
    y: rect.y + rect.h * 0.5,
  };
}

function hueForTile(kind: TileKind, maxHp: number): number {
  switch (kind) {
    case 'add_ball':
      return 135;
    case 'splitter':
      return 185;
    case 'laser_h':
    case 'laser_v':
    case 'laser_cross':
      return 270;
    case 'bumper':
      return 185;
    case 'black_hole':
      return 282;
    case 'bomb':
      return 15;
    case 'boss_core':
      return 320;
    default: {
      if (maxHp <= 5) return 185;
      if (maxHp <= 14) return 135;
      if (maxHp <= 32) return 45;
      if (maxHp <= 70) return 15;
      if (maxHp <= 140) return 320;
      return 0;
    }
  }
}

function bossProfileForWave(wave: number): { archetype: BossArchetype; name: string; hue: number; hpMult: number } {
  if (wave <= 5) {
    return { archetype: 'aegis', name: '守卫巨核', hue: 320, hpMult: 5.0 };
  }
  if (wave <= 10) {
    return { archetype: 'overmind', name: '脉冲主脑', hue: 285, hpMult: 5.8 };
  }
  if (wave <= 15) {
    return { archetype: 'sovereign', name: '深渊主宰', hue: 350, hpMult: 6.5 };
  }
  return { archetype: 'titan', name: '超频泰坦', hue: 35, hpMult: 7.2 };
}

export interface SpawnWaveOptions {
  crisisTier?: number;
  suppressFreeAddBall?: boolean;
  rng?: () => number;
}

export interface DamageTileOptions {
  isBomb?: boolean;
  combo?: number;
  empMult?: number;
  bossDamageBonus?: number;
  corrosionBonus?: number;
  applyCryo?: boolean;
  forceCryo?: boolean;
  burnStacks?: number;
  tacticalBreacher?: boolean;
  discharge?: boolean;
}

// A fast enemy can always take its second step when that step crosses the line.
export function breachDamage(tile: Tile): number {
  if (tile.kind === 'boss_core') return 4;
  return (tile.isElite ? 2 : 1) + Number(tile.buff === 'fury');
}

export function pendingBreach(tile: Tile): number {
  if (!isSolidTile(tile.kind) || tile.hp <= (tile.burnStacks ?? 0) * 2) return 0;
  const steps = tile.fastStep && !tile.cryoFrozen ? 2 : 1;
  return tile.row + tile.heightCells - 1 + steps >= 10 ? breachDamage(tile) : 0;
}

export interface RoguelikeAdvanceOutcome {
  eliteBreaches: number;
  furyDamage: number;
  chargedDamage: number;
  bossBreached: boolean;
  shieldDamage: number;
  breachedCount: number;
}

export class BoardManager {
  tiles: Tile[] = [];
  lastWaveMeta: WaveGenerationMeta | null = null;
  private nextTileId = 1;
  private rng = createMulberry32(createEntropySeed());
  private waveHistory: WaveHistory = createWaveHistory();
  private lastSpawnWave = 1;
  private buffRng: ReturnType<typeof createMulberry32> | null = null;

  checkpoint() {
    return {
      tiles: this.tiles, history: this.waveHistory, nextId: this.nextTileId,
      wave: this.lastSpawnWave, generation: this.lastWaveMeta,
      random: this.rng.getState(), buffs: this.buffRng?.getState() ?? null,
    };
  }

  restoreCheckpoint(
    state: ReturnType<BoardManager['checkpoint']>,
    policy: 'legacy' | 'migrate-v1' | 'fixed' = 'fixed',
  ): boolean {
    if (!state || !Array.isArray(state.tiles) || state.tiles.length > GRID_COLS * GRID_ROWS ||
        !Number.isInteger(state.random) || !Number.isInteger(state.nextId) ||
        !state.history || !Object.keys(createWaveHistory()).every(k => Array.isArray(state.history[k as keyof WaveHistory])) ||
        state.tiles.some(t => !t || !Number.isInteger(t.id) ||
          !Number.isInteger(t.col) || !Number.isInteger(t.row) || !Number.isFinite(t.hp) ||
          t.col < 0 || t.col >= GRID_COLS || t.row < 0 || t.row >= GRID_ROWS)) return false;

    let nextId = state.nextId;
    if (policy === 'legacy') {
      if (state.tiles.some(t => t.id >= nextId)) return false;
    } else {
      if (!Number.isSafeInteger(nextId) || nextId < 1) return false;
      const ids = new Set<number>();
      let maxId = 0;
      for (const t of state.tiles) {
        if (!Number.isSafeInteger(t.id) || t.id < 1 || ids.has(t.id) ||
            !Number.isInteger(t.widthCells) || t.widthCells < 1 || t.col + t.widthCells > GRID_COLS ||
            !Number.isInteger(t.heightCells) || t.heightCells < 1 || t.row + t.heightCells > GRID_ROWS) {
          return false;
        }
        ids.add(t.id);
        maxId = Math.max(maxId, t.id);
      }
      if (maxId >= nextId) {
        // Old protocol reinforcements could allocate IDs outside the board counter.
        // A unique ID is safe to preserve; changing IDs could break the seal/armor references.
        if (policy !== 'migrate-v1' || maxId === Number.MAX_SAFE_INTEGER) return false;
        nextId = maxId + 1;
      }
    }
    this.tiles = state.tiles;
    this.nextTileId = nextId;
    this.waveHistory = state.history;
    this.lastSpawnWave = state.wave;
    this.lastWaveMeta = state.generation;
    this.rng = createMulberry32(state.random);
    this.buffRng = state.buffs === null ? null : createMulberry32(state.buffs);
    return true;
  }

  reset(seed?: number): void {
    this.tiles = [];
    this.nextTileId = 1;
    this.lastWaveMeta = null;
    this.waveHistory = createWaveHistory();
    this.lastSpawnWave = 1;
    const layoutSeed = seed ?? createEntropySeed();
    this.rng = createMulberry32(layoutSeed);
    this.buffRng = createMulberry32(layoutSeed ^ 0x725ab);
  }

  hasBoss(): boolean {
    return this.tiles.some((t) => t.kind === 'boss_core' && t.hp > 0);
  }

  getBossTile(): Tile | null {
    return this.tiles.find((t) => t.kind === 'boss_core' && t.hp > 0) ?? null;
  }

  getBossHpRatio(): number | null {
    const boss = this.getBossTile();
    if (!boss) return null;
    return Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
  }

  getBossName(): string | null {
    const boss = this.getBossTile();
    return boss?.bossName ?? (boss ? '首领巨核' : null);
  }

  private isOccupied(col: number, row: number, w: number, h: number): boolean {
    if (col < 0 || row < 0 || col + w > GRID_COLS || row + h > GRID_ROWS) {
      return true;
    }
    const maxCol = col + w - 1;
    const maxRow = row + h - 1;
    for (const t of this.tiles) {
      const tMaxCol = t.col + t.widthCells - 1;
      const tMaxRow = t.row + t.heightCells - 1;
      if (t.col <= maxCol && tMaxCol >= col && t.row <= maxRow && tMaxRow >= row) {
        return true;
      }
    }
    return false;
  }

  private isOccupiedExcluding(
    col: number,
    row: number,
    w: number,
    h: number,
    excludeId: number,
  ): boolean {
    if (col < 0 || row < 0 || col + w > GRID_COLS || row + h > GRID_ROWS) {
      return true;
    }
    const maxCol = col + w - 1;
    const maxRow = row + h - 1;
    for (const t of this.tiles) {
      if (t.id === excludeId) continue;
      const tMaxCol = t.col + t.widthCells - 1;
      const tMaxRow = t.row + t.heightCells - 1;
      if (t.col <= maxCol && tMaxCol >= col && t.row <= maxRow && tMaxRow >= row) {
        return true;
      }
    }
    return false;
  }

  /** The first ID that the next spawn can allocate, without reserving it. */
  get nextTileIdMarker(): number {
    return this.nextTileId;
  }

  allocateTileId(): number {
    return this.nextTileId++;
  }

  private placeTile(
    kind: TileKind,
    col: number,
    row: number,
    hp: number,
    value = 0,
    widthCells = 1,
    heightCells = 1,
  ): Tile | null {
    if (this.isOccupied(col, row, widthCells, heightCells)) {
      return null;
    }
    const clampedHp = isSolidTile(kind) ? Math.max(1, Math.round(hp)) : 1;
    const tile: Tile = {
      id: this.allocateTileId(),
      kind,
      col,
      row,
      widthCells,
      heightCells,
      hp: clampedHp,
      maxHp: clampedHp,
      displayHp: clampedHp,
      value,
      hue: hueForTile(kind, clampedHp),
      hitFlash: 0,
      squash: 0,
      triggeredThisTurn: false,
    };
    this.tiles.push(tile);
    return tile;
  }

  private placePracticeTile(spec: SixWavePracticeTile, col = spec.col, row = spec.row): Tile | null {
    if (spec.kind === 'boss_core' || !Number.isFinite(spec.hp) || spec.hp <= 0) return null;
    const tile = this.placeTile(spec.kind, col, row, spec.hp, spec.value, spec.widthCells, spec.heightCells);
    if (tile && spec.shieldHp) tile.shieldHp = tile.maxShieldHp = spec.shieldHp;
    return tile;
  }

  /** Exact authored positions on a fresh board; unlike Six-Wave, never move the marked target. */
  addWeeklyShotTiles(placements: readonly SixWavePracticeTile[]): Tile | null {
    let target: Tile | null = null;
    for (const spec of placements) {
      const tile = this.placePracticeTile(spec);
      if (!tile) return null;
      if (spec.target) target = tile;
    }
    return target;
  }

  /** Author placements preserve survivors and use the board's canonical tile allocator. */
  addSixWavePracticeTiles(wave: number, placements: readonly SixWavePracticeTile[]): Tile | null {
    this.lastSpawnWave = wave;
    const authoredTarget = placements.find(spec => spec.target);
    let target: Tile | null = null;
    if (authoredTarget) {
      target = this.placePracticeTile(authoredTarget);
      if (!target) {
        const width = authoredTarget.widthCells ?? 1;
        const height = authoredTarget.heightCells ?? 1;
        const alternate: { col: number; row: number }[] = [];
        // Keep enough headroom for all three volleys and test the entire footprint.
        for (let row = 1; row <= GRID_ROWS - 4 - height; row++) {
          for (let col = 0; col <= GRID_COLS - width; col++) alternate.push({ col, row });
        }
        alternate.sort((a, b) =>
          Math.abs(a.row - authoredTarget.row) - Math.abs(b.row - authoredTarget.row) ||
          Math.abs(a.col - authoredTarget.col) - Math.abs(b.col - authoredTarget.col) ||
          a.row - b.row || a.col - b.col);
        for (const { col, row } of alternate) {
          target = this.placePracticeTile(authoredTarget, col, row);
          if (target) break;
        }
      }
    }
    for (const spec of placements) if (!spec.target) this.placePracticeTile(spec);
    return target;
  }

  private clearBossFootprint(bossCol = 3): void {
    const bossMinCol = Math.max(0, Math.min(GRID_COLS - 2, bossCol));
    const bossMaxCol = bossMinCol + 1;
    const bossMinRow = 1;
    const bossMaxRow = 2;

    const blockers: Tile[] = [];
    for (const t of this.tiles) {
      const tMaxCol = t.col + t.widthCells - 1;
      const tMaxRow = t.row + t.heightCells - 1;
      if (
        t.col <= bossMaxCol &&
        tMaxCol >= bossMinCol &&
        t.row <= bossMaxRow &&
        tMaxRow >= bossMinRow
      ) {
        blockers.push(t);
      }
    }

    const fallbackCols = [0, 7, 1, 6, 2, 5, 3, 4].filter(
      (c) => c < bossMinCol || c > bossMaxCol,
    );

    for (const blocker of blockers) {
      let moved = false;
      if (blocker.widthCells === 1 && blocker.heightCells === 1) {
        for (const candidateCol of fallbackCols) {
          if (!this.isOccupied(candidateCol, blocker.row, 1, 1)) {
            blocker.col = candidateCol;
            moved = true;
            break;
          }
        }
      }
      if (!moved) {
        const idx = this.tiles.indexOf(blocker);
        if (idx >= 0) {
          this.tiles.splice(idx, 1);
        }
      }
    }
  }

  private getUpperOccupancyRatio(): number {
    let occupied = 0;
    const total = GRID_COLS * 3;
    for (let row = 1; row <= 3; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (this.isOccupied(col, row, 1, 1)) {
          occupied++;
        }
      }
    }
    return occupied / total;
  }

  private applyGeneratedPlacement(
    spec: GeneratedPlacement,
    scaledHp: (mult?: number) => number,
  ): Tile | null {
    const hp = isSolidTile(spec.kind) ? scaledHp(spec.hpMult) : 1;
    const tile = this.placeTile(spec.kind, spec.col, spec.row, hp, spec.value ?? 0);
    if (!tile) return null;

    if (spec.elite === 'shield') {
      this.applyShieldElite(tile, spec.shieldHits ?? 1);
    } else if (spec.elite === 'regen') {
      this.applyRegenElite(tile, spec.regenRate ?? 0.22);
    } else if (spec.elite === 'blitz') {
      this.applyBlitzElite(tile);
    }
    return tile;
  }

  private applyLateDualAffixElites(
    spawned: Tile[],
    wave: number,
    crisisTier: number,
    rng: () => number,
  ): void {
    if (wave < 12 && !(crisisTier >= 3 && wave >= 8)) return;
    const dualChance = 0.22 + Math.min(0.28, Math.max(0, wave - 12) * 0.015);
    let boardShields = this.tiles.filter((t) => t.kind !== 'boss_core' && (t.shieldHp ?? 0) > 0).length;
    let boardRegens = this.tiles.filter((t) => t.kind !== 'boss_core' && (t.regenRate ?? 0) > 0).length;
    let waveShields = spawned.filter((t) => t.kind !== 'boss_core' && (t.shieldHp ?? 0) > 0).length;
    let waveRegens = spawned.filter((t) => t.kind !== 'boss_core' && (t.regenRate ?? 0) > 0).length;
    const hasNearbyAttr = (tile: Tile, attr: 'shieldHp' | 'regenRate'): boolean =>
      this.tiles.some((u) => {
        if (u.id === tile.id || u.kind === 'boss_core' || !u[attr]) return false;
        const dist = Math.max(
          tile.col - u.col - u.widthCells + 1,
          u.col - tile.col,
          tile.row - u.row - u.heightCells + 1,
          u.row - tile.row,
        );
        return dist < 2;
      });

    for (const tile of spawned) {
      if (!tile.isElite || tile.kind === 'boss_core' || rng() >= dualChance) continue;
      if ((tile.shieldHp ?? 0) > 0 && !(tile.regenRate ?? 0)) {
        if (waveRegens < 2 && boardRegens < 4 && !hasNearbyAttr(tile, 'regenRate')) {
          tile.regenRate = 0.16;
          waveRegens++;
          boardRegens++;
        }
      } else if (!(tile.shieldHp ?? 0) && ((tile.regenRate ?? 0) > 0 || tile.fastStep)) {
        if (waveShields < 2 && boardShields < 5 && !hasNearbyAttr(tile, 'shieldHp')) {
          tile.shieldHp = 1;
          tile.maxShieldHp = 1;
          waveShields++;
          boardShields++;
        }
      }
    }
  }

  spawnWave(
    wave: number,
    mode: GameMode,
    ballCount: number,
    options?: SpawnWaveOptions,
  ): void {
    this.lastSpawnWave = wave;
    const tierCfg = getCrisisTierConfig(options?.crisisTier ?? 1);
    const stage = getStageInfo(wave);
    const suppressFreeAddBall = Boolean(options?.suppressFreeAddBall && mode === 'roguelite');
    const isBossWave = mode === 'roguelite' && wave >= 5 && wave % 5 === 0;
    const rng = options?.rng ?? this.rng;

    // Balanced HP scaling accounting for multi-dimensional circuits and weapon remodels
    const baseHp =
      mode === 'zen'
        ? Math.max(3, Math.round(3 + wave * 1.45 + ballCount * 0.25))
        : Math.max(
            4,
            Math.round(
              (4 + wave * 2.75 + ballCount * 0.44) * stage.mult * tierCfg.hpMult,
            ),
          );

    const scaledHp = (mult = 1): number =>
      Math.max(2, Math.round(baseHp * mult));

    if (isBossWave) {
      const profile = bossProfileForWave(wave);
      const reserved = this.waveHistory.pendingBossCol;
      const bossCol = reserved !== undefined && !this.isOccupied(reserved, 1, 2, 2)
        ? reserved
        : chooseBossColumn((c, r) => this.isOccupied(c, r, 1, 1), 2, this.waveHistory.bossCols, rng);
      this.clearBossFootprint(bossCol);
      const bossPlan = generateBossWavePlan({
        bossCol,
        existing: this.tiles,
        wave,
        archetype: profile.archetype,
        crisisTier: tierCfg.tier,
        suppressFreeAddBall,
        rng,
        history: this.waveHistory,
      });

      const bossHp = Math.max(
        80,
        Math.round(baseHp * (profile.hpMult * 1.38) + ballCount * 3.4 * tierCfg.hpMult),
      );
      const boss = this.placeTile('boss_core', bossPlan.bossCol, 1, bossHp, 0, 2, 2);
      if (boss) {
        boss.bossArchetype = profile.archetype;
        boss.bossName = profile.name;
        boss.hue = profile.hue;
        boss.isElite = true;
        const shieldCount =
          wave <= 5
            ? tierCfg.tier >= 3 ? 2 : 1
            : wave <= 10
              ? 2
              : tierCfg.tier >= 4 ? 3 : 2;
        boss.shieldHp = shieldCount;
        boss.maxShieldHp = shieldCount;
        if (wave >= 15) {
          boss.regenRate = 0.09;
        }
      }

      const spawned: Tile[] = [];
      for (const spec of bossPlan.placements) {
        const placed = this.applyGeneratedPlacement(spec, scaledHp);
        if (placed) spawned.push(placed);
      }
      this.applyLateDualAffixElites(spawned, wave, tierCfg.tier, rng);

      this.lastWaveMeta = bossPlan.meta;
      return;
    }

    const avoidBossCenter = mode === 'roguelite' && wave % 5 === 4;
    const plan = generateNormalWavePlan({
      wave,
      mode,
      crisisTier: tierCfg.tier,
      eliteChanceBoost: tierCfg.eliteChanceBoost,
      avoidBossCenter,
      suppressFreeAddBall,
      isOccupied: (col, row) => this.isOccupied(col, row, 1, 1),
      upperOccupancyRatio: this.getUpperOccupancyRatio(),
      existing: this.tiles,
      rng,
      history: this.waveHistory,
    });

    const spawned: Tile[] = [];
    for (const spec of plan.placements) {
      const placed = this.applyGeneratedPlacement(spec, scaledHp);
      if (placed) spawned.push(placed);
    }
    if (mode === 'roguelite') {
      this.applyLateDualAffixElites(spawned, wave, tierCfg.tier, rng);
      // Mark an exposed target without displacing devices or consuming layout RNG.
      if (wave >= 17 && (wave % 5 === 2 || (wave >= 31 && wave % 5 === 4))) {
        const target = spawned.filter(t => isSolidTile(t.kind) && t.kind !== 'bomb' &&
          !this.tiles.some(other => other.row > t.row && isSolidTile(other.kind) &&
            other.col <= t.col && t.col < other.col + other.widthCells))
          .sort((a, b) => b.row - a.row || b.hp - a.hp)[0];
        if (target) {
          target.chargeTurns = wave % 5 === 4 || wave >= 46 ? 1 : 2;
          target.chargeDamage = wave >= 41 ? 2 : 1;
        }
      }
    }

    if (mode === 'roguelite' && wave >= 8) this.assignBuffs(spawned, wave, options?.rng ?? this.buffRng ?? this.rng);
    this.lastWaveMeta = plan.meta;
  }

  private assignBuffs(spawned: Tile[], wave: number, rng: () => number): void {
    // Alternate ordinary and elite picks, leaving at least one candidate unbuffed.
    const pool = spawned.filter(t => !t.chargeTurns && (t.kind === 'square' || t.kind.startsWith('tri_')));
    const limit = Math.min(Math.max(0, pool.length - 1), wave < 16 ? 1 : wave < 31 ? 2 : wave < 46 ? 3 : 4);
    const used = new Set<EnemyBuff>();
    const shields = this.tiles.filter(t => t.kind !== 'boss_core' && t.shieldHp);
    let shieldSlots = Math.min(5 - shields.length, 2 - spawned.filter(t => t.shieldHp).length);
    for (let i = 0; i < limit; i++) {
      const preferred = pool.filter(t => !!t.isElite === (i % 2 === 1));
      const candidates = preferred.length ? preferred : pool;
      const tile = candidates[Math.floor(rng() * candidates.length)]!;
      pool.splice(pool.indexOf(tile), 1);
      const near = (t: Tile) => Math.max(Math.abs(t.col - tile.col), Math.abs(t.row - tile.row)) < 2;
      const types: EnemyBuff[] = [];
      if (!this.tiles.some(t => t.buff === 'shell' && near(t))) types.push('shell');
      if (shieldSlots > 0 && !shields.some(near)) types.push('ward');
      if (wave >= 16 && !tile.fastStep && !used.has('fury')) types.push('fury');
      if (!types.length) continue;
      const fresh = types.filter(id => !used.has(id));
      const choices = fresh.length ? fresh : types;
      tile.buff = choices[Math.floor(rng() * choices.length)]!;
      used.add(tile.buff);
      if (tile.buff === 'ward') {
        shields.push(tile);
        shieldSlots--;
      }
      if (tile.buff === 'shell') tile.armorHits = tile.isElite ? 5 : 3;
    }
  }

  private applyShieldElite(tile: Tile, shieldHits: number): void {
    tile.shieldHp = shieldHits;
    tile.maxShieldHp = shieldHits;
    tile.isElite = true;
  }

  private applyRegenElite(tile: Tile, regenRate: number): void {
    tile.regenRate = regenRate;
    tile.isElite = true;
    tile.hue = 145;
  }

  private applyBlitzElite(tile: Tile): void {
    tile.fastStep = true;
    tile.isElite = true;
    tile.hue = 36;
  }

  hasDangerWarning(): boolean {
    return this.tiles.some(
      (t) =>
        isSolidTile(t.kind) &&
        (t.row + t.heightCells - 1 >= 8 ||
          (Boolean(t.fastStep) && !t.cryoFrozen && t.row + t.heightCells - 1 >= 7)),
    );
  }

  advanceRows(
    mode: GameMode,
    onEvent?: (ev: GameEvent) => void,
  ): 'ok' | 'zen_shield' | 'breach' {
    for (const tile of this.tiles) {
      tile.row += 1;
    }

    this.tiles = this.tiles.filter((tile) => {
      if (!isSolidTile(tile.kind) && tile.row >= 10) {
        return false;
      }
      return true;
    });

    const breached = this.tiles.some(
      (tile) => isSolidTile(tile.kind) && tile.row + tile.heightCells - 1 >= 10,
    );

    if (!breached) {
      return 'ok';
    }

    if (mode === 'zen') {
      this.triggerZenShield(onEvent);
      return 'zen_shield';
    }

    return 'breach';
  }

  advanceRoguelikeTurn(
    onEvent?: (ev: GameEvent) => void,
    bossPulseActive = false,
    fusionInferno = false,
    linePressure = 0,
    protocol = false,
  ): RoguelikeAdvanceOutcome {
    // 0. End-of-turn Plasma Burn true damage (rebalanced so bosses require active targeting)
    const burning = this.tiles.filter((t) => isSolidTile(t.kind) && t.hp > 0 && (t.burnStacks ?? 0) > 0);
    for (const tile of burning) {
      if (!this.tiles.includes(tile) || tile.hp <= 0) continue;
      const stacks = tile.burnStacks ?? 0;
      const mult = fusionInferno ? 1.45 : 1;
      const cap = tile.kind === 'boss_core' ? 0.105 : 0.2;
      const perStack = tile.kind === 'boss_core' ? 0.035 : 0.05;
      const pctRaw = Math.round(tile.hp * Math.min(cap, stacks * perStack * mult));
      // Uninvested single-stack weapon burn is bounded; multi-stack burn builds unlock full %HP burn
      const singleStackCap = Math.max(4, Math.round((12 + this.lastSpawnWave * 3.5) * mult));
      const burnDmg = Math.min(
        tile.hp,
        protocol ? Math.round(stacks * (2 + this.lastSpawnWave) * mult) : Math.max(stacks * 2, stacks === 1 ? Math.min(pctRaw, singleStackCap) : pctRaw),
      );
      const center = tileCenter(tile);
      onEvent?.({ type: 'burn_tick', x: center.x, y: center.y, damage: burnDmg });
      tile.hp = Math.max(0, tile.hp - burnDmg);
      tile.hitFlash = 0.7;
      tile.burnStacks = Math.max(0, stacks - 1);
      if (tile.hp <= 0) {
        const idx = this.tiles.indexOf(tile);
        if (idx >= 0) this.tiles.splice(idx, 1);
        onEvent?.({
          type: 'brick_destroy',
          x: center.x,
          y: center.y,
          hue: 22,
          kind: tile.kind, elite: !!tile.isElite, contractElite: !!tile.contractElite,
          combo: 1,
        });
      }
    }

    // 1. End-of-turn Regen Crystals
    for (const tile of this.tiles) {
      if (isSolidTile(tile.kind) && tile.hp > 0 && (tile.regenRate ?? 0) > 0 && !tile.corroded) {
        const heal = Math.max(1, Math.ceil(tile.maxHp * (tile.regenRate ?? 0.22)));
        if (tile.hp < tile.maxHp) {
          tile.hp = Math.min(tile.maxHp, tile.hp + heal);
          tile.squash = 0.16;
        }
      }
    }

    // 2. Boss aura (Wave 10+): grant 1 shield to up to 2 unshielded solid neighbors
    if (bossPulseActive) {
      let granted = 0;
      for (const tile of this.tiles) {
        if (
          tile.kind !== 'boss_core' &&
          !pendingBreach(tile) &&
          isSolidTile(tile.kind) &&
          tile.hp > 0 &&
          (tile.shieldHp ?? 0) <= 0
        ) {
          this.applyShieldElite(tile, 1);
          tile.hitFlash = 0.6;
          granted++;
          if (granted >= 2) break;
        }
      }
    }

    // 3. Advance rows from bottom to top so 2-step Blitz tiles never overlap lower bricks
    const sorted = [...this.tiles].sort((a, b) => b.row - a.row);
    for (const tile of sorted) {
      const wantsDouble = Boolean(tile.fastStep) && !tile.cryoFrozen;
      if (wantsDouble) {
        const canMoveTwo =
          tile.row + 2 + tile.heightCells - 1 >= 10 ||
          !this.isOccupiedExcluding(
            tile.col,
            tile.row + 2,
            tile.widthCells,
            tile.heightCells,
            tile.id,
          );
        tile.row += canMoveTwo ? 2 : 1;
      } else {
        tile.row += 1;
      }
      tile.cryoFrozen = false;
    }

    // 4. Clean up non-solid gizmos reaching row 10+
    this.tiles = this.tiles.filter((tile) => {
      if (!isSolidTile(tile.kind) && tile.row >= 10) {
        return false;
      }
      return true;
    });

    // 5. Check bottom-line breach & calculate graded Core Shield damage
    let bossBreached = false;
    let shieldDamage = 0;
    let breachedCount = 0;
    let eliteBreaches = 0;
    let furyDamage = 0;
    let chargedDamage = 0;
    const survivors: Tile[] = [];

    for (const tile of this.tiles) {
      const reachesLine = isSolidTile(tile.kind) && tile.row + tile.heightCells - 1 >= 10 - (tile.kind === 'boss_core' ? 0 : linePressure);
      if (!reachesLine) {
        if (tile.buff === 'ward') {
          tile.shieldHp = Math.max(1, tile.shieldHp ?? 0);
          tile.maxShieldHp = Math.max(tile.shieldHp, tile.maxShieldHp ?? 0);
          tile.buff = undefined;
        }
        if (tile.chargeTurns && --tile.chargeTurns === 0) {
          chargedDamage += tile.chargeDamage ?? 1;
        }
        survivors.push(tile);
        continue;
      }
      if (tile.kind === 'boss_core') {
        bossBreached = true;
        survivors.push(tile);
      } else {
        breachedCount++;
        if (tile.isElite) eliteBreaches++;
        if (tile.buff === 'fury') furyDamage++;
        shieldDamage += breachDamage(tile);
        // Escapes aren't kills. Never grant score, recharge or kill-chain rewards.
      }
    }

    this.tiles = survivors;
    if (bossBreached) {
      // Surviving a ram buys another shot. Return the boss to an empty footprint.
      const boss = this.getBossTile()!;
      for (let row = 1; row <= 8; row++) {
        if (!this.isOccupiedExcluding(boss.col, row, 2, 2, boss.id)) {
          boss.row = row;
          break;
        }
      }
      shieldDamage += breachDamage(boss);
      breachedCount++;
    }
    return { bossBreached, shieldDamage, breachedCount, eliteBreaches, furyDamage, chargedDamage };
  }

  triggerZenShield(onEvent?: (ev: GameEvent) => void): number {
    const survivors: Tile[] = [];
    let destroyed = 0;

    for (const tile of this.tiles) {
      const reachesDangerZone =
        tile.row >= 7 || tile.row + tile.heightCells - 1 >= 7;
      if (reachesDangerZone) {
        destroyed++;
        if (isSolidTile(tile.kind)) {
          const center = tileCenter(tile);
          onEvent?.({
            type: 'brick_destroy',
            x: center.x,
            y: center.y,
            hue: tile.hue,
            kind: tile.kind, elite: !!tile.isElite,
            combo: 1,
          });
        }
      } else {
        survivors.push(tile);
      }
    }

    this.tiles = survivors;
    onEvent?.({ type: 'zen_shield' });
    return destroyed;
  }

  damageTile(
    tile: Tile,
    amount: number,
    onEvent?: (ev: GameEvent) => void,
    crit = false,
    source?: DamageTileOptions,
  ): boolean {
    if (!isSolidTile(tile.kind) || tile.hp <= 0 || amount <= 0) {
      return false;
    }
    const existingIndex = this.tiles.indexOf(tile);
    if (existingIndex < 0) {
      return false;
    }

    const baseCombo = source?.combo ?? 1;
    const center = tileCenter(tile);

    if (source?.corrosionBonus && source.corrosionBonus > 0) {
      tile.corroded = true;
    }
    if (source?.forceCryo || (source?.applyCryo && tile.fastStep)) {
      tile.cryoFrozen = true;
    }
    if (source?.burnStacks && source.burnStacks > 0) {
      tile.burnStacks = Math.min(5, (tile.burnStacks ?? 0) + source.burnStacks);
    }

    let rawDamage = amount;

    if ((tile.shieldHp ?? 0) > 0) {
      const empMult = source?.empMult ?? 1;
      if (empMult > 1) {
        tile.shieldHp = 0;
        if (source?.tacticalBreacher || tile.kind === 'boss_core') {
          tile.armorBroken = true;
        }
        rawDamage = amount * empMult;
        onEvent?.({
          type: 'shield_break',
          x: center.x,
          y: center.y,
          fullBreak: true,
        });
      } else {
        tile.shieldHp = Math.max(0, (tile.shieldHp ?? 1) - 1);
        tile.hitFlash = 1;
        tile.squash = 0.22;
        if (tile.shieldHp === 0 && (source?.tacticalBreacher || tile.kind === 'boss_core')) {
          tile.armorBroken = true;
        }
        onEvent?.({
          type: 'shield_break',
          x: center.x,
          y: center.y,
          fullBreak: tile.shieldHp === 0,
        });
        return false;
      }
    }

    if (tile.kind === 'boss_core' && source?.bossDamageBonus && source.bossDamageBonus > 0) {
      rawDamage *= 1 + source.bossDamageBonus;
    }
    if (tile.armorBroken) {
      rawDamage *= source?.tacticalBreacher ? 1.38 : 1.22;
    }
    if (tile.corroded) {
      const vuln = source?.corrosionBonus && source.corrosionBonus > 0 ? source.corrosionBonus : 0.2;
      rawDamage *= 1 + vuln;
    }
    if (tile.cryoFrozen) {
      rawDamage *= 1.18;
    }

    if (tile.buff === 'shell' && tile.armorHits) {
      rawDamage *= 0.6;
      if (--tile.armorHits === 0) tile.buff = undefined;
    }
    if (source?.discharge) rawDamage += tile.maxHp * (tile.kind === 'boss_core' ? 0.035 : 0.15);
    const appliedDamage = Math.min(tile.hp, Math.max(1, Math.round(rawDamage)));
    tile.hp = Math.max(0, tile.hp - appliedDamage);
    tile.hitFlash = 1;
    tile.squash = 0.25;

    onEvent?.({
      type: 'brick_hit',
      x: center.x,
      y: center.y,
      hue: tile.hue,
      combo: baseCombo,
      crit,
      damage: appliedDamage,
    });

    // Boss 50% HP phase shift
    if (
      tile.kind === 'boss_core' &&
      tile.hp > 0 &&
      !tile.bossPhaseTriggered &&
      tile.hp <= tile.maxHp * 0.5
    ) {
      tile.bossPhaseTriggered = true;
      this.triggerBossPhaseShift(tile, onEvent);
    }

    if (tile.hp > 0) {
      return false;
    }

    this.tiles.splice(existingIndex, 1);
    onEvent?.({
      type: 'brick_destroy',
      x: center.x,
      y: center.y,
      hue: tile.hue,
      kind: tile.kind, elite: !!tile.isElite, contractElite: !!tile.contractElite,
      combo: baseCombo,
    });

    if (tile.kind !== 'bomb') {
      return true;
    }

    this.resolveBombChain(tile, baseCombo, onEvent);
    return true;
  }

  private triggerBossPhaseShift(boss: Tile, onEvent?: (ev: GameEvent) => void): void {
    const center = tileCenter(boss);
    const arch = boss.bossArchetype ?? 'aegis';
    const emergencyShield = this.lastSpawnWave >= 15 ? 2 : 1;
    if (arch === 'aegis' || arch === 'titan') {
      boss.shieldHp = (boss.shieldHp ?? 0) + emergencyShield;
      boss.maxShieldHp = Math.max(boss.maxShieldHp ?? 1, boss.shieldHp);
    } else if (arch === 'overmind') {
      boss.hp = Math.min(boss.maxHp, boss.hp + Math.round(boss.maxHp * 0.1));
      boss.shieldHp = (boss.shieldHp ?? 0) + emergencyShield;
      boss.maxShieldHp = Math.max(boss.maxShieldHp ?? 1, boss.shieldHp);
    } else if (arch === 'sovereign') {
      boss.shieldHp = (boss.shieldHp ?? 0) + emergencyShield;
      boss.maxShieldHp = Math.max(boss.maxShieldHp ?? 1, boss.shieldHp);
      for (const col of [2, 5, 1, 6]) {
        if (canPlaceBlackHole({ col, row: 5 }, this.tiles) && this.placeTile('black_hole', col, 5, 1)) {
          break;
        }
      }
    }
    boss.hitFlash = 1;
    boss.squash = 0.35;
    onEvent?.({
      type: 'boss_phase',
      x: center.x,
      y: center.y,
      name: boss.bossName ?? '首领巨核',
    });
  }

  private resolveBombChain(
    initialBomb: Tile,
    baseCombo: number,
    onEvent?: (ev: GameEvent) => void,
  ): void {
    const bombQueue: Tile[] = [initialBomb];
    const explodedBombIds = new Set<number>();
    let chainStep = 0;

    while (bombQueue.length > 0) {
      const bomb = bombQueue.shift()!;
      if (explodedBombIds.has(bomb.id)) {
        continue;
      }
      explodedBombIds.add(bomb.id);
      chainStep++;

      const bombCenter = tileCenter(bomb);
      onEvent?.({
        type: 'bomb_explode',
        x: bombCenter.x,
        y: bombCenter.y,
        radius: CELL_SIZE * 1.85,
      });

      const blastDamage = Math.max(bomb.maxHp, bomb.value || 0, 14);
      const minCol = bomb.col - 1;
      const maxCol = bomb.col + bomb.widthCells;
      const minRow = bomb.row - 1;
      const maxRow = bomb.row + bomb.heightCells;

      const victims = this.tiles.filter((candidate) => {
        if (!isSolidTile(candidate.kind) || candidate.hp <= 0) {
          return false;
        }
        const cMaxCol = candidate.col + candidate.widthCells - 1;
        const cMaxRow = candidate.row + candidate.heightCells - 1;
        return (
          candidate.col <= maxCol &&
          cMaxCol >= minCol &&
          candidate.row <= maxRow &&
          cMaxRow >= minRow
        );
      });

      for (const victim of victims) {
        if (victim.hp <= 0) continue;
        const idx = this.tiles.indexOf(victim);
        if (idx < 0) continue;

        if ((victim.shieldHp ?? 0) > 0) {
          victim.shieldHp = 0;
          const vCenter = tileCenter(victim);
          onEvent?.({
            type: 'shield_break',
            x: vCenter.x,
            y: vCenter.y,
            fullBreak: true,
          });
        }

        const dealt = Math.min(victim.hp, blastDamage);
        victim.hp -= dealt;
        victim.hitFlash = 1;
        victim.squash = 0.25;

        const vCenter = tileCenter(victim);
        onEvent?.({
          type: 'brick_hit',
          x: vCenter.x,
          y: vCenter.y,
          hue: victim.hue,
          combo: baseCombo + chainStep,
          crit: false,
          damage: dealt,
        });

        if (victim.hp <= 0) {
          this.tiles.splice(idx, 1);
          onEvent?.({
            type: 'brick_destroy',
            x: vCenter.x,
            y: vCenter.y,
            hue: victim.hue,
            kind: victim.kind, elite: !!victim.isElite, contractElite: !!victim.contractElite,
            combo: baseCombo + chainStep,
          });
          if (victim.kind === 'bomb' && !explodedBombIds.has(victim.id)) {
            bombQueue.push(victim);
          }
        }
      }
    }
  }

  /** Fusion Inferno synergy: micro 3x3 blast at a destroyed brick's location. */
  detonateMicroFusion(
    originTile: Tile,
    blastDamage: number,
    combo: number,
    onEvent?: (ev: GameEvent) => void,
    applyCryo = false,
  ): void {
    const center = tileCenter(originTile);
    onEvent?.({
      type: 'bomb_explode',
      x: center.x,
      y: center.y,
      radius: CELL_SIZE * 1.45,
    });

    const minCol = originTile.col - 1;
    const maxCol = originTile.col + originTile.widthCells;
    const minRow = originTile.row - 1;
    const maxRow = originTile.row + originTile.heightCells;

    const victims = this.tiles.filter((c) => {
      if (!isSolidTile(c.kind) || c.hp <= 0) return false;
      const cMaxCol = c.col + c.widthCells - 1;
      const cMaxRow = c.row + c.heightCells - 1;
      return c.col <= maxCol && cMaxCol >= minCol && c.row <= maxRow && cMaxRow >= minRow;
    });

    for (const v of victims) {
      if (v.hp > 0) {
        this.damageTile(v, blastDamage, onEvent, false, { combo, applyCryo });
      }
    }
  }

  /** Drops high-blast bombs onto free cells (used by Fusion Core Overdrive Ultimate). */
  spawnBonusBombs(count: number, blastPower: number): number {
    const slots: WaveSlot[] = [];
    const reserved = this.waveHistory.pendingBossCol;
    const boss = this.getBossTile();
    for (let row = 1; row <= 6; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (row <= 2 && reserved !== undefined && (col === reserved || col === reserved + 1)) continue;
        if (boss && row === boss.row + boss.heightCells && (col === boss.col || col === boss.col + 1)) continue;
        slots.push({ row, col, role: 'open' });
      }
    }
    const layout = new WaveLayout(slots, this.tiles, this.rng);
    for (let i = 0; i < count; i++) {
      if (!layout.device('bomb', 3, { airdrop: true })) break;
    }
    for (const { col, row } of layout.placements) {
      this.placeTile('bomb', col, row, 2, Math.max(18, Math.round(blastPower)));
    }
    return layout.placements.length;
  }

  /** Fires a vertical support laser along `col` (used by Thunder Core Ultimate & Combo Overclock). */
  fireColumnLaser(
    col: number,
    damage: number,
    hue: number,
    onEvent?: (ev: GameEvent) => void,
    source?: DamageTileOptions,
  ): { x1: number; y1: number; x2: number; y2: number; hue: number } {
    const x = GRID_OFFSET_X + col * CELL_SIZE + CELL_SIZE * 0.5;
    const beam = {
      x1: x,
      y1: GRID_OFFSET_Y,
      x2: x,
      y2: GRID_OFFSET_Y + GRID_ROWS * CELL_SIZE,
      hue,
    };
    onEvent?.({ type: 'laser_fire', ...beam });

    const targets = this.tiles.filter(
      (c) => isSolidTile(c.kind) && c.hp > 0 && c.col <= col && c.col + c.widthCells - 1 >= col,
    );
    for (const target of targets) {
      if (target.hp > 0) {
        this.damageTile(target, damage, onEvent, true, source);
      }
    }
    return beam;
  }

  findHighestHpSolid(): Tile | null {
    let best: Tile | null = null;
    for (const t of this.tiles) {
      if (!isSolidTile(t.kind) || t.hp <= 0) continue;
      if (!best || t.hp > best.hp) {
        best = t;
      }
    }
    return best;
  }

  findDensestColumns(count: number, focusCol?: number): number[] {
    const scores = new Array<number>(GRID_COLS).fill(0);
    for (const t of this.tiles) {
      if (!isSolidTile(t.kind) || t.hp <= 0) continue;
      for (let c = t.col; c < t.col + t.widthCells && c < GRID_COLS; c++) {
        scores[c] = (scores[c] ?? 0) + t.hp + (t.kind === 'boss_core' ? 120 : 20);
      }
    }
    return scores
      .map((s, col) => {
        const nearBoost = focusCol !== undefined && s > 0 && Math.abs(col - focusCol) <= 2 ? 1.35 : 1;
        return { col, s: s * nearBoost };
      })
      .sort((a, b) => b.s - a.s)
      .slice(0, count)
      .map((e) => e.col);
  }

  fireLaser(
    tile: Tile,
    damage: number,
    onEvent?: (ev: GameEvent) => void,
    source?: DamageTileOptions,
  ): Array<{ x1: number; y1: number; x2: number; y2: number; hue: number }> {
    const horizontal = tile.kind === 'laser_h' || tile.kind === 'laser_cross';
    const vertical = tile.kind === 'laser_v' || tile.kind === 'laser_cross';
    if (!horizontal && !vertical) {
      return [];
    }

    const center = tileCenter(tile);
    const beams: Array<{ x1: number; y1: number; x2: number; y2: number; hue: number }> = [];
    const hue = tile.hue || 270;

    if (horizontal) {
      const beam = {
        x1: GRID_OFFSET_X,
        y1: center.y,
        x2: GRID_OFFSET_X + GRID_COLS * CELL_SIZE,
        y2: center.y,
        hue,
      };
      beams.push(beam);
      onEvent?.({ type: 'laser_fire', ...beam });
    }

    if (vertical) {
      const beam = {
        x1: center.x,
        y1: GRID_OFFSET_Y,
        x2: center.x,
        y2: GRID_OFFSET_Y + GRID_ROWS * CELL_SIZE,
        hue,
      };
      beams.push(beam);
      onEvent?.({ type: 'laser_fire', ...beam });
    }

    // Snapshot before applying damage, since a blast can remove later targets.
    const targets: Tile[] = [];
    for (const candidate of this.tiles) {
      if (!isSolidTile(candidate.kind) || candidate.hp <= 0) {
        continue;
      }
      const hitsRow =
        horizontal &&
        candidate.row <= tile.row &&
        candidate.row + candidate.heightCells - 1 >= tile.row;
      const hitsCol =
        vertical &&
        candidate.col <= tile.col &&
        candidate.col + candidate.widthCells - 1 >= tile.col;
      if (hitsRow || hitsCol) {
        targets.push(candidate);
      }
    }

    for (const target of targets) {
      if (target.hp > 0) {
        this.damageTile(target, damage, onEvent, false, source);
      }
    }

    return beams;
  }

  triggerOverdriveWave(
    damageAmount: number,
    onEvent?: (ev: GameEvent) => void,
    options?: { detonateBombs?: boolean },
  ): number {
    // Physical occlusion law: the launcher shockwave strikes only the exposed
    // frontline target in each column (plus volatile bombs when Fusion detonates),
    // so front-row bricks act as real physical cover for backline targets & seals.
    const exposed = new Set<Tile>();
    for (let col = 0; col < GRID_COLS; col++) {
      let front: Tile | null = null;
      let frontBottom = -1;
      for (const t of this.tiles) {
        if (!isSolidTile(t.kind) || t.hp <= 0) continue;
        if (col < t.col || col >= t.col + t.widthCells) continue;
        const bottom = t.row + t.heightCells - 1;
        if (bottom > frontBottom) {
          frontBottom = bottom;
          front = t;
        }
      }
      if (front) exposed.add(front);
    }
    if (options?.detonateBombs) {
      for (const t of this.tiles) {
        if (t.kind === 'bomb' && t.hp > 0) exposed.add(t);
      }
    }
    const targets = [...exposed];
    let affected = 0;

    for (const target of targets) {
      if (target.hp > 0 && this.tiles.includes(target)) {
        affected++;
        const dmg = options?.detonateBombs && target.kind === 'bomb'
          ? Math.max(target.hp, damageAmount)
          : damageAmount;
        this.damageTile(target, dmg, onEvent, true, { empMult: 1.35 });
      }
    }

    onEvent?.({ type: 'overdrive_cast' });
    return affected;
  }
}
