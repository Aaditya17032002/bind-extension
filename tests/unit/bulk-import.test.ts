import { describe, it, expect, vi } from 'vitest';
import type { TableDetail } from '../../src/lib/api/types';
import {
  buildBulkApiPayload,
  isBlankCell,
  isEmptyGuidValue,
  parseBulkImportRow,
  parseLookupCellValue,
  resolveLookupBindings,
  shouldSkipAttributeOnInsert,
  unwrapSearchRecordResults,
} from '../../src/lib/utils/bulk-import';

const tableDetail: TableDetail = {
  logicalName: 'dcspl_asset',
  schemaName: 'dcspl_asset',
  logicalCollectionName: 'dcspl_assets',
  displayName: 'Asset',
  primaryIdAttribute: 'dcspl_assetid',
  primaryNameAttribute: 'dcspl_name',
  isCustomEntity: true,
  isActivity: false,
  isIntersect: false,
  metadataId: 'meta-1',
  attributes: [
    {
      logicalName: 'dcspl_assetid',
      schemaName: 'dcspl_assetId',
      attributeType: 'Uniqueidentifier',
      displayName: 'Asset ID',
      requiredLevel: 'SystemRequired',
      isValidForCreate: true,
      isValidForUpdate: false,
      isValidForRead: true,
    },
    {
      logicalName: 'dcspl_name',
      schemaName: 'dcspl_name',
      attributeType: 'String',
      displayName: 'Name',
      requiredLevel: 'ApplicationRequired',
      isValidForCreate: true,
      isValidForUpdate: true,
      isValidForRead: true,
      maxLength: 100,
    },
    {
      logicalName: 'ownerid',
      schemaName: 'OwnerId',
      attributeType: 'Owner',
      displayName: 'Owner',
      requiredLevel: 'SystemRequired',
      isValidForCreate: true,
      isValidForUpdate: true,
      isValidForRead: true,
    },
    {
      logicalName: 'dcspl_manager',
      schemaName: 'dcspl_Manager',
      attributeType: 'Lookup',
      displayName: 'Manager',
      requiredLevel: 'None',
      isValidForCreate: true,
      isValidForUpdate: true,
      isValidForRead: true,
    },
    {
      logicalName: 'createdon',
      schemaName: 'CreatedOn',
      attributeType: 'DateTime',
      displayName: 'Created On',
      requiredLevel: 'None',
      isValidForCreate: false,
      isValidForUpdate: false,
      isValidForRead: true,
    },
  ],
  relationships: [
    {
      schemaName: 'owner_dcspl_asset',
      referencingAttribute: 'ownerid',
      referencedEntity: 'systemuser',
      referencedEntityNavigationPropertyName: 'ownerid',
      referencingEntityNavigationPropertyName: 'ownerid',
    },
    {
      schemaName: 'dcspl_manager_systemuser',
      referencingAttribute: 'dcspl_manager',
      referencedEntity: 'systemuser',
      referencedEntityNavigationPropertyName: 'dcspl_manager',
      referencingEntityNavigationPropertyName: 'dcspl_manager',
    },
  ],
  lookups: [
    {
      logicalName: 'ownerid',
      schemaName: 'OwnerId',
      targets: ['systemuser', 'team'],
    },
    {
      logicalName: 'dcspl_manager',
      schemaName: 'dcspl_Manager',
      targets: ['systemuser'],
    },
  ],
};

const tables = [
  {
    logicalName: 'systemuser',
    schemaName: 'SystemUser',
    logicalCollectionName: 'systemusers',
    displayName: 'User',
    primaryIdAttribute: 'systemuserid',
    primaryNameAttribute: 'fullname',
    isCustomEntity: false,
    isActivity: false,
    isIntersect: false,
    metadataId: 'user-meta',
  },
  {
    logicalName: 'team',
    schemaName: 'Team',
    logicalCollectionName: 'teams',
    displayName: 'Team',
    primaryIdAttribute: 'teamid',
    primaryNameAttribute: 'name',
    isCustomEntity: false,
    isActivity: false,
    isIntersect: false,
    metadataId: 'team-meta',
  },
];

describe('bulk-import helpers', () => {
  it('should detect blank cells and empty GUID placeholders', () => {
    expect(isBlankCell('')).toBe(true);
    expect(isBlankCell('   ')).toBe(true);
    expect(isBlankCell(undefined)).toBe(true);
    expect(isEmptyGuidValue('00000000-0000-0000-0000-000000000000')).toBe(true);
  });

  it('should parse lookup cell formats', () => {
    expect(parseLookupCellValue('/systemusers(11111111-1111-1111-1111-111111111111)')).toEqual({
      kind: 'bind',
      collectionName: 'systemusers',
      targetId: '11111111-1111-1111-1111-111111111111',
    });
    expect(parseLookupCellValue('22222222-2222-2222-2222-222222222222')).toEqual({
      kind: 'guid',
      targetId: '22222222-2222-2222-2222-222222222222',
    });
    expect(parseLookupCellValue('Jane Doe')).toEqual({
      kind: 'text',
      searchTerm: 'Jane Doe',
    });
  });

  it('should skip system and lookup fields on insert', () => {
    const ownerAttr = tableDetail.attributes.find(a => a.logicalName === 'ownerid')!;
    const createdAttr = tableDetail.attributes.find(a => a.logicalName === 'createdon')!;

    expect(shouldSkipAttributeOnInsert(ownerAttr, 'dcspl_assetid', 'insert', false)).toBe(true);
    expect(shouldSkipAttributeOnInsert(createdAttr, 'dcspl_assetid', 'insert', false)).toBe(true);
  });

  it('should omit empty primary key and lookup columns from insert payload', () => {
    const headers = ['dcspl_assetid', 'dcspl_name', 'ownerid'];
    const row = ['', 'Asset A', ''];

    const parsed = parseBulkImportRow(headers, row, tableDetail, 'insert');
    expect(parsed.recordId).toBeUndefined();
    expect(parsed.lookupInputs).toEqual([]);
    expect(parsed.fields).toEqual({ dcspl_name: 'Asset A' });
  });

  it('should skip owner lookups so Dataverse defaults to the logged-in user', async () => {
    const headers = ['dcspl_name', 'ownerid'];
    const row = ['Asset B', 'System Administrator'];

    const parsed = parseBulkImportRow(headers, row, tableDetail, 'insert');
    expect(parsed.lookupInputs).toEqual([]);

    const cache = new Map();
    const searchFn = vi.fn();
    const { bindings, errors } = await resolveLookupBindings(
      parsed.lookupInputs,
      tableDetail,
      tables,
      searchFn,
      cache
    );

    expect(errors).toEqual([]);
    expect(searchFn).not.toHaveBeenCalled();

    const payload = buildBulkApiPayload(parsed.fields, bindings, tableDetail.attributes, false);
    expect(payload).toEqual({ dcspl_name: 'Asset B' });
    expect(payload.ownerid).toBeUndefined();
    expect(payload['ownerid@odata.bind']).toBeUndefined();
    expect(payload['owner_dcspl_asset@odata.bind']).toBeUndefined();
  });

  it('should build OData bind payload instead of raw lookup values', async () => {
    const headers = ['dcspl_name', 'dcspl_manager'];
    const row = ['Asset B', '33333333-3333-3333-3333-333333333333'];

    const parsed = parseBulkImportRow(headers, row, tableDetail, 'insert');
    const cache = new Map();
    const searchFn = vi.fn();

    const { bindings, errors } = await resolveLookupBindings(
      parsed.lookupInputs,
      tableDetail,
      tables,
      searchFn,
      cache
    );

    expect(errors).toEqual([]);
    expect(searchFn).not.toHaveBeenCalled();
    expect(bindings.dcspl_manager).toEqual({
      navProp: 'dcspl_manager',
      collectionName: 'systemusers',
      targetId: '33333333-3333-3333-3333-333333333333',
    });

    const payload = buildBulkApiPayload(parsed.fields, bindings, tableDetail.attributes, false);
    expect(payload).toEqual({
      dcspl_name: 'Asset B',
      'dcspl_manager@odata.bind': '/systemusers(33333333-3333-3333-3333-333333333333)',
    });
    expect(payload.dcspl_manager).toBeUndefined();
  });

  it('should unwrap double-wrapped SEARCH_RECORDS ApiResult payloads', () => {
    const records = [{ systemuserid: '11111111-1111-1111-1111-111111111111', fullname: 'Admin' }];

    expect(unwrapSearchRecordResults(records)).toEqual(records);
    expect(unwrapSearchRecordResults({ success: true, data: records })).toEqual(records);
    expect(unwrapSearchRecordResults({ success: false, error: { message: 'fail' } })).toEqual([]);
    expect(unwrapSearchRecordResults(null)).toEqual([]);
  });

  it('should resolve lookup display names via API search', async () => {
    const headers = ['dcspl_name', 'dcspl_manager'];
    const row = ['Asset C', 'Jane Doe'];

    const parsed = parseBulkImportRow(headers, row, tableDetail, 'insert');
    const cache = new Map();
    const searchFn = vi.fn(async (collectionName: string) => {
      if (collectionName === 'systemusers') {
        return [{ systemuserid: '44444444-4444-4444-4444-444444444444', fullname: 'Jane Doe' }];
      }
      return [];
    });

    const { bindings, errors } = await resolveLookupBindings(
      parsed.lookupInputs,
      tableDetail,
      tables,
      searchFn,
      cache
    );

    expect(errors).toEqual([]);
    expect(bindings.dcspl_manager?.targetId).toBe('44444444-4444-4444-4444-444444444444');

    const payload = buildBulkApiPayload(parsed.fields, bindings, tableDetail.attributes, false);
    expect(payload['dcspl_manager@odata.bind']).toBe('/systemusers(44444444-4444-4444-4444-444444444444)');
  });
});
