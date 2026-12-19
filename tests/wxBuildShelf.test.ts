import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { PERK_DEFS } from '../src/game/perks';
import type { CircuitSlotIndex, GameSnapshot, PerkId } from '../src/game/types';
import { WxBuildShelf, ownedPerks, quickPerks, slotEffect } from '../src/minigame/wxBuildShelf';

const ids = Object.keys(PERK_DEFS) as PerkId[];
function sample() {
  const s = new GameEngine().getSnapshot();
  s.perks = Object.fromEntries(ids.map(id => [id,1])) as GameSnapshot['perks'];
  return s;
}

describe('Owned circuit options on a compact display', () => {
  it('preserves order, rejects unavailable levels, and never treats pacts as equippable', () => {
    const s = sample();
    s.perks.twin_volley = 0;
    expect(ownedPerks(s)).toEqual(ids.filter(id=>id!=='twin_volley'));
    const available = ([0,1,2] as const).flatMap(slot => ownedPerks(s,slot));
    expect(available).toEqual(ids.filter(id=>id!=='twin_volley' && PERK_DEFS[id].role!=='pact'));
    for (const id of ids) expect(slotEffect(s,id)).toBeTruthy();
    s.weaponRemodels = ['remodel_pierce_lance'];
    expect(slotEffect(s,'twin_volley')).toContain('关闭侧射');
    expect(slotEffect(s,'combo_overclock')).toContain('18');
    s.perks.combo_overclock = 2;
    expect(slotEffect(s,'combo_overclock')).toContain('14');
  });

  it('keeps the last equipped chip visible without shuffling or mutating the full list', () => {
    const s = sample();
    for (const slot of [0,1,2] as const) {
      const full = ownedPerks(s,slot);
      expect(full.length).toBeGreaterThan(3);
      for (let n=1;n<=full.length;n++) {
        const visible = quickPerks(full.slice(0,n),full[n-1]!);
        expect(visible).toHaveLength(n<=3?n:2);
        expect(visible).toContain(full[n-1]);
      }
      expect(full).toEqual(ownedPerks(s,slot));
    }
  });

  it('maps every actual row on every page to its original callback, including unequip and back', () => {
    const s = sample(), shelf = new WxBuildShelf();
    const visits:PerkId[]=[];
    const changes:Array<[CircuitSlotIndex, PerkId|null]>=[];
    const render = () => {
      const texts:Array<{text:string;x:number;y:number}>=[];
      const hits:Array<{x:number;y:number;w:number;h:number;click:()=>void}>=[];
      const ctx = new Proxy({fillText:(text:string,x:number,y:number)=>texts.push({text,x,y})},
        {get:(target,key)=>Reflect.get(target,key)??(()=>{})}) as unknown as CanvasRenderingContext2D;
      shelf.draw(ctx,s,(x,y,w,h,click)=>hits.push({x,y,w,h,click}), (slot,id)=>{
        changes.push([slot,id]);s.circuitSlots[slot]=id;return true;
      },'返回战斗',()=>{throw Error('closed too far');});
      for(const a of hits) {
        expect(a.x).toBeGreaterThanOrEqual(24);expect(a.x+a.w).toBeLessThanOrEqual(376);
        expect(a.y).toBeGreaterThanOrEqual(104);expect(a.y+a.h).toBeLessThanOrEqual(621);
        expect(a.h).toBeGreaterThanOrEqual(40);
        for(const b of hits) if(a!==b) expect(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y).toBe(true);
      }
      return (text:string) => {
        const pos=texts.find(t=>t.text===text);if(!pos)return undefined;
        return hits.find(a=>a.x<=pos.x && a.x+a.w>=pos.x && a.y<=pos.y && a.y+a.h>=pos.y)?.click;
      };
    };
    render()('全部词条 · '+ids.length+' ›')!();
    expect(shelf.visible).toBe(true);
    for(let page=0;page<Math.ceil(ids.length/5);page++) {
      for(const id of ids.slice(5*page,5*page+5)) {
        const def=PERK_DEFS[id],select=render()(def.name);
        if(def.role==='pact'){expect(select).toBeUndefined();continue;}
        const slot=def.role==='modifier'?0:def.role==='trigger'?1:2;
        expect(select).toBeDefined();select!();
        expect(changes[changes.length-1]).toEqual([slot,id]);
        render()(def.name)!();expect(changes[changes.length-1]).toEqual([slot,null]);
        visits.push(id);
      }
      if((page+1)*5<ids.length) render()('下一页')!();
    }
    expect(visits).toEqual(ids.filter(id=>PERK_DEFS[id].role!=='pact'));
    expect(render()('下一页')).toBeUndefined();render()('返回构筑')!();
    expect(shelf.visible).toBe(false);
  });
});
