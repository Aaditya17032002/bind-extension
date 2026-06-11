import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';

interface TabItem {
  value: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string;
}

interface TabsContainerProps {
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
}

export function TabsContainer({ items, value, onValueChange, children }: TabsContainerProps) {
  return (
    <Tabs.Root value={value} onValueChange={onValueChange} style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Tabs.List style={{
        display: 'flex',
        borderBottom: '1px solid var(--border-subtle)',
        background: 'var(--bg-surface)',
        padding: '0 8px',
        gap: '0',
        flexShrink: 0,
      }}>
        {items.map((item) => (
          <Tabs.Trigger
            key={item.value}
            value={item.value}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 12px',
              fontSize: 'var(--text-sm)',
              fontFamily: 'var(--font-sans)',
              fontWeight: 'var(--weight-medium)' as unknown as number,
              color: value === item.value ? 'var(--text-primary)' : 'var(--text-tertiary)',
              background: 'transparent',
              border: 'none',
              borderBottom: value === item.value ? '2px solid var(--accent)' : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all var(--duration-fast) var(--easing-default)',
              marginBottom: '-1px',
            }}
            onMouseEnter={(e) => {
              if (value !== item.value) {
                e.currentTarget.style.color = 'var(--text-secondary)';
              }
            }}
            onMouseLeave={(e) => {
              if (value !== item.value) {
                e.currentTarget.style.color = 'var(--text-tertiary)';
              }
            }}
          >
            {item.icon}
            {item.label}
            {item.badge && (
              <span style={{
                padding: '0 5px',
                fontSize: 'var(--text-2xs)',
                background: 'var(--bg-elevated)',
                color: 'var(--text-tertiary)',
                borderRadius: 'var(--radius-full)',
              }}>
                {item.badge}
              </span>
            )}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {children}
    </Tabs.Root>
  );
}

export function TabPanel({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <Tabs.Content
      value={value}
      style={{
        flex: 1,
        overflow: 'auto',
        outline: 'none',
      }}
    >
      <div className="animate-fade-in" style={{ height: '100%' }}>
        {children}
      </div>
    </Tabs.Content>
  );
}
