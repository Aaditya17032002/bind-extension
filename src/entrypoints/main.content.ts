// ═══════════════════════════════════════════════════════════════
// Content Script (Main World)
// Runs in the page context to access window.Xrm and window.shell
// ═══════════════════════════════════════════════════════════════

import type { SurfaceInfo } from '@/lib/api/types';
import { DATAVERSE_DOMAINS, POWER_PAGES_DOMAINS } from '@/lib/utils/constants';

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
  world: 'MAIN',
  runAt: 'document_idle',

  main() {
    let mdaDetected = false;
    let pagesDetected = false;

    function setupInterceptors() {
      // ── Fetch Interceptor ──
      const originalFetch = window.fetch;
      window.fetch = async function (input, init) {
        let url = '';
        if (typeof input === 'string') {
          url = input;
        } else if (input instanceof URL) {
          url = input.href;
        } else if (input && typeof input === 'object' && 'url' in input) {
          url = (input as any).url;
        }

        const method = ((init?.method || (typeof input === 'object' && (input as any).method) || 'GET') as string).toUpperCase();
        const isTargetApi = url.includes('/_api/') || url.includes('/api/data/');
        const isWrite = method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE';

        let requestBody: string | null = null;
        if (isTargetApi && isWrite && init?.body) {
          if (typeof init.body === 'string') {
            requestBody = init.body;
          } else {
            try {
              requestBody = JSON.stringify(init.body);
            } catch {
              requestBody = '[Non-string payload]';
            }
          }
        }

        try {
          const response = await originalFetch.apply(this, [input, init]);
          if (isTargetApi && isWrite) {
            const cloned = response.clone();
            cloned.text().then((text) => {
              window.postMessage({
                type: 'PP_DEVTOOLS_INTERCEPTED_REQUEST',
                payload: {
                  url,
                  method,
                  payload: requestBody,
                  status: response.status,
                  responseBody: text,
                },
              }, '*');
            }).catch(() => {});
          }
          return response;
        } catch (error: any) {
          if (isTargetApi && isWrite) {
            window.postMessage({
              type: 'PP_DEVTOOLS_INTERCEPTED_REQUEST',
              payload: {
                url,
                method,
                payload: requestBody,
                status: 0,
                responseBody: error?.message || 'Network Error',
              },
            }, '*');
          }
          throw error;
        }
      };

      // ── XHR Interceptor ──
      const originalOpen = XMLHttpRequest.prototype.open;
      const originalSend = XMLHttpRequest.prototype.send;

      XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: any[]) {
        (this as any)._url = typeof url === 'string' ? url : (url as URL).href;
        (this as any)._method = method;
        return originalOpen.apply(this, [method, url, ...rest] as any);
      };

      XMLHttpRequest.prototype.send = function (body?: any) {
        const url = (this as any)._url || '';
        const method = ((this as any)._method || 'GET').toUpperCase();
        const isTargetApi = url.includes('/_api/') || url.includes('/api/data/');
        const isWrite = method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE';

        let requestBody: string | null = null;
        if (isTargetApi && isWrite && body) {
          if (typeof body === 'string') {
            requestBody = body;
          } else {
            try {
              requestBody = JSON.stringify(body);
            } catch {
              requestBody = '[Non-string payload]';
            }
          }
        }

        if (isTargetApi && isWrite) {
          this.addEventListener('loadend', () => {
            window.postMessage({
              type: 'PP_DEVTOOLS_INTERCEPTED_REQUEST',
              payload: {
                url,
                method,
                payload: requestBody,
                status: this.status,
                responseBody: this.responseText,
              },
            }, '*');
          });
        }

        return originalSend.apply(this, [body]);
      };
    }

    setupInterceptors();

    function detect() {
      const hostname = window.location.hostname.toLowerCase();
      const win = window as any;

      // 1. Check for Model-Driven App (window.Xrm)
      if (typeof win.Xrm !== 'undefined' && win.Xrm !== null) {
        let clientUrl = window.location.origin;
        let orgName = hostname.split('.')[0];
        let userId: string | null = null;

        try {
          const context = win.Xrm.Utility?.getGlobalContext?.();
          if (context) {
            clientUrl = context.getClientUrl() || clientUrl;
            orgName = context.getOrgUniqueName() || orgName;
            userId = context.userSettings?.userId?.replace(/[{}]/g, '') || null;
          }
        } catch {
          // Fallback to defaults
        }

        const info: SurfaceInfo = {
          surface: 'model-driven',
          environmentUrl: clientUrl,
          environmentName: orgName,
          userId,
          portalUrl: null,
        };

        window.postMessage({ type: 'PP_DEVTOOLS_SURFACE_INFO', payload: info }, '*');
        mdaDetected = true;
        return;
      }

      // 2. Check for Power Pages
      const hasTokenInput = document.querySelector('input[name="__RequestVerificationToken"]');
      const isKnownPortal = POWER_PAGES_DOMAINS.some(d => hostname.endsWith(d));
      if (isKnownPortal || hasTokenInput) {
        let envUrl: string | null = null;
        try {
          // Check meta tags for environment URL
          const metaTags = document.querySelectorAll('meta');
          for (const meta of metaTags) {
            const content = meta.getAttribute('content') || '';
            for (const domain of DATAVERSE_DOMAINS) {
              if (content.includes(domain)) {
                const match = content.match(new RegExp(`https?://[^"'\\s]*${domain.replace('.', '\\.')}`, 'i'));
                if (match) envUrl = match[0];
              }
            }
          }

          // Fallback: check embedded script texts
          if (!envUrl) {
            const scripts = document.querySelectorAll('script:not([src])');
            for (const script of scripts) {
              const text = script.textContent || '';
              for (const domain of DATAVERSE_DOMAINS) {
                const match = text.match(new RegExp(`https?://[\\w.-]*\\.${domain.replace('.', '\\.')}`, 'i'));
                if (match) envUrl = match[0];
              }
            }
          }
        } catch {
          // Ignore
        }

        const info: SurfaceInfo = {
          surface: 'power-pages',
          portalUrl: window.location.origin,
          environmentUrl: envUrl,
          environmentName: null,
          userId: null,
        };

        window.postMessage({ type: 'PP_DEVTOOLS_SURFACE_INFO', payload: info }, '*');
        pagesDetected = true;

        // Extract CSRF
        extractCsrf();
      }
    }

    async function extractCsrf() {
      const win = window as any;
      try {
        if (typeof win.shell?.getTokenDeferred === 'function') {
          win.shell.getTokenDeferred().done((token: string) => {
            if (token) {
              window.postMessage({ type: 'PP_DEVTOOLS_CSRF_TOKEN', payload: token }, '*');
            }
          }).fail(() => {
            fallbackDomCsrf();
          });
          return;
        }
      } catch {
        // Fallback
      }

      fallbackDomCsrf();
    }

    function fallbackDomCsrf() {
      const input = document.querySelector<HTMLInputElement>('input[name="__RequestVerificationToken"]');
      if (input?.value) {
        window.postMessage({ type: 'PP_DEVTOOLS_CSRF_TOKEN', payload: input.value }, '*');
      }
    }

    // Run detection initially
    detect();

    // Poll for late-loading variables (like Xrm) up to 20 seconds
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      detect();
      if (mdaDetected || pagesDetected || attempts >= 20) {
        clearInterval(interval);
      }
    }, 1000);

    // Listen for requests from isolated world
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      if (event.data?.type === 'PP_DEVTOOLS_REFRESH_CSRF') {
        extractCsrf();
      }
      if (event.data?.type === 'PP_DEVTOOLS_GET_SURFACE') {
        detect();
      }
    });
  }
});
