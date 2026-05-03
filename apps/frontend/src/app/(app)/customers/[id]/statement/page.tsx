'use client';
import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Printer, Download, FileText } from 'lucide-react';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useCustomerStore } from '@/store/useCustomerStore';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { useReceiptStore } from '@/store/useReceiptStore';
import { useToast } from '@/store/useToastStore';
import { SANS } from '@/lib/fonts';
import { formatDate } from '@/lib/formatters';
import { daysDiff } from '@/lib/formatters';
import { downloadStyledExcel } from '@/lib/excelExport';
import { downloadStatementPDF, openStatementPDF } from '@/lib/downloadStatementPDF';
import { Rupee } from '@/components/ui/Rupee';

const formatINR = (n: number): React.ReactNode => <><Rupee />{Math.round(n).toLocaleString('en-IN')}</>;

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function CustomerStatementPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const { company } = useCompanyStore();
  const toast = useToast();
  const { customers, fetchCustomers } = useCustomerStore();
  const { invoices, fetchInvoices } = useInvoiceStore();
  const { receipts, fetchReceipts } = useReceiptStore();
  const [from, setFrom] = useState<string>('');
  const [to, setTo]     = useState<string>('');

  useEffect(() => {
    if (!company?.id) return;
    fetchCustomers(company.id);
    fetchInvoices(company.id);
    fetchReceipts(company.id);
  }, [company?.id, fetchCustomers, fetchInvoices, fetchReceipts]);

  const customer = customers.find(c => c.id === id);

  const customerInvoices = useMemo(
    () => invoices.filter(i => i.customer_id === id && i.status !== 'Draft'),
    [invoices, id]
  );
  const customerReceipts = useMemo(
    () => receipts.filter(r => r.customer_id === id),
    [receipts, id]
  );

  // Combined chronological ledger with running balance
  const ledger = useMemo(() => {
    type Row = {
      date: string;
      type: 'invoice' | 'receipt';
      ref: string;
      description: string;
      debit: number;     // increases what customer owes us
      credit: number;    // decreases (received)
      balance: number;   // running
      sortKey: string;
    };
    const rows: Row[] = [];
    customerInvoices.forEach(i => {
      rows.push({
        date: i.date,
        type: 'invoice',
        ref: i.invoice_number ?? '—',
        description: 'Invoice',
        debit: i.total_amount,
        credit: 0,
        balance: 0,
        sortKey: `${i.date}-1-${i.id}`,
      });
      if ((i.credited_amount ?? 0) > 0) {
        rows.push({
          date: i.date,
          type: 'receipt',
          ref: i.invoice_number ?? '—',
          description: 'Credit note applied',
          debit: 0,
          credit: i.credited_amount ?? 0,
          balance: 0,
          sortKey: `${i.date}-2-${i.id}-cn`,
        });
      }
    });
    customerReceipts.forEach(r => {
      rows.push({
        date: r.date,
        type: 'receipt',
        ref: r.receipt_number,
        description: r.invoice_number
          ? `Receipt for ${r.invoice_number} (${r.payment_mode})`
          : `${r.narration ?? 'Standalone receipt'} (${r.payment_mode})`,
        debit: 0,
        credit: r.net_received,
        balance: 0,
        sortKey: `${r.date}-3-${r.id}`,
      });
    });
    rows.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    let bal = 0;
    rows.forEach(r => {
      bal += r.debit - r.credit;
      r.balance = bal;
    });
    return rows;
  }, [customerInvoices, customerReceipts]);

  const filtered = useMemo(() => {
    return ledger.filter(r => {
      if (from && r.date < from) return false;
      if (to   && r.date > to)   return false;
      return true;
    });
  }, [ledger, from, to]);

  // Aging on outstanding invoice balance only
  const aging = useMemo(() => {
    const buckets = { current: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 };
    customerInvoices.filter(i => i.status !== 'Paid').forEach(i => {
      const bal = i.total_amount - i.received_amount - (i.credited_amount ?? 0);
      if (bal <= 0) return;
      const days = i.due_date ? daysDiff(i.due_date) : 0;
      if (days <= 0)        buckets.current  += bal;
      else if (days <= 30)  buckets.d30      += bal;
      else if (days <= 60)  buckets.d60      += bal;
      else if (days <= 90)  buckets.d90      += bal;
      else                  buckets.d90plus  += bal;
    });
    return buckets;
  }, [customerInvoices]);

  const totals = useMemo(() => {
    const billed = customerInvoices.reduce((s, i) => s + i.total_amount, 0);
    const collected = customerReceipts.reduce((s, r) => s + r.net_received, 0);
    const credited = customerInvoices.reduce((s, i) => s + (i.credited_amount ?? 0), 0);
    const outstanding = billed - collected - credited;
    return { billed, collected, credited, outstanding };
  }, [customerInvoices, customerReceipts]);

  const downloadPDF = async () => {
    if (!customer) return;
    const today = new Date();
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel =
      from && to ? `${fmt(new Date(from))} to ${fmt(new Date(to))}`
      : from     ? `${fmt(new Date(from))} onwards`
      : to       ? `Up to ${fmt(new Date(to))}`
      : 'All transactions';
    try {
      await downloadStatementPDF({
        variant: 'customer',
        title: 'STATEMENT OF ACCOUNT',
        company: { name: company?.name ?? '—', gstin: company?.gstin, address: company?.address, city: company?.city, state: company?.state },
        party:   { name: customer.name, gstin: customer.gstin, address: customer.address, city: customer.city, state: customer.state },
        periodLabel,
        generatedOn: fmt(today),
        summary: [
          { label: 'Total Billed', value: totals.billed,      tone: 'default' },
          { label: 'Collected',    value: totals.collected,   tone: 'green' },
          { label: 'Credits',      value: totals.credited,    tone: 'amber' },
          { label: 'Outstanding',  value: totals.outstanding, tone: 'blue' },
        ],
        aging: totals.outstanding > 0 ? [
          { label: 'Current',    value: aging.current },
          { label: '1–30 days',  value: aging.d30 },
          { label: '31–60 days', value: aging.d60 },
          { label: '61–90 days', value: aging.d90 },
          { label: '90+ days',   value: aging.d90plus },
        ] : undefined,
        rows: filtered.map(r => ({
          date: formatDate(r.date),
          ref: r.ref,
          description: r.description,
          debit: r.debit,
          credit: r.credit,
          balance: r.balance,
        })),
        totals: {
          debit:   filtered.reduce((s, r) => s + r.debit, 0),
          credit:  filtered.reduce((s, r) => s + r.credit, 0),
          closing: totals.outstanding,
        },
      }, `Statement_${customer.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${today.toISOString().slice(0, 10)}`);
    } catch (e) {
      console.error('[CustomerStatement] PDF failed:', e);
      toast.error('Could not generate the statement PDF.');
    }
  };

  const viewPDF = async () => {
    if (!customer) return;
    const today = new Date();
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel =
      from && to ? `${fmt(new Date(from))} to ${fmt(new Date(to))}`
      : from     ? `${fmt(new Date(from))} onwards`
      : to       ? `Up to ${fmt(new Date(to))}`
      : 'All transactions';
    try {
      await openStatementPDF({
        variant: 'customer',
        title: 'STATEMENT OF ACCOUNT',
        company: { name: company?.name ?? '—', gstin: company?.gstin, address: company?.address, city: company?.city, state: company?.state },
        party:   { name: customer.name, gstin: customer.gstin, address: customer.address, city: customer.city, state: customer.state },
        periodLabel,
        generatedOn: fmt(today),
        summary: [
          { label: 'Total Billed', value: totals.billed,      tone: 'default' },
          { label: 'Collected',    value: totals.collected,   tone: 'green' },
          { label: 'Credits',      value: totals.credited,    tone: 'amber' },
          { label: 'Outstanding',  value: totals.outstanding, tone: 'blue' },
        ],
        aging: totals.outstanding > 0 ? [
          { label: 'Current',    value: aging.current },
          { label: '1–30 days',  value: aging.d30 },
          { label: '31–60 days', value: aging.d60 },
          { label: '61–90 days', value: aging.d90 },
          { label: '90+ days',   value: aging.d90plus },
        ] : undefined,
        rows: filtered.map(r => ({
          date: formatDate(r.date),
          ref: r.ref,
          description: r.description,
          debit: r.debit,
          credit: r.credit,
          balance: r.balance,
        })),
        totals: {
          debit:   filtered.reduce((s, r) => s + r.debit, 0),
          credit:  filtered.reduce((s, r) => s + r.credit, 0),
          closing: totals.outstanding,
        },
      }, `Statement_${customer.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${today.toISOString().slice(0, 10)}`);
    } catch (e) {
      console.error('[CustomerStatement] PDF preview failed:', e);
      toast.error('Could not open the statement preview.');
    }
  };

  const downloadExcel = () => {
    if (!customer) return;
    const today = new Date();
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel =
      from && to ? `${fmt(new Date(from))} to ${fmt(new Date(to))}`
      : from     ? `${fmt(new Date(from))} onwards`
      : to       ? `Up to ${fmt(new Date(to))}`
      : 'All transactions';

    downloadStyledExcel({
      filename: `Statement_${customer.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${today.toISOString().slice(0, 10)}`,
      sheetName: 'Statement',
      title: 'STATEMENT OF ACCOUNT',
      company,
      metadata: [
        ['Customer', customer.name],
        ['GSTIN', customer.gstin ?? '—'],
        ['Period', periodLabel],
      ],
      columns: [
        { header: 'Date',         width: 14 },
        { header: 'Reference',    width: 18 },
        { header: 'Description',  width: 38 },
        { header: 'Debit (₹)',    width: 14, isAmount: true },
        { header: 'Credit (₹)',   width: 14, isAmount: true },
        { header: 'Balance (₹)',  width: 16, isAmount: true },
      ],
      rows: filtered.map(r => [
        formatDate(r.date),
        r.ref,
        r.description,
        r.debit  > 0 ? Math.round(r.debit)  : null,
        r.credit > 0 ? Math.round(r.credit) : null,
        Math.round(r.balance),
      ]),
      totals: filtered.length > 0
        ? ['Total', '', '',
           Math.round(filtered.reduce((s, r) => s + r.debit,  0)),
           Math.round(filtered.reduce((s, r) => s + r.credit, 0)),
           Math.round(totals.outstanding)]
        : undefined,
    });
  };

  if (!customer) {
    return (
      <div className="pk-statement-page">
        <button onClick={() => router.push('/customers')} style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 16 }}>
          <ArrowLeft size={14} /> Back to Customers
        </button>
        <p style={{ fontFamily: SANS, color: '#9CA3AF' }}>Customer not found.</p>
      </div>
    );
  }

  return (
    <div className="statement-page pk-statement-page">
      <div className="no-print pk-statement-toolbar">
        <button onClick={() => router.push('/customers')} style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeft size={14} /> Back to Customers
        </button>
        <div className="pk-statement-actions">
          <button
            onClick={viewPDF}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 14px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#1B4F82', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <FileText size={13} /> View PDF
          </button>
          <button
            onClick={downloadPDF}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 14px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#C13535', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <FileText size={13} /> PDF
          </button>
          <button
            onClick={downloadExcel}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 14px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#1B4F82', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Download size={13} /> Excel
          </button>
          <button
            onClick={() => window.print()}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 14px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#1A1D23', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      <div className="print-keep" style={{ backgroundColor: '#FFF', border: '1px solid #E5E7EB', borderRadius: 14, padding: 24, marginBottom: 16 }}>
        <div className="pk-statement-header" style={{ marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid #F3F4F6' }}>
          <div style={{ flex: '1 1 60%', minWidth: 0 }}>
            <p style={{ fontFamily: SANS, fontSize: 11, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.5 }}>Statement of Account</p>
            <h1 style={{ fontFamily: SANS, fontSize: 22, fontWeight: 700, color: '#1A1D23', marginTop: 6, wordBreak: 'break-word' }}>{customer.name}</h1>
            {customer.gstin && <p style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', marginTop: 2 }}>GSTIN: {customer.gstin}</p>}
            {(customer.address || customer.city || customer.state) && (
              <p style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', marginTop: 4 }}>
                {[customer.address, customer.city, customer.state].filter(Boolean).join(', ')}
              </p>
            )}
          </div>
          <div style={{ textAlign: 'right', flex: '0 1 auto', minWidth: 0 }}>
            <p style={{ fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>From</p>
            <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23', wordBreak: 'break-word' }}>{company?.name ?? '—'}</p>
            {company?.gstin && <p style={{ fontFamily: SANS, fontSize: 11, color: '#6B7280' }}>{company.gstin}</p>}
          </div>
        </div>

        <div className="pk-grid-4" style={{ marginBottom: 12 }}>
          {[
            { label: 'Total Billed',  value: totals.billed,      color: '#1A1D23' },
            { label: 'Collected',     value: totals.collected,   color: '#1A6B4A' },
            { label: 'Credits',       value: totals.credited,    color: '#A8560A' },
            { label: 'Outstanding',   value: totals.outstanding, color: '#1B4F82' },
          ].map(s => (
            <div key={s.label} style={{ backgroundColor: '#F9FAFB', borderRadius: 10, padding: 12 }}>
              <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 600, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.4 }}>{s.label}</p>
              <p style={{ fontFamily: SANS, fontSize: 17, fontWeight: 700, color: s.color, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{formatINR(s.value)}</p>
            </div>
          ))}
        </div>

        {totals.outstanding > 0 && (
          <div style={{ backgroundColor: '#F9FAFB', borderRadius: 10, padding: 12 }}>
            <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 600, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>Aging on outstanding</p>
            <div className="pk-grid-5" style={{ gap: 8 }}>
              {[
                { label: 'Current',   value: aging.current },
                { label: '1–30 days', value: aging.d30 },
                { label: '31–60 days', value: aging.d60 },
                { label: '61–90 days', value: aging.d90 },
                { label: '90+ days',   value: aging.d90plus },
              ].map(a => (
                <div key={a.label}>
                  <p style={{ fontFamily: SANS, fontSize: 10.5, color: '#9CA3AF' }}>{a.label}</p>
                  <p style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, color: a.value > 0 ? '#1A1D23' : '#D1D5DB', marginTop: 2 }}>{a.value > 0 ? formatINR(a.value) : '—'}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="no-print pk-toolbar" style={{ marginBottom: 12 }}>
        <label style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          From
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: 6, fontSize: 12 }} />
        </label>
        <label style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          To
          <input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: 6, fontSize: 12 }} />
        </label>
        {(from || to) && (
          <button onClick={() => { setFrom(''); setTo(''); }} style={{ fontFamily: SANS, fontSize: 12, color: '#1A6B4A', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>Clear</button>
        )}
      </div>

      <div style={{ backgroundColor: '#FFF', border: '1px solid #E5E7EB', borderRadius: 12, overflow: 'hidden' }}>
        <div className="pk-table-shell">
        <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse' }}>
          <thead style={{ backgroundColor: '#F9FAFB' }}>
            <tr>
              <th style={th}>Date</th>
              <th style={th}>Reference</th>
              <th style={th}>Description</th>
              <th style={{ ...th, textAlign: 'right' }}>Debit</th>
              <th style={{ ...th, textAlign: 'right' }}>Credit</th>
              <th style={{ ...th, textAlign: 'right' }}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} style={{ ...td, textAlign: 'center', color: '#9CA3AF', padding: '24px 12px' }}>
                  No transactions in this date range.
                </td>
              </tr>
            )}
            {filtered.map((r, i) => (
              <tr key={i}>
                <td style={td}>{formatDate(r.date)}</td>
                <td style={{ ...td, fontFamily: SANS, fontSize: 12, color: '#6B7280' }}>{r.ref}</td>
                <td style={td}>{r.description}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: SANS, color: r.debit > 0 ? '#1A1D23' : '#D1D5DB' }}>{r.debit > 0 ? formatINR(r.debit) : '—'}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: SANS, color: r.credit > 0 ? '#1A6B4A' : '#D1D5DB' }}>{r.credit > 0 ? formatINR(r.credit) : '—'}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: SANS, fontWeight: 600 }}>{formatINR(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

const th: React.CSSProperties = {
  fontFamily: SANS, fontSize: 10.5, fontWeight: 700, color: '#6B7280',
  textTransform: 'uppercase', letterSpacing: 0.4,
  padding: '10px 12px', textAlign: 'left', borderBottom: '1px solid #E5E7EB',
};
const td: React.CSSProperties = {
  fontFamily: SANS, fontSize: 13, color: '#1A1D23',
  padding: '10px 12px', borderBottom: '1px solid #F3F4F6',
};
