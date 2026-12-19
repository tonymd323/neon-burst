import { WX_TRIAL } from '../buildFlags';
import type { EquipId, HeroId, MetaBonuses, Tile } from './types';
import { protocolRoll, sampleProtocol } from './protocolRandom';
import { SIEGE_EDITION, validSiegePlan, type SiegePlan } from './protocolSiege';
import { computeMetaBonuses, createDefaultMetaState, EQUIP_DEFS, HERO_DEFS } from './meta';

export { WX_TRIAL };

export interface ProtocolConfig {
  levels: Record<string, number>;
  buffs: string[];
  seed?: number;
  practice?: boolean;
  edition?: typeof SIEGE_EDITION;
  hero?: HeroId;
  weapon?: EquipId;
}

export interface ProtocolChoice {
  id: string;
  name: string;
  desc: string;
  tag: string;
}

export interface ProtocolNode {
  id: string;
  col: number;
  row: number;
  friendly: boolean;
  broken: boolean;
  tileId: number;
  revenge?: boolean;
}

export interface ProtocolTurn {
  wave: number;
  turn: number;
  kills: number;
  casts: number;
  seals: number;
  totalSeals: number;
  sources: string[];
  shield: number;
  health: number;
  rescued: boolean;
  oath?: string;
}

export interface ProtocolState {
  config: ProtocolConfig;
  bonuses: MetaBonuses;
  heat: number;
  seed: number;
  rng: number;
  turns: number;
  embers: number;
  deck: string[];
  owned: string[];
  inherited: string[];
  active: string[];
  relics: string[];
  title: string;
  hint: string;
  choices: ProtocolChoice[];
  nodes: ProtocolNode[];
  route: string;
  oathResult?: {wave:number; text:string; success:boolean};
  oathsWon?: number[];
  history?: ProtocolTurn[];
  bossTurn: number;
  phase: number;
  insulated: boolean;
  feedback: number;
  backlash: number;
  extraPierce: number;
  armor: number[];
  wall: number;
  extraBalls: number;
  weak: number;
  strike: number;
  extraSides: number;
  siege?: SiegePlan;
}

export const CONTRACTS = [
  {id:'fortify', name:'钢铁之躯', desc:'敌兵生命 +16% / +32%，首领生命 +14% / +28%。', heat:[2,5]},
  {id:'armor', name:'铁壁阵列', desc:'每波 2 / 4 名正面重甲敌：直射减伤一半且挡穿透，碰壁一击碎甲。', heat:[1,3]},
  {id:'elite', name:'精英觉醒', desc:'每波增派 1 / 2 名高阶精英（二级双盾或再生加盾，不额外掉火种）。', heat:[2,5]},
  {id:'revenge', name:'复仇协议', desc:'每击破 5 / 3 名敌人，下轮在后排追加带盾炸弹（不计拆印福利）。', heat:[1,3]},
  {id:'rush', name:'闪电突袭', desc:'每波 1 / 3 名先锋可推进两格，冻结可打断。', heat:[1,3]},
  {id:'traps', name:'陷阱超载', desc:'后排掩体后额外多出 1 / 2 个橙标陷阱怪。', heat:[2,5]},
  {id:'magnet', name:'引力紊乱', desc:'每波未碰壁直射伤害降低 25% / 45%，碰壁后恢复全额威力。', heat:[1,3]},
  {id:'wall', name:'危险边界', desc:'左右侧墙轮流封锁：仅发射首段撞封锁墙时减伤 45% / 65% 并失穿透。', heat:[2,4]},
  {id:'line', name:'战场压缩', desc:'进入倒数 1 / 2 行的敌兵当回合突破。', heat:[2,4]},
  {id:'choice', name:'苛刻抉择', desc:'技能候选降至 2 / 1 项，且初始免费刷新 −2 / 归零。', heat:[2,5]},
  {id:'ration', name:'资源封锁', desc:'火种收入减少 30% / 55%，且部分波次不再刷免费加球。', heat:[1,3]},
  {id:'surge', name:'过载反噬', desc:'同轮再放大招反噬 1 / 2 点（首放耗散余能），拆橙标可抵消。', heat:[1,3]},
  {id:'life', name:'生命契约', desc:'禁止生命恢复与首领战后回盾，二级还会禁止战斗内回盾。', heat:[2,4]},
  {id:'extreme', name:'极限措施', desc:'依次强化守卫补掩体、主脑护卫减伤链和终战双路夹击机关。', heat:[1,3,6]},
  {id:'clock', name:'终焉倒计时', desc:'首领狂暴提前 1 / 2 / 3 轮，保底保留 3 轮。', heat:[1,3,6]},
];
export const BUFFS = [
  {id:'shield',name:'纳米护甲',desc:'护盾与上限 +2。',cost:2},
  {id:'aim',name:'战术预览',desc:'延长瞄准反射线。',cost:1},
  {id:'reroll',name:'命运重骰',desc:'额外刷新 +3。',cost:1},
  {id:'rescue',name:'紧急救援',desc:'抵挡首次致命伤害。',cost:4},
  {id:'focus',name:'流派指引',desc:'技能候选优先补齐所选核心的觉醒组件。',cost:2},
  {id:'insulate',name:'陷阱绝缘',desc:'每章抵挡一次未拆除的陷阱。',cost:2},
  {id:'supply',name:'战备补给',desc:'开局多带 60 火种。',cost:1},
  {id:'forge',name:'额外改造',desc:'开局可先挑选一项额外改造。',cost:3},
];
// Each step preserves the previous tactics. Heat only sums visible contracts.
const heat8 = {elite:1, armor:1, clock:1, wall:1, line:1};
const heat16 = {...heat8, extreme:2, armor:2, traps:1, rush:1};
const heat24 = {...heat16, elite:2, clock:2, life:1, magnet:1};
const heat32 = {...heat24, wall:2, life:2, line:2, rush:2};
const heat40 = {...heat32, traps:2, extreme:3, choice:1};
export const PRESETS: {name:string; config:ProtocolConfig}[] = [
  {name:'初燃',config:{levels:{},buffs:['shield','focus','insulate']}},
  {name:'灼热',config:{levels:heat8,buffs:[]}},
  {name:'炼狱',config:{levels:heat16,buffs:[]}},
  {name:'熔潮',config:{levels:heat24,buffs:[]}},
  {name:'奇点',config:{levels:heat32,buffs:[]}},
  {name:'极境',config:{levels:heat40,buffs:[]}},
];

export const TRAPS: Record<string,{name:string;icon:string;desc:string;friendly:string}> = {
  hole:{name:'引力黑洞',icon:'◉',desc:'下轮主球 −2',friendly:'下轮主球 +3'},
  volt:{name:'电磁屏障',icon:'ϟ',desc:'前排敌兵获得护盾',friendly:'震碎同行同列两层盾'},
  prism:{name:'偏转棱镜',icon:'△',desc:'下轮直射减伤 30%',friendly:'下轮主球穿透 +1'},
  lava:{name:'熔岩裂隙',icon:'♨',desc:'本轮损失 1 点防御',friendly:'周围 3×3 敌人灼烧 2 层'},
  frost:{name:'冰封领域',icon:'❄',desc:'下轮主球 −1 并失去 15 能量',friendly:'冻结同行同列并禁疗'},
  bomb:{name:'倒计时炸弹',icon:'✹',desc:'未拆除时爆炸，伤害 1',friendly:'引爆周围 3×3 重创邻敌'},
  mirror:{name:'镜像装置',icon:'◇',desc:'前排获得再生',friendly:'下轮追加两枚侧球'},
  magnet:{name:'磁力漩涡',icon:'◎',desc:'下轮失去 1 穿透',friendly:'下轮碰壁后增伤 45%'},
  drain:{name:'能量虹吸',icon:'▽',desc:'失去 35 能量',friendly:'补充 35 能量'},
  gate:{name:'相位传送门',icon:'◈',desc:'前排敌兵获得突进',friendly:'下轮追加 20% 伤害'},
  ward:{name:'护盾信标',icon:'⬡',desc:'首领或精英补充 1 层护盾',friendly:'恢复 1 护盾'},
  time:{name:'时空裂缝',icon:'◷',desc:'狂暴提前或前排突进',friendly:'延缓狂暴或冻结邻敌'},
};

export const RELICS: Record<string,string> = {
  '折射法则':'碰壁后增伤 35%',
  '破晓核心':'破盾时充满超载',
  '精准主义':'主球穿透 +1',
  '超导回路':'超载充能效率 +35%',
  '孤注一掷':'仅剩 1 生命时，主球伤害 +70%',
  '反向工程':'每回合首个打死的橙标怪改为触发福利',
  '余烬回收':'每打死 1 个带标怪额外得 8 火种',
  '时间锚点':'每场首领战推迟 1 轮狂暴',
  '破印长矛':'打橙标怪伤害 +50%，打青标怪 −30%',
  '斜角弹匣':'偏离竖直 ≥35° 时主球 +3，其他角度 −2',
  '烈火引信':'首轮大招 +35% 伤并反噬 2 点，打死带标怪抵消',
  '应急电容':'打死橙标怪后受伤，耗 40 能量抵消 1 点伤害',
};

export function hasProtocolAccess(config: ProtocolConfig, unlocked: boolean): boolean {
  return unlocked || (WX_TRIAL && config?.practice === true);
}

export function canRestoreProtocol(p: ProtocolState, wave: number, unlocked: boolean): boolean {
  return Number.isInteger(wave) && wave >= 1 && wave <= 15 &&
    !!p.config && hasProtocolAccess(p.config, unlocked) && !protocolError(p.config) &&
    p.heat === protocolHeat(p.config) &&
    Array.isArray(p.nodes) && Array.isArray(p.choices) &&
    (p.siege === undefined || p.config.edition === SIEGE_EDITION) &&
    validSiegePlan(p.siege, wave);
}

export function protocolError(config: ProtocolConfig): string | null {
  if (!config?.levels || typeof config.levels !== 'object' || Array.isArray(config.levels) ||
      (config.practice !== undefined && typeof config.practice !== 'boolean') ||
      !Array.isArray(config.buffs)) return '配置无效';
  if (config.edition!==undefined&&(config.edition!==SIEGE_EDITION||config.practice!==true)) return '进阶规则须用独立试打';
  for (const [id, level] of Object.entries(config.levels)) {
    const def = CONTRACTS.find(c => c.id === id);
    if (!def || !Number.isInteger(level) || level < 0 || level > def.heat.length) return '契约等级无效';
  }
  if (config.buffs.length > 3) return '最多携带三项增益';
  if (config.buffs.some(id => !BUFFS.some(b => b.id === id)) || new Set(config.buffs).size !== config.buffs.length) return '增益无效';
  if (config.levels.choice === 2 && config.buffs.includes('focus')) return '苛刻抉择 II 与流派指引冲突';
  if (config.hero !== undefined && !Object.prototype.hasOwnProperty.call(HERO_DEFS,config.hero)) return '英雄无效';
  if (config.weapon !== undefined && EQUIP_DEFS[config.weapon]?.slot !== 'weapon') return '请选择武器';
  return null;
}

export function protocolHeat(config: ProtocolConfig): number {
  const positive = CONTRACTS.reduce((sum,c) => sum + (c.heat[config.levels[c.id] - 1] ?? 0),0);
  return Math.max(0, positive - BUFFS.reduce((sum,b) => sum + (config.buffs.includes(b.id) ? b.cost : 0),0));
}

export function createProtocol(input:ProtocolConfig, hero:HeroId, weapon:EquipId):ProtocolState {
  const seed = (input.seed ?? Math.floor(Math.random()*4294967296)) >>> 0;
  const config = {...input,levels:{...input.levels},buffs:input.buffs.slice(),hero:input.hero ?? hero,weapon:input.weapon ?? weapon};
  const standard = createDefaultMetaState();
  standard.selectedHero = config.hero;
  standard.equippedWeapon = config.weapon;
  standard.heroLevels[config.hero] = 3;
  standard.equipLevels[config.weapon] = 3;
  standard.equipLevels.ink_tank_plus = 3;
  const bonuses = computeMetaBonuses(standard);
  bonuses.bonusShield += Number(input.buffs.includes('shield')) * 2;
  bonuses.bonusRerolls += Number(input.buffs.includes('reroll')) * 3;
  const p:ProtocolState = {
    config, bonuses, seed, rng:seed, heat:protocolHeat(config), turns:0,
    embers:input.buffs.includes('supply') ? 60 : 0,
    deck:[],owned:[],inherited:[],active:[],relics:[],title:'',hint:'',choices:[],nodes:[],
    route:'',bossTurn:0,phase:0,insulated:input.buffs.includes('insulate'),feedback:0,backlash:0,
    extraPierce:0,armor:[],wall:0,extraBalls:0,weak:0,strike:0,extraSides:0,
  };
  p.deck = sampleProtocol(p,Object.keys(TRAPS),4);
  return p;
}

export function protocolIncome(p:ProtocolState,n:number):void {
  const ration = p.config.levels.ration || 0;
  const cut = ration >= 2 ? 0.55 : ration === 1 ? 0.3 : 0;
  p.embers += Math.ceil(n * (1 - cut));
}

export function protocolEnemies(tiles:Tile[]): Tile[] {
  return tiles.filter(t => t.hp > 0 && (t.kind === 'square' || t.kind.startsWith('tri_')))
    .sort((a,b)=>b.row-a.row);
}

const BOSS_NAMES = ['裂轨守卫','万象主脑','零界·噬星者'];
export function setupProtocolWave(p:ProtocolState, wave:number, tiles:Tile[], firstId:number, assignId?:()=>number):void {
  const levels = p.config.levels;
  const enemies = protocolEnemies(tiles).filter(t => t.id >= firstId);
  const boss = tiles.find(t => t.kind === 'boss_core');
  p.bossTurn = 0;
  p.phase = 0;
  p.armor = p.armor.filter(id => tiles.some(t => t.id === id));
  if (wave % 5 === 1) p.insulated = p.config.buffs.includes('insulate');
  // Transparent Pact-only scaling anchored cleanly to Crisis V without hidden heat multipliers.
  const fortify = levels.fortify || 0;
  const enemyMult = 0.48 * (1 + fortify * 0.16);
  for (const t of enemies) {
    t.hp = t.maxHp = Math.max(2, Math.round(t.hp * enemyMult));
  }
  // Spatial defense pressure: in Chapters 2 & 3, leading vanguards deploy 1 step deeper
  // when lower space is open so frontline breach threat stays active across 15-wave runs.
  if (!boss && wave >= 6 && wave % 5 !== 4) {
    const pushLimit = wave >= 11 ? 2 : 1;
    let pushed = 0;
    const cellBusy = (col: number, row: number, excludeId: number) =>
      tiles.some(u => u.id !== excludeId && col >= u.col && col < u.col + u.widthCells && row >= u.row && row < u.row + u.heightCells);
    for (const t of enemies) {
      if (pushed >= pushLimit) break;
      const step = wave >= 12 && t.row === 1 && !cellBusy(t.col, 2, t.id) && !cellBusy(t.col, 3, t.id) ? 2 : 1;
      if (t.row + step <= 5 && !cellBusy(t.col, t.row + step, t.id)) {
        t.row += step;
        pushed++;
      }
    }
  }
  const armorCount = levels.armor === 2 ? 4 : levels.armor === 1 ? 2 : 0;
  const frontCandidates = enemies.slice(0, Math.max(armorCount + 1, Math.ceil(enemies.length * 0.65)));
  for (const t of sampleProtocol(p, frontCandidates, armorCount)) {
    p.armor.push(t.id);
    t.buff = 'shell';
    t.armorHits = 0; // armor is directional, shattered by a wall-bounced flank shot
  }
  const eliteLv = levels.elite || 0;
  const routeElite = Number(p.route === 'elite');
  const pickedElites = sampleProtocol(p, enemies.filter(t => !t.isElite), eliteLv + routeElite);
  for (let i = 0; i < pickedElites.length; i++) {
    const t = pickedElites[i]!;
    t.isElite = true;
    // Contract-added elites don't gift free bonus embers to the player.
    if (i < eliteLv) t.contractElite = true;
    if (protocolRoll(p) < .5) {
      t.regenRate = eliteLv >= 2 ? .24 : .18;
      if (eliteLv >= 2) t.maxShieldHp = t.shieldHp = Math.max(1, t.shieldHp ?? 0);
    } else {
      t.maxShieldHp = t.shieldHp = eliteLv >= 2 ? 2 : 1;
    }
  }
  const rushCount = levels.rush === 2 ? 3 : (levels.rush || 0);
  // Assign Blitz to unobstructed leading vanguards so they actually leap 2 rows toward the line
  const vanguardPool = enemies.filter(
    t => !tiles.some(u => u.id !== t.id && u.col === t.col && u.row > t.row && u.row <= t.row + 2),
  );
  for (const t of sampleProtocol(p, vanguardPool.length >= rushCount ? vanguardPool : enemies, rushCount)) {
    t.fastStep = true;
  }
  if (boss) {
    boss.bossName = BOSS_NAMES[wave/5-1]!;
    const bossMult = (wave === 5 ? .72 : wave === 10 ? .84 : .98) * 0.56 * (1 + fortify * 0.14);
    boss.hp = boss.maxHp = Math.max(80, Math.round(boss.hp * bossMult));
    boss.regenRate = 0;
    boss.bossPhaseTriggered = true; // protocol has its own phase transitions
  }
  setupProtocolNodes(p,wave,tiles,assignId);
}

// A trap is a visible seal on an existing target. Seals never occupy free cells,
// bounce a shot or introduce a second collider. Their position follows the host.
export function setupProtocolNodes(p:ProtocolState, wave:number, tiles:Tile[],assignId?:()=>number):void {
  const levels = p.config.levels;
  const enemies = protocolEnemies(tiles);
  const boss = tiles.find(t => t.kind === 'boss_core');
  const chapter = Math.ceil(wave/5);
  const extreme = levels.extreme >= chapter;
  const pair = chapter === 3 ? p.inherited : p.deck.slice(2*(chapter-1),2*chapter);
  const index = (wave-1)%5;
  const active = index < 2 ? [pair[index]!] : [...pair];
  if (wave === 15 && p.phase === 0) active.splice(1,1);
  const invert = !!boss && extreme && ((wave === 10 && p.bossTurn%3 === 1) || (wave === 15 && p.phase >= 1 && p.bossTurn%2 === 1));
  if (boss && wave === 5 && extreme && p.bossTurn > 0) {
    boss.shieldHp = Math.max(1, boss.shieldHp ?? 0);
    // Extreme I: every 2 turns Guard reinforces side cover bricks to block easy flank corridors
    if (p.bossTurn % 2 === 0) {
      let nextId = tiles.reduce((max, t) => Math.max(max, t.id + 1), 1);
      const isOccupied = (c: number, r: number) =>
        c < 0 || c >= 8 || r < 1 || r >= 9 ||
        tiles.some(t => c >= t.col && c < t.col + t.widthCells && r >= t.row && r < t.row + t.heightCells);
      const coverRow = Math.min(6, boss.row + 1);
      const coverHp = Math.max(12, Math.round(boss.maxHp * 0.055));
      for (const c of [boss.col - 1, boss.col + 2]) {
        if (!isOccupied(c, coverRow)) {
          const cover: Tile = {
            id: assignId?.()??nextId++, kind: 'square', col: c, row: coverRow, widthCells: 1, heightCells: 1,
            hp: coverHp, maxHp: coverHp, value: 0, hue: 320, hitFlash: 0, squash: 0,
            triggeredThisTurn: false, buff: 'shell', armorHits: 0,
          };
          tiles.push(cover);
          enemies.push(cover);
          p.armor.push(cover.id);
        }
      }
    }
  }
  p.nodes = [];
  p.active = active;

  // Reachable tactical placement: enemy traps prefer flank or single-cover hosts (reachable via
  // 1-wall bank or column drill rather than sealed unreachable interior pockets), while friendly
  // seals deploy on the opposite flank to force genuine left-vs-right corridor choices.
  const hasLineOfApproach = (t: Tile): boolean => {
    const exposedBelow = !enemies.some(u => u.id !== t.id && u.col === t.col && u.row > t.row);
    const onFlank = t.col <= 1 || t.col >= 6;
    return exposedBelow || onFlank;
  };
  const backlineFirst = [...enemies].sort((a, b) => {
    const aReach = hasLineOfApproach(a) ? 1 : 0;
    const bReach = hasLineOfApproach(b) ? 1 : 0;
    if (aReach !== bReach) return bReach - aReach;
    const aFlank = a.col <= 2 || a.col >= 5 ? 1 : 0;
    const bFlank = b.col <= 2 || b.col >= 5 ? 1 : 0;
    if (aFlank !== bFlank) return bFlank - aFlank;
    return a.row - b.row || b.hp - a.hp;
  });
  const usedIds = new Set<number>();

  // When a Boss is alive and fewer hosts remain than active seals (especially W15 Phase 2/3),
  // deploy left/right flank trap-pylons on opposite sides of the board to force lane triage.
  const minPylons = boss && wave === 15 && extreme && p.phase >= 1 ? 2 : 0;
  let summonedForEmptyBoss = false;
  if (boss && ((p.bossTurn >= 2 && p.bossTurn % 2 === 0 && backlineFirst.length === 0) || (minPylons > 0 && backlineFirst.length < minPylons))) {
    const needed = Math.min(2, (p.backlash > 0 ? 1 : 0) + active.length + p.owned.length) - backlineFirst.length;
    if (needed > 0) {
      summonedForEmptyBoss = true;
      let nextId = tiles.reduce((max, t) => Math.max(max, t.id + 1), 1);
      const isOccupied = (c: number, r: number) =>
        tiles.some(t => c >= t.col && c < t.col + t.widthCells && r >= t.row && r < t.row + t.heightCells);
      const guardHp = Math.max(8, Math.round(boss.maxHp * (extreme && wave === 15 ? 0.032 : 0.018)));
      const candidateRows = [2, 3, 1, 4];
      const colOrder = [1, 6, 0, 7, 2, 5, 3, 4];
      let added = 0;
      for (const r of candidateRows) {
        if (added >= needed) break;
        for (const c of colOrder) {
          if (added >= needed) break;
          if (isOccupied(c, r)) continue;
          const guard: Tile = {
            id: assignId?.()??nextId++,
            kind: 'square',
            col: c,
            row: r,
            widthCells: 1,
            heightCells: 1,
            hp: guardHp,
            maxHp: guardHp,
            value: 0,
            hue: (wave * 37 + c * 29) % 360,
            hitFlash: 0,
            squash: 0,
            triggeredThisTurn: false,
          };
          tiles.push(guard);
          backlineFirst.push(guard);
          added++;
        }
      }
    }
  }

  const takeHost = (preferFlank: boolean): Tile | undefined => {
    const avail = backlineFirst.filter(t => !usedIds.has(t.id) && !(preferFlank&&p.siege?.wave===wave&&
      p.siege.links.some(l=>l.target===t.id||l.relay===t.id)));
    if (!avail.length) return undefined;
    if (preferFlank) {
      avail.sort((a, b) => Math.abs(b.col - 3.5) - Math.abs(a.col - 3.5) || b.row - a.row);
    }
    const picked = avail[0]!;
    usedIds.add(picked.id);
    return picked;
  };

  const add = (id:string, friendly:boolean, revenge = false) => {
    const t = takeHost(friendly);
    if (!t) return;
    if (revenge && (levels.revenge || 0) >= 2) {
      t.shieldHp = Math.max(1, t.shieldHp ?? 0);
      t.maxShieldHp = Math.max(t.shieldHp, t.maxShieldHp ?? 0);
    }
    p.nodes.push({id, friendly, tileId:t.id, col:t.col, row:t.row, broken:false, ...(revenge ? {revenge:true} : {})});
  };
  if (p.backlash > 0) add('bomb', false, true);
  p.backlash = 0;
  if (summonedForEmptyBoss && active.length > 0 && p.owned.length > 0 && backlineFirst.length <= 2) {
    add(active[0]!, false);
    add(p.owned[0]!, !invert);
  } else {
    for (const id of active) add(id, false);
    for (const id of p.owned) add(id, !invert);
  }
  for (let i=0; i<(levels.traps||0); i++) add(pair[i%2]!, false);
  p.wall = (p.turns%2 === 0 ? -1 : 1)*(levels.wall || 0);
  const foeCount = p.nodes.filter(n=>!n.friendly).length;
  const message = invert ? '反转！福利怪变陷阱，钻孔或绕后打掉'
    : boss && wave === 5 ? '打左右墙反弹碎甲，别直射首领'
    : boss && wave === 10 ? (extreme ? '先清护卫破减伤链，再打首领' : '先清小怪，不然首领会回血')
    : boss && wave === 15 ? ['先打后排橙标破减伤','双路陷阱齐发，择路攻坚','弱点暴露！集火走廊斩杀'][p.phase]!
    : foeCount > 0 ? `钻孔或绕后拆掉 ${foeCount} 个后排橙标` : '瞄侧翼打掉青标领福利';
  p.hint = (p.wall ? (p.wall<0?'首段禁碰左墙 · ':'首段禁碰右墙 · ') : '') + message;
}

// Stable identifiers are part of the save format; display strings do not determine
// whether the player can buy a reward.
export const OATHS: Record<number,{name:string; goal:string; reward:string; icon:string}> = {
  2: {name:'破阵',goal:'击破 2 敌或清场',reward:'主球 +3',icon:'twin_volley'},
  8: {name:'双生',goal:'打死橙标和青标怪各 1 个或清场',reward:'穿透 +1',icon:'phase_pierce'},
  12:{name:'静默',goal:'不开超载，击破 3 敌或清场',reward:'超载充能 +35%',icon:'overdrive_surge'},
  14:{name:'夺秒',goal:'打死场上所有橙标怪',reward:'终战狂暴推迟 1 轮',icon:'cryo_lock'},
};

export function routeChoices(p:ProtocolState, shield:number, nextWave?:number):ProtocolChoice[] {
  const routes: ProtocolChoice[] = [
    {id:'elite',name:'精英宝库',desc:'本波增派精英。守住防线后挑一件遗物。',tag:'高危'},
    {id:'forge',name:'回路工坊',desc:'立即从塑形、触发、载荷中挑选新组件。',tag:'构筑'},
    {id:'market',name:'夜市',desc:'多收 20 火种，在商店兑换强化。',tag:'交易'},
    {id:'chaos',name:'混沌裂隙',desc:'牺牲 1 护盾，获得一项高级技能并充满超载。',tag:'交易'},
    {id:'supply',name:'战备站',desc:'永久增加 2 颗主球，刷新次数 +1。',tag:'补给'},
  ];
  const pool = routes.filter(c => (c.id !== 'chaos' || shield > 0) && (c.id !== 'elite' || p.relics.length < 3));
  // Preserve all three ordinary routes and the seed stream on older runs.
  const choices=sampleProtocol(p,pool,3);
  // Guarantee a pre-final-Boss Market stop after Wave 13 (nextWave === 14) so accumulated embers always have a home.
  if (nextWave === 14 && !choices.some(c => c.id === 'market')) {
    const market = routes.find(r => r.id === 'market')!;
    if (choices.length >= 3) choices[2] = market;
    else choices.push(market);
  }
  const oath=nextWave && OATHS[nextWave];
  if (oath) choices.push({id:'oath',name:'险约 · '+oath.name,tag:'失败受 1 伤害',desc:oath.goal+'，成功后'+oath.reward+'。'});
  return choices;
}
