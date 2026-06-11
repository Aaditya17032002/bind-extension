// ═══════════════════════════════════════════════════════════════
// Metadata Store — Table list and detailed metadata
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand';
import type { TableSummary, TableDetail } from '@/lib/api/types';
import { sendToBackground } from '@/lib/messaging/bridge';

interface MetadataState {
  tables: TableSummary[];
  tableDetails: Record<string, TableDetail>;
  solutions: { solutionid: string; uniquename: string; friendlyname: string }[];
  selectedSolution: string;
  selectedSolutionTableIds: Set<string> | null;
  isLoading: boolean;
  isLoadingDetail: boolean;
  isLoadingSolutions: boolean;
  error: string | null;
  lastFetchedAt: number | null;
  cacheAgeMs: number | null;

  // Actions
  loadTables: (environmentUrl: string, forceRefresh?: boolean) => Promise<void>;
  loadTableDetail: (environmentUrl: string, tableName: string, forceRefresh?: boolean) => Promise<void>;
  loadSolutions: (environmentUrl: string) => Promise<void>;
  setSelectedSolution: (environmentUrl: string, solutionId: string) => Promise<void>;
  getNavigationProperty: (tableName: string, lookupAttr: string) => string | null;
  getLookupTargets: (tableName: string, lookupAttr: string) => string[];
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useMetadataStore = create<MetadataState>((set, get) => ({
  tables: [],
  tableDetails: {},
  solutions: [],
  selectedSolution: 'all',
  selectedSolutionTableIds: null,
  isLoading: false,
  isLoadingDetail: false,
  isLoadingSolutions: false,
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
    set({ isLoadingDetail: true, error: null });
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
    return rel?.referencingEntityNavigationPropertyName ?? null;
  },

  getLookupTargets: (tableName, lookupAttr) => {
    const detail = get().tableDetails[tableName];
    if (!detail) return [];
    const lookup = detail.lookups.find(
      l => l.logicalName.toLowerCase() === lookupAttr.toLowerCase()
    );
    return lookup?.targets ?? [];
  },

  loadSolutions: async (environmentUrl) => {
    set({ isLoadingSolutions: true, error: null });
    try {
      const response = await sendToBackground<{ solutionid: string; uniquename: string; friendlyname: string }[]>({
        type: 'FETCH_SOLUTIONS',
        payload: { environmentUrl },
      });

      if (response.success && response.data) {
        set({
          solutions: response.data,
          isLoadingSolutions: false,
        });
      } else {
        set({ isLoadingSolutions: false, error: response.error ?? 'Failed to load solutions' });
      }
    } catch (err) {
      set({
        isLoadingSolutions: false,
        error: err instanceof Error ? err.message : 'Failed to load solutions',
      });
    }
  },

  setSelectedSolution: async (environmentUrl, solutionId) => {
    if (solutionId === 'all') {
      set({ selectedSolution: 'all', selectedSolutionTableIds: null });
      return;
    }

    set({ selectedSolution: solutionId, isLoadingSolutions: true });
    try {
      const response = await sendToBackground<string[]>({
        type: 'FETCH_SOLUTION_COMPONENTS',
        payload: { environmentUrl, solutionId },
      });

      if (response.success && response.data) {
        set({
          selectedSolutionTableIds: new Set(response.data),
          isLoadingSolutions: false,
        });
      } else {
        set({ isLoadingSolutions: false, error: response.error ?? 'Failed to load solution components' });
      }
    } catch (err) {
      set({
        isLoadingSolutions: false,
        error: err instanceof Error ? err.message : 'Failed to load solution components',
      });
    }
  },

  setError: (error) => set({ error }),
  reset: () => set({
    tables: [],
    tableDetails: {},
    solutions: [],
    selectedSolution: 'all',
    selectedSolutionTableIds: null,
    isLoading: false,
    isLoadingDetail: false,
    isLoadingSolutions: false,
    error: null,
    lastFetchedAt: null
  }),
}));
