'use client';
import { useState } from 'react';
import { Download, FileText, Trash2, X } from 'lucide-react';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { exportInvoicesToCSV } from '@/lib/exportSales';
import { SANS } from '@/lib/fonts';

const barStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '10px 16px',
  background: '#EBF2FB',
  border: '1px solid #C7DBF0',
  borderRadius: 10,
  fontFamily: SANS,
  fontSize: 13,
  color: '#1B4F82',
};

const actionBtn: React.CSSProperties = {
  fontFamily: SANS,
  fontSize: 12.5,
  fontWeight: 600,
  padding: '6px 10px',
  borderRadius: 6,
  border: '1px solid #C7DBF0',
  background: '#FFF',
  color: '#1B4F82',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
};

export function SalesBulkBar() {
  const { invoices, selectedIds, clearSelected, bulkDelete } = useInvoiceStore();
  const { company } = useCompanyStore();
  const [confirming, setConfirming] = useState(false);

  if (selectedIds.length === 0) return null;

  const selectedInvoices = invoices.filter(i => selectedIds.includes(i.id));

  const handleExport = () => {
    exportInvoicesToCSV(selectedInvoices, `sales-selection-${Date.now()}.csv`);
  };

  const handleBulkPdf = () => {
    alert('Bulk PDF: opens each invoice individually for now. Multi-page export coming soon.');
  };

  const handleDelete = async () => {
    if (!confirming) {
      setConfirming(true);
      setTimeout(() => setConfirming(false), 4000);
      return;
    }
    await bulkDelete(selectedIds, company?.id ?? '');
    setConfirming(false);
  };

  return (
    <div style={barStyle}>
      <span><strong>{selectedIds.length}</strong> selected</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={handleExport} style={actionBtn}>
          <Download size={13} /> Export Selected
        </button>
        <button onClick={handleBulkPdf} style={actionBtn}>
          <FileText size={13} /> Bulk PDF
        </button>
        <button
          onClick={handleDelete}
          style={{ ...actionBtn, color: '#C13535', borderColor: '#F5C5C5' }}
        >
          <Trash2 size={13} />
          {confirming ? 'Click again to confirm' : 'Bulk Delete'}
        </button>
        <button onClick={clearSelected} style={{ ...actionBtn, padding: '6px 8px' }}>
          <X size={13} />
        </button>
      </div>
    </div>
  );
}
