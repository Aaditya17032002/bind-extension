import { describe, it, expect } from 'vitest';
import {
  buildDataverseUrl,
  buildPowerPagesUrl,
  buildODataBind,
  cleanGuid,
  isValidGuid,
  formatValueForDisplay,
  getTypeColor,
} from '../../src/lib/utils/odata-helpers';

describe('OData Helpers', () => {
  it('should clean and validate GUIDs correctly', () => {
    const rawGuid = '{A1B2C3D4-E5F6-7890-ABCD-EF1234567890}';
    expect(cleanGuid(rawGuid)).toBe('a1b2c3d4-e5f6-7890-abcd-ef1234567890');
    expect(isValidGuid(rawGuid)).toBe(true);
    expect(isValidGuid('not-a-guid')).toBe(false);
  });

  it('should build correct Dataverse URLs', () => {
    const envUrl = 'https://org.crm.dynamics.com';
    const collectionName = 'contacts';
    const recordId = '12345678-1234-1234-1234-1234567890ab';

    const url1 = buildDataverseUrl(envUrl, collectionName);
    expect(url1).toBe('https://org.crm.dynamics.com/api/data/v9.2/contacts');

    const url2 = buildDataverseUrl(envUrl, collectionName, recordId, { select: ['firstname', 'lastname'], top: 5 });
    expect(url2).toBe('https://org.crm.dynamics.com/api/data/v9.2/contacts(12345678-1234-1234-1234-1234567890ab)?$select=firstname,lastname&$top=5');
  });

  it('should build correct Power Pages URLs', () => {
    const portalUrl = 'https://portal.powerappsportals.com/';
    const collectionName = 'accounts';

    const url = buildPowerPagesUrl(portalUrl, collectionName, undefined, { filter: "name eq 'Test'" });
    expect(url).toBe('https://portal.powerappsportals.com/_api/accounts?$filter=name eq \'Test\'');
  });

  it('should build correct OData bind payloads', () => {
    const navProp = 'parentcustomerid_account';
    const collection = 'accounts';
    const id = '87654321-4321-4321-4321-0987654321ba';

    const bind = buildODataBind(navProp, collection, id);
    expect(bind.key).toBe('parentcustomerid_account@odata.bind');
    expect(bind.value).toBe('/accounts(87654321-4321-4321-4321-0987654321ba)');
  });

  it('should format values for display', () => {
    expect(formatValueForDisplay(null, 'String')).toBe('—');
    expect(formatValueForDisplay(true, 'Boolean')).toBe('Yes');
    expect(formatValueForDisplay(false, 'Boolean')).toBe('No');
    expect(formatValueForDisplay('John', 'String')).toBe('John');
  });

  it('should return correct type colors', () => {
    expect(getTypeColor('String')).toBe('var(--type-string)');
    expect(getTypeColor('Lookup')).toBe('var(--type-lookup)');
    expect(getTypeColor('Unknown')).toBe('var(--text-tertiary)');
  });
});
