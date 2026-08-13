import React, { useState, useEffect } from 'react';
import { useMetadataStore } from '@/stores/metadata-store';
import { useRecordStore } from '@/stores/record-store';
import { useSurfaceStore } from '@/stores/surface-store';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { generateCsv, downloadCsvFile } from '@/lib/utils/csv';
import { sendToBackground } from '@/lib/messaging/bridge';
import { addRecentEnvironment, loadPreferences } from '@/lib/storage/preferences';
import { normalizeDataverseUrl } from '@/lib/utils/surface-detection';
import {
  collectUsedLogicalNames,
  downloadWorkingSchemaExcel,
  selectInUseAttributes,
  type TableExportInput,
} from '@/lib/utils/schema-export';
import type { RecordData, TableDetail } from '@/lib/api/types';
import {
  BookOpen, Search, Download, Database, Info, HelpCircle, AlertCircle, RefreshCw
} from 'lucide-react';

function envLabel(url: string): string {
  try {
    return new URL(url).hostname.split('.')[0] || url;
  } catch {
    return url;
  }
}

const selectStyle: React.CSSProperties = {
  padding: '5px 8px',
  background: 'var(--bg-inset)',
  border: '1px solid var(--border-default)',
  borderRadius: 'var(--radius-md)',
  color: 'var(--text-primary)',
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--text-sm)',
  outline: 'none',
};

export function SchemaBrowser() {
  const { environmentUrl, setEnvironment, setConnected } = useSurfaceStore();
  const { selectedTable, setSelectedTable } = useRecordStore();
  const { 
    tables, 
    tableDetails, 
    loadTableDetail, 
    isLoadingDetail, 
    loadTables,
    loadSolutions,
    setSelectedSolution,
    reset: resetMetadata,
    isLoading, 
    error,
    solutions,
    selectedSolution,
    selectedSolutionTableIds,
    isLoadingSolutions,
  } = useMetadataStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [requiredFilter, setRequiredFilter] = useState<string>('all');
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [recentEnvironments, setRecentEnvironments] = useState<string[]>([]);
  const [envDraft, setEnvDraft] = useState('');
  const [connectingEnv, setConnectingEnv] = useState(false);

  const visibleTables = React.useMemo(() => {
    if (selectedSolution !== 'all') {
      if (!selectedSolutionTableIds) return [];
      return tables.filter(t => selectedSolutionTableIds.has(t.metadataId));
    }
    return tables;
  }, [tables, selectedSolution, selectedSolutionTableIds]);

  const selectedSolutionMeta = solutions.find(s => s.solutionid === selectedSolution);

  const activeTable = selectedTable || '';
  const tableDetail = activeTable ? tableDetails[activeTable] : null;

  // Load details if a table is selected but metadata is not loaded yet
  useEffect(() => {
    if (activeTable && !tableDetail && environmentUrl) {
      loadTableDetail(environmentUrl, activeTable);
    }
  }, [activeTable, tableDetail, environmentUrl]);

  useEffect(() => {
    loadPreferences().then(prefs => {
      setRecentEnvironments(prefs.recentEnvironments.filter(Boolean));
    }).catch(() => {});
  }, []);

  const applyEnvironment = async (raw: string) => {
    const url = normalizeDataverseUrl(raw);
    if (!url) {
      setExportStatus('Use a Dataverse URL like https://org.crm.dynamics.com');
      return;
    }

    setConnectingEnv(true);
    setExportStatus('Connecting to environment…');
    try {
      resetMetadata();
      setSelectedTable('', '');
      setEnvironment(url, envLabel(url));
      await addRecentEnvironment(url);
      setRecentEnvironments(prev => [url, ...prev.filter(e => e !== url)].slice(0, 10));
      await loadTables(url, true);
      const loaded = useMetadataStore.getState();
      if (loaded.error || loaded.tables.length === 0) {
        setConnected(false);
        setExportStatus(loaded.error || 'Could not load tables. Sign in to this Dataverse org in this browser, then retry.');
        return;
      }
      setConnected(true);
      await loadSolutions(url);
      setExportStatus('Environment connected. Select a solution.');
    } finally {
      setConnectingEnv(false);
    }
  };

  const handleTableChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const logicalName = e.target.value;
    if (logicalName) {
      const selected = tables.find(t => t.logicalName === logicalName);
      if (selected) {
        setSelectedTable(selected.logicalName, selected.logicalCollectionName);
      }
    } else {
      // Clear selection
      setSelectedTable('', '');
    }
  };

  const handleExportCsv = () => {
    if (!tableDetail) return;
    const headers = [
      'Display Name',
      'Logical Name',
      'Schema Name',
      'Attribute Type',
      'Required Level',
      'Max Length',
      'Min Value',
      'Max Value',
      'Valid For Create',
      'Valid For Update',
      'Valid For Read',
      'Description'
    ];
    const rows = tableDetail.attributes.map(attr => [
      attr.displayName || '—',
      attr.logicalName,
      attr.schemaName,
      attr.attributeType,
      attr.requiredLevel,
      attr.maxLength !== undefined ? String(attr.maxLength) : '—',
      attr.minValue !== undefined ? String(attr.minValue) : '—',
      attr.maxValue !== undefined ? String(attr.maxValue) : '—',
      attr.isValidForCreate ? 'Yes' : 'No',
      attr.isValidForUpdate ? 'Yes' : 'No',
      attr.isValidForRead ? 'Yes' : 'No',
      attr.description || ''
    ]);

    const csvContent = generateCsv(headers, rows);
    downloadCsvFile(`${tableDetail.logicalName}_schema_metadata.csv`, csvContent);
  };

  const handleExportWorkingExcel = async () => {
    if (!environmentUrl || visibleTables.length === 0) return;

    setIsExporting(true);
    setExportStatus('Loading table metadata…');

    try {
      const exports: TableExportInput[] = [];
      const concurrency = 3;

      for (let i = 0; i < visibleTables.length; i += concurrency) {
        const batch = visibleTables.slice(i, i + concurrency);
        const from = i + 1;
        const to = Math.min(i + batch.length, visibleTables.length);
        setExportStatus(`Scanning ${from}–${to} of ${visibleTables.length} tables…`);

        const batchResults = await Promise.all(batch.map(async (table) => {
          let detail: TableDetail | undefined = tableDetails[table.logicalName];
          if (!detail) {
            const meta = await sendToBackground<TableDetail>({
              type: 'FETCH_TABLE_METADATA',
              payload: { environmentUrl, tableName: table.logicalName },
            });
            if (meta.success && meta.data) detail = meta.data;
          }
          if (!detail) return null;

          const list = await sendToBackground<RecordData[]>({
            type: 'LIST_RECORDS',
            payload: {
              environmentUrl,
              collectionName: table.logicalCollectionName,
              top: 50,
            },
          });
          const records = list.success && Array.isArray(list.data) ? list.data : [];
          const usedNames = collectUsedLogicalNames(records);
          const usedAttributes = selectInUseAttributes(
            detail.attributes,
            usedNames,
            records.length
          );

          return {
            detail,
            usedAttributes,
            sampledRecordCount: records.length,
          } satisfies TableExportInput;
        }));

        for (const result of batchResults) {
          if (result) exports.push(result);
        }
      }

      if (exports.length === 0) {
        setExportStatus('No table schema could be loaded.');
        return;
      }

      const stamp = new Date().toISOString().slice(0, 10);
      const solutionSlug = (selectedSolutionMeta?.uniquename || selectedSolutionMeta?.friendlyname || 'all')
        .replace(/[^\w.-]+/g, '_')
        .slice(0, 40);
      downloadWorkingSchemaExcel(`dataverse_schema_${solutionSlug}_${stamp}.xlsx`, exports);
      setExportStatus(`Downloaded ${exports.length} table(s) from ${selectedSolutionMeta?.friendlyname || 'all tables'}.`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Excel export failed');
    } finally {
      setIsExporting(false);
    }
  };

  // Extract unique data types from active table attributes
  const uniqueTypes = React.useMemo(() => {
    if (!tableDetail) return [];
    const types = new Set<string>();
    tableDetail.attributes.forEach(attr => types.add(attr.attributeType));
    return Array.from(types).sort();
  }, [tableDetail]);

  // Filter columns
  const filteredAttributes = React.useMemo(() => {
    if (!tableDetail) return [];
    return tableDetail.attributes.filter(attr => {
      const matchesSearch =
        attr.logicalName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (attr.displayName && attr.displayName.toLowerCase().includes(searchTerm.toLowerCase())) ||
        attr.schemaName.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesType = typeFilter === 'all' || attr.attributeType === typeFilter;

      const matchesRequired =
        requiredFilter === 'all' ||
        (requiredFilter === 'required' && (attr.requiredLevel === 'ApplicationRequired' || attr.requiredLevel === 'SystemRequired')) ||
        (requiredFilter === 'recommended' && attr.requiredLevel === 'Recommended') ||
        (requiredFilter === 'none' && attr.requiredLevel === 'None');

      return matchesSearch && matchesType && matchesRequired;
    });
  }, [tableDetail, searchTerm, typeFilter, requiredFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-base)' }} className="animate-fade-in">
      {/* Top Selector Bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 20px',
        borderBottom: '1px solid var(--border-subtle)',
        background: 'var(--bg-surface)',
        gap: '12px',
        flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '240px', flexWrap: 'wrap' }}>
          <BookOpen size={16} style={{ color: 'var(--accent)' }} />

          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>1.</span>
          <label style={{ fontWeight: 'var(--weight-semibold)' as unknown as number, fontSize: 'var(--text-sm)', whiteSpace: 'nowrap' }}>
            Environment:
          </label>
          <select
            aria-label="Environment"
            value={environmentUrl ?? ''}
            disabled={connectingEnv}
            onChange={(e) => {
              const value = e.target.value;
              if (!value) return;
              if (value === environmentUrl) return;
              setEnvDraft(value);
              applyEnvironment(value);
            }}
            style={{ ...selectStyle, minWidth: '180px', maxWidth: '240px' }}
          >
            <option value="">{connectingEnv ? 'Connecting…' : '-- Select environment --'}</option>
            {environmentUrl && !recentEnvironments.includes(environmentUrl) && (
              <option value={environmentUrl}>{envLabel(environmentUrl)}</option>
            )}
            {recentEnvironments.map(url => (
              <option key={url} value={url}>{envLabel(url)}</option>
            ))}
          </select>
          <input
            aria-label="Dataverse environment URL"
            placeholder="https://org.crm.dynamics.com"
            value={envDraft}
            onChange={(e) => setEnvDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyEnvironment(envDraft);
            }}
            style={{
              ...selectStyle,
              minWidth: '200px',
              maxWidth: '280px',
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-xs)',
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => applyEnvironment(envDraft || environmentUrl || '')}
            disabled={connectingEnv || !(envDraft || environmentUrl)}
            loading={connectingEnv}
          >
            Connect
          </Button>

          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>2.</span>
          <label style={{ fontWeight: 'var(--weight-semibold)' as unknown as number, fontSize: 'var(--text-sm)', whiteSpace: 'nowrap' }}>
            Solution:
          </label>
          <select
            aria-label="Solution"
            value={selectedSolution}
            disabled={!environmentUrl || isLoadingSolutions || connectingEnv}
            onChange={(e) => {
              if (environmentUrl) {
                setSelectedSolution(environmentUrl, e.target.value);
              }
            }}
            style={{ ...selectStyle, minWidth: '180px', maxWidth: '260px' }}
          >
            <option value="all">{!environmentUrl ? 'Select environment first' : isLoadingSolutions ? 'Loading solutions…' : 'All tables'}</option>
            {solutions.map(s => (
              <option key={s.solutionid} value={s.solutionid}>
                {s.friendlyname}
              </option>
            ))}
          </select>

          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>3.</span>
          <span style={{ fontWeight: 'var(--weight-semibold)' as unknown as number, fontSize: 'var(--text-sm)', whiteSpace: 'nowrap' }}>
            Table:
          </span>
          <select
            value={activeTable}
            disabled={!environmentUrl}
            onChange={handleTableChange}
            style={{ ...selectStyle, flex: 1, maxWidth: '240px' }}
          >
            <option value="">-- Optional --</option>
            {visibleTables.map(t => (
              <option key={t.logicalName} value={t.logicalName}>
                {t.displayName} ({t.logicalName})
              </option>
            ))}
          </select>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => environmentUrl && loadTables(environmentUrl, true)}
            loading={isLoading}
            disabled={!environmentUrl}
            icon={<RefreshCw size={12} />}
            title="Refresh tables schema list"
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {exportStatus && (
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
              {exportStatus}
            </span>
          )}
          <Button
            variant="primary"
            onClick={handleExportWorkingExcel}
            disabled={!environmentUrl || selectedSolution === 'all' || visibleTables.length === 0 || isExporting || isLoadingSolutions || connectingEnv}
            loading={isExporting || isLoadingSolutions}
            icon={<Download size={13} />}
            title={!environmentUrl
              ? 'Select an environment first'
              : selectedSolution === 'all'
                ? 'Select a solution to download its tables'
                : `Download schema for all tables in ${selectedSolutionMeta?.friendlyname ?? 'this solution'}`}
          >
            {!environmentUrl
              ? 'Select environment'
              : selectedSolution === 'all'
                ? 'Select a solution'
                : `Download solution Excel (${visibleTables.length})`}
          </Button>
          {tableDetail && (
            <Button
              variant="secondary"
              onClick={handleExportCsv}
              icon={<Download size={13} />}
            >
              This table CSV
            </Button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div style={{ flex: 1, overflow: 'auto', padding: '20px' }}>
        {error && (
          <div style={{
            marginBottom: '16px',
            padding: '12px 14px',
            background: 'var(--error-muted)',
            border: '1px solid var(--error)',
            borderRadius: 'var(--radius-lg)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            color: 'var(--error-text)',
            fontSize: 'var(--text-xs)',
          }}>
            <AlertCircle size={14} />
            <span><strong>Failed to load schema:</strong> {error}</span>
          </div>
        )}

        {isLoadingDetail ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ height: '30px', background: 'var(--bg-surface)', borderRadius: '4px', animation: 'pulse-subtle 1.5s infinite' }} />
            <div style={{ height: '150px', background: 'var(--bg-surface)', borderRadius: '8px', animation: 'pulse-subtle 1.5s infinite' }} />
          </div>
        ) : !activeTable ? (
          <EmptyState
            icon={<Database size={36} />}
            title={!environmentUrl ? 'Select an environment' : selectedSolution === 'all' ? 'Select a solution' : 'Browse entity metadata'}
            description={!environmentUrl
              ? 'Step 1: choose or paste a Dataverse URL (https://org.crm.dynamics.com) and click Connect. Step 2: pick a solution. Then download every table schema from that solution.'
              : selectedSolution === 'all'
                ? 'Environment connected. Select a solution to list its tables and download their schema to Excel.'
                : 'Select a table to inspect attributes, or download the whole solution schema with one click.'}
          />
        ) : tableDetail ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Table Summary Card */}
            <div style={{
              padding: '16px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: 'var(--text-lg)', fontWeight: 'var(--weight-semibold)' as unknown as number }}>
                  {tableDetail.displayName}
                </span>
                <Badge variant={tableDetail.isCustomEntity ? 'accent' : 'default'} size="sm">
                  {tableDetail.isCustomEntity ? 'Custom' : 'System'}
                </Badge>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
                fontSize: 'var(--text-xs)',
              }}>
                <div>
                  <span style={{ color: 'var(--text-tertiary)' }}>Logical Name: </span>
                  <code style={{ color: 'var(--text-secondary)' }}>{tableDetail.logicalName}</code>
                </div>
                <div>
                  <span style={{ color: 'var(--text-tertiary)' }}>Collection Name: </span>
                  <code style={{ color: 'var(--text-secondary)' }}>{tableDetail.logicalCollectionName}</code>
                </div>
                <div>
                  <span style={{ color: 'var(--text-tertiary)' }}>Primary ID Key: </span>
                  <code style={{ color: 'var(--text-secondary)' }}>{tableDetail.primaryIdAttribute}</code>
                </div>
                <div>
                  <span style={{ color: 'var(--text-tertiary)' }}>Primary Name Key: </span>
                  <code style={{ color: 'var(--text-secondary)' }}>{tableDetail.primaryNameAttribute}</code>
                </div>
              </div>
            </div>

            {/* Filters / Search Row */}
            <div style={{
              display: 'flex',
              gap: '10px',
              flexWrap: 'wrap',
              alignItems: 'center',
            }}>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <Input
                  placeholder="Search columns..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  icon={<Search size={13} />}
                />
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  style={{
                    padding: '6px 10px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--text-primary)',
                    fontSize: 'var(--text-xs)',
                    fontFamily: 'var(--font-sans)',
                  }}
                >
                  <option value="all">All Data Types</option>
                  {uniqueTypes.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>

                <select
                  value={requiredFilter}
                  onChange={(e) => setRequiredFilter(e.target.value)}
                  style={{
                    padding: '6px 10px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--text-primary)',
                    fontSize: 'var(--text-xs)',
                    fontFamily: 'var(--font-sans)',
                  }}
                >
                  <option value="all">All Requirements</option>
                  <option value="required">Required</option>
                  <option value="recommended">Recommended</option>
                  <option value="none">Optional</option>
                </select>
              </div>
            </div>

            {/* Column Grid Table */}
            <div style={{
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              overflow: 'hidden',
            }}>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 'var(--text-xs)',
                textAlign: 'left',
              }}>
                <thead>
                  <tr style={{
                    background: 'var(--bg-surface)',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}>
                    <th style={{ padding: '8px 12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Display Column</th>
                    <th style={{ padding: '8px 12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Logical Name</th>
                    <th style={{ padding: '8px 12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Data Type</th>
                    <th style={{ padding: '8px 12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Required</th>
                    <th style={{ padding: '8px 12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Create / Update</th>
                    <th style={{ padding: '8px 12px', color: 'var(--text-secondary)', fontWeight: 600 }}>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAttributes.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                        No columns match your current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredAttributes.map((attr, idx) => {
                      const isRequired = attr.requiredLevel === 'ApplicationRequired' || attr.requiredLevel === 'SystemRequired';
                      const isRecommended = attr.requiredLevel === 'Recommended';

                      return (
                        <tr
                          key={attr.logicalName}
                          style={{
                            borderBottom: idx < filteredAttributes.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                            background: idx % 2 === 1 ? 'var(--bg-inset)' : 'transparent',
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-elevated)'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = idx % 2 === 1 ? 'var(--bg-inset)' : 'transparent'; }}
                        >
                          <td style={{ padding: '8px 12px', fontWeight: 500, color: 'var(--text-primary)' }}>
                            {attr.displayName || '—'}
                          </td>
                          <td style={{ padding: '8px 12px', fontFamily: 'var(--font-mono)', color: 'var(--accent-text)' }}>
                            {attr.logicalName}
                          </td>
                          <td style={{ padding: '8px 12px' }}>
                            <span style={{
                              color: `var(--type-${attr.attributeType.toLowerCase()})`,
                              fontWeight: 500
                            }}>
                              {attr.attributeType}
                            </span>
                            {attr.maxLength !== undefined && attr.maxLength > 0 && (
                              <span style={{ color: 'var(--text-tertiary)', fontSize: 'var(--text-2xs)' }}>
                                ({attr.maxLength})
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '8px 12px' }}>
                            {isRequired ? (
                              <Badge variant="error" size="sm">Required</Badge>
                            ) : isRecommended ? (
                              <Badge variant="warning" size="sm">Recommended</Badge>
                            ) : (
                              <span style={{ color: 'var(--text-tertiary)' }}>Optional</span>
                            )}
                          </td>
                          <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>
                            {attr.isValidForCreate ? 'C' : '—'} / {attr.isValidForUpdate ? 'U' : '—'}
                          </td>
                          <td style={{
                            padding: '8px 12px',
                            color: 'var(--text-tertiary)',
                            maxWidth: '300px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }} title={attr.description || undefined}>
                            {attr.description || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
