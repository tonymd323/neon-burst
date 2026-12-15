import type { GameEvent, GameSnapshot } from '../game/types';
import { EQUIP_DEFS, HERO_DEFS } from '../game/meta';
import { STARTER_CORES } from '../game/perks';
import { TRAPS } from '../game/protocol';
import { drawHeroPortrait, type HeroMood } from '../render/heroArt';
import { box, label } from './wxViews';

type Ctx = CanvasRenderingContext2D;

const TAP_HOLD_MS = 360;
const ACTION_HERO = {
  wall_chain: 'inkling_ace',
  pierce: 'abyss_valkyrie',
  elite_hit: 'inferno_reaper',
} as const;

type HeroSnapshot = Pick<
  GameSnapshot,
  'heroId' | 'mode' | 'endlessAbyss' | 'wave' | 'overdriveReady' | 'victoryAchieved'
>;

interface HeroReaction {
  mood: HeroMood;
  priority: number;
  until: number;
  signature: boolean;
  bust: boolean;
  trap?: string;
}

export class HeroHud {
  private bounds: { x: number; y: number; size: number } | null = null;
  private touch: { id: number; at: number } | null = null;
  private reaction: HeroReaction | null = null;
  private nextTap = 0;
  private nextFlourish = 0;
  private aim: number | null = null;
  private snapshot: HeroSnapshot | null = null;
  private ownedCount = 0;
  private trialWave = 0;
  private waveStreak = 0;

  reset() {
    this.bounds = this.touch = this.aim = null;
    this.reaction = this.snapshot = null;
    this.nextTap = this.nextFlourish = this.ownedCount = this.trialWave = this.waveStreak = 0;
  }

  setAim(angle: number | null) { this.aim = angle; }
  beginFrame() { this.bounds = null; }
  get pressed() { return this.touch !== null; }

  begin(x: number, y: number, id: number) {
    const b = this.bounds;
    if (!b || this.touch || x < b.x || y < b.y || x > b.x + b.size || y > b.y + b.size) return false;
    this.touch = { id, at: Date.now() };
    return true;
  }

  end(id?: number) {
    if (!this.touch || (id !== undefined && this.touch.id !== id)) return;
    const now = Date.now();
    if (id !== undefined && this.bounds && now - this.touch.at < TAP_HOLD_MS && now >= this.nextTap) {
      this.react(now, 'proud', 850, 3, true, true);
      this.nextTap = now + 900;
    }
    this.touch = null;
  }

  private react(now: number, mood: HeroMood, duration: number, priority: number, signature = false, bust = false, trap?: string) {
    if (this.reaction && now < this.reaction.until && priority <= this.reaction.priority) return;
    this.reaction = { mood, priority, until: now + duration, signature, bust, trap };
  }

  private flourish(now: number, signature = false) {
    if (now < this.nextFlourish) return;
    const s = this.snapshot;
    const cooldown = !s?.endlessAbyss ? 900 : s.wave >= 30 ? 5000 : s.wave >= 20 ? 2600 : 1300;
    this.react(now, 'proud', 650, signature ? 2 : 1, signature);
    this.nextFlourish = now + cooldown;
  }

  event(e: GameEvent, firstCast: boolean) {
    const now = Date.now();
    const s = this.snapshot;
    const zen = s?.mode === 'zen';
    switch (e.type) {
      case 'core_damage':
        if (e.lost || (e.blocked && e.shieldLeft === 0)) {
          this.react(now, 'hurt', 950, 6, e.blocked > 0 && s?.heroId === 'gold_captain');
        } else if (e.blocked && s?.heroId === 'gold_captain') this.react(now, 'focus', 800, 5, true);
        break;
      case 'boss_phase':
        this.react(now, 'focus', 1100, 5);
        break;
      case 'overdrive_cast':
        this.react(now, 'power', firstCast ? 560 : 380, 4, true, firstCast);
        break;
      case 'tier_victory':
        this.react(now, 'victory', 2200, 8, true, true);
        break;
      case 'synergy_unlock':
        this.react(now, 'power', 1100, 4, true);
        break;
      case 'zen_shield':
        this.react(now, 'proud', 850, 3, true);
        break;
      case 'brick_destroy':
        if (zen && e.combo >= 8 && e.combo % 8 === 0) this.flourish(now);
        break;
      case 'brick_hit':
        if (s?.heroId === 'octo_punk' && e.crit) this.flourish(now, true);
        else if (zen && e.combo > 0 && e.combo % 12 === 0) this.flourish(now);
        break;
      case 'hero_action':
        if (s?.heroId === ACTION_HERO[e.action]) this.flourish(now, true);
        break;
      case 'wave_clear':
        if (s?.endlessAbyss && ++this.waveStreak % 3 === 0) this.flourish(now);
        break;
    }
  }

  private observe(s: GameSnapshot, now: number) {
    const previous = this.snapshot;
    const owned = s.protocol?.owned ?? [];
    if (previous) {
      if (!previous.overdriveReady && s.overdriveReady) {
        this.react(now, 'power', 750, 2, s.heroId === 'reef_tech');
      }
      if (s.endlessAbyss && s.trial && s.trialProgress >= s.trial.target && this.trialWave !== s.wave) {
        this.trialWave = s.wave;
        this.react(now, 'proud', 950, 3, true);
      }
      if (owned.length > this.ownedCount) {
        this.react(now, 'proud', 1100, 5, true, true, TRAPS[owned[owned.length - 1]!]?.icon);
      }
      if (!previous.victoryAchieved && s.victoryAchieved) {
        this.react(now, 'victory', 2200, 8, true, true);
      }
    }
    this.ownedCount = owned.length;
    const { heroId, mode, endlessAbyss, wave, overdriveReady, victoryAchieved } = s;
    this.snapshot = { heroId, mode, endlessAbyss, wave, overdriveReady, victoryAchieved };
  }

  draw(c: Ctx, s: GameSnapshot, x: number, y: number, size: number, reduced: boolean) {
    const now = Date.now();
    const h = HERO_DEFS[s.heroId];
    this.observe(s, now);
    if (s.phase === 'AIMING') this.bounds = { x, y, size };
    else this.bounds = this.touch = null;

    const danger = s.mode !== 'zen' && (s.coreHealth <= 1 || s.dangerWarning || s.bossChargingLine);
    const active = this.reaction && now < this.reaction.until ? this.reaction : null;
    const reaction = danger && active && (active.priority < 5 || active.trap) ? null : active;
    const tint = danger && reaction?.mood !== 'victory' ? '#ff657b' : h.accentHex;
    box(c, x, y, size, size, '#172340', tint, 9);
    drawHeroPortrait(c, h.id, x + 1, y + 1, size - 2, {
      mood: reaction?.mood ?? (this.aim !== null || danger ? 'focus' : 'idle'),
      reduced,
      time: now / 1000,
      closeUp: !(reaction?.bust && !reduced),
      signature: reaction?.signature,
      lookX: this.aim === null ? 0 : Math.cos(this.aim),
      lookY: this.aim === null ? 0 : Math.sin(this.aim),
    });
    if (reaction?.trap) {
      label(c, reaction.trap, x + size - 7, y + size - 8, 12, '#c4fff2', 'center', 12);
    } else if (s.wave === 15 && s.protocol?.inherited.length) {
      const { inherited, nodes } = s.protocol;
      const visible = new Set(nodes.filter((node) => !node.friendly && !node.broken).map((node) => node.id));
      const remaining = [...new Set(inherited)].filter((id) => visible.has(id));
      remaining.forEach((id, i) => {
        const icon = TRAPS[id]?.icon;
        if (icon) label(c, icon, x + size - 7 - i * 12, y + size - 8, 12, '#ffad90', 'center', 12);
      });
    }
  }

  detail(c:Ctx,s:GameSnapshot,w:number,top:number,reduced:boolean) {
    if (!this.touch || Date.now()-this.touch.at<TAP_HOLD_MS || s.phase!=='AIMING') return;
    const x=Math.max(8,(w-356)/2), width=w-x*2, h=HERO_DEFS[s.heroId], y=top+8;
    box(c,x,y,width,125,'#121832',h.accentHex,15);
    drawHeroPortrait(c,h.id,x+4,y+11,92,{mood:'proud',time:Date.now()/1000,reduced});
    label(c,h.name,x+100,y+22,15,h.accentHex,'left',width-108);
    label(c,EQUIP_DEFS[s.equippedWeapon].name,x+100,y+48,13,'#fff','left',width-108);
    label(c,s.mode==='zen'?'禅意泼墨 · 仅展示外观':h.passiveTitle+'  ·  '+(s.starterCore ? STARTER_CORES[s.starterCore].name : '基础形态'),x+100,y+72,12,'#b7cbee','left',width-108);
    label(c,s.mode==='zen'?'无限护盾':s.topPerksSummary || '尚未获得技能',x+16,y+105,12,'#e3edff','left',width-32);
  }
}
