import { getWx } from './wxShim';

// The engine's localStorage shim falls back to RAM on quota errors. Durable
// checkpoints and reward receipts need an explicit failure in that case.
export function readWxText(key: string): string | null {
  try {
    const wx = getWx();
    const val = wx?.getStorageSync ? wx.getStorageSync(key) : globalThis.localStorage?.getItem(key);
    return typeof val === 'string' && val ? val : null;
  } catch {
    return null;
  }
}

export function writeWxText(key: string, text: string): boolean {
  try {
    const wx = getWx();
    if (wx?.setStorageSync) wx.setStorageSync(key, text);
    else if (globalThis.localStorage) globalThis.localStorage.setItem(key, text);
    else return false;
    return true;
  } catch {
    return false;
  }
}

const CHECKPOINT_KEY = 'neon_burst_wx_checkpoint_v1';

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
    if (wx?.removeStorageSync) wx.removeStorageSync(CHECKPOINT_KEY);
    else if (!wx && globalThis.localStorage) globalThis.localStorage.removeItem(CHECKPOINT_KEY);
    else writeWxText(CHECKPOINT_KEY, '');
  } catch {
    writeWxText(CHECKPOINT_KEY, '');
  }
}
