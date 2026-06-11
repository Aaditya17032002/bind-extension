import React from 'react';
import { TopBar } from './TopBar';
import { Navigator } from './Navigator';
import { Workspace } from './Workspace';
import { Inspector } from './Inspector';
import { useUiStore } from '@/stores/ui-store';

export function Shell() {
  const { navWidth, inspectorWidth, isNavCollapsed, isInspectorCollapsed } = useUiStore();

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      background: 'var(--bg-base)',
    }}>
      <TopBar />
      <div style={{
        display: 'flex',
        flex: 1,
        overflow: 'hidden',
      }}>
        {/* Navigator (Left) */}
        {!isNavCollapsed && (
          <div style={{
            width: navWidth,
            minWidth: 'var(--nav-min-width)',
            maxWidth: 'var(--nav-max-width)',
            flexShrink: 0,
            overflow: 'hidden',
          }}>
            <Navigator />
          </div>
        )}

        {/* Workspace (Center) */}
        <div style={{
          flex: 1,
          overflow: 'hidden',
          minWidth: 0,
        }}>
          <Workspace />
        </div>

        {/* Inspector (Right) */}
        {!isInspectorCollapsed && (
          <div style={{
            width: inspectorWidth,
            minWidth: 'var(--inspector-min-width)',
            maxWidth: 'var(--inspector-max-width)',
            flexShrink: 0,
            overflow: 'hidden',
          }}>
            <Inspector />
          </div>
        )}
      </div>
    </div>
  );
}
