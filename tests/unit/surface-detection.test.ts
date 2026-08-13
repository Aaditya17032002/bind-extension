import { describe, it, expect } from 'vitest';
import { isDataverseUrl, getSurfaceFromUrl, normalizeDataverseUrl } from '../../src/lib/utils/surface-detection';

describe('Surface Detection', () => {
  it('should identify Dataverse URLs correctly', () => {
    expect(isDataverseUrl('https://myorg.crm.dynamics.com')).toBe(true);
    expect(isDataverseUrl('https://myorg.crm2.dynamics.com/')).toBe(true);
    expect(isDataverseUrl('https://myorg.dynamics.us')).toBe(true);
    expect(isDataverseUrl('https://google.com')).toBe(false);
    expect(isDataverseUrl('invalid-url')).toBe(false);
  });

  it('should normalize pasted Dataverse URLs', () => {
    expect(normalizeDataverseUrl('org.crm8.dynamics.com')).toBe('https://org.crm8.dynamics.com');
    expect(normalizeDataverseUrl('https://org.crm.dynamics.com/main.aspx')).toBe('https://org.crm.dynamics.com');
    expect(normalizeDataverseUrl('https://lpi-unified-portal.powerappsportals.com')).toBe(null);
  });

  it('should get correct surface from URL', () => {
    expect(getSurfaceFromUrl('https://myorg.crm.dynamics.com')).toBe('model-driven');
    expect(getSurfaceFromUrl('https://mysite.powerappsportals.com/page')).toBe('power-pages');
    expect(getSurfaceFromUrl('https://mysite.customdomain.com')).toBe('unknown');
  });
});
