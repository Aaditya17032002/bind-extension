// ═══════════════════════════════════════════════════════════════
// Metadata Store — Table list and detailed metadata
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand';
import type { TableSummary, TableDetail } from '@/lib/api/types';
import { sendToBackground } from '@/lib/messaging/bridge';

interface MetadataState {
  tables: TableSummary[];
  tableDetails: Record<string, TableDetail>;
  isLoading: boolean;
  isLoadingDetail: boolean;
  error: string | null;
  lastFetchedAt: number | null;
  cacheAgeMs: number | null;

  // Actions
  loadTables: (environmentUrl: string, forceRefresh?: boolean) => Promise<void>;
  loadTableDetail: (environmentUrl: string, tableName: string, forceRefresh?: boolean) => Promise<void>;
  getNavigationProperty: (tableName: string, lookupAttr: string) => string | null;
  getLookupTargets: (tableName: string, lookupAttr: string) => string[];
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useMetadataStore = create<MetadataState>((set, get) => ({
  tables: [],
  tableDetails: {},
  isLoading: false,
  isLoadingDetail: false,
  error: null,
  lastFetchedAt: null,
  cacheAgeMs: null,

  loadTables: async (environmentUrl, forceRefresh = false) => {
    set({ isLoading: true, error: null });
    try {
      const response = await sendToBackground<TableSummary[]>({
        type: 'FETCH_TABLE_LIST',
        payload: { environmentUrl, forceRefresh },
      });

      if (response.success && response.data) {
        set({
          tables: response.data,
          isLoading: false,
          lastFetchedAt: Date.now(),
        });
      } else {
        set({ isLoading: false, error: response.error ?? 'Failed to load tables' });
      }
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to load tables',
      });
    }
  },

  loadTableDetail: async (environmentUrl, tableName, forceRefresh = false) => {
    set({ isLoadingDetail: true });
    try {
      const response = await sendToBackground<TableDetail>({
        type: 'FETCH_TABLE_METADATA',
        payload: { environmentUrl, tableName, forceRefresh },
      });

      if (response.success && response.data) {
        set((state) => ({
          tableDetails: { ...state.tableDetails, [tableName]: response.data! },
          isLoadingDetail: false,
        }));
      } else {
        set({ isLoadingDetail: false, error: response.error ?? `Failed to load ${tableName}` });
      }
    } catch (err) {
      set({
        isLoadingDetail: false,
        error: err instanceof Error ? err.message : `Failed to load ${tableName}`,
      });
    }
  },

  getNavigationProperty: (tableName, lookupAttr) => {
    const detail = get().tableDetails[tableName];
    if (!detail) return null;
    const rel = detail.relationships.find(
      r => r.referencingAttribute.toLowerCase() === lookupAttr.toLowerCase()
    );
    return rel?.referencedEntityNavigationPropertyName ?? null;
  },

  getLookupTargets: (tableName, lookupAttr) => {
    const detail = get().tableDetails[tableName];
    if (!detail) return [];
    const lookup = detail.lookups.find(
      l => l.logicalName.toLowerCase() === lookupAttr.toLowerCase()
    );
    return lookup?.targets ?? [];
  },

  setError: (error) => set({ error }),
  reset: () => set({ tables: [], tableDetails: {}, isLoading: false, error: null, lastFetchedAt: null }),
}));
