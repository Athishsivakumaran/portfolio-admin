'use client';
import { useState, useRef, useEffect } from 'react';
import { Settings2 } from 'lucide-react';
import { SANS } from '@/lib/fonts';
import type { SalesColumnKey } from '@/types';
import { SALES_REQUIRED_COLUMNS } from '@/types';

const ALL_COLUMNS: { key: SalesColumnKey; label: string }[] = [
  { key: 'invoice_number', label: 'Invoice #' },
  { key: 'date',           label: 'Date' },
  { key: 'due_date',       label: 'Due Date' },
  { key: 'customer_name',  label: 'Customer' },
  { key: 'gst_type',       label: 'GST Type' },
  { key: 'taxable_amount', label: 'Taxable' },
  { key: 'gst_amount',     label: 'GST' },
  { key: 'total_amount',   label: 'Total' },
  { key: 'received_amount',label: 'Received' },
  { key: 'balance',        label: 'Balance' },
  { key: 'status',         label: 'Status' },
  { key: 'prepared_by',    label: 'Prepared By' },
  { key: 'actions',        label: 'Actions' },
];

interface Props {
  visible: SalesColumnKey[];
  onChange: (next: SalesColumnKey[]) => void;
}

export function SalesColumnToggle({ visible, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const toggle = (key: SalesColumnKey) => {
    if (SALES_REQUIRED_COLUMNS.includes(key)) return;
    onChange(visible.includes(key) ? visible.filter(k => k !== key) : [...visible, key]);
  };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          fontFamily: SANS, fontSize: 12.5, padding: '6px 10px',
          borderRadius: 6, border: '1px solid #E5E7EB', background: '#FFF',
          color: '#4B5563', cursor: 'pointer',
          display: 'inline-flex', alignItems: 'center', gap: 5,
        }}
      >
        <Settings2 size={13} /> Columns
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', right: 0, zIndex: 30,
          background: '#FFF', border: '1px solid #E5E7EB', borderRadius: 8,
          boxShadow: '0 4px 12px rgba(0,0,0,0.08)', padding: 8, minWidth: 180,
        }}>
          {ALL_COLUMNS.map(col => {
            const isRequired = SALES_REQUIRED_COLUMNS.includes(col.key);
            const isVisible = visible.includes(col.key);
            return (
              <label key={col.key} style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '6px 8px', borderRadius: 4, cursor: isRequired ? 'not-allowed' : 'pointer',
                fontFamily: SANS, fontSize: 13, color: isRequired ? '#9CA3AF' : '#1A1D23',
              }}>
                <input
                  type="checkbox"
                  checked={isVisible}
                  disabled={isRequired}
                  onChange={() => toggle(col.key)}
                />
                {col.label} {isRequired && <span style={{ fontSize: 10, color: '#9CA3AF' }}>(required)</span>}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
