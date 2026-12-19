import {describe, expect, it} from 'vitest';
import {deckFrame,lines,shotDock,tokens} from '../src/minigame/wxPanelKit';
import {rankEmpty,rankSubtitle} from '../src/minigame/wxAdaptiveRankText';
import {hubGeometry} from '../src/minigame/wxAdaptiveMenus';
import {routeFact} from '../src/minigame/wxViews';
import type {GameSnapshot} from '../src/game/types';
import type {LocalRankEntry} from '../src/minigame/wxRank';

describe('C30 responsive UI (does not write progression)',()=>{
  it.each([[320,568,42,76,34],[320,568,0,0,0],[390,844,47,79,33],[768,1024,0,0,0]])(
    'uses a single stable skill and protected recall slot at %d CSS px',(w,h,safeTop,menuBottom,safeBottom)=>{
    const offsetY=Math.max(safeTop,menuBottom)+44, scale=Math.min(w/400,(h-offsetY-safeBottom-46)/640);
    const layout={cssWidth:w,cssHeight:h,safeTop,menuBottom,safeBottom,offsetY,scale,offsetX:(w-400*scale)/2,dpr:2};
    const o=shotDock(layout),f=deckFrame(layout);
    expect(f.y).toBeGreaterThan(menuBottom);
    expect(f.x).toBeGreaterThanOrEqual(16);
    expect(f.y+f.h).toBeLessThanOrEqual(h-safeBottom-8);
    expect(o.h).toBeGreaterThanOrEqual(44);
    expect(o.utilityWidth).toBeGreaterThanOrEqual(44);
    expect(o.recall+o.utilityWidth).toBeLessThan(w/2);
    expect(o.overX).toBeGreaterThan(o.recall+o.utilityWidth);
    expect(o.y+o.h).toBeLessThanOrEqual(h-safeBottom);
  });
  it('keeps signs, decimals, critical percentages and their units together',()=>{
    expect(tokens('暴伤 +0.12×，热力 16 热，6.2%')).toEqual(expect.arrayContaining(['+0.12×','16 热','6.2%']));
    expect(lines('暴伤 +0.12×，触发概率 16%\n独立一段',9,v=>v.length))
      .toEqual(expect.arrayContaining([expect.stringContaining('+0.12×'),expect.stringContaining('16%'),'独立一段']));
  });
  it('distinguishes formal reverse-fire ranking from assists without relabeling old rounds',()=>{
    expect(rankEmpty('protocol')).toContain('无辅助通关 15 波后上榜');
    expect(rankEmpty('assisted')).toContain('分开');
    const row={mode:'roguelite',victory:true,wave:16,crisisTier:5,maxCombo:210} as LocalRankEntry;
    expect(rankSubtitle(row)).toBe('危机 V 通关 · 第 16 波 · ×210');
    expect(rankSubtitle({...row,wave:15,heat:8,health:2,turns:33,score:47042})).toBe('通关 · 47,042 分 · 2 血 · 33 发');
  });
  it('shows real route risk and suppresses false side-shot claim while retaining the synergy',()=>{
    const s={wave:1,weaponRemodels:['remodel_pierce_lance'],protocol:{}} as unknown as GameSnapshot;
    expect(routeFact(s,{id:'oath',name:'险约',desc:'',tag:'失败受 1 伤害'})).toEqual({
      left:'击破 2 敌或清场', right:'主球 +3',risk:'失败受 1 伤害'});
    expect(routeFact(s,{id:'chaos',name:'裂隙',desc:'',tag:'交易'})).toEqual({
      left:'消耗 1 护盾',right:'高级技能＋满超载'});
    expect(routeFact(s,{id:'buy:perk',name:'工坊图纸',desc:'挑选一项技能',tag:'45 火种'})).toEqual({
      left:'花费 45 火种',right:'挑选一项技能'});
    expect(routeFact(s,{id:'twin_volley',name:'双子',desc:'侧射',tag:''})).toEqual({
      left:'贯星已关闭额外侧射',right:'仍可用于羁绊'});
  });
});

describe('C30.1 lobby density',()=>{
  it.each([[288,443],[288,553],[358,716],[358,823]])('keeps the card group and loadout compact at %sx%s', (w,h)=>{
    const p=hubGeometry(w,h);
    expect(p.rowH).toBeGreaterThanOrEqual(65);
    expect(p.rowH).toBeLessThanOrEqual(80);
    expect(p.lead).toBeLessThanOrEqual(90);
    expect(p.crewY-p.lastEnd).toBe(12);
    expect(p.showCrew).toBe(true);
    expect(p.crewY+p.crewH).toBeLessThan(p.navY);
    expect(p.cta.h).toBe(44);
    expect(p.navY+44).toBeLessThanOrEqual(h);
  });
  it('does not stretch rows; the compact group shifts together on tall phones',()=>{
    expect(hubGeometry(358,716).rowH).toBe(hubGeometry(358,823).rowH);
    expect(hubGeometry(358,716).lastEnd-hubGeometry(358,716).first).toBe(hubGeometry(358,823).lastEnd-hubGeometry(358,823).first);
    expect(hubGeometry(358,823).crewY-hubGeometry(358,716).crewY).toBeLessThan(60);
    expect(hubGeometry(358,716).navY+107).toBe(hubGeometry(358,823).navY);
  });
});
