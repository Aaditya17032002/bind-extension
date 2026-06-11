import React, { useState, useEffect } from 'react';
import { useMetadataStore } from '@/stores/metadata-store';
import { useRecordStore } from '@/stores/record-store';
import { useSurfaceStore } from '@/stores/surface-store';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { parseCsv, generateCsv, downloadCsvFile } from '@/lib/utils/csv';
import { sendToBackground } from '@/lib/messaging/bridge';
import { decodeError } from '@/lib/errors/error-decoder';
import {
  Upload, Download, FileSpreadsheet, Play, CheckCircle2, AlertTriangle,
  Clock, RefreshCw, Database, Info, FileCode, Check, AlertCircle
} from 'lucide-react';
import type { ApiResult, AttributeMetadata } from '@/lib/api/types';

interface ImportLog {
  row: number;
  success: boolean;
  recordId?: string;
  error?: string;
  payload: Record<string, any>;
}

export function BulkOperations() {
  const { environmentUrl, surface } = useSurfaceStore();
  const { selectedTable, setSelectedTable, selectedCollectionName } = useRecordStore();
  const { tables, tableDetails, loadTableDetail, isLoadingDetail, loadTables, isLoading } = useMetadataStore();

  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvData, setCsvData] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [logs, setLogs] = useState<ImportLog[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);

  const activeTable = selectedTable || '';
  const activeCollection = selectedCollectionName || '';
  const tableDetail = activeTable ? tableDetails[activeTable] : null;

  // Load details if active table changes
  useEffect(() => {
    if (activeTable && !tableDetail && environmentUrl) {
      loadTableDetail(environmentUrl, activeTable);
    }
  }, [activeTable, tableDetail, environmentUrl]);

  const handleTableChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const logicalName = e.target.value;
    if (logicalName) {
      const selected = tables.find(t => t.logicalName === logicalName);
      if (selected) {
        setSelectedTable(selected.logicalName, selected.logicalCollectionName);
        resetState();
      }
    } else {
      setSelectedTable('', '');
      resetState();
    }
  };

  const resetState = () => {
    setCsvFile(null);
    setCsvData(null);
    setLogs([]);
    setValidationErrors([]);
    setProgress(0);
    setIsProcessing(false);
  };

  // Download a CSV template
  const handleDownloadTemplate = () => {
    if (!tableDetail) return;

    // Filter fields valid for create
    const createAttrs = tableDetail.attributes.filter(attr => attr.isValidForCreate);

    // Format headers. If it's a lookup, we include both raw lookup and @odata.bind as alternatives
    const headers: string[] = [];
    const relationships = tableDetail.relationships || [];

    createAttrs.forEach(attr => {
      if (attr.attributeType === 'Lookup' || attr.attributeType === 'Customer' || attr.attributeType === 'Owner') {
        // Find matching navigation property
        const rel = relationships.find(r => r.referencingAttribute.toLowerCase() === attr.logicalName.toLowerCase());
        if (rel) {
          headers.push(`${rel.referencedEntityNavigationPropertyName}@odata.bind`);
        } else {
          headers.push(`${attr.logicalName}@odata.bind`);
        }
      } else {
        headers.push(attr.logicalName);
      }
    });

    const csvContent = generateCsv(headers, []);
    downloadCsvFile(`${tableDetail.logicalName}_import_template.csv`, csvContent);
  };

  // Handle Drag / Drop and File Upload
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processFile(files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processFile(files[0]);
    }
  };

  const processFile = (file: File) => {
    if (!file.name.endsWith('.csv')) {
      setValidationErrors(['Invalid file type. Please upload a .csv file.']);
      return;
    }

    setCsvFile(file);
    setValidationErrors([]);

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (text) {
        try {
          const parsed = parseCsv(text);
          if (parsed.length === 0) {
            setValidationErrors(['The CSV file is empty.']);
            return;
          }
          const headers = parsed[0];
          const rows = parsed.slice(1);

          setCsvData({ headers, rows });
          runPreValidation(headers, rows);
        } catch {
          setValidationErrors(['Failed to parse CSV file. Ensure the structure is valid.']);
        }
      }
    };
    reader.readAsText(file);
  };

  // Pre-validate CSV columns against schema
  const runPreValidation = (headers: string[], rows: string[][]) => {
    if (!tableDetail) return;
    const errors: string[] = [];

    const attributesMap = new Map<string, AttributeMetadata>();
    tableDetail.attributes.forEach(attr => attributesMap.set(attr.logicalName.toLowerCase(), attr));

    const relationships = tableDetail.relationships || [];
    const bindMappings = new Map<string, string>();
    relationships.forEach(r => {
      bindMappings.set(`${r.referencedEntityNavigationPropertyName.toLowerCase()}@odata.bind`, r.referencingAttribute.toLowerCase());
    });

    headers.forEach(header => {
      const headerLower = header.toLowerCase();
      const isBind = headerLower.endsWith('@odata.bind');
      const cleanHeader = isBind ? headerLower.replace('@odata.bind', '') : headerLower;

      // Check if it matches an attribute or relationship bind mapping
      let matchedAttr = attributesMap.get(cleanHeader);
      if (!matchedAttr && isBind) {
        const mappedAttr = bindMappings.get(headerLower);
        if (mappedAttr) {
          matchedAttr = attributesMap.get(mappedAttr);
        }
      }

      if (!matchedAttr) {
        errors.push(`Column '${header}' was not found in table schema and will be ignored.`);
      } else if (!matchedAttr.isValidForCreate) {
        errors.push(`Column '${header}' (${matchedAttr.displayName}) is not valid for record creation.`);
      }
    });

    // Check missing required columns
    tableDetail.attributes.forEach(attr => {
      if (attr.requiredLevel === 'ApplicationRequired' || attr.requiredLevel === 'SystemRequired') {
        const cleanName = attr.logicalName.toLowerCase();
        const hasColumn = headers.some(h => {
          const isBind = h.toLowerCase().endsWith('@odata.bind');
          const cleanHeader = isBind ? h.toLowerCase().replace('@odata.bind', '') : h.toLowerCase();
          
          if (cleanHeader === cleanName) return true;
          // Check bind mappings matching navigation property
          const bindAttr = bindMappings.get(h.toLowerCase());
          return bindAttr === cleanName;
        });

        if (!hasColumn && attr.isValidForCreate) {
          errors.push(`Required column '${attr.displayName}' (${attr.logicalName}) is missing from the CSV.`);
        }
      }
    });

    setValidationErrors(errors);
  };

  // Convert raw row strings to typed payloads
  const mapRowToPayload = (headers: string[], rowValues: string[]): Record<string, any> => {
    if (!tableDetail) return {};
    const payload: Record<string, any> = {};

    const attributesMap = new Map<string, AttributeMetadata>();
    tableDetail.attributes.forEach(attr => attributesMap.set(attr.logicalName.toLowerCase(), attr));

    const relationships = tableDetail.relationships || [];
    const bindMappings = new Map<string, string>();
    relationships.forEach(r => {
      bindMappings.set(`${r.referencedEntityNavigationPropertyName.toLowerCase()}@odata.bind`, r.referencingAttribute.toLowerCase());
    });

    headers.forEach((header, idx) => {
      const value = rowValues[idx];
      if (value === undefined || value === '') return; // Skip empty cells

      const headerLower = header.toLowerCase();
      const isBind = headerLower.endsWith('@odata.bind');
      const cleanHeader = isBind ? headerLower.replace('@odata.bind', '') : headerLower;

      // Find attribute definition
      let attr = attributesMap.get(cleanHeader);
      if (!attr && isBind) {
        const mappedAttr = bindMappings.get(headerLower);
        if (mappedAttr) attr = attributesMap.get(mappedAttr);
      }

      if (!attr) {
        // Pass-through unrecognized columns
        payload[header] = value;
        return;
      }

      if (isBind) {
        payload[header] = value;
        return;
      }

      const type = attr.attributeType.toLowerCase();
      if (type === 'boolean') {
        const valLower = value.toLowerCase();
        payload[attr.logicalName] = valLower === 'true' || valLower === '1' || valLower === 'yes' || valLower === 'y';
      } else if (type === 'integer' || type === 'bigint') {
        const num = parseInt(value, 10);
        payload[attr.logicalName] = isNaN(num) ? value : num;
      } else if (type === 'decimal' || type === 'double' || type === 'money') {
        const num = parseFloat(value);
        payload[attr.logicalName] = isNaN(num) ? value : num;
      } else {
        payload[attr.logicalName] = value;
      }
    });

    return payload;
  };

  // Execute Bulk Upload
  const handleBulkUpload = async () => {
    if (!csvData || !tableDetail || !environmentUrl || surface === 'unknown') return;

    setIsProcessing(true);
    setProgress(0);
    setLogs([]);

    const headers = csvData.headers;
    const rows = csvData.rows;
    const total = rows.length;
    const batchLogs: ImportLog[] = [];

    // Import sequential batches (concurrency of 3 requests at a time)
    const concurrency = 3;
    for (let i = 0; i < total; i += concurrency) {
      const batchSlice = rows.slice(i, i + concurrency);
      
      const promises = batchSlice.map(async (rowValues, batchIdx) => {
        const rowIndex = i + batchIdx + 1; // 1-indexed row number in CSV (excluding header)
        const payload = mapRowToPayload(headers, rowValues);

        try {
          const response = await sendToBackground<ApiResult>({
            type: 'CREATE_RECORD',
            payload: {
              environmentUrl,
              surface,
              tableName: activeTable,
              collectionName: activeCollection,
              data: payload,
            },
          });

          if (response.success && response.data) {
            const apiResult = response.data as ApiResult;
            if (apiResult.success && apiResult.data) {
              const resData = apiResult.data as Record<string, any>;
              const recordId = resData[tableDetail.primaryIdAttribute] || 'Success';

              return {
                row: rowIndex,
                success: true,
                recordId,
                payload,
              };
            } else {
              const errDetails = apiResult.error
                ? decodeError(apiResult.error.raw ?? apiResult.error, apiResult.response?.status)
                : null;
              
              return {
                row: rowIndex,
                success: false,
                error: apiResult.error?.message || errDetails?.raw?.message || 'Create operation rejected',
                payload,
              };
            }
          } else {
            return {
              row: rowIndex,
              success: false,
              error: response.error ?? 'Background channel error',
              payload,
            };
          }
        } catch (error: any) {
          return {
            row: rowIndex,
            success: false,
            error: error?.message || 'Network exception',
            payload,
          };
        }
      });

      const results = await Promise.all(promises);
      batchLogs.push(...results);
      setLogs([...batchLogs]);
      setProgress(Math.min(100, Math.round(((i + batchSlice.length) / total) * 100)));
    }

    setIsProcessing(false);
  };

  const successCount = logs.filter(l => l.success).length;
  const failureCount = logs.filter(l => !l.success).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-base)' }} className="animate-fade-in">
      {/* Selector Bar */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '240px' }}>
          <Upload size={16} style={{ color: 'var(--accent)' }} />
          <span style={{ fontWeight: 'var(--weight-semibold)' as unknown as number, fontSize: 'var(--text-sm)' }}>
            Target Table:
          </span>
          <select
            value={activeTable}
            onChange={handleTableChange}
            disabled={isProcessing}
            style={{
              flex: 1,
              padding: '5px 8px',
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-sans)',
              fontSize: 'var(--text-sm)',
              outline: 'none',
              maxWidth: '300px',
            }}
          >
            <option value="">-- Select a Table --</option>
            {tables.map(t => (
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
            disabled={isProcessing}
            icon={<RefreshCw size={12} />}
          />
        </div>

        {tableDetail && (
          <Button
            variant="ghost"
            onClick={handleDownloadTemplate}
            disabled={isProcessing}
            icon={<Download size={13} />}
          >
            Download CSV Template
          </Button>
        )}
      </div>

      {/* Main Panel Content */}
      <div style={{ flex: 1, overflow: 'auto', padding: '20px' }}>
        {isLoadingDetail ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', animation: 'pulse-subtle 1.5s infinite' }}>
            <div style={{ height: '100px', background: 'var(--bg-surface)', borderRadius: '8px' }} />
          </div>
        ) : !activeTable ? (
          <EmptyState
            icon={<Upload size={36} />}
            title="Bulk CSV Importer"
            description="Select a table from the top menu to download an import template, parse custom CSV entries, and batch create records directly in Dataverse."
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Template Guidelines Help box */}
            <div style={{
              padding: '12px 14px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              fontSize: 'var(--text-sm)',
              lineHeight: 'var(--leading-relaxed)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--accent-text)', fontWeight: 600 }}>
                <Info size={14} />
                <span>Lookup / Relationship CSV Importing Guidelines</span>
              </div>
              <ul style={{ margin: '4px 0 0 16px', padding: 0, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <li>Include lookups using relationship binding columns named like: <code>parentcustomerid_account@odata.bind</code>.</li>
                <li>Lookup values in the cells should map to target record references in OData syntax, e.g. <code>/accounts(GUID)</code>.</li>
                <li>Boolean columns accept <code>true</code>, <code>false</code>, <code>1</code>, <code>0</code>, <code>yes</code>, or <code>no</code>.</li>
              </ul>
            </div>

            {/* Upload Drag zone */}
            {!csvData && !isProcessing && (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                style={{
                  border: '2px dashed',
                  borderColor: dragOver ? 'var(--accent)' : 'var(--border-strong)',
                  borderRadius: 'var(--radius-xl)',
                  padding: '40px 20px',
                  textAlign: 'center',
                  background: dragOver ? 'var(--accent-muted)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                  transition: 'all var(--duration-normal) var(--easing-default)',
                  position: 'relative',
                }}
              >
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleFileChange}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    opacity: 0,
                    cursor: 'pointer',
                  }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                  <FileSpreadsheet size={36} style={{ color: dragOver ? 'var(--accent-text)' : 'var(--text-tertiary)' }} />
                  <div>
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Click to upload</span> or drag and drop
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                    Only .csv files supported.
                  </div>
                </div>
              </div>
            )}

            {/* Validation logs & errors */}
            {validationErrors.length > 0 && (
              <div style={{
                padding: '12px 14px',
                background: 'var(--warning-muted)',
                border: '1px solid var(--warning)',
                borderRadius: 'var(--radius-lg)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--warning-text)', fontWeight: 600 }}>
                  <AlertCircle size={14} />
                  <span>Validation Warning ({validationErrors.length})</span>
                </div>
                <ul style={{ margin: '4px 0 0 16px', padding: 0, fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                  {validationErrors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}

            {/* CSV Data Preview & Run panel */}
            {csvData && !isProcessing && logs.length === 0 && (
              <div style={{
                padding: '16px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-lg)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>CSV File Parsed: </span>
                    <span style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-xs)' }}>
                      {csvFile?.name} ({csvData.rows.length} rows loaded)
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <Button variant="ghost" size="sm" onClick={resetState}>Change File</Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleBulkUpload}
                      icon={<Play size={13} />}
                      disabled={validationErrors.some(err => err.includes('Required column') || err.includes('Invalid file'))}
                    >
                      Start Import
                    </Button>
                  </div>
                </div>

                {/* Preview columns and rows */}
                <div style={{ overflowX: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-xs)', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-inset)', borderBottom: '1px solid var(--border-subtle)' }}>
                        <th style={{ padding: '6px 10px', color: 'var(--text-secondary)', fontWeight: 600 }}>Row</th>
                        {csvData.headers.map(h => (
                          <th key={h} style={{ padding: '6px 10px', color: 'var(--text-secondary)', fontWeight: 600 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {csvData.rows.slice(0, 5).map((row, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '6px 10px', color: 'var(--text-tertiary)' }}>{idx + 1}</td>
                          {row.map((val, colIdx) => (
                            <td key={colIdx} style={{ padding: '6px 10px', color: 'var(--text-primary)' }}>{val || '—'}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {csvData.rows.length > 5 && (
                    <div style={{ padding: '6px 10px', background: 'var(--bg-inset)', color: 'var(--text-tertiary)', textAlign: 'center', fontSize: 'var(--text-2xs)' }}>
                      Showing first 5 rows of {csvData.rows.length} total rows.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Run Progress bar */}
            {isProcessing && (
              <div style={{
                padding: '16px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-lg)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                  <span>Uploading records to Dataverse...</span>
                  <span>{progress}%</span>
                </div>
                <div style={{ width: '100%', height: '8px', background: 'var(--bg-inset)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${progress}%`, height: '100%', background: 'var(--accent)', transition: 'width 0.3s ease-out' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-2xs)', color: 'var(--text-tertiary)' }}>
                  <span>Processing concurrency = 3</span>
                  <span>{logs.length} of {csvData?.rows.length} rows processed</span>
                </div>
              </div>
            )}

            {/* Operation logs reporting */}
            {logs.length > 0 && (
              <div style={{
                padding: '16px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-lg)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: '10px', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                    <span style={{ color: 'var(--success-text)' }}>Success: {successCount}</span>
                    <span style={{ color: 'var(--error-text)' }}>Failed: {failureCount}</span>
                  </div>
                  {!isProcessing && (
                    <Button variant="ghost" size="sm" onClick={resetState}>Close Log</Button>
                  )}
                </div>

                <div style={{ maxHeight: '250px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-xs)', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-inset)', borderBottom: '1px solid var(--border-subtle)' }}>
                        <th style={{ padding: '6px 10px', color: 'var(--text-secondary)', width: '60px' }}>Row</th>
                        <th style={{ padding: '6px 10px', color: 'var(--text-secondary)', width: '80px' }}>Status</th>
                        <th style={{ padding: '6px 10px', color: 'var(--text-secondary)' }}>Result / Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.map((log) => (
                        <tr key={log.row} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '6px 10px', color: 'var(--text-tertiary)' }}>{log.row}</td>
                          <td style={{ padding: '6px 10px' }}>
                            <Badge variant={log.success ? 'success' : 'error'} size="sm">
                              {log.success ? 'Success' : 'Failed'}
                            </Badge>
                          </td>
                          <td style={{ padding: '6px 10px', color: log.success ? 'var(--text-secondary)' : 'var(--error-text)' }}>
                            {log.success ? `Created GUID: ${log.recordId}` : log.error}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
