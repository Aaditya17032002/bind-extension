import React, { useEffect, useState } from 'react';
import { useDebugStore } from '@/stores/debug-store';
import { useMetadataStore } from '@/stores/metadata-store';
import { useSurfaceStore } from '@/stores/surface-store';
import { decodeError } from '@/lib/errors/error-decoder';
import { runPayloadDiagnostics } from '@/lib/utils/diagnostics';
import { CodeBlock } from '@/components/ui/CodeBlock';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ResponseTable } from '@/components/ui/ResponseTable';
import {
  Bug, Trash2, Search, Play, CheckCircle2, AlertTriangle, AlertCircle,
  Clock, ArrowRight, Copy, Check, FileJson, Info, Activity, Database
} from 'lucide-react';
import type { TableSummary, TableDetail, AttributeMetadata } from '@/lib/api/types';

export function FormDebugger() {
  const { environmentUrl } = useSurfaceStore();
  const tabId = typeof chrome !== 'undefined' && chrome.devtools?.inspectedWindow
    ? chrome.devtools.inspectedWindow.tabId
    : -1;

  const { interceptedRequests, selectedRequest, loadHistory, clearHistory, selectRequest, addRequest } = useDebugStore();
  const { tables, tableDetails, loadTableDetail } = useMetadataStore();

  const [filter, setFilter] = useState<'all' | 'errors' | 'success'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'diagnostics' | 'raw'>('diagnostics');
  const [copied, setCopied] = useState(false);
  const [diagnosingTable, setDiagnosingTable] = useState<string | null>(null);

  // Initialize and listen to updates
  useEffect(() => {
    if (tabId !== -1) {
      loadHistory(tabId);
    }

    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;

    const listener = (message: any) => {
      if (message.type === 'INTERCEPTED_REQUEST_ADDED' && message.payload?.tabId === tabId) {
        addRequest(message.payload.request);
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => {
      try {
        if (chrome.runtime?.onMessage) {
          chrome.runtime.onMessage.removeListener(listener);
        }
      } catch {}
    };
  }, [tabId]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Filter list
  const filteredRequests = interceptedRequests.filter(req => {
    const matchesFilter =
      filter === 'all' ||
      (filter === 'errors' && req.status >= 400) ||
      (filter === 'success' && req.status >= 200 && req.status < 300);

    const matchesSearch =
      req.url.toLowerCase().includes(searchTerm.toLowerCase()) ||
      req.method.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesFilter && matchesSearch;
  });

  const selectedDiagnostics = selectedRequest
    ? runPayloadDiagnostics(
        selectedRequest.url,
        selectedRequest.method,
        selectedRequest.payload,
        tables,
        tableDetails
      )
    : null;

  // Trigger metadata load if matched table is not cached yet
  useEffect(() => {
    if (selectedDiagnostics?.matchedTable && environmentUrl) {
      const tableName = selectedDiagnostics.matchedTable.logicalName;
      if (!tableDetails[tableName] && diagnosingTable !== tableName) {
        setDiagnosingTable(tableName);
        loadTableDetail(environmentUrl, tableName).then(() => {
          setDiagnosingTable(null);
        });
      }
    }
  }, [selectedRequest, selectedDiagnostics?.matchedTable, environmentUrl, tableDetails]);

  const decodedErrorDetails = selectedRequest && selectedRequest.status >= 400
    ? decodeError(
        selectedRequest.responseBody ? safeParseJson(selectedRequest.responseBody) : {},
        selectedRequest.status
      )
    : null;

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }} className="animate-fade-in">
      {/* ── Left Sidebar (List of Intercepted Requests) ── */}
      <div style={{
        width: '35%',
        minWidth: '280px',
        borderRight: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-surface)',
      }}>
        {/* Actions header */}
        <div style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Bug size={16} style={{ color: 'var(--accent)' }} />
              <span style={{ fontWeight: 'var(--weight-semibold)' as unknown as number, fontSize: 'var(--text-base)' }}>
                Submit Debugger
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 size={13} />}
              onClick={() => tabId !== -1 && clearHistory(tabId)}
              disabled={interceptedRequests.length === 0}
            >
              Clear
            </Button>
          </div>

          {/* Search bar */}
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
            <input
              type="text"
              placeholder="Search request url or method..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '6px 12px 6px 30px',
                background: 'var(--bg-inset)',
                border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-sans)',
                fontSize: 'var(--text-sm)',
              }}
            />
          </div>

          {/* Filter pills */}
          <div style={{ display: 'flex', gap: '6px' }}>
            {(['all', 'errors', 'success'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setFilter(t)}
                style={{
                  padding: '4px 10px',
                  background: filter === t ? 'var(--bg-elevated)' : 'transparent',
                  border: '1px solid',
                  borderColor: filter === t ? 'var(--border-strong)' : 'transparent',
                  borderRadius: 'var(--radius-full)',
                  color: filter === t ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontSize: 'var(--text-xs)',
                  fontWeight: filter === t ? 'var(--weight-semibold)' as unknown as number : 'var(--weight-normal)' as unknown as number,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Requests List */}
        <div style={{ flex: 1, overflow: 'auto', padding: '8px' }}>
          {filteredRequests.length === 0 ? (
            <div style={{ padding: '40px 16px', textAlign: 'center' }}>
              <EmptyState
                icon={<Activity size={28} style={{ color: 'var(--text-tertiary)' }} />}
                title={searchTerm || filter !== 'all' ? "No matching requests" : "No submissions tracked"}
                description={searchTerm || filter !== 'all' ? "Try modifying your search or active filters." : "Submit forms or run portal Web API requests in the page to trigger debugging."}
              />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {filteredRequests.map((req) => {
                const isSelected = selectedRequest?.id === req.id;
                const isError = req.status >= 400 || req.status === 0;
                
                // Extract collection segment for listing
                const match = req.url.match(/(?:_api|api\/data\/v\d+\.\d+)\/([a-zA-Z0-9_]+)/);
                const collection = match ? match[1] : 'OData';

                return (
                  <div
                    key={req.id}
                    onClick={() => selectRequest(req)}
                    style={{
                      padding: '12px 14px',
                      background: isSelected ? 'var(--bg-elevated)' : 'transparent',
                      border: '1px solid',
                      borderColor: isSelected ? 'var(--border-strong)' : 'var(--border-subtle)',
                      borderRadius: 'var(--radius-lg)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      transition: 'all var(--duration-fast) var(--easing-default)',
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.borderColor = 'var(--border-default)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.borderColor = 'var(--border-subtle)';
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{
                          fontSize: 'var(--text-2xs)',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 'var(--weight-semibold)' as unknown as number,
                          padding: '2px 6px',
                          borderRadius: 'var(--radius-sm)',
                          background: req.method === 'POST' ? 'var(--success-muted)' : 'var(--accent-muted)',
                          color: req.method === 'POST' ? 'var(--success-text)' : 'var(--accent-text)',
                        }}>
                          {req.method}
                        </span>
                        <span style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--weight-medium)' as unknown as number, color: 'var(--text-primary)', wordBreak: 'break-all' }}>
                          {collection}
                        </span>
                      </div>
                      <Badge variant={isError ? 'error' : 'success'} size="sm">
                        {req.status === 0 ? 'FAIL' : req.status}
                      </Badge>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 'var(--text-2xs)', color: 'var(--text-tertiary)' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <Clock size={10} />
                        {new Date(req.timestamp).toLocaleTimeString()}
                      </span>
                      <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={req.url}>
                        {req.url}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Right Content Area (Diagnostics & Inspectors) ── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--bg-base)' }}>
        {!selectedRequest ? (
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <EmptyState
              icon={<Bug size={40} style={{ color: 'var(--text-tertiary)' }} />}
              title="Form Submit Inspector"
              description="Select a request from the debugger list to view structural checks, parameters validation, and OData error diagnostics."
            />
          </div>
        ) : (
          <div style={{ display: 'flex', flex: 1, flexDirection: 'column', overflow: 'hidden' }}>
            {/* Header info */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Badge variant={selectedRequest.status >= 400 || selectedRequest.status === 0 ? 'error' : 'success'} size="md">
                    {selectedRequest.method}
                  </Badge>
                  <span style={{ fontWeight: 'var(--weight-semibold)' as unknown as number, fontSize: 'var(--text-lg)' }}>
                    Submission Details
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <Button variant="ghost" size="sm" icon={<Copy size={13} />} onClick={() => copyToClipboard(selectedRequest.url)}>
                    {copied ? 'Copied' : 'Copy URL'}
                  </Button>
                </div>
              </div>

              {/* Endpoint path */}
              <div style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-xs)',
                color: 'var(--text-secondary)',
                background: 'var(--bg-inset)',
                padding: '8px 12px',
                borderRadius: 'var(--radius-md)',
                wordBreak: 'break-all',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}>
                <span>{selectedRequest.url}</span>
              </div>
            </div>

            {/* Tab selector */}
            <div style={{
              display: 'flex',
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              padding: '0 20px',
            }}>
              <button
                onClick={() => setActiveSubTab('diagnostics')}
                style={{
                  padding: '12px 16px',
                  background: 'none',
                  border: 'none',
                  borderBottom: activeSubTab === 'diagnostics' ? '2px solid var(--accent)' : '2px solid transparent',
                  color: activeSubTab === 'diagnostics' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontSize: 'var(--text-sm)',
                  fontWeight: activeSubTab === 'diagnostics' ? 'var(--weight-semibold)' as unknown as number : 'var(--weight-normal)' as unknown as number,
                  cursor: 'pointer',
                }}
              >
                Diagnostics
              </button>
              <button
                onClick={() => setActiveSubTab('raw')}
                style={{
                  padding: '12px 16px',
                  background: 'none',
                  border: 'none',
                  borderBottom: activeSubTab === 'raw' ? '2px solid var(--accent)' : '2px solid transparent',
                  color: activeSubTab === 'raw' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontSize: 'var(--text-sm)',
                  fontWeight: activeSubTab === 'raw' ? 'var(--weight-semibold)' as unknown as number : 'var(--weight-normal)' as unknown as number,
                  cursor: 'pointer',
                }}
              >
                Raw JSON Payload
              </button>
            </div>

            {/* Tab Content */}
            <div style={{ flex: 1, overflow: 'auto', padding: '20px' }}>
              {activeSubTab === 'diagnostics' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {/* Error Decoder Card */}
                  {decodedErrorDetails && (
                    <div style={{
                      padding: '16px',
                      background: 'var(--error-muted)',
                      border: '1px solid var(--error)',
                      borderRadius: 'var(--radius-lg)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <AlertTriangle size={18} style={{ color: 'var(--error-text)' }} />
                        <span style={{ fontSize: 'var(--text-base)', fontWeight: 'var(--weight-semibold)' as unknown as number, color: 'var(--error-text)' }}>
                          OData Error {decodedErrorDetails.hexCode || `(${selectedRequest.status})`}
                        </span>
                      </div>
                      <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)', margin: 0 }}>
                        {decodedErrorDetails.raw.message || 'The server returned an OData error but did not provide a message details.'}
                      </p>

                      {decodedErrorDetails.decoded && (
                        <div style={{
                          marginTop: '8px',
                          padding: '10px 12px',
                          background: 'var(--bg-elevated)',
                          borderRadius: 'var(--radius-md)',
                          borderLeft: '3px solid var(--info)',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px', fontSize: 'var(--text-xs)', color: 'var(--info-text)', fontWeight: 'var(--weight-semibold)' as unknown as number }}>
                            <Info size={12} />
                            <span>Diagnostic suggestion</span>
                          </div>
                          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                            {decodedErrorDetails.decoded.message}
                          </div>
                          {decodedErrorDetails.decoded.causes.length > 0 && (
                            <ul style={{ margin: '6px 0 0 16px', padding: 0, fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                              {decodedErrorDetails.decoded.causes.map((c, i) => <li key={i}>{c}</li>)}
                            </ul>
                          )}
                          <div style={{ marginTop: '8px', fontSize: 'var(--text-xs)', color: 'var(--success-text)' }}>
                            <strong>Fix:</strong> {decodedErrorDetails.decoded.fix}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Diagnosing state spinner */}
                  {diagnosingTable && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px', background: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border-default)' }}>
                      <div style={{ border: '2px solid var(--border-subtle)', borderTop: '2px solid var(--accent)', borderRadius: '50%', width: '12px', height: '12px', animation: 'spin 1s linear infinite' }} />
                      <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                        Fetching metadata details for table schema verification...
                      </span>
                    </div>
                  )}

                  {/* Checks Grid */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <h4 style={{ fontSize: 'var(--text-base)', fontWeight: 'var(--weight-semibold)' as unknown as number, margin: '4px 0' }}>
                      Audit Diagnostics Checks
                    </h4>

                    {selectedDiagnostics && selectedDiagnostics.checks.map((check) => {
                      const isPassed = check.status === 'passed';
                      const isWarning = check.status === 'warning';
                      const isError = check.status === 'error';

                      return (
                        <div
                          key={check.id}
                          style={{
                            padding: '14px 16px',
                            background: isPassed ? 'var(--bg-surface)' : isWarning ? 'var(--warning-muted)' : 'var(--error-muted)',
                            border: '1px solid',
                            borderColor: isPassed ? 'var(--border-subtle)' : isWarning ? 'var(--warning)' : 'var(--error)',
                            borderRadius: 'var(--radius-lg)',
                            display: 'flex',
                            gap: '12px',
                            alignItems: 'flex-start',
                          }}
                        >
                          {isPassed ? (
                            <CheckCircle2 size={16} style={{ color: 'var(--success)', marginTop: '2px', flexShrink: 0 }} />
                          ) : isWarning ? (
                            <AlertCircle size={16} style={{ color: 'var(--warning-text)', marginTop: '2px', flexShrink: 0 }} />
                          ) : (
                            <AlertTriangle size={16} style={{ color: 'var(--error-text)', marginTop: '2px', flexShrink: 0 }} />
                          )}

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <div style={{
                              fontWeight: 'var(--weight-semibold)' as unknown as number,
                              fontSize: 'var(--text-sm)',
                              color: isPassed ? 'var(--text-primary)' : isWarning ? 'var(--warning-text)' : 'var(--error-text)'
                            }}>
                              {check.name}
                            </div>
                            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 'var(--leading-relaxed)' }}>
                              {check.message}
                            </div>
                            {check.details && (
                              <div style={{
                                marginTop: '4px',
                                fontSize: 'var(--text-xs)',
                                color: 'var(--text-tertiary)',
                                background: 'var(--bg-inset)',
                                padding: '6px 8px',
                                borderRadius: 'var(--radius-sm)',
                                fontFamily: 'var(--font-mono)'
                              }}>
                                {check.details}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {/* Request JSON code block */}
                  <div>
                    <h5 style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--weight-semibold)' as unknown as number, marginBottom: '6px', color: 'var(--text-secondary)' }}>
                      Request Payload (JSON)
                    </h5>
                    {selectedRequest.payload ? (
                      <CodeBlock
                        content={selectedRequest.payload}
                        language="json"
                        title="Payload"
                        maxHeight="250px"
                      />
                    ) : (
                      <div style={{ padding: '12px', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                        No payload sent (e.g. DELETE operation)
                      </div>
                    )}
                  </div>

                  {/* Response Body code block / table */}
                  <div>
                    <h5 style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--weight-semibold)' as unknown as number, marginBottom: '6px', color: 'var(--text-secondary)' }}>
                      Response Payload
                    </h5>
                    {selectedRequest.responseBody ? (
                      <div>
                        {isJson(selectedRequest.responseBody) ? (
                          <ResponseTable jsonString={selectedRequest.responseBody} />
                        ) : (
                          <CodeBlock
                            content={selectedRequest.responseBody}
                            language="text"
                            title="Response Text"
                            maxHeight="250px"
                          />
                        )}
                      </div>
                    ) : (
                      <div style={{ padding: '12px', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                        No response body returned.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      
      {/* Dynamic spinner rule */}
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

function isJson(str: string): boolean {
  try {
    JSON.parse(str);
    return true;
  } catch {
    return false;
  }
}

function safeParseJson(str: string): any {
  try {
    return JSON.parse(str);
  } catch {
    return {};
  }
}
