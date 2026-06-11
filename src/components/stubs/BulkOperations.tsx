import React, { useState, useEffect, useRef } from 'react';
import { useMetadataStore } from '@/stores/metadata-store';
import { useRecordStore } from '@/stores/record-store';
import { useSurfaceStore } from '@/stores/surface-store';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { parseCsv, generateCsv, downloadCsvFile } from '@/lib/utils/csv';
import { generateExcelTemplate, parseExcelOrCsvFile } from '@/lib/utils/excel';
import {
  buildBulkApiPayload,
  collectUniqueLookupInputs,
  parseBulkImportRow,
  preResolveLookupCache,
  resolveLookupBindings,
  unwrapSearchRecordResults,
  type ResolvedLookupBinding,
} from '@/lib/utils/bulk-import';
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
  const {
    tables,
    tableDetails,
    loadTableDetail,
    isLoadingDetail,
    loadTables,
    isLoading,
    error,
    selectedSolution,
    selectedSolutionTableIds,
  } = useMetadataStore();

  const lookupResolutionCache = React.useRef(new Map<string, ResolvedLookupBinding | null>());
  const lookupSearchInflight = useRef(new Map<string, Promise<Record<string, unknown>[]>>());

  const visibleTables = React.useMemo(() => {
    if (selectedSolution !== 'all' && selectedSolutionTableIds) {
      return tables.filter(t => selectedSolutionTableIds.has(t.metadataId));
    }
    return tables;
  }, [tables, selectedSolution, selectedSolutionTableIds]);

  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvData, setCsvData] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [logs, setLogs] = useState<ImportLog[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [operationMode, setOperationMode] = useState<'insert' | 'upsert'>('insert');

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
    lookupResolutionCache.current.clear();
  };

  const getTemplateData = () => {
    if (!tableDetail) return null;

    const relationships = tableDetail.relationships || [];
    const lookups = tableDetail.lookups || [];

    // 1. Collect candidate attributes (primary ID key, plus columns valid for create or update)
    const primaryKeyName = tableDetail.primaryIdAttribute.toLowerCase();
    const candidates = tableDetail.attributes.filter(attr =>
      attr.logicalName.toLowerCase() === primaryKeyName ||
      attr.isValidForCreate ||
      attr.isValidForUpdate
    );

    // 2. Sort candidates: primary key first, then required, then recommended, then optional
    const sortedAttrs = [...candidates].sort((a, b) => {
      const aName = a.logicalName.toLowerCase();
      const bName = b.logicalName.toLowerCase();
      if (aName === primaryKeyName) return -1;
      if (bName === primaryKeyName) return 1;

      const aReq = a.requiredLevel === 'ApplicationRequired' || a.requiredLevel === 'SystemRequired' ? 2 : a.requiredLevel === 'Recommended' ? 1 : 0;
      const bReq = b.requiredLevel === 'ApplicationRequired' || b.requiredLevel === 'SystemRequired' ? 2 : b.requiredLevel === 'Recommended' ? 1 : 0;
      if (aReq !== bReq) return bReq - aReq;

      return a.logicalName.localeCompare(b.logicalName);
    });

    const headers: string[] = [];
    const typeMetadataRow: string[] = [];
    const descMetadataRow: string[] = [];

    sortedAttrs.forEach(attr => {
      const isPrimaryKey = attr.logicalName.toLowerCase() === primaryKeyName;
      const isRequired = attr.requiredLevel === 'ApplicationRequired' || attr.requiredLevel === 'SystemRequired';
      const requiredStr = isRequired ? 'Yes' : 'No';

      // Header Name — lookups use logical name so users can enter display names or GUIDs
      const headerName = attr.logicalName;
      headers.push(headerName);

      // Type Metadata
      let typeStr = `Type: ${attr.attributeType}`;
      if (isPrimaryKey) {
        typeStr = `Type: Primary Key (GUID)`;
      } else if (attr.attributeType === 'Lookup' || attr.attributeType === 'Customer' || attr.attributeType === 'Owner') {
        const lMeta = lookups.find(l => l.logicalName.toLowerCase() === attr.logicalName.toLowerCase());
        const targets = lMeta?.targets || [];
        typeStr = `Type: Lookup to: ${targets.join('/')} | Enter display name or GUID`;
      } else if (attr.attributeType === 'String' || attr.attributeType === 'Memo') {
        typeStr = `Type: String (Max: ${attr.maxLength !== undefined && attr.maxLength > 0 ? attr.maxLength : 'None'})`;
      } else if (attr.attributeType === 'Integer' || attr.attributeType === 'BigInt' || attr.attributeType === 'Double' || attr.attributeType === 'Decimal' || attr.attributeType === 'Money') {
        typeStr = `Type: Number (${attr.attributeType})`;
      } else if (attr.attributeType === 'Boolean') {
        typeStr = `Type: Boolean (true/false)`;
      } else if (attr.attributeType === 'Picklist' || attr.attributeType === 'State' || attr.attributeType === 'Status') {
        typeStr = `Type: Choice (${attr.attributeType})`;
      }
      typeMetadataRow.push(`${typeStr} | Required: ${requiredStr}`);

      // Description Metadata
      descMetadataRow.push(`Display: ${attr.displayName || '—'} | Description: ${attr.description || 'None'}`);
    });

    return { headers, metadataRows: [typeMetadataRow, descMetadataRow] };
  };

  const handleDownloadCsvTemplate = () => {
    const data = getTemplateData();
    if (!data) return;
    const csvContent = generateCsv(data.headers, data.metadataRows);
    downloadCsvFile(`${tableDetail!.logicalName}_import_template.csv`, csvContent);
  };

  const handleDownloadExcelTemplate = () => {
    const data = getTemplateData();
    if (!data) return;
    generateExcelTemplate(
      `${tableDetail!.logicalName}_import_template.xlsx`,
      'Template',
      data.headers,
      data.metadataRows
    );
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

  const processFile = async (file: File) => {
    const nameLower = file.name.toLowerCase();
    if (!nameLower.endsWith('.csv') && !nameLower.endsWith('.xlsx') && !nameLower.endsWith('.xls')) {
      setValidationErrors(['Invalid file type. Please upload a .csv or .xlsx Excel file.']);
      return;
    }

    setCsvFile(file);
    setValidationErrors([]);
    setIsProcessing(true);

    try {
      const parsed = await parseExcelOrCsvFile(file);
      setIsProcessing(false);

      if (parsed.length === 0) {
        setValidationErrors(['The uploaded file is empty.']);
        return;
      }

      const headers = parsed[0];
      
      // Filter out metadata instructions rows dynamically
      const dataRows = parsed.slice(1).filter((row, idx) => {
        // Only check the first two rows directly below header (index 0 and 1 of slice)
        if (idx === 0 || idx === 1) {
          const firstCell = row[0];
          if (typeof firstCell === 'string' && (firstCell.trim().startsWith('Type:') || firstCell.trim().startsWith('Display:'))) {
            return false; // Skip metadata instructions row
          }
        }
        return true;
      });

      if (dataRows.length === 0) {
        setValidationErrors(['The uploaded file contains headers and instructions, but no data rows.']);
        return;
      }

      setCsvData({ headers, rows: dataRows });
      runPreValidation(headers, dataRows);
    } catch (err: any) {
      setIsProcessing(false);
      setValidationErrors([`Failed to parse file: ${err?.message || err}`]);
    }
  };

  // Pre-validate columns against schema
  const runPreValidation = (headers: string[], rows: string[][]) => {
    if (!tableDetail) return;
    const errors: string[] = [];

    const attributesMap = new Map<string, AttributeMetadata>();
    tableDetail.attributes.forEach(attr => attributesMap.set(attr.logicalName.toLowerCase(), attr));

    const relationships = tableDetail.relationships || [];
    const bindMappings = new Map<string, string>();
    relationships.forEach(r => {
      bindMappings.set(`${r.referencingEntityNavigationPropertyName.toLowerCase()}@odata.bind`, r.referencingAttribute.toLowerCase());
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
      } else if (matchedAttr.logicalName.toLowerCase() === tableDetail.primaryIdAttribute.toLowerCase()) {
        // Primary key is valid for upsert/update
      } else if (!matchedAttr.isValidForCreate && !matchedAttr.isValidForUpdate) {
        errors.push(`Column '${header}' (${matchedAttr.displayName}) is not valid for record creation or updates.`);
      }
    });

    // Check missing required columns
    tableDetail.attributes.forEach(attr => {
      if (attr.requiredLevel === 'ApplicationRequired' || attr.requiredLevel === 'SystemRequired') {
        const cleanName = attr.logicalName.toLowerCase();
        if (cleanName === tableDetail.primaryIdAttribute.toLowerCase()) return; // PK is auto-generated on insert
        // Owner is skipped on import (defaults to the logged-in user), so its
        // owner/owneridtype columns are not required in the template.
        if (attr.attributeType === 'Owner' || attr.attributeType === 'EntityName') return;

        const hasColumn = headers.some(h => {
          const isBind = h.toLowerCase().endsWith('@odata.bind');
          const cleanHeader = isBind ? h.toLowerCase().replace('@odata.bind', '') : h.toLowerCase();
          
          if (cleanHeader === cleanName) return true;
          // Check bind mappings matching navigation property
          const bindAttr = bindMappings.get(h.toLowerCase());
          return bindAttr === cleanName;
        });

        if (!hasColumn && attr.isValidForCreate) {
          errors.push(`Required column '${attr.displayName}' (${attr.logicalName}) is missing from the template.`);
        }
      }
    });

    setValidationErrors(errors);
  };

  const searchLookupRecords = async (
    collectionName: string,
    searchField: string,
    searchTerm: string
  ): Promise<Record<string, unknown>[]> => {
    if (!environmentUrl) return [];

    const cacheKey = `${collectionName}::${searchField}::${searchTerm.trim().toLowerCase()}`;
    const pending = lookupSearchInflight.current.get(cacheKey);
    if (pending) return pending;

    const runSearch = async (): Promise<Record<string, unknown>[]> => {
      const response = await sendToBackground<unknown>({
        type: 'SEARCH_RECORDS',
        payload: {
          environmentUrl,
          collectionName,
          searchField,
          searchTerm,
          top: 10,
        },
      });

      if (!response.success) return [];
      return unwrapSearchRecordResults(response.data);
    };

    const promise = runSearch().finally(() => {
      lookupSearchInflight.current.delete(cacheKey);
    });
    lookupSearchInflight.current.set(cacheKey, promise);
    return promise;
  };

  // Execute Bulk Upload
  const handleBulkUpload = async () => {
    if (!csvData || !tableDetail || !environmentUrl || surface === 'unknown') return;

    if (tables.length === 0) {
      await loadTables(environmentUrl);
    }
    const lookupTables = useMetadataStore.getState().tables;

    setIsProcessing(true);
    setProgress(0);
    setLogs([]);

    const headers = csvData.headers;
    const rows = csvData.rows;
    const total = rows.length;
    const batchLogs: ImportLog[] = [];

    try {
      const uniqueLookups = collectUniqueLookupInputs(headers, rows, tableDetail, operationMode);
      if (uniqueLookups.length > 0) {
        setProgress(1);
        await preResolveLookupCache(
          uniqueLookups,
          tableDetail,
          lookupTables,
          searchLookupRecords,
          lookupResolutionCache.current
        );
      }

      const concurrency = 3;
      let processed = 0;

      for (let i = 0; i < total; i += concurrency) {
        const batchSlice = rows.slice(i, i + concurrency);

        const promises = batchSlice.map(async (rowValues, batchIdx) => {
          const rowIndex = i + batchIdx + 1;
          const parsedRow = parseBulkImportRow(headers, rowValues, tableDetail, operationMode);
          const isUpdate = operationMode === 'upsert' && !!parsedRow.recordId;

          const { bindings, errors: lookupErrors } = await resolveLookupBindings(
            parsedRow.lookupInputs,
            tableDetail,
            lookupTables,
            searchLookupRecords,
            lookupResolutionCache.current
          );

          if (lookupErrors.length > 0) {
            return {
              row: rowIndex,
              success: false,
              error: lookupErrors.join('; '),
              payload: { fields: parsedRow.fields, lookups: parsedRow.lookupInputs },
            };
          }

          const apiPayload = buildBulkApiPayload(
            parsedRow.fields,
            bindings,
            tableDetail.attributes,
            isUpdate
          );

          try {
            let response;
            if (isUpdate && parsedRow.recordId) {
              response = await sendToBackground<ApiResult>({
                type: 'UPDATE_RECORD',
                payload: {
                  environmentUrl,
                  surface,
                  tableName: activeTable,
                  collectionName: activeCollection,
                  recordId: parsedRow.recordId,
                  data: apiPayload,
                },
              });
            } else {
              response = await sendToBackground<ApiResult>({
                type: 'CREATE_RECORD',
                payload: {
                  environmentUrl,
                  surface,
                  tableName: activeTable,
                  collectionName: activeCollection,
                  data: apiPayload,
                },
              });
            }

            if (response.success && response.data) {
              const apiResult = response.data as ApiResult;
              if (apiResult.success) {
                const resData = apiResult.data as Record<string, any> | undefined;
                const resultId = isUpdate
                  ? parsedRow.recordId
                  : (resData?.[tableDetail.primaryIdAttribute] || resData?.id || 'Success');

                return {
                  row: rowIndex,
                  success: true,
                  recordId: resultId,
                  payload: apiPayload,
                };
              }

              const errDetails = apiResult.error
                ? decodeError(apiResult.error.raw ?? apiResult.error, apiResult.response?.status)
                : null;

              return {
                row: rowIndex,
                success: false,
                error: apiResult.error?.message || errDetails?.raw?.message || `${isUpdate ? 'Update' : 'Create'} operation rejected`,
                payload: apiPayload,
              };
            }

            return {
              row: rowIndex,
              success: false,
              error: response.error ?? 'Background channel error',
              payload: apiPayload,
            };
          } catch (error: any) {
            return {
              row: rowIndex,
              success: false,
              error: error?.message || 'Network exception',
              payload: apiPayload,
            };
          }
        });

        const settled = await Promise.allSettled(promises);
        for (let j = 0; j < settled.length; j++) {
          const outcome = settled[j];
          const rowIndex = i + j + 1;
          if (outcome.status === 'fulfilled') {
            batchLogs.push(outcome.value);
          } else {
            batchLogs.push({
              row: rowIndex,
              success: false,
              error: outcome.reason?.message ?? String(outcome.reason),
              payload: {},
            });
          }
          processed++;
          setProgress(Math.min(100, Math.round((processed / total) * 100)));
        }

        setLogs([...batchLogs]);
      }
    } catch (error: any) {
      batchLogs.push({
        row: 0,
        success: false,
        error: error?.message ?? 'Bulk upload failed unexpectedly',
        payload: {},
      });
      setLogs([...batchLogs]);
    } finally {
      setIsProcessing(false);
    }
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
            aria-label="Target table"
            title="Target table"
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
            disabled={isProcessing}
            icon={<RefreshCw size={12} />}
          />
        </div>

        {tableDetail && (
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button
              variant="ghost"
              onClick={handleDownloadCsvTemplate}
              disabled={isProcessing}
              icon={<Download size={13} />}
            >
              CSV Template
            </Button>
            <Button
              variant="ghost"
              onClick={handleDownloadExcelTemplate}
              disabled={isProcessing}
              icon={<FileSpreadsheet size={13} />}
            >
              Excel Template (.xlsx)
            </Button>
          </div>
        )}
      </div>

      {/* Main Panel Content */}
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', animation: 'pulse-subtle 1.5s infinite' }}>
            <div style={{ height: '100px', background: 'var(--bg-surface)', borderRadius: '8px' }} />
          </div>
        ) : !activeTable ? (
          <EmptyState
            icon={<Upload size={36} />}
            title="Bulk CSV / Excel Importer"
            description="Select a table from the top menu to download an import template, parse custom CSV/Excel entries, and batch insert/upsert records directly in Dataverse."
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Operation Mode Control Panel */}
            <div style={{
              padding: '12px 14px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}>
              <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Operation Mode
              </span>
              <select
                aria-label="Operation mode"
                title="Operation mode"
                value={operationMode}
                onChange={(e) => setOperationMode(e.target.value as 'insert' | 'upsert')}
                disabled={isProcessing}
                style={{
                  padding: '6px 10px',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--text-primary)',
                  fontSize: 'var(--text-xs)',
                  fontFamily: 'var(--font-sans)',
                  maxWidth: '280px',
                  outline: 'none',
                }}
              >
                <option value="insert">Insert Only (Create new records)</option>
                <option value="upsert">Insert or Upsert (Update if primary key GUID matches)</option>
              </select>
            </div>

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
                <span>Lookup / Relationship / ID Importing Guidelines</span>
              </div>
              <ul style={{ margin: '4px 0 0 16px', padding: 0, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <li>Leave the primary key column empty when inserting new records. System fields (created/modified, version, empty GUIDs) are automatically excluded.</li>
                <li>Lookup columns use the field logical name (e.g. <code>ownerid</code>). Enter a display name, GUID, or OData bind path — the importer resolves names via API search.</li>
                <li>Empty lookup cells are skipped entirely (no <code>@odata.bind</code> sent), which avoids OData binding errors.</li>
                <li>Legacy <code>navigationproperty@odata.bind</code> columns are still supported.</li>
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
                  aria-label="Upload CSV or Excel file"
                  title="Upload CSV or Excel file"
                  accept=".csv,.xlsx,.xls"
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
                    CSV (.csv) and Excel (.xlsx, .xls) files supported.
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
                    <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>File Parsed: </span>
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
