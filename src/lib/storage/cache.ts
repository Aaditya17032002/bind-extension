// ═══════════════════════════════════════════════════════════════
// Storage — Cache layer for chrome.storage.local
// ═══════════════════════════════════════════════════════════════

import type { CacheEntry } from '../api/types';

/**
 * Get an item from local storage with TTL check.
 */
export async function getCached<T>(key: string, ttlMs?: number): Promise<T | null> {
  try {
    const result = await chrome.storage.local.get(key);
    const entry = result[key] as CacheEntry<T> | undefined;
    if (!entry) return null;
    if (ttlMs && Date.now() - entry.timestamp > ttlMs) return null;
    return entry.data;
  } catch {
    return null;
  }
}

/**
 * Set an item in local storage with timestamp.
 */
export async function setCached<T>(key: string, data: T): Promise<void> {
  try {
    const entry: CacheEntry<T> = { data, timestamp: Date.now(), key };
    await chrome.storage.local.set({ [key]: entry });
  } catch {
    // Silently fail
  }
}

/**
 * Remove items by key prefix.
 */
export async function clearCacheByPrefix(prefix: string): Promise<void> {
  try {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter(k => k.startsWith(prefix));
    if (keys.length) await chrome.storage.local.remove(keys);
  } catch {
    // Silently fail
  }
}
