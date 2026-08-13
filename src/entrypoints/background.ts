// ═══════════════════════════════════════════════════════════════
// Service Worker (Background) — Cross-origin fetch engine
// Handles metadata fetching, CRUD proxying, and cache management
// ═══════════════════════════════════════════════════════════════

import { DataverseClient } from '@/lib/api/dataverse-client';
import { MetadataService } from '@/lib/api/metadata-service';
import type { ExtensionMessage, InterceptedRequest } from '@/lib/messaging/messages';
import type { SurfaceInfo, CsrfTokenInfo } from '@/lib/api/types';

export default defineBackground(() => {
  // Track surface info per tab
  const tabSurfaces = new Map<number, SurfaceInfo>();
  const tabCsrfTokens = new Map<number, CsrfTokenInfo>();
  const tabInterceptedRequests = new Map<number, InterceptedRequest[]>();
  const metadataServices = new Map<string, MetadataService>();

  function getMetadataService(envUrl: string, userId?: string): MetadataService {
    const key = `${envUrl}:${userId ?? ''}`;
    if (!metadataServices.has(key)) {
      metadataServices.set(key, new MetadataService(envUrl, userId));
    }
    return metadataServices.get(key)!;
  }

  function getDataverseClient(envUrl: string): DataverseClient {
    return new DataverseClient(envUrl);
  }

  // Listen for messages
  chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
    const tabId = sender.tab?.id;

    switch (message.type) {
      // ── From Content Script ──
      case 'SURFACE_DETECTED': {
        if (tabId) {
          tabSurfaces.set(tabId, message.payload);
          // Update extension icon badge
          const badgeText = message.payload.surface === 'power-pages' ? 'PP'
            : message.payload.surface === 'model-driven' ? 'MD' : '';
          const badgeColor = message.payload.surface === 'power-pages' ? '#7c3aed'
            : message.payload.surface === 'model-driven' ? '#2563eb' : '#6b7280';

          chrome.action.setBadgeText({ text: badgeText, tabId });
          chrome.action.setBadgeBackgroundColor({ color: badgeColor, tabId });
        }
        sendResponse({ success: true });
        return false;
      }

      case 'CSRF_TOKEN': {
        if (tabId) {
          tabCsrfTokens.set(tabId, message.payload);
        }
        sendResponse({ success: true });
        return false;
      }

      // ── From DevTools Panel ──
      case 'FETCH_TABLE_LIST': {
        const { environmentUrl, forceRefresh } = message.payload;
        const service = getMetadataService(environmentUrl);
        service.getTableList(forceRefresh)
          .then(tables => sendResponse({ success: true, data: tables }))
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true; // Async
      }

      case 'FETCH_TABLE_METADATA': {
        const { environmentUrl, tableName, forceRefresh } = message.payload;
        const service = getMetadataService(environmentUrl);
        service.getTableDetail(tableName, forceRefresh)
          .then(detail => sendResponse({ success: true, data: detail }))
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'FETCH_RECORD': {
        const { environmentUrl, collectionName, recordId, columns } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.fetchRecord(collectionName, recordId, columns)
          .then(result => sendResponse({ success: true, data: result }))
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'CREATE_RECORD': {
        const { environmentUrl, collectionName, data } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.createRecord(collectionName, data)
          .then(result => sendResponse({ success: true, data: result }))
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'UPDATE_RECORD': {
        const { environmentUrl, collectionName, recordId, data } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.updateRecord(collectionName, recordId, data)
          .then(result => sendResponse({ success: true, data: result }))
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'DELETE_RECORD': {
        const { environmentUrl, collectionName, recordId } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.deleteRecord(collectionName, recordId)
          .then(result => sendResponse({ success: true, data: result }))
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'LIST_RECORDS': {
        const { environmentUrl, collectionName, top } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.listRecords(collectionName, top)
          .then(result => {
            if (result.success) {
              sendResponse({ success: true, data: result.data });
            } else {
              sendResponse({ success: false, error: result.error?.message ?? 'List failed' });
            }
          })
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'SEARCH_RECORDS': {
        const { environmentUrl, collectionName, searchField, searchTerm, selectFields, top } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.searchRecords(collectionName, searchField, searchTerm, selectFields, top)
          .then(result => {
            if (result.success) {
              sendResponse({ success: true, data: result.data });
            } else {
              sendResponse({ success: false, error: result.error?.message ?? 'Search failed' });
            }
          })
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'REFRESH_CACHE': {
        const { environmentUrl } = message.payload;
        const service = getMetadataService(environmentUrl);
        service.clearCache()
          .then(() => service.getTableList(true))
          .then(tables => sendResponse({ success: true, data: tables }))
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'FETCH_SOLUTIONS': {
        const { environmentUrl } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.fetchSolutions()
          .then(result => {
            if (result.success && result.data) {
              sendResponse({ success: true, data: result.data });
            } else {
              sendResponse({ success: false, error: result.error?.message || 'Failed to fetch solutions' });
            }
          })
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'FETCH_SOLUTION_COMPONENTS': {
        const { environmentUrl, solutionId } = message.payload;
        const client = getDataverseClient(environmentUrl);
        client.fetchSolutionComponentObjectIds(solutionId)
          .then(result => {
            if (result.success && result.data) {
              sendResponse({ success: true, data: result.data });
            } else {
              sendResponse({ success: false, error: result.error?.message || 'Failed to fetch solution components' });
            }
          })
          .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
      }

      case 'GET_SURFACE_INFO': {
        const tabId = message.payload.tabId;
        const surface = tabSurfaces.get(tabId);
        if (surface && surface.surface !== 'unknown') {
          sendResponse({ success: true, data: surface });
          return false;
        }

        // Query the content script directly if not cached or unknown
        try {
          chrome.tabs.sendMessage(tabId, { type: 'GET_SURFACE_INFO' }, (response: any) => {
            if (chrome.runtime?.lastError) {
              sendResponse({ success: false, data: null });
              return;
            }
            if (response && response.success && response.data) {
              tabSurfaces.set(tabId, response.data);
              sendResponse({ success: true, data: response.data });
            } else {
              sendResponse({ success: false, data: null });
            }
          });
        } catch (err) {
          sendResponse({ success: false, data: null });
        }
        return true;
      }

      case 'GET_CSRF_TOKEN': {
        const csrf = tabCsrfTokens.get(message.payload.tabId);
        sendResponse({ success: !!csrf, data: csrf ?? null });
        return false;
      }

      case 'INTERCEPTED_REQUEST': {
        if (tabId) {
          const list = tabInterceptedRequests.get(tabId) || [];
          const newRequest: InterceptedRequest = {
            ...message.payload,
            id: `int_${Math.random().toString(36).substring(2, 11)}_${Date.now()}`,
            timestamp: Date.now(),
          };
          list.unshift(newRequest);
          tabInterceptedRequests.set(tabId, list.slice(0, 100));

          // Broadcast to panels
          chrome.runtime.sendMessage({
            type: 'INTERCEPTED_REQUEST_ADDED',
            payload: { tabId, request: newRequest },
          }, () => {
            // Silently discard lastError if no receivers exist
            const _ = chrome.runtime.lastError;
          });
        }
        sendResponse({ success: true });
        return false;
      }

      case 'GET_INTERCEPTED_REQUESTS': {
        const list = tabInterceptedRequests.get(message.payload.tabId) || [];
        sendResponse({ success: true, data: list });
        return false;
      }

      case 'CLEAR_INTERCEPTED_REQUESTS': {
        tabInterceptedRequests.set(message.payload.tabId, []);
        sendResponse({ success: true });
        return false;
      }

      default:
        return false;
    }
  });

  // Clean up when tabs close
  chrome.tabs.onRemoved.addListener((tabId) => {
    tabSurfaces.delete(tabId);
    tabCsrfTokens.delete(tabId);
    tabInterceptedRequests.delete(tabId);
  });
});
