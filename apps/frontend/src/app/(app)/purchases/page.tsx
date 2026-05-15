'use client';
import { useEffect, useState } from 'react';
import { Plus, Download, ChevronUp, ChevronDown } from 'lucide-react';
import { useBillStore } from '@/store/useBillStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { SummaryStrip } from '@/components/ui/SummaryStrip';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AmountCell } from '@/components/ui/AmountCell';
import { Button } from '@/components/ui/Button';
import { FilterBar } from '@/components/ui/FilterBar';
import { DateRangeFilter } from '@/components/ui/DateRangeFilter';
import { PageHeader } from '@/components/layout/PageHeader';
import { NewBillModal } from '@/components/modals/NewBillModal';
import { NewPaymentModal } from '@/components/modals/NewPaymentModal';
import { BillDetailModal } from '@/components/modals/BillDetailModal';
import { formatDate } from '@/lib/formatters';
import { SANS, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';
import { downloadStyledExcel } from '@/lib/excelExport';
import type { Bill, BillStatus } from '@/types';

type SortField = 'date' | 'bill_number' | 'vendor_name' | 'total_amount' | 'paid_amount' | 'balance';
type SortDir = 'asc' | 'desc';

const ALL_STATUSES: (BillStatus | 'All')[] = ['All', 'Pending', 'Partial', 'Paid', 'Overdue'];

const GstBadge = ({ type }: { type: string }) => (
  <span style={{
    fontFamily: SANS, display: 'inline-flex', alignItems: 'center',
    padding: '2.5px 8px', borderRadius: 20, fontSize: 10.5, fontWeight: 700,
    backgroundColor: type === 'IGST' ? '#EBF2FB' : '#F3F4F6',
    color: type === 'IGST' ? '#1B4F82' : '#5F5E5A',
  }}>{type}</span>
);

const ActionBtn = ({ label, color, bg, onClick }: { label: string; color: string; bg: string; onClick: (e: React.MouseEvent) => void }) => (
  <button onClick={onClick} style={{
    fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer',
    padding: '3px 9px', borderRadius: 4, border: 'none',
    backgroundColor: bg, color, whiteSpace: 'nowrap',
    transition: 'opacity 0.12s',
  }}
  onMouseEnter={e => { e.currentTarget.style.opacity = '0.8'; }}
  onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
  >{label}</button>
);

function SortHeader({
  label,
  field,
  billSortField,
  billSortDir,
  onToggle,
  align = 'left',
}: {
  label: string;
  field: SortField;
  billSortField: SortField;
  billSortDir: SortDir;
  onToggle: (field: SortField) => void;
  align?: 'left' | 'right';
}) {
  const active = billSortField === field;
  return (
    <th
      style={{ ...(align === 'right' ? thRight : thBase), cursor: 'pointer', userSelect: 'none' }}
      onClick={() => onToggle(field)}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
        {label}
        {active && (billSortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
      </span>
    </th>
  );
}

export default function PurchasesPage() {
  const { bills, fetchBills } = useBillStore();
  const { company } = useCompanyStore();
  const [search, setSearch]             = useState('');
  const [statusFilter, setStatusFilter] = useState<BillStatus | 'All'>('All');
  const [dateFrom, setDateFrom]         = useState('');
  const [dateTo, setDateTo]             = useState('');
  const [showNewBill, setShowNewBill]   = useState(false);
  const [paymentFor, setPaymentFor]     = useState<Bill | null>(null);
  const [detailBill, setDetailBill]     = useState<Bill | null>(null);
  const [billSortField, setBillSortField]       = useState<SortField>('bill_number');
  const [billSortDir, setBillSortDir]           = useState<SortDir>('desc');

  useEffect(() => { if (company?.id) fetchBills(company.id); }, [fetchBills, company?.id]);
  useEffect(() => { setBillSortField('bill_number'); setBillSortDir('desc'); }, []);

  const toggleSort = (field: SortField) => {
    if (billSortField === field) setBillSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setBillSortField(field); setBillSortDir(field === 'date' ? 'desc' : 'asc'); }
  };

  const filtered = bills.filter(bill => {
    const matchSearch = !search ||
      bill.vendor_name.toLowerCase().includes(search.toLowerCase()) ||
      bill.bill_number.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'All' || bill.status === statusFilter;
    const matchFrom = !dateFrom || bill.date >= dateFrom;
    const matchTo = !dateTo || bill.date <= dateTo;
    return matchSearch && matchStatus && matchFrom && matchTo;
  }).sort((a, b) => {
    const dir = billSortDir === 'asc' ? 1 : -1;
    let av: string | number, bv: string | number;
    switch (billSortField) {
      case 'date':         av = a.date;          bv = b.date;          break;
      case 'bill_number':  av = a.bill_number;   bv = b.bill_number;   break;
      case 'vendor_name':  av = a.vendor_name;   bv = b.vendor_name;   break;
      case 'total_amount': av = a.total_amount;  bv = b.total_amount;  break;
      case 'paid_amount':  av = a.paid_amount;   bv = b.paid_amount;   break;
      case 'balance':      av = a.total_amount - a.paid_amount; bv = b.total_amount - b.paid_amount; break;
    }
    return av < bv ? -1 * dir : av > bv ? 1 * dir : 0;
  });

  const downloadExcel = () => {
    downloadStyledExcel({
      filename: `Bills_${new Date().toISOString().slice(0, 10)}`,
      sheetName: 'Bills',
      title: 'BILLS REGISTER',
      company,
      metadata: [
        ['Filter', statusFilter === 'All' ? 'All bills' : statusFilter],
        ['Period', dateFrom || dateTo ? `${dateFrom || '—'} to ${dateTo || '—'}` : 'All dates'],
      ],
      columns: [
        { header: 'Bill #',     width: 14 },
        { header: 'Date',       width: 12 },
        { header: 'Vendor',     width: 28 },
        { header: 'GSTIN',      width: 18 },
        { header: 'GL Account', width: 22 },
        { header: 'GST Type',   width: 10 },
        { header: 'Taxable',    width: 14, isAmount: true },
        { header: 'GST',        width: 12, isAmount: true },
        { header: 'Total',      width: 14, isAmount: true },
        { header: 'Paid',       width: 14, isAmount: true },
        { header: 'Balance',    width: 14, isAmount: true },
        { header: 'Status',     width: 10 },
      ],
      rows: filtered.map(b => [
        b.bill_number,
        formatDate(b.date),
        b.vendor_name,
        b.vendor_gstin ?? '—',
        b.gl_account ?? '—',
        b.gst_type,
        Math.round(b.taxable_amount),
        Math.round(b.gst_amount),
        Math.round(b.total_amount),
        Math.round(b.paid_amount),
        Math.round(b.total_amount - b.paid_amount),
        b.status,
      ]),
      totals: filtered.length > 0
        ? ['Total', '', `${filtered.length} bill${filtered.length === 1 ? '' : 's'}`, '', '', '',
           Math.round(filtered.reduce((s, b) => s + b.taxable_amount, 0)),
           Math.round(filtered.reduce((s, b) => s + b.gst_amount, 0)),
           Math.round(filtered.reduce((s, b) => s + b.total_amount, 0)),
           Math.round(filtered.reduce((s, b) => s + b.paid_amount, 0)),
           Math.round(filtered.reduce((s, b) => s + b.total_amount - b.paid_amount, 0)),
           '']
        : undefined,
    });
  };

  const totals = {
    total:       bills.reduce((s, b) => s + b.total_amount, 0),
    paid:        bills.reduce((s, b) => s + b.paid_amount, 0),
    outstanding: bills.filter(b => b.status !== 'Paid').reduce((s, b) => s + (b.total_amount - b.paid_amount), 0),
    inputGST:    bills.reduce((s, b) => s + b.gst_amount, 0),
  };

  return (
    <>
      <PageHeader title="Purchases">
        <Button variant="secondary" size="sm" onClick={downloadExcel}>
          <Download size={13} /> Export
        </Button>
        <Button variant="primary" size="sm" onClick={() => setShowNewBill(true)}>
          <Plus size={13} /> New Bill
        </Button>
      </PageHeader>

      <div className="px-6 py-5" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1300 }}>
        <SummaryStrip items={[
          { label: 'Total Bills',     value: totals.total },
          { label: 'Paid',            value: totals.paid,        color: 'green' },
          { label: 'Outstanding',     value: totals.outstanding, color: 'red' },
          { label: 'Input GST (ITC)', value: totals.inputGST,    color: 'blue' },
        ]} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search vendor or bill…"
            filters={ALL_STATUSES}
            activeFilter={statusFilter}
            onFilterChange={v => setStatusFilter(v as BillStatus | 'All')}
          />
          <DateRangeFilter from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} onReset={() => { setDateFrom(''); setDateTo(''); }} />
        </div>

        <div style={{ background: '#FFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
          <div className="overflow-x-auto">
            <table style={{ width: '100%', minWidth: 920, borderCollapse: 'collapse', fontFamily: SANS }}>
              <thead>
                <tr>
                  <SortHeader label="Bill #" field="bill_number" billSortField={billSortField} billSortDir={billSortDir} onToggle={toggleSort} />
                  <SortHeader label="Date" field="date" billSortField={billSortField} billSortDir={billSortDir} onToggle={toggleSort} />
                  <SortHeader label="Vendor" field="vendor_name" billSortField={billSortField} billSortDir={billSortDir} onToggle={toggleSort} />
                  <th style={thBase}>GL Account</th>
                  <th style={thBase}>GST Type</th>
                  <th style={thRight}>Taxable</th>
                  <th style={thRight}>Input GST</th>
                  <SortHeader label="Total" field="total_amount" billSortField={billSortField} billSortDir={billSortDir} onToggle={toggleSort} align="right" />
                  <SortHeader label="Paid" field="paid_amount" billSortField={billSortField} billSortDir={billSortDir} onToggle={toggleSort} align="right" />
                  <SortHeader label="Balance" field="balance" billSortField={billSortField} billSortDir={billSortDir} onToggle={toggleSort} align="right" />
                  <th style={thBase}>Status</th>
                  <th style={thBase}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((bill, idx) => {
                  const balance = bill.total_amount - bill.paid_amount;
                  const isLast  = idx === filtered.length - 1;
                  const border  = isLast ? 'none' : '1px solid #E5E7EB';
                  return (
                    <tr key={bill.id} style={{ transition: 'background 0.1s', cursor: 'pointer' }}
                      onClick={() => setDetailBill(bill)}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F9FAFB'; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                    >
                      <td style={{ ...tdMono, borderBottom: border, fontWeight: 700 }}>{bill.bill_number}</td>
                      <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDate(bill.date)}</td>
                      <td style={{ ...tdBase, borderBottom: border, fontWeight: 500, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        title={`${bill.vendor_name}${bill.vendor_gstin ? '\nGSTIN: ' + bill.vendor_gstin : ''}`}>{bill.vendor_name}</td>
                      <td style={{ ...tdMuted, borderBottom: border, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bill.gl_account || '—'}</td>
                      <td style={{ ...tdBase, borderBottom: border }}><GstBadge type={bill.gst_type} /></td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}><AmountCell amount={bill.taxable_amount} /></td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}><AmountCell amount={bill.gst_amount} color="blue" /></td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right', fontWeight: 700 }}><AmountCell amount={bill.total_amount} /></td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}><AmountCell amount={bill.paid_amount} color="green" /></td>
                      <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}><AmountCell amount={Math.abs(balance)} color={balance > 0 ? 'red' : 'default'} /></td>
                      <td style={{ ...tdBase, borderBottom: border }}><StatusBadge status={bill.status} /></td>
                      <td style={{ ...tdBase, borderBottom: border }}>
                        {bill.status !== 'Paid' && (
                          <ActionBtn label="+ Payment" color="#C13535" bg="#FDF0EF"
                            onClick={e => { e.stopPropagation(); setPaymentFor(bill); }} />
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <EmptyRow cols={12} icon="bill" label="No bills yet" sub="Create your first bill to get started" />}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <NewBillModal isOpen={showNewBill} onClose={() => setShowNewBill(false)} companyId={company?.id ?? ''} />
      <NewPaymentModal isOpen={!!paymentFor} onClose={() => setPaymentFor(null)} companyId={company?.id ?? ''} prefilledBill={paymentFor ?? undefined} />
      <BillDetailModal bill={detailBill} onClose={() => setDetailBill(null)} />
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
