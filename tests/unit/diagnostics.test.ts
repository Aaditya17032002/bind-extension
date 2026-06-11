import { describe, it, expect } from 'vitest';
import { runPayloadDiagnostics } from '../../src/lib/utils/diagnostics';
import type { TableSummary, TableDetail } from '../../src/lib/api/types';

describe('Diagnostics Engine', () => {
  const mockTables: TableSummary[] = [
    {
      logicalName: 'contact',
      schemaName: 'Contact',
      logicalCollectionName: 'contacts',
      displayName: 'Contact',
      primaryIdAttribute: 'contactid',
      primaryNameAttribute: 'fullname',
      isCustomEntity: false,
      isActivity: false,
      isIntersect: false,
    },
    {
      logicalName: 'account',
      schemaName: 'Account',
      logicalCollectionName: 'accounts',
      displayName: 'Account',
      primaryIdAttribute: 'accountid',
      primaryNameAttribute: 'name',
      isCustomEntity: false,
      isActivity: false,
      isIntersect: false,
    }
  ];

  const mockContactDetail: TableDetail = {
    ...mockTables[0],
    attributes: [
      {
        logicalName: 'firstname',
        schemaName: 'FirstName',
        attributeType: 'String',
        displayName: 'First Name',
        requiredLevel: 'None',
        isValidForCreate: true,
        isValidForUpdate: true,
        isValidForRead: true,
        maxLength: 10,
      },
      {
        logicalName: 'lastname',
        schemaName: 'LastName',
        attributeType: 'String',
        displayName: 'Last Name',
        requiredLevel: 'ApplicationRequired',
        isValidForCreate: true,
        isValidForUpdate: true,
        isValidForRead: true,
      },
      {
        logicalName: 'parentcustomerid',
        schemaName: 'ParentCustomerId',
        attributeType: 'Lookup',
        displayName: 'Parent Customer',
        requiredLevel: 'None',
        isValidForCreate: true,
        isValidForUpdate: true,
        isValidForRead: true,
      },
      {
        logicalName: 'gendercode',
        schemaName: 'GenderCode',
        attributeType: 'Integer',
        displayName: 'Gender',
        requiredLevel: 'None',
        isValidForCreate: true,
        isValidForUpdate: true,
        isValidForRead: true,
      },
      {
        logicalName: 'donotbulkemail',
        schemaName: 'DoNotBulkEmail',
        attributeType: 'Boolean',
        displayName: 'Do Not Bulk Email',
        requiredLevel: 'None',
        isValidForCreate: true,
        isValidForUpdate: true,
        isValidForRead: true,
      }
    ],
    relationships: [
      {
        schemaName: 'contact_customer_accounts',
        referencingAttribute: 'parentcustomerid',
        referencedEntity: 'account',
        referencedEntityNavigationPropertyName: 'parentcustomerid_account',
        referencingEntityNavigationPropertyName: 'contact_customer_accounts',
      }
    ],
    lookups: [
      {
        logicalName: 'parentcustomerid',
        schemaName: 'ParentCustomerId',
        targets: ['account'],
      }
    ]
  };

  const mockTableDetails = {
    contact: mockContactDetail,
  };

  it('should pass on valid contact POST payload', () => {
    const payload = JSON.stringify({
      firstname: 'John',
      lastname: 'Doe',
      'parentcustomerid@odata.bind': '/accounts(a1b2c3d4-e5f6-7890-abcd-ef1234567890)',
      donotbulkemail: true,
    });

    const result = runPayloadDiagnostics(
      'https://myorg.crm.dynamics.com/api/data/v9.2/contacts',
      'POST',
      payload,
      mockTables,
      mockTableDetails
    );

    expect(result.matchedTable?.logicalName).toBe('contact');
    const errors = result.checks.filter(c => c.status === 'error');
    expect(errors.length).toBe(0);

    const passed = result.checks.find(c => c.status === 'passed');
    expect(passed).toBeDefined();
  });

  it('should flag raw lookup GUIDs (OData format violation)', () => {
    const payload = JSON.stringify({
      firstname: 'John',
      lastname: 'Doe',
      parentcustomerid: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    });

    const result = runPayloadDiagnostics(
      'https://myorg.crm.dynamics.com/api/data/v9.2/contacts',
      'POST',
      payload,
      mockTables,
      mockTableDetails
    );

    const lookupError = result.checks.find(c => c.id === 'lookup_raw_parentcustomerid');
    expect(lookupError).toBeDefined();
    expect(lookupError?.status).toBe('error');
    expect(lookupError?.message).toContain('passed directly as raw value');
  });

  it('should flag malformed @odata.bind values', () => {
    const payload = JSON.stringify({
      firstname: 'John',
      lastname: 'Doe',
      'parentcustomerid@odata.bind': 'not-a-valid-bind-pattern',
    });

    const result = runPayloadDiagnostics(
      'https://myorg.crm.dynamics.com/api/data/v9.2/contacts',
      'POST',
      payload,
      mockTables,
      mockTableDetails
    );

    const formatError = result.checks.find(c => c.id === 'lookup_bind_format_parentcustomerid@odata.bind');
    expect(formatError).toBeDefined();
    expect(formatError?.status).toBe('error');
    expect(formatError?.message).toContain('is malformed');
  });

  it('should check for missing required fields on POST', () => {
    const payload = JSON.stringify({
      firstname: 'John',
    });

    const result = runPayloadDiagnostics(
      'https://myorg.crm.dynamics.com/api/data/v9.2/contacts',
      'POST',
      payload,
      mockTables,
      mockTableDetails
    );

    const reqError = result.checks.find(c => c.id === 'required_missing_lastname');
    expect(reqError).toBeDefined();
    expect(reqError?.status).toBe('error');
    expect(reqError?.message).toContain('is missing from payload');
  });

  it('should check for string max length overflow', () => {
    const payload = JSON.stringify({
      firstname: 'JohnWithAveryLongFirstNameExceedingTenChars',
      lastname: 'Doe',
    });

    const result = runPayloadDiagnostics(
      'https://myorg.crm.dynamics.com/api/data/v9.2/contacts',
      'POST',
      payload,
      mockTables,
      mockTableDetails
    );

    const lenError = result.checks.find(c => c.id === 'string_overflow_firstname');
    expect(lenError).toBeDefined();
    expect(lenError?.status).toBe('error');
    expect(lenError?.message).toContain('exceeds maximum allowable length');
  });

  it('should validate numeric types (integers)', () => {
    const payload = JSON.stringify({
      firstname: 'John',
      lastname: 'Doe',
      gendercode: 12.5, // float instead of integer
    });

    const result = runPayloadDiagnostics(
      'https://myorg.crm.dynamics.com/api/data/v9.2/contacts',
      'POST',
      payload,
      mockTables,
      mockTableDetails
    );

    const floatError = result.checks.find(c => c.id === 'type_integer_gendercode');
    expect(floatError).toBeDefined();
    expect(floatError?.status).toBe('error');
    expect(floatError?.message).toContain('Expected integer value');
  });
});
