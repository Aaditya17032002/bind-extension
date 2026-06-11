import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: `
    background: var(--accent);
    color: var(--text-on-accent);
    border: 1px solid transparent;
  `,
  secondary: `
    background: var(--bg-elevated);
    color: var(--text-primary);
    border: 1px solid var(--border-default);
  `,
  ghost: `
    background: transparent;
    color: var(--text-secondary);
    border: 1px solid transparent;
  `,
  destructive: `
    background: var(--error-muted);
    color: var(--error-text);
    border: 1px solid var(--error);
  `,
};

const sizeStyles: Record<ButtonSize, React.CSSProperties> = {
  sm: { padding: '4px 8px', fontSize: 'var(--text-xs)', gap: '4px' },
  md: { padding: '6px 12px', fontSize: 'var(--text-sm)', gap: '6px' },
  lg: { padding: '8px 16px', fontSize: 'var(--text-base)', gap: '8px' },
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  children,
  disabled,
  style,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 'var(--radius-md)',
        fontFamily: 'var(--font-sans)',
        fontWeight: 'var(--weight-medium)' as unknown as number,
        cursor: disabled || loading ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        transition: `all var(--duration-fast) var(--easing-default)`,
        whiteSpace: 'nowrap',
        lineHeight: 1,
        ...sizeStyles[size],
        ...style,
      }}
      css-variant={variant}
      {...props}
    >
      <style>{`
        button[css-variant="${variant}"] {
          ${variantStyles[variant]}
        }
        button[css-variant="primary"]:hover:not(:disabled) {
          background: var(--accent-hover);
        }
        button[css-variant="secondary"]:hover:not(:disabled) {
          background: var(--bg-overlay);
          border-color: var(--border-strong);
        }
        button[css-variant="ghost"]:hover:not(:disabled) {
          background: var(--bg-elevated);
          color: var(--text-primary);
        }
        button[css-variant="destructive"]:hover:not(:disabled) {
          background: var(--error);
          color: var(--text-on-accent);
        }
      `}</style>
      {loading ? (
        <span style={{ animation: 'pulse-subtle 1.5s infinite' }}>⏳</span>
      ) : icon ? (
        <span style={{ display: 'flex', alignItems: 'center' }}>{icon}</span>
      ) : null}
      {children}
    </button>
  );
}
