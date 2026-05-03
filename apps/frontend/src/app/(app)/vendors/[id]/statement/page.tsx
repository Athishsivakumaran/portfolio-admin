'use client';
import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Printer, Download, FileText } from 'lucide-react';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useVendorStore } from '@/store/useVendorStore';
import { useBillStore } from '@/store/useBillStore';
import { usePaymentStore } from '@/store/usePaymentStore';
import { useToast } from '@/store/useToastStore';
import { SANS } from '@/lib/fonts';
import { formatDate, daysDiff } from '@/lib/formatters';
import { downloadStyledExcel } from '@/lib/excelExport';
import { downloadStatementPDF, openStatementPDF } from '@/lib/downloadStatementPDF';
import { Rupee } from '@/components/ui/Rupee';

const formatINR = (n: number): React.ReactNode => <><Rupee />{Math.round(n).toLocaleString('en-IN')}</>;

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function VendorStatementPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const { company } = useCompanyStore();
  const toast = useToast();
  const { vendors, fetchVendors } = useVendorStore();
  const { bills, fetchBills } = useBillStore();
  const { payments, fetchPayments } = usePaymentStore();
  const [from, setFrom] = useState<string>('');
  const [to, setTo]     = useState<string>('');

  useEffect(() => {
    if (!company?.id) return;
    fetchVendors(company.id);
    fetchBills(company.id);
    fetchPayments(company.id);
  }, [company?.id, fetchVendors, fetchBills, fetchPayments]);

  const vendor = vendors.find(v => v.id === id);

  const vendorBills = useMemo(
    () => bills.filter(b => b.vendor_id === id),
    [bills, id]
  );
  const vendorPayments = useMemo(
    () => payments.filter(p => p.vendor_id === id),
    [payments, id]
  );

  const ledger = useMemo(() => {
    type Row = {
      date: string;
      type: 'bill' | 'payment';
      ref: string;
      description: string;
      debit: number;     // we owe vendor
      credit: number;    // we paid (reduces what we owe)
      balance: number;
      sortKey: string;
    };
    const rows: Row[] = [];
    vendorBills.forEach(b => {
      rows.push({
        date: b.date,
        type: 'bill',
        ref: b.bill_number,
        description: b.gl_account ? `Bill — ${b.gl_account}` : 'Bill',
        debit: b.total_amount,
        credit: 0,
        balance: 0,
        sortKey: `${b.date}-1-${b.id}`,
      });
    });
    vendorPayments.forEach(p => {
      rows.push({
        date: p.date,
        type: 'payment',
        ref: p.payment_number,
        description: p.bill_number
          ? `Payment for ${p.bill_number} (${p.payment_mode})`
          : `${p.narration ?? 'Standalone payment'} (${p.payment_mode})`,
        debit: 0,
        credit: p.net_paid,
        balance: 0,
        sortKey: `${p.date}-2-${p.id}`,
      });
    });
    rows.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    let bal = 0;
    rows.forEach(r => {
      bal += r.debit - r.credit;
      r.balance = bal;
    });
    return rows;
  }, [vendorBills, vendorPayments]);

  const filtered = useMemo(() => {
    return ledger.filter(r => {
      if (from && r.date < from) return false;
      if (to   && r.date > to)   return false;
      return true;
    });
  }, [ledger, from, to]);

  const aging = useMemo(() => {
    const buckets = { current: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 };
    vendorBills.filter(b => b.status !== 'Paid').forEach(b => {
      const bal = b.total_amount - b.paid_amount;
      if (bal <= 0) return;
      const days = b.due_date ? daysDiff(b.due_date) : 0;
      if (days <= 0)        buckets.current  += bal;
      else if (days <= 30)  buckets.d30      += bal;
      else if (days <= 60)  buckets.d60      += bal;
      else if (days <= 90)  buckets.d90      += bal;
      else                  buckets.d90plus  += bal;
    });
    return buckets;
  }, [vendorBills]);

  const totals = useMemo(() => {
    const billed = vendorBills.reduce((s, b) => s + b.total_amount, 0);
    const paid   = vendorPayments.reduce((s, p) => s + p.net_paid, 0);
    const outstanding = billed - paid;
    return { billed, paid, outstanding };
  }, [vendorBills, vendorPayments]);

  const downloadPDF = async () => {
    if (!vendor) return;
    const today = new Date();
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel =
      from && to ? `${fmt(new Date(from))} to ${fmt(new Date(to))}`
      : from     ? `${fmt(new Date(from))} onwards`
      : to       ? `Up to ${fmt(new Date(to))}`
      : 'All transactions';
    try {
      await downloadStatementPDF({
        variant: 'vendor',
        title: 'VENDOR STATEMENT',
        company: { name: company?.name ?? '—', gstin: company?.gstin, address: company?.address, city: company?.city, state: company?.state },
        party:   { name: vendor.name, gstin: vendor.gstin, address: vendor.address, city: vendor.city, state: vendor.state },
        periodLabel,
        generatedOn: fmt(today),
        summary: [
          { label: 'Total Billed', value: totals.billed,      tone: 'default' },
          { label: 'Paid',         value: totals.paid,        tone: 'green' },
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
      }, `Statement_${vendor.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${today.toISOString().slice(0, 10)}`);
    } catch (e) {
      console.error('[VendorStatement] PDF failed:', e);
      toast.error('Could not generate the vendor statement PDF.');
    }
  };

  const viewPDF = async () => {
    if (!vendor) return;
    const today = new Date();
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel =
      from && to ? `${fmt(new Date(from))} to ${fmt(new Date(to))}`
      : from     ? `${fmt(new Date(from))} onwards`
      : to       ? `Up to ${fmt(new Date(to))}`
      : 'All transactions';
    try {
      await openStatementPDF({
        variant: 'vendor',
        title: 'VENDOR STATEMENT',
        company: { name: company?.name ?? '—', gstin: company?.gstin, address: company?.address, city: company?.city, state: company?.state },
        party:   { name: vendor.name, gstin: vendor.gstin, address: vendor.address, city: vendor.city, state: vendor.state },
        periodLabel,
        generatedOn: fmt(today),
        summary: [
          { label: 'Total Billed', value: totals.billed,      tone: 'default' },
          { label: 'Paid',         value: totals.paid,        tone: 'green' },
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
          debit: filtered.reduce((s, r) => s + r.debit, 0),
          credit: filtered.reduce((s, r) => s + r.credit, 0),
          closing: totals.outstanding,
        },
      }, `Vendor_Statement_${vendor.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${today.toISOString().slice(0, 10)}`);
    } catch (e) {
      console.error('[VendorStatement] PDF preview failed:', e);
      toast.error('Could not open the vendor statement preview.');
    }
  };

  const downloadExcel = () => {
    if (!vendor) return;
    const today = new Date();
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel =
      from && to ? `${fmt(new Date(from))} to ${fmt(new Date(to))}`
      : from     ? `${fmt(new Date(from))} onwards`
      : to       ? `Up to ${fmt(new Date(to))}`
      : 'All transactions';

    downloadStyledExcel({
      filename: `Statement_${vendor.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${today.toISOString().slice(0, 10)}`,
      sheetName: 'Statement',
      title: 'VENDOR STATEMENT',
      company,
      metadata: [
        ['Vendor', vendor.name],
        ['GSTIN', vendor.gstin ?? '—'],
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

  if (!vendor) {
    return (
      <div className="pk-statement-page">
        <button onClick={() => router.push('/vendors')} style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 16 }}>
          <ArrowLeft size={14} /> Back to Vendors
        </button>
        <p style={{ fontFamily: SANS, color: '#9CA3AF' }}>Vendor not found.</p>
      </div>
    );
  }

  return (
    <div className="statement-page pk-statement-page">
      <div className="no-print pk-statement-toolbar">
        <button onClick={() => router.push('/vendors')} style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeft size={14} /> Back to Vendors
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
            <p style={{ fontFamily: SANS, fontSize: 11, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.5 }}>Vendor Statement</p>
            <h1 style={{ fontFamily: SANS, fontSize: 22, fontWeight: 700, color: '#1A1D23', marginTop: 6, wordBreak: 'break-word' }}>{vendor.name}</h1>
            {vendor.gstin && <p style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', marginTop: 2 }}>GSTIN: {vendor.gstin}</p>}
            {(vendor.address || vendor.city || vendor.state) && (
              <p style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', marginTop: 4 }}>
                {[vendor.address, vendor.city, vendor.state].filter(Boolean).join(', ')}
              </p>
            )}
          </div>
          <div style={{ textAlign: 'right', flex: '0 1 auto', minWidth: 0 }}>
            <p style={{ fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>Account holder</p>
            <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23', wordBreak: 'break-word' }}>{company?.name ?? '—'}</p>
            {company?.gstin && <p style={{ fontFamily: SANS, fontSize: 11, color: '#6B7280' }}>{company.gstin}</p>}
          </div>
        </div>

        <div className="pk-grid-3" style={{ marginBottom: 12 }}>
          {[
            { label: 'Total Billed', value: totals.billed,      color: '#1A1D23' },
            { label: 'Paid',         value: totals.paid,        color: '#1A6B4A' },
            { label: 'Outstanding',  value: totals.outstanding, color: '#1B4F82' },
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
                { label: 'Current',    value: aging.current },
                { label: '1–30 days',  value: aging.d30 },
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
