import { GameEngine } from '../src/game/engine';
import { createDefaultMetaState, EQUIP_LIST, HERO_LIST } from '../src/game/meta';
import { CONTRACTS, PRESETS, protocolEnemies, protocolHeat, type ProtocolConfig } from '../src/game/protocol';
import { recommendPerk, recommendRemodel } from '../src/game/recommend';
import { isSolidTile } from '../src/game/board';
import { CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, type BossEventId, type EquipId, type GameEvent, type HeroId, type StarterCoreId } from '../src/game/types';

const CORES: StarterCoreId[] = ['thunder_core', 'phantom_core', 'fusion_core'];

interface RunTelemetry {
  victory: boolean;
  finalWave: number;
  turns: number;
  totalDamageTaken: number;
  damageBySource: Record<string, number>;
  normalWavesPlayed: number;
  normalWavesFullCleared: number;
  bossTurns: Record<number, number>;
  waveSpawnEhp: Record<number, number>;
  waveDealtDmg: Record<number, number>;
  waveMaxRowAfter: Record<number, number>;
  enemySealsSpawned: number;
  enemySealsTriggered: number;
  friendlySealsSpawned: number;
  friendlySealsTriggered: number;
}

function simulateRun(opts: {
  isProtocol: boolean;
  crisisTier?: number;
  metaLv3?: boolean;
  protocolConfig?: ProtocolConfig;
  core: StarterCoreId;
  seed: number;
  hero?: HeroId;
  weapon?: EquipId;
}): RunTelemetry {
  let waveHitDmg = 0;
  const damageBySource: Record<string, number> = {
    breach_normal: 0,
    breach_elite: 0,
    boss_enrage: 0,
    boss_breach: 0,
    trap: 0,
    feedback_oath: 0,
  };
  let totalDamageTaken = 0;

  const onEvent = (ev: GameEvent) => {
    if (ev.type === 'brick_hit' || ev.type === 'burn_tick') {
      waveHitDmg += ev.damage;
    } else if (ev.type === 'core_damage') {
      totalDamageTaken += ev.amount;
      const src = ev.source || '';
      if (src.includes('首领狂暴')) damageBySource.boss_enrage += ev.amount;
      else if (src.includes('首领撞击')) damageBySource.boss_breach += ev.amount;
      else if (src.includes('精英突破') || src.includes('狂怒')) damageBySource.breach_elite += ev.amount;
      else if (src.includes('普通突破')) damageBySource.breach_normal += ev.amount;
      else if (src.includes('超载反噬') || src.includes('失约')) damageBySource.feedback_oath += ev.amount;
      else if (src.trim().length > 0) damageBySource.trap += ev.amount;
      else damageBySource.breach_normal += ev.amount;
    }
  };

  const e = new GameEngine(onEvent);
  e.unlockProtocol();

  if (!opts.isProtocol) {
    const meta = createDefaultMetaState();
    const h = opts.hero ?? 'inkling_ace';
    const w = opts.weapon ?? 'splat_nozzle';
    meta.selectedHero = h;
    meta.equippedWeapon = w;
    if (opts.metaLv3) {
      meta.heroLevels[h] = 3;
      meta.equipLevels[w] = 3;
      meta.equipLevels.ink_tank_plus = 3;
    }
    e.restoreProgress(meta);
    e.setUnlockedTier(5);
    // Deterministic Math.random wrapper for Crisis
    let rngState = opts.seed >>> 0;
    const origRandom = Math.random;
    Math.random = () => {
      rngState = (Math.imul(1664525, rngState) + 1013904223) >>> 0;
      return rngState / 4294967296;
    };
    try {
      // Both startGame and selectStarterCore reset the layout. Seed both in the bot only.
      const reset = e.board.reset.bind(e.board);
      e.board.reset = (seed = opts.seed) => reset(seed);
      e.startGame('roguelite', { crisisTier: opts.crisisTier ?? 1, promptStarter: true });
      e.selectStarterCore(opts.core);
      return driveEngine(e, () => { const v = waveHitDmg; waveHitDmg = 0; return v; }, () => totalDamageTaken, damageBySource);
    } finally {
      Math.random = origRandom;
    }
  } else {
    const cfg: ProtocolConfig = {
      ...opts.protocolConfig!,
      levels: { ...(opts.protocolConfig?.levels ?? {}) },
      buffs: [...(opts.protocolConfig?.buffs ?? [])],
      seed: opts.seed,
      hero: opts.hero ?? opts.protocolConfig?.hero ?? 'inkling_ace',
      weapon: opts.weapon ?? opts.protocolConfig?.weapon ?? 'splat_nozzle',
    };
    if (!e.startProtocol(cfg)) throw new Error('Rejected audit config ' + JSON.stringify(cfg));
    e.selectStarterCore(opts.core);
    return driveEngine(e, () => { const v = waveHitDmg; waveHitDmg = 0; return v; }, () => totalDamageTaken, damageBySource);
  }
}

function driveEngine(
  e: GameEngine,
  popWaveDmg: () => number,
  getTotalDmgTaken: () => number,
  damageBySource: Record<string, number>,
): RunTelemetry {
  const bossTurns: Record<number, number> = {};
  const waveSpawnEhp: Record<number, number> = {};
  const waveDealtDmg: Record<number, number> = {};
  const waveMaxRowAfter: Record<number, number> = {};
  let normalWavesPlayed = 0;
  let normalWavesFullCleared = 0;
  let enemySealsSpawned = 0;
  let enemySealsTriggered = 0;
  let friendlySealsSpawned = 0;
  let friendlySealsTriggered = 0;
  let turns = 0;
  const recordedWaveSpawn = new Set<number>();

  for (let step = 0; step < 160; step++) {
    const s = e.getSnapshot();
    if (s.phase === 'GAME_OVER' || s.phase === 'VICTORY_PROMPT') {
      if (s.phase === 'VICTORY_PROMPT') e.settleVictory();
      break;
    }
    if (s.phase === 'PERK_SELECT') {
      e.selectPerk(recommendPerk(s)?.id ?? s.perkChoices[0]!.id);
      continue;
    }
    if (s.phase === 'REMODEL_SELECT') {
      e.selectWeaponRemodel(recommendRemodel(s)?.id ?? s.remodelChoices[0]!.id);
      continue;
    }
    if (s.phase === 'EVENT_SELECT') {
      const order: BossEventId[] = ['core_expand', 'circuit_overclock', 'forge_anvil', 'nano_repair'];
      const pick = order.find(id => s.eventChoices.some(c => c.id === id)) ?? s.eventChoices[0]!.id;
      e.selectBossEvent(pick);
      continue;
    }
    if (s.phase === 'PROTOCOL_SELECT') {
      const choices = s.protocol!.choices;
      const order = [
        'forge', 'supply', 'market', 'elite',
        'buy:relic', 'buy:life', 'buy:perk', 'buy:shield', 'buy:refresh',
        'take:time', 'take:bomb', 'take:lava', 'take:ward', 'take:hole', 'take:prism',
        'relic:反向工程', 'relic:精准主义', 'relic:折射法则', 'relic:时间锚点', 'relic:超导回路',
      ];
      const pick = order.find(id => choices.some(c => c.id === id && id !== 'oath'))
        ?? choices.find(c => c.id !== 'oath')?.id
        ?? choices[0]!.id;
      e.chooseProtocol(pick);
      continue;
    }
    if (s.phase === 'AIMING') {
      const w = s.wave;
      const isBoss = w % 5 === 0;
      if (!recordedWaveSpawn.has(w)) {
        recordedWaveSpawn.add(w);
        let ehp = 0;
        for (const t of e.board.tiles) {
          if (isSolidTile(t.kind) && t.kind !== 'bomb' && t.hp > 0) {
            ehp += t.hp + (t.shieldHp ?? 0) * Math.max(8, Math.round(t.maxHp * 0.12));
          }
        }
        waveSpawnEhp[w] = ehp;
      }

      const preNodes = s.protocol ? s.protocol.nodes.map(n => ({ ...n })) : [];
      for (const n of preNodes) {
        if (n.friendly) friendlySealsSpawned++;
        else enemySealsSpawned++;
      }

      if (s.overdriveReady) e.activateOverdrive();
      const boss = e.board.getBossTile();
      const urgentSealTile = s.protocol
        ? e.board.tiles.find(t =>
            t.hp > 0 &&
            s.protocol!.nodes.some(n => !n.friendly && !n.broken && n.tileId === t.id && ['bomb', 'lava', 'gate', 'hole', 'time'].includes(n.id)),
          )
        : undefined;
      const target =
        urgentSealTile ??
        boss ??
        e.board.tiles
          .filter(t => isSolidTile(t.kind) && t.kind !== 'bomb' && t.hp > 0)
          .sort((a, b) => b.row - a.row || b.hp - a.hp)[0] ??
        e.board.tiles[0];

      let x = target ? GRID_OFFSET_X + (target.col + target.widthCells * 0.5) * CELL_SIZE : 200;
      const y = target ? GRID_OFFSET_Y + (target.row + target.heightCells * 0.5) * CELL_SIZE : 160;
      const needBank =
        (boss && s.wave === 5 && (!s.protocol || s.protocol.bossTurn % 2 === 0)) ||
        Boolean(s.protocol && ((s.protocol.config.levels.magnet || 0) >= 2 || (target && s.protocol.armor.includes(target.id))));
      if (needBank) {
        const wallLock = s.protocol?.wall ?? 0;
        x = wallLock < 0 ? 386 : wallLock > 0 ? 14 : (x < 200 ? 14 : 386);
      }
      e.updateAim(x, y);
      if (!e.launchAim()) {
        e.updateAim(e.getSnapshot().launchX, 90);
        if (!e.launchAim()) throw new Error('Audit bot could not launch on wave ' + w);
      }
      turns++;
      if (isBoss) bossTurns[w] = (bossTurns[w] ?? 0) + 1;
      else normalWavesPlayed++;

      for (let i = 0; i < 1400; i++) {
        e.update(1 / 40);
        const frame = e.getSnapshot();
        if (frame.phase !== 'FIRING') break;
        if (frame.overdriveReady && (isBoss || frame.wave >= 10)) e.activateOverdrive();
      }
      if (e.getSnapshot().phase === 'FIRING') e.recallBalls();

      const dealt = popWaveDmg();
      waveDealtDmg[w] = (waveDealtDmg[w] ?? 0) + dealt;

      // Check post-turn survivors & seals
      const aliveEnemies = protocolEnemies(e.board.tiles);
      // Note: if wave advanced immediately, newly spawned wave tiles are at row 1..2,
      // while survivors from previous turn were pushed down to row >= 2 (actually row >= 2..9).
      // Wait: if phase went to PERK_SELECT / REMODEL_SELECT / AIMING (next wave), new wave already spawned unless PROTOCOL_SELECT!
      // In Protocol, on waves 1,7,11,13 it pauses at PROTOCOL_SELECT BEFORE spawning next wave!
      // For exact survivor tracking on ALL waves, we check tiles with row >= 3 (since new wave spawns at row 1..2, except wave 1 at 1..3).
      const survivors = aliveEnemies.filter(t => t.row >= (e.getSnapshot().wave > w ? 3 : 2));
      if (!isBoss && survivors.length === 0) {
        normalWavesFullCleared++;
      }
      const maxRow = survivors.reduce((m, t) => Math.max(m, t.row), 0);
      waveMaxRowAfter[w] = Math.max(waveMaxRowAfter[w] ?? 0, maxRow);

      for (const n of preNodes) {
        const stillAlive = e.board.tiles.some(t => t.id === n.tileId && t.hp > 0);
        if (!n.friendly && stillAlive) enemySealsTriggered++;
        if (n.friendly && !stillAlive) friendlySealsTriggered++;
      }
    }
  }

  const end = e.getSnapshot();
  if (!turns || !['VICTORY_PROMPT', 'GAME_OVER'].includes(end.phase)) {
    throw new Error('Incomplete simulation at wave ' + end.wave + ' (' + end.phase + '), seed ' + end.protocol?.seed);
  }
  return {
    victory: end.victoryAchieved,
    finalWave: end.wave,
    turns,
    totalDamageTaken: getTotalDmgTaken(),
    damageBySource,
    normalWavesPlayed,
    normalWavesFullCleared,
    bossTurns,
    waveSpawnEhp,
    waveDealtDmg,
    waveMaxRowAfter,
    enemySealsSpawned,
    enemySealsTriggered,
    friendlySealsSpawned,
    friendlySealsTriggered,
  };
}

function summarizeBatch(label: string, runs: RunTelemetry[]) {
  const n = runs.length;
  if (!n) throw new Error('No runs for ' + label);
  const wins = runs.filter(r => r.victory).length;
  const avgWave = runs.reduce((s, r) => s + r.finalWave, 0) / n;
  const avgTurns = runs.reduce((s, r) => s + r.turns, 0) / n;
  const avgDmg = runs.reduce((s, r) => s + r.totalDamageTaken, 0) / n;
  const totNorm = runs.reduce((s, r) => s + r.normalWavesPlayed, 0);
  const totClr = runs.reduce((s, r) => s + r.normalWavesFullCleared, 0);
  const avgBoss5 = avgOf(runs.map(r => r.bossTurns[5]).filter(Boolean) as number[]);
  const avgBoss10 = avgOf(runs.map(r => r.bossTurns[10]).filter(Boolean) as number[]);
  const avgBoss15 = avgOf(runs.map(r => r.bossTurns[15]).filter(Boolean) as number[]);
  const eSpawn = runs.reduce((s, r) => s + r.enemySealsSpawned, 0);
  const eTrig = runs.reduce((s, r) => s + r.enemySealsTriggered, 0);
  const fSpawn = runs.reduce((s, r) => s + r.friendlySealsSpawned, 0);
  const fTrig = runs.reduce((s, r) => s + r.friendlySealsTriggered, 0);

  const srcTotals: Record<string, number> = {};
  for (const r of runs) {
    for (const [k, v] of Object.entries(r.damageBySource)) {
      srcTotals[k] = (srcTotals[k] ?? 0) + v / n;
    }
  }

  return {
    label, runs: n, wins,
    winRate: +(wins / n * 100).toFixed(1),
    avgWave: +avgWave.toFixed(1),
    avgTurns: +avgTurns.toFixed(1),
    avgDmgTaken: +avgDmg.toFixed(2),
    oneShotClearPct: totNorm > 0 ? +(totClr / totNorm * 100).toFixed(1) : 0,
    bossTurns: { w5: +avgBoss5.toFixed(2), w10: +avgBoss10.toFixed(2), w15: +avgBoss15.toFixed(2) },
    enemySealFirePct: eSpawn > 0 ? +(eTrig / eSpawn * 100).toFixed(1) : 0,
    friendlySealClaimPct: fSpawn > 0 ? +(fTrig / fSpawn * 100).toFixed(1) : 0,
    dmgSources: Object.fromEntries(Object.entries(srcTotals).map(([k, v]) => [k, +v.toFixed(2)])),
  };
}

function avgOf(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

const firstSeed = Number(process.env.AUDIT_SEED ?? 101);
const seedCount = Number(process.env.AUDIT_SEED_COUNT ?? 30);
const stride = 37;
if (!Number.isInteger(seedCount) || seedCount < 1 || seedCount > 30 ||
    !Number.isInteger(firstSeed) || firstSeed < 0 || firstSeed + stride * (seedCount - 1) > 0xffffffff) {
  throw new Error('Expected AUDIT_SEED_COUNT 1..30 and unsigned 32-bit seeds');
}
const seeds = Array.from({ length: seedCount }, (_, i) => firstSeed + i * stride);
const sample = { seeds, cores: CORES, timestep: 1 / 40, strategy: 'audit-bot-v1' };

// Compare the same seeds and cores across every tier and every preset.
const ladderResults = [];
for (const tier of [1, 2, 3, 4, 5]) {
  const runs = seeds.flatMap(seed => CORES.map(core => simulateRun({ isProtocol: false, crisisTier: tier, metaLv3: false, core, seed })));
  ladderResults.push(summarizeBatch(`Crisis_${tier}_Lv1`, runs));
}
{
  const runs = seeds.flatMap(seed => CORES.map(core => simulateRun({ isProtocol: false, crisisTier: 5, metaLv3: true, core, seed })));
  ladderResults.push(summarizeBatch(`Crisis_5_Lv3`, runs));
}

const protoConfigs: Array<[string, ProtocolConfig]> = PRESETS.map(({name, config}, i) => [
  'Proto_' + protocolHeat(config) + (i === 0 ? '_Buffed' : '') + '(' + name + ')', config,
]);
protoConfigs.splice(1, 0, ['Proto_0_Naked(裸0热)', { levels: {}, buffs: [] }]);

const protoRunsCache: Record<string, RunTelemetry[]> = {};
for (const [name, cfg] of protoConfigs) {
  const runs = seeds.flatMap(seed => CORES.map(core => simulateRun({ isProtocol: true, protocolConfig: cfg, core, seed })));
  protoRunsCache[name] = runs;
  ladderResults.push(summarizeBatch(`${name}[${protocolHeat(cfg)}H]`, runs));
}

if (process.env.LADDER_ONLY === '1') {
  console.log(JSON.stringify({ sample, ladderResults }, null, 2));
  process.exit(0);
}

// 2. Wave-by-wave curve on Proto_16(炼狱)
const preset16 = protoConfigs.find(([, cfg]) => protocolHeat(cfg) === 16);
if (!preset16) throw new Error('The 16-heat audit baseline is missing');
const p16Runs = protoRunsCache[preset16[0]]!;
const waveCurve = [];
for (let w = 1; w <= 15; w++) {
  const ehps = p16Runs.map(r => r.waveSpawnEhp[w]).filter((v): v is number => v !== undefined);
  const dmgs = p16Runs.map(r => r.waveDealtDmg[w]).filter((v): v is number => v !== undefined);
  const rows = p16Runs.map(r => r.waveMaxRowAfter[w]).filter((v): v is number => v !== undefined);
  waveCurve.push({
    wave: w,
    avgBoardEhp: Math.round(avgOf(ehps)),
    avgTurnDmgDealt: Math.round(avgOf(dmgs)),
    overkillRatio: ehps.length ? +(avgOf(dmgs) / Math.max(1, avgOf(ehps))).toFixed(2) : 0,
    avgSurvivorMaxRow: +avgOf(rows).toFixed(2),
  });
}

// 3. Individual Contract Marginal Impact (from Naked 0-Heat baseline, 20 seeds x 3 cores = 60 runs)
const comparisonSeeds = seeds.slice(0, 20);
const base0Runs = comparisonSeeds.flatMap(seed => CORES.map(core => simulateRun({ isProtocol: true, protocolConfig: { levels: {}, buffs: [] }, core, seed })));
const base0Summary = summarizeBatch('Base0', base0Runs);

const contractAudits = [];
for (const c of CONTRACTS) {
  const maxLv = c.heat.length;
  const maxHeat = c.heat[maxLv - 1]!;
  const cfg: ProtocolConfig = { levels: { [c.id]: maxLv }, buffs: [] };
  const runs = comparisonSeeds.flatMap(seed => CORES.map(core => simulateRun({ isProtocol: true, protocolConfig: cfg, core, seed })));
  const sum = summarizeBatch(c.name, runs);
  const dWin = +(sum.winRate - base0Summary.winRate).toFixed(1);
  const dDmg = +(sum.avgDmgTaken - base0Summary.avgDmgTaken).toFixed(2);
  contractAudits.push({
    id: c.id,
    name: c.name,
    maxLv,
    heat: maxHeat,
    winRate: sum.winRate,
    dWin,
    dWinPerHeat: +(dWin / maxHeat).toFixed(2),
    avgDmgTaken: sum.avgDmgTaken,
    dDmg,
    dDmgPerHeat: +(dDmg / maxHeat).toFixed(3),
  });
}

// 4. Core / Hero / Weapon dispersion at 16 Heat (20 seeds)
const coreAudit = CORES.map(core => {
  const runs = comparisonSeeds.map(seed => simulateRun({ isProtocol: true, protocolConfig: preset16[1], core, seed }));
  const s = summarizeBatch(core, runs);
  return { core, winRate: s.winRate, avgDmgTaken: s.avgDmgTaken, avgTurns: s.avgTurns, boss15Turns: s.bossTurns.w15 };
});

const heroAudit = HERO_LIST.map(h => {
  const runs = comparisonSeeds.slice(0, 12).flatMap(seed => CORES.map(core =>
    simulateRun({ isProtocol: true, protocolConfig: preset16[1], core, seed, hero: h.id }),
  ));
  const s = summarizeBatch(h.name, runs);
  return { id: h.id, name: h.name, winRate: s.winRate, avgDmgTaken: s.avgDmgTaken };
});

const weapons = EQUIP_LIST.filter(eq => eq.slot === 'weapon');
const weaponAudit = weapons.map(w => {
  const runs = comparisonSeeds.slice(0, 12).flatMap(seed => CORES.map(core =>
    simulateRun({ isProtocol: true, protocolConfig: preset16[1], core, seed, weapon: w.id }),
  ));
  const s = summarizeBatch(w.name, runs);
  return { id: w.id, name: w.name, winRate: s.winRate, avgDmgTaken: s.avgDmgTaken };
});

console.log(JSON.stringify({
  sample: { ...sample, comparisonSeeds, equipmentSeeds: comparisonSeeds.slice(0, 12) },
  ladderResults,
  waveCurve,
  base0Summary,
  contractAudits,
  coreAudit,
  heroAudit,
  weaponAudit,
}, null, 2));
