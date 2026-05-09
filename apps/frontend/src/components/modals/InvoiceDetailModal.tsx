'use client';
import { useState, useEffect } from 'react';
import { X, Edit2, FileDown, CheckCircle2, Trash2, FileMinus } from 'lucide-react';
import { useInvoicePDF } from '@/hooks/useInvoicePDF';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useCreditNoteStore } from '@/store/useCreditNoteStore';
import { useToast } from '@/store/useToastStore';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AmountCell } from '@/components/ui/AmountCell';
import { formatDate, formatDateShort } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import { NewInvoiceModal } from '@/components/modals/NewInvoiceModal';
import { NewCreditNoteModal } from '@/components/modals/NewCreditNoteModal';
import type { CreditNote, Invoice } from '@/types';

const row = (label: string, value: React.ReactNode) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '6px 0', borderBottom: '1px solid #F7F8FA' }}>
    <span style={{ fontFamily: SANS, fontSize: 12, color: '#9CA3AF', fontWeight: 600 }}>{label}</span>
    <span style={{ fontFamily: SANS, fontSize: 13, color: '#1A1D23', fontWeight: 500 }}>{value}</span>
  </div>
);

interface Props {
  invoice: Invoice | null;
  onClose: () => void;
}

export function InvoiceDetailModal({ invoice, onClose }: Props) {
  const { openInvoicePDF, loading: pdfLoading } = useInvoicePDF();
  const { approveInvoice, deleteInvoice } = useInvoiceStore();
  const { company } = useCompanyStore();
  const { creditNotes, fetchCreditNotes, deleteCreditNote, mutating: cnMutating } = useCreditNoteStore();
  const toast = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [cnOpen, setCnOpen] = useState(false);
  const [editingCreditNote, setEditingCreditNote] = useState<CreditNote | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleApprove = async () => {
    if (!invoice) return;
    setApproving(true);
    setActionError(null);
    try {
      await approveInvoice(invoice.id, company?.id ?? '');
      onClose();
    } catch (e) {
      console.error('[handleApprove] failed:', e);
      setActionError(e instanceof Error ? e.message : 'Failed to issue invoice');
    } finally {
      setApproving(false);
    }
  };

  const handleDelete = async () => {
    if (!invoice) return;
    if (!window.confirm(`Delete invoice ${invoice.invoice_number}? This cannot be undone.`)) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteInvoice(invoice.id, company?.id ?? '');
      onClose();
    } catch (e) {
      console.error('[handleDelete] failed:', e);
      setActionError(e instanceof Error ? e.message : 'Failed to delete invoice');
    } finally {
      setDeleting(false);
    }
  };

  // Fetch credit notes when invoice changes
  useEffect(() => {
    if (invoice) fetchCreditNotes(invoice.id);
  }, [fetchCreditNotes, invoice]);

  // BUG-10: Escape key closes modal — but yield to nested modals if open
  useEffect(() => {
    if (!invoice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editOpen || cnOpen || editingCreditNote) return; // child modal owns Escape
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [invoice, onClose, editOpen, cnOpen, editingCreditNote]);

  // Lock body scroll while modal is open
  useEffect(() => {
    if (!invoice) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [invoice]);

  if (!invoice) return null;

  return (
    <>
      <div
        style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.38)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        onClick={e => e.target === e.currentTarget && onClose()}
      >
        <div style={{
          backgroundColor: '#FFFFFF', borderRadius: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
          width: '100%', maxWidth: 680, maxHeight: '90vh', display: 'flex', flexDirection: 'column',
          animation: 'modalIn 0.15s ease-out',
        }}>
          <style>{`@keyframes modalIn { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }`}</style>

          {/* Header */}
          <div className="pk-actions-wrap" style={{ justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #E5E7EB', flexShrink: 0 }}>
            <div className="pk-actions-wrap" style={{ gap: 10 }}>
              <span style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: invoice.invoice_number ? '#1A1D23' : '#9CA3AF' }}>
                {invoice.invoice_number || '— Draft —'}
              </span>
              <StatusBadge status={invoice.status} />
            </div>
            <div className="pk-actions-wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
              {invoice.status !== 'Draft' && (
                <button
                  onClick={async () => {
                    try {
                      await openInvoicePDF(invoice.id);
                    } catch (error) {
                      console.error('[InvoiceDetailModal] PDF generation failed:', error);
                      toast.error('Could not open the invoice PDF.');
                    }
                  }}
                  disabled={pdfLoading}
                  style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#1B4F82', backgroundColor: '#EBF2FB', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: pdfLoading ? 'default' : 'pointer', opacity: pdfLoading ? 0.6 : 1 }}
                  onMouseEnter={e => { if (!pdfLoading) e.currentTarget.style.opacity = '0.8'; }}
                  onMouseLeave={e => { e.currentTarget.style.opacity = pdfLoading ? '0.6' : '1'; }}
                >
                  <FileDown size={12} /> {pdfLoading ? 'Generating…' : 'View PDF'}
                </button>
              )}
              {invoice.status === 'Draft' && (
                <button
                  onClick={handleApprove}
                  disabled={approving}
                  style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#1A6B4A', backgroundColor: '#EAF4EF', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: approving ? 'default' : 'pointer', opacity: approving ? 0.6 : 1 }}
                  onMouseEnter={e => { if (!approving) e.currentTarget.style.opacity = '0.8'; }}
                  onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
                >
                  <CheckCircle2 size={12} /> {approving ? 'Approving…' : 'Approve'}
                </button>
              )}
              {invoice.status !== 'Draft' && (
                <button
                  onClick={() => setCnOpen(true)}
                  style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#A8560A', backgroundColor: '#FEF4E8', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: 'pointer' }}
                  onMouseEnter={e => { e.currentTarget.style.opacity = '0.8'; }}
                  onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
                >
                  <FileMinus size={12} /> Credit Note
                </button>
              )}
              <button
                onClick={() => setEditOpen(true)}
                style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#1A1D23', backgroundColor: '#F7F8FA', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: 'pointer' }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#E5E7EB'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
              >
                <Edit2 size={12} /> Edit
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#C13535', backgroundColor: '#FDF0EF', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: deleting ? 'default' : 'pointer', opacity: deleting ? 0.6 : 1 }}
                onMouseEnter={e => { if (!deleting) e.currentTarget.style.opacity = '0.8'; }}
                onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
              >
                <Trash2 size={12} /> {deleting ? 'Deleting…' : 'Delete'}
              </button>
              <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, borderRadius: 10, color: '#9CA3AF', display: 'flex' }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F7F8FA'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {actionError && (
            <div style={{ backgroundColor: '#FDF0EF', borderBottom: '1px solid #F5C6C6', padding: '10px 20px', fontFamily: SANS, fontSize: 12.5, color: '#C13535', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>{actionError}</span>
              <button onClick={() => setActionError(null)} style={{ background: 'none', border: 'none', color: '#C13535', cursor: 'pointer', padding: 0, fontSize: 16, lineHeight: 1 }}>×</button>
            </div>
          )}

          {/* Body */}
          <div style={{ overflowY: 'auto', flex: 1, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* ── Section 1: Bill To / Ship To / Meta ── */}
            <div className="pk-detail-grid-2" style={{ gap: 16 }}>
              <div>
                <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 6 }}>Bill To (Customer)</p>
                <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>{invoice.customer_name}</p>
                {invoice.customer_gstin && <p style={{ fontFamily: SANS, fontSize: 11, color: '#6B7280', marginTop: 2 }}>GSTIN: {invoice.customer_gstin}</p>}
                {invoice.place_of_supply && <p style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', marginTop: 2 }}>{invoice.place_of_supply}</p>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {row('Date', formatDate(invoice.date))}
                {invoice.due_date && row('Due Date', formatDate(invoice.due_date))}
                {invoice.payment_terms && row('Payment Terms', invoice.payment_terms)}
                {row('GST Type', invoice.gst_type)}
                {row('GST Rate', (() => {
                  const rates = [...new Set((invoice.line_items ?? []).map(li =>
                    (li as typeof li & { gst_rate?: number }).gst_rate ?? invoice.gst_rate ?? 18))];
                  return rates.length > 1 ? `Mixed (${rates.map(r => r + '%').join(', ')})` : `${rates[0] ?? invoice.gst_rate}%`;
                })())}
              </div>
            </div>

            {/* BUG FIX v2 #5: Ship to block (only if different from bill to) */}
            {invoice.shipping_address && (
              <div style={{ background: '#F9FAFB', borderRadius: 8, padding: '12px 14px' }}>
                <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 6 }}>Ship To (Consignee)</p>
                <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#1A1D23', whiteSpace: 'pre-line' }}>{invoice.shipping_address}</p>
              </div>
            )}

            {/* ── Section 2: References & Logistics ── */}
            {(invoice.reference_number || invoice.buyers_order_no || invoice.delivery_note ||
              invoice.dispatched_through || invoice.motor_vehicle_no || invoice.destination ||
              invoice.terms_of_delivery) && (
              <div>
                <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 8 }}>References &amp; Logistics</p>
                <div className="pk-detail-grid-2" style={{ gap: '4px 16px' }}>
                  {invoice.reference_number && row('Reference / PO #', invoice.reference_number)}
                  {invoice.buyers_order_no && row("Buyer's Order No.", invoice.buyers_order_no)}
                  {invoice.delivery_note && row('Delivery Note', invoice.delivery_note)}
                  {invoice.dispatched_through && row('Dispatched Through', invoice.dispatched_through)}
                  {invoice.motor_vehicle_no && row('Vehicle No.', invoice.motor_vehicle_no)}
                  {invoice.destination && row('Destination', invoice.destination)}
                  {invoice.terms_of_delivery && row('Terms of Delivery', invoice.terms_of_delivery)}
                </div>
              </div>
            )}

            {/* ── Section 3: Line items ── */}
            {(invoice.line_items ?? []).length > 0 && (
              <div style={{ border: '1px solid #E5E7EB', borderRadius: 8, overflow: 'hidden' }}>
                <div className="pk-table-shell">
                <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: SANS }}>
                  <thead>
                    <tr style={{ backgroundColor: '#F7F8FA' }}>
                      {/* PHASE 4: GST % column added */}
                      {['Description', 'HSN/SAC', 'Qty', 'Rate', 'Disc %', 'GST %', 'Amount'].map((h, i) => (
                        <th key={h} style={{ padding: '7px 12px', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#9CA3AF', textAlign: i === 0 ? 'left' : i === 1 ? 'left' : 'right', borderBottom: '1px solid #E5E7EB' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(invoice.line_items ?? []).map((li, i) => (
                      <tr key={i} style={{ borderBottom: i < (invoice.line_items ?? []).length - 1 ? '1px solid #E5E7EB' : 'none' }}>
                        <td style={{ padding: '8px 12px', fontSize: 13, color: '#1A1D23' }}>{li.description}</td>
                        <td style={{ padding: '8px 12px', fontFamily: SANS, fontSize: 11, color: '#6B7280' }}>{li.hsn_sac || '—'}</td>
                        <td style={{ padding: '8px 12px', fontFamily: SANS, fontSize: 12.5, textAlign: 'right', color: '#6B7280' }}>{li.quantity}</td>
                        <td style={{ padding: '8px 12px', fontSize: 13, textAlign: 'right', color: '#6B7280' }}>₹{Math.round(li.rate).toLocaleString('en-IN')}</td>
                        <td style={{ padding: '8px 12px', fontSize: 13, textAlign: 'right', color: (li.discount_percent ?? 0) > 0 ? '#A8560A' : '#9CA3AF' }}>
                          {(li.discount_percent ?? 0) > 0 ? `${li.discount_percent}%` : '—'}
                        </td>
                        {/* PHASE 4: GST % per line */}
                        <td style={{ padding: '8px 12px', fontSize: 13, textAlign: 'right', color: '#6B7280' }}>
                          {(li as typeof li & { gst_rate?: number }).gst_rate ?? invoice.gst_rate ?? 18}%
                        </td>
                        <td style={{ padding: '8px 12px', fontSize: 13, textAlign: 'right', fontWeight: 600, color: '#1A1D23' }}>₹{Math.round(li.amount).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            )}

            {/* ── Section 4: Totals ── */}
            {(() => {
              // BUG-03: Compute per-rate GST breakdown from line items.
              // BUG-02: Use floor/ceil split so cgst + sgst = lineGst exactly.
              const lineItems = invoice.line_items ?? [];
              const rateMap = new Map<number, { cgst: number; sgst: number; igst: number }>();
              for (const li of lineItems) {
                const rate = (li as typeof li & { gst_rate?: number }).gst_rate ?? invoice.gst_rate ?? 18;
                const lineTaxable = Math.round(li.quantity * li.rate * (1 - (li.discount_percent ?? 0) / 100));
                const lineGst = Math.round(lineTaxable * rate / 100);
                const e = rateMap.get(rate) ?? { cgst: 0, sgst: 0, igst: 0 };
                if (invoice.gst_type === 'CGST+SGST') {
                  e.cgst += Math.floor(lineGst / 2);
                  e.sgst += lineGst - Math.floor(lineGst / 2);
                } else {
                  e.igst += lineGst;
                }
                rateMap.set(rate, e);
              }
              const rateWise = Array.from(rateMap.entries()).sort((a, b) => a[0] - b[0]);
              const useComputed = rateWise.length > 0;

              return (
                <div style={{ backgroundColor: '#F7F8FA', borderRadius: 8, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#6B7280', fontFamily: SANS }}>
                    <span>Taxable Amount</span><AmountCell amount={invoice.taxable_amount} />
                  </div>

                  {useComputed ? (
                    rateWise.map(([rate, amt]) =>
                      invoice.gst_type === 'CGST+SGST' ? (
                        <span key={rate}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF', fontFamily: SANS }}>
                            <span>CGST @ {rate / 2}%</span><AmountCell amount={amt.cgst} />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF', fontFamily: SANS }}>
                            <span>SGST @ {rate / 2}%</span><AmountCell amount={amt.sgst} />
                          </div>
                        </span>
                      ) : (
                        <div key={rate} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF', fontFamily: SANS }}>
                          <span>IGST @ {rate}%</span><AmountCell amount={amt.igst} />
                        </div>
                      )
                    )
                  ) : (
                    invoice.gst_type === 'CGST+SGST' ? (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF', fontFamily: SANS }}>
                          <span>CGST</span><AmountCell amount={invoice.cgst_amount} />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF', fontFamily: SANS }}>
                          <span>SGST</span><AmountCell amount={invoice.sgst_amount} />
                        </div>
                      </>
                    ) : (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF', fontFamily: SANS }}>
                        <span>IGST</span><AmountCell amount={invoice.igst_amount} />
                      </div>
                    )
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#1A1D23', borderTop: '1px solid #E5E7EB', paddingTop: 8, marginTop: 2, fontFamily: SANS }}>
                    <span>Grand Total</span><AmountCell amount={invoice.total_amount} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: SANS }}>
                    <span style={{ color: '#6B7280' }}>Received</span><AmountCell amount={invoice.received_amount} color="green" />
                  </div>
                  {(invoice.credited_amount ?? 0) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: SANS }}>
                      <span style={{ color: '#A8560A' }}>Credit Notes</span><AmountCell amount={invoice.credited_amount} color="amber" />
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: SANS }}>
                    <span style={{ color: '#6B7280' }}>Balance</span><AmountCell amount={invoice.total_amount - invoice.received_amount - (invoice.credited_amount ?? 0)} color="blue" />
                  </div>
                </div>
              );
            })()}

            {/* ── Section 5: Notes ── */}
            {invoice.notes && (
              <div style={{ backgroundColor: '#FEF4E8', border: '1px solid #f0c89a', borderRadius: 10, padding: '8px 12px' }}>
                <p style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#A8560A', marginBottom: 3 }}>Notes</p>
                <p style={{ fontFamily: SANS, fontSize: 13, color: '#1A1D23' }}>{invoice.notes}</p>
              </div>
            )}

            {/* ── Section 5b: Credit Notes ── */}
            {creditNotes.length > 0 && (
              <div>
                <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 8 }}>Credit Notes Applied</p>
                <div style={{ border: '1px solid #F0E0C8', borderRadius: 8, overflow: 'hidden' }}>
                  {creditNotes.map((cn, i) => (
                    <div key={cn.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderBottom: i < creditNotes.length - 1 ? '1px solid #F0E0C8' : 'none', backgroundColor: '#FFFBF5' }}>
                      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                        <span style={{ fontFamily: SANS, fontSize: 12, fontWeight: 700, color: '#A8560A' }}>{cn.credit_note_number}</span>
                        <span style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280' }}>{formatDateShort(cn.date)}</span>
                        {cn.reason && <span style={{ fontFamily: SANS, fontSize: 12, color: '#9CA3AF', fontStyle: 'italic' }}>{cn.reason}</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontFamily: SANS, fontSize: 13, fontWeight: 700, color: '#A8560A' }}>−₹{cn.total_amount.toLocaleString('en-IN')}</span>
                        <button
                          onClick={() => setEditingCreditNote(cn)}
                          disabled={cnMutating}
                          style={{ fontFamily: SANS, fontSize: 11, fontWeight: 600, color: '#1B4F82', backgroundColor: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 6px', borderRadius: 4, opacity: cnMutating ? 0.5 : 1 }}
                          onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#EBF2FB'; }}
                          onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            if (!window.confirm(`Delete credit note ${cn.credit_note_number}? This will restore the invoice balance.`)) return;
                            deleteCreditNote(cn.id, invoice.id, cn.total_amount, invoice.company_id);
                          }}
                          disabled={cnMutating}
                          style={{ fontFamily: SANS, fontSize: 11, fontWeight: 600, color: '#C13535', backgroundColor: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 6px', borderRadius: 4, opacity: cnMutating ? 0.5 : 1 }}
                          onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#FDF0EF'; }}
                          onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Section 6: Audit trail ── */}
            <div style={{ borderTop: '1px solid #F0EEE8', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 4 }}>Audit Trail</p>
              {row('Created', new Date(invoice.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}
                {invoice.prepared_by_name && row('Prepared By', invoice.prepared_by_name)}
              {invoice.updated_at && invoice.updated_at !== invoice.created_at && row('Last Updated', new Date(invoice.updated_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}
            </div>
          </div>
        </div>
      </div>

      {/* Full edit modal */}
      <NewInvoiceModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        companyId={invoice.company_id}
        editInvoice={invoice}
      />

      {/* Credit note modal */}
      <NewCreditNoteModal
        isOpen={cnOpen}
        onClose={() => setCnOpen(false)}
        invoice={invoice}
        companyId={invoice.company_id}
      />

      <NewCreditNoteModal
        isOpen={editingCreditNote !== null}
        onClose={() => setEditingCreditNote(null)}
        invoice={invoice}
        companyId={invoice.company_id}
        creditNote={editingCreditNote ?? undefined}
      />
    </>
  );
}
