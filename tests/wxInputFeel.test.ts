import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, LAUNCH_Y, type Tile } from '../src/game/types';
import { AimTouch } from '../src/minigame/wxInputFeel';
import { BoardInspector } from '../src/minigame/wxInspect';

const finger = (clientX: number, clientY = 600, identifier = 0) => ({ identifier, clientX, clientY });
const point = (x: number, y = 516) => ({ x, y });

describe('mini-game shot control', () => {
  it('keeps exactly the last drag sample on lift wobble, including subpixel adjustments', () => {
    const input = new AimTouch();
    expect(input.begin(finger(100), point(200))).toBe(true);
    const fine = point(200.25, 516.125);
    expect(input.move(finger(100.2, 600.1), fine)).toEqual(fine);
    expect(input.release(finger(105, 601), point(205, 517))).toEqual(fine);
    expect(input.active).toBe(false);
    expect(input.release(finger(105), point(205))).toBeNull();
  });

  it('uses the endpoint for an intentional swipe delivered without the last move event', () => {
    const input = new AimTouch();
    input.begin(finger(100), point(100));
    expect(input.release(finger(120), point(120))).toEqual(point(120));
  });

  it('rejects the letterbox and gaps but lets a drag start on the launcher', () => {
    const input = new AimTouch();
    for (const p of [point(20, -1), point(-1), point(401), point(150, 641), point(NaN)]) {
      expect(input.begin(finger(0), p)).toBe(false);
    }
    expect(input.begin(finger(175), point(200, LAUNCH_Y))).toBe(true);
    expect(input.point).toBeNull();
    expect(input.move(finger(180), point(220, LAUNCH_Y - 11))).toEqual(point(220, LAUNCH_Y - 11));
    expect(input.release(finger(179), point(220, LAUNCH_Y - 10))).toBeNull();
  });

  it('does not re-arm on a tiny drift back from the cancellation area or after interruption', () => {
    const input = new AimTouch();
    input.begin(finger(200), point(200));
    input.move(finger(201, 636), point(201, LAUNCH_Y - 9));
    expect(input.release(finger(201, 634), point(201, LAUNCH_Y - 11))).toBeNull();
    input.begin(finger(200), point(200));
    input.cancel();
    expect(input.release(finger(200), point(200))).toBeNull();
  });

  it('never hands a held aim to another finger', () => {
    const input = new AimTouch();
    input.begin(finger(200), point(200));
    expect(input.begin(finger(100, 500, 1), point(100))).toBe(false);
    expect(input.release(finger(100, 500, 1), point(100))).toBeNull();
    expect(input.id).toBe(0);
    expect(input.release(finger(200), point(200))).toEqual(point(200));
  });

  it('reserves stationary holds for inspection without erasing the tile under the card', () => {
    const engine = new GameEngine();
    engine.startGame('zen');
    const tile: Tile = { id: 7, kind: 'square', col: 2, row: 2, widthCells: 1, heightCells: 1,
      hp: 9, maxHp: 9, value: 0, hue: 190, hitFlash: 0, squash: 0, triggeredThisTurn: false };
    const x = GRID_OFFSET_X + 2.5 * CELL_SIZE, y = GRID_OFFSET_Y + 2.5 * CELL_SIZE;
    const inspector = new BoardInspector();
    const begin = () => inspector.beginPress(0, 120, 180, x, y, [tile], engine.getSnapshot(), 100);
    begin();
    inspector.onMove(0, 128, 180);
    expect(inspector.tick(500)).toBe(false);
    expect(inspector.endPress(0)).toBe(false);
    begin();
    inspector.onMove(0, 124, 183);
    expect(inspector.tick(399)).toBe(false);
    expect(inspector.tick(400)).toBe(true);
    expect(inspector.endPress(0)).toBe(true);
    const clearRect = vi.fn(), fillRect = vi.fn();
    const ctx = new Proxy({ clearRect, fillRect }, {
      get: (target, key) => Reflect.get(target, key) ?? (() => {}),
    }) as unknown as CanvasRenderingContext2D;
    inspector.draw(ctx, () => {});
    expect(clearRect).not.toHaveBeenCalled();
    for (const [left, top, w, h] of fillRect.mock.calls) {
      expect(x > left && x < left + w && y > top && y < top + h).toBe(false);
    }
  });
});
