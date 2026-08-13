import React, { useState } from 'react';
import { useSurfaceStore } from '@/stores/surface-store';
import { useMetadataStore } from '@/stores/metadata-store';
import { useUiStore } from '@/stores/ui-store';
import { Badge } from '@/components/ui/Badge';
import { formatTokenAge } from '@/lib/utils/csrf';
import { normalizeDataverseUrl } from '@/lib/utils/surface-detection';
import { addRecentEnvironment } from '@/lib/storage/preferences';
import { Moon, Sun, Search, Zap } from 'lucide-react';

export function TopBar() {
  const {
    surface, environmentUrl, environmentName, csrfToken, csrfExtractedAt, csrfIsExpired,
    setEnvironment, setConnected,
  } = useSurfaceStore();
  const { lastFetchedAt, isLoading, loadTables, loadSolutions, error } = useMetadataStore();
  const { theme, setTheme } = useUiStore();
  const [envDraft, setEnvDraft] = useState('');
  const [envError, setEnvError] = useState<string | null>(null);

  const [editingEnv, setEditingEnv] = useState(false);

  const connectEnvironment = async (raw: string) => {
    const url = normalizeDataverseUrl(raw);
    if (!url) {
      setEnvError('Use a Dataverse URL like https://org.crm.dynamics.com');
      return;
    }
    setEnvError(null);
    const name = new URL(url).hostname.split('.')[0];
    setEnvironment(url, name);
    await addRecentEnvironment(url);
    await loadTables(url, true);
    const loaded = useMetadataStore.getState();
    if (loaded.error || loaded.tables.length === 0) {
      setConnected(false);
      setEditingEnv(true);
      return;
    }
    setConnected(true);
    setEditingEnv(false);
    await loadSolutions(url);
  };

  const openDataverseSignIn = () => {
    if (!environmentUrl) return;
    window.open(environmentUrl, '_blank');
  };

  const surfaceLabel = surface === 'power-pages' ? 'Power Pages'
    : surface === 'model-driven' ? 'Model-Driven' : 'Not Detected';
  const surfaceVariant = surface === 'power-pages' ? 'accent'
    : surface === 'model-driven' ? 'info' : 'default';

  const cacheAge = lastFetchedAt
    ? formatCacheAge(Date.now() - lastFetchedAt)
    : null;

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      height: 'var(--topbar-height)',
      padding: '0 12px',
      background: 'var(--bg-surface)',
      borderBottom: '1px solid var(--border-subtle)',
      gap: '10px',
      flexShrink: 0,
    }}>
      {/* Logo / Title */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <Zap size={14} style={{ color: 'var(--accent)' }} />
        <span style={{
          fontSize: 'var(--text-sm)',
          fontWeight: 'var(--weight-semibold)' as unknown as number,
          color: 'var(--text-primary)',
        }}>
          Power Platform
        </span>
      </div>

      {/* Surface Badge */}
      <Badge variant={surfaceVariant as 'default'} dot size="sm">{surfaceLabel}</Badge>

      {/* Environment */}
      {environmentUrl && !editingEnv ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
          <span
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--text-tertiary)',
              fontFamily: 'var(--font-mono)',
              maxWidth: '160px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={environmentUrl}
          >
            {environmentName || environmentUrl}
          </span>
          {error && (
            <button
              type="button"
              onClick={openDataverseSignIn}
              style={{
                height: '22px',
                padding: '0 8px',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--text-primary)',
                fontSize: 'var(--text-xs)',
                cursor: 'pointer',
              }}
            >
              Sign in
            </button>
          )}
          {error && environmentUrl && (
            <button
              type="button"
              onClick={() => environmentUrl && loadTables(environmentUrl, true)}
              disabled={isLoading}
              style={{
                height: '22px',
                padding: '0 8px',
                background: 'var(--accent)',
                border: 'none',
                borderRadius: 'var(--radius-md)',
                color: '#fff',
                fontSize: 'var(--text-xs)',
                cursor: isLoading ? 'default' : 'pointer',
              }}
            >
              {isLoading ? 'Retrying…' : 'Retry'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEnvDraft(environmentUrl);
              setEditingEnv(true);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--accent-text)',
              cursor: 'pointer',
              fontSize: 'var(--text-xs)',
              textDecoration: 'underline',
              padding: 0,
            }}
          >
            Change
          </button>
        </div>
      ) : surface === 'power-pages' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            connectEnvironment(envDraft);
          }}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: 0 }}
        >
          <input
            aria-label="Dataverse environment URL"
            placeholder="https://org.crm.dynamics.com"
            value={envDraft}
            onChange={(e) => setEnvDraft(e.target.value)}
            style={{
              flex: 1,
              minWidth: '180px',
              maxWidth: '280px',
              height: '24px',
              padding: '0 8px',
              background: 'var(--bg-elevated)',
              border: `1px solid ${envError || error ? 'var(--danger, #ef4444)' : 'var(--border-default)'}`,
              borderRadius: 'var(--radius-md)',
              color: 'var(--text-primary)',
              fontSize: 'var(--text-xs)',
              fontFamily: 'var(--font-mono)',
            }}
          />
          <button
            type="submit"
            disabled={isLoading || !envDraft.trim()}
            style={{
              height: '24px',
              padding: '0 8px',
              background: 'var(--accent)',
              border: 'none',
              borderRadius: 'var(--radius-md)',
              color: '#fff',
              fontSize: 'var(--text-xs)',
              cursor: isLoading || !envDraft.trim() ? 'default' : 'pointer',
              opacity: isLoading || !envDraft.trim() ? 0.6 : 1,
            }}
          >
            {isLoading ? 'Connecting…' : 'Connect'}
          </button>
        </form>
      ) : null}

      {/* CSRF Status (Power Pages only) */}
      {surface === 'power-pages' && csrfToken && (
        <Badge
          variant={csrfIsExpired ? 'warning' : 'success'}
          size="sm"
        >
          CSRF {csrfExtractedAt ? formatTokenAge(csrfExtractedAt) : 'active'}
        </Badge>
      )}

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Cache Status */}
      {cacheAge && (
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
          Schema cached {cacheAge}.
          <button
            onClick={() => environmentUrl && loadTables(environmentUrl, true)}
            disabled={isLoading}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--accent-text)',
              cursor: 'pointer',
              fontSize: 'var(--text-xs)',
              fontFamily: 'var(--font-sans)',
              padding: '0 4px',
              textDecoration: 'underline',
            }}
          >
            {isLoading ? 'Loading...' : 'Refresh'}
          </button>
        </span>
      )}

      {/* Cmd+K placeholder */}
      <button
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          padding: '3px 8px',
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-default)',
          borderRadius: 'var(--radius-md)',
          color: 'var(--text-tertiary)',
          fontSize: 'var(--text-xs)',
          cursor: 'pointer',
          fontFamily: 'var(--font-sans)',
        }}
        title="Command palette (Phase 3)"
      >
        <Search size={11} />
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-2xs)' }}>⌘K</span>
      </button>

      {/* Theme Toggle */}
      <button
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '4px',
          background: 'none',
          border: 'none',
          color: 'var(--text-tertiary)',
          cursor: 'pointer',
          borderRadius: 'var(--radius-sm)',
        }}
        title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--text-primary)'; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-tertiary)'; }}
      >
        {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
      </button>
    </div>
  );
}

function formatCacheAge(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}
