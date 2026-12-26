import {body,DECK,fit,hitButton,panel,text as deckText,type Deck} from './wxPanelKit';
import { icon, surface } from './wxChrome';
import { getArtImage } from '../render/artAssets';
import { HERO_DEFS, HERO_LIST } from '../game/meta';
import { protocolError, protocolHeat } from '../game/protocol';
import type { GameSnapshot, HeroId, StarterCoreId } from '../game/types';
import { drawHeroPortrait } from '../render/heroArt';
import { traceRoundedRect } from '../render/tileArt';
import type { WxRewardedAdManager } from './wxAd';
import { writeWxText } from './wxCheckpoint';
import { getWx } from './wxShim';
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
  /** Private guest receipts, committed with the balance. Old saves omit this. */
  careerClaimReceipts?: string[];
}

const BOUNTY_HEATS = [0, 8, 16, 32, 40] as const;
const CORES: StarterCoreId[] = ['thunder_core', 'phantom_core', 'fusion_core'];

function validIndex(i: unknown): i is number {
  return typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < frames.length;
}

// A refused read must never masquerade as a new player's empty wallet.
function frameSlot(): string | null | undefined {
  try {
    const wx = getWx();
    if (!wx) return globalThis.localStorage?.getItem(storeKey);
    if (!wx.getStorageSync) return undefined;
    const raw = wx.getStorageSync(storeKey);
    return raw === '' || raw === undefined ? null : typeof raw === 'string' ? raw : undefined;
  } catch { return undefined; }
}

const emptyCollection = (): Collection => ({ crystals: 0, owned: [0], equipped: 0, rewards: [] });
function readCollection(text: ReturnType<typeof frameSlot>): Collection | null {
  if (text === null) return emptyCollection();
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as Collection | null;
    if (raw && Number.isSafeInteger(raw.crystals) && raw.crystals >= 0 &&
        Array.isArray(raw.owned) && raw.owned.includes(0) && raw.owned.every(validIndex) &&
        raw.owned.includes(raw.equipped) && Array.isArray(raw.rewards) &&
        (!('careerClaimReceipts' in raw) || (Array.isArray(raw.careerClaimReceipts) &&
          raw.careerClaimReceipts.every(id => typeof id === 'string' && /^[a-z0-9_]{1,48}$/.test(id)))) &&
        raw.rewards.every(r => typeof r?.runId === 'string' && Number.isSafeInteger(r.amount) && r.amount > 0 &&
          (r.bounty === undefined || (Number.isSafeInteger(r.bounty) && r.bounty >= 0)))) {
      if (raw.bounties !== undefined && (!raw.bounties || typeof raw.bounties !== 'object' || Array.isArray(raw.bounties))) return null;
      raw.bounties ??= {};
      for (const core of CORES) {
        const claimed = raw.bounties[core];
        if (claimed !== undefined && (!Array.isArray(claimed) || !claimed.every(Number.isSafeInteger))) return null;
      }
      if (!validIndex(raw.trial?.frame) || !Number.isFinite(raw.trial!.until)) delete raw.trial;
      return raw;
    }
  } catch { /* Invalid local cosmetics never block a run. */ }
  return null;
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
  private observed?: string | null;
  private blocked = false;
  private changed = false;
  private get state() {
    if (!this.loaded) this.refresh();
    return this.loaded ?? (this.loaded = emptyCollection());
  }
  // Credits use the latest valid wallet. A pending purchase or other staged
  // change must be confirmed again if the balance/ownership has changed.
  private refresh(confirm = false): boolean {
    const raw = frameSlot();
    if (this.loaded && !this.blocked && raw === this.observed) return true;
    const value = raw === null && this.observed != null ? null : readCollection(raw);
    this.blocked = value === null;
    if (!value) return false;
    this.changed = confirm && !!this.loaded;
    this.loaded = value;
    this.observed = raw;
    if (this.changed) this.noteUntil = Date.now() + 2500;
    return !this.changed;
  }
  private selected?: number;
  private model?: HeroId;
  private noteUntil = 0;

  private commit(value: Collection): boolean {
    if (!this.refresh(true)) return false;
    this.changed = false;
    // Store the balance change and the receipt together before updating the UI.
    if (!Number.isSafeInteger(value.crystals) || value.crystals < 0) {
      this.noteUntil=Date.now()+2500;
      return false;
    }
    const encoded=JSON.stringify(value);
    writeWxText(storeKey, encoded);
    if (frameSlot() !== encoded) {
      this.noteUntil = Date.now() + 2500;
      return false;
    }
    this.loaded = value;
    this.observed = encoded;
    this.noteUntil = 0;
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
    if (!this.refresh()) return 0;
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

  /** Retry a career claim safely even if the separate achievement status
   * write failed. The current entitlement is still checked by WxCareer. */
  grantCareerCrystals(id:string,amount:number):boolean {
    if(!/^[a-z0-9_]{1,48}$/.test(id)||!Number.isSafeInteger(amount)||amount<=0)return false;
    if (!this.refresh()) return false;
    const {crystals,careerClaimReceipts:stored}=this.state;
    const receipts=Array.isArray(stored)?stored.filter(id=>typeof id==='string'&&/^[a-z0-9_]{1,48}$/.test(id)):[];
    if(receipts.includes(id))return true;
    if(!Number.isSafeInteger(crystals+amount))return false;
    return this.commit({...this.state,crystals:crystals+amount,careerClaimReceipts:[...new Set([...receipts,id])]});
  }

  grantBonusCrystals(amount: number): boolean {
    if (!Number.isSafeInteger(amount) || amount <= 0) return false;
    return this.commit({ ...this.state, crystals: this.state.crystals + amount });
  }

  drawFrame(c: Ctx, heroId: HeroId, x: number, y: number, size: number, reduced = false) {
    paintFrame(c, this.equipped, heroId, x, y, size, reduced);
  }

  drawResponsive(d:Deck,close:()=>void,ads:WxRewardedAdManager,
    heroId:HeroId,reduced:boolean,openCareer:()=>void,careerBadge:number,openMarks?:()=>void,nextProtocol?:()=>void,time=0) {
    const {c,w,h,add}=d;
    const id=this.model??heroId, index=this.selected??this.equipped;
    const f=frames[index], owns=this.state.owned.includes(index), active=index===this.equipped;
    const finish=()=>{ this.selected=undefined;this.model=undefined;close(); };
    panel(d,'逆火收藏',finish,f.light);
    icon(c,'stars',26,73,23,DECK.gold,true);
    fit(c,'晶核 '+this.balance,45,73,w-179,15,DECK.gold);
    hitButton(d,w-124,52,112,44,careerBadge?'成就 ('+careerBadge+')':'生涯成就',openCareer,DECK.tile,DECK.aqua,13);
    const canTrial=!owns&&!active&&ads.canShow('skin_trial');
    const pz=Math.max(56,Math.min(126,h-350)), py=103;
    const px=(w-pz)/2;
    const sky=getArtImage('skyline');
    c.save();traceRoundedRect(c,12,py,w-24,pz+13,13);c.clip();
    c.fillStyle=f.dark;c.fillRect(12,py,w-24,pz+13);
    if(sky){
      c.globalAlpha=.58;
      const width=w-10, height=width*sky.height/sky.width;
      c.drawImage(sky,5+Math.sin(time*.58)*5,py+pz+13-height,width,height);
    }
    c.globalAlpha=.55;
    const rim=c.createRadialGradient(w/2,py+pz/2,4,w/2,py+pz/2,w*.55);
    rim.addColorStop(0,f.light);rim.addColorStop(.65,f.dark);rim.addColorStop(1,'#09152d');
    c.fillStyle=rim;c.fillRect(12,py,w-24,pz+13);c.restore();
    const portrait=(type:number,x:number,y:number,size:number)=>{
      c.save();traceRoundedRect(c,x,y,size,size,size*.18);c.fillStyle='#171e3c';c.fill();c.clip();
      drawHeroPortrait(c,id,x,y,size,{mood:'proud',time:size>44?time:0,reduced:reduced||size<=44,closeUp:true});
      c.restore();paintFrame(c,type,id,x,y,size,reduced);
    };
    portrait(index,px,py+6,pz);
    const change=(step:number)=>{
      const i=HERO_LIST.findIndex(v=>v.id===id);
      this.model=HERO_LIST[(i+step+HERO_LIST.length)%HERO_LIST.length]!.id;
    };
    const arrowsY=py+Math.max(8,(pz-44)/2);
    hitButton(d,20,arrowsY,44,44,'‹',()=>change(-1));
    hitButton(d,w-64,arrowsY,44,44,'›',()=>change(1));
    const y=py+pz+25,cw=(w-42)/4;
    frames.forEach((car,i)=>{
      const x=12+i*(cw+6), held=this.state.owned.includes(i), here=i===this.equipped;
      surface(c,x,y,cw,76,10,index===i?'#35405e':DECK.tile,index===i?car.light:DECK.border,index===i?1.7:1);
      if(index===i)surface(c,x+cw*.33,y-1,cw*.34,2.5,1,car.light);
      portrait(i,x+(cw-28)/2,y+5,28);
      deckText(c,car.name,x+cw/2,y+44,12,DECK.text,'center');
      deckText(c,here?(held?'已佩戴':'试用中'):held?'已拥有':car.price+' 晶核',x+cw/2,y+64,11.5,car.light,'center');
      add(x,y,cw,76,()=>{this.selected=i;});
    });
    const short=Math.max(0,f.price-this.balance);
    const reach=openMarks&&active&&owns?frames.find((row,i)=>!this.state.owned.includes(i)&&row.price<=this.balance):null;
    const hint=this.blocked?'未能读取收藏，原记录已保留':this.noteUntil>Date.now()?
      this.changed?'余额已更新，请重新确认':'暂时无法保存，请稍后重试':reach?'可兑换「'+reach.name+'」':
      active&&!owns&&this.state.trial?'试用剩余 '+Math.ceil((this.state.trial.until-Date.now())/60000)+' 分钟':
      !owns&&short?'还差 '+short+' 晶核':'';
    if(!owns&&short){
      const width=Math.min((w-28)*.34,112);
      surface(c,w-14-width,y+90,width,5,2,'#344975');
      if(this.balance)surface(c,w-14-width,y+90,width*this.balance/f.price,5,2,f.light);
      fit(c,hint,14,y+93,w-36-width,13,f.light);
    }else fit(c,hint,14,y+93,w-28,13,f.light);
    if(h-137>y+111||(!hint&&h-y>=211))body(c,nextProtocol?'正式逆火到第 6 波起，结算得晶核':'通关危机 V 解锁逆火，打到第 6 波可得晶核',
      14,h-137,w-28,12,DECK.muted,2);
    const buy=owns?active?'已佩戴':'佩戴':'兑换并佩戴 · '+f.price+' 晶核';
    hitButton(d,13,h-100,w-26,44,buy,!ads.isShowing()&&(owns?!active:!short)?()=>{this.equip(index);}:null,
      f.light,DECK.ink,14);
    const side=(w-34)/2;
    if(canTrial)hitButton(d,13,h-51,w-26,44,'观看视频 · 试用 24 小时',()=>{void this.tryFrame(ads,index);});
    else if(openMarks&&nextProtocol){
      hitButton(d,13,h-51,side,44,'挑战纪念',openMarks);
      hitButton(d,21+side,h-51,side,44,'再战逆火悬赏',nextProtocol,DECK.tile,DECK.aqua,13);
    }else{
      hitButton(d,13,h-51,side,44,'返回',finish);
      if(openMarks||nextProtocol)hitButton(d,21+side,h-51,side,44,openMarks?'挑战纪念':'再战逆火悬赏',
        openMarks??nextProtocol??null,DECK.tile,DECK.aqua,13);
    }
  }

  drawCollection(c: Ctx, add: AddHit, close: () => void, ads: WxRewardedAdManager,
    heroId: HeroId = 'inkling_ace', reduced = false, openCareer?: () => void, careerBadge = 0, openMarks?: () => void, nextProtocol?:()=>void) {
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
    const reachable = openMarks && active && owns
      ? frames.find((f, i) => !this.state.owned.includes(i) && f.price <= this.balance) : null;
    const hint = this.blocked ? '未能读取收藏，原记录已保留'
      : this.noteUntil > Date.now() ? this.changed ? '余额已更新，请重新确认' : '暂时无法保存，请稍后重试'
      : active && !owns ? '试用剩余 ' + Math.ceil((this.state.trial!.until - Date.now()) / 60000) + ' 分钟'
      : !owns && short ? '还差 ' + short + ' 晶核'
      : reachable ? '可兑换「' + reachable.name + '」' : frame.name;
    label(c, hint, 200, 480, 16, frame.light, 'center');
    label(c, nextProtocol ? '正式逆火到第 6 波起，结算得晶核'
      : openMarks ? '通关危机 V 解锁逆火，打到第 6 波可得晶核' : '正式逆火挑战击败首领可获得晶核',
      200, 506, 12, text, 'center');
    const canBuy = !ads.isShowing() && (owns ? !active : !short);
    const title = owns ? active ? '已佩戴' : '佩戴' : '兑换并佩戴  ·  ' + frame.price + ' 晶核';
    action(c, add, 22, 535, 356, 42, title, canBuy ? () => { this.equip(index); } : null, frame.light, ink, 15);
    if (canTrial) {
      action(c, add, 22, 582, 356, 36, '观看视频 · 试用 24 小时', () => { void this.tryFrame(ads, index); });
    } else {
      action(c, add, 22, 582, nextProtocol?82:openMarks?170:356, 36, '返回', () => { this.selected = undefined; this.model = undefined; close(); });
      if(openMarks)action(c,add,nextProtocol?112:202,582,nextProtocol?111:176,36,'挑战纪念',openMarks,'#463758','#ffe4ae',13);
      if(nextProtocol)action(c,add,232,582,146,36,'再战逆火悬赏',nextProtocol,'#543b3e','#ffdcbd',13);
    }
    c.restore();
  }
}

export const wxCollection = new WxCollection();
