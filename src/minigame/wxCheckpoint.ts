import { getWx } from './wxShim';
import { wxNativeStorageKey } from './wxStorage';

// The engine's localStorage shim falls back to RAM on quota errors. Durable
// checkpoints and reward receipts need an explicit failure in that case.
export function readWxText(key: string): string | null {
  try {
    const wx = getWx();
    const val = wx?.getStorageSync ? wx.getStorageSync(wxNativeStorageKey(key)) : globalThis.localStorage?.getItem(key);
    return typeof val === 'string' && val ? val : null;
  } catch {
    return null;
  }
}

export function writeWxText(key: string, text: string): boolean {
  try {
    const wx = getWx();
    if (wx) {
      if (!wx.setStorageSync) return false;
      wx.setStorageSync(wxNativeStorageKey(key), text);
    }
    else if (globalThis.localStorage) globalThis.localStorage.setItem(key, text);
    else return false;
    return true;
  } catch {
    return false;
  }
}

export const CHECKPOINT_KEY = 'neon_burst_wx_checkpoint_v1';
export const CHECKPOINT_RECOVERY_KEY = 'neon_burst_wx_checkpoint_recovery_v1';

type CheckpointRead = { state: 'missing' | 'unreadable' } | { state: 'value'; raw: string };
function readRawCheckpoint(key: string): CheckpointRead {
  try {
    const wx = getWx();
    const value = wx?.getStorageSync ? wx.getStorageSync(wxNativeStorageKey(key)) : globalThis.localStorage?.getItem(key);
    if (value == null || value === '') return { state: 'missing' };
    return typeof value === 'string' ? { state: 'value', raw: value } : { state: 'unreadable' };
  } catch {
    return { state: 'unreadable' };
  }
}

export function checkpointHasData(): boolean { return readRawCheckpoint(CHECKPOINT_KEY).state !== 'missing'; }

/** An unplayable checkpoint has one immutable recovery slot. Never replace
 * an unrelated backup, or clear a source when a write/readback failed. */
export function backupCurrentCheckpoint(): boolean {
  const original = readRawCheckpoint(CHECKPOINT_KEY);
  if (original.state !== 'value') return false;
  const saved = readRawCheckpoint(CHECKPOINT_RECOVERY_KEY);
  if (saved.state === 'value') return saved.raw === original.raw;
  if (saved.state !== 'missing' || !writeWxText(CHECKPOINT_RECOVERY_KEY, original.raw)) return false;
  const checked = readRawCheckpoint(CHECKPOINT_RECOVERY_KEY);
  return checked.state === 'value' && checked.raw === original.raw;
}

// A single serialized value keeps the run, its RNG and its pending choices
// together. An invalid or partially serialized checkpoint is never played.
export function saveCheckpoint<T>(data: T): boolean {
  if (data == null) return false;
  try {
    return writeWxText(CHECKPOINT_KEY, JSON.stringify({ version: 1, data }));
  } catch {
    return false;
  }
}

export function loadCheckpoint<T = unknown>(): T | null {
  try {
    const raw = readWxText(CHECKPOINT_KEY);
    if (!raw) return null;
    const envelope = JSON.parse(raw);
    return envelope?.version === 1 ? envelope.data ?? null : null;
  } catch {
    return null;
  }
}

export function clearCheckpoint(): void {
  try {
    const wx = getWx();
    if (wx?.removeStorageSync) wx.removeStorageSync(wxNativeStorageKey(CHECKPOINT_KEY));
    else if (!wx && globalThis.localStorage) globalThis.localStorage.removeItem(CHECKPOINT_KEY);
    else writeWxText(CHECKPOINT_KEY, '');
  } catch {
    writeWxText(CHECKPOINT_KEY, '');
  }
}
