import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const sha256 = data => createHash('sha256').update(data).digest('hex');

// Never copy the working WeChat project wholesale. In particular, keys, tool state,
// local configuration and an old game.js are not inputs to a candidate package.
const sprites = [
  'mob_slime', 'mob_slime_lime', 'mob_slime_orange', 'mob_brute', 'mob_regen',
  'mob_blitz', 'mob_shark', 'mob_boss', 'gadget_bumper',
  'equip_splat_nozzle', 'equip_dual_squelcher', 'equip_heavy_roller',
  'equip_thunderfury_nozzle', 'equip_hellfire_cannon', 'equip_ink_tank_plus',
  'equip_bubbler_badge', 'equip_golden_egg_charm', 'equip_soulstone_relic',
];
const effects = ['click', 'hit_1', 'hit_2', 'hit_3', 'destroy', 'bomb', 'laser', 'pickup', 'overdrive'];

export const baseAssets = [
  'assets/art/arena_court.jpg', ...sprites.map(id => 'assets/art/' + id + '.png'),
  'assets/audio/bgm.m4a', ...effects.map(id => 'assets/audio/sfx_' + id + '.wav'),
];
export const tracks = Array.from({ length: 10 }, (_, n) => 'assets/audio/nb-' + String(n + 1).padStart(2, '0') + '.m4a');

export function validateAsset(file, data) {
  const header = data.toString('ascii', 0, 12);
  if (file.endsWith('.png')) {
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file);
    assert.equal(data.subarray(-8, -4).toString(), 'IEND', file);
  } else if (file.endsWith('.jpg')) {
    assert(data.length > 4 && data.readUInt16BE() === 0xffd8 && data.readUInt16BE(data.length - 2) === 0xffd9, file);
  } else if (file.endsWith('.wav')) {
    assert(header.startsWith('RIFF') && header.endsWith('WAVE') && data.readUInt32LE(4) + 8 === data.length, file);
  } else {
    assert(header.slice(4, 8) === 'ftyp' && data.includes('moov') && data.includes('mdat'), file);
  }
}

export function assetsFor(profile) {
  const files = new Map();
  for (const file of profile.preview ? [...baseAssets, ...tracks] : baseAssets) {
    const source = 'minigame/' + file;
    assert(fs.lstatSync(source).isFile() && fs.realpathSync(source) === path.resolve(source), source);
    const data = fs.readFileSync(source);
    validateAsset(file, data);
    files.set(file, data);
  }
  if (profile.preview) {
    const album = JSON.parse(fs.readFileSync('soundtrack/track-manifest.json', 'utf8'));
    assert.deepEqual(album.map(t => 'assets/audio/' + t.game), tracks);
    for (const track of album) {
      const data = files.get('assets/audio/' + track.game);
      assert.equal(data.length, track.game_bytes, track.game);
      assert.equal(sha256(data), track.game_sha256, track.game);
    }
  }
  return files;
}
