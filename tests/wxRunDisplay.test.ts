import {describe,it,expect} from 'vitest';
import {visibleWave} from '../src/minigame/wxRunDisplay';
const won={mode:'roguelite',phase:'VICTORY_PROMPT',wave:16,protocol:null,victoryAchieved:true,endlessAbyss:false} as const;
describe('original boss victory visible wave',()=>{
 it('shows 15 before choosing and on a normal finish without touching the prebuilt 16th wave',()=>{
  expect(visibleWave(won)).toBe(15);
  expect(visibleWave({...won,phase:'GAME_OVER'})).toBe(15);
  expect(won.wave).toBe(16);
 });
 it('keeps all actual endless, Protocol, and other mode counters faithful',()=>{
  expect(visibleWave({...won,endlessAbyss:true,phase:'AIMING'})).toBe(16);
  expect(visibleWave({...won,endlessAbyss:true,wave:19,phase:'GAME_OVER'})).toBe(19);
  expect(visibleWave({...won,wave:15})).toBe(15);
  expect(visibleWave({...won,mode:'zen'})).toBe(16);
  expect(visibleWave({...won,protocol:{} as never})).toBe(16);
  expect(visibleWave({...won,victoryAchieved:false})).toBe(16);
 });
});
