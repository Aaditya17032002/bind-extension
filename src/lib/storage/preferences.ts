// ═══════════════════════════════════════════════════════════════
// Preferences — chrome.storage.sync for user settings
// ═══════════════════════════════════════════════════════════════

export interface UserPreferences {
  theme: 'dark' | 'light' | 'system';
  navWidth: number;
  inspectorWidth: number;
  showAllFields: boolean;
  recentEnvironments: string[];
  customPortalDomains: string[];
}

const PREFS_KEY = 'ppdt_preferences';

const DEFAULT_PREFS: UserPreferences = {
  theme: 'dark',
  navWidth: 240,
  inspectorWidth: 320,
  showAllFields: false,
  recentEnvironments: [],
  customPortalDomains: [],
};

/**
 * Load user preferences.
 */
export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const result = await chrome.storage.sync.get(PREFS_KEY);
    return { ...DEFAULT_PREFS, ...(result[PREFS_KEY] ?? {}) };
  } catch {
    return DEFAULT_PREFS;
  }
}

/**
 * Save user preferences (partial update).
 */
export async function savePreferences(updates: Partial<UserPreferences>): Promise<void> {
  try {
    const current = await loadPreferences();
    const merged = { ...current, ...updates };
    await chrome.storage.sync.set({ [PREFS_KEY]: merged });
  } catch {
    // Silently fail
  }
}

/**
 * Add an environment URL to recent list.
 */
export async function addRecentEnvironment(envUrl: string): Promise<void> {
  const prefs = await loadPreferences();
  const recent = [envUrl, ...prefs.recentEnvironments.filter(e => e !== envUrl)].slice(0, 10);
  await savePreferences({ recentEnvironments: recent });
}
