'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { SANS } from '@/lib/fonts';

const btnStyle = (disabled: boolean): React.CSSProperties => ({
  fontFamily: SANS,
  fontSize: 13,
  padding: '6px 10px',
  borderRadius: 6,
  border: '1px solid #E5E7EB',
  background: '#FFF',
  color: disabled ? '#D1D5DB' : '#4B5563',
  cursor: disabled ? 'not-allowed' : 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
});

const selectStyle: React.CSSProperties = {
  fontFamily: SANS,
  fontSize: 13,
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid #E5E7EB',
  background: '#FFF',
  cursor: 'pointer',
};

export function SalesPagination() {
  const { pagination, setPage, setPageSize } = useInvoiceStore();
  const { page, pageSize, totalCount } = pagination;

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalCount);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '12px 16px',
      borderTop: '1px solid #F3F4F6',
      fontFamily: SANS,
      fontSize: 13,
      color: '#6B7280',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span>Showing {from}–{to} of {totalCount}</span>
        <select
          value={pageSize}
          onChange={e => setPageSize(parseInt(e.target.value, 10) as 25 | 50 | 100)}
          style={selectStyle}
        >
          <option value={25}>25 / page</option>
          <option value={50}>50 / page</option>
          <option value={100}>100 / page</option>
        </select>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          onClick={() => setPage(page - 1)}
          disabled={page <= 1}
          style={btnStyle(page <= 1)}
        >
          <ChevronLeft size={14} /> Prev
        </button>
        <span style={{ padding: '0 8px' }}>Page {page} of {totalPages}</span>
        <button
          onClick={() => setPage(page + 1)}
          disabled={page >= totalPages}
          style={btnStyle(page >= totalPages)}
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
