import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { PERK_DEFS } from '../src/game/perks';
import { COMBAT_RULESET } from '../src/game/ruleset';
import { SIX_WAVE_PRACTICE_RULES, SIX_WAVE_PRACTICE_SEED, SIX_WAVE_PRACTICE_WAVES } from '../src/game/sixWavePractice';
import {
  BOARD_WIDTH, CELL_SIZE, GRID_COLS, GRID_OFFSET_X, GRID_OFFSET_Y, GRID_ROWS, LAUNCH_Y,
  type GameEvent, type PerkId, type Tile,
} from '../src/game/types';

const INPUT_DROP = 200;
const COMPACT_SCALE = (568 - 44 - 46) / 640;
const angleTarget = (x: number, tilt: number) => ({
  x: x + Math.tan(tilt * Math.PI / 180) * INPUT_DROP,
  y: LAUNCH_Y - INPUT_DROP,
});

function trialBoard(wave: number, perks: readonly PerkId[] = [], originX = BOARD_WIDTH / 2) {
  const events: Array<{ frame: number; ev: GameEvent }> = [];
  let frame = 0;
  const e = new GameEngine(ev => events.push({ frame, ev }));
  expect(e.useCombatRuleset(COMBAT_RULESET)).toBe(true);
  e.startGame('roguelite', { crisisTier: 1, promptStarter: false });
  e.board.reset(SIX_WAVE_PRACTICE_SEED);
  const tiles: Tile[] = SIX_WAVE_PRACTICE_WAVES[wave - 1]!.tiles.map((spec, i) => ({
    id: i + 1, kind: spec.kind, col: spec.col, row: spec.row, hp: spec.hp, maxHp: spec.hp,
    widthCells: spec.widthCells ?? 1, heightCells: spec.heightCells ?? 1, value: spec.value ?? 0,
    ...(spec.shieldHp ? { shieldHp: spec.shieldHp, maxShieldHp: spec.shieldHp } : {}),
    hue: 180, hitFlash: 0, squash: 0, triggeredThisTurn: false,
  }));
  expect(e.board.restoreCheckpoint({ ...e.board.checkpoint(), tiles: [...tiles], wave, nextId: tiles.length + 1 })).toBe(true);
  Object.assign(e, { wave, launchX: originX });
  // The comparison uses the production skill-grant path, not simulated stat changes.
  for (const perk of perks) {
    Object.assign(e, { phase: 'PERK_SELECT', perkChoices: [PERK_DEFS[perk]] });
    e.selectPerk(perk);
  }
  const launch = (tilt: number) => {
    const input = angleTarget(originX, tilt);
    e.updateAim(input.x, input.y);
    expect(e.launchAim()).toBe(true);
  };
  const run = (until?: () => boolean) => {
    // The frozen legacy-mode API still draws Math.random; hold it fixed for paired fixtures.
    const random = Math.random;
    let rng = SIX_WAVE_PRACTICE_SEED ^ wave;
    Math.random = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 2 ** 32; };
    try {
      for (frame = 1; frame <= 720 && e.getSnapshot().phase === 'FIRING'; frame++) {
        e.update(1 / 60);
        if (until?.()) break;
      }
    } finally { Math.random = random; }
    expect(frame).toBeLessThanOrEqual(720);
  };
  return { e, tiles, events, launch, run };
}

const tileX = (t: Tile) => GRID_OFFSET_X + (t.col + t.widthCells / 2) * CELL_SIZE;
const tileY = (t: Tile) => GRID_OFFSET_Y + (t.row + t.heightCells / 2) * CELL_SIZE;
function eventAt(event: GameEvent, tile: Tile): boolean {
  return 'x' in event && 'y' in event && event.x === tileX(tile) && event.y === tileY(tile);
}

describe('six-wave practice authorship and real-ball contrasts', () => {
  it('contains exactly six valid boards, one ordinary 2×2 target, and only two two-card decisions', () => {
    expect(SIX_WAVE_PRACTICE_WAVES).toHaveLength(6);
    expect(Object.keys(SIX_WAVE_PRACTICE_RULES)).toEqual(['2', '4']);
    expect(SIX_WAVE_PRACTICE_WAVES.flatMap(w => w.tiles.filter(t => t.target))).toHaveLength(1);
    expect(SIX_WAVE_PRACTICE_WAVES[5]?.tiles[0]).toMatchObject({ target: true, kind: 'square', widthCells: 2, heightCells: 2 });
    expect(SIX_WAVE_PRACTICE_WAVES.map(w => Boolean(w.boss))).toEqual([false,false,false,false,false,true]);
    for (const w of SIX_WAVE_PRACTICE_WAVES) {
      expect(w.goal.length).toBeLessThanOrEqual(17);
      const occupied = new Set<string>();
      for (const t of w.tiles) {
        expect(t.hp).toBeGreaterThan(0);
        expect(t.col).toBeGreaterThanOrEqual(0);
        expect(t.row).toBeGreaterThanOrEqual(0);
        const right = t.col + (t.widthCells ?? 1);
        const bottom = t.row + (t.heightCells ?? 1);
        expect(right).toBeLessThanOrEqual(GRID_COLS);
        expect(bottom).toBeLessThanOrEqual(GRID_ROWS - 1);
        for (let x = t.col; x < right; x++) for (let y = t.row; y < bottom; y++) {
          expect(occupied.has(x + ':' + y)).toBe(false);
          occupied.add(x + ':' + y);
        }
      }
    }
    for (const choices of Object.values(SIX_WAVE_PRACTICE_RULES)) {
      expect(choices).toHaveLength(2);
      for (const choice of choices) {
        expect(PERK_DEFS[choice.perkId]).toBeDefined();
        expect(choice.description.length).toBeLessThanOrEqual(22);
      }
    }
  });

  it('W2 is the only resource choice: keep both active perks, and make the reward visible on each card', () => {
    expect(SIX_WAVE_PRACTICE_WAVES[1]?.goal).toBe('直打前排，也可以借墙拿球');
    const [hold, breach] = SIX_WAVE_PRACTICE_RULES[2];
    expect(hold).toMatchObject({ id: 'hold-line', perkId: 'emp_breaker', reward: 'shield' });
    expect(hold?.description).toContain('护盾与上限+1');
    expect(hold?.description).toContain('破盾重击');
    expect(breach).toMatchObject({ id: 'breach', perkId: 'phase_pierce', reward: 'ball' });
    expect(breach?.description).toContain('本局球数+1');
    expect(breach?.description).toContain('再穿一层');
    expect(SIX_WAVE_PRACTICE_RULES[4].every(choice => choice.reward === undefined)).toBe(true);
  });

  it('W1 ordinary first shot shatters the wide front brick across a centered window', () => {
    for (const tilt of [-6, -3, 0, 3, 6]) {
      const t = trialBoard(1);
      t.launch(tilt);
      t.run(() => t.events.some(({ev}) => ev.type === 'brick_destroy'));
      expect(t.events.some(({ev}) => ev.type === 'brick_destroy' && eventAt(ev, t.tiles[0]!))).toBe(true);
    }
  });

  it('W2 teaches two wide useful shots without requiring them to be mutually exclusive', () => {
    const measured: Record<'hold' | 'bank', number[]> = {hold:[], bank:[]};
    const defined: Record<'hold' | 'bank', [number,number]> = {hold:[24,38], bank:[-48,-30]};
    for (const route of ['hold','bank'] as const) {
      const [lo, hi] = defined[route];
      for (let tenth = lo * 10; tenth <= hi * 10; tenth += 5) {
        const tilt = tenth / 10;
        const t = trialBoard(2);
        const initial = t.e.getSnapshot();
        const aim = angleTarget(initial.launchX, tilt);
        if (aim.x < 0 || aim.x > BOARD_WIDTH) continue;
        t.e.updateAim(aim.x, aim.y);
        if (route === 'bank' && t.e.aimPreview.tracks?.[0]?.first?.kind !== 'left_wall') continue;
        t.launch(tilt);
        t.run();
        const after = t.e.getSnapshot();
        const tookBall = t.events.some(({ev}) => ev.type === 'pickup_ball');
        const killedFront = t.events.some(({ev}) => ev.type === 'brick_destroy' && eventAt(ev, t.tiles[0]!));
        if (route === 'hold' ? killedFront && !tookBall && after.coreShield === initial.coreShield
                           : tookBall && !killedFront && after.coreShield === initial.coreShield - 1 &&
                             after.coreHealth === initial.coreHealth && after.totalBalls === initial.totalBalls + 1) {
          measured[route].push(tilt);
        }
      }
    }
    for (const group of Object.values(measured)) {
      const longest = group.reduce<number[][]>((runs, n) => {
        const run = runs[runs.length - 1];
        if (run && n - run[run.length - 1]! === 0.5) run.push(n);
        else runs.push([n]);
        return runs;
      }, []).sort((a,b) => b.length - a.length)[0] ?? [];
      expect(longest.length, JSON.stringify(measured)).toBeGreaterThan(2);
      const cssWidth = (angleTarget(200, longest.at(-1)!).x - angleTarget(200, longest[0]!).x) * COMPACT_SCALE;
      expect(cssWidth, JSON.stringify(measured)).toBeGreaterThanOrEqual(12);
    }
  });

  it('W3 same right line: hold-line breaks both shields on the first hit and damages the body; other or no card does not', () => {
    for (const perk of [undefined, 'phase_pierce', 'emp_breaker'] as const) {
      const t = trialBoard(3, perk ? [perk] : []);
      const threat = t.tiles[0]!;
      const matches = ({ ev }: { ev: GameEvent }) => ev.type === 'shield_break' && eventAt(ev, threat);
      t.launch(31);
      t.run(() => t.events.some(matches));
      const first = t.events.find(matches);
      expect(first?.ev).toMatchObject({ type: 'shield_break', fullBreak: perk === 'emp_breaker' });
      expect(threat.shieldHp).toBe(perk === 'emp_breaker' ? 0 : 1);
      expect(threat.hp).toBe(perk === 'emp_breaker' ? 2 : 3);
    }
  });

  it('W3 same left bank: breach keeps the same lead going through the weak gate instead of reflecting', () => {
    for (const perk of [undefined, 'emp_breaker', 'phase_pierce'] as const) {
      const t = trialBoard(3, perk ? [perk] : []);
      const gate = t.tiles[1]!;
      const breaksGate = ({ev}: {ev:GameEvent}) => ev.type === 'brick_destroy' && eventAt(ev, gate);
      t.launch(-35);
      t.run(() => t.events.some(breaksGate));
      const lead = t.e.balls[0]!;
      expect(t.events.some(breaksGate)).toBe(true);
      expect(lead.wallBounced).toBe(true);
      // This contact is on the gate's underside. Only the pierced ball still moves upward.
      expect(Math.sign(lead.vy)).toBe(perk === 'phase_pierce' ? -1 : 1);
      expect(lead.pierceLeft).toBe(0);
    }
  });

  it('W5 same right attack: only splash damages the neighboring target during the first anchor break', () => {
    for (const perk of [undefined, 'twin_volley', 'shatter_shrapnel'] as const) {
      const t = trialBoard(5, perk ? [perk] : []);
      const anchor = t.tiles[0]!;
      const neighbor = t.tiles[1]!;
      const breaksAnchor = ({ev}:{ev:GameEvent}) => ev.type === 'brick_destroy' && eventAt(ev, anchor);
      t.launch(25);
      t.run(() => t.events.some(breaksAnchor));
      const frame = t.events.find(breaksAnchor)?.frame;
      expect(frame).toBeDefined();
      const hitNeighbor = t.events.some(entry => entry.frame === frame && entry.ev.type === 'brick_hit' && eventAt(entry.ev, neighbor));
      expect(hitNeighbor).toBe(perk === 'shatter_shrapnel');
      expect(neighbor.hp).toBe(perk === 'shatter_shrapnel' ? 1 : 2);
    }
  });

  it('W5 same left bank: split really sends a secondary angle to the otherwise untouched rear target', () => {
    for (const perk of [undefined, 'shatter_shrapnel', 'twin_volley'] as const) {
      const t = trialBoard(5, perk ? [perk] : []);
      const second = { ...t.tiles[3]! };
      t.launch(-40);
      t.run();
      const hitSecondary = t.events.some(({ev}) => ev.type === 'brick_hit' && eventAt(ev, second));
      expect(hitSecondary).toBe(perk === 'twin_volley');
    }
  });

  it('W6 front guard really intercepts a center shot; left bank reaches the ordinary target', () => {
    const holding = trialBoard(6, ['emp_breaker']);
    const direct = angleTarget(200,-6.4);
    holding.e.updateAim(direct.x,direct.y);
    expect(holding.e.aimPreview.tracks?.[0]?.first?.tileId).toBe(holding.tiles[1]?.id);
    holding.launch(-6.4);
    holding.run(() => holding.events.some(({ev}) => ev.type === 'shield_break'));
    expect(holding.events.some(({ev}) => ev.type === 'shield_break' && eventAt(ev,holding.tiles[1]!))).toBe(true);
    expect(holding.tiles[0]?.hp).toBe(14);

    const banking = trialBoard(6, ['phase_pierce','twin_volley']);
    const approach = angleTarget(200,-40);
    banking.e.updateAim(approach.x,approach.y);
    expect(banking.e.aimPreview.tracks?.[0]?.first?.kind).toBe('left_wall');
    banking.launch(-40);
    banking.run(() => banking.events.some(({ev})=>ev.type === 'brick_hit' && eventAt(ev,banking.tiles[0]!)));
    expect(banking.events.some(({ev})=>ev.type === 'brick_hit' && eventAt(ev,banking.tiles[0]!))).toBe(true);
  });
});
