import React, { useState } from 'react';
import { useRecordStore } from '@/stores/record-store';
import { useMetadataStore } from '@/stores/metadata-store';
import { useSurfaceStore } from '@/stores/surface-store';
import { useRequestStore } from '@/stores/request-store';
import { useUiStore } from '@/stores/ui-store';
import { sendToBackground } from '@/lib/messaging/bridge';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { FieldRenderer } from './FieldRenderer';
import { LookupBinder } from './LookupBinder';
import { FieldSkeleton, EmptyState } from '@/components/ui/EmptyState';
import { isValidGuid, cleanGuid, buildUpdatePayload } from '@/lib/utils/odata-helpers';
import { Pencil, Eye, Send } from 'lucide-react';
import type { ApiResult, RecordData, AttributeMetadata } from '@/lib/api/types';

export function RecordUpdater() {
  const {
    selectedTable, selectedCollectionName, recordId, setRecordId,
    currentRecord, setCurrentRecord, editedFields, setEditedField,
    lookupBindings, setLookupBinding, originalRecord,
    isLoading, setLoading, isSending, setSending, setLastResult, setPreviewPayload,
  } = useRecordStore();
  const { tableDetails, loadTableDetail } = useMetadataStore();
  const { environmentUrl, surface } = useSurfaceStore();
  const { addEntry } = useRequestStore();
  const { setInspectorTab, showAllFields } = useUiStore();
  const [error, setError] = useState<string | null>(null);
  const [lookupField, setLookupField] = useState<string | null>(null);
  const [lookupAttr, setLookupAttr] = useState<AttributeMetadata | null>(null);
  const [selectedAttributeNames, setSelectedAttributeNames] = useState<string[]>([]);

  const tableDetail = selectedTable ? tableDetails[selectedTable] : null;

  // Pre-load metadata as soon as a table is selected
  useEffect(() => {
    if (selectedTable && environmentUrl && !tableDetail) {
      loadTableDetail(environmentUrl, selectedTable);
    }
  }, [selectedTable, environmentUrl]);

  // When a record is loaded, auto-select the fields present in that record
  useEffect(() => {
    if (currentRecord) {
      const keys = Object.keys(currentRecord).filter(k => !k.includes('@'));
      setSelectedAttributeNames(keys);
    } else {
      setSelectedAttributeNames([]);
    }
  }, [currentRecord]);

  // Reset selected attributes when selected table changes
  useEffect(() => {
    setSelectedAttributeNames([]);
  }, [selectedTable]);

  const handleLoad = async () => {
    if (!selectedTable || !selectedCollectionName || !environmentUrl) return;
    if (!recordId || !isValidGuid(recordId)) {
      setError('Enter a valid GUID');
      return;
    }
    setError(null);

    if (!tableDetail) {
      await loadTableDetail(environmentUrl, selectedTable);
    }

    if (surface === 'unknown') {
      setError('Cannot load record: unknown surface.');
      return;
    }

    setLoading(true);
    try {
      const response = await sendToBackground<ApiResult<RecordData>>({
        type: 'FETCH_RECORD',
        payload: {
          environmentUrl, surface, tableName: selectedTable,
          collectionName: selectedCollectionName, recordId: cleanGuid(recordId),
        },
      });

      if (response.success && response.data) {
        const result = response.data as ApiResult<RecordData>;
        setLastResult(result);
        if (result.success && result.data) {
          setCurrentRecord(result.data);
        } else {
          setError(result.error?.message ?? 'Failed to load record');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePreview = () => {
    if (!tableDetail) return;
    const payload = buildUpdatePayload(editedFields, lookupBindings, tableDetail.attributes);
    setPreviewPayload(payload);
    setInspectorTab('payload');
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

  const handleSend = async () => {
    if (!selectedTable || !selectedCollectionName || !environmentUrl || !tableDetail) return;
    const payload = buildUpdatePayload(editedFields, lookupBindings, tableDetail.attributes);

    if (Object.keys(payload).length === 0) {
      setError('No changes to send.');
      return;
    }

    if (surface === 'unknown') {
      setError('Cannot update record: unknown surface.');
      return;
    }

    setPreviewPayload(payload);
    setSending(true);
    try {
      const response = await sendToBackground<ApiResult>({
        type: 'UPDATE_RECORD',
        payload: {
          environmentUrl, surface, tableName: selectedTable,
          collectionName: selectedCollectionName, recordId: cleanGuid(recordId),
          data: payload,
        },
      });

      if (response.success && response.data) {
        const result = response.data as ApiResult;
        setLastResult(result);
        setInspectorTab(result.success ? 'response' : 'error');
        addEntry({
          method: 'PATCH',
          url: result.request.url,
          status: result.response?.status,
          timing: result.response?.timing,
          tableName: selectedTable,
          operation: 'update',
          result,
        });
      }
    } finally {
      setSending(false);
    }
  };

  const changedCount = Object.keys(editedFields).length + Object.keys(lookupBindings).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Input bar */}
      <div style={{
        display: 'flex', gap: '8px', padding: '10px 12px',
        borderBottom: '1px solid var(--border-subtle)', alignItems: 'flex-end',
      }}>
        <div style={{ flex: 1 }}>
          <Input label="Record ID" mono placeholder="GUID" value={recordId}
            onChange={(e) => { setRecordId(e.target.value); setError(null); }}
            error={error ?? undefined} onKeyDown={(e) => { if (e.key === 'Enter') handleLoad(); }}
          />
        </div>
        <Button variant="secondary" onClick={handleLoad} loading={isLoading} icon={<Eye size={13} />}>
          Load
        </Button>
        {((currentRecord && changedCount > 0) || (!currentRecord && changedCount > 0 && recordId && isValidGuid(recordId))) && (
          <>
            <Button variant="secondary" onClick={handlePreview} icon={<Pencil size={13} />}>
              Preview ({changedCount})
            </Button>
            <Button variant="primary" onClick={handleSend} loading={isSending} icon={<Send size={13} />}>
              Send PATCH
            </Button>
          </>
        )}
      </div>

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
          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>Add field to edit:</span>
          <select
            onChange={(e) => {
              const val = e.target.value;
              if (val && !selectedAttributeNames.includes(val)) {
                setSelectedAttributeNames([...selectedAttributeNames, val]);
                // Set initial value in editedFields as null/empty if not present
                if (!(val in editedFields)) {
                  setEditedField(val, null);
                }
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
              .filter(a => a.isValidForUpdate && !selectedAttributeNames.includes(a.logicalName))
              .sort((a, b) => a.displayName.localeCompare(b.displayName))
              .map(a => (
                <option key={a.logicalName} value={a.logicalName}>
                  {a.displayName} ({a.logicalName})
                </option>
              ))
            }
          </select>
          <div style={{ flex: 1 }} />
          {selectedAttributeNames.length > 0 && (
            <Button
              variant="secondary"
              onClick={() => {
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
          )}
        </div>
      )}

      {/* Content */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {isLoading ? (
          <FieldSkeleton />
        ) : selectedAttributeNames.length > 0 && tableDetail ? (
          <FieldRenderer
            attributes={tableDetail.attributes.filter(a => selectedAttributeNames.includes(a.logicalName))}
            record={currentRecord || {}}
            showAllFields={true}
            editMode
            editedFields={editedFields}
            onFieldChange={(field, value) => setEditedField(field, value)}
            onLookupClick={(field, attr) => { setLookupField(field); setLookupAttr(attr); }}
          />
        ) : (
          <EmptyState icon={<Pencil size={36} />} title="Update a record"
            description={currentRecord ? "Add fields from the dropdown above to edit them." : "Enter a record GUID and load it to view fields, OR select a table, add fields from the dropdown, and update directly without loading."}
          />
        )}
      </div>

      {/* Lookup Binder Modal */}
      {lookupField && lookupAttr && selectedTable && tableDetail && (
        <LookupBinder
          tableName={selectedTable}
          lookupFieldName={lookupField}
          lookupAttribute={lookupAttr}
          relationships={tableDetail.relationships}
          tables={useMetadataStore.getState().tables}
          onBind={(binding) => {
            setLookupBinding(lookupField, binding);
            setLookupField(null);
            setLookupAttr(null);
          }}
          onClose={() => { setLookupField(null); setLookupAttr(null); }}
        />
      )}
    </div>
  );
}
