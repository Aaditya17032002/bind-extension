import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  mono?: boolean;
  error?: string;
  hint?: string;
  icon?: React.ReactNode;
}

export function Input({
  label,
  mono = false,
  error,
  hint,
  icon,
  style,
  id,
  ...props
}: InputProps) {
  const inputId = id || `input-${label?.replace(/\s/g, '-').toLowerCase() ?? 'field'}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {label && (
        <label
          htmlFor={inputId}
          style={{
            fontSize: 'var(--text-xs)',
            color: 'var(--text-secondary)',
            fontWeight: 'var(--weight-medium)' as unknown as number,
          }}
        >
          {label}
        </label>
      )}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        {icon && (
          <span style={{
            position: 'absolute',
            left: '8px',
            color: 'var(--text-tertiary)',
            display: 'flex',
            alignItems: 'center',
            pointerEvents: 'none',
          }}>
            {icon}
          </span>
        )}
        <input
          id={inputId}
          style={{
            width: '100%',
            padding: icon ? '6px 10px 6px 30px' : '6px 10px',
            background: 'var(--bg-inset)',
            border: `1px solid ${error ? 'var(--error)' : 'var(--border-default)'}`,
            borderRadius: 'var(--radius-md)',
            color: 'var(--text-primary)',
            fontSize: 'var(--text-sm)',
            fontFamily: mono ? 'var(--font-mono)' : 'var(--font-sans)',
            outline: 'none',
            transition: 'border-color var(--duration-fast) var(--easing-default)',
            ...style,
          }}
          onFocus={(e) => {
            e.target.style.borderColor = 'var(--border-focus)';
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            e.target.style.borderColor = error ? 'var(--error)' : 'var(--border-default)';
            props.onBlur?.(e);
          }}
          {...props}
        />
      </div>
      {error && (
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--error-text)' }}>
          {error}
        </span>
      )}
      {hint && !error && (
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
          {hint}
        </span>
      )}
    </div>
  );
}
