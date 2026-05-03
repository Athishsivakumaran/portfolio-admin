import type { Invoice } from '@/types';
import { formatDateShort } from './formatters';

const CSV_HEADERS = [
  'Invoice #',
  'Date',
  'Due Date',
  'Customer',
  'GSTIN',
  'GST Type',
  'Taxable',
  'GST',
  'Total',
  'Received',
  'Balance',
  'Status',
];

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildExportFilename(): string {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  // Indian FY: Apr–Mar
  const fyStart = today.getMonth() >= 3 ? yyyy : yyyy - 1;
  const fyLabel = `FY${fyStart}-${String(fyStart + 1).slice(2)}`;
  return `sales_${fyLabel}_${yyyy}-${mm}-${dd}.csv`;
}

export function exportInvoicesToCSV(invoices: Invoice[], filename = buildExportFilename()): number {
  const rows = invoices.map(inv => [
    inv.invoice_number,
    formatDateShort(inv.date),
    formatDateShort(inv.due_date),
    inv.customer_name,
    inv.customer_gstin ?? '',
    inv.gst_type,
    inv.taxable_amount,
    inv.gst_amount,
    inv.total_amount,
    inv.received_amount,
    inv.total_amount - inv.received_amount - (inv.credited_amount ?? 0),
    inv.status,
  ]);

  const csv = [
    CSV_HEADERS.map(csvEscape).join(','),
    ...rows.map(row => row.map(csvEscape).join(',')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return invoices.length;
}
