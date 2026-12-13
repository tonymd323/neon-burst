import {
  GRID_COLS,
  type BossArchetype,
  type GameMode,
  type TileKind,
} from './types';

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
}

export interface BossWaveInput {
  wave: number;
  archetype: BossArchetype;
  crisisTier: number;
  suppressFreeAddBall: boolean;
  rng: () => number;
  history: WaveHistory;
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

const SOLID_SET = new Set<TileKind>([
  'square',
  'tri_tl',
  'tri_tr',
  'tri_bl',
  'tri_br',
  'bomb',
  'boss_core',
]);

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

export function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

export function mirrorTileKindX(kind: TileKind): TileKind {
  switch (kind) {
    case 'tri_tl':
      return 'tri_tr';
    case 'tri_tr':
      return 'tri_tl';
    case 'tri_bl':
      return 'tri_br';
    case 'tri_br':
      return 'tri_bl';
    default:
      return kind;
  }
}

function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

function isPlanSolid(kind: TileKind): boolean {
  return SOLID_SET.has(kind);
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
  if (kind === 'bomb') {
    return 0.52 + rng() * 0.14;
  }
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
type DraftRole = 'solid' | 'tri' | 'pocket' | 'open';

interface DraftField {
  cells: Map<string, DraftRole>;
  focalCol: number;
  leanRight: boolean;
  archetype: WaveArchetype;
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

  return { cells, focalCol, leanRight, archetype };
}

/**
 * Procedurally synthesizes an infinite variety of Wave 1 (opening) or Normal Waves (Wave 2+),
 * dynamically adapting depth protrusions to live board occupancy and guaranteeing fairness invariants.
 */
export function generateNormalWavePlan(input: NormalWaveInput): GeneratedWavePlan {
  const {
    wave,
    mode,
    crisisTier,
    eliteChanceBoost,
    avoidBossCenter,
    suppressFreeAddBall,
    isOccupied,
    upperOccupancyRatio,
    rng,
    history,
  } = input;

  const isOpening = wave === 1;
  // Opening wave builds a rich 3-row arena; later waves spawn row 1 + opportunistic depth into row 2 (or 3 if very open)
  const maxDepth = isOpening
    ? 3
    : upperOccupancyRatio < 0.22
      ? 2
      : upperOccupancyRatio < 0.45 && rng() < 0.6
        ? 2
        : 1;

  const archetype = pickFresh(ALL_ARCHETYPES, history.archetypes, 3, rng);
  const synergy = pickSynergy(wave, mode, rng, history);
  const contour = pickFresh(ALL_CONTOURS, history.contours, 2, rng);
  const flipped = rng() < 0.5;
  const shift = archetype === 'symmetric_cathedral' ? 0 : randInt(rng, 0, GRID_COLS - 1);

  const draft = buildSpatialField(archetype, maxDepth, rng);
  const placements = new Map<string, GeneratedPlacement>();

  const transformCol = (col: number): number => {
    const mirrored = flipped ? GRID_COLS - 1 - col : col;
    return (mirrored + shift) % GRID_COLS;
  };

  const canUse = (col: number, row: number): boolean => {
    if (col < 0 || col >= GRID_COLS || row < 1 || row > 3) return false;
    if (avoidBossCenter && row <= 2 && (col === 3 || col === 4)) return false;
    if (isOccupied(col, row)) return false;
    return !placements.has(cellKey(col, row));
  };

  const focalCol = transformCol(draft.focalCol);
  const pocketSlots: Array<{ col: number; row: number }> = [];

  // 1. Project draft field through geometric transforms into live open coordinates
  const depthProtrusionLimit = isOpening ? 16 : maxDepth === 2 ? randInt(rng, 2, 4) : 0;
  let depthUsed = 0;

  // Process row 1 first, then row 2..3
  for (let row = 1; row <= maxDepth; row++) {
    const cols = Array.from({ length: GRID_COLS }, (_, i) => i);
    if (row > 1) shuffle(cols, rng);

    for (const rawCol of cols) {
      const role = draft.cells.get(cellKey(rawCol, row));
      if (!role || role === 'open') continue;
      const col = transformCol(rawCol);
      if (!canUse(col, row)) continue;

      if (role === 'pocket') {
        pocketSlots.push({ col, row });
        continue;
      }

      if (row > 1) {
        if (depthUsed >= depthProtrusionLimit) continue;
        depthUsed++;
      }

      let kind: TileKind =
        role === 'tri'
          ? pickBevelKind(col, row, focalCol, flipped ? !draft.leanRight : draft.leanRight, rng)
          : 'square';
      if (flipped && role === 'tri') {
        kind = mirrorTileKindX(kind);
      }
      const hpMult = computeContourMultiplier(contour, col, row, kind, focalCol, rng);
      placements.set(cellKey(col, row), {
        kind,
        col,
        row,
        hpMult: isOpening ? hpMult * 0.85 : hpMult,
      });
    }
  }

  // Collect extra open slots in row 1..maxDepth as fallback pockets
  for (let row = 1; row <= maxDepth; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (canUse(col, row) && !pocketSlots.some((p) => p.col === col && p.row === row)) {
        pocketSlots.push({ col, row });
      }
    }
  }
  shuffle(pocketSlots, rng);

  const popPocket = (preferRow?: number): { col: number; row: number } | null => {
    if (preferRow !== undefined) {
      const idx = pocketSlots.findIndex((p) => p.row === preferRow && canUse(p.col, p.row));
      if (idx >= 0) return pocketSlots.splice(idx, 1)[0]!;
    }
    while (pocketSlots.length > 0) {
      const slot = pocketSlots.shift()!;
      if (canUse(slot.col, slot.row)) return slot;
    }
    return null;
  };

  // Helper to place a tile into a chosen pocket
  const placeInPocket = (
    kind: TileKind,
    preferRow?: number,
    value = 0,
  ): GeneratedPlacement | null => {
    const slot = popPocket(preferRow);
    if (!slot) return null;
    const hpMult = isPlanSolid(kind)
      ? computeContourMultiplier(contour, slot.col, slot.row, kind, focalCol, rng)
      : 1;
    const item: GeneratedPlacement = {
      kind,
      col: slot.col,
      row: slot.row,
      hpMult: isOpening ? hpMult * 0.8 : hpMult,
      value,
    };
    placements.set(cellKey(slot.col, slot.row), item);
    return item;
  };

  // 2. Apply Procedural Gadget Synergy Compositor
  const addBallVal = mode === 'zen' ? 2 : wave >= 6 && wave % 3 === 0 ? 2 : 1;

  const placeSynergyGadgets = (): void => {
    const laserKind = (): TileKind => {
      const roll = rng();
      if (mode === 'zen' || roll < 0.36) return 'laser_cross';
      return roll < 0.68 ? 'laser_h' : 'laser_v';
    };

    switch (synergy) {
      case 'chain_demolition': {
        placeInPocket('bomb', 1);
        placeInPocket('bomb', isOpening ? 3 : 1);
        placeInPocket(rng() < 0.6 ? laserKind() : 'splitter', isOpening ? 2 : 1);
        if (isOpening || mode === 'zen') placeInPocket('bumper', 2);
        break;
      }
      case 'laser_grid': {
        placeInPocket(laserKind(), 1);
        placeInPocket(rng() < 0.55 ? 'laser_v' : 'laser_h', isOpening ? 2 : undefined);
        placeInPocket(rng() < 0.65 ? 'bomb' : 'splitter', 1);
        break;
      }
      case 'pinball_ricochet': {
        placeInPocket('bumper', isOpening ? 2 : 1);
        placeInPocket('splitter', isOpening ? 2 : 1);
        if (rng() < 0.7 || isOpening) placeInPocket('bumper', isOpening ? 2 : undefined);
        if (rng() < 0.55) placeInPocket('bomb', 1);
        break;
      }
      case 'prism_swarm': {
        placeInPocket('splitter', 1);
        placeInPocket(rng() < 0.55 ? 'splitter' : 'laser_cross', isOpening ? 2 : undefined);
        placeInPocket('bomb', 1);
        break;
      }
      case 'gravity_ambush': {
        // Place black hole off-center or row 2 so it creates curve shots without blocking everything
        placeInPocket('black_hole', maxDepth >= 2 ? 2 : 1);
        placeInPocket('bomb', 1);
        placeInPocket(laserKind(), 1);
        break;
      }
      case 'balanced_skirmish': {
        placeInPocket('bomb', 1);
        placeInPocket(pickOne(['laser_h', 'laser_v', 'laser_cross', 'bumper', 'splitter'] as const, rng), 1);
        if (isOpening || mode === 'zen') {
          placeInPocket(pickOne(['splitter', 'bumper', 'laser_cross'] as const, rng), 2);
        }
        break;
      }
    }

    // Extra playful gadget on Zen waves
    if (mode === 'zen' && !isOpening) {
      const zenExtra = pickOne(['bomb', 'splitter', 'laser_cross', 'bumper'] as const, rng);
      placeInPocket(zenExtra, 2);
    }

    // Opening wave always showcases iconic fun gadgets (bomb, splitter, laser, bumper)
    if (isOpening) {
      const existingKinds = new Set(Array.from(placements.values()).map((p) => p.kind));
      if (!existingKinds.has('bomb')) placeInPocket('bomb', 1);
      if (!existingKinds.has('splitter')) placeInPocket('splitter', 2);
      if (!existingKinds.has('laser_cross') && !existingKinds.has('laser_h') && !existingKinds.has('laser_v')) {
        placeInPocket('laser_cross', 2);
      }
      if (!existingKinds.has('bumper')) placeInPocket('bumper', 2);
    }
  };

  placeSynergyGadgets();

  // 3. Guarantee add_ball pickups (or replace with elite brick when suppressed by cursed bargain)
  const targetAddBalls = suppressFreeAddBall ? 0 : isOpening ? 2 : 1;
  let addBallCount = 0;
  for (let i = 0; i < targetAddBalls; i++) {
    const preferredRow = isOpening ? 2 : 1;
    const placed = placeInPocket('add_ball', preferredRow, addBallVal);
    if (placed) {
      addBallCount++;
    } else if (!isOpening) {
      // If row 1 is full, convert a non-bomb row 1 solid into add_ball so player never starves
      const candidates = Array.from(placements.values()).filter(
        (p) => p.row === 1 && p.kind !== 'bomb' && p.kind !== 'add_ball',
      );
      if (candidates.length > 0) {
        const victim = pickOne(candidates, rng);
        victim.kind = 'add_ball';
        victim.hpMult = 1;
        victim.value = addBallVal;
        addBallCount++;
      }
    }
  }
  if (suppressFreeAddBall && !isOpening) {
    const eliteSub = placeInPocket('square', 1);
    if (eliteSub) {
      eliteSub.hpMult = 1.12;
      eliteSub.elite = 'shield';
      eliteSub.shieldHits = 1;
    }
  }

  // 4. Fairness Verifier & Repair Pass
  // 4a. Ensure minimum solid bricks (at least 3 on row 1 for normal waves, >= 6 total for Wave 1)
  const minRow1Solids = isOpening ? 4 : 3;
  let row1Solids = Array.from(placements.values()).filter(
    (p) => p.row === 1 && isPlanSolid(p.kind),
  ).length;
  const repairCols = shuffle([0, 1, 2, 3, 4, 5, 6, 7], rng);
  for (const col of repairCols) {
    if (row1Solids >= minRow1Solids) break;
    if (!canUse(col, 1)) continue;
    const kind: TileKind = rng() < 0.28 ? pickBevelKind(col, 1, focalCol, draft.leanRight, rng) : 'square';
    placements.set(cellKey(col, 1), {
      kind,
      col,
      row: 1,
      hpMult: computeContourMultiplier(contour, col, 1, kind, focalCol, rng) * (isOpening ? 0.85 : 1),
    });
    row1Solids++;
  }

  // 4b. Guarantee playable breachable lane: never seal all 8 cells of row 1 with non-bomb solid bricks
  const row1NonBombSolids = Array.from(placements.values()).filter(
    (p) => p.row === 1 && isPlanSolid(p.kind) && p.kind !== 'bomb',
  );
  if (row1NonBombSolids.length >= GRID_COLS) {
    const crack = pickOne(row1NonBombSolids, rng);
    crack.kind = 'bomb';
    crack.hpMult = 0.56;
  }

  // 4c. On Wave 1, guarantee at least 6 total solids across rows 1..3
  if (isOpening) {
    let totalSolids = Array.from(placements.values()).filter((p) => isPlanSolid(p.kind)).length;
    for (let row = 1; row <= 3 && totalSolids < 6; row++) {
      for (const col of shuffle([0, 1, 2, 3, 4, 5, 6, 7], rng)) {
        if (totalSolids >= 6) break;
        if (!canUse(col, row)) continue;
        placements.set(cellKey(col, row), {
          kind: rng() < 0.35 ? pickOne(TRI_KINDS, rng) : 'square',
          col,
          row,
          hpMult: 0.78 + rng() * 0.16,
        });
        totalSolids++;
      }
    }
  }

  // 5. Procedural Chapter & Crisis Elite Modifiers (Roguelite Wave 4+)
  const list = Array.from(placements.values());
  if (mode === 'roguelite' && !isOpening) {
    const eligibleSolids = shuffle(
      list.filter((p) => (p.kind === 'square' || TRI_KINDS.includes(p.kind)) && !p.elite),
      rng,
    );

    const assignElite = (target: GeneratedPlacement, affix: EliteAffix): void => {
      target.elite = affix;
      if (affix === 'shield') {
        target.shieldHits = crisisTier >= 4 && wave >= 11 ? 2 : 1;
      } else if (affix === 'regen') {
        target.regenRate = crisisTier >= 3 ? 0.28 : 0.22;
      }
    };

    let idx = 0;
    if (wave >= 6 && idx < eligibleSolids.length) {
      assignElite(eligibleSolids[idx++]!, 'shield');
      if (idx < eligibleSolids.length) {
        assignElite(eligibleSolids[idx++]!, 'regen');
      }
    }

    if (wave >= 11 && idx < eligibleSolids.length) {
      assignElite(eligibleSolids[idx++]!, 'blitz');
      // Extra black hole hazard if wave didn't already roll gravity_ambush
      const hasHole = list.some((p) => p.kind === 'black_hole');
      if (!hasHole && rng() < 0.45) {
        const holeSlot = popPocket(2) ?? popPocket(1);
        if (holeSlot) {
          list.push({
            kind: 'black_hole',
            col: holeSlot.col,
            row: holeSlot.row,
            hpMult: 1,
          });
        }
      }
    }

    if (wave >= 4 && eliteChanceBoost > 0) {
      const extraCount =
        wave >= 16
          ? Math.min(2, eligibleSolids.length - idx)
          : idx < eligibleSolids.length && rng() < 0.55 + eliteChanceBoost
            ? 1
            : 0;
      for (let i = 0; i < extraCount && idx < eligibleSolids.length; i++) {
        const affixPool: EliteAffix[] = wave >= 11 ? ['shield', 'regen', 'blitz'] : ['shield', 'regen'];
        assignElite(eligibleSolids[idx++]!, pickOne(affixPool, rng));
      }
    }

    // Wave 16+ endless pressure vanguard
    if (wave >= 16 && !avoidBossCenter) {
      const extraSlot = popPocket(2);
      if (extraSlot) {
        list.push({
          kind: 'square',
          col: extraSlot.col,
          row: extraSlot.row,
          hpMult: 0.95,
          elite: 'shield',
          shieldHits: 1,
        });
      }
    }
  }

  return {
    placements: list,
    meta: {
      archetype,
      synergy,
      contour,
      flipped,
      shift,
    },
  };
}

/**
 * Procedurally synthesizes a Boss Arena wave:
 * randomized 2x2 Boss anchor column (2, 3, or 4) + procedural escort formation
 * + archetype-flavored gadgets + dynamic elite bodyguards.
 */
export function generateBossWavePlan(input: BossWaveInput): {
  bossCol: number;
  placements: GeneratedPlacement[];
  meta: WaveGenerationMeta;
} {
  const { wave, archetype, crisisTier, suppressFreeAddBall, rng, history } = input;

  // Pick a fresh Boss anchor column among [2, 3, 4] so Boss isn't always dead-center!
  const bossCol = pickFresh([2, 3, 4] as const, history.bossCols, 1, rng);
  const style = pickFresh(ALL_BOSS_STYLES, history.bossStyles, 3, rng);
  const contour = pickFresh(ALL_CONTOURS, history.contours, 2, rng);
  const flipped = rng() < 0.5;

  const placements = new Map<string, GeneratedPlacement>();
  const isBossCell = (col: number, row: number): boolean =>
    col >= bossCol && col <= bossCol + 1 && row >= 1 && row <= 2;

  const tryAdd = (
    kind: TileKind,
    col: number,
    row: number,
    hpMult: number,
    extra?: Partial<GeneratedPlacement>,
  ): GeneratedPlacement | null => {
    if (col < 0 || col >= GRID_COLS || row < 1 || row > 3) return null;
    if (isBossCell(col, row)) return null;
    const key = cellKey(col, row);
    if (placements.has(key)) return null;
    const item: GeneratedPlacement = {
      kind,
      col,
      row,
      hpMult,
      ...extra,
    };
    placements.set(key, item);
    return item;
  };

  // Available flank columns on left (0..bossCol-1) and right (bossCol+2..7)
  const leftCols: number[] = [];
  for (let c = 0; c < bossCol; c++) leftCols.push(c);
  const rightCols: number[] = [];
  for (let c = bossCol + 2; c < GRID_COLS; c++) rightCols.push(c);

  const nearLeft = leftCols[leftCols.length - 1]; // bossCol - 1
  const farLeft = leftCols[0]; // 0
  const nearRight = rightCols[0]; // bossCol + 2
  const farRight = rightCols[rightCols.length - 1]; // 7

  const flankShieldElite = wave >= 10 ? ({ elite: 'shield' as const, shieldHits: 1 }) : {};
  const flankRegenElite = wave >= 15 ? ({ elite: 'regen' as const, regenRate: 0.2 }) : {};
  const blitzElite = wave >= 15 && crisisTier >= 2 ? ({ elite: 'blitz' as const }) : {};

  let synergy: GadgetSynergy = 'balanced_skirmish';

  switch (style) {
    case 'flank_pincers': {
      synergy = 'chain_demolition';
      if (nearLeft !== undefined) tryAdd('square', nearLeft, 1, 1.05, flankShieldElite);
      if (nearRight !== undefined) tryAdd('square', nearRight, 1, 1.05, flankShieldElite);
      if (farLeft !== undefined) tryAdd('tri_br', farLeft, 1, 0.88, flankRegenElite);
      if (farRight !== undefined) tryAdd('tri_bl', farRight, 1, 0.88, flankRegenElite);
      for (const c of leftCols) tryAdd('bomb', c, 1, 0.58);
      for (const c of rightCols) tryAdd('bomb', c, 1, 0.58);
      if (nearLeft !== undefined) tryAdd('laser_v', nearLeft, 2, 1);
      if (nearRight !== undefined) tryAdd('laser_v', nearRight, 2, 1);
      break;
    }

    case 'angled_bunker': {
      synergy = 'pinball_ricochet';
      // Angled bevel deflectors banking shots straight into the Boss's flanks!
      if (nearLeft !== undefined) tryAdd('tri_bl', nearLeft, 2, 0.92, flankShieldElite);
      if (nearRight !== undefined) tryAdd('tri_br', nearRight, 2, 0.92, flankShieldElite);
      if (farLeft !== undefined) tryAdd('square', farLeft, 1, 1.0, flankRegenElite);
      if (farRight !== undefined) tryAdd('square', farRight, 1, 1.0, flankRegenElite);
      if (nearLeft !== undefined) tryAdd('bumper', nearLeft, 1, 1);
      if (nearRight !== undefined) tryAdd('bumper', nearRight, 1, 1);
      // Protective lower vanguard under one side of Boss
      tryAdd(flipped ? 'tri_tr' : 'tri_tl', flipped ? bossCol + 1 : bossCol, 3, 0.95);
      tryAdd('splitter', flipped ? bossCol : bossCol + 1, 3, 1);
      break;
    }

    case 'pinball_cage': {
      synergy = 'pinball_ricochet';
      if (nearLeft !== undefined) tryAdd('bumper', nearLeft, 2, 1);
      if (nearRight !== undefined) tryAdd('bumper', nearRight, 2, 1);
      if (nearLeft !== undefined) tryAdd('square', nearLeft, 1, 1.05, flankShieldElite);
      if (nearRight !== undefined) tryAdd('square', nearRight, 1, 1.05, flankShieldElite);
      if (farLeft !== undefined) tryAdd('splitter', farLeft, 2, 1);
      if (farRight !== undefined) tryAdd('tri_bl', farRight, 1, 0.88);
      tryAdd('bomb', bossCol, 3, 0.6);
      tryAdd('tri_br', bossCol + 1, 3, 0.88, blitzElite);
      break;
    }

    case 'demolition_ring': {
      synergy = 'chain_demolition';
      // Explosive ring flanking the Boss — rewards precision chain detonations!
      if (nearLeft !== undefined) tryAdd('bomb', nearLeft, 1, 0.56);
      if (nearRight !== undefined) tryAdd('bomb', nearRight, 1, 0.56);
      if (nearLeft !== undefined) tryAdd('bomb', nearLeft, 2, 0.58);
      if (nearRight !== undefined) tryAdd('bomb', nearRight, 2, 0.58);
      if (farLeft !== undefined) tryAdd('square', farLeft, 1, 1.08, flankShieldElite);
      if (farRight !== undefined) tryAdd('square', farRight, 1, 1.08, flankShieldElite);
      tryAdd('laser_cross', flipped ? bossCol : bossCol + 1, 3, 1);
      break;
    }

    case 'laser_battery': {
      synergy = 'laser_grid';
      // High-tech laser crossfire aimed right through the Boss's row and columns!
      if (farLeft !== undefined) tryAdd('laser_h', farLeft, 2, 1);
      if (farRight !== undefined) tryAdd('laser_h', farRight, 2, 1);
      if (nearLeft !== undefined) tryAdd('square', nearLeft, 1, 1.05, flankShieldElite);
      if (nearRight !== undefined) tryAdd('square', nearRight, 1, 1.05, flankShieldElite);
      tryAdd('laser_v', bossCol, 3, 1);
      tryAdd('square', bossCol + 1, 3, 0.92, flankRegenElite);
      if (nearLeft !== undefined) tryAdd('bomb', nearLeft, 2, 0.6);
      if (nearRight !== undefined) tryAdd('splitter', nearRight, 2, 1);
      break;
    }

    case 'asymmetric_swarm': {
      synergy = wave >= 11 ? 'gravity_ambush' : 'prism_swarm';
      const heavyCols = flipped ? rightCols : leftCols;
      const trickCols = flipped ? leftCols : rightCols;
      for (const c of heavyCols) {
        tryAdd(rng() < 0.35 ? 'tri_bl' : 'square', c, 1, 1.0, flankShieldElite);
        if (rng() < 0.65) tryAdd('bomb', c, 2, 0.58);
      }
      for (const c of trickCols) {
        tryAdd(c === trickCols[0] ? 'splitter' : 'bumper', c, 1, 1);
        if (wave >= 11 && c === trickCols[trickCols.length - 1]) {
          tryAdd('black_hole', c, 2, 1);
        } else {
          tryAdd('tri_br', c, 2, 0.88, flankRegenElite);
        }
      }
      tryAdd('laser_v', bossCol + (flipped ? 0 : 1), 3, 1);
      break;
    }
  }

  // Boss archetype signature spice
  if (archetype === 'overmind' && wave >= 10) {
    const openCols = shuffle([...leftCols, ...rightCols], rng);
    for (const c of openCols) {
      if (tryAdd('splitter', c, 2, 1)) break;
    }
  } else if (archetype === 'sovereign' && wave >= 15) {
    const openCols = shuffle([...leftCols, ...rightCols], rng);
    for (const c of openCols) {
      if (tryAdd('black_hole', c, 2, 1)) break;
    }
  } else if (archetype === 'titan' && wave >= 20) {
    const openCols = shuffle([...leftCols, ...rightCols], rng);
    for (const c of openCols) {
      if (tryAdd('bomb', c, 2, 0.58)) break;
    }
  }

  // Guarantee accessible add_ball pickup unless suppressed by abyss bargain
  if (!suppressFreeAddBall) {
    const ballCandidates = shuffle(
      [
        { c: farLeft ?? 0, r: 2 },
        { c: farRight ?? 7, r: 2 },
        { c: farLeft ?? 0, r: 3 },
        { c: farRight ?? 7, r: 3 },
        { c: nearLeft ?? 1, r: 3 },
        { c: nearRight ?? 6, r: 3 },
      ],
      rng,
    );
    for (const slot of ballCandidates) {
      if (tryAdd('add_ball', slot.c, slot.r, 1, { value: 1 })) {
        break;
      }
    }
  }

  return {
    bossCol,
    placements: Array.from(placements.values()),
    meta: {
      archetype: style,
      synergy,
      contour,
      flipped,
      shift: 0,
      bossCol,
    },
  };
}
