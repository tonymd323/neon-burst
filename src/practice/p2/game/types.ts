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

export type GamePhase =
  | 'MENU'
  | 'PROTOCOL_SELECT'
  | 'STARTER_SELECT'
  | 'AIMING'
  | 'FIRING'
  | 'PERK_SELECT'
  | 'PRACTICE_SELECT'
  | 'REMODEL_SELECT'
  | 'EVENT_SELECT'
  | 'VICTORY_PROMPT'
  | 'GAME_OVER';

export type BossCurse = 'drain' | 'weaken' | 'shortage';
export type EnemyBuff = 'shell' | 'fury' | 'ward';
export type TrialObjective = { id: 'hunt' | 'combo' | 'elite'; target: number };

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
  | 'black_hole'
  | 'boss_core';

export type BossArchetype = 'aegis' | 'overmind' | 'sovereign' | 'titan';

export type StarterCoreId = 'thunder_core' | 'phantom_core' | 'fusion_core';

export type HeroId =
  | 'inkling_ace'
  | 'octo_punk'
  | 'reef_tech'
  | 'gold_captain'
  | 'abyss_valkyrie'
  | 'inferno_reaper';

export type EquipSlot = 'weapon' | 'charm';

export type MetaRarity = 'rare' | 'epic' | 'legendary' | 'seasonal';

export type EquipId =
  | 'splat_nozzle'
  | 'heavy_roller'
  | 'dual_squelcher'
  | 'thunderfury_nozzle'
  | 'hellfire_cannon'
  | 'ink_tank_plus'
  | 'bubbler_badge'
  | 'golden_egg_charm'
  | 'soulstone_relic';

export type EquipAffixId =
  | 'affix_dmg_4'
  | 'affix_dmg_8'
  | 'affix_crit_5'
  | 'affix_crit_mult'
  | 'affix_boss_12'
  | 'affix_charge_10'
  | 'affix_ball_1'
  | 'affix_coin_25'
  | 'affix_reroll_1';

export type CubePowerSlot = 'weapon' | 'charm';

export type CubePowerId =
  | 'cube_chain_spark'
  | 'cube_boss_bane'
  | 'cube_echo_volley'
  | 'cube_greed_ring'
  | 'cube_aegis_pulse'
  | 'cube_reroll_tome';

export type ParagonBranchId = 'offense' | 'precision' | 'arcane' | 'fortune';

export type JourneyMilestoneId =
  | 'j_first_run'
  | 'j_boss_slayer'
  | 'j_combo_master'
  | 'j_wave_10'
  | 'j_campaign_clear';

export type BallSkinId =
  | 'default'
  | 'prism_rainbow'
  | 'cyber_gold'
  | 'sakura_pop'
  | 'toxic_plasma'
  | 'void_star';

export type TacticalDrinkId =
  | 'drink_volt_soda'
  | 'drink_nano_shield'
  | 'drink_lucky_fizz'
  | 'drink_overclock_shot';

export interface BallSkinDef {
  id: BallSkinId;
  name: string;
  icon: string;
  rarity: MetaRarity;
  directCost: number;
  previewGradient: string;
  desc: string;
}

export interface TacticalDrinkDef {
  id: TacticalDrinkId;
  name: string;
  icon: string;
  cost: number;
  desc: string;
}

export interface CapsuleReward {
  art: BallSkinId | TacticalDrinkId | 'xp' | 'jackpot';
  kind: 'skin' | 'drink' | 'xp' | 'jackpot';
  rarity: 'rare' | 'epic' | 'legendary';
  label: string;
  detail: string;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  rarity: MetaRarity;
  seasonTag?: string; // e.g., 'S1 限定'
  seasonNumber?: number; // grants Season Resonance coin bonus during this season
  inkHue: number;
  accentHex: string;
  unlockCost: number;
  passiveTitle: string;
  passiveDesc: string;
  legendaryEffect?: string;
}

export interface EquipDef {
  id: EquipId;
  slot: EquipSlot;
  rarity: MetaRarity;
  seasonTag?: string;
  seasonNumber?: number;
  name: string;
  icon: string;
  unlockCost: number;
  desc: string;
  legendaryEffect?: string;
  startingPerk?: PerkId;
}

export interface EquipAffixDef {
  id: EquipAffixId;
  name: string;
  rarity: 'rare' | 'epic' | 'legendary';
  desc: string;
}

export interface CubePowerDef {
  id: CubePowerId;
  slot: CubePowerSlot;
  name: string;
  icon: string;
  unlockCost: number;
  desc: string;
}

export interface ParagonState {
  level: number;
  xp: number;
  points: Record<ParagonBranchId, number>;
}

export interface SeasonJourneyProgress {
  seasonId: string;
  runsPlayed: number;
  maxWave: number;
  maxCombo: number;
  totalKills: number;
  victories: number;
  claimed: JourneyMilestoneId[];
}

export interface MetaState {
  inkCoins: number;
  selectedHero: HeroId;
  heroLevels: Record<HeroId, number>; // 0 = locked, 1..5 = unlocked level
  equippedWeapon: EquipId;
  equippedCharm: EquipId;
  equipLevels: Record<EquipId, number>; // 0 = locked, 1..5 = unlocked level
  equipAffixes: Partial<Record<EquipId, EquipAffixId>>;
  cubeUnlocked: CubePowerId[];
  cubeWeaponPower: CubePowerId | null;
  cubeCharmPower: CubePowerId | null;
  paragon: ParagonState;
  journey: SeasonJourneyProgress;
  unlockedSkins: BallSkinId[];
  selectedBallSkin: BallSkinId;
  drinkInventory: Record<TacticalDrinkId, number>;
  armedDrinks: TacticalDrinkId[];
  capsulePulls: number;
  capsulePity: number;
  wxSettlement?: string;
}

export interface MetaBonuses {
  heroHue: number;
  bonusBalls: number;
  damageMult: number;
  bossDamageMult: number;
  bonusCritChance: number;
  bonusCritMult: number;
  bonusPierce: number;
  startOverdriveCharge: number;
  overdriveChargeMult: number;
  bonusShield: number;
  bonusRerolls: number;
  coinMult: number;
  scoreBonusMult: number;
  startingPerks: PerkId[];
  affinityPerks: PerkId[];
  bossKillHealShield: boolean;
  comboChargePulse: boolean;
  echoVolleyBonus: boolean;
  seasonResonanceActive: boolean;
}

export type PerkRarity = 'common' | 'rare' | 'epic' | 'cursed';

export type PerkSchool = 'thunder' | 'frost' | 'flame' | 'acid' | 'kinetic' | 'chaos';

export type CircuitRole = 'modifier' | 'trigger' | 'payload' | 'pact';

export type CircuitSlotIndex = 0 | 1 | 2;

export type BoonChamberThemeId = 'elemental_shrine' | 'circuit_conduit' | 'chaos_gate' | 'duo_altar';

export interface BoonChamberInfo {
  id: BoonChamberThemeId;
  title: string;
  subtitle: string;
  focusSchool?: PerkSchool;
}

export type WeaponRemodelId =
  | 'remodel_scatter_fan'
  | 'remodel_heavy_slug'
  | 'remodel_ricochet_fang'
  | 'remodel_pierce_lance'
  | 'remodel_orbit_turret'
  | 'remodel_sticky_mine'
  | 'remodel_boomerang_arc'
  | 'remodel_gatling_pulse';

export interface WeaponRemodelDef {
  id: WeaponRemodelId;
  name: string;
  icon: string;
  tag: string;
  description: string;
  tradeoff: string;
}

export type PerkId =
  | 'twin_volley'
  | 'thunder_crit'
  | 'phase_pierce'
  | 'heavy_impact'
  | 'shatter_shrapnel'
  | 'overdrive_surge'
  | 'echo_bounce'
  | 'emp_breaker'
  | 'corrosion'
  | 'cryo_lock'
  | 'prism_split'
  | 'plasma_burn'
  | 'combo_overclock'
  | 'gravity_well_shot'
  | 'hover_nova'
  | 'wall_ricochet_trigger'
  | 'execute_relay'
  | 'frost_nova'
  | 'void_implosion'
  | 'glass_cannon'
  | 'blood_overdrive'
  | 'chaotic_split';

export type SynergyId =
  | 'storm_matrix'
  | 'phantom_swarm'
  | 'fusion_inferno'
  | 'tactical_breacher'
  | 'thermal_shock'
  | 'arc_corrosion'
  | 'blizzard_prism'
  | 'void_plague'
  | 'siege_hammer'
  | 'glass_strike'
  | 'blood_lance'
  | 'chaos_prism';

export interface SynergyDef {
  id: SynergyId;
  name: string;
  icon: string;
  description: string;
  keyPerk: PerkId;
  supportPerks: PerkId[];
  minKeyStacks: number;
  minSupportStacks: number;
  minTotalStacks: number;
  schools: [PerkSchool, PerkSchool];
}

export type BossEventId =
  | 'nano_repair'
  | 'core_expand'
  | 'abyss_bargain'
  | 'circuit_overclock'
  | 'forge_anvil';

export type DefeatReason =
  | 'health_depleted'
  | 'boss_breach'
  | 'boss_enrage'
  | 'manual_settle'
  | null;

export interface StarterCoreDef {
  id: StarterCoreId;
  name: string;
  icon: string;
  subtitle: string;
  ultimateName: string;
  ultimateDesc: string;
  description: string;
  startingPerks: Partial<Record<PerkId, number>>;
  bonusBalls: number;
}

export interface PerkDef {
  id: PerkId;
  name: string;
  icon: string;
  rarity: PerkRarity;
  school: PerkSchool;
  role: CircuitRole;
  description: string;
  circuitDesc?: string;
  maxStacks: number;
}

export interface BossEventDef {
  id: BossEventId;
  name: string;
  icon: string;
  description: string;
}

export interface CrisisTierConfig {
  tier: number;
  label: string;
  title: string;
  scoreMult: number;
  hpMult: number;
  startShield: number;
  bossTurns: number;
  eliteChanceBoost: number;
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
  shieldHp?: number;
  maxShieldHp?: number;
  regenRate?: number;
  fastStep?: boolean;
  isElite?: boolean;
  contractElite?: boolean;
  chargeTurns?: number;
  chargeDamage?: number;
  buff?: EnemyBuff;
  armorHits?: number;
  corroded?: boolean;
  cryoFrozen?: boolean;
  burnStacks?: number;
  armorBroken?: boolean;
  bossArchetype?: BossArchetype;
  bossName?: string;
  bossPhaseTriggered?: boolean;
  displayHp?: number;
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
  prismUsed: boolean;
  wallBounced: boolean;
  wallChain?: number;
  circuitBoosted: boolean;
  hoverTimer: number;
  hoverCastsLeft: number;
  pierceBonusMult: number;
  isHeavySlug: boolean;
  isVoltOrb: boolean;
  isMagmaShell: boolean;
  launchSide?: number;
  isSplatEmpower?: boolean;
  engaged?: boolean;
  wallPenalty?: number;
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
  emblem?: StarterCoreId | SynergyId | WeaponRemodelId | 'overdrive_surge';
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

export type AimContactKind = 'left_wall' | 'right_wall' | 'ceiling' | 'brick' | 'bumper' | 'black_hole';
export type AimUncertainty = 'edge' | 'gravity' | 'return_arc' | 'device' | 'hover' | 'pierce' | 'corner';

export interface AimTrack {
  /** Ball-center path: launch point, first contact or uncertainty boundary, and optional reflection guide. */
  points: Array<{ x: number; y: number }>;
  radius: number;
  first?: { kind: AimContactKind; tileId?: number };
  uncertainty?: AimUncertainty;
  /** True for the pair of actual alternating main-ball origins, not decorative side effects. */
  barrel: -1 | 0 | 1;
}

export interface AimPreview {
  valid: boolean;
  angle: number;
  points: Array<{ x: number; y: number }>;
  tracks?: AimTrack[];
  reflectionEmphasis?: number;
  hasUnshownShots?: boolean;
}

export type GameEvent =
  | { type: 'brick_hit'; x: number; y: number; hue: number; combo: number; crit: boolean; damage: number }
  | { type: 'brick_destroy'; x: number; y: number; hue: number; kind: TileKind; combo: number; elite?: boolean; contractElite?: boolean }
  | { type: 'shield_break'; x: number; y: number; fullBreak: boolean }
  | { type: 'burn_tick'; x: number; y: number; damage: number }
  | { type: 'boss_phase'; x: number; y: number; name: string }
  | { type: 'synergy_unlock'; id: SynergyId; name: string; icon: string }
  | { type: 'core_damage'; amount: number; shieldLeft: number; maxShield: number; reason: string; source: string; blocked: number; lost: number }
  | { type: 'black_hole_swallow'; x: number; y: number }
  | { type: 'tier_victory'; tier: number; wave: number; unlockedTier: number }
  | { type: 'bomb_explode'; x: number; y: number; radius: number }
  | { type: 'laser_fire'; x1: number; y1: number; x2: number; y2: number; hue: number }
  | { type: 'pickup_ball'; x: number; y: number; amount: number }
  | { type: 'splitter_trigger'; x: number; y: number }
  | { type: 'bumper_hit'; x: number; y: number; hue: number }
  | { type: 'lightning_arc'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'hero_action'; action: 'wall_chain' | 'pierce' | 'elite_hit'; x: number; y: number }
  | { type: 'overdrive_impact'; x:number; y:number; starterCore:StarterCoreId|null }
  | { type: 'overdrive_cast'; launchX?: number; starterCore?: StarterCoreId | null }
  | { type: 'zen_shield' }
  | { type: 'wave_clear'; wave: number }
  | { type: 'perk_prompt'; choices: PerkDef[] }
  | { type: 'game_over'; score: number; bestScore: number; wave: number };

export type SixWavePracticeOutcome = 'cleared' | 'failed' | 'abandoned';
export type SixWavePracticeFailure = 'defense-depleted' | 'boss-remaining' | 'target-unavailable';

export interface SixWavePracticeSnapshot {
  readonly seed: number;
  readonly totalWaves: 6;
  readonly turns: number;
  readonly bossTurnsUsed: number;
  readonly bossTurnsLimit: 3;
  readonly goal: string;
  readonly targetTileId: number | null;
  readonly choices: readonly { readonly id: string; readonly title: string; readonly description: string }[];
  readonly selectedRuleIds: readonly string[];
  readonly outcome: SixWavePracticeOutcome | null;
  readonly failureReason: SixWavePracticeFailure | null;
  readonly bricksDestroyed: number;
  readonly breaches: number;
}

export type WeeklyShotOutcome = 'cleared' | 'failed' | 'abandoned';
export type WeeklyShotFailure = 'shots-exhausted' | 'target-unavailable';

export interface WeeklyShotSnapshot {
  readonly id: string;
  readonly version: number;
  readonly seed: number;
  readonly title: string;
  readonly hint: string;
  readonly shotLimit: 1 | 2 | 3;
  readonly shotsUsed: number;
  readonly targetTileId: number | null;
  readonly targetHp: number;
  readonly targetMaxHp: number;
  readonly outcome: WeeklyShotOutcome | null;
  readonly failureReason: WeeklyShotFailure | null;
}

export interface GameSnapshot {
  sixWavePractice?: SixWavePracticeSnapshot;
  weeklyShot?: WeeklyShotSnapshot;
  protocolUnlocked: boolean;
  protocol: import('./protocol').ProtocolState | null;
  assisted: boolean;
  canAdReroll: boolean;
  canDoubleCoins: boolean;
  canRevive: boolean;
  mode: GameMode;
  phase: GamePhase;
  wave: number;
  score: number;
  bestScore: number;
  bestRogueliteScore: number;
  bestZenScore: number;
  totalBalls: number;
  mainVolley?: number;
  ballsInFlight: number;
  ballsPendingLaunch: number;
  combo: number;
  maxCombo: number;
  overdriveCharge: number;
  overdriveReady: boolean;
  overdrivePower: number;
  overdriveArmed: boolean;
  overdrivePending?: boolean;
  overdriveBoost?: number;
  fastForward: boolean;
  finishingVolley: boolean;
  firingElapsed: number;
  launchX: number;
  dangerWarning: boolean;
  perks: Record<PerkId, number>;
  perkChoices: PerkDef[];
  rerollsLeft: number;
  activeSynergies: SynergyId[];
  muted: boolean;
  crisisTier: number;
  unlockedTier: number;
  scoreMultiplier: number;
  stageChapter: number;
  stageName: string;
  coreHealth: number;
  maxCoreHealth: number;
  runDrinks: TacticalDrinkId[];
  abyssPower: BossEventId | null;
  bossAttack: number;
  bossChargingLine: boolean;
  chargeTurns: number;
  chargeDamage: number;
  bossCurse: BossCurse | null;
  curseTurns: number;
  trial: TrialObjective | null;
  trialProgress: number;
  coreShield: number;
  maxCoreShield: number;
  bossTurnsLeft: number | null;
  bossHpRatio: number | null;
  bossName: string | null;
  starterCore: StarterCoreId | null;
  starterChoices: StarterCoreDef[];
  eventChoices: BossEventDef[];
  defeatReason: DefeatReason;
  victoryAchieved: boolean;
  endlessAbyss: boolean;
  runDurationSec: number;
  topPerksSummary: string;
  heroId: HeroId;
  heroInkHue: number;
  equippedWeapon: EquipId;
  ballSkin: BallSkinId;
  inkCoins: number;
  lastRunCoinsEarned: number;
  lastRunParagonXp: number;
  paragonLevel: number;
  weaponRemodels: WeaponRemodelId[];
  remodelChoices: WeaponRemodelDef[];
  circuitSlots: [PerkId | null, PerkId | null, PerkId | null];
  chamberTheme: BoonChamberInfo | null;
  shieldChargeProgress: { current: number; target: number; readyThisWave: boolean };
}
