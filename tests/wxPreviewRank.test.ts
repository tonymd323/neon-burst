import {describe,expect,it} from 'vitest';
import {normalizePreviewRank} from '../src/minigame/wxRank';
describe('private rank safe readback',()=>{
 it('shows a partially documented old positive row without inventing an unlock',()=>{
  expect(normalizePreviewRank({score:120,wave:3},'roguelite')).toMatchObject({
   mode:'roguelite',score:120,wave:3,heroName:'小鱿阿墨',date:'日期未知',crisisTier:1,maxCombo:0,victory:false,
  });
 });
 it('does not promote a corrupt, assisted or mismatched row',()=>{
  for(const row of [
   {score:NaN,wave:16},{score:1.1,wave:16},{score:0,wave:16},{score:120,wave:-1},
      {score:120,wave:3,mode:'zen'},{score:120,wave:3,assisted:'true'},{score:120,wave:3,heat:0},
   {score:120,wave:3,assisted:1},{score:120,wave:3,assisted:'1'},{score:120,wave:3,assisted:{}},
  ])expect(normalizePreviewRank(row,'roguelite')).toBeNull();
  expect(normalizePreviewRank({score:120,wave:16,crisisTier:5,victory:'false'},'roguelite')?.victory).toBe(false);
  expect(normalizePreviewRank({score:120,wave:2,crisisTier:5,victory:true},'roguelite')?.victory).toBe(false);
  expect(normalizePreviewRank({score:120,wave:16,crisisTier:'5',victory:true},'roguelite')?.victory).toBe(false);
 });
 it('retains fully valid official crisis and protocol history',()=>{
  const raw={score:700,wave:20,crisisTier:5,victory:true,mode:'roguelite',heroName:'小鱿阿墨',date:'12-16',maxCombo:40};
  expect(normalizePreviewRank(raw,'roguelite')).toMatchObject(raw);
  expect(normalizePreviewRank({...raw,wave:15,core:'phantom_core',heat:16},'protocol')?.heat).toBe(16);
  expect(normalizePreviewRank({...raw,wave:16,heat:16},'protocol')).toBeNull();
 });
 it('removes unsafe presentation metadata without mutating the input',()=>{
  const raw={score:5,wave:1,playerName:' A\u202e B ',avatarUrl:'https://example.org/name',maxCombo:-1};
  const row=normalizePreviewRank(raw,'zen')!;
  expect(row.playerName).toBe('A B');
  expect(row.maxCombo).toBe(0);
  expect(row).not.toHaveProperty('avatarUrl');
  expect(raw.playerName).toContain('\u202e');
 });
});

import {validPreviewPendingRank} from '../src/minigame/wxRank';
import { previewStore,PREVIEW_KEY } from '../src/minigame/cohesionPolicy';
describe('private balance and cold receipt guards',()=>{
 it('repairs only a corrupt wallet to the original 120 with no raw writes; can pay a legitimate cost later',()=>{
  const key='neon_burst_splat_meta_v1';
  const raw=JSON.stringify({inkCoins:9.9e22,otherMilestone:2});
  const kv=new Map<string,string>([[key,raw]]);
  const wx=previewStore(k=>kv.get(k),(k,v)=>{kv.set(k,v);});
  expect(JSON.parse(wx.getStorageSync(key) as string)).toEqual({inkCoins:120,otherMilestone:2});
  wx.setStorageSync(key,'{"inkCoins":40,"otherMilestone":2}');
  expect(kv.get(key)).toBe(raw);
  expect(kv.get(PREVIEW_KEY+key)).toContain('"inkCoins":40');
 });
 it('only forwards complete well-formed deferred rank receipts',()=>{
  const genuine={mode:'roguelite',phase:'GAME_OVER',wave:16,score:1224,maxCombo:33,
    victoryAchieved:true,assisted:false,crisisTier:5};
  expect(validPreviewPendingRank(genuine,'legacy-credible')).toBe(true);
  expect(validPreviewPendingRank({...genuine,score:undefined},'old')).toBe(false);
  expect(validPreviewPendingRank({...genuine,victoryAchieved:'false'},'old')).toBe(false);
  expect(validPreviewPendingRank({...genuine,wave:0},'old')).toBe(false);
  expect(validPreviewPendingRank({...genuine,wave:2},'old')).toBe(false);
  expect(validPreviewPendingRank({...genuine,protocol:{config:{},heat:5}},'old')).toBe(false);
 });
});
