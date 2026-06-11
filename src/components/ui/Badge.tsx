import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'accent' | 'success' | 'warning' | 'error' | 'info';
  size?: 'sm' | 'md';
  dot?: boolean;
  style?: React.CSSProperties;
}

const variantColors: Record<string, { bg: string; text: string; border: string }> = {
  default: { bg: 'var(--bg-elevated)', text: 'var(--text-secondary)', border: 'var(--border-default)' },
  accent: { bg: 'var(--accent-muted)', text: 'var(--accent-text)', border: 'var(--accent)' },
  success: { bg: 'var(--success-muted)', text: 'var(--success-text)', border: 'var(--success)' },
  warning: { bg: 'var(--warning-muted)', text: 'var(--warning-text)', border: 'var(--warning)' },
  error: { bg: 'var(--error-muted)', text: 'var(--error-text)', border: 'var(--error)' },
  info: { bg: 'var(--info-muted)', text: 'var(--info-text)', border: 'var(--info)' },
};

export function Badge({ children, variant = 'default', size = 'sm', dot = false, style }: BadgeProps) {
  const colors = variantColors[variant];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: size === 'sm' ? '1px 6px' : '2px 8px',
        background: colors.bg,
        color: colors.text,
        border: `1px solid ${colors.border}`,
        borderRadius: 'var(--radius-full)',
        fontSize: size === 'sm' ? 'var(--text-2xs)' : 'var(--text-xs)',
        fontWeight: 'var(--weight-medium)' as unknown as number,
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {dot && (
        <span style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: colors.text,
          flexShrink: 0,
        }} />
      )}
      {children}
    </span>
  );
}

export function TypeBadge({ type }: { type: string }) {
  const colorMap: Record<string, string> = {
    String: 'var(--type-string)',
    Memo: 'var(--type-memo)',
    Integer: 'var(--type-number)',
    BigInt: 'var(--type-number)',
    Double: 'var(--type-number)',
    Decimal: 'var(--type-number)',
    Money: 'var(--type-money)',
    Boolean: 'var(--type-boolean)',
    DateTime: 'var(--type-datetime)',
    Lookup: 'var(--type-lookup)',
    Customer: 'var(--type-lookup)',
    Owner: 'var(--type-lookup)',
    Picklist: 'var(--type-choice)',
    State: 'var(--type-choice)',
    Status: 'var(--type-choice)',
    Uniqueidentifier: 'var(--type-guid)',
  };

  const color = colorMap[type] ?? 'var(--text-tertiary)';

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0px 5px',
        fontSize: 'var(--text-2xs)',
        fontFamily: 'var(--font-mono)',
        color,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
        borderRadius: 'var(--radius-sm)',
        lineHeight: 1.6,
      }}
    >
      {type}
    </span>
  );
}

export function StatusBadge({ status }: { status: number }) {
  const variant = status >= 200 && status < 300 ? 'success'
    : status >= 300 && status < 400 ? 'warning'
    : status >= 400 ? 'error' : 'default';

  return <Badge variant={variant} size="sm">{status}</Badge>;
}
