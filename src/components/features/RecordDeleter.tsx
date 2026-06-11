import React, { useState } from 'react';
import { useRecordStore } from '@/stores/record-store';
import { useMetadataStore } from '@/stores/metadata-store';
import { useSurfaceStore } from '@/stores/surface-store';
import { useRequestStore } from '@/stores/request-store';
import { useUiStore } from '@/stores/ui-store';
import { sendToBackground } from '@/lib/messaging/bridge';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { isValidGuid, cleanGuid } from '@/lib/utils/odata-helpers';
import { Trash2, Eye, AlertTriangle, ShieldAlert } from 'lucide-react';
import type { ApiResult, RecordData } from '@/lib/api/types';

export function RecordDeleter() {
  const {
    selectedTable, selectedCollectionName, recordId, setRecordId,
    currentRecord, setCurrentRecord,
    isLoading, setLoading, isSending, setSending, setLastResult,
  } = useRecordStore();
  const { tableDetails } = useMetadataStore();
  const { environmentUrl, surface } = useSurfaceStore();
  const { addEntry } = useRequestStore();
  const { setInspectorTab } = useUiStore();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'input' | 'confirm1' | 'confirm2'>('input');
  const [confirmText, setConfirmText] = useState('');

  const tableDetail = selectedTable ? tableDetails[selectedTable] : null;

  const handleLoad = async () => {
    if (!selectedTable || !selectedCollectionName || !environmentUrl) return;
    if (!recordId || !isValidGuid(recordId)) {
      setError('Enter a valid GUID');
      return;
    }
    if (surface === 'unknown') {
      setError('Cannot load record: unknown surface.');
      return;
    }

    setError(null);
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
        if (result.success && result.data) {
          setCurrentRecord(result.data);
          setStep('confirm1');
        } else {
          setError(result.error?.message ?? 'Record not found');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedTable || !selectedCollectionName || !environmentUrl) return;
    if (confirmText !== selectedTable) {
      setError(`Type "${selectedTable}" to confirm deletion.`);
      return;
    }

    if (surface === 'unknown') {
      setError('Cannot delete record: unknown surface.');
      return;
    }

    setSending(true);
    setError(null);

    try {
      const response = await sendToBackground<ApiResult>({
        type: 'DELETE_RECORD',
        payload: {
          environmentUrl, surface, tableName: selectedTable,
          collectionName: selectedCollectionName, recordId: cleanGuid(recordId),
        },
      });

      if (response.success && response.data) {
        const result = response.data as ApiResult;
        setLastResult(result);
        setInspectorTab(result.success ? 'response' : 'error');
        addEntry({
          method: 'DELETE',
          url: result.request.url,
          status: result.response?.status,
          timing: result.response?.timing,
          tableName: selectedTable,
          operation: 'delete',
          result,
        });
        if (result.success) {
          setStep('input');
          setConfirmText('');
        }
      }
    } finally {
      setSending(false);
    }
  };

  if (!selectedTable) {
    return (
      <EmptyState icon={<Trash2 size={36} />} title="Delete a record"
        description="Select a table from the navigator to delete a record."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Input bar */}
      <div style={{
        display: 'flex', gap: '8px', padding: '10px 12px',
        borderBottom: '1px solid var(--border-subtle)', alignItems: 'flex-end',
      }}>
        <div style={{ flex: 1 }}>
          <Input label="Record ID to delete" mono placeholder="GUID" value={recordId}
            onChange={(e) => { setRecordId(e.target.value); setError(null); setStep('input'); }}
            error={error ?? undefined}
          />
        </div>
        <Button variant="secondary" onClick={handleLoad} loading={isLoading} icon={<Eye size={13} />}
          disabled={step !== 'input'}
        >
          Load Record
        </Button>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'auto', padding: '16px' }}>
        {step === 'input' && !currentRecord && (
          <EmptyState icon={<Trash2 size={36} />} title="Delete a record"
            description="Enter a GUID and load the record to verify before deleting. Deletion requires two confirmations."
          />
        )}

        {/* Confirmation Step 1 */}
        {step === 'confirm1' && currentRecord && (
          <div className="animate-fade-in" style={{ maxWidth: '500px', margin: '0 auto' }}>
            <div style={{
              padding: '16px',
              background: 'var(--error-muted)',
              border: '1px solid var(--error)',
              borderRadius: 'var(--radius-lg)',
              marginBottom: '16px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <AlertTriangle size={16} style={{ color: 'var(--error-text)' }} />
                <span style={{ fontSize: 'var(--text-lg)', fontWeight: 'var(--weight-semibold)' as unknown as number, color: 'var(--error-text)' }}>
                  Delete this record?
                </span>
              </div>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', margin: '0 0 12px' }}>
                This will permanently delete the following record from <strong>{selectedTable}</strong>.
              </p>

              {/* Show key fields */}
              <div style={{
                padding: '8px 10px',
                background: 'var(--bg-inset)',
                borderRadius: 'var(--radius-md)',
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-xs)',
              }}>
                {tableDetail && (
                  <>
                    <div><span style={{ color: 'var(--text-tertiary)' }}>{tableDetail.primaryIdAttribute}:</span> {String(currentRecord[tableDetail.primaryIdAttribute] ?? recordId)}</div>
                    {tableDetail.primaryNameAttribute && currentRecord[tableDetail.primaryNameAttribute] && (
                      <div><span style={{ color: 'var(--text-tertiary)' }}>{tableDetail.primaryNameAttribute}:</span> {String(currentRecord[tableDetail.primaryNameAttribute])}</div>
                    )}
                  </>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <Button variant="ghost" onClick={() => { setStep('input'); setCurrentRecord(null as unknown as RecordData); }}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={() => setStep('confirm2')} icon={<Trash2 size={13} />}>
                Yes, delete this record
              </Button>
            </div>
          </div>
        )}

        {/* Confirmation Step 2 */}
        {step === 'confirm2' && (
          <div className="animate-fade-in" style={{ maxWidth: '500px', margin: '0 auto' }}>
            <div style={{
              padding: '16px',
              background: 'var(--error-muted)',
              border: '2px solid var(--error)',
              borderRadius: 'var(--radius-lg)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <ShieldAlert size={18} style={{ color: 'var(--error)' }} />
                <span style={{ fontSize: 'var(--text-lg)', fontWeight: 'var(--weight-semibold)' as unknown as number, color: 'var(--error-text)' }}>
                  Final confirmation
                </span>
              </div>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', margin: '0 0 12px' }}>
                Type <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--error-text)' }}>{selectedTable}</strong> to confirm deletion.
              </p>
              <Input
                mono
                placeholder={selectedTable}
                value={confirmText}
                onChange={(e) => { setConfirmText(e.target.value); setError(null); }}
                error={error ?? undefined}
              />
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '12px' }}>
                <Button variant="ghost" onClick={() => { setStep('confirm1'); setConfirmText(''); }}>
                  Back
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleDelete}
                  loading={isSending}
                  disabled={confirmText !== selectedTable}
                  icon={<Trash2 size={13} />}
                >
                  Permanently Delete
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
