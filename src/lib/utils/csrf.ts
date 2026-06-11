// ═══════════════════════════════════════════════════════════════
// CSRF Token Management for Power Pages
// ═══════════════════════════════════════════════════════════════

import type { CsrfTokenInfo } from '../api/types';
import { CSRF_EXPIRY_THRESHOLD_MINUTES } from './constants';

let cachedToken: string | null = null;
let extractedAt: number = 0;

/**
 * Extract the CSRF token from the page.
 * Tries shell.getTokenDeferred() first, then falls back to DOM input.
 */
export async function extractCsrfToken(): Promise<string | null> {
  // Try shell.getTokenDeferred() first (standard Power Pages templates)
  try {
    // @ts-expect-error — shell is a Power Pages global
    if (typeof window.shell?.getTokenDeferred === 'function') {
      const token = await new Promise<string>((resolve, reject) => {
        // @ts-expect-error — shell global
        window.shell.getTokenDeferred().done(resolve).fail(reject);
      });
      if (token) {
        cachedToken = token;
        extractedAt = Date.now();
        return token;
      }
    }
  } catch {
    // Fallback to DOM
  }

  // Try DOM hidden input
  const input = document.querySelector<HTMLInputElement>(
    'input[name="__RequestVerificationToken"]'
  );
  if (input?.value) {
    cachedToken = input.value;
    extractedAt = Date.now();
    return input.value;
  }

  return null;
}

/**
 * Get the current CSRF token status.
 */
export function getCsrfStatus(): CsrfTokenInfo | null {
  if (!cachedToken) return null;

  const ageMinutes = (Date.now() - extractedAt) / (1000 * 60);

  return {
    token: cachedToken,
    extractedAt,
    isLikelyExpired: ageMinutes > CSRF_EXPIRY_THRESHOLD_MINUTES,
  };
}

/**
 * Force refresh the CSRF token. Used after 403 responses.
 */
export async function refreshCsrfToken(): Promise<string | null> {
  cachedToken = null;
  extractedAt = 0;
  return extractCsrfToken();
}

/**
 * Get the cached token value (no extraction attempt).
 */
export function getCachedToken(): string | null {
  return cachedToken;
}

/**
 * Set the token directly (used when receiving from content script).
 */
export function setCsrfToken(token: string): void {
  cachedToken = token;
  extractedAt = Date.now();
}

/**
 * Format the token age for display.
 */
export function formatTokenAge(extractedAtMs: number): string {
  const ageMs = Date.now() - extractedAtMs;
  const seconds = Math.floor(ageMs / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}
