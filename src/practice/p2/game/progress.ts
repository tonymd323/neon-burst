import { scratchStorage as localStorage } from '../scratch';
import { createDefaultMetaState, META_STORAGE_KEY, normalizeMetaState } from './meta';
import {
  getActiveStorageSeasonId,
  getCurrentSeasonStorageKeys,
  getSeasonStorageKeys,
  SEASON_MARKER_KEY,
  type SeasonStorageKeys,
} from './season';
import type { MetaState } from './types';

export function readLocal(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function writeLocal(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
export function removeLocal(key: string): void {
  try { localStorage.removeItem(key); } catch { /* Restricted storage. */ }
}

export function progressKeys(owner: string | null | undefined, seasonId?: string) {
  const keys = seasonId === undefined ? getCurrentSeasonStorageKeys() : getSeasonStorageKeys(seasonId);
  const suffix = owner === undefined ? '' : ':' + (owner || 'guest');
  const scoped: SeasonStorageKeys = {
    authUser: keys.authUser,
    bestRoguelite: keys.bestRoguelite + suffix, bestZen: keys.bestZen + suffix,
    bestScore: keys.bestScore + suffix, unlockedTier: keys.unlockedTier + suffix,
  };
  return { ...scoped, meta: META_STORAGE_KEY + suffix };
}

export interface DurableProgressStore {
  read(key: string): string | null;
  write(key: string, value: string): boolean;
}

const permanentTierPrefix = 'neon_burst_permanent_crisis_tier_v1';
const scopeSuffix = (owner: string | null | undefined): string =>
  owner === undefined ? '' : ':' + (owner || 'guest');

export function permanentCrisisTierKey(owner?: string | null): string {
  return permanentTierPrefix + scopeSuffix(owner);
}

function provenTier(raw: string | null): number {
  return raw !== null && /^[1-5]$/.test(raw) ? Number(raw) : 1;
}

export function writePermanentCrisisTier(store: DurableProgressStore, tier: number, owner?: string | null): boolean {
  if (!Number.isInteger(tier) || tier < 1 || tier > 5) return false;
  const key = permanentCrisisTierKey(owner);
  if (provenTier(store.read(key)) >= tier) return true;
  return store.write(key, String(tier)) && provenTier(store.read(key)) >= tier;
}

/**
 * Before old seasonal keys can be cleaned up, persist only explicitly saved
 * unlocks. A score, a period we never saw, or an unrelated account isn't proof.
 */
export function migratePermanentCrisisTier(
  store: DurableProgressStore,
  owner?: string | null,
  now = Date.now(),
): { tier: number; persisted: boolean } {
  const current = getActiveStorageSeasonId(now);
  const previous = store.read(SEASON_MARKER_KEY);
  const observed = new Set([current]);
  if (previous && /^s(0|[1-9][0-9]*)$/.test(previous)) observed.add(previous);
  const suffix = scopeSuffix(owner);
  let tier = provenTier(store.read(permanentCrisisTierKey(owner)));
  for (const id of observed) {
    tier = Math.max(tier, provenTier(store.read(getSeasonStorageKeys(id).unlockedTier + suffix)));
  }
  if (owner === undefined) {
    tier = Math.max(tier, provenTier(store.read('neon_burst_unlocked_tier')));
  }
  return { tier, persisted: writePermanentCrisisTier(store, tier, owner) };
}

// Preserve the original on disk as a recovery copy. The old shared save is
// imported once, by the signed-in owner, or by the first guest before login.
export function migrateLocalSave(owner: string | null): void {
  const marker = 'neon_burst_imported_v2';
  const from = progressKeys(undefined);
  const to = progressKeys(owner);
  const fields = ['meta', 'bestScore', 'bestRoguelite', 'bestZen', 'unlockedTier'] as const;
  if (!readLocal(marker)) {
    for (const field of fields) {
      const value = readLocal(from[field]);
      if (value !== null && readLocal(to[field]) === null && !writeLocal(to[field], value)) return;
    }
    writeLocal(marker, owner ?? 'guest');
  }
  if (!owner || readLocal(marker) !== 'guest') return;
  const guest = progressKeys(null);
  for (const field of fields) {
    const value = readLocal(guest[field]);
    if (value !== null && readLocal(to[field]) === null && !writeLocal(to[field], value)) return;
  }
  if (writeLocal(marker, owner)) {
    // Later accounts on this browser must never inherit this player's gear.
    for (const field of fields) removeLocal(guest[field]);
  }
}

export const sameSave = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// Inventory balances are spendable. Never take their all-time maximum, or a
// second browser could bring back spent coins and consumed drinks.
export function mergeProgress(local: MetaState, remote: MetaState, base?: MetaState): MetaState {
  if (sameSave(local, remote) || (base && sameSave(local, base))) return remote;
  if (base && sameSave(remote, base)) return local;
  const empty = createDefaultMetaState();
  if (sameSave(local, empty)) return remote;
  if (sameSave(remote, empty) && !base) return local;

  // For two independent old installations, prefer the more advanced inventory
  // and union permanent unlocks. There is no shared history for their balances.
  const strength = (m: MetaState) => m.paragon.level * 10 + m.journey.runsPlayed + m.capsulePulls
    + m.cubeUnlocked.length + m.unlockedSkins.length
    + [...Object.values(m.heroLevels), ...Object.values(m.equipLevels)].reduce((n, v) => n + v, 0);
  const primary = !base && strength(local) > strength(remote) ? local : remote;
  const merged = normalizeMetaState(primary);
  const union = <T>(a: T[], b: T[]) => Array.from(new Set([...a, ...b]));
  const preferLocal = (a: unknown, b: unknown) => base ? !sameSave(a, b) : primary === local;
  for (const k of Object.keys(local.heroLevels) as Array<keyof MetaState['heroLevels']>) {
    merged.heroLevels[k] = Math.max(local.heroLevels[k], remote.heroLevels[k]);
  }
  for (const k of Object.keys(local.equipLevels) as Array<keyof MetaState['equipLevels']>) {
    merged.equipLevels[k] = Math.max(local.equipLevels[k], remote.equipLevels[k]);
    const affix = local.equipAffixes[k];
    if (affix && (!remote.equipAffixes[k] || preferLocal(affix, base?.equipAffixes[k]))) merged.equipAffixes[k] = affix;
    else if (remote.equipAffixes[k]) merged.equipAffixes[k] = remote.equipAffixes[k];
  }
  merged.cubeUnlocked = union(remote.cubeUnlocked, local.cubeUnlocked);
  merged.unlockedSkins = union(remote.unlockedSkins, local.unlockedSkins);
  for (const key of ['selectedHero', 'equippedWeapon', 'equippedCharm', 'cubeWeaponPower', 'cubeCharmPower', 'selectedBallSkin', 'armedDrinks'] as const) {
    if (preferLocal(local[key], base?.[key])) Object.assign(merged, { [key]: local[key] });
  }
  const lp = local.paragon, rp = remote.paragon;
  merged.paragon = lp.level > rp.level || (lp.level === rp.level && (lp.xp > rp.xp ||
    (lp.xp === rp.xp && preferLocal(lp.points, base?.paragon.points)))) ? lp : rp;
  const a = local.journey, b = remote.journey;
  merged.journey = {
    seasonId: b.seasonId, maxWave: Math.max(a.maxWave, b.maxWave), maxCombo: Math.max(a.maxCombo, b.maxCombo),
    claimed: union(b.claimed, a.claimed), runsPlayed: Math.max(a.runsPlayed, b.runsPlayed),
    totalKills: Math.max(a.totalKills, b.totalKills), victories: Math.max(a.victories, b.victories),
  };
  const pulls = local.capsulePulls > remote.capsulePulls ? local : remote;
  merged.capsulePulls = pulls.capsulePulls;
  merged.capsulePity = pulls.capsulePity;
  if (base) {
    const balance = (prev: number, a: number, b: number) => a === b ? a : Math.max(0, b + (a - prev));
    merged.inkCoins = balance(base.inkCoins, local.inkCoins, remote.inkCoins);
    for (const k of Object.keys(local.drinkInventory) as Array<keyof MetaState['drinkInventory']>) {
      merged.drinkInventory[k] = balance(base.drinkInventory[k], local.drinkInventory[k], remote.drinkInventory[k]);
    }
  }
  return normalizeMetaState(merged);
}
