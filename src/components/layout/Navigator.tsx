import React, { useState, useMemo } from 'react';
import { useMetadataStore } from '@/stores/metadata-store';
import { useRecordStore } from '@/stores/record-store';
import { useRequestStore } from '@/stores/request-store';
import { Input } from '@/components/ui/Input';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Search, Table2, Clock, Database } from 'lucide-react';

export function Navigator() {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSection, setActiveSection] = useState<'tables' | 'history'>('tables');
  const { tables, isLoading } = useMetadataStore();
  const { setSelectedTable, setActiveTab, selectedTable } = useRecordStore();
  const { history } = useRequestStore();

  const filteredTables = useMemo(() => {
    if (!searchTerm) return tables;
    const lower = searchTerm.toLowerCase();
    return tables.filter(t =>
      t.displayName.toLowerCase().includes(lower) ||
      t.logicalName.toLowerCase().includes(lower)
    );
  }, [tables, searchTerm]);

  const customTables = filteredTables.filter(t => t.isCustomEntity);
  const systemTables = filteredTables.filter(t => !t.isCustomEntity);

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      background: 'var(--bg-surface)',
      borderRight: '1px solid var(--border-subtle)',
    }}>
      {/* Section Tabs */}
      <div style={{
        display: 'flex',
        borderBottom: '1px solid var(--border-subtle)',
        padding: '0 4px',
      }}>
        <button
          onClick={() => setActiveSection('tables')}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            padding: '6px 0',
            background: 'none',
            border: 'none',
            borderBottom: activeSection === 'tables' ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeSection === 'tables' ? 'var(--text-primary)' : 'var(--text-tertiary)',
            cursor: 'pointer',
            fontSize: 'var(--text-xs)',
            fontFamily: 'var(--font-sans)',
            fontWeight: 'var(--weight-medium)' as unknown as number,
          }}
        >
          <Table2 size={12} /> Tables
        </button>
        <button
          onClick={() => setActiveSection('history')}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            padding: '6px 0',
            background: 'none',
            border: 'none',
            borderBottom: activeSection === 'history' ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeSection === 'history' ? 'var(--text-primary)' : 'var(--text-tertiary)',
            cursor: 'pointer',
            fontSize: 'var(--text-xs)',
            fontFamily: 'var(--font-sans)',
            fontWeight: 'var(--weight-medium)' as unknown as number,
          }}
        >
          <Clock size={12} /> History
          {history.length > 0 && (
            <span style={{
              padding: '0 4px',
              fontSize: 'var(--text-2xs)',
              background: 'var(--bg-elevated)',
              borderRadius: 'var(--radius-full)',
              color: 'var(--text-tertiary)',
            }}>
              {history.length}
            </span>
          )}
        </button>
      </div>

      {activeSection === 'tables' && (
        <>
          {/* Search */}
          <div style={{ padding: '8px' }}>
            <Input
              placeholder="Search tables..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              icon={<Search size={12} />}
            />
          </div>

          {/* Table List */}
          <div style={{ flex: 1, overflow: 'auto', padding: '0 4px' }}>
            {isLoading ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 'var(--text-xs)' }}>
                Loading tables...
              </div>
            ) : tables.length === 0 ? (
              <EmptyState
                icon={<Database size={32} />}
                title="No tables loaded"
                description="Connect to a Dataverse environment to browse tables."
              />
            ) : filteredTables.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 'var(--text-xs)' }}>
                No tables match "{searchTerm}"
              </div>
            ) : (
              <>
                {customTables.length > 0 && (
                  <TableGroup
                    label="Custom"
                    tables={customTables}
                    selectedTable={selectedTable}
                    onSelect={(t) => { setSelectedTable(t.logicalName, t.logicalCollectionName); setActiveTab('read'); }}
                  />
                )}
                {systemTables.length > 0 && (
                  <TableGroup
                    label="System"
                    tables={systemTables}
                    selectedTable={selectedTable}
                    onSelect={(t) => { setSelectedTable(t.logicalName, t.logicalCollectionName); setActiveTab('read'); }}
                  />
                )}
              </>
            )}
          </div>
        </>
      )}

      {activeSection === 'history' && (
        <div style={{ flex: 1, overflow: 'auto', padding: '4px' }}>
          {history.length === 0 ? (
            <EmptyState
              icon={<Clock size={32} />}
              title="No requests yet"
              description="Requests you make will appear here."
            />
          ) : (
            history.slice(0, 50).map(entry => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 8px',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  fontSize: 'var(--text-xs)',
                  transition: 'background var(--duration-fast)',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-elevated)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
              >
                <span style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 'var(--text-2xs)',
                  fontWeight: 'var(--weight-medium)' as unknown as number,
                  color: entry.result.success ? 'var(--success-text)' : 'var(--error-text)',
                  minWidth: '36px',
                }}>
                  {entry.method}
                </span>
                {entry.status && <StatusBadge status={entry.status} />}
                <span style={{
                  color: 'var(--text-secondary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flex: 1,
                }}>
                  {entry.tableName || 'request'}
                </span>
                {entry.timing && (
                  <span style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-2xs)' }}>
                    {entry.timing}ms
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function TableGroup({
  label,
  tables,
  selectedTable,
  onSelect,
}: {
  label: string;
  tables: { logicalName: string; displayName: string; logicalCollectionName: string; isActivity: boolean }[];
  selectedTable: string | null;
  onSelect: (t: { logicalName: string; logicalCollectionName: string }) => void;
}) {
  return (
    <div style={{ marginBottom: '4px' }}>
      <div style={{
        padding: '4px 8px',
        fontSize: 'var(--text-2xs)',
        color: 'var(--text-tertiary)',
        fontWeight: 'var(--weight-semibold)' as unknown as number,
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
      }}>
        {label} ({tables.length})
      </div>
      {tables.map(t => (
        <button
          key={t.logicalName}
          onClick={() => onSelect(t)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            width: '100%',
            padding: '4px 8px',
            background: selectedTable === t.logicalName ? 'var(--accent-muted)' : 'transparent',
            border: 'none',
            borderRadius: 'var(--radius-sm)',
            cursor: 'pointer',
            textAlign: 'left',
            fontSize: 'var(--text-xs)',
            fontFamily: 'var(--font-sans)',
            color: selectedTable === t.logicalName ? 'var(--accent-text)' : 'var(--text-secondary)',
            transition: 'all var(--duration-fast)',
          }}
          onMouseEnter={(e) => {
            if (selectedTable !== t.logicalName) {
              e.currentTarget.style.background = 'var(--bg-elevated)';
            }
          }}
          onMouseLeave={(e) => {
            if (selectedTable !== t.logicalName) {
              e.currentTarget.style.background = 'transparent';
            }
          }}
        >
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {t.displayName}
          </span>
          <span style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--text-2xs)',
            color: 'var(--text-tertiary)',
          }}>
            {t.logicalName}
          </span>
        </button>
      ))}
    </div>
  );
}
