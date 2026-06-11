// ═══════════════════════════════════════════════════════════════
// Content Script (Isolated World)
// Relays messages between the Main World script and extension background
// ═══════════════════════════════════════════════════════════════

import { sendToBackground, onMessage } from '@/lib/messaging/bridge';
import type { ExtensionMessage } from '@/lib/messaging/messages';

export default defineContentScript({
  matches: [
    '*://*.powerappsportals.com/*',
    '*://*.microsoftcrmportals.com/*',
    '*://*.crm.dynamics.com/*',
    '*://*.crm2.dynamics.com/*',
    '*://*.crm3.dynamics.com/*',
    '*://*.crm4.dynamics.com/*',
    '*://*.crm5.dynamics.com/*',
    '*://*.crm6.dynamics.com/*',
    '*://*.crm7.dynamics.com/*',
    '*://*.crm8.dynamics.com/*',
    '*://*.crm9.dynamics.com/*',
    '*://*.crm11.dynamics.com/*',
    '*://*.crm12.dynamics.com/*',
    '*://*.crm14.dynamics.com/*',
    '*://*.crm15.dynamics.com/*',
    '*://*.crm16.dynamics.com/*',
    '*://*.crm17.dynamics.com/*',
    '*://*.crm19.dynamics.com/*',
    '*://*.crm20.dynamics.com/*',
    '*://*.crm21.dynamics.com/*',
    '*://*.dynamics.us/*',
  ],
  runAt: 'document_idle',

  main() {
    let lastSurfaceInfo: any = null;
    let lastCsrfToken: string | null = null;
    let csrfExtractedAt: number = 0;

    // Listen for messages from the MAIN world script
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;

      if (event.data?.type === 'PP_DEVTOOLS_SURFACE_INFO') {
        const info = event.data.payload;
        lastSurfaceInfo = info;
        sendToBackground({
          type: 'SURFACE_DETECTED',
          payload: info,
        });
      }

      if (event.data?.type === 'PP_DEVTOOLS_CSRF_TOKEN') {
        const token = event.data.payload;
        lastCsrfToken = token;
        csrfExtractedAt = Date.now();
        sendToBackground({
          type: 'CSRF_TOKEN',
          payload: {
            token,
            extractedAt: csrfExtractedAt,
            isLikelyExpired: false,
          },
        });
      }

      if (event.data?.type === 'PP_DEVTOOLS_INTERCEPTED_REQUEST') {
        sendToBackground({
          type: 'INTERCEPTED_REQUEST',
          payload: event.data.payload,
        });
      }
    });

    // Listen for requests from background or panel
    onMessage((message: ExtensionMessage, _sender, sendResponse) => {
      if (message.type === 'GET_SURFACE_INFO') {
        if (lastSurfaceInfo) {
          sendResponse({ success: true, data: lastSurfaceInfo });
        } else {
          // Ask MAIN world to detect and send again
          window.postMessage({ type: 'PP_DEVTOOLS_GET_SURFACE' }, '*');
          // Wait a bit and reply
          setTimeout(() => {
            sendResponse({ success: !!lastSurfaceInfo, data: lastSurfaceInfo });
          }, 150);
        }
        return true; // Async reply
      }

      if (message.type === 'GET_CSRF_TOKEN') {
        if (lastCsrfToken) {
          sendResponse({
            success: true,
            data: {
              token: lastCsrfToken,
              extractedAt: csrfExtractedAt,
              isLikelyExpired: (Date.now() - csrfExtractedAt) / 60000 > 20,
            },
          });
        } else {
          window.postMessage({ type: 'PP_DEVTOOLS_REFRESH_CSRF' }, '*');
          setTimeout(() => {
            sendResponse({
              success: !!lastCsrfToken,
              data: lastCsrfToken
                ? {
                    token: lastCsrfToken,
                    extractedAt: csrfExtractedAt,
                    isLikelyExpired: false,
                  }
                : null,
            });
          }, 150);
        }
        return true; // Async reply
      }

      return false;
    });
  },
});
