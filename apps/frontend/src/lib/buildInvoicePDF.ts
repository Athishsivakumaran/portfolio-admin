import type { InvoicePDFData } from '../types/pdf';
import { numberToWords } from './numberToWords';
import type { Invoice, InvoiceLineItem, Company, Customer } from '../types';

const STATE_CODES: Record<string, string> = {
  'Andhra Pradesh': '37', 'Arunachal Pradesh': '12', 'Assam': '18',
  'Bihar': '10', 'Chhattisgarh': '22', 'Goa': '30', 'Gujarat': '24',
  'Haryana': '06', 'Himachal Pradesh': '02', 'Jharkhand': '20',
  'Karnataka': '29', 'Kerala': '32', 'Madhya Pradesh': '23',
  'Maharashtra': '27', 'Manipur': '14', 'Meghalaya': '17',
  'Mizoram': '15', 'Nagaland': '13', 'Odisha': '21', 'Punjab': '03',
  'Rajasthan': '08', 'Sikkim': '11', 'Tamil Nadu': '33',
  'Telangana': '36', 'Tripura': '16', 'Uttar Pradesh': '09',
  'Uttarakhand': '05', 'West Bengal': '19', 'Delhi': '07',
  'Jammu and Kashmir': '01', 'Jammu & Kashmir': '01',
  'Ladakh': '38', 'Puducherry': '34',
  'Chandigarh': '04', 'Lakshadweep': '31',
  'Andaman and Nicobar Islands': '35', 'Andaman & Nicobar Islands': '35',
  'Dadra and Nagar Haveli and Daman and Diu': '26',
  'Dadra & Nagar Haveli': '26',
};

function formatInvoiceDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  const dd = String(d.getDate()).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(2);
  return `${dd}-${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]}-${yy}`;
}

export function buildInvoicePDFData(
  invoice: Invoice & { line_items: InvoiceLineItem[] },
  company: Company,
  customer: Customer | null
): InvoicePDFData {
  const isIntrastate = invoice.gst_type === 'CGST+SGST';

  // PHASE 5: Filter out lines with no quantity — they shouldn't print
  const pdfLineItems = (invoice.line_items || [])
    .filter(item => (item.quantity ?? 0) > 0)
    .map((item, idx) => {
      const gross = item.quantity * item.rate;
      const discAmount = gross * ((item.discount_percent || 0) / 100);
      const taxable = gross - discAmount;
      return {
        sl_no: idx + 1,
        description: item.description,
        hsn_sac: item.hsn_sac || '',
        quantity: item.quantity,
        unit: (item as InvoiceLineItem & { unit?: string }).unit || 'NOS',
        rate: item.rate,
        discount_percent: item.discount_percent || 0,
        taxable_amount: taxable,
        // PHASE 4: per-line GST rate
        gst_rate: item.gst_rate ?? invoice.gst_rate ?? 18,
      };
    });

  const taxableTotal = pdfLineItems.reduce((s, i) => s + i.taxable_amount, 0);
  const totalTax = invoice.gst_amount;
  const grandTotal = invoice.total_amount;

  // PHASE 4: Rate-wise GST breakdown (grouped by gst_rate)
  const rateMap = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const li of pdfLineItems) {
    const rate = li.gst_rate;
    const existing = rateMap.get(rate) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    existing.taxable += li.taxable_amount;
    const tax = li.taxable_amount * rate / 100;
    if (isIntrastate) {
      existing.cgst += tax / 2;
      existing.sgst += tax / 2;
    } else {
      existing.igst += tax;
    }
    rateMap.set(rate, existing);
  }
  const rateWise = Array.from(rateMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rate, agg]) => ({ rate, ...agg }));

  // Compute representative cgst/sgst/igst rates for backward-compat fields
  // (use the most common rate or fall back to invoice header rate)
  const headerRate = invoice.gst_rate ?? 18;
  const cgstRate = isIntrastate ? headerRate / 2 : 0;
  const sgstRate = isIntrastate ? headerRate / 2 : 0;
  const igstRate = isIntrastate ? 0 : headerRate;

  return {
    company: {
      name: company.name,
      address: company.address || '',
      city: company.city || '',
      state: company.state,
      state_code: STATE_CODES[company.state] || '33',
      pincode: company.pincode || '',
      phone: company.phone || '',
      email: company.email || '',
      gstin: company.gstin || '',
      pan: company.pan || '',
      logo_url: company.logo_url ?? undefined,
      bank_name: company.bank_name,
      bank_account: company.bank_account,
      bank_ifsc: company.bank_ifsc,
      bank_branch: company.bank_branch,
      invoice_declaration: company.invoice_declaration,
      invoice_jurisdiction: company.invoice_jurisdiction,
    },
    invoice: {
      number: invoice.invoice_number ?? '',
      date: formatInvoiceDate(invoice.date),
      due_date: invoice.due_date ? formatInvoiceDate(invoice.due_date) : undefined,
      payment_terms: invoice.payment_terms,
      reference_number: invoice.reference_number,
      buyers_order_no: invoice.buyers_order_no,
      delivery_note: invoice.delivery_note,
      dispatched_through: invoice.dispatched_through,
      motor_vehicle_no: invoice.motor_vehicle_no,
      destination: invoice.destination,
      terms_of_delivery: invoice.terms_of_delivery,
    },
    customer: {
      name: customer?.name || invoice.customer_name,
      address: customer?.address,
      city: customer?.city,
      state: customer?.state,
      state_code: customer?.state ? STATE_CODES[customer.state] : undefined,
      gstin: customer?.gstin || invoice.customer_gstin,
      phone: customer?.phone,
      place_of_supply: invoice.place_of_supply || company.state,
    },
    // BUG FIX v2 #5: Ship to (consignee) — only present when different from bill to
    shipping_address: invoice.shipping_address ?? null,
    line_items: pdfLineItems,
    totals: {
      subtotal: pdfLineItems.reduce((s, i) => s + i.quantity * i.rate, 0),
      total_discount: pdfLineItems.reduce((s, i) => s + (i.quantity * i.rate * i.discount_percent / 100), 0),
      taxable_amount: taxableTotal,
      cgst_rate: cgstRate,
      cgst_amount: invoice.cgst_amount,
      sgst_rate: sgstRate,
      sgst_amount: invoice.sgst_amount,
      igst_rate: igstRate,
      igst_amount: invoice.igst_amount,
      total_tax: totalTax,
      grand_total: grandTotal,
      amount_in_words: numberToWords(Math.round(grandTotal)),
      tax_in_words: numberToWords(Math.round(totalTax)),
      total_items: pdfLineItems.length,  // PHASE 5
      rate_wise: rateWise,               // PHASE 4
    },
    gst_type: invoice.gst_type as 'CGST+SGST' | 'IGST',
  };
}
