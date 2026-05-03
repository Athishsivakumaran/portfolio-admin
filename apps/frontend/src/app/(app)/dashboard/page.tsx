'use client';
import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileText, ShoppingCart, ArrowDownLeft, ArrowUpRight,
} from 'lucide-react';
import { useInvoiceStore }  from '@/store/useInvoiceStore';
import { useBillStore }     from '@/store/useBillStore';
import { useReceiptStore }  from '@/store/useReceiptStore';
import { usePaymentStore }  from '@/store/usePaymentStore';
import { useCompanyStore }  from '@/store/useCompanyStore';
import { useCustomerStore } from '@/store/useCustomerStore';
import { useVendorStore }   from '@/store/useVendorStore';
import { Rupee }            from '@/components/ui/Rupee';
import { DurationFilter }   from '@/components/ui/DurationFilter';
import { StatusBadge }      from '@/components/ui/StatusBadge';
import { AmountCell }       from '@/components/ui/AmountCell';
import { Button }           from '@/components/ui/Button';
import { PageHeader }       from '@/components/layout/PageHeader';
import { NewInvoiceModal }  from '@/components/modals/NewInvoiceModal';
import { NewBillModal }     from '@/components/modals/NewBillModal';
import { NewReceiptModal }  from '@/components/modals/NewReceiptModal';
import { NewPaymentModal }  from '@/components/modals/NewPaymentModal';
import { daysDiff } from '@/lib/formatters';
import type { DurationType } from '@/types';

// ─── helpers ─────────────────────────────────────────────────────────────────

type DateRange = { from: Date | null; to: Date };

function getRange(d: DurationType): DateRange {
  const now = new Date();
  if (d === 'all')     return { from: null, to: now };
  if (d === 'month')   return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: now };
  if (d === 'quarter') {
    const q = Math.floor(now.getMonth() / 3);
    return { from: new Date(now.getFullYear(), q * 3, 1), to: now };
  }
  return { from: new Date(now.getFullYear(), 0, 1), to: now };
}

function getPrevRange(d: DurationType): DateRange | null {
  const now = new Date();
  if (d === 'all') return null;
  if (d === 'month') {
    return {
      from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
      to:   new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59),
    };
  }
  if (d === 'quarter') {
    const q     = Math.floor(now.getMonth() / 3);
    const pqs   = q === 0 ? 9 : (q - 1) * 3;
    const pqy   = q === 0 ? now.getFullYear() - 1 : now.getFullYear();
    return {
      from: new Date(pqy, pqs, 1),
      to:   new Date(pqy, pqs + 3, 0, 23, 59, 59),
    };
  }
  return {
    from: new Date(now.getFullYear() - 1, 0, 1),
    to:   new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59),
  };
}

function inRange(dateStr: string, r: DateRange): boolean {
  if (!r.from) return true;
  const d = new Date(dateStr);
  return d >= r.from && d <= r.to;
}

function inExactRange(dateStr: string, r: DateRange): boolean {
  if (!r.from) return false;
  const d = new Date(dateStr);
  return d >= r.from && d <= r.to;
}

function pct(curr: number, prev: number): number | null {
  if (prev === 0) return null;
  return ((curr - prev) / prev) * 100;
}

const changeLabel: Record<DurationType, string> = {
  month:   'vs last month',
  quarter: 'vs last quarter',
  year:    'vs last year',
  all:     '',
};

function fmtLarge(v: number): string {
  if (v >= 1e7) return `${(v / 1e7).toFixed(1)}Cr`;
  if (v >= 1e5) return `${(v / 1e5).toFixed(1)}L`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return v === 0 ? '0' : v.toFixed(0);
}

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function getLast6Months() {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    return { label: d.toLocaleString('default', { month: 'short' }), m: d.getMonth(), y: d.getFullYear() };
  });
}

// ─── inline components ────────────────────────────────────────────────────────

function MetricCard({
  label, value, valueColor, accentColor = '#1A6B4A', change, higherIsBetter = true, changeLbl, sub, isText, onClick,
}: {
  label: string;
  value: React.ReactNode;
  valueColor?: string;
  accentColor?: string;
  change?: number | null;
  higherIsBetter?: boolean;
  changeLbl?: string;
  sub?: string;
  isText?: boolean;
  onClick?: () => void;
}) {
  const isUp   = change != null && change >= 0;
  const isGood = higherIsBetter ? isUp : !isUp;

  return (
    <div
      onClick={onClick}
      style={{
        backgroundColor: '#FFFFFF',
        border: `1px solid ${accentColor}20`,
        borderRadius: 16,
        boxShadow: `0 1px 4px ${accentColor}14, 0 1px 2px rgba(0,0,0,0.04)`,
        padding: '20px',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >

      {/* Label */}
      <p style={{
        fontSize: 13,
        fontWeight: 500,
        color: '#6B7280',
        marginBottom: 12,
      }}>
        {label}
      </p>

      {/* Value — always JetBrains Mono for numbers; Plus Jakarta Sans for text-only values */}
      <p style={{
        fontFamily: "var(--font-dm-sans), 'DM Sans', system-ui, sans-serif",
        fontSize: isText ? 20 : 28,
        fontWeight: 700,
        letterSpacing: '-0.5px',
        color: valueColor ?? '#1A1D23',
        lineHeight: 1,
      }}>
        {value}
      </p>

      {/* Sub-row: change chip + label */}
      {(change != null || sub || changeLbl) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          {change != null && (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 3,
              fontSize: 12, fontWeight: 600,
              padding: '3px 8px', borderRadius: 20,
              backgroundColor: isGood ? '#EAF4EF' : '#FDF0EF',
              color: isGood ? '#1A6B4A' : '#C13535',
            }}>
              {isUp ? '↑' : '↓'} {Math.abs(change).toFixed(1)}%
            </span>
          )}
          {changeLbl && (
            <span style={{ fontSize: 12, color: '#9CA3AF' }}>{changeLbl}</span>
          )}
          {sub && !changeLbl && (
            <span style={{ fontSize: 12, color: '#9CA3AF' }}>{sub}</span>
          )}
        </div>
      )}
    </div>
  );
}

type ChartSeries = { name: string; data: number[]; color: string };

function LineChart({ labels, series }: { labels: string[]; series: ChartSeries[] }) {
  const all    = series.flatMap(s => s.data);
  const maxVal = Math.max(...all, 1);
  const n      = labels.length;
  const yMarks = [1, 0.75, 0.5, 0.25, 0];

  // Bar layout: equal groups, each bar takes a fraction of the group width
  const groupCount  = n;
  const barCount    = series.length;
  const groupW      = 100 / groupCount;
  const barPad      = groupW * 0.15;
  const barGap      = groupW * 0.04;
  const usableW     = groupW - barPad * 2 - barGap * (barCount - 1);
  const barW        = usableW / barCount;

  const barX = (gi: number, si: number) =>
    gi * groupW + barPad + si * (barW + barGap);
  const barH = (v: number) => (v / maxVal) * 100;
  const barY = (v: number) => 100 - barH(v);

  return (
    <div>
      <div className="relative flex gap-2">
        {/* Y-axis labels */}
        <div className="flex flex-col justify-between shrink-0 w-10 pr-1" style={{ height: 180 }}>
          {yMarks.map(t => (
            <span key={t} style={{ fontSize: 11, color: '#9CA3AF', lineHeight: 1, textAlign: 'right', fontFamily: 'var(--font-jetbrains), JetBrains Mono, monospace' }}>
              {fmtLarge(maxVal * t)}
            </span>
          ))}
        </div>

        {/* Chart SVG */}
        <div className="flex-1" style={{ height: 180, padding: '0 16px' }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
            {/* Grid */}
            {yMarks.map(t => (
              <line
                key={t}
                x1="0" y1={100 - t * 100}
                x2="100" y2={100 - t * 100}
                stroke="#F0EEE8" strokeWidth="0.5"
                vectorEffect="non-scaling-stroke"
              />
            ))}

            {/* Bars */}
            {labels.map((_, gi) =>
              series.map((s, si) => (
                <rect
                  key={`${s.name}-${gi}`}
                  x={barX(gi, si)}
                  y={barY(s.data[gi])}
                  width={barW}
                  height={barH(s.data[gi])}
                  fill={s.color}
                  fillOpacity="0.85"
                  rx="0.8"
                  vectorEffect="non-scaling-stroke"
                />
              ))
            )}
          </svg>
        </div>
      </div>

      {/* X-axis labels */}
      <div className="ml-12 flex justify-between mt-2" style={{ padding: '0 16px' }}>
        {labels.map(l => (
          <span key={l} style={{ fontSize: 11, color: '#9CA3AF' }}>{l}</span>
        ))}
      </div>
    </div>
  );
}

type InsightType = 'danger' | 'warning' | 'info' | 'positive';

const insightDot: Record<InsightType, string> = {
  danger:   '#C13535',
  warning:  '#A8560A',
  info:     '#1B4F82',
  positive: '#1A6B4A',
};

function InsightItem({ type, title, desc, href }: { type: InsightType; title: string; desc: React.ReactNode; href?: string }) {
  const dotColor = insightDot[type];
  const router = useRouter();
  const clickable = !!href;
  return (
    <div
      className={`flex items-start gap-3 transition-colors duration-100${clickable ? ' cursor-pointer' : ''}`}
      style={{ padding: '8px 0' }}
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = clickable ? '#F9FAFB' : 'transparent'; }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
      onClick={() => { if (href) router.push(href); }}
    >
      <div style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: dotColor, marginTop: 5, flexShrink: 0 }} />
      <div className="min-w-0">
        <p style={{ fontSize: 13, fontWeight: 600, color: '#1A1D23', lineHeight: 1.3 }}>{title}</p>
        <p style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{desc}</p>
      </div>
    </div>
  );
}

function Card({
  title, description, action, children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
      <div className="flex items-center justify-between" style={{ padding: '16px 20px', borderBottom: '1px solid #F3F4F6' }}>
        <div>
          <p style={{ fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>{title}</p>
          {description && <p style={{ fontSize: 12, color: '#9CA3AF', marginTop: 2 }}>{description}</p>}
        </div>
        {action}
      </div>
      <div style={{ padding: '4px 20px 12px' }}>{children}</div>
    </div>
  );
}

function Th({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' }) {
  return (
    <th style={{
      fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px',
      color: '#9CA3AF', padding: '10px 12px 10px 0',
      textAlign: align, whiteSpace: 'nowrap', borderBottom: '1px solid #F3F4F6',
    }}>
      {children}
    </th>
  );
}

function Tr({ children }: { children: React.ReactNode }) {
  return (
    <tr
      style={{ borderBottom: '1px solid #F3F4F6', cursor: 'pointer' }}
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F9FAFB'; }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
    >
      {children}
    </tr>
  );
}

function EmptyRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} style={{ padding: '40px 24px', textAlign: 'center', fontSize: 13, color: '#9CA3AF' }}>
        Nothing here yet
      </td>
    </tr>
  );
}

// ─── page ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { chartInvoices: invoices, fetchInvoicesForCharts } = useInvoiceStore();
  const { bills,     fetchBills     } = useBillStore();
  const { receipts,  fetchReceipts  } = useReceiptStore();
  const { payments,  fetchPayments  } = usePaymentStore();
  const { customers, fetchCustomers } = useCustomerStore();
  const { vendors,   fetchVendors   } = useVendorStore();
  const { company }                   = useCompanyStore();
  const router = useRouter();

  const [duration,   setDuration]   = useState<DurationType>('month');
  const [chartView,  setChartView]  = useState<'revenue' | 'cashflow'>('revenue');
  const [showInvoice,  setShowInvoice]  = useState(false);
  const [showBill,     setShowBill]     = useState(false);
  const [showReceipt,  setShowReceipt]  = useState(false);
  const [showPayment,  setShowPayment]  = useState(false);

  useEffect(() => {
    if (!company?.id) return;
    fetchInvoicesForCharts(company.id);
    fetchBills(company.id);
    fetchReceipts(company.id);
    fetchPayments(company.id);
    fetchCustomers(company.id);
    fetchVendors(company.id);
  }, [company?.id, fetchInvoicesForCharts, fetchBills, fetchReceipts, fetchPayments, fetchCustomers, fetchVendors]);

  // ── date ranges ──────────────────────────────────────────────────────────
  const range     = useMemo(() => getRange(duration),     [duration]);
  const prevRange = useMemo(() => getPrevRange(duration), [duration]);
  const cLabel    = changeLabel[duration];

  // ── current-period filtered ───────────────────────────────────────────────
  const curInvoices  = useMemo(() => invoices.filter(i  => inRange(i.date,  range)), [invoices,  range]);
  const curBills     = useMemo(() => bills.filter(b     => inRange(b.date,  range)), [bills,     range]);
  const curReceipts  = useMemo(() => receipts.filter(r  => inRange(r.date,  range)), [receipts,  range]);
  const curPayments  = useMemo(() => payments.filter(p  => inRange(p.date,  range)), [payments,  range]);

  // ── prev-period filtered ──────────────────────────────────────────────────
  const prevInvoices = useMemo(() => prevRange ? invoices.filter(i => inExactRange(i.date, prevRange)) : [], [invoices,  prevRange]);
  const prevBills    = useMemo(() => prevRange ? bills.filter(b    => inExactRange(b.date, prevRange)) : [], [bills,     prevRange]);
  const prevReceipts = useMemo(() => prevRange ? receipts.filter(r => inExactRange(r.date, prevRange)) : [], [receipts,  prevRange]);
  const prevPayments = useMemo(() => prevRange ? payments.filter(p => inExactRange(p.date, prevRange)) : [], [payments,  prevRange]);

  // ── metric values (current) ───────────────────────────────────────────────
  const sales       = useMemo(() => curInvoices.reduce((s, i) => s + i.total_amount,  0), [curInvoices]);
  const expenses    = useMemo(() => curBills.reduce((s, b)    => s + b.total_amount,  0), [curBills]);
  const margin      = sales > 0 ? ((sales - expenses) / sales) * 100 : null;

  const totalNetIn  = useMemo(() => curReceipts.reduce((s, r) => s + r.net_received, 0), [curReceipts]);
  const totalNetOut = useMemo(() => curPayments.reduce((s, p) => s + p.net_paid,     0), [curPayments]);
  const cashBalance = totalNetIn - totalNetOut;

  const receivables = useMemo(
    () => invoices.filter(i => i.status !== 'Paid' && i.status !== 'Draft')
                  .reduce((s, i) => s + (i.total_amount - i.received_amount - (i.credited_amount ?? 0)), 0),
    [invoices],
  );
  const payables = useMemo(
    () => bills.filter(b => b.status !== 'Paid')
               .reduce((s, b) => s + (b.total_amount - b.paid_amount), 0),
    [bills],
  );

  const gstOutput  = useMemo(() => curInvoices.reduce((s, i) => s + i.gst_amount, 0), [curInvoices]);
  const gstItc     = useMemo(() => curBills.reduce((s, b)    => s + b.gst_amount, 0), [curBills]);
  const netGst     = gstOutput - gstItc;

  const overdueInvoices = useMemo(() => invoices.filter(i => i.status === 'Overdue'), [invoices]);
  const overdueBills    = useMemo(() => bills.filter(b    => b.status === 'Overdue'), [bills]);
  const compliance = overdueInvoices.length > 5 || overdueBills.length > 3
    ? { text: 'At Risk', color: 'text-red-600', sub: `${overdueInvoices.length + overdueBills.length} overdue items` }
    : overdueInvoices.length > 0 || overdueBills.length > 0
    ? { text: 'Review',   color: 'text-amber-600', sub: `${overdueInvoices.length + overdueBills.length} item${overdueInvoices.length + overdueBills.length > 1 ? 's' : ''} need attention` }
    : { text: 'On Track', color: 'text-green-600', sub: 'No overdue obligations' };

  // ── metric changes ────────────────────────────────────────────────────────
  const prevSales    = useMemo(() => prevInvoices.reduce((s, i) => s + i.total_amount, 0), [prevInvoices]);
  const prevExpenses = useMemo(() => prevBills.reduce((s, b)    => s + b.total_amount, 0), [prevBills]);
  const prevNetIn    = useMemo(() => prevReceipts.reduce((s, r) => s + r.net_received, 0), [prevReceipts]);
  const prevNetOut   = useMemo(() => prevPayments.reduce((s, p) => s + p.net_paid,    0), [prevPayments]);
  const prevCash     = prevNetIn - prevNetOut;

  const salesChange    = prevRange ? pct(sales,    prevSales)    : null;
  const expensesChange = prevRange ? pct(expenses, prevExpenses) : null;
  const cashChange     = prevRange ? pct(cashBalance, prevCash)  : null;

  // ── chart data (last 6 months) ────────────────────────────────────────────
  const chartMonths = useMemo(() => getLast6Months(), []);

  const chartData = useMemo(() => chartMonths.map(({ m, y }) => {
    const fi = invoices.filter(i => { const d = new Date(i.date); return d.getMonth() === m && d.getFullYear() === y; });
    const fb = bills.filter(b    => { const d = new Date(b.date); return d.getMonth() === m && d.getFullYear() === y; });
    const fr = receipts.filter(r => { const d = new Date(r.date); return d.getMonth() === m && d.getFullYear() === y; });
    const fp = payments.filter(p => { const d = new Date(p.date); return d.getMonth() === m && d.getFullYear() === y; });
    return {
      revenue:  fi.reduce((s, i) => s + i.total_amount, 0),
      expenses: fb.reduce((s, b) => s + b.total_amount, 0),
      inflow:   fr.reduce((s, r) => s + r.net_received, 0),
      outflow:  fp.reduce((s, p) => s + p.net_paid, 0),
    };
  }), [invoices, bills, receipts, payments, chartMonths]);

  const revenueChartSeries: ChartSeries[] = [
    { name: 'Revenue',  data: chartData.map(d => d.revenue),  color: '#1A6B4A' },
    { name: 'Expenses', data: chartData.map(d => d.expenses), color: '#C13535' },
  ];
  const cashflowChartSeries: ChartSeries[] = [
    { name: 'Inflow',  data: chartData.map(d => d.inflow),  color: '#1A6B4A' },
    { name: 'Outflow', data: chartData.map(d => d.outflow), color: '#A8560A' },
  ];
  const activeSeries = chartView === 'revenue' ? revenueChartSeries : cashflowChartSeries;
  const chartLabels  = chartMonths.map(m => m.label);

  // ── malformed GSTIN counts ───────────────────────────────────────────────
  const badCustomerGstinCount = useMemo(() => {
    return customers.filter(c => {
      const g = (c.gstin ?? '').trim().toUpperCase();
      return g.length > 0 && !GSTIN_RE.test(g);
    }).length;
  }, [customers]);
  const badVendorGstinCount = useMemo(() => {
    return vendors.filter(v => {
      const g = (v.gstin ?? '').trim().toUpperCase();
      return g.length > 0 && !GSTIN_RE.test(g);
    }).length;
  }, [vendors]);

  // ── insights ──────────────────────────────────────────────────────────────
  const insights = useMemo(() => {
    const list: { type: InsightType; title: string; desc: React.ReactNode; href?: string }[] = [];

    if (salesChange !== null && salesChange < -10)
      list.push({ type: 'warning', title: 'Revenue declining', desc: `Sales dropped ${Math.abs(salesChange).toFixed(0)}% vs previous period — review pipeline` });
    if (salesChange !== null && salesChange > 15)
      list.push({ type: 'positive', title: 'Revenue growing strongly', desc: `Sales up ${salesChange.toFixed(0)}% vs previous period` });

    if (expensesChange !== null && expensesChange > 10)
      list.push({ type: 'warning', title: `Expenses up ${expensesChange.toFixed(0)}%`, desc: 'Expenses increased this period — review cost categories' });

    const longOverdue = invoices.filter(i =>
      i.status !== 'Paid' && i.status !== 'Draft' && i.due_date && daysDiff(i.due_date) > 45
    );
    if (longOverdue.length > 0) {
      const amt = longOverdue.reduce((s, i) => s + (i.total_amount - i.received_amount - (i.credited_amount ?? 0)), 0);
      list.push({ type: 'danger', title: `${longOverdue.length} receivable${longOverdue.length > 1 ? 's' : ''} overdue 45+ days`, desc: <><Rupee />{amt.toLocaleString('en-IN')} pending — follow up immediately</> });
    }

    if (overdueInvoices.length > 0 && !longOverdue.length)
      list.push({ type: 'warning', title: `${overdueInvoices.length} overdue invoice${overdueInvoices.length > 1 ? 's' : ''}`, desc: 'Chase outstanding payments to improve cash flow' });

    if (overdueBills.length > 0)
      list.push({ type: 'warning', title: `${overdueBills.length} overdue vendor bill${overdueBills.length > 1 ? 's' : ''}`, desc: 'Pay overdue bills to maintain vendor relationships' });

    if (netGst > 5000)
      list.push({ type: 'info', title: 'GST payable outstanding', desc: <>Net GST of <Rupee />{netGst.toLocaleString('en-IN')} for the period — verify filing deadline</> });

    if (sales > 0 && expenses / sales > 0.85)
      list.push({ type: 'warning', title: 'High expense ratio', desc: `Expenses at ${((expenses / sales) * 100).toFixed(0)}% of revenue — review cost structure` });

    if (badCustomerGstinCount > 0)
      list.push({
        type: 'warning',
        title: `${badCustomerGstinCount} customer${badCustomerGstinCount === 1 ? '' : 's'} with malformed GSTIN`,
        desc: 'Clean these up to keep GSTR-1 filings accurate · click to fix',
        href: '/customers?filter=malformed_gstin',
      });

    if (badVendorGstinCount > 0)
      list.push({
        type: 'warning',
        title: `${badVendorGstinCount} vendor${badVendorGstinCount === 1 ? '' : 's'} with malformed GSTIN`,
        desc: 'Clean these up to keep GSTR-2 reconciliation accurate · click to fix',
        href: '/vendors?filter=malformed_gstin',
      });

    if (list.length === 0)
      list.push({ type: 'positive', title: 'All clear', desc: 'No critical items need attention for the selected period' });

    return list.slice(0, 5);
  }, [invoices, salesChange, expensesChange, overdueInvoices, overdueBills, netGst, sales, expenses, badCustomerGstinCount, badVendorGstinCount]);

  // ── recent activity ───────────────────────────────────────────────────────
  const recentInvoices = useMemo(
    () => [...invoices].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5),
    [invoices],
  );
  const recentReceipts = useMemo(
    () => [...receipts].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5),
    [receipts],
  );

  const cid = company?.id ?? '';

  const overdueCount = overdueInvoices.length + overdueBills.length;

  // ─── render ────────────────────────────────────────────────────────────────
  return (
    <>
      {/* ── Header with Quick Actions ──────────────────────────────────────── */}
      <PageHeader title="Dashboard">
        <Button variant="secondary" size="sm" onClick={() => setShowInvoice(true)}>
          <FileText size={12} /> Invoice
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setShowBill(true)}>
          <ShoppingCart size={12} /> Bill
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setShowReceipt(true)}>
          <ArrowDownLeft size={12} /> Receipt
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setShowPayment(true)}>
          <ArrowUpRight size={12} /> Payment
        </Button>
      </PageHeader>

      <div className="px-6 py-5 max-w-[1400px]" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* ── Period selector row ──────────────────────────────────────────── */}
        <div className="flex items-center justify-between">
          <h1 style={{ fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif', fontSize: 20, fontWeight: 700, color: '#1A1D23', letterSpacing: '-0.4px' }}>Business Overview</h1>
          <DurationFilter value={duration} onChange={setDuration} />
        </div>

        {/* ── KPI Row 1 — Business Performance ──────────────────────────── */}
        <div>
          <p style={{ fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif', fontSize: 11, fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 8 }}>
            Business Performance
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <MetricCard
              label="Total Sales"
              accentColor="#1A6B4A"
              value={<><Rupee />{Math.round(sales).toLocaleString('en-IN')}</>}
              valueColor="#1A6B4A"
              change={salesChange}
              higherIsBetter
              changeLbl={cLabel || undefined}
              sub={`${curInvoices.length} invoice${curInvoices.length !== 1 ? 's' : ''}`}
            />
            <MetricCard
              label="Total Expenses"
              accentColor="#A8560A"
              value={<><Rupee />{Math.round(expenses).toLocaleString('en-IN')}</>}
              valueColor="#A8560A"
              change={expensesChange}
              higherIsBetter={false}
              changeLbl={cLabel || undefined}
              sub={`${curBills.length} bill${curBills.length !== 1 ? 's' : ''}`}
            />
            <MetricCard
              label="Gross Margin"
              accentColor="#6B21A8"
              value={margin != null ? `${margin.toFixed(1)}%` : '—'}
              valueColor={margin == null ? '#1A1D23' : margin >= 0 ? '#1A6B4A' : '#C13535'}
              sub="Revenue minus expenses"
              isText
            />
            <MetricCard
              label="Cash & Bank"
              accentColor="#1B4F82"
              value={<><Rupee />{Math.abs(Math.round(cashBalance)).toLocaleString('en-IN')}</>}
              valueColor={cashBalance < 0 ? '#A8560A' : '#1A6B4A'}
              change={cashChange}
              higherIsBetter
              changeLbl={cashBalance < 0 ? '(Dr)' : cLabel || undefined}
            />
          </div>
        </div>

        {/* ── KPI Row 2 — Obligations ──────────────────────────────────── */}
        <div>
          <p style={{ fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif', fontSize: 11, fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 8 }}>
            Obligations
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <MetricCard
              label="Outstanding Receivables"
              accentColor="#1B4F82"
              value={<><Rupee />{Math.round(receivables).toLocaleString('en-IN')}</>}
              valueColor="#1B4F82"
              sub={overdueInvoices.length > 0 ? `${overdueInvoices.length} overdue` : 'All current'}
            />
            <MetricCard
              label="Outstanding Payables"
              accentColor="#C13535"
              value={<><Rupee />{Math.round(payables).toLocaleString('en-IN')}</>}
              valueColor="#C13535"
              sub={overdueBills.length > 0 ? `${overdueBills.length} overdue` : 'All current'}
            />
            <MetricCard
              label="GST Payable"
              accentColor="#A8560A"
              value={<><Rupee />{Math.round(Math.max(netGst, 0)).toLocaleString('en-IN')}</>}
              valueColor={netGst > 0 ? '#A8560A' : '#1A6B4A'}
              sub={netGst <= 0 ? `ITC Credit ₹${Math.round(Math.abs(netGst)).toLocaleString('en-IN')}` : `Output ₹${Math.round(gstOutput).toLocaleString('en-IN')} · ITC ₹${Math.round(gstItc).toLocaleString('en-IN')}`}
            />
            <MetricCard
              label="Compliance"
              accentColor={overdueCount > 0 ? '#C13535' : '#1A6B4A'}
              value={compliance.text}
              valueColor={overdueCount > 0 ? '#A8560A' : '#1A6B4A'}
              sub={compliance.sub}
              isText
            />
          </div>
        </div>

        {/* ── Chart + Needs Attention ───────────────────────────────────── */}
        <div className="pk-grid-3-2" style={{ gap: 14 }}>
          {/* Chart — 60% */}
          <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', padding: 18 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 16 }}>
              <div>
                <p style={{ fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif', fontSize: 13, fontWeight: 700, color: '#1A1D23' }}>Financial Overview</p>
                <p style={{ fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif', fontSize: 11.5, color: '#9CA3AF', marginTop: 2 }}>Last 6 months</p>
              </div>
              <div style={{ display: 'flex', gap: 4, backgroundColor: '#F3F4F6', padding: 3, borderRadius: 6 }}>
                {(['revenue', 'cashflow'] as const).map(v => (
                  <button
                    key={v}
                    onClick={() => setChartView(v)}
                    style={{
                      padding: '6px 12px', borderRadius: 4, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                      border: 'none',
                      backgroundColor: chartView === v ? '#FFFFFF' : 'transparent',
                      color: chartView === v ? '#1A1D23' : '#6B7280',
                      boxShadow: chartView === v ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    }}
                  >
                    {v === 'revenue' ? 'Revenue vs Expenses' : 'Cash Flow'}
                  </button>
                ))}
              </div>
            </div>

            {/* Legend */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
              {activeSeries.map(s => (
                <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ display: 'inline-block', width: 14, height: 2, borderRadius: 2, backgroundColor: s.color }} />
                  <span style={{ fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif', fontSize: 11, color: '#6B7280' }}>{s.name}</span>
                </div>
              ))}
            </div>

            <LineChart labels={chartLabels} series={activeSeries} />

          </div>

          {/* Needs Attention — 40% */}
          <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <p style={{ fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif', fontSize: 13, fontWeight: 700, color: '#1A1D23' }}>Needs attention</p>
              {insights.filter(i => i.type !== 'positive').length > 0 && (
                <span style={{ backgroundColor: '#C13535', color: 'white', fontSize: 9.5, fontWeight: 700, padding: '1px 6px', borderRadius: 10, fontFamily: 'var(--font-jetbrains), JetBrains Mono, monospace' }}>
                  {insights.filter(i => i.type !== 'positive').length}
                </span>
              )}
            </div>
            <div>
              {insights.map((item, i) => (
                <InsightItem key={i} {...item} />
              ))}
            </div>
          </div>
        </div>

        {/* ── Recent Invoices + Recent Receipts ────────────────────────────── */}
        <div className="pk-grid-2" style={{ gap: 14 }}>
          <Card title="Recent Invoices" action={
            <button onClick={() => router.push('/sales')} style={{ fontSize: 12, color: '#1A6B4A', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif' }}>View all →</button>
          }>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Customer</Th>
                  <Th>Invoice #</Th>
                  <Th align="right">Amount</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {recentInvoices.map(inv => (
                  <Tr key={inv.id}>
                    <td style={{ padding: '10px 12px 10px 0', fontSize: 13, fontWeight: 500, color: '#1A1D23', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{inv.customer_name}</td>
                    <td style={{ padding: '10px 12px 10px 0', fontSize: 12.5, fontFamily: 'var(--font-jetbrains), JetBrains Mono, monospace', color: '#9CA3AF' }}>{inv.invoice_number}</td>
                    <td style={{ padding: '10px 12px 10px 0', textAlign: 'right' }}><AmountCell amount={inv.total_amount} /></td>
                    <td style={{ padding: '10px 0' }}><StatusBadge status={inv.status} /></td>
                  </Tr>
                ))}
                {recentInvoices.length === 0 && <EmptyRow cols={4} />}
              </tbody>
            </table>
          </Card>

          <Card title="Recent Receipts" action={
            <button onClick={() => router.push('/receipts')} style={{ fontSize: 12, color: '#1A6B4A', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-dm-sans), Plus Jakarta Sans, sans-serif' }}>View all →</button>
          }>
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Receipt #</Th>
                  <Th>Customer</Th>
                  <Th align="right">Amount</Th>
                  <Th>Mode</Th>
                </tr>
              </thead>
              <tbody>
                {recentReceipts.map(r => (
                  <Tr key={r.id}>
                    <td style={{ padding: '10px 12px 10px 0', fontSize: 12.5, fontFamily: 'var(--font-jetbrains), JetBrains Mono, monospace', color: '#9CA3AF' }}>{r.receipt_number}</td>
                    <td style={{ padding: '10px 12px 10px 0', fontSize: 13, fontWeight: 500, color: '#1A1D23', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.customer_name}</td>
                    <td style={{ padding: '10px 12px 10px 0', textAlign: 'right' }}><AmountCell amount={r.net_received} color="green" /></td>
                    <td style={{ padding: '10px 0', fontSize: 12.5, color: '#6B7280' }}>{r.payment_mode}</td>
                  </Tr>
                ))}
                {recentReceipts.length === 0 && <EmptyRow cols={4} />}
              </tbody>
            </table>
          </Card>
        </div>

      </div>

      {/* ── Modals ──────────────────────────────────────────────────────────── */}
      <NewInvoiceModal isOpen={showInvoice} onClose={() => setShowInvoice(false)} companyId={cid} />
      <NewBillModal    isOpen={showBill}    onClose={() => setShowBill(false)}    companyId={cid} />
      <NewReceiptModal isOpen={showReceipt} onClose={() => setShowReceipt(false)} companyId={cid} />
      <NewPaymentModal isOpen={showPayment} onClose={() => setShowPayment(false)} companyId={cid} />
    </>
  );
}
