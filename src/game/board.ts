import {
  CELL_SIZE,
  GRID_COLS,
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GRID_ROWS,
  GameEvent,
  GameMode,
  Tile,
  TileKind,
} from './types';
import { tileRect } from './physics';
import { getCrisisTierConfig, getStageInfo } from './perks';

const SOLID_KINDS = new Set<TileKind>([
  'square',
  'tri_tl',
  'tri_tr',
  'tri_bl',
  'tri_br',
  'bomb',
  'boss_core',
]);

const TRIANGLE_KINDS: TileKind[] = ['tri_tl', 'tri_tr', 'tri_bl', 'tri_br'];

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

export interface SpawnWaveOptions {
  crisisTier?: number;
  suppressFreeAddBall?: boolean;
}

export interface DamageTileOptions {
  isBomb?: boolean;
  combo?: number;
  empMult?: number;
  corrosionBonus?: number;
  applyCryo?: boolean;
}

export interface RoguelikeAdvanceOutcome {
  bossBreached: boolean;
  shieldDamage: number;
  breachedCount: number;
}

export class BoardManager {
  tiles: Tile[] = [];
  private nextTileId = 1;

  reset(): void {
    this.tiles = [];
    this.nextTileId = 1;
  }

  hasBoss(): boolean {
    return this.tiles.some((t) => t.kind === 'boss_core' && t.hp > 0);
  }

  getBossHpRatio(): number | null {
    const boss = this.tiles.find((t) => t.kind === 'boss_core' && t.hp > 0);
    if (!boss) return null;
    return Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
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
      id: this.nextTileId++,
      kind,
      col,
      row,
      widthCells,
      heightCells,
      hp: clampedHp,
      maxHp: clampedHp,
      value,
      hue: hueForTile(kind, clampedHp),
      hitFlash: 0,
      squash: 0,
      triggeredThisTurn: false,
    };
    this.tiles.push(tile);
    return tile;
  }

  private clearBossFootprint(): void {
    const bossMinCol = 3;
    const bossMaxCol = 4;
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

    for (const blocker of blockers) {
      let moved = false;
      if (blocker.widthCells === 1 && blocker.heightCells === 1) {
        for (const candidateCol of [0, 7, 1, 6, 2, 5]) {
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

  spawnWave(
    wave: number,
    mode: GameMode,
    ballCount: number,
    options?: SpawnWaveOptions,
  ): void {
    const tierCfg = getCrisisTierConfig(options?.crisisTier ?? 1);
    const stage = getStageInfo(wave);
    const suppressFreeAddBall = Boolean(options?.suppressFreeAddBall && mode === 'roguelite');
    const isBossWave = mode === 'roguelite' && wave >= 5 && wave % 5 === 0;

    const baseHp =
      mode === 'zen'
        ? Math.max(3, Math.round(3 + wave * 1.35 + ballCount * 0.25))
        : Math.max(
            2,
            Math.round(
              (2 + wave * 2.1 + ballCount * 0.58) * stage.mult * tierCfg.hpMult,
            ),
          );

    const scaledHp = (mult = 1): number =>
      Math.max(mode === 'zen' ? 2 : 1, Math.round(baseHp * mult));

    if (wave === 1) {
      this.spawnOpeningWave(mode, scaledHp, suppressFreeAddBall);
      return;
    }

    if (isBossWave) {
      this.clearBossFootprint();
      const bossHp = Math.max(
        32,
        Math.round(baseHp * (3.8 + stage.chapter * 0.85) + ballCount * 2.5 * tierCfg.hpMult),
      );
      const boss = this.placeTile('boss_core', 3, 1, bossHp, 0, 2, 2);
      if (boss && wave >= 10) {
        const shieldCount = wave >= 15 || tierCfg.tier >= 4 ? 2 : 1;
        boss.shieldHp = shieldCount;
        boss.maxShieldHp = shieldCount;
        boss.isElite = true;
      }

      const flankL = this.placeTile('tri_br', 0, 1, scaledHp(0.9));
      this.placeTile('bomb', 1, 1, scaledHp(0.65));
      const guardL = this.placeTile('square', 2, 1, scaledHp(1.15));
      const guardR = this.placeTile('square', 5, 1, scaledHp(1.15));
      this.placeTile('bomb', 6, 1, scaledHp(0.65));
      const flankR = this.placeTile('tri_bl', 7, 1, scaledHp(0.9));

      if (wave >= 10) {
        if (guardL) this.applyShieldElite(guardL, 1);
        if (guardR) this.applyShieldElite(guardR, 1);
      }
      if (wave >= 15) {
        if (flankL) this.applyRegenElite(flankL, 0.25);
        if (flankR) this.applyRegenElite(flankR, 0.25);
      }

      if (!suppressFreeAddBall) {
        if (!this.placeTile('add_ball', 0, 2, 1, 1)) {
          this.placeTile('add_ball', 7, 2, 1, 1);
        }
      }
      this.placeTile('laser_v', 2, 2, 1);
      this.placeTile('laser_v', 5, 2, 1);
      return;
    }

    const pattern = (wave - 2) % 5;
    const avoidBossCenter = mode === 'roguelite' && wave % 5 === 4;
    const addBallValue = wave >= 6 && wave % 3 === 0 ? 2 : 1;

    const placeMaybeBall = (col: number, row: number, val = addBallValue): void => {
      if (suppressFreeAddBall) {
        const elite = this.placeTile('square', col, row, scaledHp(1.15));
        if (elite) this.applyShieldElite(elite, 1);
      } else {
        this.placeTile('add_ball', col, row, 1, val);
      }
    };

    if (pattern === 0) {
      this.placeTile('square', 0, 1, scaledHp(1.1));
      this.placeTile('tri_bl', 1, 1, scaledHp(0.95));
      this.placeTile('bomb', 2, 1, scaledHp(0.65));
      if (!avoidBossCenter) {
        this.placeTile('laser_h', 3, 1, 1);
        this.placeTile('square', 4, 1, scaledHp(1.15));
      }
      this.placeTile('bomb', 5, 1, scaledHp(0.65));
      this.placeTile('tri_br', 6, 1, scaledHp(0.95));
      placeMaybeBall(7, 1, addBallValue);
    } else if (pattern === 1) {
      this.placeTile('tri_tl', 0, 1, scaledHp(0.9));
      this.placeTile('bumper', 1, 1, 1);
      this.placeTile('square', 2, 1, scaledHp(1.15));
      if (!avoidBossCenter) {
        placeMaybeBall(3, 1, addBallValue);
        this.placeTile('splitter', 4, 1, 1);
      } else {
        placeMaybeBall(0, 2, addBallValue);
      }
      this.placeTile('square', 5, 1, scaledHp(1.15));
      this.placeTile('bumper', 6, 1, 1);
      this.placeTile('tri_tr', 7, 1, scaledHp(0.9));
    } else if (pattern === 2) {
      const laserKind: TileKind = mode === 'zen' || wave % 2 === 0 ? 'laser_cross' : 'laser_v';
      placeMaybeBall(0, 1, addBallValue);
      this.placeTile('square', 1, 1, scaledHp(1.05));
      this.placeTile('bomb', 2, 1, scaledHp(0.6));
      if (!avoidBossCenter) {
        this.placeTile('square', 3, 1, scaledHp(1.2));
        this.placeTile(laserKind, 4, 1, 1);
      }
      this.placeTile('bomb', 5, 1, scaledHp(0.6));
      this.placeTile('square', 6, 1, scaledHp(1.05));
      this.placeTile('tri_bl', 7, 1, scaledHp(0.9));
    } else if (pattern === 3) {
      const triA = TRIANGLE_KINDS[wave % TRIANGLE_KINDS.length]!;
      const triB = TRIANGLE_KINDS[(wave + 1) % TRIANGLE_KINDS.length]!;
      this.placeTile(triA, 0, 1, scaledHp(0.9));
      this.placeTile('splitter', 1, 1, 1);
      this.placeTile('square', 2, 1, scaledHp(1.15));
      if (!avoidBossCenter) {
        this.placeTile('square', 3, 1, scaledHp(1.2));
        this.placeTile('bomb', 4, 1, scaledHp(0.65));
      }
      placeMaybeBall(5, 1, addBallValue);
      this.placeTile('square', 6, 1, scaledHp(1.15));
      this.placeTile(triB, 7, 1, scaledHp(0.9));
    } else {
      this.placeTile('square', 0, 1, scaledHp(1.1));
      this.placeTile('square', 1, 1, scaledHp(1.05));
      this.placeTile('tri_br', 2, 1, scaledHp(0.9));
      if (!avoidBossCenter) {
        this.placeTile('bumper', 3, 1, 1);
        this.placeTile('laser_h', 4, 1, 1);
      }
      this.placeTile('tri_bl', 5, 1, scaledHp(0.9));
      placeMaybeBall(6, 1, addBallValue);
      this.placeTile('square', 7, 1, scaledHp(1.1));
    }

    if (mode === 'zen') {
      const zenChoices: TileKind[] = ['bomb', 'splitter', 'laser_cross', 'bumper', 'add_ball'];
      const pick = zenChoices[wave % zenChoices.length]!;
      const col = (wave * 3 + 1) % GRID_COLS;
      this.placeTile(pick, col, 2, scaledHp(0.6), pick === 'add_ball' ? 2 : 0);
    }

    if (!suppressFreeAddBall) {
      const hasAddBall = this.tiles.some((t) => t.kind === 'add_ball' && t.row === 1);
      if (!hasAddBall) {
        for (const col of [0, 7, 2, 5, 1, 6]) {
          if (this.placeTile('add_ball', col, 1, 1, addBallValue)) {
            break;
          }
        }
      }
    }

    let solidCount = this.tiles.filter((t) => isSolidTile(t.kind) && t.row === 1).length;
    for (let col = 0; col < GRID_COLS && solidCount < 3; col++) {
      if (avoidBossCenter && (col === 3 || col === 4)) continue;
      if (this.placeTile('square', col, 1, scaledHp(1))) {
        solidCount++;
      }
    }

    if (mode === 'roguelite') {
      this.applyChapterMechanics(wave, tierCfg.tier, tierCfg.eliteChanceBoost, scaledHp, avoidBossCenter);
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

  private applyChapterMechanics(
    wave: number,
    tier: number,
    eliteChanceBoost: number,
    scaledHp: (mult?: number) => number,
    avoidBossCenter: boolean,
  ): void {
    const row1Solids = this.tiles.filter(
      (t) => t.row === 1 && t.kind === 'square' && !t.isElite,
    );

    // Chapter II+ (Wave 6+): Energy Shield & Regen Crystal bricks
    if (wave >= 6 && row1Solids.length > 0) {
      const shieldTarget = row1Solids[wave % row1Solids.length]!;
      this.applyShieldElite(shieldTarget, tier >= 4 && wave >= 11 ? 2 : 1);

      if (row1Solids.length >= 2) {
        const regenTarget = row1Solids[(wave + 1) % row1Solids.length]!;
        if (regenTarget.id !== shieldTarget.id) {
          this.applyRegenElite(regenTarget, tier >= 3 ? 0.3 : 0.25);
        }
      }
    }

    // Chapter III+ (Wave 11+): 2-step Blitz Striker bricks & Void Black Hole hazards
    if (wave >= 11) {
      const blitzCandidates = row1Solids.filter((t) => !t.isElite);
      if (blitzCandidates.length > 0) {
        this.applyBlitzElite(blitzCandidates[0]!);
      }

      if (wave % 2 === 1) {
        const holeCols = avoidBossCenter ? [1, 6, 0, 7] : [2, 5, 3, 4];
        for (const col of holeCols) {
          if (this.placeTile('black_hole', col, 2, 1)) {
            break;
          }
        }
      }
    }

    // Higher Crisis Tiers or Endless Abyss (Wave 16+): bonus elite density
    if (wave >= 4 && eliteChanceBoost > 0) {
      const extraCandidates = row1Solids.filter((t) => !t.isElite);
      const count = wave >= 16 ? Math.min(2, extraCandidates.length) : extraCandidates.length > 0 && (wave + tier) % 2 === 0 ? 1 : 0;
      for (let i = 0; i < count; i++) {
        const target = extraCandidates[i]!;
        if ((wave + i) % 3 === 0 && wave >= 11) {
          this.applyBlitzElite(target);
        } else if ((wave + i) % 2 === 0) {
          this.applyShieldElite(target, 1);
        } else {
          this.applyRegenElite(target, 0.25);
        }
      }
    }

    // Endless Abyss Wave 16+ extra reinforcement row
    if (wave >= 16 && !avoidBossCenter) {
      const col = (wave * 2 + 1) % GRID_COLS;
      const bonus = this.placeTile('square', col, 2, scaledHp(0.95));
      if (bonus) {
        this.applyShieldElite(bonus, 1);
      }
    }
  }

  private spawnOpeningWave(
    mode: GameMode,
    scaledHp: (mult?: number) => number,
    suppressFreeAddBall: boolean,
  ): void {
    if (mode === 'zen') {
      this.placeTile('square', 0, 1, scaledHp(0.9));
      this.placeTile('tri_bl', 1, 1, scaledHp(0.8));
      this.placeTile('bomb', 2, 1, scaledHp(0.6));
      this.placeTile('square', 3, 1, scaledHp(1.0));
      this.placeTile('square', 4, 1, scaledHp(1.0));
      this.placeTile('bomb', 5, 1, scaledHp(0.6));
      this.placeTile('tri_br', 6, 1, scaledHp(0.8));
      this.placeTile('square', 7, 1, scaledHp(0.9));

      this.placeTile('add_ball', 0, 2, 1, 2);
      this.placeTile('splitter', 1, 2, 1);
      this.placeTile('laser_cross', 3, 2, 1);
      this.placeTile('bumper', 4, 2, 1);
      this.placeTile('splitter', 6, 2, 1);
      this.placeTile('add_ball', 7, 2, 1, 2);

      this.placeTile('tri_tl', 2, 3, scaledHp(0.7));
      this.placeTile('bomb', 3, 3, scaledHp(0.5));
      this.placeTile('bomb', 4, 3, scaledHp(0.5));
      this.placeTile('tri_tr', 5, 3, scaledHp(0.7));
      return;
    }

    this.placeTile('square', 0, 1, scaledHp(0.8));
    this.placeTile('tri_bl', 1, 1, scaledHp(0.75));
    this.placeTile('bomb', 2, 1, scaledHp(0.65));
    this.placeTile('square', 3, 1, scaledHp(0.9));
    this.placeTile('square', 4, 1, scaledHp(0.9));
    this.placeTile('bomb', 5, 1, scaledHp(0.65));
    this.placeTile('tri_br', 6, 1, scaledHp(0.75));
    this.placeTile('square', 7, 1, scaledHp(0.8));

    if (!suppressFreeAddBall) {
      this.placeTile('add_ball', 1, 2, 1, 1);
      this.placeTile('add_ball', 6, 2, 1, 1);
    }
    this.placeTile('splitter', 2, 2, 1);
    this.placeTile('laser_cross', 3, 2, 1);
    this.placeTile('bumper', 4, 2, 1);
    this.placeTile('tri_tl', 5, 2, scaledHp(0.7));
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
  ): RoguelikeAdvanceOutcome {
    // 1. End-of-turn Regen Crystals
    for (const tile of this.tiles) {
      if (isSolidTile(tile.kind) && tile.hp > 0 && (tile.regenRate ?? 0) > 0 && !tile.corroded) {
        const heal = Math.max(1, Math.ceil(tile.maxHp * (tile.regenRate ?? 0.25)));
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
    const survivors: Tile[] = [];

    for (const tile of this.tiles) {
      const reachesLine = isSolidTile(tile.kind) && tile.row + tile.heightCells - 1 >= 10;
      if (!reachesLine) {
        survivors.push(tile);
        continue;
      }
      if (tile.kind === 'boss_core') {
        bossBreached = true;
        survivors.push(tile);
      } else {
        breachedCount++;
        shieldDamage += tile.isElite ? 2 : 1;
        const center = tileCenter(tile);
        onEvent?.({
          type: 'brick_destroy',
          x: center.x,
          y: center.y,
          hue: tile.hue,
          kind: tile.kind,
          combo: 1,
        });
      }
    }

    this.tiles = survivors;
    if (bossBreached) {
      return { bossBreached: true, shieldDamage: 99, breachedCount: breachedCount + 1 };
    }
    return { bossBreached: false, shieldDamage, breachedCount };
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
            kind: tile.kind,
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
    if (source?.applyCryo && tile.fastStep) {
      tile.cryoFrozen = true;
    }

    let rawDamage = amount;

    if ((tile.shieldHp ?? 0) > 0) {
      const empMult = source?.empMult ?? 1;
      if (empMult > 1) {
        tile.shieldHp = 0;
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
        onEvent?.({
          type: 'shield_break',
          x: center.x,
          y: center.y,
          fullBreak: false,
        });
        return false;
      }
    }

    if (tile.corroded) {
      const vuln = source?.corrosionBonus && source.corrosionBonus > 0 ? source.corrosionBonus : 0.25;
      rawDamage *= 1 + vuln;
    }

    const appliedDamage = Math.max(1, Math.round(rawDamage));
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

    if (tile.hp > 0) {
      return false;
    }

    this.tiles.splice(existingIndex, 1);
    onEvent?.({
      type: 'brick_destroy',
      x: center.x,
      y: center.y,
      hue: tile.hue,
      kind: tile.kind,
      combo: baseCombo,
    });

    if (tile.kind !== 'bomb') {
      return true;
    }

    const bombQueue: Tile[] = [tile];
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
        radius: CELL_SIZE * 1.8,
      });

      const blastDamage = Math.max(bomb.maxHp, 12);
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

        victim.hp = Math.max(0, victim.hp - blastDamage);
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
          damage: blastDamage,
        });

        if (victim.hp <= 0) {
          this.tiles.splice(idx, 1);
          onEvent?.({
            type: 'brick_destroy',
            x: vCenter.x,
            y: vCenter.y,
            hue: victim.hue,
            kind: victim.kind,
            combo: baseCombo + chainStep,
          });
          if (victim.kind === 'bomb' && !explodedBombIds.has(victim.id)) {
            bombQueue.push(victim);
          }
        }
      }
    }

    return true;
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

    const targets = new Set<Tile>();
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
        targets.add(candidate);
      }
    }

    for (const target of targets) {
      if (target.hp > 0 && this.tiles.includes(target)) {
        this.damageTile(target, damage, onEvent, false, source);
      }
    }

    return beams;
  }

  triggerOverdriveWave(
    damageAmount: number,
    onEvent?: (ev: GameEvent) => void,
  ): number {
    const targets = this.tiles.filter(
      (t) => isSolidTile(t.kind) && t.hp > 0,
    );
    let affected = 0;

    for (const target of targets) {
      if (target.hp > 0 && this.tiles.includes(target)) {
        affected++;
        this.damageTile(target, damageAmount, onEvent, true, { empMult: 2 });
      }
    }

    onEvent?.({ type: 'overdrive_cast' });
    return affected;
  }
}
