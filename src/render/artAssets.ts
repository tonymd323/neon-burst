import type { HeroId } from '../game/types';

export type ArtAssetKey =
  | 'arena_court'
  | 'mob_slime_lime'
  | 'mob_slime'
  | 'mob_slime_orange'
  | 'mob_brute'
  | 'mob_shark'
  | 'mob_boss'
  | 'mob_bumper'
  | 'hero_inkling_ace'
  | 'hero_octo_punk'
  | 'hero_reef_tech'
  | 'hero_gold_captain'
  | 'hero_abyss_valkyrie'
  | 'hero_inferno_reaper';

const ASSET_PATHS: Record<ArtAssetKey, string> = {
  arena_court: './assets/art/arena_court.jpg',
  mob_slime_lime: './assets/art/mob_slime_lime.svg',
  mob_slime: './assets/art/mob_slime.svg',
  mob_slime_orange: './assets/art/mob_slime_orange.svg',
  mob_brute: './assets/art/mob_brute.svg',
  mob_shark: './assets/art/mob_shark.svg',
  mob_boss: './assets/art/mob_boss.svg',
  mob_bumper: './assets/art/mob_bumper.png',
  hero_inkling_ace: './assets/art/hero_inkling_ace.svg',
  hero_octo_punk: './assets/art/hero_octo_punk.svg',
  hero_reef_tech: './assets/art/hero_reef_tech.svg',
  hero_gold_captain: './assets/art/hero_gold_captain.svg',
  hero_abyss_valkyrie: './assets/art/hero_abyss_valkyrie.svg',
  hero_inferno_reaper: './assets/art/hero_inferno_reaper.svg',
};

const loadedImages = new Map<ArtAssetKey, HTMLImageElement>();
let initialized = false;

function initArtAssets(): void {
  if (initialized || typeof Image === 'undefined') return;
  initialized = true;
  for (const [key, src] of Object.entries(ASSET_PATHS) as Array<[ArtAssetKey, string]>) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      loadedImages.set(key, img);
    };
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      loadedImages.set(key, img);
    }
  }
}

export function getArtImage(key: ArtAssetKey): HTMLImageElement | null {
  initArtAssets();
  const img = loadedImages.get(key);
  if (img && img.complete && img.naturalWidth > 0) {
    return img;
  }
  return null;
}

export function getHeroArtKey(heroId: HeroId): ArtAssetKey {
  switch (heroId) {
    case 'octo_punk':
      return 'hero_octo_punk';
    case 'reef_tech':
      return 'hero_reef_tech';
    case 'gold_captain':
      return 'hero_gold_captain';
    case 'abyss_valkyrie':
      return 'hero_abyss_valkyrie';
    case 'inferno_reaper':
      return 'hero_inferno_reaper';
    default:
      return 'hero_inkling_ace';
  }
}

// Kick off preloading immediately in browser environments
initArtAssets();
