'use client';
import { RotateCcw } from 'lucide-react';
import { SANS } from '@/lib/fonts';

interface DateRangeFilterProps {
  from: string;
  to: string;
  onFromChange: (v: string) => void;
  onToChange: (v: string) => void;
  onReset: () => void;
}

const inputStyle: React.CSSProperties = {
  fontFamily: SANS,
  fontSize: 12.5,
  color: '#1A1D23',
  padding: '6px 9px',
  border: '1px solid #E5E7EB',
  borderRadius: 10,
  backgroundColor: '#FFFFFF',
  outline: 'none',
  cursor: 'pointer',
};

export function DateRangeFilter({ from, to, onFromChange, onToChange, onReset }: DateRangeFilterProps) {
  const isActive = !!from || !!to;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <label style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#9CA3AF' }}>From</label>
      <input
        type="date"
        value={from}
        onChange={e => onFromChange(e.target.value)}
        style={inputStyle}
        onFocus={e => { e.currentTarget.style.borderColor = '#1A6B4A'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(26,107,74,0.08)'; }}
        onBlur={e => { e.currentTarget.style.borderColor = '#E5E7EB'; e.currentTarget.style.boxShadow = 'none'; }}
      />
      <label style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#9CA3AF' }}>To</label>
      <input
        type="date"
        value={to}
        onChange={e => onToChange(e.target.value)}
        style={inputStyle}
        onFocus={e => { e.currentTarget.style.borderColor = '#1A6B4A'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(26,107,74,0.08)'; }}
        onBlur={e => { e.currentTarget.style.borderColor = '#E5E7EB'; e.currentTarget.style.boxShadow = 'none'; }}
      />
      {isActive && (
        <button
          onClick={onReset}
          title="Reset date filter"
          style={{
            fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 4,
            fontSize: 12, fontWeight: 600, color: '#6B7280',
            padding: '6px 10px', borderRadius: 10, border: '1px solid #E5E7EB',
            backgroundColor: '#FFFFFF', cursor: 'pointer',
            transition: 'all 0.12s',
          }}
          onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#FDF0EF'; e.currentTarget.style.color = '#C13535'; e.currentTarget.style.borderColor = '#C13535'; }}
          onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#FFFFFF'; e.currentTarget.style.color = '#6B7280'; e.currentTarget.style.borderColor = '#E5E7EB'; }}
        >
          <RotateCcw size={11} /> Reset
        </button>
      )}
    </div>
  );
}
