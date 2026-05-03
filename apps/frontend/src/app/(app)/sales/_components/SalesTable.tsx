'use client';
import { useState, useEffect } from 'react';
import { ChevronUp, ChevronDown, FileDown } from 'lucide-react';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useToast } from '@/store/useToastStore';
import { useInvoicePDF } from '@/hooks/useInvoicePDF';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AmountCell } from '@/components/ui/AmountCell';
import { InvoiceDetailModal } from '@/components/modals/InvoiceDetailModal';
import { NewReceiptModal } from '@/components/modals/NewReceiptModal';
import { SalesColumnToggle } from './SalesColumnToggle';
import { formatDateShort } from '@/lib/formatters';
import { SANS, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';
import type { Invoice, SalesColumnKey, SalesSortField } from '@/types';
import { SALES_DEFAULT_VISIBLE_COLUMNS } from '@/types';

const STORAGE_KEY = 'pk:sales:columns';

const GstBadge = ({ type }: { type: string }) => (
  <span style={{
    fontFamily: SANS, display: 'inline-flex', alignItems: 'center',
    padding: '2.5px 8px', borderRadius: 20, fontSize: 10.5, fontWeight: 700,
    backgroundColor: type === 'IGST' ? '#EBF2FB' : '#F3F4F6',
    color: type === 'IGST' ? '#1B4F82' : '#6B7280',
  }}>{type}</span>
);

const SortableHeader = ({
  label, field, currentField, currentDir, onSort, align = 'left',
}: {
  label: string;
  field: SalesSortField;
  currentField: SalesSortField;
  currentDir: 'asc' | 'desc';
  onSort: (field: SalesSortField) => void;
  align?: 'left' | 'right';
}) => {
  const isActive = currentField === field;
  return (
    <th
      style={{ ...(align === 'right' ? thRight : thBase), cursor: 'pointer', userSelect: 'none' }}
      onClick={() => onSort(field)}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
        {label}
        {isActive && (currentDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
      </span>
    </th>
  );
};

export function SalesTable() {
  const { invoices, sort, filters, pagination, selectedIds, setSort, toggleSelected, toggleSelectAll, fetchInvoices, loading } = useInvoiceStore();
  const { company } = useCompanyStore();
  const { openInvoicePDF, loading: pdfLoading } = useInvoicePDF();
  const toast = useToast();

  const [pdfInvoiceId, setPdfInvoiceId] = useState<string | null>(null);
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);
  const [receiptFor, setReceiptFor] = useState<Invoice | null>(null);
  const [visibleColumns, setVisibleColumns] = useState<SalesColumnKey[]>(SALES_DEFAULT_VISIBLE_COLUMNS);

  // Load saved column prefs
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setVisibleColumns(JSON.parse(saved));
    } catch {}
  }, []);

  // Persist on change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(visibleColumns));
    } catch {}
  }, [visibleColumns]);

  // Fetch whenever company, filters, sort, or pagination changes
  useEffect(() => {
    if (company?.id) fetchInvoices(company.id);
  }, [company?.id, fetchInvoices, filters, sort, pagination.page, pagination.pageSize]);

  // Keep detailInvoice in sync when the store refreshes after an edit
  useEffect(() => {
    if (detailInvoice) {
      const updated = invoices.find(i => i.id === detailInvoice.id);
      if (updated) setDetailInvoice(updated);
    }
  }, [invoices]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSort = (field: SalesSortField) => {
    if (sort.field === field) {
      setSort({ field, direction: sort.direction === 'asc' ? 'desc' : 'asc' });
    } else {
      setSort({ field, direction: 'desc' });
    }
  };

  const handleOpenPDF = async (e: React.MouseEvent, invoiceId: string) => {
    e.stopPropagation();
    setPdfInvoiceId(invoiceId);
    try {
      await openInvoicePDF(invoiceId);
    } catch {
      toast.error('Could not open the invoice PDF. Please try again.');
    } finally {
      setPdfInvoiceId(null);
    }
  };

  const allIdsOnPage = invoices.map(i => i.id);
  const allSelected = allIdsOnPage.length > 0 && allIdsOnPage.every(id => selectedIds.includes(id));

  const isVisible = (col: SalesColumnKey) => visibleColumns.includes(col);

  return (
    <>
      <div className="pk-toolbar-end" style={{ marginBottom: 8 }}>
        <SalesColumnToggle visible={visibleColumns} onChange={setVisibleColumns} />
      </div>

      <div style={{
        background: '#FFF', border: '1px solid #E5E7EB', borderRadius: 16,
        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
      }}>
        <div className="pk-table-shell">
        <table style={{ width: '100%', minWidth: 1080, borderCollapse: 'collapse', fontFamily: SANS }}>
          <thead style={{ position: 'sticky', top: 0, background: '#FAFAF7', zIndex: 1 }}>
            <tr>
              <th style={{ ...thBase, width: 36 }}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => toggleSelectAll(allIdsOnPage)}
                />
              </th>
              {isVisible('invoice_number') && (
                <SortableHeader label="Invoice #" field="invoice_number" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} />
              )}
              {isVisible('date') && (
                <SortableHeader label="Date" field="date" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} />
              )}
              {isVisible('due_date') && <th style={thBase}>Due Date</th>}
              {isVisible('customer_name') && (
                <SortableHeader label="Customer" field="customer_name" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} />
              )}
              {isVisible('gst_type') && <th style={thBase}>GST Type</th>}
              {isVisible('taxable_amount') && (
                <SortableHeader label="Taxable" field="taxable_amount" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} align="right" />
              )}
              {isVisible('gst_amount') && (
                <SortableHeader label="GST" field="gst_amount" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} align="right" />
              )}
              {isVisible('total_amount') && (
                <SortableHeader label="Total" field="total_amount" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} align="right" />
              )}
              {isVisible('received_amount') && (
                <SortableHeader label="Received" field="received_amount" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} align="right" />
              )}
              {isVisible('balance') && (
                <SortableHeader label="Balance" field="balance" currentField={sort.field} currentDir={sort.direction} onSort={handleSort} align="right" />
              )}
              {isVisible('status') && <th style={thBase}>Status</th>}
              {isVisible('prepared_by') && <th style={thBase}>Prepared By</th>}
              {isVisible('actions') && <th style={thBase}></th>}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={visibleColumns.length + 1} style={{ padding: '32px', textAlign: 'center', color: '#9CA3AF', fontFamily: SANS, fontSize: 13 }}>
                  Loading…
                </td>
              </tr>
            )}
            {!loading && invoices.length === 0 && (
              <tr>
                <td colSpan={visibleColumns.length + 1} style={{ padding: '48px', textAlign: 'center', fontFamily: SANS }}>
                  <p style={{ fontSize: 14, fontWeight: 600, color: '#6B7280' }}>No invoices found</p>
                  <p style={{ fontSize: 13, color: '#9CA3AF', marginTop: 4 }}>Try adjusting your filters or create your first invoice</p>
                </td>
              </tr>
            )}
            {!loading && invoices.map((inv, idx) => {
              const balance = inv.total_amount - inv.received_amount - (inv.credited_amount ?? 0);
              const isLast = idx === invoices.length - 1;
              const border = isLast ? 'none' : '1px solid #F3F4F6';
              const isSelected = selectedIds.includes(inv.id);
              return (
                <tr
                  key={inv.id}
                  style={{
                    transition: 'background 0.1s', cursor: 'pointer',
                    background: isSelected ? '#FAFAF0' : 'transparent',
                  }}
                  onClick={() => setDetailInvoice(inv)}
                  onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.backgroundColor = '#F9FAFB'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = isSelected ? '#FAFAF0' : ''; }}
                >
                  <td style={{ ...tdBase, borderBottom: border }} onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelected(inv.id)}
                    />
                  </td>
                  {isVisible('invoice_number') && (
                    <td style={{ ...tdMono, borderBottom: border, fontWeight: 700, color: inv.invoice_number ? '#1A1D23' : '#9CA3AF' }}>
                      {inv.invoice_number || '— Draft —'}
                    </td>
                  )}
                  {isVisible('date') && (
                    <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDateShort(inv.date)}</td>
                  )}
                  {isVisible('due_date') && (
                    <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDateShort(inv.due_date)}</td>
                  )}
                  {isVisible('customer_name') && (
                    <td
                      style={{ ...tdBase, borderBottom: border, fontWeight: 500, minWidth: 220, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={`${inv.customer_name}${inv.customer_gstin ? '\nGSTIN: ' + inv.customer_gstin : ''}`}
                    >
                      {inv.customer_name}
                    </td>
                  )}
                  {isVisible('gst_type') && (
                    <td style={{ ...tdBase, borderBottom: border }}><GstBadge type={inv.gst_type} /></td>
                  )}
                  {isVisible('taxable_amount') && (
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                      <AmountCell amount={inv.taxable_amount} />
                    </td>
                  )}
                  {isVisible('gst_amount') && (
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                      <AmountCell amount={inv.gst_amount} />
                    </td>
                  )}
                  {isVisible('total_amount') && (
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right', fontWeight: 700 }}>
                      <AmountCell amount={inv.total_amount} />
                    </td>
                  )}
                  {isVisible('received_amount') && (
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                      <AmountCell amount={inv.received_amount} color="green" emptyWhenZero />
                    </td>
                  )}
                  {isVisible('balance') && (
                    <td style={{ ...tdBase, borderBottom: border, textAlign: 'right' }}>
                      <div
                        title={
                          (inv.credited_amount ?? 0) > 0
                            ? `Total ₹${Math.round(inv.total_amount).toLocaleString('en-IN')}` +
                              ` − Received ₹${Math.round(inv.received_amount).toLocaleString('en-IN')}` +
                              ` − Credited ₹${Math.round(inv.credited_amount ?? 0).toLocaleString('en-IN')}` +
                              ` = ₹${Math.round(Math.abs(balance)).toLocaleString('en-IN')}`
                            : undefined
                        }
                      >
                        <AmountCell amount={Math.abs(balance)} color={balance > 0 ? 'blue' : 'default'} emptyWhenZero />
                        {(inv.credited_amount ?? 0) > 0 && (
                          <div style={{
                            fontFamily: SANS, fontSize: 10.5, color: '#A8560A',
                            marginTop: 2, fontWeight: 600,
                          }}>
                            − ₹{Math.round(inv.credited_amount ?? 0).toLocaleString('en-IN')} credit
                          </div>
                        )}
                      </div>
                    </td>
                  )}
                  {isVisible('status') && (
                    <td style={{ ...tdBase, borderBottom: border }}><StatusBadge status={inv.status} /></td>
                  )}
                  {isVisible('prepared_by') && (
                    <td style={{ ...tdMuted, borderBottom: border }}>
                      {inv.prepared_by_name || '—'}
                    </td>
                  )}
                  {isVisible('actions') && (
                    <td style={{ ...tdBase, borderBottom: border }}>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }} onClick={e => e.stopPropagation()}>
                        {inv.status !== 'Paid' && inv.status !== 'Draft' && (
                          <button
                            onClick={() => setReceiptFor(inv)}
                            style={{
                              fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                              padding: '3px 9px', borderRadius: 4, border: 'none',
                              backgroundColor: '#EBF2FB', color: '#1B4F82',
                            }}
                          >
                            + Receipt
                          </button>
                        )}
                        {inv.status !== 'Draft' && (
                          <button
                            onClick={e => handleOpenPDF(e, inv.id)}
                            disabled={pdfLoading && pdfInvoiceId === inv.id}
                            title="View PDF"
                            style={{
                              fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                              padding: '3px 9px', borderRadius: 4, border: 'none',
                              backgroundColor: '#EBF2FB', color: '#1B4F82',
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              opacity: pdfLoading && pdfInvoiceId === inv.id ? 0.6 : 1,
                            }}
                          >
                            <FileDown size={12} />
                            {pdfLoading && pdfInvoiceId === inv.id ? '…' : 'PDF'}
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      <InvoiceDetailModal invoice={detailInvoice} onClose={() => setDetailInvoice(null)} />
      <NewReceiptModal isOpen={!!receiptFor} onClose={() => setReceiptFor(null)} companyId={company?.id ?? ''} prefilledInvoice={receiptFor ?? undefined} />
    </>
  );
}
