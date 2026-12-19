import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { LAUNCH_Y, type EquipId } from '../src/game/types';

function setup(weapon: EquipId, totalBalls: number) {
  const e = new GameEngine();
  e.unlockProtocol();
  expect(e.startProtocol({levels: {}, buffs: [], weapon, seed: 5057})).toBe(true);
  e.selectStarterCore('fusion_core');
  e.bindRun('ammo');
  Object.assign(e, {totalBalls});
  return e;
}

function preview(e: GameEngine, angle: number) {
  e.updateAim(e.getSnapshot().launchX + 100 * Math.tan(angle * Math.PI / 180), LAUNCH_Y - 100);
  const before = e.saveCheckpoint();
  const random = vi.spyOn(Math, 'random');
  try {
    const s = e.getSnapshot();
    expect(e.getSnapshot()).toEqual(s);
    expect(random).not.toHaveBeenCalled();
    expect(e.saveCheckpoint()).toBe(before);
    return [s.mainVolley, s.mainVolleyConverted ?? 0];
  } finally {
    random.mockRestore();
  }
}

describe('Protocol converted main ammo (not flat damage)', () => {
  it.each([
    ['splat_nozzle', 14, 0], ['splat_nozzle', 18, 4],
    ['dual_squelcher', 18, 8], ['heavy_roller', 18, 1],
  ] as const)('%s, base %d reflects the adjusted volley', (weapon, total, extra) => {
    const e = setup(weapon, total);
    expect(preview(e, 0)).toEqual([14, extra]);
    expect(e.launchAim()).toBe(true);
    expect(e.getSnapshot().ballsPendingLaunch).toBe(14);
    expect(e.getSnapshot().mainVolleyConverted).toBeUndefined();
  });

  it('tracks both sides of the angle threshold on the same drag and clears on cancel', () => {
    const e = setup('splat_nozzle', 14);
    e.getSnapshot().protocol!.relics.push('斜角弹匣');
    for (const dir of [-1, 1]) {
      expect(preview(e, dir * 34.99)).toEqual([12, 0]);
      expect(preview(e, dir * 35.01)).toEqual([14, 3]);
    }
    e.cancelAim();
    expect(e.getSnapshot().mainVolley).toBe(12);
    expect(e.getSnapshot().mainVolleyConverted).toBeUndefined();
  });

  it('does not treat the stored total as the launch count after a remodel', () => {
    const e = setup('splat_nozzle', 18);
    Object.assign(e, {weaponRemodels: ['remodel_scatter_fan']});
    expect(preview(e, 0)).toEqual([14, 8]);
    Object.assign(e, {weaponRemodels: ['remodel_heavy_slug']});
    expect(preview(e, 0)).toEqual([12, 0]);
  });
});
