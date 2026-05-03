'use client';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { Rupee } from '@/components/ui/Rupee';
import { SANS } from '@/lib/fonts';

const cardStyle: React.CSSProperties = {
  background: '#FFF',
  border: '1px solid #E5E7EB',
  borderRadius: 14,
  padding: '16px 18px',
  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
  fontFamily: SANS,
  flex: 1,
  minWidth: 200,
};

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  color: '#6B7280',
  textTransform: 'uppercase',
  letterSpacing: 0.4,
};

const valueStyle: React.CSSProperties = {
  fontSize: 22,
  fontWeight: 700,
  color: '#1A1D23',
  marginTop: 6,
  fontVariantNumeric: 'tabular-nums',
};

const sublineStyle: React.CSSProperties = {
  fontSize: 11,
  color: '#9CA3AF',
  marginTop: 4,
};

const inr = (n: number): React.ReactNode => <><Rupee />{Math.round(n).toLocaleString('en-IN')}</>;

export function SalesKPIs() {
  const { kpis } = useInvoiceStore();

  const cards: { label: string; value: React.ReactNode; color: string; subline?: React.ReactNode }[] = [
    {
      label: 'Total Invoiced',
      value: inr(kpis.total_invoiced),
      color: '#1A1D23',
    },
    {
      label: 'Collected',
      value: inr(kpis.collected),
      color: '#1A6B4A',
    },
    {
      label: 'Outstanding',
      value: inr(kpis.outstanding),
      color: '#1B4F82',
      subline: (() => {
        const parts: React.ReactNode[] = [];
        if (kpis.overdue_count > 0) {
          parts.push(<span key="overdue">{inr(kpis.overdue)} overdue ({kpis.overdue_count})</span>);
        } else {
          parts.push(<span key="no-overdue">No overdue</span>);
        }
        if (kpis.credits_applied > 0) {
          parts.push(<span key="credits">{inr(kpis.credits_applied)} credits applied</span>);
        }
        return parts.reduce<React.ReactNode[]>((acc, el, i) => {
          if (i > 0) acc.push(<span key={`sep-${i}`}> · </span>);
          acc.push(el);
          return acc;
        }, []);
      })(),
    },
    {
      label: 'GST Output',
      value: inr(kpis.gst_output),
      color: '#A8560A',
    },
  ];

  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      {cards.map(c => (
        <div key={c.label} style={cardStyle}>
          <div style={labelStyle}>{c.label}</div>
          <div style={{ ...valueStyle, color: c.color }}>{c.value}</div>
          {c.subline && <div style={sublineStyle}>{c.subline}</div>}
        </div>
      ))}
    </div>
  );
}
