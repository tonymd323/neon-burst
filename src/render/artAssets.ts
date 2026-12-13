import type { EquipId, HeroId } from '../game/types';

export type ArtAssetKey =
  | 'arena_court'
  | 'mob_slime_lime'
  | 'mob_slime'
  | 'mob_slime_orange'
  | 'mob_brute'
  | 'mob_regen'
  | 'mob_blitz'
  | 'mob_shark'
  | 'mob_boss'
  | 'gadget_bumper'
  | `hero_${HeroId}`;

const artRoot = './assets/art/';
const images = new Map<ArtAssetKey, HTMLImageElement | HTMLCanvasElement>();

function loadImage(key: ArtAssetKey): void {
  if (typeof Image === 'undefined' || images.has(key)) return;
  const img = new Image();
  images.set(key, img);
  img.decoding = 'async';
  if (key.startsWith('mob_') || key === 'gadget_bumper') {
    // Reuse the painted SVG even when several copies bob, squash and scale at once.
    img.onload = () => {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = key === 'mob_boss' ? 288 : 144;
      const ctx = sprite.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, sprite.width, sprite.height);
      images.set(key, sprite);
    };
  }
  img.src = artRoot + key + (key === 'arena_court' ? '.jpg' : '.svg?v=2');
}

export function getArtImage(key: ArtAssetKey): HTMLImageElement | HTMLCanvasElement | null {
  if (!images.has(key)) loadImage(key);
  const img = images.get(key);
  if (!img || ('complete' in img && (!img.complete || !img.naturalWidth))) return null;
  return img;
}

export function getHeroArtKey(heroId: HeroId): ArtAssetKey {
  return `hero_${heroId}`;
}

export function getEquipArtSrc(equipId: EquipId): string {
  return `${artRoot}equip_${equipId}.svg`;
}

// Preload only the playfield. Portraits and inventory illustrations load on demand.
for (const key of [
  'arena_court', 'mob_slime_lime', 'mob_slime', 'mob_slime_orange', 'mob_brute', 'mob_regen',
  'mob_blitz', 'mob_shark', 'mob_boss', 'gadget_bumper',
] as const) loadImage(key);
