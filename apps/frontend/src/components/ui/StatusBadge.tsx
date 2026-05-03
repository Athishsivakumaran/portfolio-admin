import type { InvoiceStatus, BillStatus } from '@/types';

type Status = InvoiceStatus | BillStatus;

const styles: Record<Status, { bg: string; color: string; dot: string }> = {
  Draft:   { bg: '#F3F4F6', color: '#6B7280',  dot: '#9CA3AF' },
  Pending: { bg: '#FEF4E8', color: '#A8560A',  dot: '#A8560A' },
  Partial: { bg: '#EBF2FB', color: '#1B4F82',  dot: '#1B4F82' },
  Paid:    { bg: '#EAF4EF', color: '#1A6B4A',  dot: '#1A6B4A' },
  Overdue: { bg: '#FDF0EF', color: '#C13535',  dot: '#C13535' },
};

export function StatusBadge({ status }: { status: Status }) {
  const s = styles[status];
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '4px 10px', borderRadius: 20,
      fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap',
      backgroundColor: s.bg, color: s.color,
      letterSpacing: '0.1px',
    }}>
      <span style={{
        width: 5, height: 5, borderRadius: '50%',
        backgroundColor: s.dot, flexShrink: 0,
        display: 'inline-block',
      }} />
      {status}
    </span>
  );
}
