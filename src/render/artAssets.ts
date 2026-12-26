import type { EquipId, HeroId } from '../game/types';

export type ArtAssetKey =
  | 'skyline' | 'districts' | 'wordmark'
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
  | `hero_${HeroId}`
  | `equip_${EquipId}`;

const artRoot = './assets/art/';
const images = new Map<ArtAssetKey, HTMLImageElement | HTMLCanvasElement>();
const readyKeys = new Set<ArtAssetKey>();
const failedKeys = new Map<ArtAssetKey, string>();

export function getArtLoadErrors(): string[] {
  return Array.from(failedKeys.entries()).map(([k, msg]) => `${k}: ${msg}`);
}

type WxImageGlobal = {
  wx?: {
    createImage?: () => HTMLImageElement;
  };
};

function isWxRuntime(): boolean {
  const g = globalThis as WxImageGlobal;
  return Boolean(g.wx && typeof g.wx.createImage === 'function');
}

function loadImage(key: ArtAssetKey): void {
  if (images.has(key)) return;
  if (isWxRuntime()) {
    const wx = (globalThis as WxImageGlobal).wx!;
    const img = wx.createImage!();
    images.set(key, img);
    img.onload = () => {
      readyKeys.add(key);
    };
    img.onerror = (err) => {
      const detail = err && typeof err === 'object' && 'errMsg' in err
        ? String((err as { errMsg?: unknown }).errMsg)
        : String(err ?? 'load error');
      failedKeys.set(key, detail);
      console.warn('[artAssets] wx image load error:', key, detail);
    };
    img.src = `assets/art/${key}${key === 'arena_court' || key === 'skyline' || key === 'districts' ? '.jpg' : '.png'}`;
    return;
  }
  if (typeof Image === 'undefined') return;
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
      readyKeys.add(key);
    };
  } else {
    img.onload = () => {
      readyKeys.add(key);
    };
  }
  img.src = artRoot + key + (key === 'arena_court' ? '.jpg' : '.svg?v=2');
}

export function getArtImage(key: ArtAssetKey): HTMLImageElement | HTMLCanvasElement | null {
  if (!images.has(key)) loadImage(key);
  const img = images.get(key);
  if (!img) return null;
  if (isWxRuntime()) {
    if (readyKeys.has(key)) return img;
    const w = 'width' in img ? img.width : 0;
    return w > 0 ? img : null;
  }
  if ('complete' in img && !img.complete) return null;
  const w = 'naturalWidth' in img ? (img.naturalWidth || img.width) : img.width;
  if (!w) return null;
  return img;
}

export function getHeroArtKey(heroId: HeroId): ArtAssetKey {
  return `hero_${heroId}`;
}

export function getEquipArtSrc(equipId: EquipId): string {
  return `${artRoot}equip_${equipId}.svg`;
}

// Preload playfield immediately; defer battle sprites on WeChat so code injection stays fast.
const PRELOAD_KEYS: readonly ArtAssetKey[] = [
  'arena_court', 'mob_slime_lime', 'mob_slime', 'mob_slime_orange', 'mob_brute',
  'mob_regen', 'mob_blitz', 'mob_shark', 'mob_boss', 'gadget_bumper',
  'hero_inkling_ace', 'hero_octo_punk', 'hero_reef_tech', 'hero_gold_captain',
  'hero_abyss_valkyrie', 'hero_inferno_reaper',
  'equip_splat_nozzle', 'equip_dual_squelcher', 'equip_heavy_roller',
  'equip_thunderfury_nozzle', 'equip_hellfire_cannon', 'equip_ink_tank_plus',
  'equip_bubbler_badge', 'equip_golden_egg_charm', 'equip_soulstone_relic',
];
if (isWxRuntime()) {
  loadImage('arena_court');
  if (typeof setTimeout === 'function') {
    setTimeout(() => {
      for (const key of PRELOAD_KEYS) {
        if (key.startsWith('mob_') || key === 'gadget_bumper') loadImage(key);
      }
    }, 400);
  }
} else {
  for (const key of PRELOAD_KEYS) {
    loadImage(key);
  }
}
