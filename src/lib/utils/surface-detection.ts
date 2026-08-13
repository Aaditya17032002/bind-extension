// ═══════════════════════════════════════════════════════════════
// Surface Detection — Identifies Power Pages vs Model-Driven Apps
// ═══════════════════════════════════════════════════════════════

import type { SurfaceType, SurfaceInfo } from '../api/types';
import { DATAVERSE_DOMAINS, POWER_PAGES_DOMAINS } from './constants';

/**
 * Detect which surface the current page belongs to.
 * Runs in the content script context (has DOM access).
 */
export function detectSurface(): SurfaceInfo {
  const hostname = window.location.hostname.toLowerCase();
  const result: SurfaceInfo = {
    surface: 'unknown',
    environmentUrl: null,
    environmentName: null,
    userId: null,
    portalUrl: null,
  };

  // Check for Model-Driven App first (Xrm global)
  if (isModelDrivenApp()) {
    result.surface = 'model-driven';
    result.environmentUrl = extractMdaEnvironmentUrl();
    result.environmentName = extractMdaEnvironmentName();
    result.userId = extractMdaUserId();
    return result;
  }

  // Check for Power Pages
  if (isPowerPagesPortal(hostname)) {
    result.surface = 'power-pages';
    result.portalUrl = window.location.origin;
    result.environmentUrl = extractPortalEnvironmentUrl();
    return result;
  }

  return result;
}

/**
 * Check if the current page is a Model-Driven App by probing for Xrm global.
 */
function isModelDrivenApp(): boolean {
  try {
    // @ts-expect-error — Xrm is a global in MDA pages
    return typeof window.Xrm !== 'undefined' && window.Xrm !== null;
  } catch {
    return false;
  }
}

/**
 * Check if the hostname matches a known Power Pages domain,
 * or if the page has the CSRF token input (custom domain support).
 */
function isPowerPagesPortal(hostname: string): boolean {
  // Check known portal domains
  for (const domain of POWER_PAGES_DOMAINS) {
    if (hostname.endsWith(domain)) {
      return true;
    }
  }

  // Check for CSRF token input (custom domain fallback)
  const csrfInput = document.querySelector<HTMLInputElement>(
    'input[name="__RequestVerificationToken"]'
  );
  if (csrfInput) {
    return true;
  }

  return false;
}

/**
 * Extract environment URL from MDA's Xrm context.
 */
function extractMdaEnvironmentUrl(): string | null {
  try {
    // @ts-expect-error — Xrm global
    const clientUrl = window.Xrm?.Utility?.getGlobalContext?.()?.getClientUrl?.();
    if (clientUrl) return clientUrl;

    // Fallback: derive from hostname
    const hostname = window.location.hostname;
    for (const domain of DATAVERSE_DOMAINS) {
      if (hostname.endsWith(domain)) {
        return `https://${hostname}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extract org name from MDA context.
 */
function extractMdaEnvironmentName(): string | null {
  try {
    // @ts-expect-error — Xrm global
    const orgName = window.Xrm?.Utility?.getGlobalContext?.()?.getOrgUniqueName?.();
    if (orgName) return orgName;

    // Fallback: first subdomain segment
    const parts = window.location.hostname.split('.');
    return parts[0] || null;
  } catch {
    return null;
  }
}

/**
 * Extract user ID from MDA context.
 */
function extractMdaUserId(): string | null {
  try {
    // @ts-expect-error — Xrm global
    const userId = window.Xrm?.Utility?.getGlobalContext?.()?.userSettings?.userId;
    return userId ? userId.replace(/[{}]/g, '') : null;
  } catch {
    return null;
  }
}

/**
 * Attempt to extract the Dataverse environment URL from a Power Pages page.
 * This is used for cross-tab metadata loading.
 */
function extractPortalEnvironmentUrl(): string | null {
  try {
    // Check meta tags or embedded config for org URL
    const metaTags = document.querySelectorAll('meta');
    for (const meta of metaTags) {
      const content = meta.getAttribute('content') || '';
      for (const domain of DATAVERSE_DOMAINS) {
        if (content.includes(domain)) {
          const match = content.match(new RegExp(`https?://[^"'\\s]*${domain.replace('.', '\\.')}`, 'i'));
          if (match) return match[0];
        }
      }
    }

    // Check for embedded script vars
    const scripts = document.querySelectorAll('script:not([src])');
    for (const script of scripts) {
      const text = script.textContent || '';
      for (const domain of DATAVERSE_DOMAINS) {
        const match = text.match(new RegExp(`https?://[\\w.-]*\\.${domain.replace('.', '\\.')}`, 'i'));
        if (match) return match[0];
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Check if a given URL is a Dataverse environment URL.
 */
export function isDataverseUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return DATAVERSE_DOMAINS.some(d => hostname.endsWith(d));
  } catch {
    return false;
  }
}

/** Normalize pasted org URLs to origin, e.g. https://org.crm.dynamics.com */
export function normalizeDataverseUrl(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (!isDataverseUrl(url.origin)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Determine the surface type from a URL string.
 */
export function getSurfaceFromUrl(url: string): SurfaceType {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (DATAVERSE_DOMAINS.some(d => hostname.endsWith(d))) {
      return 'model-driven';
    }
    if (POWER_PAGES_DOMAINS.some(d => hostname.endsWith(d))) {
      return 'power-pages';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}
