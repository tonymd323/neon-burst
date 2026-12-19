import {describe,expect,it} from 'vitest';
import {GameEngine} from '../src/game/engine';
import {PRESETS} from '../src/game/protocol';

describe('locked private Protocol invitation',()=>{
  it('keeps the ordinary locked-start API closed and never changes ownership',()=>{
    const e=new GameEngine();
    const original=JSON.stringify(e.getMetaState());
    expect(e.startProtocol({...PRESETS[0]!.config,practice:true,seed:3})).toBe(false);
    expect(e.startProtocol({...PRESETS[0]!.config,seed:3})).toBe(false);
    expect(e.startLockedProtocolSample(3)).toBe(true);
    const s=e.getSnapshot();
    expect(s.protocolUnlocked).toBe(false);
    expect(s.protocol?.config.practice).toBe(true);
    expect(s.protocol?.heat).toBe(0);
    expect(s.protocol?.seed).toBe(3);
    e.selectStarterCore('phantom_core');
    e.updateAim(179,241);
    expect(e.launchAim()).toBe(true);
    e.quickFinishVolley();
    for(let i=0;i<600&&e.getSnapshot().phase==='FIRING';i++)e.update(1/60);
    expect(e.getSnapshot().score).toBeGreaterThan(0);
    expect(e.settleCurrentRun()).toBe(true);
    expect(e.getSnapshot().lastRunCoinsEarned).toBe(0);
    expect(e.getSnapshot().lastRunParagonXp).toBe(0);
    expect(JSON.stringify(e.getMetaState())).toEqual(original);
    e.returnToMenu();
    expect(e.getSnapshot().protocolUnlocked).toBe(false);
    expect(e.startProtocol({...PRESETS[0]!.config,seed:3})).toBe(false);
  });
});
