'use client';
import { useEffect, useMemo, useState } from 'react';
import { useCreditNoteStore } from '@/store/useCreditNoteStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { AmountCell } from '@/components/ui/AmountCell';
import { NewCreditNoteModal } from '@/components/modals/NewCreditNoteModal';
import { formatDateShort } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import type { CreditNote } from '@/types';

export function CreditNotesTable() {
  const { allCreditNotes, loading, deleteCreditNote, mutating } = useCreditNoteStore();
  const { company } = useCompanyStore();
  const invoices = useInvoiceStore(state => state.invoices);
  const [editingCreditNote, setEditingCreditNote] = useState<CreditNote | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const editingInvoice = useMemo(
    () => invoices.find(invoice => invoice.id === editingCreditNote?.invoice_id) ?? null,
    [editingCreditNote?.invoice_id, invoices],
  );

  useEffect(() => {
    if (company?.id) {
      useCreditNoteStore.getState().fetchAllCreditNotes(company.id);
    }
  }, [company?.id]);

  return (
    <>
    <div style={{ background: '#FFF', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflowX: 'auto' }}>
      {actionError && (
        <div style={{ padding: '10px 14px', backgroundColor: '#FDF0EF', borderBottom: '1px solid #F5C6C6', fontFamily: SANS, fontSize: 12.5, color: '#C13535', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span>{actionError}</span>
          <button onClick={() => setActionError(null)} style={{ background: 'none', border: 'none', color: '#C13535', cursor: 'pointer', padding: 0, fontSize: 16, lineHeight: 1 }}>×</button>
        </div>
      )}
      <table style={{ width: '100%', minWidth: 920, borderCollapse: 'collapse', fontFamily: SANS }}>
        <thead>
          <tr style={{ background: '#FAFAF7' }}>
            {['CN #', 'Date', 'Against Invoice', 'Customer', 'Reason', 'Taxable', 'GST', 'Total', ''].map((h, i) => (
              <th key={i} style={{
                padding: '10px 14px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '0.5px', color: '#9CA3AF', borderBottom: '1px solid #E5E7EB',
                textAlign: i >= 5 && i <= 7 ? 'right' : 'left', whiteSpace: 'nowrap',
              }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td colSpan={9} style={{ padding: 32, textAlign: 'center', color: '#9CA3AF', fontSize: 13 }}>
                Loading…
              </td>
            </tr>
          )}
          {!loading && allCreditNotes.length === 0 && (
            <tr>
              <td colSpan={9} style={{ padding: 48, textAlign: 'center' }}>
                <p style={{ fontSize: 14, fontWeight: 600, color: '#6B7280' }}>No credit notes yet</p>
                <p style={{ fontSize: 13, color: '#9CA3AF', marginTop: 4 }}>
                  Open an invoice and click &quot;Credit Note&quot; to create one
                </p>
              </td>
            </tr>
          )}
          {!loading && allCreditNotes.map((cn, idx) => {
            const isLast = idx === allCreditNotes.length - 1;
            const border = isLast ? 'none' : '1px solid #F3F4F6';
            return (
              <tr key={cn.id}
                style={{ transition: 'background 0.1s' }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F9FAFB'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
              >
                <td style={{ padding: '10px 14px', borderBottom: border, fontFamily: SANS, fontSize: 12.5, fontWeight: 700, color: '#A8560A', whiteSpace: 'nowrap' }}>
                  {cn.credit_note_number}
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border, fontSize: 13, color: '#6B7280', whiteSpace: 'nowrap' }}>
                  {formatDateShort(cn.date)}
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border, fontFamily: SANS, fontSize: 12, color: '#1B4F82', whiteSpace: 'nowrap' }}>
                  {cn.invoice_number}
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border, fontSize: 13, color: '#1A1D23', fontWeight: 500, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {cn.customer_name}
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border, fontSize: 12.5, color: '#6B7280', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {cn.reason || '—'}
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border, textAlign: 'right' }}>
                  <AmountCell amount={cn.taxable_amount} />
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border, textAlign: 'right' }}>
                  <AmountCell amount={cn.gst_amount} />
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border, textAlign: 'right', fontWeight: 700 }}>
                  <AmountCell amount={cn.total_amount} color="amber" />
                </td>
                <td style={{ padding: '10px 14px', borderBottom: border }}>
                  <button
                    onClick={() => {
                      setActionError(null);
                      const invoice = invoices.find(item => item.id === cn.invoice_id);
                      if (!invoice) {
                        setActionError(`Open or refresh the invoice list before editing ${cn.credit_note_number}.`);
                        return;
                      }
                      setEditingCreditNote(cn);
                    }}
                    disabled={mutating}
                    style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#1B4F82', backgroundColor: 'transparent', border: 'none', cursor: 'pointer', padding: '3px 8px', borderRadius: 4, opacity: mutating ? 0.5 : 1, marginRight: 4 }}
                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#EBF2FB'; }}
                    onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      if (!company?.id) return;
                      if (!window.confirm(`Delete ${cn.credit_note_number}? This will restore the balance on ${cn.invoice_number}.`)) return;
                      deleteCreditNote(cn.id, cn.invoice_id, cn.total_amount, company.id);
                    }}
                    disabled={mutating}
                    style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#C13535', backgroundColor: 'transparent', border: 'none', cursor: 'pointer', padding: '3px 8px', borderRadius: 4, opacity: mutating ? 0.5 : 1 }}
                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#FDF0EF'; }}
                    onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    {editingCreditNote && editingInvoice && company?.id && (
      <NewCreditNoteModal
        isOpen
        onClose={() => setEditingCreditNote(null)}
        invoice={editingInvoice}
        companyId={company.id}
        creditNote={editingCreditNote}
      />
    )}
    </>
  );
}
