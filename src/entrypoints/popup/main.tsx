import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '../../assets/tokens.css';
import { sendToBackground } from '@/lib/messaging/bridge';

function PopupApp() {
  const [surface, setSurface] = useState<string>('Checking...');
  const [envUrl, setEnvUrl] = useState<string>('');

  useEffect(() => {
    // Query active tab for surface info
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      setSurface('Not detected');
      return;
    }

    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime?.lastError) {
          setSurface('Not detected');
          return;
        }
        const tabId = tabs[0]?.id;
        if (!tabId) { setSurface('No active tab'); return; }

        sendToBackground<any>({
          type: 'GET_SURFACE_INFO',
          payload: { tabId },
        }).then((response) => {
          if (response?.success && response.data) {
            setSurface(response.data.surface === 'power-pages' ? 'Power Pages'
              : response.data.surface === 'model-driven' ? 'Model-Driven'
              : 'Not a Power Platform page');
            setEnvUrl(response.data.environmentUrl ?? '');
          } else {
            setSurface('Not detected');
          }
        });
      });
    } catch {
      setSurface('Not detected');
    }
  }, []);

  return (
    <div style={{
      width: '300px',
      padding: '16px',
      background: 'var(--bg-surface)',
      color: 'var(--text-primary)',
      fontFamily: 'var(--font-sans)',
      fontSize: 'var(--text-sm)',
    }} data-theme="dark">
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
        <span style={{ fontSize: '16px', fontWeight: 600 }}>⚡ Power Platform DevTools</span>
      </div>

      <div style={{
        padding: '10px',
        background: 'var(--bg-elevated)',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border-subtle)',
        marginBottom: '12px',
      }}>
        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
          Surface
        </div>
        <div style={{ fontWeight: 500 }}>{surface}</div>
        {envUrl && (
          <>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginTop: '8px', marginBottom: '4px' }}>
              Environment
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', wordBreak: 'break-all' }}>
              {envUrl}
            </div>
          </>
        )}
      </div>

      <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
        Open <strong style={{ color: 'var(--text-secondary)' }}>DevTools</strong> (F12) and find the{' '}
        <strong style={{ color: 'var(--accent-text)' }}>Power Platform</strong> tab to access the full CRUD console.
      </div>

      <div style={{
        marginTop: '12px',
        padding: '6px 8px',
        background: 'var(--bg-inset)',
        borderRadius: 'var(--radius-md)',
        fontSize: 'var(--text-2xs)',
        color: 'var(--text-tertiary)',
        textAlign: 'center',
      }}>
        v1.0.0 — No data is sent externally
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<PopupApp />);
