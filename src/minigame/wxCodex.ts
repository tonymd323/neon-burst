import {
  BOSS_GUIDES,
  RELIC_SYNERGIES,
  TRAP_DETAILS,
  getActiveRelicSynergies,
  getAllRelicsWithMeta,
  getContractSummaryList,
  getOathSummaryList,
} from '../game/mechanics';
import { BUFFS } from '../game/protocol';
import { BOARD_HEIGHT, BOARD_WIDTH, type GameSnapshot } from '../game/types';
import { action, box, label, type AddHit } from './wxViews';

type Ctx = CanvasRenderingContext2D;

export type CodexCategory = 'bosses' | 'traps' | 'relics' | 'contracts';

export class UnifiedCodexView {
  private category: CodexCategory = 'traps';
  private page = 0;

  setCategory(cat: CodexCategory): void {
    this.category = cat;
    this.page = 0;
  }

  getCategory(): CodexCategory {
    return this.category;
  }

  draw(
    ctx: Ctx,
    snapshot: GameSnapshot,
    addHit: AddHit,
    close: () => void,
    onOpenClassicMonsters?: () => void,
  ): void {
    const bg = ctx.createLinearGradient(8, 10, 390, 620);
    bg.addColorStop(0, '#222848');
    bg.addColorStop(0.5, '#131932');
    bg.addColorStop(1, '#0f142b');
    box(ctx, 8, 10, BOARD_WIDTH - 16, BOARD_HEIGHT - 20, bg, '#3f5282', 20);
    box(ctx, 22, 26, 5, 20, '#58f8e0', undefined, 2);
    label(ctx, '速查图鉴', 36, 36, 19, '#ffffff', 'left', 160);

    if (onOpenClassicMonsters) {
      action(ctx, addHit, 224, 21, 106, 30, '基础怪&羁绊 ›', onOpenClassicMonsters, '#233056', '#8ef6ff', 11.5);
    }
    action(ctx, addHit, 340, 20, 38, 32, '×', close, '#313956', '#ffffff', 19);

    const tabs: Array<{ id: CodexCategory; label: string }> = [
      { id: 'traps', label: '机关' },
      { id: 'bosses', label: '首领' },
      { id: 'relics', label: '遗物' },
      { id: 'contracts', label: '契约' },
    ];
    const tabW = 84;
    const tabGap = 8;
    tabs.forEach((t, i) => {
      const tx = 20 + i * (tabW + tabGap);
      const active = this.category === t.id;
      action(
        ctx,
        addHit,
        tx,
        62,
        tabW,
        30,
        t.label,
        () => this.setCategory(t.id),
        active ? '#58f8e0' : '#212a4b',
        active ? '#101426' : '#c8d6f6',
        12.5,
      );
    });

    if (this.category === 'traps') {
      this.drawTraps(ctx, snapshot, addHit);
    } else if (this.category === 'bosses') {
      this.drawBosses(ctx, snapshot, addHit);
    } else if (this.category === 'relics') {
      this.drawRelics(ctx, snapshot, addHit);
    } else {
      this.drawContracts(ctx, snapshot, addHit);
    }
  }

  private drawPager(ctx: Ctx, totalPages: number, addHit: AddHit): number {
    const page = Math.max(0, Math.min(this.page, totalPages - 1));
    this.page = page;
    const py = BOARD_HEIGHT - 54;
    action(ctx, addHit, 22, py, 94, 32, '‹ 上一页', page > 0 ? () => { this.page = page - 1; } : null, '#243054', '#ffffff', 12);
    label(ctx, `${page + 1} / ${totalPages}`, BOARD_WIDTH / 2, py + 16, 12.5, '#b8c9ec', 'center');
    action(ctx, addHit, BOARD_WIDTH - 116, py, 94, 32, '下一页 ›', page < totalPages - 1 ? () => { this.page = page + 1; } : null, '#243054', '#ffffff', 12);
    return page;
  }

  private drawTraps(ctx: Ctx, snapshot: GameSnapshot, addHit: AddHit): void {
    const p = snapshot.protocol;
    const deckSet = new Set(p?.deck ?? []);
    const ownedSet = new Set(p?.owned ?? []);
    const inheritedSet = new Set(p?.inherited ?? []);

    const all = Object.values(TRAP_DETAILS).sort((a, b) => {
      const aScore = (ownedSet.has(a.id) ? 3 : inheritedSet.has(a.id) ? 2 : deckSet.has(a.id) ? 1 : 0);
      const bScore = (ownedSet.has(b.id) ? 3 : inheritedSet.has(b.id) ? 2 : deckSet.has(b.id) ? 1 : 0);
      return bScore - aScore;
    });

    const perPage = 5;
    const totalPages = Math.max(1, Math.ceil(all.length / perPage));
    const page = this.drawPager(ctx, totalPages, addHit);
    const slice = all.slice(page * perPage, page * perPage + perPage);

    let y = 102;
    for (const trap of slice) {
      const isOwned = ownedSet.has(trap.id);
      const isInherited = inheritedSet.has(trap.id);
      const inDeck = deckSet.has(trap.id);
      const border = isOwned ? '#58f8e0' : isInherited ? '#ff6c6c' : inDeck ? '#ffcf66' : '#32406a';
      box(ctx, 20, y, 360, 86, '#18213e', border, 11);

      box(ctx, 28, y + 12, 40, 40, '#0f162e', border, 9);
      label(ctx, trap.icon, 48, y + 32, 20, border === '#32406a' ? '#9bb2e0' : border, 'center', 34);

      label(ctx, trap.name, 78, y + 20, 14, '#ffffff', 'left', 160);
      const badge = isOwned ? '已收编' : isInherited ? '首领继承' : inDeck ? '本局' : trap.danger === 'high' ? '高危' : '';
      if (badge) {
        const badgeColor = isOwned ? '#58f8e0' : isInherited || trap.danger === 'high' ? '#ff8b78' : '#ffd87a';
        label(ctx, badge, 370, y + 20, 11, badgeColor, 'right', 70);
      }

      label(ctx, `敌：${trap.enemyEffect}`, 78, y + 43, 12, '#ff9f8f', 'left', 292);
      label(ctx, `友：${trap.friendlyEffect}`, 78, y + 66, 12, '#6efbe6', 'left', 292);
      y += 93;
    }
  }

  private drawBosses(ctx: Ctx, snapshot: GameSnapshot, addHit: AddHit): void {
    const perPage = 3;
    const totalPages = Math.max(1, Math.ceil(BOSS_GUIDES.length / perPage));
    const page = this.drawPager(ctx, totalPages, addHit);
    const slice = BOSS_GUIDES.slice(page * perPage, page * perPage + perPage);

    let y = 102;
    for (const boss of slice) {
      const current = snapshot.protocol && snapshot.wave === boss.wave;
      box(ctx, 20, y, 360, 148, current ? '#2a1d3b' : '#18213e', current ? '#ff5d7d' : '#3a4a75', 13);
      label(ctx, boss.name, 32, y + 22, 15.5, '#ffffff', 'left', 190);
      label(ctx, current ? '当前遭遇' : boss.subtitle, 368, y + 22, 11.5, '#ff9aa8', 'right', 145);

      label(ctx, `机制：${boss.coreMechanic}`, 32, y + 50, 12.5, '#edf3ff', 'left', 336);
      label(ctx, `阶段：${boss.phases.join(' / ')}`, 32, y + 76, 11.5, '#c6d5f6', 'left', 336);
      label(ctx, boss.extremeChange, 32, y + 101, 11.5, '#f0a6ff', 'left', 336);
      label(ctx, `✓ ${boss.counterTip}`, 32, y + 127, 12.5, '#c4ff6b', 'left', 336);
      y += 156;
    }
  }

  private drawRelics(ctx: Ctx, snapshot: GameSnapshot, addHit: AddHit): void {
    const owned = new Set(snapshot.protocol?.relics ?? []);
    const activeSyns = new Set(getActiveRelicSynergies(snapshot.protocol?.relics ?? []).map(s => s.id));

    const items: Array<{ kind: 'syn' | 'relic'; title: string; tag: string; desc: string; extra: string; active: boolean }> = [
      ...RELIC_SYNERGIES.map(s => ({
        kind: 'syn' as const,
        title: `★ ${s.name}`,
        tag: activeSyns.has(s.id) ? '已激活' : `${s.relics[0]}+${s.relics[1]}`,
        desc: s.desc,
        extra: '',
        active: activeSyns.has(s.id),
      })),
      ...getAllRelicsWithMeta().map(r => ({
        kind: 'relic' as const,
        title: r.name,
        tag: owned.has(r.name) ? '已持有' : '遗物',
        desc: r.desc,
        extra: r.synergyHint ?? '',
        active: owned.has(r.name),
      })),
    ];

    const perPage = 6;
    const totalPages = Math.max(1, Math.ceil(items.length / perPage));
    const page = this.drawPager(ctx, totalPages, addHit);
    const slice = items.slice(page * perPage, page * perPage + perPage);

    let y = 102;
    for (const item of slice) {
      const border = item.active ? '#c4ff28' : item.kind === 'syn' ? '#ffcf66' : '#354572';
      box(ctx, 20, y, 360, 72, item.active ? '#1d2f45' : '#18213e', border, 10);
      label(ctx, item.title, 30, y + 19, 13.5, item.kind === 'syn' ? '#ffdf78' : '#ffffff', 'left', 175);
      label(ctx, item.tag, 370, y + 19, 11, item.active ? '#c4ff28' : '#96b4e8', 'right', 165);
      label(ctx, item.desc, 30, y + 44, 12, '#e8f0ff', 'left', 340);
      if (item.extra) label(ctx, item.extra, 30, y + 61, 10.5, '#8ef6ff', 'left', 340);
      y += 78;
    }
  }

  private drawContracts(ctx: Ctx, snapshot: GameSnapshot, addHit: AddHit): void {
    const levels = snapshot.protocol?.config.levels ?? {};
    const buffs = new Set(snapshot.protocol?.config.buffs ?? []);
    const entries: Array<{ title: string; badge: string; desc: string; color: string; active: boolean }> = [
      ...getOathSummaryList().map(o => ({
        title: `第${o.wave}波 · ${o.name}`,
        badge: '险约 −1 防',
        desc: `${o.goal} → ${o.reward}`,
        color: '#ffcf66',
        active: snapshot.protocol?.route === 'oath' && snapshot.wave === o.wave,
      })),
      ...getContractSummaryList().map(c => ({
        title: c.name,
        badge: levels[c.id] ? `Lv.${levels[c.id]}` : c.heat,
        desc: c.desc,
        color: '#ff8362',
        active: Boolean(levels[c.id]),
      })),
      ...BUFFS.map(b => ({
        title: b.name,
        badge: buffs.has(b.id) ? '已带' : `−${b.cost} 热`,
        desc: b.desc,
        color: '#58f8e0',
        active: buffs.has(b.id),
      })),
    ];

    const perPage = 6;
    const totalPages = Math.max(1, Math.ceil(entries.length / perPage));
    const page = this.drawPager(ctx, totalPages, addHit);
    const slice = entries.slice(page * perPage, page * perPage + perPage);

    let y = 102;
    for (const e of slice) {
      box(ctx, 20, y, 360, 72, e.active ? '#242c4e' : '#18213e', e.active ? e.color : '#2e3c64', 10);
      label(ctx, e.title, 30, y + 20, 13.5, '#ffffff', 'left', 210);
      label(ctx, e.badge, 370, y + 20, 11.5, e.color, 'right', 120);
      label(ctx, e.desc, 30, y + 48, 11.5, '#ccd9f6', 'left', 340);
      y += 78;
    }
  }
}
