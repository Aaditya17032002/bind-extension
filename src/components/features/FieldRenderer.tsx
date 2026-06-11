import React from 'react';
import type { AttributeMetadata, RecordData } from '@/lib/api/types';
import { TypeBadge } from '@/components/ui/Badge';
import { formatValueForDisplay } from '@/lib/utils/odata-helpers';

interface FieldRendererProps {
  attributes: AttributeMetadata[];
  record: RecordData;
  showAllFields: boolean;
  editMode?: boolean;
  editedFields?: Record<string, unknown>;
  onFieldChange?: (fieldName: string, value: unknown) => void;
  onLookupClick?: (fieldName: string, attr: AttributeMetadata) => void;
}

export function FieldRenderer({
  attributes,
  record,
  showAllFields,
  editMode = false,
  editedFields = {},
  onFieldChange,
  onLookupClick,
}: FieldRendererProps) {
  const readableAttrs = attributes
    .filter(a => a.isValidForRead)
    .filter(a => {
      // Filter out internal types
      if (['Virtual', 'CalendarRules', 'PartyList', 'ManagedProperty', 'EntityName'].includes(a.attributeType)) return false;
      if (!showAllFields) {
        // Only show fields with values
        return record[a.logicalName] !== null && record[a.logicalName] !== undefined;
      }
      return true;
    })
    .sort((a, b) => {
      // Required fields first, then by display name
      const aReq = a.requiredLevel === 'ApplicationRequired' || a.requiredLevel === 'SystemRequired';
      const bReq = b.requiredLevel === 'ApplicationRequired' || b.requiredLevel === 'SystemRequired';
      if (aReq && !bReq) return -1;
      if (!aReq && bReq) return 1;
      return a.displayName.localeCompare(b.displayName);
    });

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {readableAttrs.map(attr => {
        const value = attr.logicalName in editedFields
          ? editedFields[attr.logicalName]
          : record[attr.logicalName];
        const isEdited = attr.logicalName in editedFields;
        const isLookup = ['Lookup', 'Customer', 'Owner'].includes(attr.attributeType);
        const isEditable = editMode && (
          (attr.isValidForUpdate && record !== null) || attr.isValidForCreate
        );
        const isRequired = attr.requiredLevel === 'ApplicationRequired' || attr.requiredLevel === 'SystemRequired';

        // Get formatted value from annotations
        const formattedKey = `${attr.logicalName}@OData.Community.Display.V1.FormattedValue`;
        const formattedValue = record[formattedKey] as string | undefined;

        // Get lookup entity for lookups
        const lookupNavKey = `_${attr.logicalName}_value@Microsoft.Dynamics.CRM.lookuplogicalname`;
        const lookupEntity = record[lookupNavKey] as string | undefined;

        return (
          <div
            key={attr.logicalName}
            style={{
              display: 'grid',
              gridTemplateColumns: '60px 1fr 2fr',
              alignItems: 'center',
              padding: '4px 12px',
              borderBottom: '1px solid var(--border-subtle)',
              borderLeft: isEdited ? '2px solid var(--accent)' : '2px solid transparent',
              background: isEdited ? 'var(--accent-muted)' : 'transparent',
              transition: 'background var(--duration-fast)',
              gap: '8px',
              minHeight: '30px',
            }}
            onMouseEnter={(e) => {
              if (!isEdited) e.currentTarget.style.background = 'var(--bg-elevated)';
            }}
            onMouseLeave={(e) => {
              if (!isEdited) e.currentTarget.style.background = 'transparent';
            }}
          >
            {/* Type Badge */}
            <TypeBadge type={attr.attributeType} />

            {/* Field Name */}
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <span style={{
                fontSize: 'var(--text-xs)',
                color: 'var(--text-secondary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }} title={attr.logicalName}>
                {attr.displayName}
                {isRequired && <span style={{ color: 'var(--error)', marginLeft: '2px' }}>*</span>}
              </span>
              <span style={{
                fontSize: 'var(--text-2xs)',
                color: 'var(--text-tertiary)',
                fontFamily: 'var(--font-mono)',
              }}>
                {attr.logicalName}
              </span>
            </div>

            {/* Value */}
            <div style={{ overflow: 'hidden' }}>
              {isEditable && !isLookup ? (
                <input
                  value={value === null || value === undefined ? '' : String(value)}
                  onChange={(e) => onFieldChange?.(attr.logicalName, e.target.value || null)}
                  placeholder={attr.attributeType === 'DateTime' ? 'YYYY-MM-DDThh:mm:ssZ' : ''}
                  style={{
                    width: '100%',
                    padding: '2px 6px',
                    background: 'var(--bg-inset)',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-sm)',
                    color: 'var(--text-primary)',
                    fontSize: 'var(--text-xs)',
                    fontFamily: 'var(--font-mono)',
                    outline: 'none',
                  }}
                />
              ) : isEditable && isLookup ? (
                <button
                  onClick={() => onLookupClick?.(attr.logicalName, attr)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '2px 6px',
                    background: 'var(--accent-muted)',
                    border: '1px solid var(--accent)',
                    borderRadius: 'var(--radius-sm)',
                    color: 'var(--accent-text)',
                    cursor: 'pointer',
                    fontSize: 'var(--text-xs)',
                    fontFamily: 'var(--font-mono)',
                    width: '100%',
                    textAlign: 'left',
                  }}
                >
                  {value ? String(value) : 'Set lookup...'}
                  {lookupEntity && (
                    <span style={{ color: 'var(--text-tertiary)', fontSize: 'var(--text-2xs)' }}>
                      ({lookupEntity})
                    </span>
                  )}
                </button>
              ) : (
                <span style={{
                  fontSize: 'var(--text-xs)',
                  fontFamily: 'var(--font-mono)',
                  color: value === null || value === undefined ? 'var(--text-tertiary)' : 'var(--text-primary)',
                  fontStyle: value === null || value === undefined ? 'italic' : 'normal',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  display: 'block',
                }} title={String(value ?? '')}>
                  {formattedValue || formatValueForDisplay(value, attr.attributeType)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
