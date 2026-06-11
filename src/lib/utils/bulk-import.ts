// ═══════════════════════════════════════════════════════════════
// Bulk Import Helpers — row mapping, field filtering, lookup resolution
// ═══════════════════════════════════════════════════════════════

import type {
  ApiResult,
  AttributeMetadata,
  LookupMetadata,
  RelationshipMetadata,
  TableDetail,
  TableSummary,
} from '../api/types';
import {
  buildCreatePayload,
  buildUpdatePayload,
  cleanGuid,
  findNavigationProperty,
  isValidGuid,
} from './odata-helpers';

const ODATA_BIND_SUFFIX = '@odata.bind';
const ODATA_BIND_REGEX = /^\/?([a-zA-Z0-9_]+)\(([0-9a-fA-F-]{36})\)$/i;

const SYSTEM_FIELDS_SKIP_ON_INSERT = new Set([
  'createdon',
  'modifiedon',
  'createdby',
  'modifiedby',
  'versionnumber',
  'overriddencreatedon',
  'importsequencenumber',
  'timezoneruleversionnumber',
  'utcconversiontimezonecode',
]);

const SKIP_ATTR_TYPES = new Set([
  'ManagedProperty',
  'Virtual',
  'EntityName',
  'CalendarRules',
  'PartyList',
  'Image',
  'File',
]);

export interface ColumnMapping {
  header: string;
  attribute: AttributeMetadata;
  isBindHeader: boolean;
  lookupAttribute?: string;
}

export interface LookupBindingInput {
  lookupAttribute: string;
  rawValue: string;
}

export interface BulkRowParseResult {
  fields: Record<string, unknown>;
  lookupInputs: LookupBindingInput[];
  recordId?: string;
}

export interface ResolvedLookupBinding {
  navProp: string;
  collectionName: string;
  targetId: string;
}

export type LookupSearchFn = (
  collectionName: string,
  searchField: string,
  searchTerm: string
) => Promise<Record<string, unknown>[]>;

/** Unwrap record arrays from background SEARCH_RECORDS (double-wrapped ApiResult). */
export function unwrapSearchRecordResults(
  payload: unknown
): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object' && 'success' in payload) {
    const result = payload as ApiResult<Record<string, unknown>[]>;
    if (result.success && Array.isArray(result.data)) return result.data;
  }
  return [];
}

/** Collect unique lookup inputs across all rows for upfront resolution. */
export function collectUniqueLookupInputs(
  headers: string[],
  rows: string[][],
  tableDetail: TableDetail,
  mode: 'insert' | 'upsert'
): LookupBindingInput[] {
  const seen = new Set<string>();
  const unique: LookupBindingInput[] = [];

  for (const rowValues of rows) {
    const { lookupInputs } = parseBulkImportRow(headers, rowValues, tableDetail, mode);
    for (const input of lookupInputs) {
      const key = `${input.lookupAttribute.toLowerCase()}::${input.rawValue.trim().toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(input);
      }
    }
  }

  return unique;
}

/** Warm the lookup cache before row processing to avoid duplicate API calls. */
export async function preResolveLookupCache(
  lookupInputs: LookupBindingInput[],
  tableDetail: TableDetail,
  tables: TableSummary[],
  searchRecords: LookupSearchFn,
  cache: Map<string, ResolvedLookupBinding | null>
): Promise<string[]> {
  if (lookupInputs.length === 0) return [];
  const { errors } = await resolveLookupBindings(
    lookupInputs,
    tableDetail,
    tables,
    searchRecords,
    cache
  );
  return errors;
}

export function isBlankCell(value: string | undefined): boolean {
  return value === undefined || value.trim() === '';
}

export function isEmptyGuidValue(value: string): boolean {
  const cleaned = cleanGuid(value);
  return cleaned === '00000000-0000-0000-0000-000000000000';
}

export function parseLookupCellValue(
  value: string
):
  | { kind: 'bind'; collectionName: string; targetId: string }
  | { kind: 'guid'; targetId: string }
  | { kind: 'text'; searchTerm: string } {
  const trimmed = value.trim();
  const bindMatch = trimmed.match(ODATA_BIND_REGEX);
  if (bindMatch) {
    return {
      kind: 'bind',
      collectionName: bindMatch[1],
      targetId: cleanGuid(bindMatch[2]),
    };
  }
  if (isValidGuid(trimmed)) {
    return { kind: 'guid', targetId: cleanGuid(trimmed) };
  }
  return { kind: 'text', searchTerm: trimmed };
}

export function buildColumnMappings(
  headers: string[],
  tableDetail: TableDetail
): ColumnMapping[] {
  const attributesMap = new Map<string, AttributeMetadata>();
  tableDetail.attributes.forEach(attr => attributesMap.set(attr.logicalName.toLowerCase(), attr));

  const bindMappings = new Map<string, string>();
  (tableDetail.relationships || []).forEach(rel => {
    bindMappings.set(
      `${rel.referencingEntityNavigationPropertyName.toLowerCase()}${ODATA_BIND_SUFFIX}`,
      rel.referencingAttribute.toLowerCase()
    );
  });

  const mappings: ColumnMapping[] = [];

  headers.forEach(header => {
    const headerLower = header.toLowerCase();
    const isBindHeader = headerLower.endsWith(ODATA_BIND_SUFFIX);
    const cleanHeader = isBindHeader
      ? headerLower.slice(0, -ODATA_BIND_SUFFIX.length)
      : headerLower;

    let attribute = attributesMap.get(cleanHeader);
    let lookupAttribute: string | undefined;

    if (!attribute && isBindHeader) {
      const mappedAttr = bindMappings.get(headerLower);
      if (mappedAttr) {
        lookupAttribute = mappedAttr;
        attribute = attributesMap.get(mappedAttr);
      }
    }

    if (!attribute) return;

    if (['Lookup', 'Customer', 'Owner'].includes(attribute.attributeType)) {
      lookupAttribute = lookupAttribute ?? attribute.logicalName.toLowerCase();
    }

    mappings.push({
      header,
      attribute,
      isBindHeader,
      lookupAttribute,
    });
  });

  return mappings;
}

export function shouldSkipAttributeOnInsert(
  attr: AttributeMetadata,
  primaryIdAttribute: string,
  mode: 'insert' | 'upsert',
  isUpdate: boolean
): boolean {
  const logicalName = attr.logicalName.toLowerCase();
  const primaryKey = primaryIdAttribute.toLowerCase();

  if (SKIP_ATTR_TYPES.has(attr.attributeType)) return true;
  if (!attr.isValidForCreate && !isUpdate) return true;
  if (!attr.isValidForUpdate && isUpdate) return true;
  if (SYSTEM_FIELDS_SKIP_ON_INSERT.has(logicalName)) return true;
  if (['Lookup', 'Customer', 'Owner'].includes(attr.attributeType)) return true;

  if (!isUpdate && mode === 'insert' && logicalName === primaryKey) return true;
  if (!isUpdate && attr.attributeType === 'Uniqueidentifier' && logicalName !== primaryKey) return true;

  return false;
}

export function parseBulkImportRow(
  headers: string[],
  rowValues: string[],
  tableDetail: TableDetail,
  mode: 'insert' | 'upsert'
): BulkRowParseResult {
  const mappings = buildColumnMappings(headers, tableDetail);
  const fields: Record<string, unknown> = {};
  const lookupInputs: LookupBindingInput[] = [];
  const primaryKeyName = tableDetail.primaryIdAttribute.toLowerCase();

  let recordId: string | undefined;
  const pkColIdx = headers.findIndex(h => h.toLowerCase() === primaryKeyName);
  if (pkColIdx !== -1 && !isBlankCell(rowValues[pkColIdx])) {
    const pkValue = rowValues[pkColIdx].trim();
    if (isValidGuid(pkValue) && !isEmptyGuidValue(pkValue)) {
      recordId = cleanGuid(pkValue);
    }
  }

  const isUpdate = mode === 'upsert' && !!recordId;

  mappings.forEach(mapping => {
    const colIdx = headers.indexOf(mapping.header);
    const rawValue = colIdx === -1 ? undefined : rowValues[colIdx];
    if (isBlankCell(rawValue)) return;

    const value = rawValue!.trim();
    const attr = mapping.attribute;

    if (mapping.lookupAttribute) {
      // Skip Owner lookups entirely: let Dataverse default the owner to the
      // calling (logged-in) user instead of resolving/sending an owner binding.
      if (attr.attributeType === 'Owner') {
        return;
      }
      lookupInputs.push({
        lookupAttribute: mapping.lookupAttribute,
        rawValue: value,
      });
      return;
    }

    if (shouldSkipAttributeOnInsert(attr, tableDetail.primaryIdAttribute, mode, isUpdate)) {
      return;
    }

    if (attr.logicalName.toLowerCase() === primaryKeyName) {
      return;
    }

    if (attr.attributeType === 'Uniqueidentifier' && isEmptyGuidValue(value)) {
      return;
    }

    fields[attr.logicalName] = coerceScalarValue(value, attr);
  });

  return { fields, lookupInputs, recordId };
}

function coerceScalarValue(value: string, attr: AttributeMetadata): unknown {
  const type = attr.attributeType.toLowerCase();

  if (type === 'boolean') {
    const valLower = value.toLowerCase();
    return valLower === 'true' || valLower === '1' || valLower === 'yes' || valLower === 'y';
  }
  if (type === 'integer' || type === 'bigint') {
    const num = parseInt(value, 10);
    return Number.isNaN(num) ? value : num;
  }
  if (type === 'decimal' || type === 'double' || type === 'money') {
    const num = parseFloat(value);
    return Number.isNaN(num) ? value : num;
  }
  if (type === 'picklist' || type === 'state' || type === 'status' || type === 'multiselectpicklist') {
    const num = parseInt(value, 10);
    return Number.isNaN(num) ? value : num;
  }

  return value;
}

export async function resolveLookupBindings(
  lookupInputs: LookupBindingInput[],
  tableDetail: TableDetail,
  tables: TableSummary[],
  searchRecords: LookupSearchFn,
  cache: Map<string, ResolvedLookupBinding | null>
): Promise<{ bindings: Record<string, ResolvedLookupBinding>; errors: string[] }> {
  const bindings: Record<string, ResolvedLookupBinding> = {};
  const errors: string[] = [];
  const relationships = tableDetail.relationships || [];
  const lookups = tableDetail.lookups || [];

  for (const input of lookupInputs) {
    const lookupAttr = input.lookupAttribute.toLowerCase();
    const cacheKey = `${lookupAttr}::${input.rawValue.trim().toLowerCase()}`;

    if (cache.has(cacheKey)) {
      const cached = cache.get(cacheKey);
      if (cached) {
        bindings[lookupAttr] = cached;
      } else {
        errors.push(`Lookup not found for '${input.rawValue}' (${lookupAttr})`);
      }
      continue;
    }

    const relationship = findNavigationProperty(lookupAttr, relationships);
    if (!relationship) {
      errors.push(`No relationship metadata found for lookup '${lookupAttr}'`);
      continue;
    }

    const lookupMeta = lookups.find(l => l.logicalName.toLowerCase() === lookupAttr);
    const targetEntities = lookupMeta?.targets?.length
      ? lookupMeta.targets
      : [relationship.referencedEntity];

    const parsed = parseLookupCellValue(input.rawValue);
    let resolved: ResolvedLookupBinding | null = null;

    if (parsed.kind === 'bind') {
      resolved = {
        navProp: relationship.referencingEntityNavigationPropertyName,
        collectionName: parsed.collectionName,
        targetId: parsed.targetId,
      };
    } else if (parsed.kind === 'guid') {
      const collectionName = resolveCollectionForTargets(parsed.targetId, targetEntities, tables, relationship);
      if (!collectionName) {
        errors.push(`Cannot determine target table for GUID on lookup '${lookupAttr}'`);
        cache.set(cacheKey, null);
        continue;
      }
      resolved = {
        navProp: relationship.referencingEntityNavigationPropertyName,
        collectionName,
        targetId: parsed.targetId,
      };
    } else {
      const searchResult = await searchLookupByText(
        parsed.searchTerm,
        targetEntities,
        tables,
        searchRecords
      );
      if ('error' in searchResult) {
        errors.push(searchResult.error);
        cache.set(cacheKey, null);
        continue;
      }
      resolved = {
        navProp: relationship.referencingEntityNavigationPropertyName,
        collectionName: searchResult.collectionName,
        targetId: searchResult.targetId,
      };
    }

    cache.set(cacheKey, resolved);
    bindings[lookupAttr] = resolved;
  }

  return { bindings, errors };
}

function resolveCollectionForTargets(
  _targetId: string,
  targetEntities: string[],
  tables: TableSummary[],
  relationship: RelationshipMetadata
): string | undefined {
  if (targetEntities.length === 1) {
    return tables.find(t => t.logicalName === targetEntities[0])?.logicalCollectionName;
  }

  const preferred = tables.find(t => t.logicalName === relationship.referencedEntity);
  return preferred?.logicalCollectionName ?? tables.find(t => targetEntities.includes(t.logicalName))?.logicalCollectionName;
}

function sortLookupTargetEntities(targetEntities: string[]): string[] {
  return [...targetEntities].sort((a, b) => {
    if (a === 'systemuser') return -1;
    if (b === 'systemuser') return 1;
    return a.localeCompare(b);
  });
}

async function searchLookupByText(
  searchTerm: string,
  targetEntities: string[],
  tables: TableSummary[],
  searchRecords: LookupSearchFn
): Promise<{ collectionName: string; targetId: string } | { error: string }> {
  const matches: Array<{ collectionName: string; targetId: string; table: TableSummary }> = [];

  for (const entityLogicalName of sortLookupTargetEntities(targetEntities)) {
    const table = tables.find(t => t.logicalName === entityLogicalName);
    if (!table) continue;

    const results = unwrapSearchRecordResults(
      await searchRecords(table.logicalCollectionName, table.primaryNameAttribute, searchTerm)
    );

    for (const record of results) {
      const recordId = record[table.primaryIdAttribute];
      if (typeof recordId === 'string' && isValidGuid(recordId)) {
        matches.push({
          collectionName: table.logicalCollectionName,
          targetId: cleanGuid(recordId),
          table,
        });
      }
    }
  }

  if (matches.length >= 1) {
    return { collectionName: matches[0].collectionName, targetId: matches[0].targetId };
  }

  if (matches.length > 1) {
    const tablesHit = [...new Set(matches.map(m => m.table.displayName))].join(', ');
    return {
      error: `Multiple matches found for '${searchTerm}' across: ${tablesHit}. Use a GUID or more specific name.`,
    };
  }

  return { error: `No matching record found for '${searchTerm}'` };
}

export function buildBulkApiPayload(
  fields: Record<string, unknown>,
  lookupBindings: Record<string, ResolvedLookupBinding>,
  attributes: AttributeMetadata[],
  isUpdate: boolean
): Record<string, unknown> {
  const normalizedBindings: Record<string, { navProp: string; collectionName: string; targetId: string }> = {};

  for (const binding of Object.values(lookupBindings)) {
    if (!binding.targetId || !binding.collectionName || !binding.navProp) continue;
    normalizedBindings[binding.navProp] = binding;
  }

  if (isUpdate) {
    return buildUpdatePayload(fields, normalizedBindings, attributes);
  }

  return buildCreatePayload(fields, normalizedBindings, attributes);
}
