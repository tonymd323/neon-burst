import { COMBAT_RULESET } from '../practice/p2/game/ruleset';

export const WX_PRIVATE_STORAGE_PREFIX = 'nb_private_' + COMBAT_RULESET + ':';
let isolated = false;

// Set by the actual Mini Game entry point before any player state is read.
export function enablePrivateWxStorage(): void { isolated = true; }
export function isPrivateWxStorage(): boolean { return isolated; }
export function wxNativeStorageKey(key: string): string {
  return isolated ? WX_PRIVATE_STORAGE_PREFIX + key : key;
}
