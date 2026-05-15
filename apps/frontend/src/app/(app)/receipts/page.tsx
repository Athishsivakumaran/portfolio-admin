'use client';
import { useEffect, useState } from 'react';
import { Plus, Download, ChevronUp, ChevronDown } from 'lucide-react';
import { useReceiptStore } from '@/store/useReceiptStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { SummaryStrip } from '@/components/ui/SummaryStrip';
import { AmountCell } from '@/components/ui/AmountCell';
import { Button } from '@/components/ui/Button';
import { FilterBar } from '@/components/ui/FilterBar';
import { DateRangeFilter } from '@/components/ui/DateRangeFilter';
import { PageHeader } from '@/components/layout/PageHeader';
import { NewReceiptModal } from '@/components/modals/NewReceiptModal';
import { ReceiptDetailModal } from '@/components/modals/ReceiptDetailModal';
import { formatDate } from '@/lib/formatters';
import { SANS, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';
import { downloadStyledExcel } from '@/lib/excelExport';
import type { Receipt, PaymentMode } from '@/types';

type SortField = 'date' | 'receipt_number' | 'customer_name' | 'amount' | 'net_received';
type SortDir = 'asc' | 'desc';

const MODES: (PaymentMode | 'All')[] = ['All', 'NEFT', 'IMPS', 'UPI', 'Cash', 'Cheque'];

const TypeBadge = ({ type }: { type: string }) => (
  <span style={{
    fontFamily: SANS, display: 'inline-flex', alignItems: 'center',
    padding: '2.5px 8px', borderRadius: 20, fontSize: 10.5, fontWeight: 700,
    backgroundColor: type === 'invoice' ? '#EAF4EF' : '#F3F4F6',
    color: type === 'invoice' ? '#1A6B4A' : '#5F5E5A',
  }}>
    {type === 'invoice' ? 'Vs Invoice' : 'Standalone'}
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

export default function ReceiptsPage() {
  const { receipts, fetchReceipts } = useReceiptStore();
  const { company } = useCompanyStore();
  const [search, setSearch]         = useState('');
  const [modeFilter, setModeFilter] = useState<PaymentMode | 'All'>('All');
  const [dateFrom, setDateFrom]     = useState('');
  const [dateTo, setDateTo]         = useState('');
  const [showNew, setShowNew]       = useState(false);
  const [detailReceipt, setDetailReceipt] = useState<Receipt | null>(null);
  const [sortField, setSortField]   = useState<SortField>('receipt_number');
  const [sortDir, setSortDir]       = useState<SortDir>('desc');

  useEffect(() => { if (company?.id) fetchReceipts(company.id); }, [fetchReceipts, company?.id]);
  useEffect(() => { setSortField('receipt_number'); setSortDir('desc'); }, []);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir(field === 'date' || field === 'receipt_number' ? 'desc' : 'asc'); }
  };

  const filtered = receipts.filter(r => {
    const matchSearch = !search ||
      r.customer_name.toLowerCase().includes(search.toLowerCase()) ||
      r.receipt_number.toLowerCase().includes(search.toLowerCase());
    const matchMode = modeFilter === 'All' || r.payment_mode === modeFilter;
    const matchFrom = !dateFrom || r.date >= dateFrom;
    const matchTo = !dateTo || r.date <= dateTo;
    return matchSearch && matchMode && matchFrom && matchTo;
  }).sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    let av: string | number, bv: string | number;
    switch (sortField) {
      case 'date':            av = a.date;            bv = b.date;            break;
      case 'receipt_number':  av = a.receipt_number;  bv = b.receipt_number;  break;
      case 'customer_name':   av = a.customer_name;   bv = b.customer_name;   break;
      case 'amount':          av = a.amount;          bv = b.amount;          break;
      case 'net_received':    av = a.net_received;    bv = b.net_received;    break;
    }
    return av < bv ? -1 * dir : av > bv ? 1 * dir : 0;
  });

  const downloadExcel = () => {
    downloadStyledExcel({
      filename: `Receipts_${new Date().toISOString().slice(0, 10)}`,
      sheetName: 'Receipts',
      title: 'RECEIPTS REGISTER',
      company,
      metadata: [
        ['Filter', modeFilter === 'All' ? 'All modes' : modeFilter],
        ['Period', dateFrom || dateTo ? `${dateFrom || '—'} to ${dateTo || '—'}` : 'All dates'],
      ],
      columns: [
        { header: 'Receipt #',           width: 14 },
        { header: 'Date',                width: 12 },
        { header: 'Customer',            width: 28 },
        { header: 'Type',                width: 12 },
        { header: 'Invoice / Narration', width: 26 },
        { header: 'Mode',                width: 10 },
        { header: 'Ref',                 width: 16 },
        { header: 'Amount',              width: 14, isAmount: true },
        { header: 'TDS',                 width: 12, isAmount: true },
        { header: 'Net Received',        width: 14, isAmount: true },
      ],
      rows: filtered.map(r => [
        r.receipt_number,
        formatDate(r.date),
        r.customer_name,
        r.receipt_type === 'invoice' ? 'Vs Invoice' : 'Standalone',
        r.invoice_number || r.narration || '—',
        r.payment_mode,
        r.reference_number ?? '—',
        Math.round(r.amount),
        Math.round(r.tds_amount),
        Math.round(r.net_received),
      ]),
      totals: filtered.length > 0
        ? ['Total', '', `${filtered.length} receipt${filtered.length === 1 ? '' : 's'}`, '', '', '', '',
           Math.round(filtered.reduce((s, r) => s + r.amount, 0)),
           Math.round(filtered.reduce((s, r) => s + r.tds_amount, 0)),
           Math.round(filtered.reduce((s, r) => s + r.net_received, 0))]
        : undefined,
    });
  };

  const now = new Date();
  const thisMonthReceipts = receipts.filter(r => {
    const d = new Date(r.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });

  const totalAmount = receipts.reduce((s, r) => s + r.net_received, 0);
  const thisMonth   = thisMonthReceipts.reduce((s, r) => s + r.net_received, 0);
  const avg         = receipts.length > 0 ? totalAmount / receipts.length : 0;

  return (
    <>
      <PageHeader title="Receipts">
        <Button variant="secondary" size="sm" onClick={downloadExcel}>
          <Download size={13} /> Export
        </Button>
        <Button variant="primary" size="sm" onClick={() => setShowNew(true)}>
          <Plus size={13} /> New Receipt
        </Button>
      </PageHeader>

      <div className="px-6 py-5" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1300 }}>
        <SummaryStrip items={[
          { label: 'Total Receipts', value: totalAmount,                color: 'green' },
          { label: 'This Month',     value: thisMonth,                  color: 'green' },
          { label: 'Count',          value: receipts.length.toString() },
          { label: 'Avg Receipt',    value: Math.round(avg) },
        ]} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search customer or receipt…"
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
                  <SortHeader label="Receipt #" field="receipt_number" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} />
                  <SortHeader label="Date" field="date" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} />
                  <SortHeader label="Customer" field="customer_name" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} />
                  <th style={thBase}>Type</th>
                  <th style={thBase}>Invoice / Narration</th>
                  <th style={thBase}>Mode</th>
                  <SortHeader label="Amount" field="amount" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} align="right" />
                  <th style={thRight}>TDS</th>
                  <SortHeader label="Net Received" field="net_received" sortField={sortField} sortDir={sortDir} onToggle={toggleSort} align="right" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, idx) => {
                  const isLast = idx === filtered.length - 1;
                  const border = isLast ? 'none' : '1px solid #E5E7EB';
                  return (
                    <tr key={r.id} style={{ transition: 'background 0.1s', cursor: 'pointer' }}
                      onClick={() => setDetailReceipt(r)}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F9FAFB'; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                    >
                      <td style={{ ...tdMono, borderBottom: border, fontWeight: 700 }}>{r.receipt_number}</td>
                      <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDate(r.date)}</td>
                      <td style={{ ...tdBase, borderBottom: border, fontWeight: 500, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.customer_name}</td>
                      <td style={{ ...tdBase, borderBottom: border }}><TypeBadge type={r.receipt_type} /></td>
                      <td style={{ ...tdMuted, borderBottom: border, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {r.invoice_number || r.narration || '—'}
                      </td>
                      <td style={{ ...tdMuted, borderBottom: border }}>{r.payment_mode}</td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}><AmountCell amount={r.amount} /></td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                        {r.tds_amount > 0
                          ? <AmountCell amount={r.tds_amount} color="red" />
                          : <span style={{ color: '#9CA3AF', fontSize: 13 }}>—</span>
                        }
                      </td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right', fontWeight: 700 }}><AmountCell amount={r.net_received} color="green" /></td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <EmptyRow cols={9} icon="card" label="No receipts yet" sub="Record your first receipt to get started" />}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <NewReceiptModal isOpen={showNew} onClose={() => setShowNew(false)} companyId={company?.id ?? ''} />
      <ReceiptDetailModal receipt={detailReceipt} onClose={() => setDetailReceipt(null)} />
    </>
  );
}

function EmptyRow({ cols, icon, label, sub }: { cols: number; icon: string; label: string; sub: string }) {
  const icons: Record<string, React.ReactNode> = {
    doc:  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>,
    bill: <><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/></>,
    card: <><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></>,
  };
  return (
    <tr>
      <td colSpan={cols} style={{ padding: '48px 24px', textAlign: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="1.5" opacity={0.35}>{icons[icon]}</svg>
          <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#6B7280' }}>{label}</p>
          <p style={{ fontFamily: SANS, fontSize: 13, color: '#9CA3AF' }}>{sub}</p>
        </div>
      </td>
    </tr>
  );
}
