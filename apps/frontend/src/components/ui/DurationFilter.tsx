'use client';
import type { DurationType } from '@/types';

const labels: Record<DurationType, string> = {
  month:   'Month',
  quarter: 'Quarter',
  year:    'Year',
  all:     'All time',
};

interface DurationFilterProps {
  value: DurationType;
  onChange: (d: DurationType) => void;
}

export function DurationFilter({ value, onChange }: DurationFilterProps) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {(Object.keys(labels) as DurationType[]).map(d => {
        const active = value === d;
        return (
          <button
            key={d}
            onClick={() => onChange(d)}
            style={{
              padding: '7px 16px',
              borderRadius: 20,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              border: active ? 'none' : '1px solid #E5E7EB',
              backgroundColor: active ? '#1A6B4A' : '#FFFFFF',
              color: active ? 'white' : '#6B7280',
              boxShadow: active ? '0 2px 8px rgba(26,107,74,0.25)' : 'none',
              transition: 'all 0.12s',
            }}
            onMouseEnter={e => {
              if (!active) {
                e.currentTarget.style.borderColor = '#1A6B4A';
                e.currentTarget.style.color = '#1A6B4A';
              }
            }}
            onMouseLeave={e => {
              if (!active) {
                e.currentTarget.style.borderColor = '#E5E7EB';
                e.currentTarget.style.color = '#6B7280';
              }
            }}
          >
            {labels[d]}
          </button>
        );
      })}
    </div>
  );
}
