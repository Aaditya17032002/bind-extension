import React from 'react';
import type { ApiResult } from '@/lib/api/types';
import { decodeError } from '@/lib/errors/error-decoder';
import { CodeBlock } from '@/components/ui/CodeBlock';
import { Badge } from '@/components/ui/Badge';
import { AlertTriangle, Bug, Lightbulb } from 'lucide-react';

interface ErrorDisplayProps {
  error: ApiResult;
}

export function ErrorDisplay({ error }: ErrorDisplayProps) {
  if (error.success) return null;

  const decoded = decodeError(
    error.error?.raw ?? error.error,
    error.response?.status,
    error.response?.statusText
  );

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
      animation: 'slideInUp var(--duration-normal) var(--easing-default)',
    }}>
      {/* HTTP Status */}
      {decoded.httpStatus && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Badge variant="error" size="md">
            {decoded.httpStatus} {decoded.httpStatusText}
          </Badge>
          {error.response?.timing && (
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', fontFamily: 'var(--font-mono)' }}>
              {error.response.timing}ms
            </span>
          )}
        </div>
      )}

      {/* Raw Error */}
      <div style={{
        padding: '10px',
        background: 'var(--error-muted)',
        border: '1px solid var(--error)',
        borderRadius: 'var(--radius-lg)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
          <AlertTriangle size={14} style={{ color: 'var(--error-text)' }} />
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--weight-semibold)' as unknown as number, color: 'var(--error-text)' }}>
            {decoded.hexCode || error.error?.code || 'Error'}
          </span>
          {decoded.decoded && (
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--error-text)', opacity: 0.8 }}>
              — {decoded.decoded.name}
            </span>
          )}
        </div>
        <p style={{
          fontSize: 'var(--text-sm)',
          color: 'var(--text-primary)',
          margin: 0,
          lineHeight: 'var(--leading-relaxed)',
        }}>
          {error.error?.message || 'An unknown error occurred.'}
        </p>
      </div>

      {/* Decoded Explanation */}
      {decoded.decoded && (
        <div style={{
          padding: '10px',
          background: 'var(--info-muted)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-lg)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
            <Lightbulb size={14} style={{ color: 'var(--info-text)' }} />
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--weight-semibold)' as unknown as number, color: 'var(--info-text)' }}>
              What this means
            </span>
          </div>
          <p style={{
            fontSize: 'var(--text-sm)',
            color: 'var(--text-primary)',
            margin: '0 0 8px',
          }}>
            {decoded.decoded.message}
          </p>

          {decoded.decoded.causes.length > 0 && (
            <div style={{ marginBottom: '8px' }}>
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 'var(--weight-medium)' as unknown as number }}>
                Likely causes:
              </span>
              <ul style={{ margin: '4px 0 0 16px', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', lineHeight: 'var(--leading-relaxed)' }}>
                {decoded.decoded.causes.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
            </div>
          )}

          <div style={{
            padding: '6px 8px',
            background: 'var(--bg-elevated)',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--text-xs)',
            color: 'var(--success-text)',
          }}>
            <Bug size={11} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
            <strong>Fix:</strong> {decoded.decoded.fix}
          </div>
        </div>
      )}

      {/* Raw error JSON */}
      <details style={{ fontSize: 'var(--text-xs)' }}>
        <summary style={{ color: 'var(--text-tertiary)', cursor: 'pointer', padding: '4px 0' }}>
          Raw error payload
        </summary>
        <CodeBlock
          content={JSON.stringify(error.error?.raw ?? error.error, null, 2)}
          language="json"
          title="Raw Error"
          maxHeight="200px"
        />
      </details>
    </div>
  );
}
