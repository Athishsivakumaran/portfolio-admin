import type { GSTType } from '@/types';

const COMPANY_STATE = 'Tamil Nadu';

export interface GSTResult {
  gst_type: GSTType;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  gst_amount: number;
  total_amount: number;
}

export function getGSTType(placeOfSupply: string, companyState: string = COMPANY_STATE): GSTType {
  if (!placeOfSupply) return 'CGST+SGST';
  return placeOfSupply === companyState ? 'CGST+SGST' : 'IGST';
}

/**
 * PHASE 4: Compute invoice totals from per-line GST rates.
 *
 * Each line item has its own gst_rate. This function:
 *   - Computes taxable amount per line (qty × rate − discount)
 *   - Determines CGST+SGST (intrastate) vs IGST (interstate) from state comparison
 *   - Splits tax across CGST/SGST if intrastate, or all to IGST if interstate
 *   - Sums to invoice-level totals
 */
export function calculateInvoiceTotals(
  lineItems: { quantity: number; rate: number; discount_percent?: number; gst_rate?: number }[],
  placeOfSupply: string,
  companyState?: string
): GSTResult {
  const effectiveCompanyState = companyState ?? COMPANY_STATE;
  const isIntrastate = !!effectiveCompanyState && placeOfSupply === effectiveCompanyState;
  const gst_type: GSTType = isIntrastate ? 'CGST+SGST' : 'IGST';

  let taxableRaw = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  for (const lineItem of lineItems) {
    const gross = (lineItem.quantity || 0) * (lineItem.rate || 0);
    const discount = gross * ((lineItem.discount_percent || 0) / 100);
    const taxable = gross - discount;
    const gst = Math.round(taxable * ((lineItem.gst_rate ?? 18) / 100));

    taxableRaw += taxable;
    if (isIntrastate) {
      cgst += Math.floor(gst / 2);
      sgst += gst - Math.floor(gst / 2);
    } else {
      igst += gst;
    }
  }

  const taxable_amount = Math.round(taxableRaw);
  const gst_amount = cgst + sgst + igst;

  return {
    gst_type,
    taxable_amount,
    cgst_amount: cgst,
    sgst_amount: sgst,
    igst_amount: igst,
    gst_amount,
    total_amount: taxable_amount + gst_amount,
  };
}

export function calculateBillGST(
  taxableAmount: number,
  gstRate: number,
  gstType: GSTType
): { cgst: number; sgst: number; igst: number; total: number; grandTotal: number } {
  const total = (taxableAmount * gstRate) / 100;
  if (gstType === 'CGST+SGST') {
    return { cgst: total / 2, sgst: total / 2, igst: 0, total, grandTotal: taxableAmount + total };
  }
  if (gstType === 'IGST') {
    return { cgst: 0, sgst: 0, igst: total, total, grandTotal: taxableAmount + total };
  }
  return { cgst: 0, sgst: 0, igst: 0, total: 0, grandTotal: taxableAmount };
}
