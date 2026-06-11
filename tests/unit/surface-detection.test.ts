import { describe, it, expect } from 'vitest';
import { isDataverseUrl, getSurfaceFromUrl } from '../../src/lib/utils/surface-detection';

describe('Surface Detection', () => {
  it('should identify Dataverse URLs correctly', () => {
    expect(isDataverseUrl('https://myorg.crm.dynamics.com')).toBe(true);
    expect(isDataverseUrl('https://myorg.crm2.dynamics.com/')).toBe(true);
    expect(isDataverseUrl('https://myorg.dynamics.us')).toBe(true);
    expect(isDataverseUrl('https://google.com')).toBe(false);
    expect(isDataverseUrl('invalid-url')).toBe(false);
  });

  it('should get correct surface from URL', () => {
    expect(getSurfaceFromUrl('https://myorg.crm.dynamics.com')).toBe('model-driven');
    expect(getSurfaceFromUrl('https://mysite.powerappsportals.com/page')).toBe('power-pages');
    expect(getSurfaceFromUrl('https://mysite.customdomain.com')).toBe('unknown');
  });
});
