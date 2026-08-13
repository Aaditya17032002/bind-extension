import React, { useEffect } from 'react';
import { Shell } from '@/components/layout/Shell';
import { useSurfaceStore } from '@/stores/surface-store';
import { useMetadataStore } from '@/stores/metadata-store';
import { useUiStore } from '@/stores/ui-store';
import { sendToBackground, onMessage, getInspectedTabId } from '@/lib/messaging/bridge';
import { loadPreferences } from '@/lib/storage/preferences';
import { normalizeDataverseUrl } from '@/lib/utils/surface-detection';
import type { ExtensionMessage } from '@/lib/messaging/messages';
import type { SurfaceInfo, CsrfTokenInfo } from '@/lib/api/types';

export default function App() {
  const { setSurface, setEnvironment, setPortalUrl, setUserId, setCsrfToken, setConnected } = useSurfaceStore();
  const { loadTables, loadSolutions } = useMetadataStore();
  const { loadFromPreferences } = useUiStore();

  useEffect(() => {
    // Load UI preferences
    loadFromPreferences().catch(() => {});

    // Get surface info from the inspected tab
    const tabId = getInspectedTabId();
    if (tabId < 0) return;

    // Query the background for surface info
    sendToBackground<SurfaceInfo>({
      type: 'GET_SURFACE_INFO',
      payload: { tabId },
    }).then(response => {
      if (response.success && response.data) {
        const info = response.data;
        setSurface(info.surface);
        if (info.environmentUrl) {
          setEnvironment(info.environmentUrl, info.environmentName ?? undefined);
          setConnected(true);
          loadTables(info.environmentUrl);
          loadSolutions(info.environmentUrl);
        } else if (info.surface === 'power-pages') {
          loadPreferences().then(prefs => {
            const saved = prefs.recentEnvironments.map(normalizeDataverseUrl).find(Boolean);
            if (!saved) return;
            const name = new URL(saved).hostname.split('.')[0];
            setEnvironment(saved, name);
            setConnected(true);
            loadTables(saved);
            loadSolutions(saved);
          }).catch(() => {});
        }
        if (info.portalUrl) setPortalUrl(info.portalUrl);
        if (info.userId) setUserId(info.userId);
      }
    }).catch(() => {});

    // Also query for CSRF token
    sendToBackground<CsrfTokenInfo>({
      type: 'GET_CSRF_TOKEN',
      payload: { tabId },
    }).then(response => {
      if (response.success && response.data) {
        setCsrfToken(response.data);
      }
    }).catch(() => {});

    // Listen for surface/CSRF updates from the background
    const handleMessage = (message: ExtensionMessage) => {
      if (message.type === 'SURFACE_DETECTED') {
        const info = message.payload;
        setSurface(info.surface);
        if (info.environmentUrl) {
          setEnvironment(info.environmentUrl, info.environmentName ?? undefined);
          setConnected(true);
          loadTables(info.environmentUrl);
          loadSolutions(info.environmentUrl);
        }
      }
      if (message.type === 'CSRF_TOKEN') {
        setCsrfToken(message.payload);
      }
    };

    const unsubscribe = onMessage(handleMessage);
    return () => unsubscribe();
  }, []);

  return <Shell />;
}
