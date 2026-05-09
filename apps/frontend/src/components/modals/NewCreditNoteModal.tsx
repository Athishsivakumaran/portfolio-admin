'use client';
import { useState, useEffect } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { useCreditNoteStore } from '@/store/useCreditNoteStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { todayISO } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import { AmountCell } from '@/components/ui/AmountCell';
import type { CreditNote, Invoice } from '@/types';

const GST_RATES = [0, 5, 12, 18, 28];

const inp: React.CSSProperties = {
  width: '100%', fontFamily: SANS, fontSize: 13, padding: '8px 10px',
  border: '1px solid #E5E7EB', borderRadius: 10, outline: 'none',
  backgroundColor: '#FFF', color: '#1A1D23', boxSizing: 'border-box',
};
const inpRO: React.CSSProperties = { ...inp, backgroundColor: '#F7F8FA', color: '#6B7280', cursor: 'default' };
const lbl: React.CSSProperties = {
  display: 'block', fontFamily: SANS, fontSize: 11, fontWeight: 600,
  color: '#6B7280', marginBottom: 5, letterSpacing: '0.2px',
};
interface LineItem {
  description: string;
  hsn_sac: string;
  unit: string;
  quantity: number;
  rate: number;
  discount_percent: number;
  gst_rate: number;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice;
  companyId: string;
  creditNote?: CreditNote;
}

function buildPrefilledLines(invoice: Invoice, creditNote?: CreditNote): LineItem[] {
  const sourceLines = creditNote?.line_items?.length ? creditNote.line_items : invoice.line_items ?? [];
  const prefilled = sourceLines.map(li => ({
    description: li.description,
    hsn_sac: li.hsn_sac ?? '',
    unit: (li as typeof li & { unit?: string }).unit ?? 'NOS',
    quantity: li.quantity,
    rate: li.rate,
    discount_percent: li.discount_percent ?? 0,
    gst_rate: (li as typeof li & { gst_rate?: number }).gst_rate ?? invoice.gst_rate ?? 18,
  }));

  if (prefilled.length > 0) {
    return prefilled;
  }

  return [{ description: '', hsn_sac: '', unit: 'NOS', quantity: 1, rate: 0, discount_percent: 0, gst_rate: invoice.gst_rate ?? 18 }];
}

export function NewCreditNoteModal(props: Props) {
  if (!props.isOpen) {
    return null;
  }

  return (
    <OpenedCreditNoteModal
      key={`${props.invoice.id}:${props.creditNote?.id ?? 'new'}`}
      onClose={props.onClose}
      invoice={props.invoice}
      companyId={props.companyId}
      creditNote={props.creditNote}
    />
  );
}

function OpenedCreditNoteModal({ onClose, invoice, companyId, creditNote }: Omit<Props, 'isOpen'>) {
  const { createCreditNote, updateCreditNote, mutating } = useCreditNoteStore();
  const { company } = useCompanyStore();
  const companyState = company?.state ?? 'Tamil Nadu';
  const isEditing = Boolean(creditNote);

  const [date, setDate] = useState(() => creditNote?.date ?? todayISO());
  const [reason, setReason] = useState(() => creditNote?.reason ?? '');
  const [notes, setNotes] = useState(() => creditNote?.notes ?? '');
  const [lines, setLines] = useState<LineItem[]>(() => buildPrefilledLines(invoice, creditNote));
  const [saveError, setSaveError] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Live totals
  const isIntrastate = invoice.place_of_supply === companyState;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  for (const li of lines) {
    const lineTaxable = Math.round(li.quantity * li.rate * (1 - (li.discount_percent || 0) / 100));
    const lineGst = Math.round(lineTaxable * (li.gst_rate / 100));
    taxableTotal += lineTaxable;
    if (isIntrastate) {
      cgstTotal += Math.floor(lineGst / 2);
      sgstTotal += lineGst - Math.floor(lineGst / 2);
    } else {
      igstTotal += lineGst;
    }
  }
  const grandTotal = taxableTotal + cgstTotal + sgstTotal + igstTotal;

  // In edit mode, the current credit note amount is already included in credited_amount.
  const invoiceNetBalance = Math.round(
    invoice.total_amount -
      invoice.received_amount -
      (invoice.credited_amount ?? 0) +
      (creditNote?.total_amount ?? 0),
  );

  const updateLine = (i: number, patch: Partial<LineItem>) => {
    setLines(ls => ls.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  };

  const addLine = () => {
    setLines(ls => [...ls, { description: '', hsn_sac: '', unit: 'NOS', quantity: 1, rate: 0, discount_percent: 0, gst_rate: invoice.gst_rate ?? 18 }]);
  };

  const removeLine = (i: number) => {
    if (lines.length === 1) return;
    setLines(ls => ls.filter((_, idx) => idx !== i));
  };

  const handleSave = async () => {
    setSaveError('');

    if (!reason.trim()) {
      setSaveError('Reason is required — e.g. "Goods returned" or "Price correction".');
      return;
    }

    const validLines = lines.filter(li => li.description.trim() && li.quantity > 0 && li.rate > 0);
    if (validLines.length === 0) {
      setSaveError('Add at least one line item with a description, quantity, and rate.');
      return;
    }

    if (grandTotal <= 0) {
      setSaveError('Credit note total must be greater than zero.');
      return;
    }

    if (grandTotal > invoiceNetBalance) {
      setSaveError(
        `Credit note total (₹${grandTotal.toLocaleString('en-IN')}) exceeds the invoice balance (₹${invoiceNetBalance.toLocaleString('en-IN')}). Reduce the quantities or amounts.`
      );
      return;
    }

    try {
      const form = {
        invoice_id: invoice.id,
        invoice_number: invoice.invoice_number ?? '',
        date,
        customer_name: invoice.customer_name,
        customer_gstin: invoice.customer_gstin ?? undefined,
        place_of_supply: invoice.place_of_supply ?? companyState,
        reason: reason.trim(),
        line_items: validLines.map(li => ({
          description: li.description,
          hsn_sac: li.hsn_sac || undefined,
          unit: li.unit,
          quantity: li.quantity,
          rate: li.rate,
          discount_percent: li.discount_percent,
          amount: li.quantity * li.rate * (1 - (li.discount_percent || 0) / 100),
          gst_rate: li.gst_rate,
        })),
        notes: notes.trim() || undefined,
      };

      if (creditNote) {
        await updateCreditNote(creditNote.id, form, companyId, companyState);
      } else {
        await createCreditNote(form, companyId, companyState);
      }
      onClose();
    } catch (err) {
      console.error('[NewCreditNoteModal] save failed:', err);
      const msg = err instanceof Error ? err.message : String(err);
      setSaveError(`Failed to save: ${msg}`);
    }
  };

  const onFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    e.currentTarget.style.borderColor = '#1A6B4A';
  };
  const onBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    e.currentTarget.style.borderColor = '#E5E7EB';
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 110,
        backgroundColor: `rgba(0,0,0,${mounted ? 0.45 : 0})`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16, transition: 'background-color 0.15s',
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        background: '#FFF', borderRadius: 14, maxWidth: 780, width: '100%',
        maxHeight: '92vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 8px 40px rgba(0,0,0,0.18)',
        opacity: mounted ? 1 : 0,
        transform: mounted ? 'translateY(0)' : 'translateY(12px)',
        transition: 'opacity 0.18s ease-out, transform 0.18s ease-out',
      }}>

        {/* Header */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid #E5E7EB', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: SANS, fontSize: 15, fontWeight: 700, color: '#1A1D23' }}>{isEditing ? 'Edit Credit Note' : 'Credit Note'}</span>
            <span style={{ fontFamily: SANS, fontSize: 12, backgroundColor: '#FEF4E8', color: '#A8560A', padding: '3px 10px', borderRadius: 20, fontWeight: 600 }}>
              against {invoice.invoice_number ?? '— Draft —'}
            </span>
          </div>
          <button onClick={onClose} style={{ width: 28, height: 28, borderRadius: 10, border: 'none', cursor: 'pointer', backgroundColor: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B7280' }}
            onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Customer info (read-only) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <div>
              <label style={lbl}>Customer</label>
              <input value={invoice.customer_name} readOnly style={inpRO} />
            </div>
            <div>
              <label style={lbl}>GSTIN</label>
              <input value={invoice.customer_gstin ?? '—'} readOnly style={{ ...inpRO, fontFamily: SANS, fontSize: 13 }} />
            </div>
            <div>
              <label style={lbl}>Credit Note Date</label>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inp} onFocus={onFocus} onBlur={onBlur} />
            </div>
          </div>

          {/* Reason */}
          <div>
            <label style={lbl}>Reason <span style={{ color: '#C13535' }}>*</span></label>
            <input
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g. Goods returned, Price correction, Quantity shortfall…"
              style={inp}
              onFocus={onFocus} onBlur={onBlur}
            />
          </div>

          {/* Line items */}
          <div>
            <span style={{ display: 'block', fontFamily: SANS, fontSize: 10.5, fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 10, paddingBottom: 6, borderBottom: '1px solid #F0EEE8' }}>
              Line Items
            </span>

            <div style={{ border: '1px solid #E5E7EB', borderRadius: 8, overflow: 'hidden' }}>
              {/* Header */}
              <div style={{ display: 'grid', gridTemplateColumns: '2.5fr 80px 65px 95px 65px 75px 85px 32px', backgroundColor: '#F7F8FA', borderBottom: '1px solid #E5E7EB' }}>
                {['Description', 'HSN/SAC', 'Qty', 'Rate (₹)', 'Disc %', 'GST %', 'Amount', ''].map((h, i) => (
                  <div key={i} style={{ padding: '7px 10px', fontFamily: SANS, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#9CA3AF', textAlign: i >= 2 && i <= 6 ? 'right' : 'left', borderRight: i < 7 ? '1px solid #E5E7EB' : 'none' }}>{h}</div>
                ))}
              </div>

              {lines.map((li, i) => {
                const amt = li.quantity * li.rate * (1 - (li.discount_percent || 0) / 100);
                return (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '2.5fr 80px 65px 95px 65px 75px 85px 32px', borderBottom: i < lines.length - 1 ? '1px solid #F0EEE8' : 'none' }}>
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 8px' }}>
                      <input value={li.description} onChange={e => updateLine(i, { description: e.target.value })} placeholder="Description…" style={{ width: '100%', fontFamily: SANS, fontSize: 13, color: '#1A1D23', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }}>
                      <input value={li.hsn_sac} onChange={e => updateLine(i, { hsn_sac: e.target.value })} placeholder="HSN" style={{ width: '100%', fontFamily: SANS, fontSize: 12, color: '#6B7280', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }}>
                      <input type="number" value={li.quantity || ''} onChange={e => updateLine(i, { quantity: Number(e.target.value) || 0 })} style={{ width: '100%', fontSize: 13.5, fontWeight: 500, textAlign: 'right', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }}>
                      <input type="number" value={li.rate || ''} onChange={e => updateLine(i, { rate: Number(e.target.value) || 0 })} style={{ width: '100%', fontSize: 13.5, fontWeight: 500, textAlign: 'right', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }}>
                      <input type="number" value={li.discount_percent || ''} onChange={e => updateLine(i, { discount_percent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} style={{ width: '100%', fontSize: 13.5, fontWeight: 500, textAlign: 'right', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 4px' }}>
                      <select value={li.gst_rate} onChange={e => updateLine(i, { gst_rate: Number(e.target.value) })} style={{ width: '100%', fontFamily: SANS, fontSize: 12.5, color: '#1A1D23', padding: '6px 2px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box', cursor: 'pointer' }}>
                        {GST_RATES.map(r => <option key={r} value={r}>{r === 0 ? 'Exempt' : `${r}%`}</option>)}
                      </select>
                    </div>
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '8px 10px', fontSize: 13.5, fontWeight: 600, textAlign: 'right', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', color: '#1A1D23' }}>
                      ₹{Math.round(amt).toLocaleString('en-IN')}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px 2px' }}>
                      <button type="button" onClick={() => removeLine(i)} disabled={lines.length === 1} style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 4, border: 'none', cursor: lines.length === 1 ? 'not-allowed' : 'pointer', backgroundColor: 'transparent', color: '#C8C5BC', opacity: lines.length === 1 ? 0.3 : 1 }}
                        onMouseEnter={e => { if (lines.length > 1) { e.currentTarget.style.backgroundColor = '#FDF0EF'; e.currentTarget.style.color = '#C13535'; } }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#C8C5BC'; }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}

              <button type="button" onClick={addLine} style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '10px 14px', backgroundColor: '#FAFFFE', borderTop: '1px solid #E5E7EB', fontFamily: SANS, fontSize: 12.5, fontWeight: 600, color: '#1A6B4A', cursor: 'pointer' }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#EAF4EF'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#FAFFFE'; }}
              >
                <Plus size={13} /> Add line item
              </button>
            </div>
          </div>

          {/* Totals */}
          <div style={{ backgroundColor: '#F7F8FA', borderRadius: 10, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 13, color: '#6B7280' }}>
              <span>Taxable Amount</span>
              <AmountCell amount={taxableTotal} />
            </div>
            {isIntrastate ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>
                  <span>CGST</span><AmountCell amount={cgstTotal} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>
                  <span>SGST</span><AmountCell amount={sgstTotal} />
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>
                <span>IGST</span><AmountCell amount={igstTotal} />
              </div>
            )}
            <div style={{ height: 1, backgroundColor: '#E5E7EB', margin: '4px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>
              <span>Credit Note Total</span>
              <span style={{ color: '#A8560A' }}>₹{grandTotal.toLocaleString('en-IN')}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>
              <span>Invoice balance after this CN</span>
              <span style={{ color: invoiceNetBalance - grandTotal < 0 ? '#C13535' : '#1A6B4A', fontWeight: 600 }}>
                ₹{Math.max(0, invoiceNetBalance - grandTotal).toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label style={lbl}>Internal Notes (optional)</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Any internal notes about this credit note…" style={{ ...inp, resize: 'none' }} onFocus={onFocus} onBlur={onBlur} />
          </div>

          {saveError && (
            <div style={{ padding: '10px 14px', backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, fontFamily: SANS, fontSize: 13, color: '#C13535' }}>
              {saveError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '14px 24px', borderTop: '1px solid #E5E7EB', backgroundColor: '#F9FAFB', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <span style={{ fontFamily: SANS, fontSize: 11.5, color: '#9CA3AF' }}>
            Invoice balance: ₹{invoiceNetBalance.toLocaleString('en-IN')}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={onClose} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#6B7280', cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#FFF'; }}
            >Cancel</button>
            <button type="button" onClick={handleSave} disabled={mutating} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 10, border: 'none', backgroundColor: '#A8560A', color: '#FFF', cursor: 'pointer', opacity: mutating ? 0.7 : 1 }}
              onMouseEnter={e => { if (!mutating) e.currentTarget.style.backgroundColor = '#8d460a'; }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#A8560A'; }}
            >{mutating ? 'Saving…' : isEditing ? 'Save Credit Note' : 'Issue Credit Note'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
