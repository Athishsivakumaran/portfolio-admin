'use client';
import { SANS } from '@/lib/fonts';

interface TypeToggleProps {
  value: 'invoice' | 'standalone' | 'bill';
  onChange: (v: 'invoice' | 'standalone' | 'bill') => void;
  options: { value: string; label: string }[];
}

export function TypeToggle({ value, onChange, options }: TypeToggleProps) {
  return (
    <div style={{ display: 'flex', gap: 6, paddingBottom: 4 }}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value as 'invoice' | 'standalone' | 'bill')}
            style={{
              fontFamily: SANS,
              fontSize: 12.5,
              fontWeight: 600,
              padding: '6px 14px',
              borderRadius: 10,
              cursor: 'pointer',
              border: active ? 'none' : '1px solid #E5E7EB',
              backgroundColor: active ? '#1A6B4A' : '#FFFFFF',
              color: active ? '#FFFFFF' : '#6B7280',
              boxShadow: active ? '0 1px 2px rgba(26,107,74,0.2)' : 'none',
              transition: 'all 0.12s',
            }}
            onMouseEnter={e => {
              if (!active) {
                e.currentTarget.style.backgroundColor = '#F7F8FA';
                e.currentTarget.style.color = '#1A1D23';
              }
            }}
            onMouseLeave={e => {
              if (!active) {
                e.currentTarget.style.backgroundColor = '#FFFFFF';
                e.currentTarget.style.color = '#6B7280';
              }
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
