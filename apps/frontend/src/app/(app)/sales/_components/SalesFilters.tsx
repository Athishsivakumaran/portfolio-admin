'use client';
import { Search } from 'lucide-react';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { SANS } from '@/lib/fonts';
import type { InvoiceStatus, DatePreset } from '@/types';

const STATUS_TABS: (InvoiceStatus | 'All')[] = ['All', 'Draft', 'Pending', 'Partial', 'Paid', 'Overdue'];

const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'today',      label: 'Today' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_fy',    label: 'This FY' },
  { value: 'custom',     label: 'Custom' },
];

const tabStyle = (active: boolean): React.CSSProperties => ({
  fontFamily: SANS,
  fontSize: 12.5,
  fontWeight: 600,
  padding: '6px 12px',
  borderRadius: 20,
  border: '1px solid ' + (active ? '#1A6B4A' : '#E5E7EB'),
  background: active ? '#1A6B4A' : '#FFF',
  color: active ? '#FFF' : '#4B5563',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  transition: 'all 0.12s',
});

const inputStyle: React.CSSProperties = {
  fontFamily: SANS,
  fontSize: 13,
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid #E5E7EB',
  outline: 'none',
  background: '#FFF',
};

export function SalesFilters() {
  const { filters, filterCounts, setFilters } = useInvoiceStore();

  const counts: Record<string, number> = {
    All: filterCounts.all,
    Draft: filterCounts.draft,
    Pending: filterCounts.pending,
    Partial: filterCounts.partial,
    Paid: filterCounts.paid,
    Overdue: filterCounts.overdue,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Row 1: Search + status tabs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', minWidth: 240 }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#9CA3AF' }} />
          <input
            type="text"
            value={filters.search}
            placeholder="Search customer or invoice…"
            onChange={e => setFilters({ search: e.target.value })}
            style={{ ...inputStyle, paddingLeft: 34, width: '100%' }}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {STATUS_TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setFilters({ status: tab })}
              style={tabStyle(filters.status === tab)}
            >
              {tab} <span style={{ opacity: 0.7, marginLeft: 2 }}>({counts[tab] ?? 0})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Row 2: Date preset + custom range */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <select
          value={filters.datePreset}
          onChange={e => setFilters({ datePreset: e.target.value as DatePreset })}
          style={{ ...inputStyle, cursor: 'pointer' }}
        >
          {DATE_PRESETS.map(p => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>

        {filters.datePreset === 'custom' && (
          <>
            <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6B7280' }}>From</span>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={e => setFilters({ dateFrom: e.target.value })}
              style={inputStyle}
            />
            <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6B7280' }}>To</span>
            <input
              type="date"
              value={filters.dateTo}
              onChange={e => setFilters({ dateTo: e.target.value })}
              style={inputStyle}
            />
          </>
        )}
      </div>
    </div>
  );
}
