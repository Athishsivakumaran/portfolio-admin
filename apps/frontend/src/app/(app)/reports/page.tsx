'use client';
import { useEffect, useState, useMemo } from 'react';
import { downloadStyledExcel } from '@/lib/excelExport';
import { Rupee } from '@/components/ui/Rupee';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { useBillStore } from '@/store/useBillStore';
import { useReceiptStore } from '@/store/useReceiptStore';
import { usePaymentStore } from '@/store/usePaymentStore';
import { useCreditNoteStore } from '@/store/useCreditNoteStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { AmountCell } from '@/components/ui/AmountCell';
import { PageHeader } from '@/components/layout/PageHeader';
import { formatDate, daysDiff, getMonthOptions } from '@/lib/formatters';
import { buildAgingSummary, getAgingBucket, getAgingBarColor } from '@/lib/agingCalculator';
import { SANS, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';
import type { Invoice, Bill, Receipt, Payment, CreditNote } from '@/types';

type Tab = 'gstr1' | 'gstr3b' | 'summary' | 'receivables' | 'payables' | 'ledger';

const TABS: { id: Tab; label: string }[] = [
  { id: 'gstr1',       label: 'GSTR-1' },
  { id: 'gstr3b',      label: 'GSTR-3B' },
  { id: 'summary',     label: 'GST Summary' },
  { id: 'receivables', label: 'Receivables Aging' },
  { id: 'payables',    label: 'Payables Aging' },
  { id: 'ledger',      label: 'Ledger' },
];

const MONTH_OPTIONS = getMonthOptions(12);

export default function ReportsPage() {
  const { invoices, fetchInvoices } = useInvoiceStore();
  const { bills, fetchBills } = useBillStore();
  const { receipts, fetchReceipts } = useReceiptStore();
  const { payments, fetchPayments } = usePaymentStore();
  const { allCreditNotes, fetchAllCreditNotes } = useCreditNoteStore();
  const { company } = useCompanyStore();
  const [tab, setTab] = useState<Tab>('gstr1');
  const [period, setPeriod] = useState(MONTH_OPTIONS[0].value);

  useEffect(() => {
    if (!company?.id) return;
    fetchInvoices(company.id);
    fetchBills(company.id);
    fetchReceipts(company.id);
    fetchPayments(company.id);
    fetchAllCreditNotes(company.id);
  }, [company?.id, fetchInvoices, fetchBills, fetchReceipts, fetchPayments, fetchAllCreditNotes]);

  const periodInvoices = useMemo(() =>
    invoices.filter(i => i.date.startsWith(period) && i.status !== 'Draft'),
    [invoices, period]
  );
  const periodBills = useMemo(() =>
    bills.filter(b => b.date.startsWith(period)),
    [bills, period]
  );

  const outputGST = useMemo(() => ({
    igst: periodInvoices.reduce((s, i) => s + i.igst_amount, 0),
    cgst: periodInvoices.reduce((s, i) => s + i.cgst_amount, 0),
    sgst: periodInvoices.reduce((s, i) => s + i.sgst_amount, 0),
    total: periodInvoices.reduce((s, i) => s + i.gst_amount, 0),
  }), [periodInvoices]);

  const inputGST = useMemo(() => ({
    igst: periodBills.reduce((s, b) => s + b.igst_amount, 0),
    cgst: periodBills.reduce((s, b) => s + b.cgst_amount, 0),
    sgst: periodBills.reduce((s, b) => s + b.sgst_amount, 0),
    total: periodBills.reduce((s, b) => s + b.gst_amount, 0),
  }), [periodBills]);

  const netPayable = outputGST.total - inputGST.total;

  return (
    <>
      <PageHeader title="Reports" subtitle="GST filing & aging analysis" />

      <div className="pk-page-shell" style={{ maxWidth: 1300 }}>

        {/* Tab bar */}
        <div className="pk-toolbar">
          <div style={{ display: 'inline-flex', backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', padding: 4, borderRadius: 12 }}>
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                style={{
                  fontFamily: SANS, padding: '8px 18px', borderRadius: 9,
                  fontSize: 13, fontWeight: tab === t.id ? 600 : 500, cursor: 'pointer', border: 'none',
                  backgroundColor: tab === t.id ? '#EAF4EF' : 'transparent',
                  color: tab === t.id ? '#1A6B4A' : '#6B7280',
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => {
                  if (tab !== t.id) {
                    e.currentTarget.style.color = '#1A1D23';
                    e.currentTarget.style.backgroundColor = '#F3F4F6';
                  }
                }}
                onMouseLeave={e => {
                  if (tab !== t.id) {
                    e.currentTarget.style.color = '#6B7280';
                    e.currentTarget.style.backgroundColor = 'transparent';
                  }
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Period selector (for GST tabs) */}
        {['gstr1', 'gstr3b', 'summary'].includes(tab) && (
          <div className="pk-toolbar">
            <label style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#6B7280' }}>Period:</label>
            <select
              value={period}
              onChange={e => setPeriod(e.target.value)}
              style={{
                fontFamily: SANS, padding: '7.5px 10px', border: '1px solid #E2DFD8',
                borderRadius: 6, fontSize: 13, backgroundColor: '#FFFFFF', color: '#1A1D23',
              }}
            >
              {MONTH_OPTIONS.map(m => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            <span style={{
              fontFamily: SANS, fontSize: 11.5, color: '#A8560A',
              backgroundColor: '#FEF4E8', border: '1px solid #f0c89a',
              padding: '5px 10px', borderRadius: 6, fontWeight: 600,
            }}>
              Due: 20th of next month
            </span>
          </div>
        )}

        {tab === 'gstr1'       && <GSTR1Tab invoices={periodInvoices} outputGST={outputGST} company={company} periodLabel={MONTH_OPTIONS.find(m => m.value === period)?.label ?? period} />}
        {tab === 'gstr3b'      && <GSTR3BTab outputGST={outputGST} inputGST={inputGST} netPayable={netPayable} company={company} periodLabel={MONTH_OPTIONS.find(m => m.value === period)?.label ?? period} />}
        {tab === 'summary'     && <GSTSummaryTab outputGST={outputGST} inputGST={inputGST} netPayable={netPayable} company={company} periodLabel={MONTH_OPTIONS.find(m => m.value === period)?.label ?? period} />}
        {tab === 'receivables' && <ReceivablesAgingTab invoices={invoices} company={company} />}
        {tab === 'payables'    && <PayablesAgingTab bills={bills} company={company} />}
        {tab === 'ledger'      && <LedgerTab invoices={invoices} bills={bills} receipts={receipts} payments={payments} creditNotes={allCreditNotes} company={company} />}
      </div>
    </>
  );
}

// ── GSTR-1 ─────────────────────────────────────────────────────

function GSTR1Tab({ invoices, outputGST, company, periodLabel }: {
  invoices: Invoice[];
  outputGST: { igst: number; cgst: number; sgst: number; total: number };
  company: { name?: string; gstin?: string; address?: string; city?: string; state?: string } | null | undefined;
  periodLabel: string;
}) {
  const downloadExcel = () => {
    downloadStyledExcel({
      filename: `GSTR-1_${periodLabel.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}`,
      sheetName: 'GSTR-1',
      title: 'GSTR-1 — OUTWARD SUPPLIES',
      company,
      metadata: [['Period', periodLabel]],
      columns: [
        { header: 'Invoice #',       width: 14 },
        { header: 'Date',            width: 12 },
        { header: 'Customer',        width: 28 },
        { header: 'GSTIN',           width: 18 },
        { header: 'Place of Supply', width: 18 },
        { header: 'Taxable',         width: 14, isAmount: true },
        { header: 'IGST',            width: 12, isAmount: true },
        { header: 'CGST',            width: 12, isAmount: true },
        { header: 'SGST',            width: 12, isAmount: true },
        { header: 'Total',           width: 14, isAmount: true },
      ],
      rows: invoices.map(inv => [
        inv.invoice_number ?? '',
        formatDate(inv.date),
        inv.customer_name,
        inv.customer_gstin ?? '—',
        inv.place_of_supply ?? '—',
        Math.round(inv.taxable_amount),
        Math.round(inv.igst_amount),
        Math.round(inv.cgst_amount),
        Math.round(inv.sgst_amount),
        Math.round(inv.total_amount),
      ]),
      totals: invoices.length > 0
        ? [
            'Total', '', `${invoices.length} invoice${invoices.length === 1 ? '' : 's'}`, '', '',
            Math.round(invoices.reduce((s, i) => s + i.taxable_amount, 0)),
            Math.round(outputGST.igst),
            Math.round(outputGST.cgst),
            Math.round(outputGST.sgst),
            Math.round(invoices.reduce((s, i) => s + i.total_amount, 0)),
          ]
        : undefined,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={downloadExcel} style={{
          fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#1B4F82',
          backgroundColor: '#EBF2FB', border: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
        }}>↓ Download Excel</button>
      </div>
      <div className="pk-grid-4">
        {[
          { label: 'Output Tax', value: outputGST.total, color: '#1A6B4A', accent: '#1A6B4A' },
          { label: 'IGST',       value: outputGST.igst,  color: '#1B4F82', accent: '#1B4F82' },
          { label: 'CGST',       value: outputGST.cgst,  color: '#A09EA8', accent: '#A09EA8' },
          { label: 'SGST',       value: outputGST.sgst,  color: '#A09EA8', accent: '#A09EA8' },
        ].map(c => (
          <div key={c.label} style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '12px 12px 0 0', backgroundColor: c.accent }} />
            <div style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#A09EA8', marginBottom: 8 }}>{c.label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: c.color }}>₹{Math.round(c.value).toLocaleString('en-IN')}</div>
          </div>
        ))}
      </div>

      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #F3F4F6' }}>
          <h2 style={{ fontFamily: SANS, fontSize: 13, fontWeight: 700, color: '#1A1D23' }}>B2B Invoice Register</h2>
        </div>
        <div className="overflow-x-auto">
          <table style={{ width: '100%', minWidth: 800, borderCollapse: 'collapse', fontFamily: SANS }}>
            <thead>
              <tr>
                {(['Invoice #', 'Date', 'Customer', 'Place of Supply'] as const).map(h => (
                  <th key={h} style={thBase}>{h}</th>
                ))}
                {(['Taxable', 'IGST', 'CGST', 'SGST', 'Total'] as const).map(h => (
                  <th key={h} style={thRight}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv, idx) => {
                const isLast = idx === invoices.length - 1;
                const border = isLast ? 'none' : '1px solid #E2DFD8';
                return (
                  <tr key={inv.id} style={{ transition: 'background 0.1s' }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                  >
                    <td style={{ ...tdMono, borderBottom: border, fontWeight: 700 }}>{inv.invoice_number}</td>
                    <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDate(inv.date)}</td>
                    <td style={{ ...tdBase, borderBottom: border, fontWeight: 500, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{inv.customer_name}</td>
                    <td style={{ ...tdMuted, borderBottom: border }}>{inv.place_of_supply || '—'}</td>
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}><AmountCell amount={inv.taxable_amount} /></td>
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>{inv.igst_amount > 0 ? <AmountCell amount={inv.igst_amount} color="green" /> : <span style={{ color: '#9CA3AF', fontSize: 13 }}>—</span>}</td>
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>{inv.cgst_amount > 0 ? <AmountCell amount={inv.cgst_amount} color="green" /> : <span style={{ color: '#9CA3AF', fontSize: 13 }}>—</span>}</td>
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>{inv.sgst_amount > 0 ? <AmountCell amount={inv.sgst_amount} color="green" /> : <span style={{ color: '#9CA3AF', fontSize: 13 }}>—</span>}</td>
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right', fontWeight: 700 }}><AmountCell amount={inv.total_amount} /></td>
                  </tr>
                );
              })}
              {invoices.length === 0 && (
                <tr><td colSpan={9} style={{ padding: '40px 24px', textAlign: 'center', fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>No invoices for this period</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── GSTR-3B ────────────────────────────────────────────────────

function GSTR3BTab({ outputGST, inputGST, netPayable, company, periodLabel }: {
  outputGST: { igst: number; cgst: number; sgst: number; total: number };
  inputGST:  { igst: number; cgst: number; sgst: number; total: number };
  netPayable: number;
  company: { name?: string; gstin?: string; address?: string; city?: string; state?: string } | null | undefined;
  periodLabel: string;
}) {
  const downloadExcel = () => {
    downloadStyledExcel({
      filename: `GSTR-3B_${periodLabel.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}`,
      sheetName: 'GSTR-3B',
      title: 'GSTR-3B — SUMMARY',
      company,
      metadata: [['Period', periodLabel]],
      columns: [
        { header: 'Section', width: 50 },
        { header: 'IGST',    width: 14, isAmount: true },
        { header: 'CGST',    width: 14, isAmount: true },
        { header: 'SGST',    width: 14, isAmount: true },
        { header: 'Total',   width: 16, isAmount: true },
      ],
      rows: [
        ['3.1 Outward supplies (taxable)',
          Math.round(outputGST.igst), Math.round(outputGST.cgst), Math.round(outputGST.sgst), Math.round(outputGST.total)],
        ['4. Eligible Input Tax Credit (ITC)',
          Math.round(inputGST.igst),  Math.round(inputGST.cgst),  Math.round(inputGST.sgst),  Math.round(inputGST.total)],
        ['Net tax payable (3.1 − 4)',
          Math.round(outputGST.igst - inputGST.igst),
          Math.round(outputGST.cgst - inputGST.cgst),
          Math.round(outputGST.sgst - inputGST.sgst),
          Math.round(netPayable)],
      ],
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={downloadExcel} style={{
          fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#1B4F82',
          backgroundColor: '#EBF2FB', border: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
        }}>↓ Download Excel</button>
      </div>
      <div className="pk-grid-3">
        <StatCard label="Output Tax" value={outputGST.total} color="#1A6B4A" accent="#1A6B4A" />
        <StatCard label="Input Tax Credit" value={inputGST.total} color="#1B4F82" accent="#1B4F82" />
        <StatCard label="Net Payable" value={netPayable} color="#A8560A" accent="#A8560A" />
      </div>
      <div className="pk-grid-2">
        <GSTBreakdownCard title="3.1 Outward Supplies" data={outputGST} />
        <GSTBreakdownCard title="4. Input Tax Credit (ITC)" data={inputGST} />
      </div>
      <NetPayableBox amount={netPayable} />
    </div>
  );
}

// ── GST Summary ────────────────────────────────────────────────

function GSTSummaryTab({ outputGST, inputGST, netPayable, company, periodLabel }: {
  outputGST: { igst: number; cgst: number; sgst: number; total: number };
  inputGST:  { igst: number; cgst: number; sgst: number; total: number };
  netPayable: number;
  company: { name?: string; gstin?: string; address?: string; city?: string; state?: string } | null | undefined;
  periodLabel: string;
}) {
  const rows = [
    { type: 'CGST',  output: outputGST.cgst,  itc: inputGST.cgst,  net: outputGST.cgst  - inputGST.cgst  },
    { type: 'SGST',  output: outputGST.sgst,  itc: inputGST.sgst,  net: outputGST.sgst  - inputGST.sgst  },
    { type: 'IGST',  output: outputGST.igst,  itc: inputGST.igst,  net: outputGST.igst  - inputGST.igst  },
    { type: 'Total', output: outputGST.total, itc: inputGST.total, net: netPayable },
  ];

  const downloadExcel = () => {
    downloadStyledExcel({
      filename: `GST_Summary_${periodLabel.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}`,
      sheetName: 'GST Summary',
      title: 'GST SUMMARY',
      company,
      metadata: [['Period', periodLabel]],
      columns: [
        { header: 'Tax Type',    width: 18 },
        { header: 'Output Tax',  width: 16, isAmount: true },
        { header: 'ITC',         width: 16, isAmount: true },
        { header: 'Net Payable', width: 16, isAmount: true },
      ],
      rows: rows.slice(0, 3).map(r => [
        r.type,
        Math.round(r.output),
        Math.round(r.itc),
        Math.round(r.net),
      ]),
      totals: [
        'Total',
        Math.round(outputGST.total),
        Math.round(inputGST.total),
        Math.round(netPayable),
      ],
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={downloadExcel} style={{
          fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#1B4F82',
          backgroundColor: '#EBF2FB', border: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
        }}>↓ Download Excel</button>
      </div>
      <div className="pk-grid-3">
        <StatCard label="Output Tax" value={outputGST.total} color="#1A6B4A" accent="#1A6B4A" />
        <StatCard label="ITC" value={inputGST.total} color="#1B4F82" accent="#1B4F82" />
        <StatCard label="Net Payable" value={netPayable} color="#A8560A" accent="#A8560A" />
      </div>

      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: SANS }}>
          <thead>
            <tr>
              <th style={thBase}>Tax Type</th>
              <th style={thRight}>Output Tax</th>
              <th style={thRight}>ITC</th>
              <th style={thRight}>Net Payable</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => {
              const isLast = idx === rows.length - 1;
              return (
                <tr key={r.type}>
                  <td style={{ ...tdBase, borderBottom: isLast ? 'none' : '1px solid #E2DFD8', fontWeight: isLast ? 700 : 400, backgroundColor: isLast ? '#F5F4F1' : 'transparent' }}>{r.type}</td>
                  <td style={{ ...tdBase, borderBottom: isLast ? 'none' : '1px solid #E2DFD8', textAlign: 'right', fontWeight: isLast ? 700 : 400, backgroundColor: isLast ? '#F5F4F1' : 'transparent' }}><AmountCell amount={r.output} color="amber" /></td>
                  <td style={{ ...tdBase, borderBottom: isLast ? 'none' : '1px solid #E2DFD8', textAlign: 'right', fontWeight: isLast ? 700 : 400, backgroundColor: isLast ? '#F5F4F1' : 'transparent' }}><AmountCell amount={r.itc} color="blue" /></td>
                  <td style={{ ...tdBase, borderBottom: isLast ? 'none' : '1px solid #E2DFD8', textAlign: 'right', fontWeight: isLast ? 700 : 400, backgroundColor: isLast ? '#F5F4F1' : 'transparent' }}><AmountCell amount={r.net} color={r.net > 0 ? 'red' : 'green'} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <NetPayableBox amount={netPayable} />
    </div>
  );
}

// ── Receivables Aging ──────────────────────────────────────────

function ReceivablesAgingTab({ invoices, company }: {
  invoices: Invoice[];
  company: { name?: string; gstin?: string; address?: string; city?: string; state?: string } | null | undefined;
}) {
  const outstanding = invoices
    .filter(i => i.status !== 'Paid' && i.status !== 'Draft')
    .map(i => ({
      id: i.id,
      number: i.invoice_number,
      date: i.date,
      due_date: i.due_date,
      party_name: i.customer_name,
      total_amount: i.total_amount,
      settled_amount: i.received_amount,
      balance: i.total_amount - i.received_amount - (i.credited_amount ?? 0),
      days: i.due_date ? Math.max(0, daysDiff(i.due_date)) : 0,
      bucket: getAgingBucket(i.due_date ? Math.max(0, daysDiff(i.due_date)) : 0),
    }));

  const buckets = buildAgingSummary(outstanding);
  const maxBucket = Math.max(...buckets.map(b => b.total), 1);

  const totalOutstanding = outstanding.reduce((s, r) => s + r.balance, 0);

  const downloadExcel = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadStyledExcel({
      filename: `Receivables_Aging_${today}`,
      sheetName: 'Receivables',
      title: 'RECEIVABLES AGING',
      company,
      metadata: [['As on', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })]],
      columns: [
        { header: 'Invoice #',     width: 14 },
        { header: 'Date',          width: 12 },
        { header: 'Due Date',      width: 12 },
        { header: 'Customer',      width: 30 },
        { header: 'Invoice Amt',   width: 14, isAmount: true },
        { header: 'Received',      width: 14, isAmount: true },
        { header: 'Balance',       width: 14, isAmount: true },
        { header: 'Days Overdue',  width: 14, align: 'right' },
        { header: 'Bucket',        width: 14 },
      ],
      rows: outstanding.map(r => [
        r.number,
        formatDate(r.date),
        formatDate(r.due_date),
        r.party_name,
        Math.round(r.total_amount),
        Math.round(r.settled_amount),
        Math.round(r.balance),
        r.days > 0 ? r.days : 'Current',
        r.bucket,
      ]),
      totals: outstanding.length > 0
        ? ['Total', '', '', '', Math.round(outstanding.reduce((s, r) => s + r.total_amount, 0)),
                                Math.round(outstanding.reduce((s, r) => s + r.settled_amount, 0)),
                                Math.round(totalOutstanding), '', '']
        : undefined,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={downloadExcel} style={{
          fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#1B4F82',
          backgroundColor: '#EBF2FB', border: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
        }}>↓ Download Excel</button>
      </div>
      <div className="pk-grid-2" style={{ gap: 14 }}>
        {/* Bar chart */}
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', padding: 16 }}>
          <h3 style={{ fontFamily: SANS, fontSize: 13, fontWeight: 700, color: '#1A1D23', marginBottom: 12 }}>Outstanding by Bucket</h3>
          {buckets.map(b => (
            <div key={b.bucket} className="pk-bar-row">
              <div style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#6B7280' }}>{b.bucket}</div>
              <div style={{ backgroundColor: '#F3F4F6', borderRadius: 20, height: 8, overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 20, width: `${(b.total / maxBucket) * 100}%`, backgroundColor: b.color, transition: 'width 0.4s' }} />
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#1A1D23', textAlign: 'right' }}><Rupee />{Math.round(b.total).toLocaleString('en-IN')}</div>
            </div>
          ))}
        </div>
        {/* Summary table */}
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: SANS }}>
            <thead><tr>
              <th style={thBase}>Bucket</th>
              <th style={thRight}>Amount</th>
              <th style={thRight}>Count</th>
            </tr></thead>
            <tbody>
              {buckets.map((b, idx) => {
                const isLast = idx === buckets.length - 1;
                const border = isLast ? 'none' : '1px solid #E2DFD8';
                return (
                  <tr key={b.bucket}>
                    <td style={{ ...tdBase, borderBottom: border, fontWeight: 600, color: b.color }}>{b.bucket}</td>
                    <td style={{ ...tdMono, borderBottom: border, textAlign: 'right' }}><Rupee />{Math.round(b.total).toLocaleString('en-IN')}</td>
                    <td style={{ ...tdMuted, borderBottom: border, textAlign: 'right' }}>{b.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <AgingTable
        rows={outstanding}
        columns={['Invoice #', 'Date', 'Due Date', 'Customer', 'Invoice Amt', 'Received', 'Balance', 'Days Overdue', 'Bucket']}
        renderRow={r => [
          <span key="num" style={{ fontFamily: SANS, fontSize: 12.5, fontWeight: 700, color: '#1A1D23' }}>{r.number}</span>,
          <span key="date" style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', whiteSpace: 'nowrap' }}>{formatDate(r.date)}</span>,
          <span key="due"  style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', whiteSpace: 'nowrap' }}>{formatDate(r.due_date)}</span>,
          <span key="party" style={{ fontFamily: SANS, fontSize: 13, fontWeight: 500 }}>{r.party_name}</span>,
          <AmountCell key="total"   amount={r.total_amount} />,
          <AmountCell key="settled" amount={r.settled_amount} color="green" />,
          <AmountCell key="bal"     amount={r.balance} color="blue" />,
          <span key="days" style={{ fontFamily: SANS, fontSize: 12.5, color: r.days > 0 ? '#C13535' : '#A09EA8' }}>{r.days > 0 ? `${r.days}d` : 'Current'}</span>,
          <span key="bucket" style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', padding: '2.5px 8px', borderRadius: 20, fontSize: 10.5, fontWeight: 700, backgroundColor: getAgingBarColor(r.bucket) + '20', color: getAgingBarColor(r.bucket) }}>{r.bucket}</span>,
        ]}
        totalsRow={[
          'Total',
          '',
          '',
          `${outstanding.length} invoice${outstanding.length === 1 ? '' : 's'}`,
          <AmountCell key="t-total"   amount={outstanding.reduce((s, r) => s + r.total_amount, 0)} />,
          <AmountCell key="t-settled" amount={outstanding.reduce((s, r) => s + r.settled_amount, 0)} color="green" />,
          <AmountCell key="t-bal"     amount={totalOutstanding} color="blue" />,
          '',
          '',
        ]}
      />
    </div>
  );
}

// ── Payables Aging ─────────────────────────────────────────────

function PayablesAgingTab({ bills, company }: {
  bills: Bill[];
  company: { name?: string; gstin?: string; address?: string; city?: string; state?: string } | null | undefined;
}) {
  const outstanding = bills
    .filter(b => b.status !== 'Paid')
    .map(b => ({
      id: b.id,
      number: b.bill_number,
      date: b.date,
      party_name: b.vendor_name,
      total_amount: b.total_amount,
      settled_amount: b.paid_amount,
      balance: b.total_amount - b.paid_amount,
      days: Math.max(0, daysDiff(b.date)),
      bucket: getAgingBucket(Math.max(0, daysDiff(b.date))),
    }));

  const buckets = buildAgingSummary(outstanding);
  const maxBucket = Math.max(...buckets.map(b => b.total), 1);

  const downloadExcel = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadStyledExcel({
      filename: `Payables_Aging_${today}`,
      sheetName: 'Payables',
      title: 'PAYABLES AGING',
      company,
      metadata: [['As on', new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })]],
      columns: [
        { header: 'Bill #',          width: 14 },
        { header: 'Date',            width: 12 },
        { header: 'Vendor',          width: 30 },
        { header: 'Bill Amt',        width: 14, isAmount: true },
        { header: 'Paid',            width: 14, isAmount: true },
        { header: 'Balance',         width: 14, isAmount: true },
        { header: 'Days Since Bill', width: 14, align: 'right' },
        { header: 'Bucket',          width: 14 },
      ],
      rows: outstanding.map(r => [
        r.number,
        formatDate(r.date),
        r.party_name,
        Math.round(r.total_amount),
        Math.round(r.settled_amount),
        Math.round(r.balance),
        r.days,
        r.bucket,
      ]),
      totals: outstanding.length > 0
        ? ['Total', '', '', Math.round(outstanding.reduce((s, r) => s + r.total_amount, 0)),
                            Math.round(outstanding.reduce((s, r) => s + r.settled_amount, 0)),
                            Math.round(outstanding.reduce((s, r) => s + r.balance, 0)), '', '']
        : undefined,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={downloadExcel} style={{
          fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#1B4F82',
          backgroundColor: '#EBF2FB', border: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
        }}>↓ Download Excel</button>
      </div>
      <div className="pk-grid-2" style={{ gap: 14 }}>
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', padding: 16 }}>
          <h3 style={{ fontFamily: SANS, fontSize: 13, fontWeight: 700, color: '#1A1D23', marginBottom: 12 }}>Outstanding by Bucket</h3>
          {buckets.map(b => (
            <div key={b.bucket} className="pk-bar-row">
              <div style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#6B7280' }}>{b.bucket}</div>
              <div style={{ backgroundColor: '#F3F4F6', borderRadius: 20, height: 8, overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 20, width: `${(b.total / maxBucket) * 100}%`, backgroundColor: b.color, transition: 'width 0.4s' }} />
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#1A1D23', textAlign: 'right' }}><Rupee />{Math.round(b.total).toLocaleString('en-IN')}</div>
            </div>
          ))}
        </div>
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: SANS }}>
            <thead><tr>
              <th style={thBase}>Bucket</th>
              <th style={thRight}>Amount</th>
              <th style={thRight}>Count</th>
            </tr></thead>
            <tbody>
              {buckets.map((b, idx) => {
                const isLast = idx === buckets.length - 1;
                const border = isLast ? 'none' : '1px solid #E2DFD8';
                return (
                  <tr key={b.bucket}>
                    <td style={{ ...tdBase, borderBottom: border, fontWeight: 600, color: b.color }}>{b.bucket}</td>
                    <td style={{ ...tdMono, borderBottom: border, textAlign: 'right' }}><Rupee />{Math.round(b.total).toLocaleString('en-IN')}</td>
                    <td style={{ ...tdMuted, borderBottom: border, textAlign: 'right' }}>{b.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <AgingTable
        rows={outstanding}
        columns={['Bill #', 'Date', 'Vendor', 'Bill Amt', 'Paid', 'Balance', 'Days Since Bill', 'Bucket']}
        renderRow={r => [
          <span key="num"   style={{ fontFamily: SANS, fontSize: 12.5, fontWeight: 700, color: '#1A1D23' }}>{r.number}</span>,
          <span key="date"  style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', whiteSpace: 'nowrap' }}>{formatDate(r.date)}</span>,
          <span key="party" style={{ fontFamily: SANS, fontSize: 13, fontWeight: 500 }}>{r.party_name}</span>,
          <AmountCell key="total"   amount={r.total_amount} />,
          <AmountCell key="settled" amount={r.settled_amount} color="green" />,
          <AmountCell key="bal"     amount={r.balance} color="red" />,
          <span key="days"   style={{ fontFamily: SANS, fontSize: 12.5, color: '#6B7280' }}>{r.days}d</span>,
          <span key="bucket" style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', padding: '2.5px 8px', borderRadius: 20, fontSize: 10.5, fontWeight: 700, backgroundColor: getAgingBarColor(r.bucket) + '20', color: getAgingBarColor(r.bucket) }}>{r.bucket}</span>,
        ]}
        totalsRow={[
          'Total',
          '',
          `${outstanding.length} bill${outstanding.length === 1 ? '' : 's'}`,
          <AmountCell key="t-total"   amount={outstanding.reduce((s, r) => s + r.total_amount, 0)} />,
          <AmountCell key="t-settled" amount={outstanding.reduce((s, r) => s + r.settled_amount, 0)} color="green" />,
          <AmountCell key="t-bal"     amount={outstanding.reduce((s, r) => s + r.balance, 0)} color="red" />,
          '',
          '',
        ]}
      />
    </div>
  );
}

// ── Shared sub-components ──────────────────────────────────────

function StatCard({ label, value, color, accent }: { label: string; value: number; color: string; accent: string }) {
  return (
    <div style={{ backgroundColor: '#FFFFFF', border: `1px solid ${accent}20`, borderRadius: 16, padding: '18px 20px', boxShadow: `0 1px 4px ${accent}14` }}>
      <div style={{ fontFamily: SANS, fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 10 }}>{label}</div>
      <div style={{ fontFamily: SANS, fontSize: 24, fontWeight: 700, letterSpacing: '-0.5px', color }}>{value < 0 ? '-' : ''}<Rupee />{Math.abs(Math.round(value)).toLocaleString('en-IN')}</div>
    </div>
  );
}

function GSTBreakdownCard({ title, data }: { title: string; data: { igst: number; cgst: number; sgst: number; total: number } }) {
  return (
    <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #F3F4F6' }}>
        <h3 style={{ fontFamily: SANS, fontSize: 13, fontWeight: 700, color: '#1A1D23' }}>{title}</h3>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: SANS }}>
        <tbody>
          {[['IGST', data.igst], ['CGST', data.cgst], ['SGST', data.sgst], ['Total', data.total]].map(([label, val], i) => (
            <tr key={label as string}>
              <td style={{ padding: '10px 16px', fontSize: 13, color: i === 3 ? '#18171A' : '#6A6870', fontWeight: i === 3 ? 700 : 400, borderBottom: i < 3 ? '1px solid #E2DFD8' : 'none', backgroundColor: i === 3 ? '#F5F4F1' : 'transparent' }}>
                {label as string}
              </td>
              <td style={{ padding: '10px 16px', textAlign: 'right', borderBottom: i < 3 ? '1px solid #E2DFD8' : 'none', backgroundColor: i === 3 ? '#F5F4F1' : 'transparent' }}>
                <AmountCell amount={val as number} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NetPayableBox({ amount }: { amount: number }) {
  return (
    <div className="pk-banner-split" style={{ backgroundColor: '#1A6B4A', color: 'white', borderRadius: 16, padding: '20px 24px', alignItems: 'center', marginTop: 16 }}>
      <div>
        <div style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '1px', opacity: 0.75 }}>Net GST Payable for the period</div>
        <div style={{ fontFamily: SANS, fontSize: 11, opacity: 0.6, marginTop: 3 }}>Output Tax − Input Tax Credit (ITC)</div>
      </div>
      <div style={{ fontFamily: SANS, fontSize: 28, fontWeight: 700, letterSpacing: '-0.5px' }}>
        ₹{Math.round(Math.max(amount, 0)).toLocaleString('en-IN')}
      </div>
    </div>
  );
}

// ── Ledger ─────────────────────────────────────────────────────

type LedgerEntry = {
  id: string;
  date: string;
  particulars: string;
  debit: number;
  credit: number;
};

function LedgerTab({ invoices, bills, receipts, payments, creditNotes, company }: {
  invoices: Invoice[];
  bills: Bill[];
  receipts: Receipt[];
  payments: Payment[];
  creditNotes: CreditNote[];
  company: { name?: string; gstin?: string; address?: string; city?: string; state?: string } | null | undefined;
}) {
  const [party, setParty] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const parties = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach(i => set.add(i.customer_name));
    bills.forEach(b => set.add(b.vendor_name));
    receipts.forEach(r => set.add(r.customer_name));
    payments.forEach(p => set.add(p.vendor_name));
    creditNotes.forEach(cn => set.add(cn.customer_name));
    return ['All', ...Array.from(set).sort()];
  }, [invoices, bills, receipts, payments, creditNotes]);

  const entries = useMemo((): LedgerEntry[] => {
    const list: LedgerEntry[] = [];

    invoices.forEach(i => {
      // Drafts aren't real transactions — skip
      if (i.status === 'Draft') return;
      if (party !== 'All' && i.customer_name !== party) return;
      if (dateFrom && i.date < dateFrom) return;
      if (dateTo && i.date > dateTo) return;
      list.push({ id: 'inv-' + i.id, date: i.date, particulars: `Invoice ${i.invoice_number} — ${i.customer_name}`, debit: i.total_amount, credit: 0 });
    });

    bills.forEach(b => {
      if (party !== 'All' && b.vendor_name !== party) return;
      if (dateFrom && b.date < dateFrom) return;
      if (dateTo && b.date > dateTo) return;
      list.push({ id: 'bill-' + b.id, date: b.date, particulars: `Bill ${b.bill_number} — ${b.vendor_name}`, debit: 0, credit: b.total_amount });
    });

    receipts.forEach(r => {
      if (party !== 'All' && r.customer_name !== party) return;
      if (dateFrom && r.date < dateFrom) return;
      if (dateTo && r.date > dateTo) return;
      // Use gross amount in the party ledger — TDS lives in a separate TDS-receivable account
      list.push({ id: 'rcpt-' + r.id, date: r.date, particulars: `Receipt ${r.receipt_number} — ${r.customer_name}`, debit: 0, credit: r.amount });
    });

    payments.forEach(p => {
      if (party !== 'All' && p.vendor_name !== party) return;
      if (dateFrom && p.date < dateFrom) return;
      if (dateTo && p.date > dateTo) return;
      list.push({ id: 'pay-' + p.id, date: p.date, particulars: `Payment ${p.payment_number} — ${p.vendor_name}`, debit: p.amount, credit: 0 });
    });

    creditNotes.forEach(cn => {
      if (party !== 'All' && cn.customer_name !== party) return;
      if (dateFrom && cn.date < dateFrom) return;
      if (dateTo && cn.date > dateTo) return;
      list.push({
        id: 'cn-' + cn.id,
        date: cn.date,
        particulars: `Credit note ${cn.credit_note_number} — ${cn.customer_name} (against ${cn.invoice_number})`,
        debit: 0,
        credit: cn.total_amount,
      });
    });

    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [invoices, bills, receipts, payments, creditNotes, party, dateFrom, dateTo]);

  const { rows, runningBalance } = entries.reduce<{
    rows: Array<(typeof entries)[number] & { balance: number }>;
    runningBalance: number;
  }>(
    (acc, entry) => {
      const balance = acc.runningBalance + entry.debit - entry.credit;
      acc.rows.push({ ...entry, balance });
      acc.runningBalance = balance;
      return acc;
    },
    { rows: [], runningBalance: 0 },
  );

  const totalDebit  = rows.reduce((s, r) => s + r.debit, 0);
  const totalCredit = rows.reduce((s, r) => s + r.credit, 0);

  const downloadExcel = () => {
    const today = new Date();
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel =
      dateFrom && dateTo ? `${fmt(new Date(dateFrom))} to ${fmt(new Date(dateTo))}`
      : dateFrom         ? `${fmt(new Date(dateFrom))} onwards`
      : dateTo           ? `Up to ${fmt(new Date(dateTo))}`
      : 'All transactions';
    const partyLabel = party === 'All' ? 'All parties' : party;

    downloadStyledExcel({
      filename: ['Ledger', party === 'All' ? null : party.replace(/[^a-zA-Z0-9]+/g, '_'), today.toISOString().slice(0, 10)].filter(Boolean).join('_'),
      sheetName: 'Ledger',
      title: 'LEDGER STATEMENT',
      company,
      metadata: [['Party', partyLabel], ['Period', periodLabel]],
      columns: [
        { header: 'Date',         width: 14 },
        { header: 'Particulars',  width: 48 },
        { header: 'Debit (₹)',    width: 14, isAmount: true },
        { header: 'Credit (₹)',   width: 14, isAmount: true },
        { header: 'Balance (₹)',  width: 16, isAmount: true },
      ],
      rows: rows.map(r => [
        formatDate(r.date),
        r.particulars,
        r.debit  > 0 ? Math.round(r.debit)   : null,
        r.credit > 0 ? Math.round(r.credit)  : null,
        Math.round(r.balance),
      ]),
      totals: rows.length > 0
        ? ['Total', '', Math.round(totalDebit), Math.round(totalCredit), Math.round(runningBalance)]
        : undefined,
    });
  };

  const inputStyle: React.CSSProperties = {
    fontFamily: SANS, fontSize: 12.5, color: '#1A1D23',
    padding: '6px 10px', border: '1px solid #E2DFD8', borderRadius: 6,
    backgroundColor: '#FFFFFF', outline: 'none',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Filters */}
      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2DFD8', borderRadius: 12, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#A09EA8' }}>Party</label>
          <select value={party} onChange={e => setParty(e.target.value)} style={{ ...inputStyle, minWidth: 180 }}>
            {parties.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#A09EA8' }}>From</label>
          <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} style={inputStyle} />
          <label style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#A09EA8' }}>To</label>
          <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} style={inputStyle} />
        </div>
        {(dateFrom || dateTo || party !== 'All') && (
          <button onClick={() => { setParty('All'); setDateFrom(''); setDateTo(''); }}
            style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#C13535', background: 'none', border: '1px solid #C13535', padding: '5px 10px', borderRadius: 6, cursor: 'pointer' }}>
            Reset
          </button>
        )}
        <div style={{ marginLeft: 'auto' }}>
          <button onClick={downloadExcel} style={{
            fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#1B4F82',
            backgroundColor: '#EBF2FB', border: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
          }}>
            ↓ Download Excel
          </button>
        </div>
      </div>

      {/* Table */}
      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <div className="overflow-x-auto">
          <table style={{ width: '100%', minWidth: 700, borderCollapse: 'collapse', fontFamily: SANS }}>
            <thead>
              <tr>
                <th style={thBase}>Date</th>
                <th style={thBase}>Particulars</th>
                <th style={thRight}>Debit</th>
                <th style={thRight}>Credit</th>
                <th style={thRight}>Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const isLast = i === rows.length - 1;
                const border = isLast ? 'none' : '1px solid #E2DFD8';
                return (
                  <tr key={r.id} style={{ transition: 'background 0.1s' }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                  >
                    <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDate(r.date)}</td>
                    <td style={{ ...tdBase, borderBottom: border }}>{r.particulars}</td>
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                      {r.debit > 0 ? <AmountCell amount={r.debit} /> : <span style={{ color: '#9CA3AF', fontSize: 13 }}>—</span>}
                    </td>
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                      {r.credit > 0 ? <AmountCell amount={r.credit} color="green" /> : <span style={{ color: '#9CA3AF', fontSize: 13 }}>—</span>}
                    </td>
                    <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 700, color: r.balance >= 0 ? '#1B4F82' : '#C13535' }}>
                      {r.balance < 0 ? '-' : ''}<Rupee />{Math.abs(Math.round(r.balance)).toLocaleString('en-IN')}
                    </td>
                  </tr>
                );
              })}

              {/* Totals row */}
              {rows.length > 0 && (
                <tr style={{ backgroundColor: '#F9FAFB' }}>
                  <td style={{ ...tdBase, fontWeight: 700 }} colSpan={2}>Total</td>
                  <td style={{ ...tdMono, textAlign: 'right', fontWeight: 700 }}>₹{Math.round(totalDebit).toLocaleString('en-IN')}</td>
                  <td style={{ ...tdMono, textAlign: 'right', fontWeight: 700, color: '#1A6B4A' }}>₹{Math.round(totalCredit).toLocaleString('en-IN')}</td>
                  <td style={{ ...tdMono, textAlign: 'right', fontWeight: 700, color: runningBalance >= 0 ? '#1B4F82' : '#C13535' }}>
                    {runningBalance < 0 ? '-' : ''}<Rupee />{Math.abs(Math.round(runningBalance)).toLocaleString('en-IN')}
                  </td>
                </tr>
              )}

              {rows.length === 0 && (
                <tr><td colSpan={5} style={{ padding: '40px 24px', textAlign: 'center', fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>No ledger entries for the selected filters</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AgingTable<Row extends { id: string }>({ rows, columns, renderRow, totalsRow }: {
  rows: Row[];
  columns: string[];
  renderRow: (row: Row) => React.ReactNode[];
  totalsRow?: React.ReactNode[];
}) {
  return (
    <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
      <div className="overflow-x-auto">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: SANS }}>
          <thead>
            <tr>
              {columns.map(h => <th key={h} style={thBase}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const isLast = i === rows.length - 1 && !totalsRow;
              return (
                <tr key={row.id} style={{ transition: 'background 0.1s' }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                >
                  {renderRow(row).map((cell, j) => (
                    <td key={j} style={{ padding: '10px 16px', borderBottom: isLast ? 'none' : '1px solid #E2DFD8' }}>{cell}</td>
                  ))}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={columns.length} style={{ padding: '40px 24px', textAlign: 'center', fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>No outstanding items</td></tr>
            )}
            {totalsRow && rows.length > 0 && (
              <tr style={{ backgroundColor: '#F9FAFB', borderTop: '2px solid #1A1D23' }}>
                {totalsRow.map((cell, j) => (
                  <td key={j} style={{ padding: '12px 16px', fontFamily: SANS, fontSize: 13, fontWeight: 700, color: '#1A1D23' }}>{cell}</td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
