'use client';
import { useState, useEffect, Suspense } from 'react';
import { Plus, Download } from 'lucide-react';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/layout/PageHeader';
import { NewInvoiceModal } from '@/components/modals/NewInvoiceModal';
import { exportInvoicesToCSV, buildExportFilename } from '@/lib/exportSales';

import { SalesKPIs } from './_components/SalesKPIs';
import { SalesFilters } from './_components/SalesFilters';
import { SalesBulkBar } from './_components/SalesBulkBar';
import { SalesTable } from './_components/SalesTable';
import { SalesPagination } from './_components/SalesPagination';
import { CreditNotesTable } from './_components/CreditNotesTable';
import { useSalesUrlState } from './_hooks/useSalesUrlState';

function SalesPageInner() {
  useSalesUrlState();

  const { invoices } = useInvoiceStore();
  const { company } = useCompanyStore();
  const [tab, setTab] = useState<'invoices' | 'credit_notes'>('invoices');
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [exportToast, setExportToast] = useState('');

  useEffect(() => {
    if (!exportToast) return;
    const t = setTimeout(() => setExportToast(''), 3500);
    return () => clearTimeout(t);
  }, [exportToast]);

  const handleExportPage = () => {
    const filename = buildExportFilename();
    const count = exportInvoicesToCSV(invoices, filename);
    setExportToast(`Exported ${count} invoice${count !== 1 ? 's' : ''} → ${filename}`);
  };

  return (
    <>
      <PageHeader title="Sales">
        {tab === 'invoices' && (
          <>
            <Button variant="secondary" size="sm" onClick={handleExportPage}>
              <Download size={13} /> Export
            </Button>
            <Button variant="primary" size="sm" onClick={() => setShowNewInvoice(true)}>
              <Plus size={13} /> New Invoice
            </Button>
          </>
        )}
      </PageHeader>

      {exportToast && (
        <div style={{
          position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
          backgroundColor: '#1A1D23', color: '#FFF', borderRadius: 10,
          padding: '10px 20px', fontSize: 13, fontWeight: 500, zIndex: 999,
          boxShadow: '0 4px 16px rgba(0,0,0,0.2)', whiteSpace: 'nowrap',
          animation: 'fadeInUp 0.2s ease-out',
        }}>
          {exportToast}
        </div>
      )}

      <div className="px-6 py-5" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1400 }}>

        {/* Tab toggle */}
        <div style={{ display: 'flex', gap: 2, background: '#F3F4F6', borderRadius: 10, padding: 3, alignSelf: 'flex-start' }}>
          {([
            { key: 'invoices',      label: 'Invoices' },
            { key: 'credit_notes',  label: 'Credit Notes' },
          ] as const).map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              style={{
                fontFamily: 'var(--font-sans, sans-serif)', fontSize: 13, fontWeight: 600,
                padding: '6px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                backgroundColor: tab === t.key ? '#FFF' : 'transparent',
                color: tab === t.key ? '#1A1D23' : '#6B7280',
                boxShadow: tab === t.key ? '0 1px 3px rgba(0,0,0,0.10)' : 'none',
                transition: 'all 0.12s',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'invoices' && (
          <>
            <SalesKPIs />
            <SalesFilters />
            <SalesBulkBar />
            <SalesTable />
            <div style={{ background: '#FFF', border: '1px solid #E5E7EB', borderRadius: 16, marginTop: -16 }}>
              <SalesPagination />
            </div>
          </>
        )}

        {tab === 'credit_notes' && <CreditNotesTable />}
      </div>

      <NewInvoiceModal isOpen={showNewInvoice} onClose={() => setShowNewInvoice(false)} companyId={company?.id ?? ''} />
    </>
  );
}

export default function SalesPage() {
  return (
    <Suspense>
      <SalesPageInner />
    </Suspense>
  );
}
