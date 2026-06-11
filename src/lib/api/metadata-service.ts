// ═══════════════════════════════════════════════════════════════
// Metadata Service — Orchestrates fetching + caching
// ═══════════════════════════════════════════════════════════════

import type { TableSummary, TableDetail, MetadataCacheKey, CacheEntry } from './types';
import { DataverseClient } from './dataverse-client';
import { METADATA_CACHE_TTL } from '../utils/constants';

const TABLE_LIST_CACHE_KEY = 'ppdt_table_list';
const TABLE_DETAIL_PREFIX = 'ppdt_table_detail_';

/**
 * Metadata service — cache-first approach using chrome.storage.local.
 * Caches are keyed by {environmentUrl, userId} with 24h TTL.
 */
export class MetadataService {
  private client: DataverseClient;
  private envKey: string;

  constructor(environmentUrl: string, userId?: string) {
    this.client = new DataverseClient(environmentUrl);
    this.envKey = `${environmentUrl}:${userId ?? 'anonymous'}`;
  }

  /**
   * Get the table list. Returns from cache if fresh, otherwise fetches.
   */
  async getTableList(forceRefresh = false): Promise<TableSummary[]> {
    const cacheKey = `${TABLE_LIST_CACHE_KEY}_${this.envKey}`;

    if (!forceRefresh) {
      const cached = await this.getFromCache<TableSummary[]>(cacheKey);
      if (cached) return cached;
    }

    const result = await this.client.fetchTableList();
    if (result.success && result.data) {
      // Filter out intersection/system-only tables, sort by display name
      const tables = result.data
        .filter(t => !t.isIntersect)
        .sort((a, b) => a.displayName.localeCompare(b.displayName));

      await this.setCache(cacheKey, tables);
      return tables;
    }

    throw new Error(result.error?.message ?? 'Failed to fetch table list');
  }

  /**
   * Get detailed metadata for a specific table.
   */
  async getTableDetail(tableName: string, forceRefresh = false): Promise<TableDetail> {
    const cacheKey = `${TABLE_DETAIL_PREFIX}${this.envKey}_${tableName}`;

    if (!forceRefresh) {
      const cached = await this.getFromCache<TableDetail>(cacheKey);
      if (cached) return cached;
    }

    const result = await this.client.fetchTableMetadata(tableName);
    if (result.success && result.data) {
      await this.setCache(cacheKey, result.data);
      return result.data;
    }

    throw new Error(result.error?.message ?? `Failed to fetch metadata for ${tableName}`);
  }

  /**
   * Get the navigation property name for a lookup attribute.
   * This is the key value needed for @odata.bind URLs.
   */
  async getNavigationProperty(
    tableName: string,
    lookupAttributeName: string
  ): Promise<string | null> {
    const detail = await this.getTableDetail(tableName);
    const rel = detail.relationships.find(
      r => r.referencingAttribute.toLowerCase() === lookupAttributeName.toLowerCase()
    );
    return rel?.referencingEntityNavigationPropertyName ?? null;
  }

  /**
   * Get the lookup targets for a lookup attribute.
   */
  async getLookupTargets(
    tableName: string,
    lookupAttributeName: string
  ): Promise<string[]> {
    const detail = await this.getTableDetail(tableName);
    const lookup = detail.lookups.find(
      l => l.logicalName.toLowerCase() === lookupAttributeName.toLowerCase()
    );
    return lookup?.targets ?? [];
  }

  /**
   * Get the cache age for the table list.
   */
  async getCacheAge(): Promise<number | null> {
    const cacheKey = `${TABLE_LIST_CACHE_KEY}_${this.envKey}`;
    try {
      const result = await chrome.storage.local.get(cacheKey);
      const entry = result[cacheKey] as CacheEntry<unknown> | undefined;
      if (entry) {
        return Date.now() - entry.timestamp;
      }
    } catch {
      // Storage not available
    }
    return null;
  }

  /**
   * Clear all cached metadata for this environment.
   */
  async clearCache(): Promise<void> {
    try {
      const all = await chrome.storage.local.get(null);
      const keysToRemove = Object.keys(all).filter(
        k => k.includes(this.envKey)
      );
      if (keysToRemove.length > 0) {
        await chrome.storage.local.remove(keysToRemove);
      }
    } catch {
      // Storage not available
    }
  }

  // ── Cache Helpers ──

  private async getFromCache<T>(key: string): Promise<T | null> {
    try {
      const result = await chrome.storage.local.get(key);
      const entry = result[key] as CacheEntry<T> | undefined;
      if (entry && Date.now() - entry.timestamp < METADATA_CACHE_TTL) {
        return entry.data;
      }
    } catch {
      // Storage not available (e.g., in unit tests)
    }
    return null;
  }

  private async setCache<T>(key: string, data: T): Promise<void> {
    try {
      const entry: CacheEntry<T> = {
        data,
        timestamp: Date.now(),
        key,
      };
      await chrome.storage.local.set({ [key]: entry });
    } catch {
      // Storage not available
    }
  }
}
