export const BOARD_WIDTH = 400;
export const BOARD_HEIGHT = 640;
export const GRID_COLS = 8;
export const GRID_ROWS = 11;
export const CELL_SIZE = 46;
export const GRID_OFFSET_X = 16;
export const GRID_OFFSET_Y = 54;
export const LAUNCH_Y = 604;
export const BALL_RADIUS = 5.5;
export const BASE_BALL_SPEED = 680;

export type GameMode = 'roguelite' | 'zen';

export type GamePhase = 'MENU' | 'AIMING' | 'FIRING' | 'PERK_SELECT' | 'GAME_OVER';

export type TileKind =
  | 'square'
  | 'tri_tl'
  | 'tri_tr'
  | 'tri_bl'
  | 'tri_br'
  | 'add_ball'
  | 'splitter'
  | 'laser_h'
  | 'laser_v'
  | 'laser_cross'
  | 'bomb'
  | 'bumper'
  | 'boss_core';

export type PerkId =
  | 'twin_volley'
  | 'thunder_crit'
  | 'phase_pierce'
  | 'heavy_impact'
  | 'shatter_shrapnel'
  | 'overdrive_surge'
  | 'echo_bounce';

export interface PerkDef {
  id: PerkId;
  name: string;
  icon: string;
  description: string;
  maxStacks: number;
}

export interface Tile {
  id: number;
  kind: TileKind;
  col: number;
  row: number;
  widthCells: number;
  heightCells: number;
  hp: number;
  maxHp: number;
  value: number;
  hue: number;
  hitFlash: number;
  squash: number;
  triggeredThisTurn: boolean;
}

export interface Ball {
  active: boolean;
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  isPhantom: boolean;
  isOverdrive: boolean;
  pierceLeft: number;
  echoed: boolean;
  hue: number;
  trailX: Float32Array;
  trailY: Float32Array;
  trailCount: number;
  horizontalBounces: number;
  lastSplitterId: number;
}

export interface LaserBeam {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  hue: number;
  life: number;
  maxLife: number;
  width: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  hue: number;
  scale: number;
  life: number;
  maxLife: number;
}

export interface AimPreview {
  valid: boolean;
  angle: number;
  points: Array<{ x: number; y: number }>;
}

export type GameEvent =
  | { type: 'brick_hit'; x: number; y: number; hue: number; combo: number; crit: boolean; damage: number }
  | { type: 'brick_destroy'; x: number; y: number; hue: number; kind: TileKind; combo: number }
  | { type: 'bomb_explode'; x: number; y: number; radius: number }
  | { type: 'laser_fire'; x1: number; y1: number; x2: number; y2: number; hue: number }
  | { type: 'pickup_ball'; x: number; y: number; amount: number }
  | { type: 'splitter_trigger'; x: number; y: number }
  | { type: 'bumper_hit'; x: number; y: number; hue: number }
  | { type: 'lightning_arc'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'overdrive_cast' }
  | { type: 'zen_shield' }
  | { type: 'wave_clear'; wave: number }
  | { type: 'perk_prompt'; choices: PerkDef[] }
  | { type: 'game_over'; score: number; bestScore: number; wave: number };

export interface GameSnapshot {
  mode: GameMode;
  phase: GamePhase;
  wave: number;
  score: number;
  bestScore: number;
  totalBalls: number;
  ballsInFlight: number;
  ballsPendingLaunch: number;
  combo: number;
  maxCombo: number;
  overdriveCharge: number;
  overdriveReady: boolean;
  overdriveArmed: boolean;
  fastForward: boolean;
  firingElapsed: number;
  launchX: number;
  dangerWarning: boolean;
  perks: Record<PerkId, number>;
  perkChoices: PerkDef[];
  muted: boolean;
}
