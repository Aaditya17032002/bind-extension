// ═══════════════════════════════════════════════════════════════
// OData Helpers — URL builders, payload constructors
// ═══════════════════════════════════════════════════════════════

import type { RelationshipMetadata, AttributeMetadata } from '../api/types';
import { DATAVERSE_API_PATH, POWER_PAGES_API_PATH } from './constants';

/**
 * Build a Dataverse API URL for a table's records.
 */
export function buildDataverseUrl(
  envUrl: string,
  collectionName: string,
  recordId?: string,
  queryOptions?: QueryOptions
): string {
  let url = `${envUrl.replace(/\/$/, '')}${DATAVERSE_API_PATH}/${collectionName}`;
  if (recordId) {
    url += `(${cleanGuid(recordId)})`;
  }
  const qs = buildQueryString(queryOptions);
  if (qs) url += `?${qs}`;
  return url;
}

/**
 * Build a Power Pages /_api/ URL.
 */
export function buildPowerPagesUrl(
  portalUrl: string,
  collectionName: string,
  recordId?: string,
  queryOptions?: QueryOptions
): string {
  let url = `${portalUrl.replace(/\/$/, '')}${POWER_PAGES_API_PATH}/${collectionName}`;
  if (recordId) {
    url += `(${cleanGuid(recordId)})`;
  }
  const qs = buildQueryString(queryOptions);
  if (qs) url += `?${qs}`;
  return url;
}

export interface QueryOptions {
  select?: string[];
  filter?: string;
  orderby?: string;
  top?: number;
  expand?: string;
}

function buildQueryString(options?: QueryOptions): string {
  if (!options) return '';
  const parts: string[] = [];
  if (options.select?.length) parts.push(`$select=${options.select.join(',')}`);
  if (options.filter) parts.push(`$filter=${options.filter}`);
  if (options.orderby) parts.push(`$orderby=${options.orderby}`);
  if (options.top) parts.push(`$top=${options.top}`);
  if (options.expand) parts.push(`$expand=${options.expand}`);
  return parts.join('&');
}

/**
 * Build the @odata.bind URL for a lookup field.
 * This is the #1 source of Power Pages Web API errors.
 *
 * @param navigationPropertyName - The ReferencingEntityNavigationPropertyName
 *   (NOT the schema name, NOT the attribute logical name)
 * @param targetCollectionName - The LogicalCollectionName of the target table
 * @param targetRecordId - The GUID of the target record
 * @param baseUrl - Optional base URL (for Power Pages, use empty string for relative)
 */
export function buildODataBind(
  navigationPropertyName: string,
  targetCollectionName: string,
  targetRecordId: string
): { key: string; value: string } {
  return {
    key: `${navigationPropertyName}@odata.bind`,
    value: `/${targetCollectionName}(${cleanGuid(targetRecordId)})`,
  };
}

/**
 * Find the navigation property name for a lookup attribute.
 */
export function findNavigationProperty(
  lookupLogicalName: string,
  relationships: RelationshipMetadata[]
): RelationshipMetadata | null {
  return relationships.find(
    r => r.referencingAttribute.toLowerCase() === lookupLogicalName.toLowerCase()
  ) ?? null;
}

/**
 * Build a PATCH payload from changed fields, handling lookups via @odata.bind.
 */
export function buildUpdatePayload(
  changedFields: Record<string, unknown>,
  lookupBindings: Record<string, { navProp: string; collectionName: string; targetId: string }>,
  attributes: AttributeMetadata[]
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};

  for (const [fieldName, value] of Object.entries(changedFields)) {
    const attr = attributes.find(a => a.logicalName === fieldName);
    if (!attr) continue;

    // Skip lookup fields — they're handled via @odata.bind below
    if (['Lookup', 'Customer', 'Owner'].includes(attr.attributeType)) {
      continue;
    }

    payload[fieldName] = formatValueForApi(value, attr);
  }

  // Add lookup bindings
  for (const binding of Object.values(lookupBindings)) {
    const bind = buildODataBind(binding.navProp, binding.collectionName, binding.targetId);
    payload[bind.key] = bind.value;
  }

  return payload;
}

/**
 * Build a POST payload for creating a record.
 */
export function buildCreatePayload(
  fields: Record<string, unknown>,
  lookupBindings: Record<string, { navProp: string; collectionName: string; targetId: string }>,
  attributes: AttributeMetadata[]
): Record<string, unknown> {
  // Same logic as update payload for now
  return buildUpdatePayload(fields, lookupBindings, attributes);
}

/**
 * Format a value for the Dataverse API based on attribute type.
 */
function formatValueForApi(value: unknown, attr: AttributeMetadata): unknown {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  switch (attr.attributeType) {
    case 'Integer':
    case 'BigInt':
      return typeof value === 'number' ? Math.floor(value) : parseInt(String(value), 10);
    case 'Double':
    case 'Decimal':
    case 'Money':
      return typeof value === 'number' ? value : parseFloat(String(value));
    case 'Boolean':
      if (typeof value === 'boolean') return value;
      return value === 'true' || value === '1' || value === 1;
    case 'DateTime':
      // Ensure ISO format
      if (value instanceof Date) return value.toISOString();
      return String(value);
    case 'Picklist':
    case 'State':
    case 'Status':
    case 'MultiSelectPicklist':
      return typeof value === 'number' ? value : parseInt(String(value), 10);
    default:
      return String(value);
  }
}

/**
 * Clean a GUID — remove braces, ensure lowercase.
 */
export function cleanGuid(guid: string): string {
  return guid.replace(/[{}]/g, '').toLowerCase().trim();
}

/**
 * Validate a GUID format.
 */
export function isValidGuid(value: string): boolean {
  const cleaned = cleanGuid(value);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(cleaned);
}

/**
 * Format a value for display based on attribute type.
 */
export function formatValueForDisplay(value: unknown, attributeType: string): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

/**
 * Get the display color token name for an attribute type.
 */
export function getTypeColor(attributeType: string): string {
  const map: Record<string, string> = {
    'String': 'var(--type-string)',
    'Memo': 'var(--type-memo)',
    'Integer': 'var(--type-number)',
    'BigInt': 'var(--type-number)',
    'Double': 'var(--type-number)',
    'Decimal': 'var(--type-number)',
    'Money': 'var(--type-money)',
    'Boolean': 'var(--type-boolean)',
    'DateTime': 'var(--type-datetime)',
    'Lookup': 'var(--type-lookup)',
    'Customer': 'var(--type-lookup)',
    'Owner': 'var(--type-lookup)',
    'Picklist': 'var(--type-choice)',
    'State': 'var(--type-choice)',
    'Status': 'var(--type-choice)',
    'MultiSelectPicklist': 'var(--type-choice)',
    'Uniqueidentifier': 'var(--type-guid)',
    'Image': 'var(--type-image)',
    'File': 'var(--type-image)',
  };
  return map[attributeType] ?? 'var(--text-tertiary)';
}
