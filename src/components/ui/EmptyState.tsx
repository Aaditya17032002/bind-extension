import React from 'react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '48px 24px',
      textAlign: 'center',
      gap: '12px',
      animation: 'fadeIn var(--duration-normal) var(--easing-default)',
    }}>
      {icon && (
        <div style={{
          color: 'var(--text-tertiary)',
          opacity: 0.5,
          marginBottom: '4px',
        }}>
          {icon}
        </div>
      )}
      <h3 style={{
        fontSize: 'var(--text-lg)',
        fontWeight: 'var(--weight-medium)' as unknown as number,
        color: 'var(--text-primary)',
        margin: 0,
      }}>
        {title}
      </h3>
      <p style={{
        fontSize: 'var(--text-sm)',
        color: 'var(--text-tertiary)',
        maxWidth: '320px',
        lineHeight: 'var(--leading-relaxed)',
        margin: 0,
      }}>
        {description}
      </p>
      {action && (
        <div style={{ marginTop: '8px' }}>
          {action}
        </div>
      )}
    </div>
  );
}

export function Skeleton({ width = '100%', height = '16px' }: { width?: string; height?: string }) {
  return (
    <div style={{
      width,
      height,
      background: `linear-gradient(90deg, var(--bg-elevated) 25%, var(--bg-overlay) 50%, var(--bg-elevated) 75%)`,
      backgroundSize: '200% 100%',
      animation: 'shimmer 1.5s infinite',
      borderRadius: 'var(--radius-sm)',
    }} />
  );
}

export function FieldSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '0 16px' }}>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 0' }}>
          <Skeleton width="50px" height="18px" />
          <Skeleton width="120px" height="14px" />
          <div style={{ flex: 1 }} />
          <Skeleton width="180px" height="14px" />
        </div>
      ))}
    </div>
  );
}
