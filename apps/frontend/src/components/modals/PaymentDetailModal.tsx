'use client';
import { useEffect, useState } from 'react';
import { X, Edit2, Trash2 } from 'lucide-react';
import { AmountCell } from '@/components/ui/AmountCell';
import { Button } from '@/components/ui/Button';
import { apiClient } from '@/lib/client/api';
import { usePaymentStore } from '@/store/usePaymentStore';
import { formatDate } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import type { Payment, PaymentMode } from '@/types';

interface LinkedBill {
  total_amount: number;
  paid_amount: number;
}

interface Props {
  payment: Payment | null;
  onClose: () => void;
}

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

const inp: React.CSSProperties = {
  fontFamily: SANS, fontSize: 13, padding: '7px 10px',
  border: '1px solid #E5E7EB', borderRadius: 10, background: '#FFF',
  color: '#1A1D23', outline: 'none', width: '100%', boxSizing: 'border-box',
};
const lbl: React.CSSProperties = { fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#6B7280' };

const PAYMENT_MODES: PaymentMode[] = ['NEFT', 'IMPS', 'UPI', 'Cash', 'Cheque'];

export function PaymentDetailModal({ payment, onClose }: Props) {
  const { updatePayment, deletePayment } = usePaymentStore();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [date, setDate] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('NEFT');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [narration, setNarration] = useState('');
  const [amount, setAmount] = useState('');
  const [tdsAmount, setTdsAmount] = useState('');
  const [linkedBill, setLinkedBill] = useState<LinkedBill | null>(null);

  useEffect(() => {
    if (!payment) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (editing) cancelEdit(); else onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [payment, editing, onClose]);

  // Fetch linked bill so we can show available balance + surplus warnings
  useEffect(() => {
    if (!payment?.bill_id) { setLinkedBill(null); return; }
    let alive = true;
    (async () => {
      try {
        const data = await apiClient.get<LinkedBill>(`/api/v1/bills/${payment.bill_id}/summary`);
        if (!alive) return;
        setLinkedBill(data);
      } catch {
        if (!alive) return;
        setLinkedBill(null);
      }
    })();
    return () => { alive = false; };
  }, [payment?.bill_id, payment?.id]);

  if (!payment) return null;

  // Slot available for THIS payment = current bill balance + this payment's existing net contribution
  const availableForThisPayment = linkedBill
    ? Math.max(0, linkedBill.total_amount - linkedBill.paid_amount + payment.net_paid)
    : null;

  const editAmountNum = Number(amount);
  const editTdsNum    = Number(tdsAmount);
  const editNet = Number.isFinite(editAmountNum) && Number.isFinite(editTdsNum) ? editAmountNum - editTdsNum : 0;
  const liveSurplus = editing && availableForThisPayment !== null && editNet > availableForThisPayment
    ? editNet - availableForThisPayment
    : 0;
  const liveRemaining = editing && availableForThisPayment !== null && editNet < availableForThisPayment
    ? availableForThisPayment - editNet
    : 0;
  const existingSurplus = payment.bill_id && linkedBill && payment.net_paid > availableForThisPayment!
    ? payment.net_paid - availableForThisPayment!
    : 0;

  const startEdit = () => {
    setDate(payment.date);
    setPaymentMode(payment.payment_mode);
    setReferenceNumber(payment.reference_number ?? '');
    setNarration(payment.narration ?? '');
    setAmount(String(payment.amount));
    setTdsAmount(String(payment.tds_amount));
    setError(null);
    setEditing(true);
  };

  const cancelEdit = () => { setEditing(false); setError(null); };

  const handleSave = async () => {
    const a = Number(amount);
    const t = Number(tdsAmount);
    if (!Number.isFinite(a) || a <= 0) { setError('Amount must be a positive number'); return; }
    if (!Number.isFinite(t) || t < 0)  { setError('TDS must be 0 or positive'); return; }
    if (t > a) { setError('TDS cannot exceed the amount'); return; }
    setSaving(true);
    setError(null);
    try {
      await updatePayment(payment.id, {
        date,
        payment_mode: paymentMode,
        reference_number: referenceNumber.trim() || null,
        narration: narration.trim() || null,
        amount: a,
        tds_amount: t,
      }, payment.company_id);
      setEditing(false);
      onClose();
    } catch (e) {
      console.error('[PaymentDetailModal] update failed:', e);
      setError(e instanceof Error ? e.message : 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deletePayment(payment.id, payment.company_id);
      onClose();
    } catch (e) {
      console.error('[PaymentDetailModal] delete failed:', e);
      setError(e instanceof Error ? e.message : 'Failed to delete');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const viewRows: [string, React.ReactNode][] = [
    ['Date',           formatDate(payment.date)],
    ['Vendor',         payment.vendor_name],
    ['Type',           <TypeBadge key="t" type={payment.payment_type} />],
    ...(payment.bill_number ? [['Bill', payment.bill_number]   as [string, React.ReactNode]] : []),
    ...(payment.narration   ? [['Narration', payment.narration] as [string, React.ReactNode]] : []),
    ['Payment Mode',   payment.payment_mode],
    ...(payment.reference_number ? [['Ref / UTR', <span key="r" style={{ fontFamily: SANS, fontSize: 12 }}>{payment.reference_number}</span>] as [string, React.ReactNode]] : []),
  ];

  return (
    <div
      style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.38)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={e => e.target === e.currentTarget && !editing && !confirmDelete && onClose()}
    >
      <div style={{
        backgroundColor: '#FFFFFF', borderRadius: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        width: '100%', maxWidth: 480, maxHeight: '90vh', display: 'flex', flexDirection: 'column',
        animation: 'modalIn 0.15s ease-out',
      }}>
        <style>{`@keyframes modalIn { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }`}</style>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #E5E7EB', flexShrink: 0 }}>
          <span style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>{payment.payment_number}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {!editing && !confirmDelete && (
              <>
                <button
                  onClick={startEdit}
                  style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#1A1D23', backgroundColor: '#F7F8FA', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: 'pointer' }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#E5E7EB'; }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
                >
                  <Edit2 size={12} /> Edit
                </button>
                <button
                  onClick={() => setConfirmDelete(true)}
                  style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#C13535', backgroundColor: '#FDF0EF', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: 'pointer' }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#F5C6C6'; }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#FDF0EF'; }}
                >
                  <Trash2 size={12} /> Delete
                </button>
              </>
            )}
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, borderRadius: 10, color: '#9CA3AF', display: 'flex' }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F7F8FA'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {confirmDelete ? (
            <div>
              <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23', marginBottom: 8 }}>
                Delete payment {payment.payment_number}?
              </p>
              <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#6B7280' }}>
                {payment.bill_id
                  ? `The linked bill's paid amount will be reduced by ₹${Math.round(payment.net_paid).toLocaleString('en-IN')} and its status recalculated.`
                  : 'This payment is standalone — no bill will be affected.'}
              </p>
            </div>
          ) : editing ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={lbl}>Date</label>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>Payment Mode</label>
                <select value={paymentMode} onChange={e => setPaymentMode(e.target.value as PaymentMode)} style={inp}>
                  {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>Ref / UTR</label>
                <input value={referenceNumber} onChange={e => setReferenceNumber(e.target.value)} style={inp} placeholder="UTR / Ref" />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>Narration</label>
                <input value={narration} onChange={e => setNarration(e.target.value)} style={inp} placeholder="Optional" />
              </div>
              <div>
                <label style={lbl}>Amount (₹)</label>
                <input type="number" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl}>TDS Deducted (₹)</label>
                <input type="number" step="0.01" value={tdsAmount} onChange={e => setTdsAmount(e.target.value)} style={inp} />
              </div>
              {payment.bill_id && availableForThisPayment !== null && (
                <div style={{ gridColumn: '1 / -1', padding: '10px 12px', backgroundColor: '#F7F8FA', border: '1px solid #E5E7EB', borderRadius: 8, fontFamily: SANS, fontSize: 12.5, color: '#1A1D23', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#6B7280', fontWeight: 500 }}>Available for this payment</span>
                    <span style={{ fontWeight: 700, fontFamily: SANS }}>₹{Math.round(availableForThisPayment).toLocaleString('en-IN')}</span>
                  </div>
                  {liveSurplus > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#A8560A' }}>
                      <span style={{ fontWeight: 600 }}>Surplus (recorded as advance)</span>
                      <span style={{ fontWeight: 700, fontFamily: SANS }}>+ ₹{Math.round(liveSurplus).toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  {liveRemaining > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#1B4F82' }}>
                      <span style={{ fontWeight: 600 }}>Remaining on bill after save</span>
                      <span style={{ fontWeight: 700, fontFamily: SANS }}>₹{Math.round(liveRemaining).toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  {liveSurplus === 0 && liveRemaining === 0 && editNet > 0 && (
                    <div style={{ color: '#1A6B4A', fontWeight: 600 }}>Will fully clear the bill</div>
                  )}
                </div>
              )}
              {payment.bill_id && (
                <div style={{ gridColumn: '1 / -1', padding: '8px 12px', backgroundColor: '#FEF4E8', border: '1px solid #f0c89a', borderRadius: 8, fontFamily: SANS, fontSize: 12, color: '#A8560A' }}>
                  Changing amount/TDS will adjust the linked bill {payment.bill_number}&rsquo;s paid amount and recompute its status.
                </div>
              )}
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {viewRows.map(([label, value], i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #F7F8FA' }}>
                    <span style={{ fontFamily: SANS, fontSize: 12, color: '#9CA3AF', fontWeight: 600 }}>{label}</span>
                    <span style={{ fontFamily: SANS, fontSize: 13, color: '#1A1D23', fontWeight: 500 }}>{value}</span>
                  </div>
                ))}
              </div>

              <div style={{ backgroundColor: '#F7F8FA', borderRadius: 8, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#6B7280', fontFamily: SANS }}>
                  <span>Amount</span><AmountCell amount={payment.amount} />
                </div>
                {payment.tds_amount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#6B7280', fontFamily: SANS }}>
                    <span>TDS Deducted</span><AmountCell amount={payment.tds_amount} color="red" />
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#1A1D23', borderTop: '1px solid #E5E7EB', paddingTop: 8, marginTop: 2, fontFamily: SANS }}>
                  <span>Net Paid</span><AmountCell amount={payment.net_paid} color="red" />
                </div>
                {existingSurplus > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#A8560A', borderTop: '1px dashed #f0c89a', paddingTop: 6, marginTop: 2, fontFamily: SANS }}>
                    <span style={{ fontWeight: 600 }}>↳ Surplus (advance)</span>
                    <span style={{ fontFamily: SANS, fontWeight: 700 }}>+ ₹{Math.round(existingSurplus).toLocaleString('en-IN')}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {error && (
            <div style={{ backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5, color: '#C13535' }}>
              {error}
            </div>
          )}
        </div>

        {(editing || confirmDelete) && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 20px', borderTop: '1px solid #E5E7EB', flexShrink: 0 }}>
            {editing && (
              <>
                <Button variant="secondary" onClick={cancelEdit}>Cancel</Button>
                <Button loading={saving} onClick={handleSave}>Save Changes</Button>
              </>
            )}
            {confirmDelete && (
              <>
                <Button variant="secondary" onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancel</Button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10, border: 'none', backgroundColor: '#C13535', color: '#FFF', cursor: 'pointer', opacity: deleting ? 0.7 : 1 }}
                >
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
