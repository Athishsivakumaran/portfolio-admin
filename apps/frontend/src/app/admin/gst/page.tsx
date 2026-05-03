'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/client/api';
import { SANS, thBase, thRight, tdBase, tdMono } from '@/lib/fonts';

// ─── Types ─────────────────────────────────────────────────────────────────
type FilingStatus = 'Filed' | 'Pending' | 'Overdue' | 'Not due';

interface GSTRow {
  companyId:    string;
  companyName:  string;
  gstin:        string;
  outputTax:    number;
  itc:          number;
  netPayable:   number;
  gstr1Status:  FilingStatus;
  gstr3bStatus: FilingStatus;
  filingId:     string | null;
}

// ─── Helpers ───────────────────────────────────────────────────────────────
function fmtINR(n: number) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n);
}

function monthLabel(ym: string) {
  const [y, m] = ym.split('-');
  return new Date(+y, +m - 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
}

function gstr1Deadline(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m, 11); // 11th of next month
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function gstr3bDeadline(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m, 20); // 20th of next month
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const STATUS_STYLE: Record<FilingStatus, { color: string; bg: string }> = {
  Filed:   { color: '#1A6B4A', bg: '#EAF4EF' },
  Pending: { color: '#A8560A', bg: '#FFF8EC' },
  Overdue: { color: '#C13535', bg: '#FDF0EF' },
  'Not due': { color: '#6A6870', bg: '#F5F4F1' },
};

const ALL_STATUSES: FilingStatus[] = ['Pending', 'Filed', 'Overdue', 'Not due'];

// ─── Status Badge (clickable dropdown) ────────────────────────────────────
function StatusBadge({ status, onChange }: { status: FilingStatus; onChange: (s: FilingStatus) => void }) {
  const [open, setOpen] = useState(false);
  const { color, bg }   = STATUS_STYLE[status];

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          fontFamily: SANS, fontSize: 11, fontWeight: 700, cursor: 'pointer',
          padding: '3px 10px', borderRadius: 12, border: 'none',
          backgroundColor: bg, color, transition: 'opacity 0.12s',
        }}
        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = '0.8'; }}
        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = '1'; }}
      >
        {status}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
          <div style={{ position: 'absolute', top: '110%', left: 0, zIndex: 50, background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.1)', minWidth: 110, overflow: 'hidden' }}>
            {ALL_STATUSES.map(s => (
              <button
                key={s}
                onClick={() => { onChange(s); setOpen(false); }}
                style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  fontFamily: SANS, fontSize: 12, fontWeight: 500,
                  padding: '8px 12px', border: 'none', cursor: 'pointer',
                  backgroundColor: s === status ? STATUS_STYLE[s].bg : '#FFF',
                  color: STATUS_STYLE[s].color,
                }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = STATUS_STYLE[s].bg; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = s === status ? STATUS_STYLE[s].bg : '#FFF'; }}
              >
                {s}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────
export default function GSTOverviewPage() {
  const router = useRouter();

  // Default to current month
  const today      = new Date();
  const defaultYM  = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const [period, setPeriod] = useState(defaultYM);

  const [rows,    setRows]    = useState<GSTRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const data = await apiClient.get<GSTRow[]>('/api/v1/admin/gst', { period });
        if (!cancelled) {
          setRows(data ?? []);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [period]);

  const updateStatus = async (row: GSTRow, field: 'gstr1_status' | 'gstr3b_status', value: FilingStatus) => {
    const filing = await apiClient.patch<{ id: string }>('/api/v1/admin/gst/status', {
      companyId: row.companyId,
      period,
      field,
      value,
    });
    setRows(prev => prev.map(r => r.companyId === row.companyId
      ? {
          ...r,
          [field === 'gstr1_status' ? 'gstr1Status' : 'gstr3bStatus']: value,
          filingId: filing.id ?? r.filingId,
        }
      : r
    ));
  };

  const overdueCos = rows.filter(r => r.gstr1Status === 'Overdue' || r.gstr3bStatus === 'Overdue');

  return (
    <>
      {/* Header */}
      <div style={{ padding: '20px 24px 14px', borderBottom: '1px solid #E2DFD8', backgroundColor: '#FFF' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontFamily: SANS, fontSize: 18, fontWeight: 700, color: '#18171A', margin: 0, letterSpacing: '-0.3px' }}>
              GST Overview
            </h1>
            <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', margin: '2px 0 0' }}>
              Filing status across all clients
            </p>
          </div>

          {/* Month picker */}
          <input
            type="month"
            value={period}
            onChange={e => setPeriod(e.target.value)}
            style={{
              fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '7px 12px',
              border: '1px solid #E2DFD8', borderRadius: 8, outline: 'none',
              backgroundColor: '#F5F4F1', color: '#18171A', cursor: 'pointer',
            }}
          />
        </div>

        {/* GSTR Deadline Banner */}
        <div style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', gap: 16, padding: '8px 16px', backgroundColor: '#FFF8EC', border: '1px solid #F6D860', borderRadius: 8 }}>
          <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>
            GSTR-1 due:{' '}
            <strong style={{ color: '#A8560A' }}>{gstr1Deadline(period)}</strong>
          </span>
          <span style={{ color: '#E2DFD8' }}>·</span>
          <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>
            GSTR-3B due:{' '}
            <strong style={{ color: '#A8560A' }}>{gstr3bDeadline(period)}</strong>
          </span>
        </div>
      </div>

      <div className="px-6 py-5" style={{ maxWidth: 1300 }}>
        {/* Overdue alert */}
        {overdueCos.length > 0 && (
          <div style={{ marginBottom: 14, padding: '10px 14px', backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, fontFamily: SANS, fontSize: 12.5, color: '#C13535' }}>
            ⚠ {overdueCos.length} {overdueCos.length === 1 ? 'client has' : 'clients have'} overdue filings — {overdueCos.map(r => r.companyName).join(', ')}
          </div>
        )}

        <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
          {/* Table title */}
          <div style={{ padding: '14px 20px 10px', borderBottom: '1px solid #F5F4F1' }}>
            <p style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, color: '#18171A', margin: 0 }}>
              GST filing status — {monthLabel(period)}
            </p>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>
                Loading…
              </div>
            ) : (
              <table style={{ width: '100%', minWidth: 860, borderCollapse: 'collapse', fontFamily: SANS }}>
                <thead>
                  <tr>
                    <th style={thBase}>Company</th>
                    <th style={thBase}>GSTIN</th>
                    <th style={thRight}>Output Tax</th>
                    <th style={thRight}>ITC</th>
                    <th style={thRight}>Net Payable</th>
                    <th style={thBase}>GSTR-1</th>
                    <th style={thBase}>GSTR-3B</th>
                    <th style={thBase}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => {
                    const isLast = idx === rows.length - 1;
                    const border = isLast ? 'none' : '1px solid #E2DFD8';
                    return (
                      <tr
                        key={row.companyId}
                        style={{ transition: 'background 0.1s' }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                      >
                        <td style={{ ...tdBase, borderBottom: border, fontWeight: 600 }}>{row.companyName}</td>
                        <td style={{ ...tdMono, borderBottom: border, color: '#6A6870' }}>{row.gstin}</td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 600, color: '#1A6B4A' }}>
                          ₹{fmtINR(row.outputTax)}
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', color: '#1B4F82' }}>
                          ₹{fmtINR(row.itc)}
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 700, color: '#C13535' }}>
                          ₹{fmtINR(row.netPayable)}
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <StatusBadge
                            status={row.gstr1Status}
                            onChange={s => updateStatus(row, 'gstr1_status', s)}
                          />
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <StatusBadge
                            status={row.gstr3bStatus}
                            onChange={s => updateStatus(row, 'gstr3b_status', s)}
                          />
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              onClick={() => router.push(`/admin/${row.companyId}`)}
                              style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '4px 10px', borderRadius: 5, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', transition: 'all 0.12s', whiteSpace: 'nowrap' }}
                              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#1B4F82'; (e.currentTarget as HTMLElement).style.color = '#FFF'; (e.currentTarget as HTMLElement).style.borderColor = '#1B4F82'; }}
                              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F5F4F1'; (e.currentTarget as HTMLElement).style.color = '#18171A'; (e.currentTarget as HTMLElement).style.borderColor = '#E2DFD8'; }}
                            >
                              View Return
                            </button>
                            {(row.gstr1Status === 'Overdue' || row.gstr3bStatus === 'Overdue') && (
                              <button
                                onClick={() => {
                                  const subject = encodeURIComponent(`GST Filing Reminder — ${row.companyName}`);
                                  const body = encodeURIComponent(`Dear ${row.companyName},\n\nThis is a reminder that your GST filing for the period ${period} is overdue.\n\nPlease file at the earliest to avoid penalties.\n\nRegards`);
                                  window.open(`mailto:?subject=${subject}&body=${body}`);
                                }}
                                style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '4px 10px', borderRadius: 5, border: 'none', backgroundColor: '#FDF0EF', color: '#C13535', whiteSpace: 'nowrap' }}
                              >
                                Send Reminder
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {!loading && rows.length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ padding: '48px 24px', textAlign: 'center' }}>
                        <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#6A6870', margin: 0 }}>No GST-registered clients</p>
                        <p style={{ fontFamily: SANS, fontSize: 13, color: '#A09EA8', margin: '4px 0 0' }}>Clients need a GSTIN to appear here</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
