'use client';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';

export interface StatementPDFData {
  variant: 'customer' | 'vendor';
  title: string;                              // e.g. 'STATEMENT OF ACCOUNT' or 'VENDOR STATEMENT'
  company: {
    name: string;
    gstin?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
  };
  party: {
    name: string;
    gstin?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
  };
  periodLabel: string;
  generatedOn: string;                        // formatted date
  summary: { label: string; value: number; tone: 'default' | 'green' | 'amber' | 'blue' }[];
  aging?: { label: string; value: number }[]; // optional — if outstanding > 0
  rows: {
    date: string;
    ref: string;
    description: string;
    debit: number;
    credit: number;
    balance: number;
  }[];
  totals: { debit: number; credit: number; closing: number };
}

const colors = {
  text: '#1A1D23',
  muted: '#6B7280',
  faint: '#9CA3AF',
  border: '#E5E7EB',
  rowAlt: '#F9FAFB',
  green: '#1A6B4A',
  amber: '#A8560A',
  blue: '#1B4F82',
};

const s = StyleSheet.create({
  page:        { paddingTop: 32, paddingBottom: 36, paddingHorizontal: 32, fontFamily: 'Helvetica', fontSize: 9, color: colors.text },
  headerRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, paddingBottom: 12, borderBottom: `1pt solid ${colors.border}` },
  partyBlock:  { flexGrow: 1, paddingRight: 16, maxWidth: '60%' },
  rightBlock:  { textAlign: 'right' as const, maxWidth: '38%' },
  titleSmall:  { fontSize: 8, fontWeight: 700, color: colors.faint, letterSpacing: 0.5 },
  partyName:   { fontSize: 16, fontWeight: 700, color: colors.text, marginTop: 4 },
  monoText:    { fontFamily: 'Courier', fontSize: 8, color: colors.muted, marginTop: 2 },
  smallText:   { fontSize: 8.5, color: colors.muted, marginTop: 3 },
  companyName: { fontSize: 11, fontWeight: 700, color: colors.text },
  metaRow:     { flexDirection: 'row', marginBottom: 4 },
  metaLabel:   { fontSize: 8.5, fontWeight: 700, color: colors.muted, width: 70 },
  metaValue:   { fontSize: 8.5, color: colors.text },

  summaryRow:  { flexDirection: 'row', gap: 8, marginBottom: 10 },
  summaryCard: { flex: 1, padding: 8, backgroundColor: colors.rowAlt, borderRadius: 6 },
  summaryLabel:{ fontSize: 7.5, fontWeight: 700, color: colors.muted, textTransform: 'uppercase' as const, letterSpacing: 0.4 },
  summaryValue:{ fontSize: 12, fontWeight: 700, marginTop: 2 },

  agingBlock:  { padding: 8, backgroundColor: colors.rowAlt, borderRadius: 6, marginBottom: 12 },
  agingHeader: { fontSize: 7.5, fontWeight: 700, color: colors.muted, textTransform: 'uppercase' as const, marginBottom: 6, letterSpacing: 0.4 },
  agingRow:    { flexDirection: 'row', gap: 6 },
  agingCol:    { flex: 1 },
  agingLabel:  { fontSize: 7.5, color: colors.faint },
  agingValue:  { fontSize: 9, fontWeight: 700, marginTop: 2 },

  table:       { borderTop: `1pt solid ${colors.border}`, borderLeft: `1pt solid ${colors.border}`, borderRight: `1pt solid ${colors.border}`, borderRadius: 4 },
  tableHeader: { flexDirection: 'row', backgroundColor: '#F3F4F6', borderBottom: `1pt solid ${colors.border}`, paddingVertical: 6 },
  tableRow:    { flexDirection: 'row', borderBottom: `1pt solid ${colors.border}`, paddingVertical: 5, minHeight: 18 },
  tableTotalRow:{ flexDirection: 'row', borderBottom: `1pt solid ${colors.border}`, borderTop: `1.5pt solid ${colors.text}`, paddingVertical: 7, backgroundColor: colors.rowAlt },
  thCell:      { fontSize: 8, fontWeight: 700, color: colors.text, paddingHorizontal: 6 },
  tdCell:      { fontSize: 8.5, color: colors.text, paddingHorizontal: 6 },
  tdMono:      { fontFamily: 'Courier', fontSize: 8, color: colors.muted, paddingHorizontal: 6 },

  // Column widths (relative)
  cDate:       { width: '11%' },
  cRef:        { width: '14%' },
  cDesc:       { width: '37%' },
  cAmount:     { width: '12.66%', textAlign: 'right' as const },

  footer:      { position: 'absolute', bottom: 18, left: 32, right: 32, textAlign: 'center' as const, fontSize: 7.5, color: colors.faint, borderTop: `1pt solid ${colors.border}`, paddingTop: 6 },
});

// Default PDF Helvetica doesn't include U+20B9 (₹) — use "Rs." for cross-font safety
const fmtINR = (n: number) => 'Rs. ' + Math.round(n).toLocaleString('en-IN');
const toneColor = (tone: 'default' | 'green' | 'amber' | 'blue') =>
  tone === 'green' ? colors.green : tone === 'amber' ? colors.amber : tone === 'blue' ? colors.blue : colors.text;

export function StatementPDF({ data }: { data: StatementPDFData }) {
  // Use the address field as-is (it may already contain newlines and city/state).
  // Only fall back to "City, State" when the address field is empty.
  const partyAddress = (data.party.address && data.party.address.trim())
    || [data.party.city, data.party.state].filter(Boolean).join(', ');
  const companyAddressLine = (data.company.address && data.company.address.trim().replace(/\n/g, ', '))
    || [data.company.city, data.company.state].filter(Boolean).join(', ');

  return (
    <Document>
      <Page size="A4" style={s.page}>
        {/* Header */}
        <View style={s.headerRow}>
          <View style={s.partyBlock}>
            <Text style={s.titleSmall}>ACCOUNT STATEMENT</Text>
            <Text style={s.partyName}>{data.party.name}</Text>
            {data.party.gstin && <Text style={s.monoText}>GSTIN: {data.party.gstin}</Text>}
            {partyAddress && <Text style={s.smallText}>{partyAddress}</Text>}
          </View>
          <View style={s.rightBlock}>
            <Text style={s.titleSmall}>{data.variant === 'customer' ? 'FROM' : 'ACCOUNT HOLDER'}</Text>
            <Text style={[s.companyName, { marginTop: 4 }]}>{data.company.name}</Text>
            {data.company.gstin && <Text style={s.monoText}>{data.company.gstin}</Text>}
            {companyAddressLine && <Text style={s.smallText}>{companyAddressLine}</Text>}
          </View>
        </View>

        {/* Period + generated meta */}
        <View style={{ marginBottom: 12 }}>
          <View style={s.metaRow}>
            <Text style={s.metaLabel}>Period</Text>
            <Text style={s.metaValue}>{data.periodLabel}</Text>
          </View>
          <View style={s.metaRow}>
            <Text style={s.metaLabel}>Generated on</Text>
            <Text style={s.metaValue}>{data.generatedOn}</Text>
          </View>
        </View>

        {/* Summary cards */}
        <View style={s.summaryRow}>
          {data.summary.map(c => (
            <View key={c.label} style={s.summaryCard}>
              <Text style={s.summaryLabel}>{c.label}</Text>
              <Text style={[s.summaryValue, { color: toneColor(c.tone) }]}>{fmtINR(c.value)}</Text>
            </View>
          ))}
        </View>

        {/* Aging */}
        {data.aging && data.aging.length > 0 && (
          <View style={s.agingBlock}>
            <Text style={s.agingHeader}>Aging on outstanding</Text>
            <View style={s.agingRow}>
              {data.aging.map(a => (
                <View key={a.label} style={s.agingCol}>
                  <Text style={s.agingLabel}>{a.label}</Text>
                  <Text style={[s.agingValue, { color: a.value > 0 ? colors.text : colors.faint }]}>
                    {a.value > 0 ? fmtINR(a.value) : '—'}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Ledger table */}
        <View style={s.table}>
          <View style={s.tableHeader} fixed>
            <Text style={[s.thCell, s.cDate]}>Date</Text>
            <Text style={[s.thCell, s.cRef]}>Reference</Text>
            <Text style={[s.thCell, s.cDesc]}>Description</Text>
            <Text style={[s.thCell, s.cAmount]}>Debit</Text>
            <Text style={[s.thCell, s.cAmount]}>Credit</Text>
            <Text style={[s.thCell, s.cAmount]}>Balance</Text>
          </View>

          {data.rows.length === 0 ? (
            <View style={[s.tableRow, { paddingVertical: 16, justifyContent: 'center' }]}>
              <Text style={[s.tdCell, { width: '100%', textAlign: 'center', color: colors.faint }]}>
                No transactions in this period.
              </Text>
            </View>
          ) : data.rows.map((r, i) => (
            <View key={i} style={[s.tableRow, i % 2 === 0 ? {} : { backgroundColor: colors.rowAlt }]} wrap={false}>
              <Text style={[s.tdCell, s.cDate]}>{r.date}</Text>
              <Text style={[s.tdMono, s.cRef]}>{r.ref}</Text>
              <Text style={[s.tdCell, s.cDesc]}>{r.description}</Text>
              <Text style={[s.tdMono, s.cAmount, { color: r.debit > 0 ? colors.text : colors.faint }]}>
                {r.debit > 0 ? fmtINR(r.debit) : '—'}
              </Text>
              <Text style={[s.tdMono, s.cAmount, { color: r.credit > 0 ? colors.green : colors.faint }]}>
                {r.credit > 0 ? fmtINR(r.credit) : '—'}
              </Text>
              <Text style={[s.tdMono, s.cAmount, { fontWeight: 700, color: colors.text }]}>
                {fmtINR(r.balance)}
              </Text>
            </View>
          ))}

          {data.rows.length > 0 && (
            <View style={s.tableTotalRow} wrap={false}>
              <Text style={[s.thCell, s.cDate]}>Total</Text>
              <Text style={[s.thCell, s.cRef]} />
              <Text style={[s.thCell, s.cDesc]} />
              <Text style={[s.thCell, s.cAmount]}>{fmtINR(data.totals.debit)}</Text>
              <Text style={[s.thCell, s.cAmount, { color: colors.green }]}>{fmtINR(data.totals.credit)}</Text>
              <Text style={[s.thCell, s.cAmount]}>{fmtINR(data.totals.closing)}</Text>
            </View>
          )}
        </View>

        {/* Footer */}
        <Text style={s.footer} fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}  ·  Generated by ProfitKeeper`} />
      </Page>
    </Document>
  );
}
