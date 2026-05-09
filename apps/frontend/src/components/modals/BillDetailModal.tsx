'use client';
import { useState } from 'react';
import { X, Edit2, Trash2 } from 'lucide-react';
import { useBillStore } from '@/store/useBillStore';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AmountCell } from '@/components/ui/AmountCell';
import { Button } from '@/components/ui/Button';
import { formatDate } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import type { Bill } from '@/types';

const GL_ACCOUNTS = [
  'Purchases / Cost of Goods', 'Raw Materials', 'Office Supplies', 'Freight & Transport',
  'Professional Fees', 'Rent', 'Utilities', 'Fixed Assets',
];

interface Props {
  bill: Bill | null;
  onClose: () => void;
}

export function BillDetailModal({ bill, onClose }: Props) {
  const { updateBill, deleteBill } = useBillStore();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [form, setForm] = useState<Partial<Bill>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState('');

  if (!bill) return null;

  const startEdit = () => {
    setForm({
      vendor_name: bill.vendor_name,
      vendor_gstin: bill.vendor_gstin ?? '',
      date: bill.date,
      due_date: bill.due_date ?? '',
      gl_account: bill.gl_account ?? '',
      notes: bill.notes ?? '',
    });
    setErrors({});
    setEditing(true);
  };

  const cancelEdit = () => { setEditing(false); setForm({}); setErrors({}); setActionError(''); };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.vendor_name?.trim()) e.vendor_name = 'Vendor name is required';
    if (!form.date) e.date = 'Date is required';
    return e;
  };

  const handleSave = async () => {
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    setSaving(true);
    setActionError('');
    try {
      await updateBill(bill.id, form, bill.company_id);
      setEditing(false);
      setForm({});
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to save bill.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!bill) return;
    setDeleting(true);
    setActionError('');
    try {
      await deleteBill(bill.id, bill.company_id);
      onClose();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to delete bill.');
      setConfirmingDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const amountRows: { label: string; value: React.ReactNode }[] = [
    { label: 'Taxable Amount', value: <AmountCell amount={bill.taxable_amount} /> },
    ...(bill.gst_type === 'CGST+SGST'
      ? [
          { label: `CGST (${bill.gst_rate / 2}%)`, value: <AmountCell amount={bill.cgst_amount} /> },
          { label: `SGST (${bill.gst_rate / 2}%)`, value: <AmountCell amount={bill.sgst_amount} /> },
        ]
      : [{ label: `IGST (${bill.gst_rate}%)`, value: <AmountCell amount={bill.igst_amount} /> }]),
  ];

  const field = (key: keyof typeof form, label: string, type: 'text' | 'date' | 'select' = 'text', opts?: string[]) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <label style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#6B7280' }}>{label}</label>
      {type === 'select' ? (
        <select
          value={String(form[key] ?? '')}
          onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
          style={{ fontFamily: SANS, fontSize: 13, padding: '7px 10px', border: `1px solid ${errors[key] ? '#C13535' : '#E5E7EB'}`, borderRadius: 10, background: '#FFF', color: '#1A1D23', outline: 'none' }}
        >
          <option value="">— Select —</option>
          {opts?.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        <input
          type={type}
          value={String(form[key] ?? '')}
          onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
          style={{ fontFamily: SANS, fontSize: 13, padding: '7px 10px', border: `1px solid ${errors[key] ? '#C13535' : '#E5E7EB'}`, borderRadius: 10, background: '#FFF', color: '#1A1D23', outline: 'none' }}
          onFocus={e => { e.currentTarget.style.borderColor = '#1A6B4A'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(26,107,74,0.08)'; }}
          onBlur={e => { e.currentTarget.style.borderColor = errors[key] ? '#C13535' : '#E5E7EB'; e.currentTarget.style.boxShadow = 'none'; }}
        />
      )}
      {errors[key] && <span style={{ fontFamily: SANS, fontSize: 11, color: '#C13535' }}>{errors[key]}</span>}
    </div>
  );

  return (
    <div
      style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.38)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={e => e.target === e.currentTarget && !editing && onClose()}
    >
      <div style={{
        backgroundColor: '#FFFFFF', borderRadius: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        width: '100%', maxWidth: 520, maxHeight: '90vh', display: 'flex', flexDirection: 'column',
        animation: 'modalIn 0.15s ease-out',
      }}>
        <style>{`@keyframes modalIn { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }`}</style>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #E5E7EB', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>{bill.bill_number}</span>
            <StatusBadge status={bill.status} />
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {!editing && (
              <button
                onClick={startEdit}
                style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#1A1D23', backgroundColor: '#F7F8FA', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: 'pointer' }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#E5E7EB'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
              >
                <Edit2 size={12} /> Edit
              </button>
            )}
            {!editing && (
              <button
                onClick={() => {
                  setActionError('');
                  setConfirmingDelete(true);
                }}
                disabled={deleting || bill.paid_amount > 0}
                title={bill.paid_amount > 0 ? 'Remove linked payments before deleting this bill.' : undefined}
                style={{ fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#C13535', backgroundColor: '#FDF0EF', border: 'none', padding: '6px 12px', borderRadius: 10, cursor: bill.paid_amount > 0 || deleting ? 'not-allowed' : 'pointer', opacity: bill.paid_amount > 0 || deleting ? 0.55 : 1 }}
                onMouseEnter={e => { if (!deleting && bill.paid_amount === 0) e.currentTarget.style.opacity = '0.8'; }}
                onMouseLeave={e => { e.currentTarget.style.opacity = bill.paid_amount > 0 || deleting ? '0.55' : '1'; }}
              >
                <Trash2 size={12} /> {deleting ? 'Deleting…' : 'Delete'}
              </button>
            )}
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
            <button onClick={() => setActionError('')} style={{ background: 'none', border: 'none', color: '#C13535', cursor: 'pointer', padding: 0, fontSize: 16, lineHeight: 1 }}>×</button>
          </div>
        )}

        {/* Body */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {editing ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {field('vendor_name', 'Vendor Name *')}
              {field('vendor_gstin', 'Vendor GSTIN')}
              {field('date', 'Bill Date *', 'date')}
              {field('due_date', 'Due Date', 'date')}
              {field('gl_account', 'GL Account', 'select', GL_ACCOUNTS)}
              {field('notes', 'Notes')}
            </div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <p style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 6 }}>Vendor</p>
                  <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>{bill.vendor_name}</p>
                  {bill.vendor_gstin && <p style={{ fontFamily: SANS, fontSize: 11, color: '#6B7280', marginTop: 2 }}>GSTIN: {bill.vendor_gstin}</p>}
                  {bill.gl_account && <p style={{ fontFamily: SANS, fontSize: 12, color: '#6B7280', marginTop: 2 }}>{bill.gl_account}</p>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {(
                    [
                      ['Date', formatDate(bill.date)],
                      bill.due_date ? ['Due Date', formatDate(bill.due_date)] : null,
                      ['GST Type', bill.gst_type],
                      ['GST Rate', `${bill.gst_rate}%`],
                    ].filter((row): row is [string, string] => row !== null)
                  ).map(([label, value]) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #F7F8FA' }}>
                      <span style={{ fontFamily: SANS, fontSize: 12, color: '#9CA3AF', fontWeight: 600 }}>{label}</span>
                      <span style={{ fontFamily: SANS, fontSize: 13, color: '#1A1D23', fontWeight: 500 }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ backgroundColor: '#F7F8FA', borderRadius: 8, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {amountRows.map((item) => (
                  <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#6B7280', fontFamily: SANS }}>
                    <span>{item.label}</span>{item.value}
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#1A1D23', borderTop: '1px solid #E5E7EB', paddingTop: 8, marginTop: 2, fontFamily: SANS }}>
                  <span>Total</span><AmountCell amount={bill.total_amount} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: SANS }}>
                  <span style={{ color: '#6B7280' }}>Paid</span><AmountCell amount={bill.paid_amount} color="green" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: SANS }}>
                  <span style={{ color: '#6B7280' }}>Balance</span><AmountCell amount={bill.total_amount - bill.paid_amount} color="red" />
                </div>
              </div>

              {bill.notes && (
                <div style={{ backgroundColor: '#FEF4E8', border: '1px solid #f0c89a', borderRadius: 10, padding: '8px 12px' }}>
                  <p style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#A8560A', marginBottom: 3 }}>Notes</p>
                  <p style={{ fontFamily: SANS, fontSize: 13, color: '#1A1D23' }}>{bill.notes}</p>
                </div>
              )}
            </>
          )}
        </div>

        {editing && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 20px', borderTop: '1px solid #E5E7EB', flexShrink: 0 }}>
            <Button variant="secondary" onClick={cancelEdit}>Cancel</Button>
            <Button loading={saving} onClick={handleSave}>Save Changes</Button>
          </div>
        )}

        {confirmingDelete && !editing && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 20px', borderTop: '1px solid #F5C6C6', backgroundColor: '#FFFBFB', flexShrink: 0 }}>
            <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#7F1D1D' }}>
              Delete this unpaid bill? This cannot be undone.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="secondary" onClick={() => setConfirmingDelete(false)}>Cancel</Button>
              <Button variant="danger" loading={deleting} onClick={handleDelete}>Delete Bill</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
