import React, { useState, useMemo } from 'react';
import type { AttributeMetadata, RelationshipMetadata, TableSummary } from '@/lib/api/types';
import { findNavigationProperty, buildODataBind } from '@/lib/utils/odata-helpers';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { useMetadataStore } from '@/stores/metadata-store';
import { Link2, Search, Info, CheckCircle2, X } from 'lucide-react';

interface LookupBinderProps {
  tableName: string;
  lookupFieldName: string;
  lookupAttribute: AttributeMetadata;
  relationships: RelationshipMetadata[];
  tables: TableSummary[];
  onBind: (binding: { navProp: string; collectionName: string; targetId: string; targetName: string }) => void;
  onClose: () => void;
}

export function LookupBinder({
  tableName,
  lookupFieldName,
  lookupAttribute,
  relationships,
  tables,
  onBind,
  onClose,
}: LookupBinderProps) {
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [targetGuid, setTargetGuid] = useState('');
  const { getLookupTargets } = useMetadataStore();

  // Find the relationship metadata for this lookup
  const relationship = findNavigationProperty(lookupFieldName, relationships);
  const navPropertyName = relationship?.referencingEntityNavigationPropertyName ?? '';

  // Get lookup targets
  const lookupTargets = getLookupTargets(tableName, lookupFieldName);

  // Find collection name for selected target
  const targetTable = selectedTarget ? tables.find(t => t.logicalName === selectedTarget) : null;
  const targetCollectionName = targetTable?.logicalCollectionName ?? '';

  const handleBind = () => {
    if (!navPropertyName || !targetCollectionName || !targetGuid) return;
    onBind({
      navProp: navPropertyName,
      collectionName: targetCollectionName,
      targetId: targetGuid,
      targetName: `${targetCollectionName}(${targetGuid})`,
    });
  };

  const bindResult = navPropertyName && targetCollectionName && targetGuid
    ? buildODataBind(navPropertyName, targetCollectionName, targetGuid)
    : null;

  return (
    <div style={{
      position: 'fixed',
      bottom: 0,
      left: 0,
      right: 0,
      background: 'var(--bg-overlay)',
      borderTop: '1px solid var(--border-strong)',
      padding: '16px',
      zIndex: 'var(--z-overlay)',
      animation: 'slideInUp var(--duration-normal) var(--easing-default)',
      boxShadow: 'var(--shadow-lg)',
      maxHeight: '50vh',
      overflow: 'auto',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Link2 size={16} style={{ color: 'var(--accent)' }} />
          <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 'var(--weight-semibold)' as unknown as number }}>
            Lookup Bind Helper
          </h3>
          <Badge variant="accent">{lookupFieldName}</Badge>
        </div>
        <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer' }}>
          <X size={16} />
        </button>
      </div>

      {/* Info callout */}
      <div style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '8px',
        padding: '8px 10px',
        background: 'var(--info-muted)',
        borderRadius: 'var(--radius-md)',
        marginBottom: '12px',
        fontSize: 'var(--text-xs)',
        color: 'var(--text-secondary)',
        lineHeight: 'var(--leading-relaxed)',
      }}>
        <Info size={14} style={{ color: 'var(--info-text)', flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Why this matters:</strong> Dataverse lookups use <code style={{ fontFamily: 'var(--font-mono)', background: 'var(--bg-elevated)', padding: '0 3px', borderRadius: '2px' }}>@odata.bind</code> with
          the <em>navigation property name</em> — not the attribute's schema name or logical name. Using the wrong name is the #1 cause of Power Pages Web API errors.
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        {/* Left: Target selection */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {/* Navigation Property */}
          <div>
            <label style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 'var(--weight-medium)' as unknown as number }}>
              Navigation Property Name
            </label>
            <div style={{
              padding: '6px 10px',
              background: 'var(--accent-muted)',
              border: '1px solid var(--accent)',
              borderRadius: 'var(--radius-md)',
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-sm)',
              color: 'var(--accent-text)',
              marginTop: '4px',
            }}>
              {navPropertyName || 'Not found — check relationship metadata'}
            </div>
          </div>

          {/* Lookup Targets */}
          <div>
            <label style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 'var(--weight-medium)' as unknown as number }}>
              This lookup can point to:
            </label>
            <div style={{ display: 'flex', gap: '4px', marginTop: '4px', flexWrap: 'wrap' }}>
              {lookupTargets.length > 0 ? lookupTargets.map(target => (
                <button
                  key={target}
                  onClick={() => setSelectedTarget(target)}
                  style={{
                    padding: '4px 10px',
                    background: selectedTarget === target ? 'var(--accent-muted)' : 'var(--bg-elevated)',
                    border: `1px solid ${selectedTarget === target ? 'var(--accent)' : 'var(--border-default)'}`,
                    borderRadius: 'var(--radius-md)',
                    color: selectedTarget === target ? 'var(--accent-text)' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    fontSize: 'var(--text-xs)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {target}
                </button>
              )) : (
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                  No targets found. Load metadata to see available tables.
                </span>
              )}
            </div>
          </div>

          {/* Target Record GUID */}
          <Input
            label="Target Record GUID"
            mono
            placeholder="Enter or search for a target record..."
            value={targetGuid}
            onChange={(e) => setTargetGuid(e.target.value)}
          />
        </div>

        {/* Right: Preview */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 'var(--weight-medium)' as unknown as number }}>
            Generated bind syntax
          </label>
          <div style={{
            padding: '10px',
            background: 'var(--bg-inset)',
            border: '1px solid var(--border-default)',
            borderRadius: 'var(--radius-lg)',
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--text-xs)',
            lineHeight: 'var(--leading-relaxed)',
            flex: 1,
          }}>
            {bindResult ? (
              <>
                <span style={{ color: 'var(--accent-text)' }}>"{bindResult.key}"</span>
                <span style={{ color: 'var(--text-tertiary)' }}>: </span>
                <span style={{ color: 'var(--type-string)' }}>"{bindResult.value}"</span>
              </>
            ) : (
              <span style={{ color: 'var(--text-tertiary)', fontStyle: 'italic' }}>
                Select a target table and enter a GUID to preview the bind syntax.
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={handleBind}
              disabled={!bindResult}
              icon={<CheckCircle2 size={13} />}
            >
              Apply Binding
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
