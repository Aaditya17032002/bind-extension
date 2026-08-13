import { describe, it, expect } from 'vitest';
import type { AttributeMetadata, TableDetail } from '../../src/lib/api/types';
import { dropEmptyColumns, sanitizeExcelSheetName } from '../../src/lib/utils/excel';
import {
  buildAttributeSheetRows,
  buildSchemaExportSheets,
  collectUsedLogicalNames,
  excelTypeForAttribute,
  selectInUseAttributes,
} from '../../src/lib/utils/schema-export';

const nameAttr: AttributeMetadata = {
  logicalName: 'dcspl_name',
  schemaName: 'dcspl_name',
  attributeType: 'String',
  displayName: 'Name',
  requiredLevel: 'ApplicationRequired',
  isValidForCreate: true,
  isValidForUpdate: true,
  isValidForRead: true,
  maxLength: 100,
};

const unusedAttr: AttributeMetadata = {
  logicalName: 'dcspl_notes',
  schemaName: 'dcspl_notes',
  attributeType: 'Memo',
  displayName: 'Notes',
  requiredLevel: 'None',
  isValidForCreate: true,
  isValidForUpdate: true,
  isValidForRead: true,
};

const virtualAttr: AttributeMetadata = {
  logicalName: 'dcspl_image',
  schemaName: 'dcspl_image',
  attributeType: 'Virtual',
  displayName: 'Image',
  requiredLevel: 'None',
  isValidForCreate: false,
  isValidForUpdate: false,
  isValidForRead: true,
};

const ownerAttr: AttributeMetadata = {
  logicalName: 'ownerid',
  schemaName: 'OwnerId',
  attributeType: 'Owner',
  displayName: 'Owner',
  requiredLevel: 'SystemRequired',
  isValidForCreate: true,
  isValidForUpdate: true,
  isValidForRead: true,
};

describe('schema Excel export', () => {
  it('drops columns that are empty in every row', () => {
    const { headers, rows } = dropEmptyColumns(
      ['Name', 'Empty', 'Type'],
      [
        ['Asset', '', 'String'],
        ['Case', '', 'Lookup'],
      ]
    );
    expect(headers).toEqual(['Name', 'Type']);
    expect(rows).toEqual([
      ['Asset', 'String'],
      ['Case', 'Lookup'],
    ]);
  });

  it('collects in-use logical names including lookup _value fields', () => {
    const used = collectUsedLogicalNames([
      {
        dcspl_name: 'AST-1001',
        dcspl_notes: null,
        _ownerid_value: '11111111-1111-1111-1111-111111111111',
        '@odata.etag': 'W/"1"',
      },
    ]);
    expect(used.has('dcspl_name')).toBe(true);
    expect(used.has('ownerid')).toBe(true);
    expect(used.has('dcspl_notes')).toBe(false);
  });

  it('keeps only attributes that have data when records were sampled', () => {
    const selected = selectInUseAttributes(
      [nameAttr, unusedAttr, virtualAttr, ownerAttr],
      new Set(['dcspl_name', 'ownerid']),
      3
    );
    expect(selected.map(a => a.logicalName)).toEqual(['dcspl_name', 'ownerid']);
  });

  it('maps Dataverse types to Excel-friendly types', () => {
    expect(excelTypeForAttribute(nameAttr)).toBe('Text');
    expect(excelTypeForAttribute(ownerAttr)).toBe('Lookup');
  });

  it('omits empty metadata columns from an attribute sheet', () => {
    const { headers } = buildAttributeSheetRows([nameAttr], []);
    expect(headers).toContain('Logical Name');
    expect(headers).toContain('Excel Type');
    expect(headers).not.toContain('Min Value');
    expect(headers).not.toContain('Lookup Targets');
  });

  it('builds index plus one tab per table', () => {
    const detail = {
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
      attributes: [nameAttr, ownerAttr],
      relationships: [],
      lookups: [{ logicalName: 'ownerid', schemaName: 'OwnerId', targets: ['systemuser', 'team'] }],
    } as TableDetail;

    const sheets = buildSchemaExportSheets([
      { detail, usedAttributes: [nameAttr, ownerAttr], sampledRecordCount: 2 },
    ]);

    expect(sheets.map(s => s.name)).toEqual(['_Index', 'Asset', '_Lookups']);
    expect(sheets[1].rows[0]).toContain('Logical Name');
  });

  it('makes unique Excel sheet names', () => {
    const used = new Set<string>();
    expect(sanitizeExcelSheetName('Asset', used)).toBe('Asset');
    expect(sanitizeExcelSheetName('Asset', used)).toBe('Asset_2');
  });
});
