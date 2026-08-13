import type { AttributeMetadata, LookupMetadata, RecordData, TableDetail } from '@/lib/api/types';
import { dropEmptyColumns, downloadExcelWorkbook, type ExcelSheet } from './excel';

const SKIP_ATTR_TYPES = new Set(['Virtual', 'CalendarRules', 'ManagedProperty', 'PartyList']);

export function isPopulatedValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** Map Dataverse retrieve keys (_ownerid_value, annotations) to attribute logical names that have data. */
export function collectUsedLogicalNames(records: RecordData[]): Set<string> {
  const used = new Set<string>();
  for (const record of records) {
    for (const [key, value] of Object.entries(record)) {
      if (key.startsWith('@') || key.includes('@')) continue;
      if (!isPopulatedValue(value)) continue;
      const lookupMatch = key.match(/^_(.+)_value$/i);
      used.add((lookupMatch ? lookupMatch[1] : key).toLowerCase());
    }
  }
  return used;
}

export function selectInUseAttributes(
  attributes: AttributeMetadata[],
  usedLogicalNames: Set<string>,
  sampledRecordCount: number
): AttributeMetadata[] {
  const readable = attributes.filter(attr => {
    if (SKIP_ATTR_TYPES.has(attr.attributeType)) return false;
    if (!attr.isValidForRead) return false;
    return true;
  });

  if (sampledRecordCount > 0 && usedLogicalNames.size > 0) {
    const matched = readable.filter(attr => usedLogicalNames.has(attr.logicalName.toLowerCase()));
    if (matched.length > 0) return matched;
  }

  return readable.filter(attr =>
    attr.isValidForCreate
    || attr.requiredLevel === 'SystemRequired'
    || attr.requiredLevel === 'ApplicationRequired'
  );
}

export function excelTypeForAttribute(attr: AttributeMetadata): string {
  switch (attr.attributeType) {
    case 'String':
    case 'Memo':
    case 'EntityName':
      return 'Text';
    case 'Integer':
    case 'BigInt':
    case 'Double':
    case 'Decimal':
    case 'Money':
      return 'Number';
    case 'Boolean':
      return 'Boolean';
    case 'DateTime':
      return 'DateTime';
    case 'Lookup':
    case 'Customer':
    case 'Owner':
      return 'Lookup';
    case 'Picklist':
    case 'State':
    case 'Status':
    case 'MultiSelectPicklist':
      return 'Choice';
    case 'Uniqueidentifier':
      return 'GUID';
    case 'Image':
    case 'File':
      return attr.attributeType;
    default:
      return attr.attributeType;
  }
}

function yesNo(value: boolean): string {
  return value ? 'Yes' : 'No';
}

const ATTRIBUTE_HEADERS = [
  'Display Name',
  'Logical Name',
  'Schema Name',
  'Attribute Type',
  'Excel Type',
  'Required Level',
  'Max Length',
  'Min Value',
  'Max Value',
  'Precision',
  'Format',
  'Valid For Create',
  'Valid For Update',
  'Valid For Read',
  'Lookup Targets',
  'Choice Options',
  'Description',
];

export function attributeToRow(
  attr: AttributeMetadata,
  lookups: LookupMetadata[]
): string[] {
  const lookup = lookups.find(l => l.logicalName.toLowerCase() === attr.logicalName.toLowerCase());
  const options = (attr.options ?? []).map(o => `${o.value}=${o.label}`).join('; ');
  return [
    attr.displayName || '',
    attr.logicalName,
    attr.schemaName,
    attr.attributeType,
    excelTypeForAttribute(attr),
    attr.requiredLevel,
    attr.maxLength !== undefined ? String(attr.maxLength) : '',
    attr.minValue !== undefined ? String(attr.minValue) : '',
    attr.maxValue !== undefined ? String(attr.maxValue) : '',
    attr.precision !== undefined ? String(attr.precision) : '',
    attr.format || attr.formatName || '',
    yesNo(attr.isValidForCreate),
    yesNo(attr.isValidForUpdate),
    yesNo(attr.isValidForRead),
    lookup?.targets.join(', ') ?? '',
    options,
    attr.description || '',
  ];
}

export function buildAttributeSheetRows(
  attributes: AttributeMetadata[],
  lookups: LookupMetadata[]
): { headers: string[]; rows: string[][] } {
  const rows = attributes.map(attr => attributeToRow(attr, lookups));
  return dropEmptyColumns(ATTRIBUTE_HEADERS, rows);
}

export interface TableExportInput {
  detail: TableDetail;
  usedAttributes: AttributeMetadata[];
  sampledRecordCount: number;
}

export function buildSchemaExportSheets(tables: TableExportInput[]): ExcelSheet[] {
  const sheets: ExcelSheet[] = [];

  const indexHeaders = [
    'Display Name',
    'Logical Name',
    'Collection Name',
    'Primary Id',
    'Primary Name',
    'Custom',
    'Sampled Records',
    'Columns In Use',
    'Sheet',
  ];
  const indexRows = tables.map(t => [
    t.detail.displayName,
    t.detail.logicalName,
    t.detail.logicalCollectionName,
    t.detail.primaryIdAttribute,
    t.detail.primaryNameAttribute,
    yesNo(t.detail.isCustomEntity),
    String(t.sampledRecordCount),
    String(t.usedAttributes.length),
    t.detail.displayName || t.detail.logicalName,
  ]);
  const index = dropEmptyColumns(indexHeaders, indexRows);
  sheets.push({
    name: '_Index',
    rows: [index.headers, ...index.rows],
  });

  for (const table of tables) {
    const { headers, rows } = buildAttributeSheetRows(table.usedAttributes, table.detail.lookups);
    sheets.push({
      name: table.detail.displayName || table.detail.logicalName,
      rows: [headers, ...rows],
    });
  }

  const lookupRows: string[][] = [];
  for (const table of tables) {
    const used = new Set(table.usedAttributes.map(a => a.logicalName.toLowerCase()));
    for (const lookup of table.detail.lookups) {
      if (!used.has(lookup.logicalName.toLowerCase())) continue;
      const display = table.usedAttributes.find(a => a.logicalName.toLowerCase() === lookup.logicalName.toLowerCase())?.displayName
        ?? lookup.logicalName;
      lookupRows.push([
        table.detail.logicalName,
        display,
        lookup.logicalName,
        lookup.schemaName,
        lookup.targets.join(', '),
      ]);
    }
  }
  if (lookupRows.length > 0) {
    const lookupSheet = dropEmptyColumns(
      ['Table', 'Display Name', 'Logical Name', 'Schema Name', 'Targets'],
      lookupRows
    );
    sheets.push({ name: '_Lookups', rows: [lookupSheet.headers, ...lookupSheet.rows] });
  }

  const relRows: string[][] = [];
  for (const table of tables) {
    const used = new Set(table.usedAttributes.map(a => a.logicalName.toLowerCase()));
    for (const rel of table.detail.relationships) {
      if (!used.has(rel.referencingAttribute.toLowerCase())) continue;
      relRows.push([
        table.detail.logicalName,
        rel.schemaName,
        rel.referencingAttribute,
        rel.referencedEntity,
        rel.referencingEntityNavigationPropertyName,
        rel.referencedEntityNavigationPropertyName,
      ]);
    }
  }
  if (relRows.length > 0) {
    const relSheet = dropEmptyColumns(
      ['Table', 'Relationship', 'Lookup Attribute', 'Target Table', 'Nav Property', 'Referenced Nav Property'],
      relRows
    );
    sheets.push({ name: '_Relationships', rows: [relSheet.headers, ...relSheet.rows] });
  }

  const choiceRows: string[][] = [];
  for (const table of tables) {
    for (const attr of table.usedAttributes) {
      for (const option of attr.options ?? []) {
        choiceRows.push([
          table.detail.logicalName,
          attr.logicalName,
          attr.displayName,
          String(option.value),
          option.label,
        ]);
      }
    }
  }
  if (choiceRows.length > 0) {
    const choiceSheet = dropEmptyColumns(
      ['Table', 'Attribute', 'Display Name', 'Value', 'Label'],
      choiceRows
    );
    sheets.push({ name: '_Choices', rows: [choiceSheet.headers, ...choiceSheet.rows] });
  }

  return sheets;
}

export function downloadWorkingSchemaExcel(filename: string, tables: TableExportInput[]): void {
  downloadExcelWorkbook(filename, buildSchemaExportSheets(tables));
}
