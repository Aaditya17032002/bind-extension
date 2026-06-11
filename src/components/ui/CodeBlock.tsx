import React from 'react';

interface CodeBlockProps {
  content: string;
  language?: 'json' | 'http' | 'text';
  maxHeight?: string;
  title?: string;
  copyable?: boolean;
}

export function CodeBlock({
  content,
  language = 'json',
  maxHeight = '400px',
  title,
  copyable = true,
}: CodeBlockProps) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{
      borderRadius: 'var(--radius-lg)',
      border: '1px solid var(--border-subtle)',
      overflow: 'hidden',
      background: 'var(--bg-inset)',
    }}>
      {(title || copyable) && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '4px 10px',
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
          fontSize: 'var(--text-xs)',
        }}>
          <span style={{ color: 'var(--text-tertiary)' }}>{title ?? language.toUpperCase()}</span>
          {copyable && (
            <button
              onClick={handleCopy}
              style={{
                background: 'none',
                border: 'none',
                color: copied ? 'var(--success-text)' : 'var(--text-tertiary)',
                cursor: 'pointer',
                fontSize: 'var(--text-xs)',
                padding: '2px 6px',
                borderRadius: 'var(--radius-sm)',
                fontFamily: 'var(--font-sans)',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-elevated)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
      )}
      <pre style={{
        margin: 0,
        padding: '10px 12px',
        fontFamily: 'var(--font-mono)',
        fontSize: 'var(--text-xs)',
        lineHeight: 'var(--leading-relaxed)',
        color: 'var(--text-primary)',
        overflowX: 'auto',
        overflowY: 'auto',
        maxHeight,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      }}>
        {language === 'json' ? <JsonHighlight content={content} /> : content}
      </pre>
    </div>
  );
}

function JsonHighlight({ content }: { content: string }) {
  // Simple JSON syntax highlighting
  try {
    const parsed = JSON.parse(content);
    const formatted = JSON.stringify(parsed, null, 2);
    return <>{highlightJson(formatted)}</>;
  } catch {
    return <>{content}</>;
  }
}

function highlightJson(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const lines = text.split('\n');

  lines.forEach((line, lineIdx) => {
    const keyMatch = line.match(/^(\s*)"([^"]+)"(\s*:\s*)/);
    if (keyMatch) {
      const [, indent, key, colon] = keyMatch;
      const valueStr = line.slice(keyMatch[0].length);
      parts.push(
        <React.Fragment key={lineIdx}>
          {indent}
          <span style={{ color: 'var(--accent-text)' }}>"{key}"</span>
          {colon}
          <ValueHighlight value={valueStr} />
          {'\n'}
        </React.Fragment>
      );
    } else {
      parts.push(<React.Fragment key={lineIdx}>{line}{'\n'}</React.Fragment>);
    }
  });

  return parts;
}

function ValueHighlight({ value }: { value: string }) {
  const trimmed = value.trim().replace(/,\s*$/, '');
  const hasComma = value.trim().endsWith(',');

  if (trimmed === 'null') {
    return <><span style={{ color: 'var(--text-tertiary)', fontStyle: 'italic' }}>null</span>{hasComma ? ',' : ''}</>;
  }
  if (trimmed === 'true' || trimmed === 'false') {
    return <><span style={{ color: 'var(--type-boolean)' }}>{trimmed}</span>{hasComma ? ',' : ''}</>;
  }
  if (/^-?\d/.test(trimmed)) {
    return <><span style={{ color: 'var(--type-number)' }}>{trimmed}</span>{hasComma ? ',' : ''}</>;
  }
  if (trimmed.startsWith('"')) {
    return <><span style={{ color: 'var(--type-string)' }}>{trimmed}</span>{hasComma ? ',' : ''}</>;
  }
  return <>{value}</>;
}

interface DiffViewProps {
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  title?: string;
}

export function DiffView({ before, after, title }: DiffViewProps) {
  const allKeys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const changes = allKeys.filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]));

  if (changes.length === 0) {
    return (
      <div style={{
        padding: '12px',
        color: 'var(--text-tertiary)',
        fontSize: 'var(--text-sm)',
        textAlign: 'center',
      }}>
        No changes detected.
      </div>
    );
  }

  return (
    <div style={{
      borderRadius: 'var(--radius-lg)',
      border: '1px solid var(--border-subtle)',
      overflow: 'hidden',
    }}>
      {title && (
        <div style={{
          padding: '4px 10px',
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
          fontSize: 'var(--text-xs)',
          color: 'var(--text-tertiary)',
        }}>
          {title} — {changes.length} field{changes.length !== 1 ? 's' : ''} changed
        </div>
      )}
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>
        {changes.map(key => (
          <div key={key} style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            borderBottom: '1px solid var(--border-subtle)',
          }}>
            <div style={{
              padding: '6px 10px',
              background: 'var(--error-muted)',
              borderRight: '1px solid var(--border-subtle)',
            }}>
              <span style={{ color: 'var(--text-tertiary)', marginRight: '6px' }}>{key}:</span>
              <span style={{ color: 'var(--error-text)' }}>
                {formatDiffValue(before[key])}
              </span>
            </div>
            <div style={{
              padding: '6px 10px',
              background: 'var(--success-muted)',
            }}>
              <span style={{ color: 'var(--text-tertiary)', marginRight: '6px' }}>{key}:</span>
              <span style={{ color: 'var(--success-text)' }}>
                {formatDiffValue(after[key])}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function formatDiffValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
