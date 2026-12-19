import {
  GRID_COLS,
  type BossArchetype,
  type GameMode,
  type TileKind,
  type Tile,
} from './types';
import { WaveLayout, chooseBossColumn, type WaveSlot } from './waveLayout';

export type WaveArchetype =
  | 'symmetric_cathedral'
  | 'diagonal_shear'
  | 'pinball_funnel'
  | 'cellular_clusters'
  | 'fortress_bastion'
  | 'staggered_lattice'
  | 'twin_citadels'
  | 'vortex_pocket';

export type GadgetSynergy =
  | 'chain_demolition'
  | 'laser_grid'
  | 'pinball_ricochet'
  | 'prism_swarm'
  | 'gravity_ambush'
  | 'balanced_skirmish';

export type HpContour =
  | 'vanguard_tank'
  | 'armored_flanks'
  | 'diagonal_ramp'
  | 'volatile_core'
  | 'harmonic_pulse';

export type BossEscortStyle =
  | 'flank_pincers'
  | 'angled_bunker'
  | 'pinball_cage'
  | 'demolition_ring'
  | 'laser_battery'
  | 'asymmetric_swarm';

export type EliteAffix = 'shield' | 'regen' | 'blitz';

export interface GeneratedPlacement {
  kind: TileKind;
  col: number;
  row: number;
  hpMult: number;
  value?: number;
  elite?: EliteAffix;
  shieldHits?: number;
  regenRate?: number;
}

export interface WaveHistory {
  archetypes: WaveArchetype[];
  synergies: GadgetSynergy[];
  contours: HpContour[];
  bossCols: number[];
  bossStyles: BossEscortStyle[];
  pendingBossCol?: number;
}

export interface WaveGenerationMeta {
  archetype: WaveArchetype | BossEscortStyle;
  synergy: GadgetSynergy;
  contour: HpContour;
  flipped: boolean;
  shift: number;
  bossCol?: number;
}

export interface GeneratedWavePlan {
  placements: GeneratedPlacement[];
  meta: WaveGenerationMeta;
}

export interface OccupiedCheck {
  (col: number, row: number): boolean;
}

export interface NormalWaveInput {
  wave: number;
  mode: GameMode;
  crisisTier: number;
  eliteChanceBoost: number;
  avoidBossCenter: boolean;
  suppressFreeAddBall: boolean;
  isOccupied: OccupiedCheck;
  upperOccupancyRatio: number;
  rng: () => number;
  history: WaveHistory;
  existing?: readonly Tile[];
}

export interface BossWaveInput {
  bossCol?: number;
  wave: number;
  archetype: BossArchetype;
  crisisTier: number;
  suppressFreeAddBall: boolean;
  rng: () => number;
  history: WaveHistory;
  existing?: readonly Tile[];
}

const ALL_ARCHETYPES: WaveArchetype[] = [
  'symmetric_cathedral',
  'diagonal_shear',
  'pinball_funnel',
  'cellular_clusters',
  'fortress_bastion',
  'staggered_lattice',
  'twin_citadels',
  'vortex_pocket',
];

const ALL_CONTOURS: HpContour[] = [
  'vanguard_tank',
  'armored_flanks',
  'diagonal_ramp',
  'volatile_core',
  'harmonic_pulse',
];

const ALL_BOSS_STYLES: BossEscortStyle[] = [
  'flank_pincers',
  'angled_bunker',
  'pinball_cage',
  'demolition_ring',
  'laser_battery',
  'asymmetric_swarm',
];

const TRI_KINDS: TileKind[] = ['tri_tl', 'tri_tr', 'tri_bl', 'tri_br'];

export function createWaveHistory(): WaveHistory {
  return {
    archetypes: [],
    synergies: [],
    contours: [],
    bossCols: [],
    bossStyles: [],
  };
}

export function createMulberry32(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.getState = () => state;
  return next;
}

export function createEntropySeed(): number {
  const now = Date.now() >>> 0;
  const randA = Math.floor(Math.random() * 0xffffffff) >>> 0;
  const randB = Math.floor(Math.random() * 0xffffffff) >>> 0;
  return (now ^ Math.imul(randA, 2654435761) ^ (randB >>> 3)) >>> 0;
}

function randInt(rng: () => number, min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)]!;
}

function pickFresh<T>(items: readonly T[], recent: T[], maxMemory: number, rng: () => number): T {
  const pool = items.filter((item) => !recent.includes(item));
  const chosen = pool.length > 0 ? pickOne(pool, rng) : pickOne(items, rng);
  recent.push(chosen);
  while (recent.length > maxMemory) {
    recent.shift();
  }
  return chosen;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

/**
 * Computes a fair HP multiplier contour across columns/rows while preserving
 * an average close to 1.0 so overall wave difficulty stays balanced.
 */
function computeContourMultiplier(
  contour: HpContour,
  col: number,
  row: number,
  kind: TileKind,
  focalCol: number,
  rng: () => number,
): number {
  const baseShapeMult = TRI_KINDS.includes(kind) ? 0.88 : 1.0;
  const distFromCenter = Math.abs(col - 3.5) / 3.5; // 0..1
  const distFromFocal = Math.abs(col - focalCol) / 7;
  let mod = 1.0;

  switch (contour) {
    case 'vanguard_tank':
      mod = 1.18 - distFromCenter * 0.34 + (row === 1 ? 0.04 : -0.08);
      break;
    case 'armored_flanks':
      mod = 0.84 + distFromCenter * 0.36;
      break;
    case 'diagonal_ramp':
      mod = 0.82 + ((col + (row - 1) * 1.4) / 8.5) * 0.4;
      break;
    case 'volatile_core':
      mod = distFromFocal < 0.25 ? 1.2 : 0.88 + distFromFocal * 0.18;
      break;
    case 'harmonic_pulse':
      mod = (col + row) % 2 === 0 ? 1.14 : 0.84;
      break;
  }

  const jitter = (rng() - 0.5) * 0.12;
  return Math.max(0.65, Math.min(1.38, baseShapeMult * (mod + jitter)));
}

/**
 * Picks a physics-friendly triangle orientation so beveled slopes funnel balls
 * into pockets or ricochet them across adjacent bricks.
 */
function pickBevelKind(
  col: number,
  row: number,
  focalCol: number,
  leanRight: boolean,
  rng: () => number,
): TileKind {
  // Bottom-facing bevels (tri_bl / tri_br) deflect rising shots sideways into lanes
  if (row >= 2) {
    if (col < focalCol) return rng() < 0.72 ? 'tri_tl' : 'tri_bl';
    if (col > focalCol) return rng() < 0.72 ? 'tri_tr' : 'tri_br';
  }
  if (col < focalCol) {
    return leanRight ? 'tri_bl' : 'tri_tl';
  }
  if (col > focalCol) {
    return leanRight ? 'tri_tr' : 'tri_br';
  }
  return pickOne(TRI_KINDS, rng);
}

/**
 * Chooses a gadget synergy weighted by wave/mode while avoiding recent repeats.
 */
function pickSynergy(wave: number, mode: GameMode, rng: () => number, history: WaveHistory): GadgetSynergy {
  const candidates: GadgetSynergy[] = [
    'chain_demolition',
    'laser_grid',
    'pinball_ricochet',
    'prism_swarm',
    'balanced_skirmish',
  ];
  if (mode === 'roguelite' && wave >= 11) {
    candidates.push('gravity_ambush');
  }
  if (mode === 'zen') {
    // Extra playful ricochet/demolition weighting in Zen
    candidates.push('chain_demolition', 'pinball_ricochet', 'prism_swarm');
  }
  return pickFresh(candidates, history.synergies, 2, rng);
}

/**
 * Generates an algorithmic 2D spatial field of draft cells across rows 1..maxDepth.
 * Each cell is tagged as 'solid' | 'tri' | 'pocket' (ideal gadget/bomb spot) | 'open'.
 */
type DraftRole = WaveSlot['role'];

interface DraftField {
  cells: Map<string, DraftRole>;
  focalCol: number;
  leanRight: boolean;
}

function buildSpatialField(
  archetype: WaveArchetype,
  maxDepth: number,
  rng: () => number,
): DraftField {
  const cells = new Map<string, DraftRole>();
  const focalCol = randInt(rng, 2, 5);
  const leanRight = rng() < 0.5;

  const set = (col: number, row: number, role: DraftRole): void => {
    if (col < 0 || col >= GRID_COLS || row < 1 || row > maxDepth) return;
    cells.set(cellKey(col, row), role);
  };

  switch (archetype) {
    case 'symmetric_cathedral': {
      // Procedural half-width mask mirrored across center axis
      const centerOpen = rng() < 0.55;
      const wingSolid = rng() < 0.72;
      for (let c = 0; c < 4; c++) {
        const mc = GRID_COLS - 1 - c;
        if (c === 3 && centerOpen) {
          set(c, 1, 'pocket');
          set(mc, 1, 'open');
        } else if (c === 0) {
          set(c, 1, wingSolid ? 'solid' : 'tri');
          set(mc, 1, wingSolid ? 'solid' : 'tri');
        } else if (c === 1) {
          set(c, 1, rng() < 0.5 ? 'tri' : 'solid');
          set(mc, 1, rng() < 0.5 ? 'tri' : 'solid');
        } else if (c === 2) {
          set(c, 1, rng() < 0.42 ? 'pocket' : 'solid');
          set(mc, 1, rng() < 0.42 ? 'pocket' : 'solid');
        } else {
          set(c, 1, 'solid');
          set(mc, 1, 'solid');
        }
      }
      if (maxDepth >= 2) {
        const pillarCol = randInt(rng, 1, 2);
        set(pillarCol, 2, rng() < 0.6 ? 'tri' : 'solid');
        set(GRID_COLS - 1 - pillarCol, 2, rng() < 0.6 ? 'tri' : 'solid');
        set(centerOpen ? 3 : 0, 2, 'pocket');
      }
      if (maxDepth >= 3) {
        set(2, 3, 'tri');
        set(5, 3, 'tri');
        set(3, 3, 'pocket');
        set(4, 3, 'pocket');
      }
      break;
    }

    case 'diagonal_shear': {
      // Sloped echelon / ramp with randomized gap & wave phase
      const gapCol = randInt(rng, 1, 6);
      const slopeStep = rng() < 0.5 ? 1 : 2;
      for (let c = 0; c < GRID_COLS; c++) {
        if (c === gapCol) {
          set(c, 1, 'pocket');
          continue;
        }
        const phase = (c + slopeStep) % 3;
        set(c, 1, phase === 0 ? 'tri' : phase === 1 ? 'solid' : rng() < 0.65 ? 'solid' : 'pocket');
      }
      if (maxDepth >= 2) {
        const startC = leanRight ? randInt(rng, 0, 2) : randInt(rng, 4, 6);
        for (let k = 0; k < 3; k++) {
          const c = (startC + k) % GRID_COLS;
          set(c, 2, k === 1 ? 'pocket' : 'tri');
        }
      }
      if (maxDepth >= 3) {
        const tipC = leanRight ? randInt(rng, 4, 6) : randInt(rng, 1, 3);
        set(tipC, 3, 'tri');
        set((tipC + 1) % GRID_COLS, 3, 'solid');
      }
      break;
    }

    case 'pinball_funnel': {
      // V-shaped or inverse-A deflector funnel focusing shots into a high-value chamber
      const inverse = rng() < 0.45;
      for (let c = 0; c < GRID_COLS; c++) {
        const d = Math.abs(c - focalCol);
        if (d === 0) {
          set(c, 1, inverse ? 'solid' : 'pocket');
        } else if (d === 1) {
          set(c, 1, 'tri');
        } else if (d === 2) {
          set(c, 1, rng() < 0.72 ? 'solid' : 'pocket');
        } else {
          set(c, 1, rng() < 0.5 ? 'solid' : 'open');
        }
      }
      if (maxDepth >= 2) {
        set(focalCol, 2, inverse ? 'pocket' : 'tri');
        if (focalCol - 2 >= 0) set(focalCol - 2, 2, 'tri');
        if (focalCol + 2 < GRID_COLS) set(focalCol + 2, 2, 'tri');
      }
      if (maxDepth >= 3) {
        if (focalCol - 1 >= 0) set(focalCol - 1, 3, 'pocket');
        if (focalCol + 1 < GRID_COLS) set(focalCol + 1, 3, 'solid');
      }
      break;
    }

    case 'cellular_clusters': {
      // Procedural BFS organic growth from 2–3 random seeds across rows 1..maxDepth
      const seedCount = randInt(rng, 2, 3);
      const seeds: Array<{ c: number; r: number }> = [];
      for (let i = 0; i < seedCount; i++) {
        seeds.push({ c: randInt(rng, 0, GRID_COLS - 1), r: 1 });
      }
      const targetSolids = maxDepth >= 3 ? randInt(rng, 9, 12) : randInt(rng, 5, 7);
      const queue = [...seeds];
      let placed = 0;

      while (queue.length > 0 && placed < targetSolids) {
        const idx = randInt(rng, 0, queue.length - 1);
        const cur = queue.splice(idx, 1)[0]!;
        const key = cellKey(cur.c, cur.r);
        if (cells.has(key)) continue;
        set(cur.c, cur.r, rng() < 0.28 ? 'tri' : 'solid');
        placed++;

        const dirs: Array<[number, number]> = [
          [-1, 0],
          [1, 0],
          [0, 1],
          [-1, 1],
          [1, 1],
        ];
        shuffle(dirs, rng);
        for (const [dc, dr] of dirs) {
          const nc = cur.c + dc;
          const nr = cur.r + dr;
          if (nc >= 0 && nc < GRID_COLS && nr >= 1 && nr <= maxDepth && !cells.has(cellKey(nc, nr))) {
            if (nr === 1 || rng() < 0.55) {
              queue.push({ c: nc, r: nr });
            }
          }
        }
      }
      // Mark empty neighbors next to clusters as gadget pockets
      for (let r = 1; r <= maxDepth; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          if (cells.has(cellKey(c, r))) continue;
          const hasNeighbor =
            cells.has(cellKey(c - 1, r)) ||
            cells.has(cellKey(c + 1, r)) ||
            cells.has(cellKey(c, r - 1));
          if (hasNeighbor && rng() < 0.6) {
            set(c, r, 'pocket');
          }
        }
      }
      break;
    }

    case 'fortress_bastion': {
      // Armored 3-wide citadel around anchor + destructible flanks
      const anchor = randInt(rng, 2, 5);
      for (let c = 0; c < GRID_COLS; c++) {
        const d = Math.abs(c - anchor);
        if (d <= 1) {
          set(c, 1, 'solid');
        } else if (d === 2) {
          set(c, 1, 'pocket');
        } else if (d === 3) {
          set(c, 1, 'tri');
        } else {
          set(c, 1, rng() < 0.65 ? 'solid' : 'open');
        }
      }
      if (maxDepth >= 2) {
        set(anchor, 2, 'solid');
        if (anchor - 1 >= 0) set(anchor - 1, 2, 'tri');
        if (anchor + 1 < GRID_COLS) set(anchor + 1, 2, 'tri');
        if (anchor - 2 >= 0) set(anchor - 2, 2, 'pocket');
        if (anchor + 2 < GRID_COLS) set(anchor + 2, 2, 'pocket');
      }
      if (maxDepth >= 3) {
        set(anchor, 3, 'pocket');
        if (anchor - 1 >= 0) set(anchor - 1, 3, 'solid');
        if (anchor + 1 < GRID_COLS) set(anchor + 1, 3, 'solid');
      }
      break;
    }

    case 'staggered_lattice': {
      // Harmonic wave / alternating checkerboard pockets for ricochet loops
      const phase = rng() * Math.PI * 2;
      const freq = 1.15 + rng() * 0.9;
      for (let r = 1; r <= maxDepth; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          const val = Math.sin(c * freq + r * 1.55 + phase);
          if (r === 1) {
            if (val > 0.25) set(c, r, 'solid');
            else if (val > -0.25) set(c, r, 'tri');
            else set(c, r, 'pocket');
          } else if (val > 0.45) {
            set(c, r, rng() < 0.45 ? 'tri' : 'solid');
          } else if (val < -0.55) {
            set(c, r, 'pocket');
          }
        }
      }
      break;
    }

    case 'twin_citadels': {
      // Two towers with randomized canyon gap (width 1..3)
      const canyonWidth = randInt(rng, 1, 2);
      const canyonStart = randInt(rng, 2, GRID_COLS - 2 - canyonWidth);
      for (let c = 0; c < GRID_COLS; c++) {
        if (c >= canyonStart && c < canyonStart + canyonWidth) {
          set(c, 1, 'pocket');
        } else if (c === canyonStart - 1 || c === canyonStart + canyonWidth) {
          set(c, 1, rng() < 0.55 ? 'tri' : 'solid');
        } else {
          set(c, 1, 'solid');
        }
      }
      if (maxDepth >= 2) {
        if (canyonStart - 1 >= 0) set(canyonStart - 1, 2, 'solid');
        if (canyonStart + canyonWidth < GRID_COLS) set(canyonStart + canyonWidth, 2, 'solid');
        set(canyonStart, 2, 'pocket');
        if (canyonStart - 2 >= 0) set(canyonStart - 2, 2, 'tri');
        if (canyonStart + canyonWidth + 1 < GRID_COLS) set(canyonStart + canyonWidth + 1, 2, 'tri');
      }
      if (maxDepth >= 3) {
        set(canyonStart, 3, 'tri');
        if (canyonStart + 1 < GRID_COLS) set(canyonStart + 1, 3, 'pocket');
      }
      break;
    }

    case 'vortex_pocket': {
      // Radial ring around focal coordinate with pinball/gravity center
      const centerRow = maxDepth >= 2 ? 2 : 1;
      set(focalCol, centerRow, 'pocket');
      for (let c = 0; c < GRID_COLS; c++) {
        const d = Math.abs(c - focalCol);
        if (d === 0 && centerRow === 1) {
          set(c, 1, 'pocket');
        } else if (d === 1) {
          set(c, 1, rng() < 0.5 ? 'tri' : 'solid');
        } else if (d === 2) {
          set(c, 1, 'solid');
        } else {
          set(c, 1, rng() < 0.45 ? 'pocket' : 'tri');
        }
      }
      if (maxDepth >= 2) {
        if (focalCol - 1 >= 0) set(focalCol - 1, 2, 'pocket');
        if (focalCol + 1 < GRID_COLS) set(focalCol + 1, 2, 'pocket');
        if (focalCol - 2 >= 0) set(focalCol - 2, 2, 'tri');
        if (focalCol + 2 < GRID_COLS) set(focalCol + 2, 2, 'tri');
      }
      if (maxDepth >= 3) {
        set(focalCol, 3, 'solid');
        if (focalCol - 1 >= 0) set(focalCol - 1, 3, 'tri');
        if (focalCol + 1 < GRID_COLS) set(focalCol + 1, 3, 'tri');
      }
      break;
    }
  }

  return { cells, focalCol, leanRight };
}

function addGadgets(
  layout: WaveLayout, synergy: GadgetSynergy, opening: boolean, mode: GameMode, rng: () => number,
): void {
  const laser = (): TileKind => mode === 'zen' || rng() < 0.36 ? 'laser_cross' : rng() < 0.5 ? 'laser_h' : 'laser_v';
  const devices: TileKind[] = [];
  switch (synergy) {
    case 'chain_demolition': devices.push('bomb', 'bomb', rng() < 0.6 ? laser() : 'splitter'); break;
    case 'laser_grid': devices.push(laser(), rng() < 0.5 ? 'laser_v' : 'laser_h', rng() < 0.65 ? 'bomb' : 'splitter'); break;
    case 'pinball_ricochet': devices.push('bumper', 'splitter', rng() < 0.7 ? 'bumper' : 'bomb'); break;
    case 'prism_swarm': devices.push('splitter', rng() < 0.55 ? 'splitter' : 'laser_cross', 'bomb'); break;
    case 'gravity_ambush': devices.push('black_hole', 'bomb', laser()); break;
    case 'balanced_skirmish': devices.push('bomb', pickOne([laser(), 'bumper', 'splitter'] as const, rng)); break;
  }
  // The opening teaches the four basics. Prioritize one of each before duplicates.
  if (opening) {
    const basics: TileKind[] = ['bomb', 'splitter', 'laser_cross', 'bumper'];
    for (const kind of basics) layout.device(kind, kind === 'bomb' ? 1 : 2);
    if (synergy === 'chain_demolition') layout.device('bomb', 2, { chain: true });
    else if (synergy !== 'balanced_skirmish') layout.device(devices[0]!, 1);
    return;
  }
  if (mode === 'zen') devices.push(pickOne(['bomb', 'splitter', 'laser_cross', 'bumper'] as const, rng));
  let placed = 0;
  for (const kind of devices) {
    if (layout.device(kind, kind === 'black_hole' ? 2 : 1, { chain: synergy === 'chain_demolition' })) placed++;
  }
  // A crowded board can exhaust a family's allowance. Offer a different interaction.
  if (!placed) {
    for (const kind of shuffle<TileKind>(['splitter', 'bumper', 'laser_cross', 'bomb'], rng)) {
      if (layout.device(kind, 1)) break;
    }
  }
}

export function generateNormalWavePlan(input: NormalWaveInput): GeneratedWavePlan {
  const {
    wave, mode, crisisTier, eliteChanceBoost, avoidBossCenter, suppressFreeAddBall,
    isOccupied, upperOccupancyRatio, rng, history, existing = [],
  } = input;

  const opening = wave === 1;
  const maxDepth = opening ? 3
    : upperOccupancyRatio < 0.22 || (upperOccupancyRatio < 0.45 && rng() < 0.6) ? 2 : 1;
  const archetype = pickFresh(ALL_ARCHETYPES, history.archetypes, 3, rng);
  const synergy = pickSynergy(wave, mode, rng, history);
  const contour = pickFresh(ALL_CONTOURS, history.contours, 2, rng);
  const flipped = rng() < 0.5;
  const shift = archetype === 'symmetric_cathedral' ? 0 : randInt(rng, 0, GRID_COLS - 1);
  const draft = buildSpatialField(archetype, maxDepth, rng);
  const transformCol = (c: number) => ((flipped ? GRID_COLS - 1 - c : c) + shift) % GRID_COLS;
  const focalCol = transformCol(draft.focalCol);

  // Two turns to go: row 1 will become the boss approach (row 3).
  // One turn to go: keep both cells of the actual incoming footprint free.
  const approach = mode === 'roguelite' && wave % 5 === 3;
  const reserved = avoidBossCenter
    ? history.pendingBossCol ?? chooseBossColumn(isOccupied, 1, history.bossCols, rng)
    : undefined;
  history.pendingBossCol = approach ? chooseBossColumn(isOccupied, 1, history.bossCols, rng) : reserved;
  const lane = approach ? history.pendingBossCol! + randInt(rng, 0, 1) : reserved;
  const slots: WaveSlot[] = [];
  for (let row = 1; row <= maxDepth; row++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const col = transformCol(c);
      if (isOccupied(col, row)) continue;
      if (reserved !== undefined && (col === reserved || col === reserved + 1)) continue;
      slots.push({ col, row, role: draft.cells.get(cellKey(c, row)) ?? 'open' });
    }
  }
  const layout = new WaveLayout(slots, existing, rng, undefined, lane, history.pendingBossCol);
  const ballValue = mode === 'zen' || (wave >= 6 && wave % 3 === 0) ? 2 : 1;
  if (!suppressFreeAddBall) {
    layout.pickup(ballValue, opening);
    if (opening) layout.pickup(ballValue, true);
  }

  // Use both the proposed shape and available area. Leave room for devices and
  // an open route, instead of adding another complete rank to an already full board.
  const bodySlots = slots.filter(s => s.role === 'solid' || s.role === 'tri').length;
  const budget = opening ? Math.max(8, Math.min(11, bodySlots))
    : Math.max(3, Math.min(8, bodySlots, Math.round(slots.length * 0.55)));
  const extra = !opening && (suppressFreeAddBall || (wave >= 16 && mode === 'roguelite' && !avoidBossCenter)) ? 1 : 0;
  const target = Math.max(3, Math.min(budget + extra, slots.length - (suppressFreeAddBall ? 1 : 2)));
  layout.monsters(
    target, opening ? 4 : 3,
    s => pickBevelKind(s.col, s.row, focalCol, flipped ? !draft.leanRight : draft.leanRight, rng),
    (s, kind) => computeContourMultiplier(contour, s.col, s.row, kind, focalCol, rng) * (opening ? 0.85 : 1),
  );
  addGadgets(layout, synergy, opening, mode, rng);

  if (mode === 'roguelite' && !opening) {
    const shield = crisisTier >= 4 && wave >= 11 ? 2 : 1;
    const regen = crisisTier >= 3 ? 0.28 : 0.22;
    const pool: EliteAffix[] = wave >= 11 ? ['shield', 'regen', 'blitz'] : ['shield', 'regen'];
    // Prefer missing affixes, so short waves do not always omit the last one.
    if (wave >= 6) {
      shuffle(pool, rng).sort((a, b) => layout.eliteCount(a) - layout.eliteCount(b));
      for (const affix of pool) layout.elite(affix, affix === 'regen' ? regen : shield);
    }
    if (wave >= 11) {
      if (synergy !== 'gravity_ambush' && rng() < 0.45) layout.device('black_hole', 2);
    }
    if (suppressFreeAddBall) layout.elite('shield', 1);
    if (wave >= 4 && eliteChanceBoost > 0) {
      const extraElites = wave >= 16 ? 2 : rng() < 0.55 + eliteChanceBoost ? 1 : 0;
      for (let i = 0; i < extraElites; i++) {
        const affix = pickOne(pool, rng);
        layout.elite(affix, affix === 'regen' ? regen : shield);
      }
    }
    if (wave >= 16 && !avoidBossCenter) layout.elite('shield', 1);
  }

  return { placements: layout.placements, meta: { archetype, synergy, contour, flipped, shift } };
}

export function generateBossWavePlan(input: BossWaveInput): GeneratedWavePlan & { bossCol: number } {
  const { wave, archetype, crisisTier, suppressFreeAddBall, rng, history, existing = [] } = input;
  const bossCol = input.bossCol ?? history.pendingBossCol ?? chooseBossColumn(
    (c, r) => existing.some(t => c >= t.col && c < t.col + t.widthCells && r >= t.row && r < t.row + t.heightCells),
    2, history.bossCols, rng,
  );
  history.pendingBossCol = undefined;
  history.bossCols = [bossCol];
  const style = pickFresh(ALL_BOSS_STYLES, history.bossStyles, 3, rng);
  const contour = pickFresh(ALL_CONTOURS, history.contours, 2, rng);
  const flipped = rng() < 0.5;
  const left = bossCol - 1, right = bossCol + 2;
  const inner = flipped ? bossCol + 1 : bossCol;
  const outer = flipped ? bossCol : bossCol + 1;
  const far = GRID_COLS - 1;
  const slots: WaveSlot[] = [];
  for (let row = 1; row <= 3; row++) {
    for (let col = 0; col < GRID_COLS; col++) slots.push({ col, row, role: 'open' });
  }
  const mark = (col: number, row: number, role: WaveSlot['role']): void => {
    slots[(row - 1) * GRID_COLS + col]!.role = role;
  };
  const devices: Array<[TileKind, number, number]> = [];
  let synergy: GadgetSynergy;
  let guardCount = 4;
  switch (style) {
    case 'flank_pincers':
      synergy = 'chain_demolition';
      mark(left, 1, 'solid'); mark(right, 1, 'solid');
      mark(0, 1, 'tri'); mark(far, 1, 'tri');
      devices.push(['bomb', 2, left], ['bomb', 2, right], ['laser_v', 3, left], ['laser_v', 3, right]);
      break;
    case 'angled_bunker':
      synergy = 'pinball_ricochet';
      guardCount = 5;
      mark(left, 2, 'tri'); mark(right, 2, 'tri');
      mark(0, 1, 'solid'); mark(far, 1, 'solid');
      mark(inner, 3, 'tri');
      devices.push(['bumper', 1, left], ['bumper', 1, right], ['splitter', 3, outer]);
      break;
    case 'pinball_cage':
      synergy = 'pinball_ricochet';
      mark(left, 1, 'solid'); mark(right, 1, 'solid');
      mark(flipped ? 0 : far, 1, 'tri'); mark(outer, 3, 'tri');
      devices.push(['bumper', 2, left], ['bumper', 2, right], ['splitter', 2, flipped ? far : 0], ['bomb', 3, inner]);
      break;
    case 'demolition_ring':
      synergy = 'chain_demolition';
      guardCount = 3;
      mark(0, 1, 'solid'); mark(far, 1, 'solid'); mark(outer, 3, 'tri');
      devices.push(['bomb', 1, left], ['bomb', 2, left], ['laser_cross', 3, inner]);
      break;
    case 'laser_battery':
      synergy = 'laser_grid';
      guardCount = 3;
      mark(left, 1, 'solid'); mark(right, 1, 'solid'); mark(outer, 3, 'tri');
      devices.push(['laser_h', 2, flipped ? far : 0], ['laser_v', 3, inner], ['bomb', 2, left], ['splitter', 2, right]);
      break;
    case 'asymmetric_swarm':
      synergy = wave >= 11 ? 'gravity_ambush' : 'prism_swarm';
      guardCount = 5;
      for (let c = 0; c < GRID_COLS; c++) {
        if (c >= bossCol && c < bossCol + 2) continue;
        const heavy = flipped ? c > bossCol : c < bossCol;
        mark(c, heavy ? 1 : 2, heavy ? 'solid' : 'tri');
      }
      devices.push(['splitter', 1, flipped ? 0 : far], ['bumper', 2, flipped ? far : 0],
        ['laser_v', 3, inner], [wave >= 11 ? 'black_hole' : 'bomb', 2, flipped ? left : right]);
      break;
  }

  for (const [, row, col] of devices) mark(col, row, 'pocket');
  const layout = new WaveLayout(slots, existing, rng, bossCol);
  if (!suppressFreeAddBall) layout.pickup(1, false);
  layout.monsters(
    guardCount, 0,
    s => pickBevelKind(s.col, s.row, inner, flipped, rng),
    (s, kind) => computeContourMultiplier(contour, s.col, s.row, kind, inner, rng),
  );
  if (wave >= 10 || suppressFreeAddBall) layout.elite('shield', 1);
  if (wave >= 15) layout.elite('regen', 0.2);
  if (wave >= 15 && crisisTier >= 2 && guardCount >= 4) layout.elite('blitz', 1);
  if (wave >= 10 && guardCount >= 4) layout.elite('shield', 1);

  if (archetype === 'overmind') layout.device('splitter', 2);
  if (archetype === 'sovereign') layout.device('black_hole', 2);
  for (const [kind, row, col] of devices) {
    layout.device(kind, row, { chain: style === 'demolition_ring', preferCol: col });
  }
  if (archetype === 'titan') layout.device('bomb', 2);
  return {
    bossCol,
    placements: layout.placements,
    meta: { archetype: style, synergy, contour, flipped, shift: 0, bossCol },
  };
}
