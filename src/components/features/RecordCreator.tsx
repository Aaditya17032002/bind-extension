import React, { useState, useEffect } from 'react';
import { useRecordStore } from '@/stores/record-store';
import { useMetadataStore } from '@/stores/metadata-store';
import { useSurfaceStore } from '@/stores/surface-store';
import { useRequestStore } from '@/stores/request-store';
import { useUiStore } from '@/stores/ui-store';
import { sendToBackground } from '@/lib/messaging/bridge';
import { Button } from '@/components/ui/Button';
import { FieldRenderer } from './FieldRenderer';
import { LookupBinder } from './LookupBinder';
import { EmptyState } from '@/components/ui/EmptyState';
import { buildCreatePayload } from '@/lib/utils/odata-helpers';
import { Plus, Send, FileJson } from 'lucide-react';
import type { ApiResult, RecordData, AttributeMetadata } from '@/lib/api/types';

export function RecordCreator() {
  const {
    selectedTable, selectedCollectionName,
    editedFields, setEditedField, lookupBindings, setLookupBinding,
    isSending, setSending, setLastResult, setPreviewPayload,
  } = useRecordStore();
  const { tableDetails, loadTableDetail } = useMetadataStore();
  const { environmentUrl, surface } = useSurfaceStore();
  const { addEntry } = useRequestStore();
  const { setInspectorTab } = useUiStore();
  const [lookupField, setLookupField] = useState<string | null>(null);
  const [lookupAttr, setLookupAttr] = useState<AttributeMetadata | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedAttributeNames, setSelectedAttributeNames] = useState<string[]>([]);

  const tableDetail = selectedTable ? tableDetails[selectedTable] : null;

  useEffect(() => {
    if (selectedTable && environmentUrl && !tableDetail) {
      loadTableDetail(environmentUrl, selectedTable);
    }
  }, [selectedTable, environmentUrl]);

  // Automatically initialize selected attributes with required fields when table metadata loads
  useEffect(() => {
    if (tableDetail) {
      const required = tableDetail.attributes
        .filter(a => (a.requiredLevel === 'ApplicationRequired' || a.requiredLevel === 'SystemRequired') && a.isValidForCreate)
        .map(a => a.logicalName);
      setSelectedAttributeNames(required);
    } else {
      setSelectedAttributeNames([]);
    }
  }, [tableDetail]);

  // Build an "empty" record with null values for the form
  const emptyRecord: RecordData = {};
  if (tableDetail) {
    tableDetail.attributes
      .filter(a => a.isValidForCreate)
      .forEach(a => { emptyRecord[a.logicalName] = null; });
  }

  const handlePreview = () => {
    if (!tableDetail) return;
    const payload = buildCreatePayload(editedFields, lookupBindings, tableDetail.attributes);
    setPreviewPayload(payload);
    setInspectorTab('payload');
  };

  const handleCreate = async () => {
    if (!selectedTable || !selectedCollectionName || !environmentUrl || !tableDetail) return;

    // Check required fields
    const requiredAttrs = tableDetail.attributes.filter(
      a => (a.requiredLevel === 'ApplicationRequired' || a.requiredLevel === 'SystemRequired') && a.isValidForCreate
    );
    const missing = requiredAttrs.filter(a => {
      const val = editedFields[a.logicalName];
      return val === null || val === undefined || val === '';
    });
    if (missing.length > 0) {
      setError(`Missing required fields: ${missing.map(a => a.displayName).join(', ')}`);
      return;
    }

    if (surface === 'unknown') {
      setError('Cannot create record: unknown surface.');
      return;
    }

    const payload = buildCreatePayload(editedFields, lookupBindings, tableDetail.attributes);
    setPreviewPayload(payload);
    setSending(true);
    setError(null);

    try {
      const response = await sendToBackground<ApiResult<RecordData>>({
        type: 'CREATE_RECORD',
        payload: {
          environmentUrl, surface, tableName: selectedTable,
          collectionName: selectedCollectionName, data: payload,
        },
      });

      if (response.success && response.data) {
        const result = response.data as ApiResult<RecordData>;
        setLastResult(result);
        setInspectorTab(result.success ? 'response' : 'error');
        addEntry({
          method: 'POST',
          url: result.request.url,
          status: result.response?.status,
          timing: result.response?.timing,
          tableName: selectedTable,
          operation: 'create',
          result,
        });
      }
    } finally {
      setSending(false);
    }
  };

  function generateMockData(attr: AttributeMetadata): any {
    switch (attr.attributeType) {
      case 'Boolean':
        return true;
      case 'Integer':
      case 'BigInt':
      case 'Picklist':
      case 'State':
      case 'Status':
        return 1;
      case 'Double':
      case 'Decimal':
      case 'Money':
        return 100.50;
      case 'DateTime':
        return new Date().toISOString().slice(0, 19) + 'Z';
      case 'Lookup':
      case 'Customer':
      case 'Owner':
        return null;
      default:
        return `Test ${attr.displayName}`;
    }
  }

  if (!selectedTable) {
    return (
      <EmptyState icon={<Plus size={36} />} title="Create a record"
        description="Select a table from the navigator to create a new record."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Action bar */}
      <div style={{
        display: 'flex', gap: '8px', padding: '10px 12px',
        borderBottom: '1px solid var(--border-subtle)', alignItems: 'center',
      }}>
        <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', flex: 1 }}>
          New <strong style={{ color: 'var(--text-primary)' }}>{selectedTable}</strong> record
        </span>
        <Button variant="secondary" onClick={handlePreview} icon={<FileJson size={13} />}>
          Preview POST
        </Button>
        <Button variant="primary" onClick={handleCreate} loading={isSending} icon={<Send size={13} />}>
          Create Record
        </Button>
      </div>

      {error && (
        <div style={{
          padding: '8px 12px',
          background: 'var(--error-muted)',
          color: 'var(--error-text)',
          fontSize: 'var(--text-xs)',
          borderBottom: '1px solid var(--error)',
        }}>
          {error}
        </div>
      )}

      {/* Field Adder & Autofill */}
      {tableDetail && (
        <div style={{
          padding: '6px 12px',
          background: 'var(--bg-inset)',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          gap: '8px',
          alignItems: 'center',
        }}>
          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>Add field:</span>
          <select
            onChange={(e) => {
              const val = e.target.value;
              if (val && !selectedAttributeNames.includes(val)) {
                setSelectedAttributeNames([...selectedAttributeNames, val]);
              }
              e.target.value = '';
            }}
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-sm)',
              color: 'var(--text-primary)',
              fontSize: 'var(--text-xs)',
              padding: '2px 4px',
              flex: 1,
              outline: 'none',
              maxWidth: '220px',
            }}
          >
            <option value="">-- Select a field --</option>
            {tableDetail.attributes
              .filter(a => a.isValidForCreate && !selectedAttributeNames.includes(a.logicalName))
              .sort((a, b) => a.displayName.localeCompare(b.displayName))
              .map(a => (
                <option key={a.logicalName} value={a.logicalName}>
                  {a.displayName} ({a.logicalName})
                </option>
              ))
            }
          </select>
          <div style={{ flex: 1 }} />
          <Button
            variant="secondary"
            onClick={() => {
              // Autofill mock data for all active fields
              selectedAttributeNames.forEach(name => {
                const attr = tableDetail.attributes.find(a => a.logicalName === name);
                if (attr) {
                  setEditedField(name, generateMockData(attr));
                }
              });
            }}
          >
            Autofill Mock Data
          </Button>
        </div>
      )}

      {/* Form */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {tableDetail ? (
          <FieldRenderer
            attributes={tableDetail.attributes.filter(a => selectedAttributeNames.includes(a.logicalName))}
            record={emptyRecord}
            showAllFields={true}
            editMode
            editedFields={editedFields}
            onFieldChange={(field, value) => setEditedField(field, value)}
            onLookupClick={(field, attr) => { setLookupField(field); setLookupAttr(attr); }}
          />
        ) : (
          <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
            Loading metadata...
          </div>
        )}
      </div>

      {lookupField && lookupAttr && selectedTable && tableDetail && (
        <LookupBinder
          tableName={selectedTable}
          lookupFieldName={lookupField}
          lookupAttribute={lookupAttr}
          relationships={tableDetail.relationships}
          tables={useMetadataStore.getState().tables}
          onBind={(binding) => { setLookupBinding(lookupField, binding); setLookupField(null); setLookupAttr(null); }}
          onClose={() => { setLookupField(null); setLookupAttr(null); }}
        />
      )}
    </div>
  );
}
