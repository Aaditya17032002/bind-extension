import React from 'react';

interface ResponseTableProps {
  jsonString: string;
}

export function ResponseTable({ jsonString }: ResponseTableProps) {
  let data: any;
  try {
    data = JSON.parse(jsonString);
  } catch {
    return (
      <div style={{ padding: '8px', color: 'var(--text-secondary)', fontSize: 'var(--text-xs)' }}>
        Unable to parse response as JSON.
      </div>
    );
  }

  // Determine if it is a list or a single object
  let isList = Array.isArray(data);
  let listItems: any[] = [];

  if (!isList && data && typeof data === 'object' && Array.isArray(data.value)) {
    isList = true;
    listItems = data.value;
  } else if (isList) {
    listItems = data;
  }

  if (isList) {
    // Render list/grid table
    if (listItems.length === 0) {
      return (
        <div style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 'var(--text-xs)' }}>
          Empty collection returned.
        </div>
      );
    }

    // Extract all unique keys from first few items to construct columns
    const maxItemsToScan = Math.min(listItems.length, 5);
    const keysSet = new Set<string>();
    for (let i = 0; i < maxItemsToScan; i++) {
      const item = listItems[i];
      if (item && typeof item === 'object') {
        Object.keys(item).forEach(k => {
          // Skip OData metadata annotations in headers to keep it clean
          if (!k.includes('@')) {
            keysSet.add(k);
          }
        });
      }
    }
    const columns = Array.from(keysSet);

    return (
      <div style={{
        overflowX: 'auto',
        maxHeight: '350px',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-lg)',
      }}>
        <table style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: 'var(--text-xs)',
          fontFamily: 'var(--font-sans)',
          textAlign: 'left',
        }}>
          <thead>
            <tr style={{
              background: 'var(--bg-elevated)',
              borderBottom: '1px solid var(--border-subtle)',
            }}>
              {columns.map(col => (
                <th key={col} style={{
                  padding: '6px 10px',
                  fontWeight: 'var(--weight-semibold)' as unknown as number,
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                }}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {listItems.map((item, idx) => (
              <tr key={idx} style={{
                borderBottom: idx < listItems.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                background: idx % 2 === 1 ? 'var(--bg-inset)' : 'transparent',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-elevated)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = idx % 2 === 1 ? 'var(--bg-inset)' : 'transparent'; }}
              >
                {columns.map(col => {
                  const val = item[col];
                  return (
                    <td key={col} style={{
                      padding: '6px 10px',
                      color: 'var(--text-primary)',
                      fontFamily: typeof val === 'string' && val.length > 20 ? 'var(--font-sans)' : 'var(--font-mono)',
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                      overflow: 'hidden',
                      maxWidth: '200px',
                    }}
                    title={typeof val === 'object' ? JSON.stringify(val) : String(val ?? '')}
                    >
                      {formatTableCellValue(val)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Render single object key-value table
  if (data && typeof data === 'object') {
    const keys = Object.keys(data).filter(k => !k.includes('@')); // Filter OData annotations

    if (keys.length === 0) {
      return (
        <div style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 'var(--text-xs)' }}>
          Empty object returned.
        </div>
      );
    }

    return (
      <div style={{
        overflowY: 'auto',
        maxHeight: '350px',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-lg)',
      }}>
        <table style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: 'var(--text-xs)',
          textAlign: 'left',
        }}>
          <thead>
            <tr style={{
              background: 'var(--bg-elevated)',
              borderBottom: '1px solid var(--border-subtle)',
            }}>
              <th style={{
                padding: '6px 10px',
                fontWeight: 'var(--weight-semibold)' as unknown as number,
                color: 'var(--text-secondary)',
                width: '35%',
              }}>
                Field
              </th>
              <th style={{
                padding: '6px 10px',
                fontWeight: 'var(--weight-semibold)' as unknown as number,
                color: 'var(--text-secondary)',
              }}>
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key, idx) => {
              const val = data[key];
              return (
                <tr key={key} style={{
                  borderBottom: idx < keys.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                  background: idx % 2 === 1 ? 'var(--bg-inset)' : 'transparent',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-elevated)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = idx % 2 === 1 ? 'var(--bg-inset)' : 'transparent'; }}
                >
                  <td style={{
                    padding: '6px 10px',
                    color: 'var(--accent-text)',
                    fontFamily: 'var(--font-mono)',
                    verticalAlign: 'top',
                    whiteSpace: 'nowrap',
                  }}>
                    {key}
                  </td>
                  <td style={{
                    padding: '6px 10px',
                    color: 'var(--text-primary)',
                    fontFamily: typeof val === 'object' || (typeof val === 'string' && val.length > 30) ? 'var(--font-sans)' : 'var(--font-mono)',
                    wordBreak: 'break-all',
                  }}>
                    {formatTableCellValue(val)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div style={{ padding: '8px', color: 'var(--text-secondary)', fontSize: 'var(--text-xs)' }}>
      Value is a primitive: {String(data)}
    </div>
  );
}

function formatTableCellValue(value: any): React.ReactNode {
  if (value === null || value === undefined) {
    return <span style={{ color: 'var(--text-tertiary)', fontStyle: 'italic' }}>null</span>;
  }
  if (typeof value === 'boolean') {
    return (
      <span style={{ color: 'var(--type-boolean)' }}>
        {value ? 'true' : 'false'}
      </span>
    );
  }
  if (typeof value === 'number') {
    return <span style={{ color: 'var(--type-number)' }}>{value}</span>;
  }
  if (typeof value === 'object') {
    return (
      <span style={{ color: 'var(--text-tertiary)', fontSize: 'var(--text-2xs)' }}>
        {JSON.stringify(value)}
      </span>
    );
  }
  // Check if GUID
  const str = String(value);
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)) {
    return <span style={{ color: 'var(--text-primary)' }}>{str}</span>;
  }
  return <span style={{ color: 'var(--type-string)' }}>"{str}"</span>;
}
