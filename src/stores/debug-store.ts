// ═══════════════════════════════════════════════════════════════
// Debug Store — History of intercepted page-level requests
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand';
import type { InterceptedRequest } from '@/lib/messaging/messages';
import { sendToBackground } from '@/lib/messaging/bridge';

interface DebugState {
  interceptedRequests: InterceptedRequest[];
  selectedRequest: InterceptedRequest | null;
  isLoading: boolean;

  // Actions
  loadHistory: (tabId: number) => Promise<void>;
  clearHistory: (tabId: number) => Promise<void>;
  selectRequest: (request: InterceptedRequest | null) => void;
  addRequest: (request: InterceptedRequest) => void;
}

export const useDebugStore = create<DebugState>((set, get) => ({
  interceptedRequests: [],
  selectedRequest: null,
  isLoading: false,

  loadHistory: async (tabId) => {
    set({ isLoading: true });
    try {
      const response = await sendToBackground<InterceptedRequest[]>({
        type: 'GET_INTERCEPTED_REQUESTS',
        payload: { tabId },
      });
      if (response.success && response.data) {
        set({ interceptedRequests: response.data, isLoading: false });
      } else {
        set({ isLoading: false });
      }
    } catch {
      set({ isLoading: false });
    }
  },

  clearHistory: async (tabId) => {
    try {
      await sendToBackground({
        type: 'CLEAR_INTERCEPTED_REQUESTS',
        payload: { tabId },
      });
      set({ interceptedRequests: [], selectedRequest: null });
    } catch {}
  },

  selectRequest: (request) => set({ selectedRequest: request }),

  addRequest: (request) => set((state) => {
    const list = [request, ...state.interceptedRequests].slice(0, 100);
    return { interceptedRequests: list };
  }),
}));
