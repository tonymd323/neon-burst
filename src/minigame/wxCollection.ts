import { HERO_DEFS, HERO_LIST } from '../game/meta';
import { protocolError, protocolHeat } from '../game/protocol';
import type { GameSnapshot, HeroId, StarterCoreId } from '../game/types';
import { drawHeroPortrait } from '../render/heroArt';
import { traceRoundedRect } from '../render/tileArt';
import type { WxRewardedAdManager } from './wxAd';
import { readWxText, writeWxText } from './wxCheckpoint';
import { action, box, label, type AddHit } from './wxViews';

type Ctx = CanvasRenderingContext2D;
const storeKey = 'neon_burst_wx_frames_v1';
const trialMs = 24 * 60 * 60 * 1000;
const frames = [
  { name: '原色', price: 0, light: '#a6bbdf', dark: '#334464' },
  { name: '潮汐电台', price: 80, light: '#5ff7e8', dark: '#197bab' },
  { name: '日冕飞翼', price: 150, light: '#ffe574', dark: '#e44a37' },
  { name: '星轨之冠', price: 240, light: '#e5b0ff', dark: '#7943db' },
] as const;
const ink = '#0b1125';
const text = '#d2dcfc';

interface Reward {
  runId: string;
  amount: number;
  doubled: boolean;
  bounty?: number;
}

interface Collection {
  crystals: number;
  owned: number[];
  equipped: number;
  trial?: { frame: number; until: number };
  rewards: Reward[];
  bounties?: Partial<Record<StarterCoreId, number[]>>;
}

const BOUNTY_HEATS = [0, 8, 16, 32, 40] as const;
const CORES: StarterCoreId[] = ['thunder_core', 'phantom_core', 'fusion_core'];

function validIndex(i: unknown): i is number {
  return typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < frames.length;
}

function readCollection(): Collection {
  try {
    const raw = JSON.parse(readWxText(storeKey) || 'null') as Collection | null;
    if (raw && Number.isSafeInteger(raw.crystals) && raw.crystals >= 0 &&
        Array.isArray(raw.owned) && raw.owned.includes(0) && raw.owned.every(validIndex) &&
        raw.owned.includes(raw.equipped) && Array.isArray(raw.rewards) &&
        raw.rewards.every(r => typeof r?.runId === 'string' && Number.isSafeInteger(r.amount) && r.amount > 0 &&
          (r.bounty === undefined || (Number.isSafeInteger(r.bounty) && r.bounty >= 0)))) {
      if (!raw.bounties || typeof raw.bounties !== 'object') raw.bounties = {};
      for (const core of CORES) {
        const claimed = raw.bounties[core];
        raw.bounties[core] = Array.isArray(claimed)
          ? BOUNTY_HEATS.filter(heat => claimed.includes(heat)) : [];
      }
      if (!validIndex(raw.trial?.frame) || !Number.isFinite(raw.trial!.until)) delete raw.trial;
      return raw;
    }
  } catch { /* Invalid local cosmetics never block a run. */ }
  return { crystals: 0, owned: [0], equipped: 0, rewards: [] };
}

// Use a 100-unit stage for both the 30px in-game badge and full-size preview.
// All decoration stays at the outer rim, leaving the eyes and mouth clear.
function paintFrame(c: Ctx, type: number, id: HeroId, x: number, y: number, size: number, reduced: boolean) {
  if (!type || size <= 0) return;
  const frame = frames[type];
  const glint = reduced ? 1 : 1 + .13 * Math.sin(Date.now() / 525);
  c.save();
  c.translate(x, y);
  c.scale(size / 100, size / 100);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const line = (path: number[], color: string, width: number) => {
    c.beginPath();
    c.moveTo(path[0], path[1]);
    for (let i = 2; i < path.length; i += 2) c.lineTo(path[i], path[i + 1]);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  };
  const gem = (a: number, b: number, radius: number, color: string) => {
    c.beginPath();
    c.moveTo(a, b - radius);
    c.lineTo(a + .73 * radius, b);
    c.lineTo(a, b + radius);
    c.lineTo(a - .73 * radius, b);
    c.closePath();
    c.lineWidth = 1.4;
    c.strokeStyle = ink;
    c.stroke();
    c.fillStyle = color;
    c.fill();
  };
  const radius = type === 2 ? 10 : type === 1 ? 19 : 28;
  traceRoundedRect(c, 1, 1, 98, 98, radius);
  c.strokeStyle = ink; c.lineWidth = 6.8; c.stroke();
  c.strokeStyle = frame.dark; c.lineWidth = 4; c.stroke();
  c.strokeStyle = frame.light; c.lineWidth = 1.4; c.stroke();
  const accent = HERO_DEFS[id].accentHex;
  if (type === 1) {
    for (let i = 0; i < 4; i++) {
      line([1, 40, 1, 20, 19, 1, 32, 1], ink, 7);
      line([1, 40, 1, 20, 19, 1, 32, 1], frame.light, 3.6);
      line([6, 32, 6, 22, 21, 6, 28, 6], '#e1ffff', 1.6);
      gem(1, 40, 4.4, accent);
      c.translate(100, 0); c.rotate(Math.PI / 2);
    }
    line([40, 98, 45, 98, 48, 92, 52, 101, 55, 98, 60, 98], ink, 5);
    line([40, 98, 45, 98, 48, 92, 52, 101, 55, 98, 60, 98], frame.light, 2.2);
  } else if (type === 2) {
    for (let i = 0; i < 2; i++) {
      const wing = [33, 98, 12, 98, 0, 86, -3, 69, 10, 81, 5, 67, 19, 86];
      line(wing, ink, 6.3); line(wing, frame.light, 3.2);
      line([0, 29, 0, 11, 10, 1, 20, 1], '#fff5d0', 2.8);
      gem(12, 89, 5, '#ff852b');
      c.translate(100, 0); c.scale(-1, 1);
    }
    line([33, 96, 41, 92, 50, 98, 59, 92, 67, 96], frame.light, 3.5);
    gem(50, 96, 7.5 * glint, frame.light);
    gem(50, 96, 4, accent);
  } else {
    for (let i = 0; i < 2; i++) {
      c.beginPath();
      c.moveTo(-2, 58); c.quadraticCurveTo(-9, -1, 46, 5);
      c.strokeStyle = '#9cdaff'; c.lineWidth = 2.3; c.stroke();
      gem(1, 24, 7 * glint, '#fbf3ff');
      gem(13, 7, 5, frame.light);
      gem(8, 16, 2.8, accent);
      c.translate(100, 100); c.rotate(Math.PI);
    }
    line([34, 0, 42, 6, 50, -2, 58, 6, 66, 0], ink, 6);
    line([34, 0, 42, 6, 50, -2, 58, 6, 66, 0], frame.light, 3);
    gem(50, 3, 7, '#fef4ff');
    gem(50, 3, 3.8, frame.dark);
  }
  c.restore();
}

export class WxCollection {
  // Lazy loading is important as the wx storage shim starts after module import.
  private loaded?: Collection;
  private get state() { return this.loaded ?? (this.loaded = readCollection()); }
  private selected?: number;
  private model?: HeroId;
  private noteUntil = 0;

  private commit(value: Collection): boolean {
    // Store the balance change and the receipt together before updating the UI.
    if (!writeWxText(storeKey, JSON.stringify(value))) {
      this.noteUntil = Date.now() + 2500;
      return false;
    }
    this.loaded = value;
    return true;
  }

  get balance(): number { return this.state.crystals; }
  get equipped(): number {
    const trial = this.state.trial;
    return trial && trial.until > Date.now() ? trial.frame : this.state.equipped;
  }

  grantRun(s: GameSnapshot, runId: string): number {
    const p = s.protocol;
    if (!runId || !p || s.assisted || p.config.practice || s.mode !== 'roguelite' ||
        !Number.isInteger(s.wave) || s.wave < 6 || s.wave > 15 ||
        (s.phase !== 'GAME_OVER' && s.phase !== 'VICTORY_PROMPT') ||
        protocolError(p.config) || protocolHeat(p.config) !== p.heat) return 0;
    const state = this.state;
    if (state.rewards.some(r => r.runId === runId)) return 0;
    const cleared = s.wave === 15 && s.victoryAchieved && s.coreHealth > 0;
    const amount = 4 + (s.wave > 10 ? 4 : 0) + (cleared ? 8 + Math.floor(p.heat / 2) : 0);
    const core = s.starterCore && CORES.includes(s.starterCore) ? s.starterCore : null;
    const claimed = core ? state.bounties?.[core] ?? [] : [];
    const newlyClaimed = cleared && core
      ? BOUNTY_HEATS.filter(heat => p.heat >= heat && !claimed.includes(heat)) : [];
    const bounty = newlyClaimed.length * 5;
    const bounties = core && newlyClaimed.length
      ? { ...state.bounties, [core]: [...claimed, ...newlyClaimed] }
      : state.bounties;
    const rewards = [{ runId, amount, doubled: false, bounty }, ...state.rewards.slice(0, 63)];
    return this.commit({ ...state, bounties, rewards, crystals: state.crystals + amount + bounty }) ? amount : 0;
  }

  getRunReward(runId: string): number {
    const r = this.state.rewards.find(r => r.runId === runId);
    return r ? r.amount * (r.doubled ? 2 : 1) : 0;
  }

  getNextBounty(core: StarterCoreId): number | null {
    const claimed = this.state.bounties?.[core] ?? [];
    return BOUNTY_HEATS.find(heat => !claimed.includes(heat)) ?? null;
  }

  getRunBounty(runId: string): number {
    return this.state.rewards.find(reward => reward.runId === runId)?.bounty ?? 0;
  }

  canBonus(ads: WxRewardedAdManager, runId: string): boolean {
    const reward = this.state.rewards[0];
    return Boolean(reward && reward.runId === runId && !reward.doubled && ads.canShow('protocol_loot'));
  }

  async showBonus(ads: WxRewardedAdManager, runId: string): Promise<boolean> {
    if (!this.canBonus(ads, runId)) return false;
    return ads.show('protocol_loot', () => {
      const { rewards, crystals } = this.state;
      const first = rewards[0];
      if (!first || first.runId !== runId || first.doubled) return false;
      return this.commit({
        ...this.state,
        crystals: crystals + first.amount,
        rewards: [{ ...first, doubled: true }, ...rewards.slice(1)],
      });
    });
  }

  equip(index: number): boolean {
    if (!validIndex(index)) return false;
    const { owned, crystals } = this.state;
    const unlocked = owned.includes(index);
    const cost = unlocked ? 0 : frames[index].price;
    if (cost > crystals) return false;
    return this.commit({
      ...this.state, equipped: index, trial: undefined, crystals: crystals - cost,
      owned: unlocked ? owned : [...owned, index],
    });
  }

  async tryFrame(ads: WxRewardedAdManager, index: number): Promise<boolean> {
    if (!validIndex(index) || this.state.owned.includes(index) || this.equipped === index) return false;
    return ads.show('skin_trial', () => {
      if (this.equipped === index || this.state.owned.includes(index)) return false;
      return this.commit({ ...this.state, trial: { frame: index, until: Date.now() + trialMs } });
    });
  }

  grantBonusCrystals(amount: number): boolean {
    if (!Number.isSafeInteger(amount) || amount <= 0) return false;
    return this.commit({ ...this.state, crystals: this.state.crystals + amount });
  }

  drawFrame(c: Ctx, heroId: HeroId, x: number, y: number, size: number, reduced = false) {
    paintFrame(c, this.equipped, heroId, x, y, size, reduced);
  }

  drawCollection(c: Ctx, add: AddHit, close: () => void, ads: WxRewardedAdManager,
    heroId: HeroId = 'inkling_ace', reduced = false, openCareer?: () => void, careerBadge = 0) {
    const id = this.model ?? heroId;
    const index = this.selected ?? this.equipped;
    const frame = frames[index];
    const owns = this.state.owned.includes(index);
    const active = index === this.equipped;
    const canTrial = !owns && !active && ads.canShow('skin_trial');
    c.save();
    const bg = c.createLinearGradient(0, 0, 390, 610);
    bg.addColorStop(0, '#292c52'); bg.addColorStop(.5, '#161932'); bg.addColorStop(1, '#0f152c');
    box(c, 7, 8, 386, 624, bg, '#42507b', 22);
    box(c, 22, 27, 5, 21, frame.light, undefined, 2);
    label(c, '逆火收藏', 36, 38, 20);
    if (openCareer) {
      action(c, add, 134, 21, 100, 32, careerBadge > 0 ? `成就 (${careerBadge})` : '生涯成就', openCareer,
        careerBadge > 0 ? '#c4ff28' : '#253258', careerBadge > 0 ? ink : '#ffdf6b', 11.5);
    }
    label(c, '晶核 ' + this.balance, 328, 38, 14, '#ffd57a', 'right', 88);
    action(c, add, 338, 19, 38, 36, '×', () => {
      this.selected = undefined; this.model = undefined; close();
    }, '#313956', '#fff', 21);

    const halo = c.createRadialGradient(200, 178, 12, 200, 178, 197);
    halo.addColorStop(0, frame.dark); halo.addColorStop(1, ink);
    box(c, 21, 68, 358, 247, halo, '#343e64', 16);
    const profile = HERO_DEFS[id];
    const portrait = (x: number, y: number, size: number, art: number) => {
      c.save();
      traceRoundedRect(c, x, y, size, size, size * .18);
      c.fillStyle = '#171e3c'; c.fill(); c.clip();
      drawHeroPortrait(c, id, x, y, size, { mood: 'proud', time: Date.now()/1000, reduced, closeUp: true });
      c.restore();
      paintFrame(c, art, id, x, y, size, reduced);
    };
    portrait(111, 89, 178, index);
    label(c, profile.name, 200, 291, 15, profile.accentHex, 'center', 260);
    const cycle = (step: number) => {
      const h = HERO_LIST.findIndex(hero => hero.id === id);
      this.model = HERO_LIST[(h + step + HERO_LIST.length) % HERO_LIST.length].id;
    };
    action(c, add, 30, 157, 44, 46, '‹', () => cycle(-1), '#293653', '#fff', 23);
    action(c, add, 326, 157, 44, 46, '›', () => cycle(1), '#293653', '#fff', 23);

    frames.forEach((f, i) => {
      const x = 21 + i * 91;
      const selected = i === index;
      box(c, x, 331, 85, 116, selected ? '#32385a' : '#1c2440', selected ? f.light : '#31395b', 12);
      portrait(x + 19, 342, 47, i);
      label(c, f.name, x + 42, 407, 12, '#fff', 'center', 78);
      const owned = this.state.owned.includes(i);
      const state = i === this.equipped ? owned ? '已佩戴' : '试用中' : owned ? '已拥有' : f.price + ' 晶核';
      label(c, state, x + 42, 429, 11.5, f.light, 'center', 78);
      add(x, 331, 85, 116, () => { this.selected = i; });
    });

    const short = Math.max(0, frame.price - this.balance);
    const hint = this.noteUntil > Date.now() ? '暂时无法保存，请稍后重试'
      : active && !owns ? '试用剩余 ' + Math.ceil((this.state.trial!.until - Date.now()) / 60000) + ' 分钟'
      : !owns && short ? '还差 ' + short + ' 晶核' : frame.name;
    label(c, hint, 200, 480, 16, frame.light, 'center');
    label(c, '正式逆火挑战击败首领可获得晶核', 200, 506, 12, text, 'center');
    const canBuy = !ads.isShowing() && (owns ? !active : !short);
    const title = owns ? active ? '已佩戴' : '佩戴' : '兑换并佩戴  ·  ' + frame.price + ' 晶核';
    action(c, add, 22, 535, 356, 42, title, canBuy ? () => { this.equip(index); } : null, frame.light, ink, 15);
    if (canTrial) {
      action(c, add, 22, 582, 356, 36, '观看视频 · 试用 24 小时', () => { void this.tryFrame(ads, index); });
    } else {
      action(c, add, 22, 582, 356, 36, '返回', () => { this.selected = undefined; this.model = undefined; close(); });
    }
    c.restore();
  }
}

export const wxCollection = new WxCollection();
