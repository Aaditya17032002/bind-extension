// ═══════════════════════════════════════════════════════════════
// UI Store — Panel layout, theme, and UI state
// ═══════════════════════════════════════════════════════════════

import { create } from 'zustand';
import { loadPreferences, savePreferences } from '@/lib/storage/preferences';

interface UiState {
  theme: 'dark' | 'light' | 'system';
  navWidth: number;
  inspectorWidth: number;
  showAllFields: boolean;
  isNavCollapsed: boolean;
  isInspectorCollapsed: boolean;
  inspectorTab: 'payload' | 'response' | 'error';

  // Actions
  setTheme: (theme: 'dark' | 'light' | 'system') => void;
  setNavWidth: (width: number) => void;
  setInspectorWidth: (width: number) => void;
  toggleShowAllFields: () => void;
  toggleNav: () => void;
  toggleInspector: () => void;
  setInspectorTab: (tab: 'payload' | 'response' | 'error') => void;
  loadFromPreferences: () => Promise<void>;
}

export const useUiStore = create<UiState>((set, get) => ({
  theme: 'dark',
  navWidth: 240,
  inspectorWidth: 320,
  showAllFields: false,
  isNavCollapsed: false,
  isInspectorCollapsed: false,
  inspectorTab: 'payload',

  setTheme: (theme) => {
    set({ theme });
    savePreferences({ theme });
    applyTheme(theme);
  },

  setNavWidth: (width) => {
    set({ navWidth: width });
    savePreferences({ navWidth: width });
  },

  setInspectorWidth: (width) => {
    set({ inspectorWidth: width });
    savePreferences({ inspectorWidth: width });
  },

  toggleShowAllFields: () => {
    const next = !get().showAllFields;
    set({ showAllFields: next });
    savePreferences({ showAllFields: next });
  },

  toggleNav: () => set((s) => ({ isNavCollapsed: !s.isNavCollapsed })),
  toggleInspector: () => set((s) => ({ isInspectorCollapsed: !s.isInspectorCollapsed })),
  setInspectorTab: (tab) => set({ inspectorTab: tab }),

  loadFromPreferences: async () => {
    const prefs = await loadPreferences();
    set({
      theme: prefs.theme,
      navWidth: prefs.navWidth,
      inspectorWidth: prefs.inspectorWidth,
      showAllFields: prefs.showAllFields,
    });
    applyTheme(prefs.theme);
  },
}));

function applyTheme(theme: 'dark' | 'light' | 'system') {
  const resolved = theme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;
  document.documentElement.setAttribute('data-theme', resolved);
}
