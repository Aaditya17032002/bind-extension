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
import { FieldSkeleton, EmptyState } from '@/components/ui/EmptyState';
import { isValidGuid, cleanGuid } from '@/lib/utils/odata-helpers';
import { Eye, ToggleLeft, ToggleRight } from 'lucide-react';
import type { ApiResult, RecordData } from '@/lib/api/types';

export function RecordReader() {
  const {
    selectedTable, selectedCollectionName, recordId, setRecordId,
    currentRecord, setCurrentRecord, isLoading, setLoading, setLastResult,
  } = useRecordStore();
  const { tableDetails, loadTableDetail } = useMetadataStore();
  const { environmentUrl, surface } = useSurfaceStore();
  const { addEntry } = useRequestStore();
  const { showAllFields, toggleShowAllFields } = useUiStore();
  const [error, setError] = useState<string | null>(null);

  const tableDetail = selectedTable ? tableDetails[selectedTable] : null;

  const handleFetch = async () => {
    if (!selectedTable || !selectedCollectionName || !environmentUrl) return;
    if (!recordId || !isValidGuid(recordId)) {
      setError('Enter a valid GUID (e.g., a1b2c3d4-e5f6-7890-abcd-ef1234567890)');
      return;
    }
    setError(null);

    // Load table detail if not cached
    if (!tableDetail) {
      await loadTableDetail(environmentUrl, selectedTable);
    }

    if (surface === 'unknown') {
      setError('Cannot fetch record: unknown surface.');
      return;
    }

    setLoading(true);
    try {
      const response = await sendToBackground<ApiResult<RecordData>>({
        type: 'FETCH_RECORD',
        payload: {
          environmentUrl,
          surface,
          tableName: selectedTable,
          collectionName: selectedCollectionName,
          recordId: cleanGuid(recordId),
        },
      });

      if (response.success && response.data) {
        const result = response.data as ApiResult<RecordData>;
        setLastResult(result);
        if (result.success && result.data) {
          setCurrentRecord(result.data);
        } else {
          setError(result.error?.message ?? 'Failed to fetch record');
        }
        addEntry({
          method: 'GET',
          url: result.request.url,
          status: result.response?.status,
          timing: result.response?.timing,
          tableName: selectedTable,
          operation: 'read',
          result,
        });
      } else {
        setError(response.error ?? 'Request failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Input bar */}
      <div style={{
        display: 'flex',
        gap: '8px',
        padding: '10px 12px',
        borderBottom: '1px solid var(--border-subtle)',
        alignItems: 'flex-end',
      }}>
        <div style={{ flex: 1 }}>
          <Input
            label="Record ID"
            mono
            placeholder="a1b2c3d4-e5f6-7890-abcd-ef1234567890"
            value={recordId}
            onChange={(e) => { setRecordId(e.target.value); setError(null); }}
            error={error ?? undefined}
            onKeyDown={(e) => { if (e.key === 'Enter') handleFetch(); }}
          />
        </div>
        <Button
          variant="primary"
          onClick={handleFetch}
          loading={isLoading}
          icon={<Eye size={13} />}
          disabled={!recordId}
        >
          Fetch
        </Button>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {isLoading ? (
          <FieldSkeleton />
        ) : currentRecord && tableDetail ? (
          <>
            {/* Toggle bar */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 12px',
              borderBottom: '1px solid var(--border-subtle)',
            }}>
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                {Object.keys(currentRecord).filter(k => !k.includes('@')).length} fields
              </span>
              <button
                onClick={toggleShowAllFields}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-tertiary)',
                  cursor: 'pointer',
                  fontSize: 'var(--text-xs)',
                  fontFamily: 'var(--font-sans)',
                }}
              >
                {showAllFields ? <ToggleRight size={14} style={{ color: 'var(--accent)' }} /> : <ToggleLeft size={14} />}
                {showAllFields ? 'Show all' : 'Non-null only'}
              </button>
            </div>
            <FieldRenderer
              attributes={tableDetail.attributes}
              record={currentRecord}
              showAllFields={showAllFields}
            />
          </>
        ) : !currentRecord && !error ? (
          <EmptyState
            icon={<Eye size={36} />}
            title="Read a record"
            description="Enter a record GUID above and click Fetch to view its fields."
          />
        ) : null}
      </div>
    </div>
  );
}
