// ═══════════════════════════════════════════════════════════════
// Diagnostics Engine — Structural OData Payload Validation
// ═══════════════════════════════════════════════════════════════

import type { TableSummary, TableDetail, AttributeMetadata } from '@/lib/api/types';

export interface DiagnosticCheck {
  id: string;
  name: string;
  status: 'passed' | 'warning' | 'error';
  message: string;
  details?: string;
}

export interface DiagnosticsResult {
  matchedTable: TableSummary | null;
  checks: DiagnosticCheck[];
}

/**
 * Validates request payload against the metadata schema.
 * Flags common Power Platform / OData errors (especially lookups).
 */
export function runPayloadDiagnostics(
  url: string,
  method: string,
  payloadStr: string | null,
  tables: TableSummary[],
  tableDetails: Record<string, TableDetail>
): DiagnosticsResult {
  const checks: DiagnosticCheck[] = [];
  let matchedTable: TableSummary | null = null;

  // 1. Extract collection/table segment from URL (regex handles Pages _api/ and MDA api/data/v9.x/)
  const match = url.match(/(?:_api|api\/data\/v\d+\.\d+)\/([a-zA-Z0-9_]+)/);
  const collectionSegment = match ? match[1] : null;

  if (collectionSegment) {
    matchedTable = tables.find(
      t => t.logicalCollectionName.toLowerCase() === collectionSegment.toLowerCase() ||
           t.logicalName.toLowerCase() === collectionSegment.toLowerCase()
    ) || null;
  }

  // 2. Parse payload if JSON
  let payloadData: Record<string, any> | null = null;
  if (payloadStr) {
    try {
      payloadData = JSON.parse(payloadStr);
    } catch {
      checks.push({
        id: 'payload_json',
        name: 'Payload JSON Format',
        status: 'error',
        message: 'Failed to parse request payload as JSON. Ensure writes are valid JSON.',
      });
      return { matchedTable, checks };
    }
  }

  if (matchedTable) {
    const tableDetail = tableDetails[matchedTable.logicalName] || null;

    if (tableDetail && payloadData) {
      const attributesMap = new Map<string, AttributeMetadata>();
      tableDetail.attributes.forEach(attr => attributesMap.set(attr.logicalName.toLowerCase(), attr));

      // Audit each property in the payload
      Object.keys(payloadData).forEach(propKey => {
        const isBind = propKey.endsWith('@odata.bind');
        const cleanProp = isBind ? propKey.replace('@odata.bind', '') : propKey;
        const cleanPropLower = cleanProp.toLowerCase();

        // Try to resolve attribute definition
        const attr = attributesMap.get(cleanPropLower);

        if (!attr) {
          checks.push({
            id: `missing_attr_${propKey}`,
            name: `Column Check: ${propKey}`,
            status: 'warning',
            message: `Column '${cleanProp}' was not found in '${matchedTable?.logicalName}' schema.`,
            details: `Could be a navigation property, an alternate key, or a typo in the field name.`
          });
          return;
        }

        const value = payloadData![propKey];

        // ── Lookup Validation ──
        if (attr.attributeType === 'Lookup' || attr.attributeType === 'Customer' || attr.attributeType === 'Owner') {
          if (!isBind) {
            checks.push({
              id: `lookup_raw_${propKey}`,
              name: `Lookup Format Error: ${propKey}`,
              status: 'error',
              message: `Lookup field '${propKey}' passed directly as raw value.`,
              details: `OData requires relationship binding syntax. Use '${propKey}_navigation@odata.bind': '/pluralname(GUID)' instead of passing GUID directly.`,
            });
          } else {
            // Check bind value syntax e.g. /contacts(GUID)
            const bindRegex = /^\/?([a-zA-Z0-9_]+)\(([a-fA-F0-9-]{36})\)$/;
            const bindMatch = typeof value === 'string' ? value.match(bindRegex) : null;

            if (!bindMatch) {
              checks.push({
                id: `lookup_bind_format_${propKey}`,
                name: `Bind Format: ${propKey}`,
                status: 'error',
                message: `Binding value '${value}' is malformed.`,
                details: `Expected format '/collection_plural(GUID)' (e.g. '/contacts(00000000-0000-0000-0000-000000000000)')`,
              });
            } else {
              const pluralTarget = bindMatch[1];
              // Check if target matches table relationship definitions if possible
              const relationships = tableDetail.relationships || [];
              const matchingRels = relationships.filter(r => r.referencingAttribute.toLowerCase() === cleanPropLower);
              
              if (matchingRels.length > 0) {
                const allowedTargets = matchingRels.map(r => r.referencedEntity);
                // Find referenced entity summary from plural name
                const targetTableSummary = tables.find(t => t.logicalCollectionName.toLowerCase() === pluralTarget.toLowerCase());
                if (targetTableSummary && !allowedTargets.includes(targetTableSummary.logicalName)) {
                  checks.push({
                    id: `lookup_target_mismatch_${propKey}`,
                    name: `Lookup Target Mismatch: ${propKey}`,
                    status: 'warning',
                    message: `Binding targets collection '${pluralTarget}', but table metadata expects relationship targets like: ${allowedTargets.join(', ')}.`,
                  });
                }
              }
            }
          }
        }

        // ── String Max Length Check ──
        if ((attr.attributeType === 'String' || attr.attributeType === 'Memo') && typeof value === 'string') {
          if (attr.maxLength && value.length > attr.maxLength) {
            checks.push({
              id: `string_overflow_${propKey}`,
              name: `String MaxLength Overflow: ${propKey}`,
              status: 'error',
              message: `Value length (${value.length}) exceeds maximum allowable length of ${attr.maxLength} characters.`,
            });
          }
        }

        // ── Numeric Check ──
        if (attr.attributeType === 'Integer' || attr.attributeType === 'BigInt') {
          if (typeof value === 'number' && !Number.isInteger(value)) {
            checks.push({
              id: `type_integer_${propKey}`,
              name: `Type Mismatch: ${propKey}`,
              status: 'error',
              message: `Expected integer value, got decimal float: ${value}`,
            });
          } else if (typeof value !== 'number' && isNaN(Number(value))) {
            checks.push({
              id: `type_integer_nan_${propKey}`,
              name: `Type Mismatch: ${propKey}`,
              status: 'error',
              message: `Expected integer number, got: '${value}' (type ${typeof value})`,
            });
          }
        }

        // ── Boolean Check ──
        if (attr.attributeType === 'Boolean' && typeof value !== 'boolean') {
          checks.push({
            id: `type_boolean_${propKey}`,
            name: `Type Mismatch: ${propKey}`,
            status: 'error',
            message: `Expected boolean value, got: '${value}'`,
          });
        }
      });

      // ── Required Fields check ──
      if (method === 'POST') {
        tableDetail.attributes.forEach(attr => {
          if (attr.requiredLevel === 'ApplicationRequired' || attr.requiredLevel === 'SystemRequired') {
            const cleanName = attr.logicalName.toLowerCase();
            const hasField = Object.keys(payloadData!).some(k => {
              const baseKey = k.endsWith('@odata.bind') ? k.replace('@odata.bind', '') : k;
              return baseKey.toLowerCase() === cleanName;
            });

            if (!hasField && attr.isValidForCreate) {
              checks.push({
                id: `required_missing_${attr.logicalName}`,
                name: `Required Field Missing`,
                status: 'error',
                message: `Required field '${attr.displayName}' (${attr.logicalName}) is missing from payload.`,
              });
            }
          }
        });
      }
    }
  } else if (collectionSegment) {
    checks.push({
      id: 'no_metadata',
      name: 'OData Table Resolution',
      status: 'warning',
      message: `Extracted collection name '${collectionSegment}' but could not match with loaded Dataverse metadata schemas.`,
      details: `Make sure the schema metadata is loaded and refreshed in the top bar.`,
    });
  }

  // Default passed diagnostic if everything is fine
  if (checks.length === 0) {
    checks.push({
      id: 'all_passed',
      name: 'Schema Payload Audit',
      status: 'passed',
      message: 'No schema issues, type mismatches, or invalid lookup bindings detected in the request body.',
    });
  }

  return { matchedTable, checks };
}
