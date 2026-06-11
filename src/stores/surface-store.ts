// ═══════════════════════════════════════════════════════════════
// Surface Store — Current surface, environment, CSRF state
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand';
import type { SurfaceType, CsrfTokenInfo } from '@/lib/api/types';

interface SurfaceState {
  surface: SurfaceType;
  environmentUrl: string | null;
  environmentName: string | null;
  userId: string | null;
  portalUrl: string | null;
  isConnected: boolean;
  csrfToken: string | null;
  csrfExtractedAt: number | null;
  csrfIsExpired: boolean;

  // Actions
  setSurface: (surface: SurfaceType) => void;
  setEnvironment: (url: string, name?: string) => void;
  setUserId: (id: string) => void;
  setPortalUrl: (url: string) => void;
  setConnected: (connected: boolean) => void;
  setCsrfToken: (info: CsrfTokenInfo) => void;
  clearCsrfToken: () => void;
  reset: () => void;
}

const initialState = {
  surface: 'unknown' as SurfaceType,
  environmentUrl: null as string | null,
  environmentName: null as string | null,
  userId: null as string | null,
  portalUrl: null as string | null,
  isConnected: false,
  csrfToken: null as string | null,
  csrfExtractedAt: null as number | null,
  csrfIsExpired: false,
};

export const useSurfaceStore = create<SurfaceState>((set) => ({
  ...initialState,

  setSurface: (surface) => set({ surface }),
  setEnvironment: (url, name) => set({ environmentUrl: url, environmentName: name ?? url }),
  setUserId: (id) => set({ userId: id }),
  setPortalUrl: (url) => set({ portalUrl: url }),
  setConnected: (connected) => set({ isConnected: connected }),
  setCsrfToken: (info) => set({
    csrfToken: info.token,
    csrfExtractedAt: info.extractedAt,
    csrfIsExpired: info.isLikelyExpired,
  }),
  clearCsrfToken: () => set({
    csrfToken: null,
    csrfExtractedAt: null,
    csrfIsExpired: false,
  }),
  reset: () => set(initialState),
}));
