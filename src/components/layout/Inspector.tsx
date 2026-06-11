import React from 'react';
import { useRecordStore } from '@/stores/record-store';
import { useUiStore } from '@/stores/ui-store';
import { CodeBlock, DiffView } from '@/components/ui/CodeBlock';
import { TabsContainer, TabPanel } from '@/components/ui/Tabs';
import { ErrorDisplay } from '@/components/features/ErrorDisplay';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { FileJson, ArrowDownToLine, AlertTriangle, Table, Braces } from 'lucide-react';
import { ResponseTable } from '@/components/ui/ResponseTable';

export function Inspector() {
  const { lastResult, previewPayload, originalRecord, currentRecord } = useRecordStore();
  const { inspectorTab, setInspectorTab } = useUiStore();
  const [responseFormat, setResponseFormat] = React.useState<'json' | 'table'>('table');

  const hasPayload = previewPayload !== null;
  const hasResponse = lastResult?.response !== undefined;
  const hasError = lastResult?.success === false;

  const tabItems = [
    { value: 'payload', label: 'Payload', icon: <FileJson size={13} />, badge: hasPayload ? '●' : undefined },
    { value: 'response', label: 'Response', icon: <ArrowDownToLine size={13} />, badge: hasResponse ? '●' : undefined },
    { value: 'error', label: 'Error', icon: <AlertTriangle size={13} />, badge: hasError ? '!' : undefined },
  ];

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      background: 'var(--bg-surface)',
      borderLeft: '1px solid var(--border-subtle)',
    }}>
      <TabsContainer
        items={tabItems}
        value={inspectorTab}
        onValueChange={(v) => setInspectorTab(v as 'payload' | 'response' | 'error')}
      >
        <TabPanel value="payload">
          {hasPayload ? (
            <div style={{ padding: '8px' }}>
              {lastResult?.request && (
                <div style={{ marginBottom: '8px' }}>
                  <div style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 'var(--text-xs)',
                    color: 'var(--text-secondary)',
                    padding: '4px 8px',
                    background: 'var(--bg-elevated)',
                    borderRadius: 'var(--radius-md)',
                    marginBottom: '6px',
                  }}>
                    <span style={{ color: 'var(--accent-text)', fontWeight: 'var(--weight-semibold)' as unknown as number }}>
                      {lastResult.request.method}
                    </span>{' '}
                    <span style={{ wordBreak: 'break-all' }}>{lastResult.request.url}</span>
                  </div>
                </div>
              )}
              <CodeBlock
                content={JSON.stringify(previewPayload, null, 2)}
                language="json"
                title="Request Body"
              />
            </div>
          ) : (
            <EmptyState
              icon={<FileJson size={32} />}
              title="No payload"
              description="Preview a request to see the payload here."
            />
          )}
        </TabPanel>

        <TabPanel value="response">
          {hasResponse ? (
            <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {/* Status line */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <StatusBadge status={lastResult!.response!.status} />
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                  {lastResult!.response!.statusText}
                </span>
                <span style={{
                  fontSize: 'var(--text-xs)',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--text-tertiary)',
                }}>
                  {lastResult!.response!.timing}ms
                </span>
              </div>

              {/* Diff view (for updates) */}
              {originalRecord && currentRecord && (
                <DiffView
                  before={originalRecord as Record<string, unknown>}
                  after={currentRecord as Record<string, unknown>}
                  title="Changes"
                />
              )}

              {/* Response body */}
              {lastResult!.response!.body && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 0' }}>
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 'var(--weight-semibold)' as unknown as number }}>
                      Response Body
                    </span>
                    <div style={{
                      display: 'flex',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-default)',
                      borderRadius: 'var(--radius-md)',
                      padding: '2px',
                    }}>
                      <button
                        onClick={() => setResponseFormat('table')}
                        style={{
                          background: responseFormat === 'table' ? 'var(--bg-surface)' : 'none',
                          border: 'none',
                          borderRadius: 'var(--radius-sm)',
                          padding: '2px 8px',
                          color: responseFormat === 'table' ? 'var(--text-primary)' : 'var(--text-tertiary)',
                          fontSize: 'var(--text-xs)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontFamily: 'var(--font-sans)',
                          fontWeight: responseFormat === 'table' ? 'var(--weight-medium)' as unknown as number : 'normal',
                        }}
                      >
                        <Table size={11} />
                        Table
                      </button>
                      <button
                        onClick={() => setResponseFormat('json')}
                        style={{
                          background: responseFormat === 'json' ? 'var(--bg-surface)' : 'none',
                          border: 'none',
                          borderRadius: 'var(--radius-sm)',
                          padding: '2px 8px',
                          color: responseFormat === 'json' ? 'var(--text-primary)' : 'var(--text-tertiary)',
                          fontSize: 'var(--text-xs)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontFamily: 'var(--font-sans)',
                          fontWeight: responseFormat === 'json' ? 'var(--weight-medium)' as unknown as number : 'normal',
                        }}
                      >
                        <Braces size={11} />
                        JSON
                      </button>
                    </div>
                  </div>
                  {responseFormat === 'table' ? (
                    <ResponseTable jsonString={lastResult!.response!.body} />
                  ) : (
                    <CodeBlock
                      content={lastResult!.response!.body}
                      language="json"
                      maxHeight="300px"
                    />
                  )}
                </div>
              )}

              {/* Response headers */}
              <details style={{ fontSize: 'var(--text-xs)' }}>
                <summary style={{ color: 'var(--text-tertiary)', cursor: 'pointer', padding: '4px 0' }}>
                  Response Headers
                </summary>
                <CodeBlock
                  content={JSON.stringify(lastResult!.response!.headers, null, 2)}
                  language="json"
                  title="Headers"
                  maxHeight="200px"
                />
              </details>
            </div>
          ) : (
            <EmptyState
              icon={<ArrowDownToLine size={32} />}
              title="No response yet"
              description="Send a request to see the response here."
            />
          )}
        </TabPanel>

        <TabPanel value="error">
          {hasError ? (
            <div style={{ padding: '8px' }}>
              <ErrorDisplay error={lastResult!} />
            </div>
          ) : (
            <EmptyState
              icon={<AlertTriangle size={32} />}
              title="No errors"
              description="Errors from your requests will appear here."
            />
          )}
        </TabPanel>
      </TabsContainer>
    </div>
  );
}
