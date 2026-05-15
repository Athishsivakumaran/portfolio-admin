'use client';
import { useEffect, useState } from 'react';
import { Plus, Download, ChevronUp, ChevronDown } from 'lucide-react';
import { usePaymentStore } from '@/store/usePaymentStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { SummaryStrip } from '@/components/ui/SummaryStrip';
import { AmountCell } from '@/components/ui/AmountCell';
import { Button } from '@/components/ui/Button';
import { FilterBar } from '@/components/ui/FilterBar';
import { DateRangeFilter } from '@/components/ui/DateRangeFilter';
import { PageHeader } from '@/components/layout/PageHeader';
import { NewPaymentModal } from '@/components/modals/NewPaymentModal';
import { PaymentDetailModal } from '@/components/modals/PaymentDetailModal';
import { formatDate } from '@/lib/formatters';
import { SANS, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';
import { downloadStyledExcel } from '@/lib/excelExport';
import type { Payment, PaymentMode } from '@/types';

type SortField = 'date' | 'payment_number' | 'vendor_name' | 'amount' | 'net_paid';
type SortDir = 'asc' | 'desc';

const MODES: (PaymentMode | 'All')[] = ['All', 'NEFT', 'IMPS', 'UPI', 'Cash', 'Cheque'];

const TypeBadge = ({ type }: { type: string }) => (
  <span style={{
    fontFamily: SANS, display: 'inline-flex', alignItems: 'center',
    padding: '2.5px 8px', borderRadius: 20, fontSize: 10.5, fontWeight: 700,
    backgroundColor: type === 'bill' ? '#EAF4EF' : '#F3F4F6',
    color: type === 'bill' ? '#1A6B4A' : '#5F5E5A',
  }}>
    {type === 'bill' ? 'Vs Bill' : 'Standalone'}
  </span>
);

function SortHeader({
  label,
  field,
  sortField,
  sortDir,
  onToggle,
  align = 'left',
}: {
  label: string;
  field: SortField;
  sortField: SortField;
  sortDir: SortDir;
  onToggle: (field: SortField) => void;
  align?: 'left' | 'right';
}) {
  const active = sortField === field;
  return (
    <th
      style={{ ...(align === 'right' ? thRight : thBase), cursor: 'pointer', userSelect: 'none' }}
      onClick={() => onToggle(field)}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
        {label}
        {active && (sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
      </span>
    </th>
  );
}

export default function PaymentsPage() {
  const { payments, fetchPayments } = usePaymentStore();
  const { company } = useCompanyStore();
  const [search, setSearch]         = useState('');
  const [modeFilter, setModeFilter] = useState<PaymentMode | 'All'>('All');
  const [dateFrom, setDateFrom]     = useState('');
  const [dateTo, setDateTo]         = useState('');
  const [showNew, setShowNew]       = useState(false);
  const [detailPayment, setDetailPayment] = useState<Payment | null>(null);
  const [sortField, setSortField]   = useState<SortField>('payment_number');
  const [sortDir, setSortDir]       = useState<SortDir>('desc');

  useEffect(() => { if (company?.id) fetchPayments(company.id); }, [fetchPayments, company?.id]);
  useEffect(() => { setSortField('payment_number'); setSortDir('desc'); }, []);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir(field === 'date' || field === 'payment_number' ? 'desc' : 'asc'); }
  };

  const filtered = payments.filter(p => {
    const matchSearch = !search ||
      p.vendor_name.toLowerCase().includes(search.toLowerCase()) ||
      p.payment_number.toLowerCase().includes(search.toLowerCase());
    const matchMode = modeFilter === 'All' || p.payment_mode === modeFilter;
    const matchFrom = !dateFrom || p.date >= dateFrom;
    const matchTo = !dateTo || p.date <= dateTo;
    return matchSearch && matchMode && matchFrom && matchTo;
  }).sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    let av: string | number, bv: string | number;
    switch (sortField) {
      case 'date':            av = a.date;            bv = b.date;            break;
      case 'payment_number':  av = a.payment_number;  bv = b.payment_number;  break;
      case 'vendor_name':     av = a.vendor_name;     bv = b.vendor_name;     break;
      case 'amount':          av = a.amount;          bv = b.amount;          break;
      case 'net_paid':        av = a.net_paid;        bv = b.net_paid;        break;
    }
    return av < bv ? -1 * dir : av > bv ? 1 * dir : 0;
  });

  const downloadExcel = () => {
    downloadStyledExcel({
      filename: `Payments_${new Date().toISOString().slice(0, 10)}`,
      sheetName: 'Payments',
      title: 'PAYMENTS REGISTER',
      company,
      metadata: [
        ['Filter', modeFilter === 'All' ? 'All modes' : modeFilter],
        ['Period', dateFrom || dateTo ? `${dateFrom || '—'} to ${dateTo || '—'}` : 'All dates'],
      ],
      columns: [
        { header: 'Payment #',         width: 14 },
        { header: 'Date',              width: 12 },
        { header: 'Vendor',            width: 28 },
        { header: 'Type',              width: 12 },
        { header: 'Bill / Narration',  width: 26 },
        { header: 'Mode',              width: 10 },
        { header: 'Ref',               width: 16 },
        { header: 'Amount',            width: 14, isAmount: true },
        { header: 'TDS',               width: 12, isAmount: true },
        { header: 'Net Paid',          width: 14, isAmount: true },
      ],
      rows: filtered.map(p => [
        p.payment_number,
        formatDate(p.date),
        p.vendor_name,
        p.payment_type === 'bill' ? 'Vs Bill' : 'Standalone',
        p.bill_number || p.narration || '—',
        p.payment_mode,
        p.reference_number ?? '—',
        Math.round(p.amount),
        Math.round(p.tds_amount),
        Math.round(p.net_paid),
      ]),
      totals: filtered.length > 0
        ? ['Total', '', `${filtered.length} payment${filtered.length === 1 ? '' : 's'}`, '', '', '', '',
           Math.round(filtered.reduce((s, p) => s + p.amount, 0)),
           Math.round(filtered.reduce((s, p) => s + p.tds_amount, 0)),
           Math.round(filtered.reduce((s, p) => s + p.net_paid, 0))]
        : undefined,
    });
  };

  const now = new Date();
  const thisMonthPayments = payments.filter(p => {
    const d = new Date(p.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });

  const totalAmount = payments.reduce((s, p) => s + p.net_paid, 0);
  const thisMonth   = thisMonthPayments.reduce((s, p) => s + p.net_paid, 0);
  const avg         = payments.length > 0 ? totalAmount / payments.length : 0;

  return (
    <>
      <PageHeader title="Payments">
        <Button variant="secondary" size="sm" onClick={downloadExcel}>
          <Download size={13} /> Export
        </Button>
        <Button variant="primary" size="sm" onClick={() => setShowNew(true)}>
          <Plus size={13} /> New Payment
        </Button>
      </PageHeader>

      <div className="px-6 py-5" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1300 }}>
        <SummaryStrip items={[
          { label: 'Total Payments', value: totalAmount, color: 'red' },
          { label: 'This Month',     value: thisMonth,   color: 'red' },
          { label: 'Count',          value: payments.length.toString() },
          { label: 'Avg Payment',    value: Math.round(avg) },
        ]} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search vendor or payment…"
            filters={MODES}
            activeFilter={modeFilter}
            onFilterChange={v => setModeFilter(v as PaymentMode | 'All')}
          />
          <DateRangeFilter from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} onReset={() => { setDateFrom(''); setDateTo(''); }} />
        </div>

        <div style={{ background: '#FFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
          <div className="overflow-x-auto">
            <table style={{ width: '100%', minWidth: 800, borderCollapse: 'collapse', fontFamily: SANS }}>
              <thead>
                <tr>
                  <SortHeader label="Payment #" field="payment_number" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} />
                  <SortHeader label="Date" field="date" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} />
                  <SortHeader label="Vendor" field="vendor_name" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} />
                  <th style={thBase}>Type</th>
                  <th style={thBase}>Bill / Narration</th>
                  <th style={thBase}>Mode</th>
                  <SortHeader label="Amount" field="amount" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} align="right" />
                  <th style={thRight}>TDS</th>
                  <SortHeader label="Net Paid" field="net_paid" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} align="right" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((p, idx) => {
                  const isLast = idx === filtered.length - 1;
                  const border = isLast ? 'none' : '1px solid #E5E7EB';
                  return (
                    <tr key={p.id} style={{ transition: 'background 0.1s', cursor: 'pointer' }}
                      onClick={() => setDetailPayment(p)}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F9FAFB'; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                    >
                      <td style={{ ...tdMono, borderBottom: border, fontWeight: 700 }}>{p.payment_number}</td>
                      <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDate(p.date)}</td>
                      <td style={{ ...tdBase, borderBottom: border, fontWeight: 500, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.vendor_name}</td>
                      <td style={{ ...tdBase, borderBottom: border }}><TypeBadge type={p.payment_type} /></td>
                      <td style={{ ...tdMuted, borderBottom: border, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.bill_number || p.narration || '—'}
                      </td>
                      <td style={{ ...tdMuted, borderBottom: border }}>{p.payment_mode}</td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}><AmountCell amount={p.amount} /></td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                        {p.tds_amount > 0
                          ? <AmountCell amount={p.tds_amount} color="red" />
                          : <span style={{ color: '#9CA3AF', fontSize: 13 }}>—</span>
                        }
                      </td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right', fontWeight: 700 }}><AmountCell amount={p.net_paid} color="red" /></td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <EmptyRow cols={9} label="No payments yet" sub="Record your first payment to get started" />}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <NewPaymentModal isOpen={showNew} onClose={() => setShowNew(false)} companyId={company?.id ?? ''} />
      <PaymentDetailModal payment={detailPayment} onClose={() => setDetailPayment(null)} />
    </>
  );
}

function EmptyRow({ cols, label, sub }: { cols: number; label: string; sub: string }) {
  return (
    <tr>
      <td colSpan={cols} style={{ padding: '48px 24px', textAlign: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="1.5" opacity={0.35}>
            <circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 000 4h4a2 2 0 010 4H8"/>
            <line x1="12" y1="6" x2="12" y2="8"/><line x1="12" y1="16" x2="12" y2="18"/>
          </svg>
          <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#6B7280' }}>{label}</p>
          <p style={{ fontFamily: SANS, fontSize: 13, color: '#9CA3AF' }}>{sub}</p>
        </div>
      </td>
    </tr>
  );
}
