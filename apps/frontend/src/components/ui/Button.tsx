'use client';
import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
}

const BASE =
  'inline-flex items-center justify-center font-semibold cursor-pointer ' +
  'transition-all duration-150 ease-out select-none ' +
  'disabled:opacity-40 disabled:cursor-not-allowed';

function getStyle(
  variant: string,
  disabled: boolean | undefined,
  loading: boolean | undefined,
  extra?: React.CSSProperties,
): React.CSSProperties {
  const base: React.CSSProperties = {
    fontFamily: 'inherit',
    border: 'none',
    cursor: disabled || loading ? 'not-allowed' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    whiteSpace: 'nowrap',
    ...extra,
  };

  switch (variant) {
    case 'primary':
      return {
        ...base,
        backgroundColor: '#1A6B4A',
        color: '#FFFFFF',
        boxShadow: '0 2px 8px rgba(26,107,74,0.25)',
      };
    case 'secondary':
      return {
        ...base,
        backgroundColor: '#FFFFFF',
        color: '#1A1D23',
        border: '1px solid #E5E7EB',
        boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
      };
    case 'ghost':
      return {
        ...base,
        backgroundColor: 'transparent',
        color: '#6B7280',
      };
    case 'danger':
      return {
        ...base,
        backgroundColor: '#C13535',
        color: '#FFFFFF',
        boxShadow: '0 1px 2px rgba(0,0,0,0.14)',
      };
    default:
      return base;
  }
}

const sizes: Record<string, React.CSSProperties> = {
  sm: { padding: '7px 14px', fontSize: 13, borderRadius: 10, fontWeight: 600 },
  md: { padding: '9px 18px', fontSize: 13.5, borderRadius: 10, fontWeight: 600 },
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  children,
  className = '',
  disabled,
  style,
  onMouseEnter,
  onMouseLeave,
  ...props
}: ButtonProps) {
  const computedStyle: React.CSSProperties = {
    ...getStyle(variant, disabled, loading),
    ...sizes[size] ?? sizes.md,
    ...(style || {}),
    opacity: disabled || loading ? 0.4 : 1,
  };

  const handleMouseEnter = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    if (variant === 'primary')   { el.style.backgroundColor = '#155c3e'; }
    if (variant === 'secondary') { el.style.backgroundColor = '#F7F8FA'; el.style.borderColor = '#D1D5DB'; }
    if (variant === 'ghost')     { el.style.backgroundColor = '#F3F4F6'; el.style.color = '#1A1D23'; }
    if (variant === 'danger')    { el.style.backgroundColor = '#a82d2d'; }
    onMouseEnter?.(e);
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    if (variant === 'primary')   { el.style.backgroundColor = '#1A6B4A'; }
    if (variant === 'secondary') { el.style.backgroundColor = '#FFFFFF'; el.style.borderColor = '#E5E7EB'; }
    if (variant === 'ghost')     { el.style.backgroundColor = 'transparent'; el.style.color = '#6B7280'; }
    if (variant === 'danger')    { el.style.backgroundColor = '#C13535'; }
    onMouseLeave?.(e);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.style.transform = 'translateY(1px)';
    e.currentTarget.style.boxShadow = 'none';
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.style.transform = '';
    if (variant === 'primary') e.currentTarget.style.boxShadow = '0 2px 8px rgba(26,107,74,0.25)';
    if (variant === 'secondary') e.currentTarget.style.boxShadow = '0 1px 2px rgba(0,0,0,0.05)';
  };

  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      style={computedStyle}
      className={`${BASE} ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
    >
      {loading && (
        <svg
          style={{ width: 14, height: 14, flexShrink: 0 }}
          className="animate-spin"
          viewBox="0 0 24 24" fill="none"
        >
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity={0.25} />
          <path fill="currentColor" opacity={0.75} d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      )}
      {children}
    </button>
  );
}
