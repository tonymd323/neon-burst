import { describe,it,expect } from 'vitest';
import { lobbySound,lobbyTierHint } from '../src/minigame/wxLobbyPolish';
describe('private menu sound and unlock feedback',()=>{
 it('never flips a music preference when retrying a host unlock',()=>{
  for(const state of ['idle','paused','blocked'] as const)
    expect(lobbySound(state,false)).toMatchObject({label:'点开声',action:'activate'});
  expect(lobbySound('starting',false).action).toBe('keep');
  expect(lobbySound('unavailable',false).action).toBe('show-unavailable');
 });
 it('distinguishes only effects from total mute and music playback',()=>{
  expect(lobbySound('off',false).action).toBe('music-switch');
  expect(lobbySound('playing',false).action).toBe('master-switch');
  expect(lobbySound('playing',true)).toMatchObject({label:'静音',action:'master-switch'});
  expect(lobbySound(undefined,false,true).label).toBe('仅音效');
 });
 it('shows a native next unlock without hiding other tools',()=>{
  expect(lobbyTierHint(0)).toBe('危机阶梯 · 第 15 波后可继续无尽');
  expect(lobbyTierHint(2)).toBe('通关危机 I 后开放');
  expect(lobbyTierHint(5)).toBe('通关危机 IV 后开放');
 });
});
