import { isSolidTile } from '../game/board';
import { computePerkStats } from '../game/perks';
import { BALL_RADIUS, BASE_BALL_SPEED, type GameSnapshot, type Tile } from '../game/types';
import { BASE_REFLECTION_EMPHASIS, launchBallCenterX, traceAimTrack, type PrimaryAimBall } from '../practice/p2/game/physics';
import type { AimPreview, AimTrack, GameSnapshot as PracticeSnapshot } from '../practice/p2/game/types';

type LeadGuide = AimTrack & { through?: AimTrack['points'][number] };

// GameEngine replaces its preview on each updateAim / cancelAim. The board
// stays fixed while that one preview is held. Repaint the same trace without
// ray-casting per frame or attaching anything to the actual launch command.
const cache = new WeakMap<AimPreview, LeadGuide>();

/** The first real ball, not the middle of an alternating pair. Display only:
 * never feed this back to aiming, training rewards, the physics or a save. */
export function leadGuide(aim: AimPreview, s: GameSnapshot | PracticeSnapshot, tiles: readonly Tile[]): LeadGuide | undefined {
  if (s.phase !== 'AIMING' || !aim.valid) return undefined;
  // Practice already supplies the full trace and its own visibility rules.
  const practice = aim.tracks?.[0];
  if (practice) return practice;
  const cached = cache.get(aim);
  if (cached) return cached;

  const weapon = s.mode === 'roguelite' ? s.equippedWeapon : 'splat_nozzle';
  const dual = weapon === 'dual_squelcher';
  const radius = BALL_RADIUS * (weapon === 'heavy_roller' ? 1.16 : 1) *
    (s.weaponRemodels.includes('remodel_heavy_slug') ? 1.25 : 1);
  const stats = computePerkStats(s.perks, s.weaponRemodels);
  const p = s.protocol;
  const bonus = p ? p.bonuses.bonusPierce : Number(s.heroId === 'abyss_valkyrie');
  const desperate = s.coreHealth === 1 && p?.relics.includes('精准主义') && p.relics.includes('孤注一掷');
  const extra = s.overdriveArmed ? (s.starterCore === 'phantom_core' ? 2 : 0) + Number(stats.bloodLance) : 0;
  // Penetration depends on damage and armour. A credible guide stops at that
  // contact, rather than promising either a bounce or penetration.
  const ball: PrimaryAimBall = {
    originX: launchBallCenterX(s.launchX, dual ? -7 : 0, radius),
    angle: aim.angle, radius, barrel: dual ? -1 : 0,
  };
  const options = {
    mayPierce: stats.pierceCount + bonus + extra + (p?.extraPierce ?? 0) + (desperate ? 1 : 0) > 0,
    gravity: stats.gravityBossBonus > 0,
    returnArc: s.weaponRemodels.includes('remodel_boomerang_arc'),
    hoverAfter: stats.hoverNovaRatio > 0 ? BASE_BALL_SPEED * stats.speedMultiplier * 0.45 : undefined,
  };
  const track: LeadGuide = traceAimTrack(ball, tiles, options);
  if (track.uncertainty === 'device') {
    // A pickup, laser or splitter doesn't deflect this ball, but the extra
    // damage can remove the next brick. Indicate a direction, not a rebound.
    const rigid = tiles.filter(t => isSolidTile(t.kind) || t.kind === 'bumper' || t.kind === 'black_hole');
    track.through = traceAimTrack(ball, rigid, options).points[1];
  }

  // Keep the original reflection allowance, including the Protocol buff.
  const [, hit, end] = track.points;
  if (hit && end) {
    const limit = p?.config.buffs.includes('aim') ? 440 : BASE_REFLECTION_EMPHASIS;
    const dx = end.x - hit.x, dy = end.y - hit.y;
    const length = Math.hypot(dx, dy);
    if (length > limit) track.points[2] = { x: hit.x + dx * limit / length, y: hit.y + dy * limit / length };
  }
  cache.set(aim, track);
  return track;
}
