import { getSynergyProgress, PERK_DEFS, SYNERGY_DEFS } from './perks';
import { CONTRACTS, OATHS, RELICS, TRAPS, type ProtocolNode } from './protocol';
import type { GameSnapshot, PerkId, Tile } from './types';

export interface TrapDetail {
  id: string;
  name: string;
  icon: string;
  symbol: string;
  enemyBadge: string;
  friendlyBadge: string;
  danger: 'high' | 'medium' | 'low';
  enemyTrigger: string;
  enemyEffect: string;
  friendlyTrigger: string;
  friendlyEffect: string;
  counterTip: string;
}

export const TRAP_DETAILS: Record<string, TrapDetail> = {
  hole: {
    id: 'hole', name: '引力黑洞', icon: '◉', symbol: '洞',
    enemyBadge: '−2球', friendlyBadge: '+3球', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '下回合少 2 颗球',
    friendlyTrigger: '打死它', friendlyEffect: '下回合多 3 颗球',
    counterTip: '优先打死它，保住下回合球数',
  },
  volt: {
    id: 'volt', name: '电磁屏障', icon: 'ϟ', symbol: '电',
    enemyBadge: '加盾', friendlyBadge: '破盾', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '前排怪会套护盾',
    friendlyTrigger: '打死它', friendlyEffect: '震碎同行同列敌军 2 层盾',
    counterTip: '早点打死，别让怪套盾',
  },
  prism: {
    id: 'prism', name: '偏转棱镜', icon: '△', symbol: '棱',
    enemyBadge: '减伤', friendlyBadge: '+穿透', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '下回合直射变弱 30%',
    friendlyTrigger: '打死它', friendlyEffect: '下回合弹珠多穿 1 个怪',
    counterTip: '没打死的话，下回合打墙反弹',
  },
  lava: {
    id: 'lava', name: '熔岩裂隙', icon: '♨', symbol: '熔',
    enemyBadge: '扣血', friendlyBadge: '灼烧', danger: 'high',
    enemyTrigger: '没打死', enemyEffect: '直接扣你 1 点盾/血！',
    friendlyTrigger: '打死它', friendlyEffect: '周围 3×3 怪物叠加 2 层灼烧',
    counterTip: '必杀！钻孔或绕后优先拆掉',
  },
  frost: {
    id: 'frost', name: '冰封领域', icon: '❄', symbol: '冰',
    enemyBadge: '冰冻', friendlyBadge: '冻怪', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '少 1 颗球，大招少 15 能量',
    friendlyTrigger: '打死它', friendlyEffect: '冻住同行同列怪并禁止回血',
    counterTip: '早点打死，别拖慢大招',
  },
  bomb: {
    id: 'bomb', name: '倒计时炸弹', icon: '✹', symbol: '炸',
    enemyBadge: '炸弹', friendlyBadge: '范围炸', danger: 'high',
    enemyTrigger: '没打死', enemyEffect: '炸弹爆炸，扣你 1 点盾/血！',
    friendlyTrigger: '打死它', friendlyEffect: '引爆周围 3×3 重创邻近敌军',
    counterTip: '必杀！钻孔或侧墙绕后拆掉',
  },
  mirror: {
    id: 'mirror', name: '镜像装置', icon: '◇', symbol: '镜',
    enemyBadge: '回血', friendlyBadge: '+2侧', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '前排怪物每回合回血',
    friendlyTrigger: '打死它', friendlyEffect: '下回合多射 2 颗侧球',
    counterTip: '早点打死，别让前排回血',
  },
  magnet: {
    id: 'magnet', name: '磁力漩涡', icon: '◎', symbol: '磁',
    enemyBadge: '−穿', friendlyBadge: '反弹+', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '下回合弹珠穿透 −1',
    friendlyTrigger: '打死它', friendlyEffect: '下回合打墙反弹增伤 45%',
    counterTip: '幽影流派优先打死它',
  },
  drain: {
    id: 'drain', name: '能量虹吸', icon: '▽', symbol: '吸',
    enemyBadge: '吸能', friendlyBadge: '+能量', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '吸走你 35 点大招能量',
    friendlyTrigger: '打死它', friendlyEffect: '直接送你 35 点大招能量',
    counterTip: '早点打死，保住大招能量',
  },
  gate: {
    id: 'gate', name: '相位传送门', icon: '◈', symbol: '门',
    enemyBadge: '加速', friendlyBadge: '+20%', danger: 'high',
    enemyTrigger: '没打死', enemyEffect: '前排怪下回合连走 2 格！',
    friendlyTrigger: '打死它', friendlyEffect: '下回合全弹珠伤害 +20%',
    counterTip: '很危险！别让前排怪冲底线',
  },
  ward: {
    id: 'ward', name: '护盾信标', icon: '⬡', symbol: '盾',
    enemyBadge: '补盾', friendlyBadge: '回盾', danger: 'medium',
    enemyTrigger: '没打死', enemyEffect: '给首领或精英加 1 层盾',
    friendlyTrigger: '打死它', friendlyEffect: '帮你恢复 1 点护盾',
    counterTip: '首领战优先打死它',
  },
  time: {
    id: 'time', name: '时空裂缝', icon: '◷', symbol: '时',
    enemyBadge: '狂暴', friendlyBadge: '延时', danger: 'high',
    enemyTrigger: '没打死', enemyEffect: '首领提前 1 回合发狂！',
    friendlyTrigger: '打死它', friendlyEffect: '首领晚 1 回合发狂 / 冻住邻怪',
    counterTip: '首领战必杀，不然很快发狂',
  },
};

export interface BossGuideDef {
  id: string;
  wave: number;
  name: string;
  subtitle: string;
  coreMechanic: string;
  phases: string[];
  extremeChange: string;
  counterTip: string;
}

export const BOSS_GUIDES: BossGuideDef[] = [
  {
    id: 'boss_w5',
    wave: 5,
    name: '裂轨守卫',
    subtitle: '第 5 波 · 正面重甲',
    coreMechanic: '直射伤害 −40%',
    phases: ['倒计时归零后每轮狂暴重击'],
    extremeChange: '极限 I：次轮补盾并周期部署两侧重甲掩体',
    counterTip: '瞄准侧墙一次反弹绕甲',
  },
  {
    id: 'boss_w10',
    wave: 10,
    name: '万象主脑',
    subtitle: '第 10 波 · 护卫链盾',
    coreMechanic: '每名存活护卫为其回血 2%',
    phases: ['先清护卫再打本体'],
    extremeChange: '极限 II：护卫存活提供减伤链，每 3 轮反转机关',
    counterTip: '先清侧翼护卫与后排橙标',
  },
  {
    id: 'boss_w15',
    wave: 15,
    name: '零界·噬星者',
    subtitle: '第 15 波 · 三阶终战',
    coreMechanic: '继承放弃的 2 类陷阱',
    phases: [
      '一阶：有橙标怪时 −25% 伤',
      '二阶：左右双翼双继承陷阱齐发',
      '三阶：弱点暴露，承伤 +40%',
    ],
    extremeChange: '极限 III：左右后排双翼立柱夹击并周期反转机关',
    counterTip: '择路钻孔拆高危侧 · 三阶集火斩杀',
  },
  {
    id: 'boss_classic',
    wave: 0,
    name: '章鱼大魔王',
    subtitle: '危机模式 · 2×2 首领',
    coreMechanic: '半血转阶段 · 触底 −4 防',
    phases: ['狂暴 2 点起每轮 +1'],
    extremeChange: '高危机下血量更高、倒计时更短',
    counterTip: '破盾回能，狂暴前斩杀',
  },
];

export interface RelicSynergyDef {
  id: string;
  name: string;
  relics: [string, string];
  desc: string;
  tag: string;
}

export const RELIC_SYNERGIES: RelicSynergyDef[] = [
  { id: 'mirror_ambush', name: '镜面奇袭', relics: ['折射法则', '斜角弹匣'], desc: '≥35° 碰壁伤害额外 +25%', tag: '弹道' },
  { id: 'seal_hijack', name: '劫印奇兵', relics: ['破印长矛', '反向工程'], desc: '首个橙标变福利 +15 能量 +6 火种', tag: '机关' },
  { id: 'overload_furnace', name: '过载熔炉', relics: ['超导回路', '烈火引信'], desc: '引信反噬 −1，首超载再 +20%', tag: '超载' },
  { id: 'capacitor_loop', name: '电容闭环', relics: ['破晓核心', '应急电容'], desc: '挡伤耗能降为 25，下轮 +2 球', tag: '防御' },
  { id: 'temporal_salvage', name: '时空打捞', relics: ['余烬回收', '时间锚点'], desc: '打死带标怪额外 +8 能量', tag: '资源' },
  { id: 'desperate_lance', name: '绝境穿心', relics: ['精准主义', '孤注一掷'], desc: '1 血时穿透 +1，暴击 +20%', tag: '极限' },
];

export function getActiveRelicSynergies(relics: readonly string[]): RelicSynergyDef[] {
  if (relics.length < 2) return [];
  const owned = new Set(relics);
  return RELIC_SYNERGIES.filter(s => owned.has(s.relics[0]) && owned.has(s.relics[1]));
}

export function getRelicSynergyHint(ownedRelics: readonly string[], candidate: string): string | null {
  for (const syn of RELIC_SYNERGIES) {
    if (syn.relics[0] === candidate && ownedRelics.includes(syn.relics[1])) {
      return `★ 激活【${syn.name}】${syn.desc}`;
    }
    if (syn.relics[1] === candidate && ownedRelics.includes(syn.relics[0])) {
      return `★ 激活【${syn.name}】${syn.desc}`;
    }
  }
  const potential = RELIC_SYNERGIES.find(s => s.relics[0] === candidate || s.relics[1] === candidate);
  if (potential) {
    const partner = potential.relics[0] === candidate ? potential.relics[1] : potential.relics[0];
    return `配对「${partner}」→【${potential.name}】`;
  }
  return null;
}

export interface TileInspectInfo {
  tileId: number;
  col: number;
  row: number;
  widthCells: number;
  heightCells: number;
  title: string;
  subtitle: string;
  accent: string;
  hpText?: string;
  shieldText?: string;
  badges: string[];
  mechanics: string[];
  consequence: string;
  counterTip: string;
  nodeSection?: {
    title: string;
    alignment: 'enemy' | 'friendly' | 'inverted';
    trigger: string;
    effect: string;
    counter: string;
  };
}

function isNodeInverted(node: ProtocolNode, snapshot: GameSnapshot): boolean {
  const p = snapshot.protocol;
  if (!p) return false;
  return !node.friendly && p.owned.includes(node.id) && p.hint.includes('反转');
}

export function inspectTileAt(
  tiles: readonly Tile[],
  col: number,
  row: number,
  snapshot: GameSnapshot,
): TileInspectInfo | null {
  const tile = tiles.find(
    t =>
      col >= t.col &&
      col < t.col + t.widthCells &&
      row >= t.row &&
      row < t.row + t.heightCells,
  );
  if (!tile) return null;

  const p = snapshot.protocol;
  const node = p?.nodes.find(n => n.tileId === tile.id && !n.broken);
  const badges: string[] = [];
  const mechanics: string[] = [];

  if (tile.isElite) badges.push('精英');
  if ((tile.shieldHp ?? 0) > 0) badges.push(`盾 ${tile.shieldHp}`);
  if (p?.armor.includes(tile.id) || tile.buff === 'shell') badges.push('正面装甲');
  if ((tile.regenRate ?? 0) > 0) badges.push(`再生${Math.round((tile.regenRate ?? 0) * 100)}%`);
  if (tile.fastStep) badges.push('疾行×2');
  if (tile.buff === 'fury') badges.push('狂怒');
  if (tile.cryoFrozen) badges.push('冻结');
  if (tile.corroded) badges.push('腐蚀');
  if ((tile.burnStacks ?? 0) > 0) badges.push(`灼烧×${tile.burnStacks}`);

  let title = '方块怪';
  let subtitle = '普通敌';
  let accent = '#ff6b8a';
  let consequence = '触底 −1 防';
  let counterTip = '清理前排或碰墙绕后';
  let hpText: string | undefined = `HP ${tile.hp}/${tile.maxHp}`;
  let shieldText: string | undefined = (tile.shieldHp ?? 0) > 0 ? `盾 ${tile.shieldHp}/${tile.maxShieldHp ?? tile.shieldHp}` : undefined;

  if (tile.kind === 'boss_core') {
    const bossGuide = p
      ? BOSS_GUIDES.find(b => b.wave === snapshot.wave) ?? BOSS_GUIDES[0]!
      : BOSS_GUIDES[3]!;
    title = tile.bossName || bossGuide.name;
    subtitle = snapshot.bossTurnsLeft !== null ? `狂暴倒计时 ${snapshot.bossTurnsLeft} 轮` : bossGuide.subtitle;
    accent = '#ff4b6e';
    mechanics.push(bossGuide.coreMechanic);
    if (p && snapshot.wave === 15) {
      mechanics.push(bossGuide.phases[p.phase] ?? bossGuide.phases[0]!);
    }
    if (p && p.config.levels.extreme >= Math.ceil(snapshot.wave / 5)) {
      mechanics.push(bossGuide.extremeChange);
    }
    consequence = '狂暴每轮重击 · 触底 −4 防';
    counterTip = bossGuide.counterTip;
  } else if (tile.kind === 'bomb') {
    title = '聚变炸弹';
    subtitle = '范围爆破';
    accent = '#ff7b4a';
    mechanics.push('击破炸 3×3 并破盾');
    consequence = '无害，随回合下移';
    counterTip = '优先打爆清盾清群';
  } else if (tile.kind === 'splitter') {
    title = '分裂棱镜';
    subtitle = '增益机关';
    accent = '#4cf4e4';
    hpText = undefined;
    mechanics.push('穿过分裂助战球（上限18）');
    consequence = '触发后本轮消失';
    counterTip = '瞄准中心放大弹幕';
  } else if (tile.kind === 'laser_h' || tile.kind === 'laser_v' || tile.kind === 'laser_cross') {
    title = tile.kind === 'laser_cross' ? '十字激光' : tile.kind === 'laser_h' ? '横向激光' : '纵向激光';
    subtitle = '贯穿机关';
    accent = '#b77dff';
    hpText = undefined;
    mechanics.push(tile.kind === 'laser_cross' ? '横纵整行整列贯穿' : tile.kind === 'laser_h' ? '横扫整行所有目标' : '纵扫整列所有目标');
    consequence = '触发后本轮消失';
    counterTip = '擦过即可反复触发';
  } else if (tile.kind === 'bumper') {
    title = '星芒撞针';
    subtitle = '弹射雷击';
    accent = '#58f8e0';
    hpText = undefined;
    mechanics.push('反弹弹珠 + 闪电链');
    consequence = '无害增益机关';
    counterTip = '借撞针留在上半区输出';
  } else if (tile.kind === 'black_hole') {
    title = '引力黑洞';
    subtitle = '危险场域';
    accent = '#b36dff';
    hpText = undefined;
    mechanics.push('吞噬靠近的分身与部分主球');
    consequence = '直射进中心损失输出';
    counterTip = '借侧墙或斜边绕开';
  } else if (tile.kind === 'add_ball') {
    title = `加球 +${Math.max(1, tile.value || 1)}`;
    subtitle = '弹药补给';
    accent = '#c4ff28';
    hpText = undefined;
    mechanics.push(`永久主球 +${Math.max(1, tile.value || 1)}，另送 1 助战球`);
    consequence = '触底消失';
    counterTip = '顺路吃掉滚雪球';
  } else {
    const isTri = tile.kind.startsWith('tri_');
    title = tile.isElite ? '精英怪' : isTri ? '三角怪' : '方块怪';
    subtitle = tile.isElite ? '触底 −2 防' : '触底 −1 防';
    accent = tile.isElite ? '#ff9b42' : '#ff6b8a';

    if (p?.armor.includes(tile.id) || tile.buff === 'shell') mechanics.push('直射 −50% 伤且挡穿透 · 碰壁一击碎甲');
    if (tile.fastStep) mechanics.push('每轮前进 2 格');
    if ((tile.shieldHp ?? 0) > 0) mechanics.push(`护盾 ${tile.shieldHp} 层（炸弹可全破）`);
    if ((tile.regenRate ?? 0) > 0) mechanics.push('回合末回血（腐蚀/冰封可断）');
    if (isTri) mechanics.push('斜边改变弹珠方向');
    if (p && p.config.levels.line > 0) mechanics.push(`倒数 ${p.config.levels.line} 行即突破`);

    consequence = tile.isElite ? '触底 −2 防' : '触底 −1 防';
    if (p?.armor.includes(tile.id) || tile.buff === 'shell') counterTip = '瞄侧墙反弹破甲';
    else if (tile.fastStep) counterTip = '高危！优先集火或冻结';
    else if ((tile.shieldHp ?? 0) > 0) counterTip = '多段命中或炸弹破盾';
    else if ((tile.regenRate ?? 0) > 0) counterTip = '单轮集火或腐蚀/冰封';
    else if (isTri) counterTip = '借斜边折射进敌后';
  }

  let nodeSection: TileInspectInfo['nodeSection'];
  if (node) {
    const trap = TRAP_DETAILS[node.id];
    const inverted = isNodeInverted(node, snapshot);
    const alignment: 'enemy' | 'friendly' | 'inverted' = inverted
      ? 'inverted'
      : node.friendly
        ? 'friendly'
        : 'enemy';
    if (trap) {
      nodeSection = {
        title: `${inverted ? '【反转陷阱】' : node.friendly ? '【福利怪】' : '【危险陷阱】'}${trap.name}`,
        alignment,
        trigger: node.friendly ? trap.friendlyTrigger : trap.enemyTrigger,
        effect: node.friendly ? trap.friendlyEffect : trap.enemyEffect,
        counter: inverted ? '变坏了！这回合必须打死它' : node.friendly ? '打死它直接拿福利' : trap.counterTip,
      };
      if (p?.relics.includes('破印长矛')) {
        mechanics.push(node.friendly ? '破印长矛：打它伤害 −30%' : '破印长矛：打它伤害 +50%');
      }
      if (!node.friendly && p?.relics.includes('反向工程')) {
        mechanics.push('反向工程：第一个打死的陷阱变福利');
      }
    }
  }

  return {
    tileId: tile.id,
    col: tile.col,
    row: tile.row,
    widthCells: tile.widthCells,
    heightCells: tile.heightCells,
    title,
    subtitle,
    accent,
    hpText,
    shieldText,
    badges,
    mechanics,
    consequence,
    counterTip,
    nodeSection,
  };
}

export interface DefeatAnalysis {
  headline: string;
  cause: string;
  tips: string[];
}

export function analyzeDefeat(snapshot: GameSnapshot): DefeatAnalysis {
  const p = snapshot.protocol;
  const lastTurn = p?.history?.[0];
  const sources = lastTurn?.sources ?? [];
  const tips: string[] = [];

  if (snapshot.victoryAchieved) {
    return {
      headline: p ? `逆火 ${p.heat} 热通关` : '胜利通关',
      cause: p ? `${p.turns} 发通关 · 剩 ${snapshot.coreHealth} 血 ${snapshot.coreShield} 盾` : '成功通关！',
      tips: [p?.config.edition?'可以重打同一种子，换一路试试':'可挑战更高热力或切换核心领悬赏'],
    };
  }

  let headline = '防线失守';
  let cause = '生命耗尽';

  if (snapshot.defeatReason === 'manual_settle') {
    headline = '主动结算';
    cause = `第 ${snapshot.wave} 波主动结束`;
  } else if (snapshot.defeatReason === 'boss_enrage' || sources.some(s => s.includes('狂暴'))) {
    headline = '首领狂暴致死';
    cause = `第 ${snapshot.wave} 波倒计时归零`;
    tips.push('留满超载或拿「时间锚点」延缓狂暴');
  } else if (snapshot.defeatReason === 'boss_breach' || sources.some(s => s.includes('首领撞击'))) {
    headline = '首领撞线 (−4 防)';
    cause = '首领推进至底线';
    tips.push('清障碍集中火力打首领本体');
  } else if (sources.some(s => s.includes('熔岩') || s.includes('炸弹'))) {
    const trapSrc = sources.find(s => s.includes('熔岩') || s.includes('炸弹'))!;
    headline = `未拆高危印 (${trapSrc})`;
    cause = '回合末机关触发扣防';
    tips.push('炸弹/熔岩必须第一顺位击碎');
  } else if (sources.some(s => s.includes('连锁警报'))) {
    headline = '连锁警报击穿防线';
    cause = '本轮没断开任何链锁，损失 1 点防御';
    tips.push('先打同字母的「线」，或借墙撞「锁」');
  } else if (sources.some(s => s.includes('超载反噬'))) {
    headline = '超载反噬致死';
    cause = '没打死带标怪抵消反噬';
    tips.push('反噬回合务必打死 1~2 个带标怪');
  } else if (sources.some(s => s.includes('失约'))) {
    headline = '险约失败致死';
    cause = '失约 −1 防击穿防线';
    tips.push('残血时谨慎接取险约');
  } else if (sources.some(s => s.includes('精英突破'))) {
    headline = '精英突破 (−2 防)';
    cause = '前排精英触底';
    tips.push('优先集火或冻结前排精英');
  } else if (sources.length > 0) {
    headline = `失守：${sources[0]}`;
    cause = sources.join(' · ');
  }

  if (tips.length === 0) {
    if (snapshot.wave === 5) tips.push('裂轨守卫碰侧墙反弹可破减伤');
    else if (snapshot.wave === 10) tips.push('万象主脑先清护卫断回血');
    else if (snapshot.wave === 15) tips.push('噬星者一阶打橙标怪，三阶开大招');
    else tips.push('点下方「重打同一种子」换角度再试');
  }

  return { headline, cause, tips: tips.slice(0, 1) };
}

export function getPerkSynergyHint(snapshot: GameSnapshot, perkId: PerkId): string | null {
  const current = snapshot.perks[perkId] ?? 0;
  const next = { ...snapshot.perks, [perkId]: Math.min(current + 1, PERK_DEFS[perkId].maxStacks) };
  let hint: string | null = null;
  for (const syn of Object.values(SYNERGY_DEFS)) {
    if (syn.keyPerk !== perkId && !syn.supportPerks.includes(perkId)) continue;
    if (snapshot.activeSynergies.includes(syn.id)) continue;
    // The engine requires ONE support to reach its level. Two different
    // level-one supports count towards total stacks, not a level-two support.
    const { keyStacks, bestSupport, supportTotal, active } = getSynergyProgress(next, syn);
    if (active) return `★ 立即觉醒【${syn.name}】`;
    // A later route can still awaken even when the first match cannot.
    if (hint) continue;
    const name = `【${syn.name}】`;
    if (!keyStacks) {
      hint = name + '缺' + PERK_DEFS[syn.keyPerk].name;
    } else if (keyStacks < syn.minKeyStacks) {
      hint = name + PERK_DEFS[syn.keyPerk].name + ' ' + keyStacks + '/' + syn.minKeyStacks;
    } else if (!bestSupport) {
      hint = name + '可配' + PERK_DEFS[syn.supportPerks[0]!].name + '等';
    } else if (bestSupport < syn.minSupportStacks) {
      const support = syn.supportPerks.find(id => snapshot.perks[id] === bestSupport) ?? perkId;
      hint = name + PERK_DEFS[support].name + ' ' + bestSupport + '/' + syn.minSupportStacks;
    } else {
      hint = name + '差 ' + (syn.minTotalStacks - keyStacks - supportTotal) + ' 层';
    }
  }
  return hint;
}

export function getContractSummaryList(): Array<{ id: string; name: string; heat: string; desc: string }> {
  return CONTRACTS.map(c => ({
    id: c.id,
    name: c.name,
    heat: `+${c.heat.join('/')} 热`,
    desc: c.desc,
  }));
}

export function getOathSummaryList(): Array<{ wave: number; name: string; goal: string; reward: string }> {
  return Object.entries(OATHS).map(([w, o]) => ({
    wave: Number(w),
    name: o.name,
    goal: o.goal,
    reward: o.reward,
  }));
}

export function getAllRelicsWithMeta(): Array<{ name: string; desc: string; synergyHint: string | null }> {
  return Object.entries(RELICS).map(([name, desc]) => ({
    name,
    desc,
    synergyHint: getRelicSynergyHint([], name),
  }));
}
