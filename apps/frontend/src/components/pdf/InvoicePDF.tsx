import React from 'react';
import {
  Document, Page, Text, View, StyleSheet, Image,
} from '@react-pdf/renderer';
import type { InvoicePDFData } from '../../types/pdf';
import { formatPDFAmount } from '../../lib/formatters';

const s = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 8, color: '#000', backgroundColor: '#FFF', paddingTop: 20, paddingLeft: 20, paddingRight: 20, paddingBottom: 30 },
  // Title bar
  titleBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1.5, borderBottomWidth: 1, borderColor: '#000', paddingVertical: 4, marginBottom: 0 },
  titleLeft: { fontFamily: 'Helvetica-Bold', fontSize: 13 },
  titleCenter: { fontSize: 8, color: '#555', fontFamily: 'Helvetica-Oblique' },
  // Outer border
  outerBorder: { borderWidth: 1, borderColor: '#000', flex: 1 },
  // Seller + meta row
  sellerMetaRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#000' },
  sellerBlock: { flex: 1.2, padding: 6, borderRightWidth: 1, borderColor: '#000' },
  sellerName: { fontFamily: 'Helvetica-Bold', fontSize: 11, marginBottom: 2 },
  sellerLogoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  sellerLogo: { width: 40, height: 40, objectFit: 'contain', marginRight: 6 },
  sellerText: { fontSize: 7.5, lineHeight: 1.5 },
  sellerBold: { fontFamily: 'Helvetica-Bold', fontSize: 7.5 },
  // Invoice meta grid
  metaBlock: { flex: 1, padding: 0 },
  metaRow: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: '#ddd' },
  metaCell: { flex: 1, padding: '2pt 4pt', borderRightWidth: 0.5, borderColor: '#ddd' },
  metaLabel: { fontSize: 6.5, color: '#666', marginBottom: 1 },
  metaValue: { fontFamily: 'Helvetica-Bold', fontSize: 7.5 },
  // Buyer block
  buyerBlock: { padding: 6, borderBottomWidth: 1, borderColor: '#000', minHeight: 60 },
  buyerLabel: { fontSize: 7, color: '#666', marginBottom: 2 },
  buyerName: { fontFamily: 'Helvetica-Bold', fontSize: 9, marginBottom: 1 },
  buyerText: { fontSize: 7.5, lineHeight: 1.5 },
  buyerBold: { fontFamily: 'Helvetica-Bold', fontSize: 7.5 },
  // Line items table
  tableHeader: { flexDirection: 'row', backgroundColor: '#f5f5f5', borderBottomWidth: 1, borderColor: '#000' },
  tableHeaderCell: { padding: '2pt 3pt', fontFamily: 'Helvetica-Bold', fontSize: 7.5, borderRightWidth: 0.5, borderColor: '#ccc' },
  tableRow: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: '#ddd', minHeight: 20 },
  tableCell: { padding: '2pt 3pt', fontSize: 8, borderRightWidth: 0.5, borderColor: '#ccc' },
  tableCellDesc: { fontFamily: 'Helvetica-Bold', fontSize: 8 },
  taxRow: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: '#ddd', minHeight: 16 },
  taxLabel: { fontSize: 7.5, fontFamily: 'Helvetica-Oblique', textAlign: 'right', padding: '2pt 4pt' },
  taxAmt: { fontSize: 7.5, fontFamily: 'Helvetica-Oblique', textAlign: 'right', padding: '2pt 3pt' },
  totalRow: { flexDirection: 'row', backgroundColor: '#f9f9f9', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#000', minHeight: 18 },
  totalLabel: { fontFamily: 'Helvetica-Bold', fontSize: 8, textAlign: 'center', padding: '3pt 3pt' },
  totalAmt: { fontFamily: 'Helvetica-Bold', fontSize: 8, textAlign: 'right', padding: '3pt 3pt' },
  // Words row
  wordsRow: { flexDirection: 'row', justifyContent: 'space-between', padding: '4pt 6pt', borderBottomWidth: 1, borderColor: '#000' },
  wordsLabel: { fontSize: 7, color: '#666' },
  wordsBold: { fontFamily: 'Helvetica-Bold', fontSize: 8 },
  eoe: { fontSize: 7, fontFamily: 'Helvetica-Oblique', color: '#666', textAlign: 'right' },
  // HSN / rate-wise table
  hsnHeader: { flexDirection: 'row', backgroundColor: '#f5f5f5', borderBottomWidth: 0.5, borderColor: '#ccc' },
  hsnHeaderCell: { padding: '2pt 3pt', fontFamily: 'Helvetica-Bold', fontSize: 7, borderRightWidth: 0.5, borderColor: '#ccc' },
  hsnRow: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: '#ddd' },
  hsnCell: { padding: '2pt 3pt', fontSize: 7, borderRightWidth: 0.5, borderColor: '#ccc' },
  hsnTotalRow: { flexDirection: 'row', backgroundColor: '#f9f9f9' },
  hsnTotalCell: { padding: '2pt 3pt', fontFamily: 'Helvetica-Bold', fontSize: 7, borderRightWidth: 0.5, borderColor: '#ccc' },
  // Tax words + PAN
  taxWordsRow: { flexDirection: 'row', justifyContent: 'space-between', padding: '3pt 6pt', borderBottomWidth: 1, borderColor: '#000', alignItems: 'center' },
  // Declaration + Bank
  declBankRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#000', minHeight: 70 },
  declBlock: { flex: 1, padding: 6, borderRightWidth: 1, borderColor: '#000' },
  declTitle: { fontFamily: 'Helvetica-Bold', fontSize: 7.5, textDecoration: 'underline', marginBottom: 3 },
  declText: { fontSize: 6.5, lineHeight: 1.6, color: '#222' },
  bankBlock: { flex: 1, padding: 6 },
  bankTitle: { fontFamily: 'Helvetica-Bold', fontSize: 7.5, marginBottom: 4 },
  bankRow: { flexDirection: 'row', marginBottom: 3 },
  bankLabel: { fontSize: 7, color: '#666', width: 80 },
  bankValue: { fontFamily: 'Helvetica-Bold', fontSize: 7.5, flex: 1 },
  // Signature
  sigRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 6, minHeight: 60 },
  sigLeft: { fontSize: 7, color: '#666' },
  sigRight: { alignItems: 'flex-end' },
  sigFor: { fontFamily: 'Helvetica-Bold', fontSize: 8, marginBottom: 25 },
  sigAuth: { fontSize: 7.5, color: '#444' },
  // Bottom note
  bottomNote: { textAlign: 'center', borderTopWidth: 0.5, borderColor: '#ddd', paddingTop: 4, marginTop: 4 },
  bottomText: { fontSize: 7, color: '#888', textAlign: 'center', marginBottom: 8 },
  jurisdictionText: { fontSize: 7, color: '#555', textAlign: 'center', marginBottom: 2 },
});

const DEFAULT_DECLARATION = 'We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct. GST is payable on reverse charge basis: No.';

// Column widths (must sum ~100%)
const COL = { sl: '4%', desc: '32%', hsn: '11%', qty: '11%', rate: '12%', per: '7%', amt: '13%' };

function val(v: string | undefined | null, fallback = '—'): string {
  if (!v || v.trim() === '') return fallback;
  return v;
}

interface Props { data: InvoicePDFData }

export function InvoicePDF({ data }: Props) {
  const { company, invoice, customer, line_items, totals, gst_type, shipping_address } = data;
  const isIntrastate = gst_type === 'CGST+SGST';

  const totalQty = line_items.reduce((s, i) => s + i.quantity, 0);
  const firstUnit = line_items[0]?.unit || 'NOS';

  // Filler rows (minimum 4 item rows)
  const fillerCount = Math.max(0, 4 - line_items.length);

  // Helpers for conditional meta rendering
  const hasDeliveryNote = !!invoice.delivery_note;
  const hasPaymentTerms = !!invoice.payment_terms;
  const hasReference    = !!invoice.reference_number;
  const hasBuyersOrder  = !!invoice.buyers_order_no;
  const hasDispatched   = !!invoice.dispatched_through;
  const hasDestination  = !!invoice.destination;
  const hasMotorVehicle = !!invoice.motor_vehicle_no;
  const hasTermsDel     = !!invoice.terms_of_delivery;

  // PHASE 4: Use rate_wise breakdown for tax summary table; fall back to single-rate if missing
  const rateWise = totals.rate_wise ?? [];

  return (
    <Document>
      <Page size="A4" orientation="portrait" style={s.page}>

        {/* SECTION 1 — Title bar */}
        <View style={s.titleBar}>
          <Text style={s.titleLeft}>Tax Invoice</Text>
          <Text style={s.titleCenter}>(ORIGINAL FOR RECIPIENT)</Text>
          <Text> </Text>
        </View>

        {/* OUTER BORDER */}
        <View style={s.outerBorder}>

          {/* SECTION 3 — Seller + Invoice Meta */}
          <View style={s.sellerMetaRow}>
            {/* Seller block */}
            <View style={s.sellerBlock}>
              {company.logo_url ? (
                <View style={s.sellerLogoRow}>
                  {/* react-pdf Image is not a DOM img element and does not support alt */}
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={company.logo_url} style={s.sellerLogo} />
                  <Text style={s.sellerName}>{company.name}</Text>
                </View>
              ) : (
                <Text style={s.sellerName}>{company.name}</Text>
              )}
              {company.address && company.address.trim() && (
                <Text style={s.sellerText}>{company.address}</Text>
              )}
              {(company.city || company.pincode) && (
                <Text style={s.sellerText}>{[company.city, company.pincode].filter(Boolean).join(' - ')}.</Text>
              )}
              {company.gstin && <Text style={[s.sellerText, s.sellerBold]}>GSTIN/UIN: {company.gstin}</Text>}
              {company.state && <Text style={s.sellerText}>State Name : {company.state}, Code : {company.state_code}</Text>}
              {company.phone && <Text style={s.sellerText}>Contact : {company.phone}</Text>}
              {company.email && <Text style={s.sellerText}>E-Mail : {company.email}</Text>}
            </View>

            {/* Invoice meta — conditional rows */}
            <View style={s.metaBlock}>
              {/* Always: Invoice No + Dated */}
              <View style={s.metaRow}>
                <View style={s.metaCell}>
                  <Text style={s.metaLabel}>Invoice No.</Text>
                  <Text style={s.metaValue}>{invoice.number}</Text>
                </View>
                <View style={[s.metaCell, { borderRightWidth: 0 }]}>
                  <Text style={s.metaLabel}>Dated</Text>
                  <Text style={s.metaValue}>{invoice.date}</Text>
                </View>
              </View>

              {(hasDeliveryNote || hasPaymentTerms) && (
                <View style={s.metaRow}>
                  <View style={s.metaCell}>
                    <Text style={s.metaLabel}>Delivery Note</Text>
                    <Text style={s.metaValue}>{invoice.delivery_note || ''}</Text>
                  </View>
                  <View style={[s.metaCell, { borderRightWidth: 0 }]}>
                    <Text style={s.metaLabel}>Mode/Terms of Payment</Text>
                    <Text style={s.metaValue}>{invoice.payment_terms || ''}</Text>
                  </View>
                </View>
              )}

              {hasReference && (
                <View style={s.metaRow}>
                  <View style={s.metaCell}>
                    <Text style={s.metaLabel}>Reference No. &amp; Date.</Text>
                    <Text style={s.metaValue}>{invoice.reference_number}</Text>
                  </View>
                  <View style={[s.metaCell, { borderRightWidth: 0 }]}>
                    <Text style={s.metaLabel}>Other References</Text>
                    <Text style={s.metaValue}> </Text>
                  </View>
                </View>
              )}

              {hasBuyersOrder && (
                <View style={s.metaRow}>
                  <View style={s.metaCell}>
                    <Text style={s.metaLabel}>{"Buyer's Order No."}</Text>
                    <Text style={s.metaValue}>{invoice.buyers_order_no}</Text>
                  </View>
                  <View style={[s.metaCell, { borderRightWidth: 0 }]}>
                    <Text style={s.metaLabel}>Dated</Text>
                    <Text style={s.metaValue}> </Text>
                  </View>
                </View>
              )}

              {(hasDispatched || hasDestination) && (
                <View style={s.metaRow}>
                  <View style={s.metaCell}>
                    <Text style={s.metaLabel}>Dispatched through</Text>
                    <Text style={s.metaValue}>{invoice.dispatched_through || ''}</Text>
                  </View>
                  <View style={[s.metaCell, { borderRightWidth: 0 }]}>
                    <Text style={s.metaLabel}>Destination</Text>
                    <Text style={s.metaValue}>{invoice.destination || ''}</Text>
                  </View>
                </View>
              )}

              {hasMotorVehicle && (
                <View style={s.metaRow}>
                  <View style={s.metaCell}>
                    <Text style={s.metaLabel}>Bill of Lading/LR-RR No.</Text>
                    <Text style={s.metaValue}> </Text>
                  </View>
                  <View style={[s.metaCell, { borderRightWidth: 0 }]}>
                    <Text style={s.metaLabel}>Motor Vehicle No.</Text>
                    <Text style={s.metaValue}>{invoice.motor_vehicle_no}</Text>
                  </View>
                </View>
              )}

              {hasTermsDel && (
                <View style={s.metaRow}>
                  <View style={s.metaCell}>
                    <Text style={s.metaLabel}>Terms of Delivery</Text>
                    <Text style={s.metaValue}>{invoice.terms_of_delivery}</Text>
                  </View>
                  <View style={[s.metaCell, { borderRightWidth: 0 }]}>
                    <Text style={s.metaValue}> </Text>
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* SECTION 4 — Buyer block */}
          {shipping_address ? (
            <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: '#000' }}>
              <View style={[s.buyerBlock, { flex: 1, borderRightWidth: 1, borderColor: '#000', borderBottomWidth: 0 }]}>
                <Text style={s.buyerLabel}>Buyer (Bill to)</Text>
                <Text style={s.buyerName}>{(customer.name || '').toUpperCase()},</Text>
                {customer.address && <Text style={s.buyerText}>{customer.address}</Text>}
                {customer.city && <Text style={s.buyerText}>{customer.city}</Text>}
                {customer.phone && <Text style={s.buyerText}>CELL: {customer.phone}</Text>}
                {customer.gstin && <Text style={[s.buyerText, s.buyerBold]}>GSTIN/UIN : {customer.gstin}</Text>}
                {customer.state && (
                  <Text style={s.buyerText}>
                    State Name : {customer.state}{customer.state_code ? `, Code : ${customer.state_code}` : ''}
                  </Text>
                )}
                <Text style={s.buyerText}>Place of Supply : {customer.place_of_supply}</Text>
              </View>
              {/* BUG FIX v2 #5: Ship to (Consignee) */}
              <View style={[s.buyerBlock, { flex: 1, borderBottomWidth: 0 }]}>
                <Text style={s.buyerLabel}>Ship to (Consignee)</Text>
                <Text style={s.buyerText}>{shipping_address}</Text>
              </View>
            </View>
          ) : (
            <View style={s.buyerBlock}>
              <Text style={s.buyerLabel}>Buyer (Bill to)</Text>
              <Text style={s.buyerName}>{(customer.name || '').toUpperCase()},</Text>
              {customer.address && <Text style={s.buyerText}>{customer.address}</Text>}
              {customer.city && <Text style={s.buyerText}>{customer.city}</Text>}
              {customer.phone && <Text style={s.buyerText}>CELL: {customer.phone}</Text>}
              {customer.gstin && <Text style={[s.buyerText, s.buyerBold]}>GSTIN/UIN : {customer.gstin}</Text>}
              {customer.state && (
                <Text style={s.buyerText}>
                  State Name : {customer.state}{customer.state_code ? `, Code : ${customer.state_code}` : ''}
                </Text>
              )}
              <Text style={s.buyerText}>Place of Supply : {customer.place_of_supply}</Text>
            </View>
          )}

          {/* SECTION 5 — Line items table */}
          <View style={{ borderBottomWidth: 1, borderColor: '#000' }}>
            {/* Header */}
            <View style={s.tableHeader}>
              {[
                { label: 'Sl No', w: COL.sl, align: 'center' as const },
                { label: 'Description of Goods', w: COL.desc, align: 'left' as const },
                { label: 'HSN/SAC', w: COL.hsn, align: 'center' as const },
                { label: 'Quantity', w: COL.qty, align: 'center' as const },
                { label: 'Rate', w: COL.rate, align: 'right' as const },
                { label: 'Per', w: COL.per, align: 'center' as const },
                { label: 'Amount', w: COL.amt, align: 'right' as const },
              ].map((col, i, arr) => (
                <View key={i} style={[s.tableHeaderCell, { width: col.w, borderRightWidth: i < arr.length - 1 ? 0.5 : 0 }]}>
                  <Text style={{ textAlign: col.align }}>{col.label}</Text>
                </View>
              ))}
            </View>

            {/* Items */}
            {line_items.map((item, i) => (
              <View key={i} style={s.tableRow}>
                <View style={[s.tableCell, { width: COL.sl, borderRightWidth: 0.5 }]}>
                  <Text style={{ textAlign: 'center' }}>{item.sl_no}</Text>
                </View>
                <View style={[s.tableCell, { width: COL.desc, borderRightWidth: 0.5 }]}>
                  <Text style={s.tableCellDesc}>{item.description.toUpperCase()}</Text>
                </View>
                <View style={[s.tableCell, { width: COL.hsn, borderRightWidth: 0.5 }]}>
                  <Text style={{ textAlign: 'center' }}>{val(item.hsn_sac)}</Text>
                </View>
                <View style={[s.tableCell, { width: COL.qty, borderRightWidth: 0.5 }]}>
                  <Text style={{ textAlign: 'center' }}>{item.quantity} {item.unit}</Text>
                </View>
                <View style={[s.tableCell, { width: COL.rate, borderRightWidth: 0.5 }]}>
                  <Text style={{ textAlign: 'right' }}>{formatPDFAmount(item.rate)}</Text>
                </View>
                <View style={[s.tableCell, { width: COL.per, borderRightWidth: 0.5 }]}>
                  <Text style={{ textAlign: 'center' }}>{item.unit}</Text>
                </View>
                <View style={[s.tableCell, { width: COL.amt, borderRightWidth: 0 }]}>
                  <Text style={{ textAlign: 'right' }}>{formatPDFAmount(item.taxable_amount)}</Text>
                </View>
              </View>
            ))}

            {/* Filler rows */}
            {Array.from({ length: fillerCount }).map((_, i) => (
              <View key={`filler-${i}`} style={[s.tableRow, { minHeight: 16 }]}>
                <View style={[s.tableCell, { width: COL.sl, borderRightWidth: 0.5 }]}><Text> </Text></View>
                <View style={[s.tableCell, { width: COL.desc, borderRightWidth: 0.5 }]}><Text> </Text></View>
                <View style={[s.tableCell, { width: COL.hsn, borderRightWidth: 0.5 }]}><Text> </Text></View>
                <View style={[s.tableCell, { width: COL.qty, borderRightWidth: 0.5 }]}><Text> </Text></View>
                <View style={[s.tableCell, { width: COL.rate, borderRightWidth: 0.5 }]}><Text> </Text></View>
                <View style={[s.tableCell, { width: COL.per, borderRightWidth: 0.5 }]}><Text> </Text></View>
                <View style={[s.tableCell, { width: COL.amt, borderRightWidth: 0 }]}><Text> </Text></View>
              </View>
            ))}

            {/* Discount + Taxable rows — only when discount applied */}
            {totals.total_discount > 0 && (
              <>
                <View style={s.taxRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.taxLabel}>Discount</Text>
                  </View>
                  <View style={{ width: COL.amt }}>
                    <Text style={[s.taxAmt, { color: '#C13535' }]}>−{formatPDFAmount(totals.total_discount)}</Text>
                  </View>
                </View>
                <View style={s.taxRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.taxLabel}>Taxable Amount</Text>
                  </View>
                  <View style={{ width: COL.amt }}>
                    <Text style={s.taxAmt}>{formatPDFAmount(totals.taxable_amount)}</Text>
                  </View>
                </View>
              </>
            )}

            {/* Tax rows */}
            {isIntrastate ? (
              <>
                <View style={s.taxRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.taxLabel}>OUTPUT CGST</Text>
                  </View>
                  <View style={{ width: COL.amt }}>
                    <Text style={s.taxAmt}>{formatPDFAmount(totals.cgst_amount)}</Text>
                  </View>
                </View>
                <View style={s.taxRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.taxLabel}>OUTPUT SGST</Text>
                  </View>
                  <View style={{ width: COL.amt }}>
                    <Text style={s.taxAmt}>{formatPDFAmount(totals.sgst_amount)}</Text>
                  </View>
                </View>
              </>
            ) : (
              <View style={s.taxRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.taxLabel}>OUTPUT IGST</Text>
                </View>
                <View style={{ width: COL.amt }}>
                  <Text style={s.taxAmt}>{formatPDFAmount(totals.igst_amount)}</Text>
                </View>
              </View>
            )}

            {/* Total row — PHASE 5: shows total item count */}
            <View style={s.totalRow}>
              <View style={{ width: '58%' }}>
                <Text style={s.totalLabel}>Total   {totalQty} {firstUnit}{totals.total_items > 0 ? `  (${totals.total_items} item${totals.total_items !== 1 ? 's' : ''})` : ''}</Text>
              </View>
              <View style={{ width: '19%' }}>
                <Text style={s.totalLabel}> </Text>
              </View>
              <View style={{ width: COL.amt }}>
                <Text style={s.totalAmt}>Rs. {formatPDFAmount(totals.grand_total)}</Text>
              </View>
            </View>
          </View>

          {/* SECTION 6 — Amount in words */}
          <View style={s.wordsRow}>
            <View>
              <Text style={s.wordsLabel}>Amount Chargeable (in words)</Text>
              <Text style={s.wordsBold}>{totals.amount_in_words}</Text>
            </View>
            <Text style={s.eoe}>E. &amp; O.E</Text>
          </View>

          {/* SECTION 7 — PHASE 4: Rate-wise GST Summary (replaces single-rate HSN table) */}
          <View style={{ borderBottomWidth: 1, borderColor: '#000' }}>
            {isIntrastate ? (
              <>
                <View style={s.hsnHeader}>
                  {[
                    { label: 'GST Rate', w: '15%' }, { label: 'Taxable Value', w: '16%' },
                    { label: 'CGST Rate', w: '8%' }, { label: 'CGST Amt', w: '13%' },
                    { label: 'SGST Rate', w: '8%' }, { label: 'SGST Amt', w: '13%' },
                    { label: 'Total Tax Amt', w: '15%' },
                  ].map((c, i, arr) => (
                    <View key={i} style={[s.hsnHeaderCell, { width: c.w, borderRightWidth: i < arr.length - 1 ? 0.5 : 0 }]}>
                      <Text style={{ textAlign: i === 0 ? 'left' : 'right' }}>{c.label}</Text>
                    </View>
                  ))}
                </View>
                {rateWise.map((rw, i) => (
                  <View key={i} style={s.hsnRow}>
                    <View style={[s.hsnCell, { width: '15%', borderRightWidth: 0.5 }]}><Text>{rw.rate === 0 ? 'Exempt' : `${rw.rate}%`}</Text></View>
                    <View style={[s.hsnCell, { width: '16%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(rw.taxable)}</Text></View>
                    <View style={[s.hsnCell, { width: '8%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'center' }}>{rw.rate > 0 ? `${(rw.rate / 2).toFixed(2)}%` : '—'}</Text></View>
                    <View style={[s.hsnCell, { width: '13%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(rw.cgst)}</Text></View>
                    <View style={[s.hsnCell, { width: '8%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'center' }}>{rw.rate > 0 ? `${(rw.rate / 2).toFixed(2)}%` : '—'}</Text></View>
                    <View style={[s.hsnCell, { width: '13%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(rw.sgst)}</Text></View>
                    <View style={[s.hsnCell, { width: '15%', borderRightWidth: 0 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(rw.cgst + rw.sgst)}</Text></View>
                  </View>
                ))}
                <View style={s.hsnTotalRow}>
                  <View style={[s.hsnTotalCell, { width: '15%', borderRightWidth: 0.5 }]}><Text>Total</Text></View>
                  <View style={[s.hsnTotalCell, { width: '16%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(totals.taxable_amount)}</Text></View>
                  <View style={[s.hsnTotalCell, { width: '8%', borderRightWidth: 0.5 }]}><Text> </Text></View>
                  <View style={[s.hsnTotalCell, { width: '13%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(totals.cgst_amount)}</Text></View>
                  <View style={[s.hsnTotalCell, { width: '8%', borderRightWidth: 0.5 }]}><Text> </Text></View>
                  <View style={[s.hsnTotalCell, { width: '13%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(totals.sgst_amount)}</Text></View>
                  <View style={[s.hsnTotalCell, { width: '15%', borderRightWidth: 0 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(totals.total_tax)}</Text></View>
                </View>
              </>
            ) : (
              <>
                <View style={s.hsnHeader}>
                  {[
                    { label: 'GST Rate', w: '20%' }, { label: 'Taxable Value', w: '20%' },
                    { label: 'IGST Rate', w: '12%' }, { label: 'IGST Amount', w: '15%' },
                    { label: 'Total Tax Amt', w: '13%' },
                  ].map((c, i, arr) => (
                    <View key={i} style={[s.hsnHeaderCell, { width: c.w, borderRightWidth: i < arr.length - 1 ? 0.5 : 0 }]}>
                      <Text style={{ textAlign: i === 0 ? 'left' : 'right' }}>{c.label}</Text>
                    </View>
                  ))}
                </View>
                {rateWise.map((rw, i) => (
                  <View key={i} style={s.hsnRow}>
                    <View style={[s.hsnCell, { width: '20%', borderRightWidth: 0.5 }]}><Text>{rw.rate === 0 ? 'Exempt' : `${rw.rate}%`}</Text></View>
                    <View style={[s.hsnCell, { width: '20%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(rw.taxable)}</Text></View>
                    <View style={[s.hsnCell, { width: '12%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'center' }}>{rw.rate > 0 ? `${rw.rate.toFixed(2)}%` : '—'}</Text></View>
                    <View style={[s.hsnCell, { width: '15%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(rw.igst)}</Text></View>
                    <View style={[s.hsnCell, { width: '13%', borderRightWidth: 0 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(rw.igst)}</Text></View>
                  </View>
                ))}
                <View style={s.hsnTotalRow}>
                  <View style={[s.hsnTotalCell, { width: '20%', borderRightWidth: 0.5 }]}><Text>Total</Text></View>
                  <View style={[s.hsnTotalCell, { width: '20%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(totals.taxable_amount)}</Text></View>
                  <View style={[s.hsnTotalCell, { width: '12%', borderRightWidth: 0.5 }]}><Text> </Text></View>
                  <View style={[s.hsnTotalCell, { width: '15%', borderRightWidth: 0.5 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(totals.igst_amount)}</Text></View>
                  <View style={[s.hsnTotalCell, { width: '13%', borderRightWidth: 0 }]}><Text style={{ textAlign: 'right' }}>{formatPDFAmount(totals.total_tax)}</Text></View>
                </View>
              </>
            )}
          </View>

          {/* SECTION 8 — Tax in words + PAN */}
          <View style={[s.taxWordsRow, { borderBottomWidth: 1, borderColor: '#000' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: 7, color: '#666' }}>Tax Amount (in words) : </Text>
              <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 7.5 }}>{totals.tax_in_words}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: 7, color: '#666' }}>Company&apos;s PAN : </Text>
              <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 7.5 }}>{val(company.pan)}</Text>
            </View>
          </View>

          {/* SECTION 9 — Declaration + Bank */}
          <View style={s.declBankRow}>
            <View style={s.declBlock}>
              <Text style={s.declTitle}>Declaration</Text>
              <Text style={s.declText}>
                {company.invoice_declaration || DEFAULT_DECLARATION}
              </Text>
            </View>
            <View style={s.bankBlock}>
              <Text style={s.bankTitle}>Company&apos;s Bank Details</Text>
              {company.bank_name ? (
                <View style={s.bankRow}>
                  <Text style={s.bankLabel}>Bank Name</Text>
                  <Text style={s.bankValue}>: {company.bank_name}</Text>
                </View>
              ) : null}
              {company.bank_account ? (
                <View style={s.bankRow}>
                  <Text style={s.bankLabel}>A/c No.</Text>
                  <Text style={s.bankValue}>: {company.bank_account}</Text>
                </View>
              ) : null}
              {(company.bank_branch || company.bank_ifsc) ? (
                <View style={s.bankRow}>
                  <Text style={s.bankLabel}>Branch &amp; IFS Code</Text>
                  <Text style={s.bankValue}>: {[company.bank_branch, company.bank_ifsc].filter(Boolean).join(' & ')}</Text>
                </View>
              ) : null}
              {!company.bank_name && !company.bank_account && !company.bank_ifsc && (
                <Text style={{ fontSize: 7, color: '#999', fontStyle: 'italic', marginTop: 4 }}>
                  Add bank details in Company Settings
                </Text>
              )}
            </View>
          </View>

          {/* SECTION 10 — Signature footer */}
          <View style={s.sigRow}>
            <Text style={s.sigLeft}>Customer&apos;s Seal and Signature</Text>
            <View style={s.sigRight}>
              <Text style={s.sigFor}>for {company.name}</Text>
              <Text style={s.sigAuth}>Authorised Signatory</Text>
            </View>
          </View>

        </View>{/* end outerBorder */}

        {/* SECTION 11 — Bottom note */}
        <View style={s.bottomNote}>
          {company.invoice_jurisdiction && (
            <Text style={s.jurisdictionText}>{company.invoice_jurisdiction}</Text>
          )}
          <Text style={s.bottomText}>This is a Computer Generated Invoice</Text>
        </View>

      </Page>
    </Document>
  );
}
