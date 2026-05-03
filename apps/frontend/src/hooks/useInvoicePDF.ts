'use client';
import { useState } from 'react';
import type { DocumentProps } from '@react-pdf/renderer';
import { apiClient } from '@/lib/client/api';
import { buildInvoicePDFData } from '@/lib/buildInvoicePDF';
import type { Invoice, InvoiceLineItem, Company, Customer } from '@/types';

export function useInvoicePDF() {
  const [loading, setLoading] = useState(false);

  async function openInvoicePDF(invoiceId: string) {
    setLoading(true);
    try {
      const { invoice, company, customer } = await apiClient.get<{
        invoice: Invoice & { line_items?: InvoiceLineItem[]; invoice_line_items?: InvoiceLineItem[] };
        company: Company;
        customer: Customer | null;
      }>(`/api/v1/invoices/${invoiceId}/pdf-data`);

      const pdfData = buildInvoicePDFData(
        { ...invoice, line_items: (invoice.line_items || invoice.invoice_line_items || []) as InvoiceLineItem[] } as Invoice & { line_items: InvoiceLineItem[] },
        company,
        customer
      );

      // Dynamic import to avoid SSR issues
      const [{ pdf }, React, { InvoicePDF }] = await Promise.all([
        import('@react-pdf/renderer'),
        import('react'),
        import('@/components/pdf/InvoicePDF'),
      ]);

      const document = React.createElement(InvoicePDF, { data: pdfData }) as unknown as React.ReactElement<DocumentProps>;
      const blob = await pdf(document).toBlob();

      const invoiceNumber = pdfData.invoice.number;
      const companySlug = pdfData.company.name
        .replace(/[^a-zA-Z0-9]/g, '-')
        .replace(/-+/g, '-')
        .substring(0, 30);
      const filename = `${invoiceNumber}-${companySlug}.pdf`;

      const namedBlob = new Blob([blob], { type: 'application/pdf' });
      const url = URL.createObjectURL(namedBlob);

      const newTab = window.open(url, '_blank');
      if (newTab) {
        setTimeout(() => {
          try { newTab.document.title = filename; } catch { /* cross-origin */ }
        }, 1000);
      }

      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (err) {
      console.error('PDF generation failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }

  return { openInvoicePDF, loading };
}
