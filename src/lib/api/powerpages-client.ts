// ═══════════════════════════════════════════════════════════════
// Power Pages Web API Client
// Uses /_api/ with CSRF token for authenticated operations
// ═══════════════════════════════════════════════════════════════

import type { ApiResult, RequestMetadata, ResponseMetadata, RecordData } from './types';
import { PP_HEADERS, POWER_PAGES_API_PATH } from '../utils/constants';

/**
 * Power Pages /_api/ client.
 * Same-origin requests from the content script context.
 */
export class PowerPagesClient {
  private csrfToken: string | null = null;

  constructor(private readonly portalUrl: string) {}

  private get baseUrl(): string {
    return `${this.portalUrl.replace(/\/$/, '')}${POWER_PAGES_API_PATH}`;
  }

  setCsrfToken(token: string): void {
    this.csrfToken = token;
  }

  getCsrfToken(): string | null {
    return this.csrfToken;
  }

  // ── CRUD ──

  async fetchRecord(
    collectionName: string,
    recordId: string,
    columns?: string[]
  ): Promise<ApiResult<RecordData>> {
    let url = `${this.baseUrl}/${collectionName}(${recordId})`;
    if (columns?.length) {
      url += `?$select=${columns.join(',')}`;
    }
    return this.request<RecordData>('GET', url);
  }

  async createRecord(
    collectionName: string,
    data: RecordData
  ): Promise<ApiResult<RecordData>> {
    const url = `${this.baseUrl}/${collectionName}`;
    return this.request<RecordData>('POST', url, data);
  }

  async updateRecord(
    collectionName: string,
    recordId: string,
    data: RecordData
  ): Promise<ApiResult<void>> {
    const url = `${this.baseUrl}/${collectionName}(${recordId})`;
    return this.request<void>('PATCH', url, data);
  }

  async deleteRecord(
    collectionName: string,
    recordId: string
  ): Promise<ApiResult<void>> {
    const url = `${this.baseUrl}/${collectionName}(${recordId})`;
    return this.request<void>('DELETE', url);
  }

  async searchRecords(
    collectionName: string,
    searchField: string,
    searchTerm: string,
    selectFields?: string[],
    top: number = 10
  ): Promise<ApiResult<RecordData[]>> {
    let url = `${this.baseUrl}/${collectionName}?$filter=contains(${searchField},'${encodeURIComponent(searchTerm)}')&$top=${top}`;
    if (selectFields?.length) {
      url += `&$select=${selectFields.join(',')}`;
    }
    const result = await this.request<{ value: RecordData[] }>('GET', url);
    if (result.success && result.data) {
      return { ...result, data: result.data.value };
    }
    return result as unknown as ApiResult<RecordData[]>;
  }

  /**
   * Probe if a table is accessible via /_api/ on this portal.
   * Returns: 'readable' | 'blocked' | 'not-enabled'
   */
  async probeTableAccess(collectionName: string): Promise<'readable' | 'blocked' | 'not-enabled'> {
    try {
      const url = `${this.baseUrl}/${collectionName}?$top=0`;
      const response = await fetch(url, {
        method: 'GET',
        headers: { ...PP_HEADERS },
        credentials: 'include',
      });
      if (response.ok) return 'readable';
      if (response.status === 403) return 'blocked';
      return 'not-enabled';
    } catch {
      return 'not-enabled';
    }
  }

  // ── Core Request ──

  private async request<T>(
    method: string,
    url: string,
    body?: unknown,
    isRetry = false
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { ...PP_HEADERS };

    // Attach CSRF token for write operations
    if (method !== 'GET' && this.csrfToken) {
      headers['__RequestVerificationToken'] = this.csrfToken;
    }

    const requestMeta: RequestMetadata = {
      method,
      url,
      headers,
      body: body ? JSON.stringify(body, null, 2) : undefined,
      timestamp: Date.now(),
    };

    try {
      const fetchOptions: RequestInit = {
        method,
        headers,
        credentials: 'include',
      };

      if (body && (method === 'POST' || method === 'PATCH' || method === 'PUT')) {
        fetchOptions.body = JSON.stringify(body);
      }

      const startTime = performance.now();
      const response = await fetch(url, fetchOptions);
      const timing = Math.round(performance.now() - startTime);

      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((v, k) => { responseHeaders[k] = v; });

      let responseBody = '';
      let data: T | undefined;

      if (response.status !== 204) {
        responseBody = await response.text();
        try {
          data = JSON.parse(responseBody);
        } catch {
          // Non-JSON response
        }
      }

      const responseMeta: ResponseMetadata = {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        body: responseBody,
        timing,
      };

      // Handle 403 — CSRF token may be expired, retry once
      if (response.status === 403 && !isRetry && method !== 'GET') {
        const refreshed = await this.refreshTokenFromPage();
        if (refreshed) {
          return this.request<T>(method, url, body, true);
        }
      }

      if (!response.ok) {
        let errorBody: unknown;
        try { errorBody = JSON.parse(responseBody); } catch { errorBody = responseBody; }

        const errObj = (errorBody as any)?.error;
        return {
          success: false,
          error: {
            code: String(errObj?.code ?? response.status),
            message: String(errObj?.message ?? (errorBody as any)?.Message ?? response.statusText),
            raw: errorBody,
          },
          request: requestMeta,
          response: responseMeta,
        };
      }

      return {
        success: true,
        data,
        request: requestMeta,
        response: responseMeta,
      };
    } catch (err) {
      return {
        success: false,
        error: {
          code: 'NETWORK_ERROR',
          message: err instanceof Error ? err.message : 'Network request failed',
          raw: err,
        },
        request: requestMeta,
      };
    }
  }

  /**
   * Attempt to refresh the CSRF token from the page DOM.
   */
  private async refreshTokenFromPage(): Promise<boolean> {
    try {
      // Try shell.getTokenDeferred()
      // @ts-expect-error — shell is a Power Pages global
      if (typeof window.shell?.getTokenDeferred === 'function') {
        const token = await new Promise<string>((resolve, reject) => {
          // @ts-expect-error — shell global
          window.shell.getTokenDeferred().done(resolve).fail(reject);
        });
        if (token) {
          this.csrfToken = token;
          return true;
        }
      }
    } catch {
      // Fallback
    }

    // Try DOM
    const input = document.querySelector<HTMLInputElement>(
      'input[name="__RequestVerificationToken"]'
    );
    if (input?.value) {
      this.csrfToken = input.value;
      return true;
    }

    return false;
  }
}
