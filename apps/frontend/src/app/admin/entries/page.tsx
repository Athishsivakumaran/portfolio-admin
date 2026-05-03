'use client';
import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/client/api';
import { formatDate } from '@/lib/formatters';
import { SANS, MONO, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';

// ─── Helpers ───────────────────────────────────────────────────────────────
function fmtINR(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

type EntryType = 'Invoice' | 'Bill' | 'Receipt' | 'Payment';

interface GlobalEntry {
  id: string;
  date: string;
  businessName: string;
  companyId: string;
  type: EntryType;
  category: string;
  amount: number;
  notes?: string;
  lastEdited: string;
  raw: Record<string, unknown>;
}

const TYPE_COLORS: Record<EntryType, { bg: string; color: string }> = {
  Invoice: { bg: '#EAF4EF', color: '#1A6B4A' },
  Bill:    { bg: '#FDF0EF', color: '#C13535' },
  Receipt: { bg: '#EBF2FB', color: '#1B4F82' },
  Payment: { bg: '#F1EFE8', color: '#5F5E5A' },
};

// ─── Edit Modal ────────────────────────────────────────────────────────────
function EditModal({ entry, onClose, onSaved }: { entry: GlobalEntry; onClose: () => void; onSaved: () => void }) {
  // Invoices and Bills have GST fields — only allow notes edit to avoid data inconsistency.
  // Receipts and Payments have no GST fields — amount is safe to edit directly.
  const canEditAmount = entry.type === 'Receipt' || entry.type === 'Payment';

  const [amount, setAmount] = useState(String(entry.amount));
  const [notes,  setNotes]  = useState(entry.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  const handleSave = async () => {
    setSaving(true);
    try {
      const normalizedType = entry.type.toLowerCase();
      const parsed = canEditAmount ? parseFloat(amount) : undefined;
      if (canEditAmount && (parsed === undefined || isNaN(parsed) || parsed <= 0)) {
        setError('Enter a valid amount');
        setSaving(false);
        return;
      }
      await apiClient.patch(`/api/v1/admin/entries/${normalizedType}/${entry.id}`, {
        notes,
        amount: parsed,
      });
      onSaved();
      onClose();
    } catch {
      setError('Save failed. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}>
      <div style={{ background: '#FFF', borderRadius: 12, padding: 24, width: 400, boxShadow: '0 8px 32px rgba(0,0,0,0.12)' }}>
        <h3 style={{ fontFamily: SANS, fontSize: 16, fontWeight: 700, color: '#18171A', marginBottom: 4 }}>Edit Entry</h3>
        <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', marginBottom: 18 }}>
          {entry.businessName} · {entry.type} · {formatDate(entry.date)}
        </p>

        {error && <div style={{ marginBottom: 12, padding: '8px 12px', backgroundColor: '#FDF0EF', borderRadius: 6, color: '#C13535', fontSize: 12.5, fontFamily: SANS }}>{error}</div>}

        {canEditAmount ? (
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#6A6870', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.4px' }}>Amount (₹)</label>
            <input
              type="number"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              style={{ width: '100%', fontFamily: MONO, fontSize: 14, padding: '8px 10px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none', boxSizing: 'border-box' }}
            />
          </div>
        ) : (
          <div style={{ marginBottom: 14, padding: '8px 12px', backgroundColor: '#F5F4F1', borderRadius: 6 }}>
            <p style={{ fontFamily: SANS, fontSize: 12, color: '#6A6870', margin: 0 }}>
              Amount: <strong style={{ fontFamily: MONO }}>{fmtINR(entry.amount)}</strong>
              <span style={{ marginLeft: 8, color: '#A09EA8' }}>— edit via tenant invoice/bill form to recalculate GST</span>
            </p>
          </div>
        )}

        <div style={{ marginBottom: 20 }}>
          <label style={{ display: 'block', fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#6A6870', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.4px' }}>Notes</label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={2}
            style={{ width: '100%', fontFamily: SANS, fontSize: 13, padding: '8px 10px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none', resize: 'vertical', boxSizing: 'border-box' }}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', cursor: 'pointer' }}>
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: 'none', backgroundColor: '#1B4F82', color: '#FFF', cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────
export default function GlobalEntriesPage() {
  const [entries,    setEntries]    = useState<GlobalEntry[]>([]);
  const [companies,  setCompanies]  = useState<{ id: string; name: string }[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [editEntry,  setEditEntry]  = useState<GlobalEntry | null>(null);

  // Filters
  const [dateFrom,   setDateFrom]   = useState('');
  const [dateTo,     setDateTo]     = useState('');
  const [bizFilter,  setBizFilter]  = useState('');
  const [typeFilter, setTypeFilter] = useState<EntryType | 'All'>('All');

  const fetchData = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<{ companies: { id: string; name: string }[]; entries: GlobalEntry[] }>('/api/v1/admin/entries');
      setCompanies(data.companies ?? []);
      setEntries(data.entries ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const filtered = entries.filter(e => {
    const matchType = typeFilter === 'All' || e.type === typeFilter;
    const matchBiz  = !bizFilter  || e.companyId === bizFilter;
    const matchFrom = !dateFrom   || e.date >= dateFrom;
    const matchTo   = !dateTo     || e.date <= dateTo;
    return matchType && matchBiz && matchFrom && matchTo;
  });

  return (
    <>
      {/* Header */}
      <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid #E2DFD8', backgroundColor: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: SANS, fontSize: 18, fontWeight: 700, color: '#18171A', margin: 0, letterSpacing: '-0.3px' }}>
            All Entries
          </h1>
          <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', margin: '2px 0 0', fontWeight: 500 }}>
            {entries.length} total entries across all businesses
          </p>
        </div>
      </div>

      <div className="px-6 py-5" style={{ maxWidth: 1400 }}>
        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Date range */}
          <input
            type="date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
            style={{ fontFamily: SANS, fontSize: 12.5, padding: '6px 10px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none' }}
          />
          <span style={{ fontFamily: SANS, fontSize: 12, color: '#A09EA8' }}>to</span>
          <input
            type="date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
            style={{ fontFamily: SANS, fontSize: 12.5, padding: '6px 10px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none' }}
          />

          {/* Business dropdown */}
          <select
            value={bizFilter}
            onChange={e => setBizFilter(e.target.value)}
            style={{ fontFamily: SANS, fontSize: 12.5, padding: '6px 10px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none', backgroundColor: '#FFF', color: '#18171A' }}
          >
            <option value="">All Businesses</option>
            {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          {/* Type filter */}
          <select
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value as EntryType | 'All')}
            style={{ fontFamily: SANS, fontSize: 12.5, padding: '6px 10px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none', backgroundColor: '#FFF', color: '#18171A' }}
          >
            <option value="All">All Types</option>
            <option value="Invoice">Invoice</option>
            <option value="Bill">Bill</option>
            <option value="Receipt">Receipt</option>
            <option value="Payment">Payment</option>
          </select>

          {(dateFrom || dateTo || bizFilter || typeFilter !== 'All') && (
            <button
              onClick={() => { setDateFrom(''); setDateTo(''); setBizFilter(''); setTypeFilter('All'); }}
              style={{ fontFamily: SANS, fontSize: 12, color: '#A09EA8', background: 'none', border: 'none', cursor: 'pointer' }}
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Table */}
        <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
          <div className="overflow-x-auto">
            {loading ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>
                Loading entries…
              </div>
            ) : (
              <table style={{ width: '100%', minWidth: 900, borderCollapse: 'collapse', fontFamily: SANS }}>
                <thead>
                  <tr>
                    <th style={thBase}>Date</th>
                    <th style={thBase}>Business</th>
                    <th style={thBase}>Type</th>
                    <th style={thBase}>Party</th>
                    <th style={thRight}>Amount</th>
                    <th style={thBase}>Notes</th>
                    <th style={thBase}>Last Edited</th>
                    <th style={thBase}></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry, idx) => {
                    const isLast = idx === filtered.length - 1;
                    const border = isLast ? 'none' : '1px solid #E2DFD8';
                    const tc     = TYPE_COLORS[entry.type];
                    return (
                      <tr
                        key={`${entry.type}-${entry.id}`}
                        style={{ transition: 'background 0.1s' }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                      >
                        <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>{formatDate(entry.date)}</td>
                        <td style={{ ...tdBase, borderBottom: border, fontWeight: 500, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.businessName}
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 12, backgroundColor: tc.bg, color: tc.color, fontFamily: SANS, fontSize: 11, fontWeight: 700 }}>
                            {entry.type}
                          </span>
                        </td>
                        <td style={{ ...tdBase, borderBottom: border, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.category}
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 700, color: (entry.type === 'Invoice' || entry.type === 'Receipt') ? '#1A6B4A' : '#C13535' }}>
                          {fmtINR(entry.amount)}
                        </td>
                        <td style={{ ...tdMuted, borderBottom: border, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.notes ?? '—'}
                        </td>
                        <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap' }}>
                          {formatDate(entry.lastEdited)}
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <button
                            onClick={() => setEditEntry(entry)}
                            style={{
                              fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                              padding: '3px 10px', borderRadius: 5, border: '1px solid #E2DFD8',
                              backgroundColor: '#F5F4F1', color: '#18171A', transition: 'all 0.12s',
                            }}
                            onMouseEnter={e => {
                              (e.currentTarget as HTMLElement).style.backgroundColor = '#1B4F82';
                              (e.currentTarget as HTMLElement).style.color = '#FFF';
                              (e.currentTarget as HTMLElement).style.borderColor = '#1B4F82';
                            }}
                            onMouseLeave={e => {
                              (e.currentTarget as HTMLElement).style.backgroundColor = '#F5F4F1';
                              (e.currentTarget as HTMLElement).style.color = '#18171A';
                              (e.currentTarget as HTMLElement).style.borderColor = '#E2DFD8';
                            }}
                          >Edit</button>
                        </td>
                      </tr>
                    );
                  })}

                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ padding: '48px 24px', textAlign: 'center' }}>
                        <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#6A6870', margin: 0 }}>No entries found</p>
                        <p style={{ fontFamily: SANS, fontSize: 13, color: '#A09EA8', margin: '4px 0 0' }}>
                          {(dateFrom || dateTo || bizFilter || typeFilter !== 'All') ? 'Try adjusting your filters' : 'No entries across any business yet'}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {editEntry && (
        <EditModal
          entry={editEntry}
          onClose={() => setEditEntry(null)}
          onSaved={() => fetchData()}
        />
      )}
    </>
  );
}
