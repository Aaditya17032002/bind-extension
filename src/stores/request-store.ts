// ═══════════════════════════════════════════════════════════════
// Request Store — History of API requests
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand';
import type { ApiResult } from '@/lib/api/types';
import { MAX_HISTORY_ENTRIES } from '@/lib/utils/constants';

export interface RequestEntry {
  id: string;
  timestamp: number;
  method: string;
  url: string;
  status?: number;
  timing?: number;
  tableName?: string;
  operation: string;
  result: ApiResult;
}

interface RequestState {
  history: RequestEntry[];
  selectedEntry: RequestEntry | null;

  // Actions
  addEntry: (entry: Omit<RequestEntry, 'id' | 'timestamp'>) => void;
  selectEntry: (entry: RequestEntry | null) => void;
  clearHistory: () => void;
}

let entryCounter = 0;

export const useRequestStore = create<RequestState>((set) => ({
  history: [],
  selectedEntry: null,

  addEntry: (entry) => set((state) => ({
    history: [
      {
        ...entry,
        id: `req_${++entryCounter}_${Date.now()}`,
        timestamp: Date.now(),
      },
      ...state.history,
    ].slice(0, MAX_HISTORY_ENTRIES),
  })),

  selectEntry: (entry) => set({ selectedEntry: entry }),

  clearHistory: () => set({ history: [], selectedEntry: null }),
}));
