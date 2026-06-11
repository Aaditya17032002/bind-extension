import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setCsrfToken, getCachedToken, getCsrfStatus, formatTokenAge } from '../../src/lib/utils/csrf';

describe('CSRF Utilities', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should set and get the cached token', () => {
    setCsrfToken('test_token_123');
    expect(getCachedToken()).toBe('test_token_123');
  });

  it('should return token status and track expiration heuristic', () => {
    setCsrfToken('test_token_123');
    const status1 = getCsrfStatus();
    expect(status1).not.toBeNull();
    expect(status1?.token).toBe('test_token_123');
    expect(status1?.isLikelyExpired).toBe(false);

    // Advance time by 21 minutes (CSRF threshold is usually 20 mins)
    vi.advanceTimersByTime(21 * 60 * 1000);

    const status2 = getCsrfStatus();
    expect(status2?.isLikelyExpired).toBe(true);
  });

  it('should format token age description correctly', () => {
    const now = Date.now();
    expect(formatTokenAge(now)).toBe('0s ago');
    expect(formatTokenAge(now - 45 * 1000)).toBe('45s ago');
    expect(formatTokenAge(now - 5 * 60 * 1000)).toBe('5 min ago');
    expect(formatTokenAge(now - 2 * 60 * 60 * 1000)).toBe('2h ago');
  });
});
