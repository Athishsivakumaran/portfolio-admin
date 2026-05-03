'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAdminStore, getHealthStatus } from '@/store/useAdminStore';
import { SANS, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';

function fmtINR(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

export default function PendingReviewPage() {
  const router = useRouter();
  const { companies, loading, fetchAllCompanies } = useAdminStore();

  useEffect(() => { fetchAllCompanies(); }, [fetchAllCompanies]);

  const pending = companies.filter(s => {
    const hs = getHealthStatus(s);
    return hs === 'watch' || hs === 'risk';
  });

  const HEALTH_MAP = {
    watch: { dot: '#d97706', label: 'Watch' },
    risk:  { dot: '#dc2626', label: 'Risk'  },
  };

  return (
    <>
      <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid #E2DFD8', backgroundColor: '#FFF' }}>
        <h1 style={{ fontFamily: SANS, fontSize: 18, fontWeight: 700, color: '#18171A', margin: 0, letterSpacing: '-0.3px' }}>
          Pending Review
        </h1>
        <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', margin: '2px 0 0' }}>
          {pending.length} {pending.length === 1 ? 'client needs' : 'clients need'} attention
        </p>
      </div>

      <div className="px-6 py-5" style={{ maxWidth: 1200 }}>
        <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
          <div className="overflow-x-auto">
            {loading ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>Loading…</div>
            ) : (
              <table style={{ width: '100%', minWidth: 700, borderCollapse: 'collapse', fontFamily: SANS }}>
                <thead>
                  <tr>
                    <th style={thBase}>Business</th>
                    <th style={thBase}>Health</th>
                    <th style={thRight}>Cashflow</th>
                    <th style={thRight}>GST Payable</th>
                    <th style={thBase}>Last Activity</th>
                    <th style={thBase}></th>
                  </tr>
                </thead>
                <tbody>
                  {pending.map((s, idx) => {
                    const hs     = getHealthStatus(s) as 'watch' | 'risk';
                    const isLast = idx === pending.length - 1;
                    const border = isLast ? 'none' : '1px solid #E2DFD8';
                    const hm     = HEALTH_MAP[hs];
                    return (
                      <tr key={s.company.id} style={{ cursor: 'pointer', transition: 'background 0.1s' }}
                        onClick={() => router.push(`/admin/${s.company.id}`)}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                      >
                        <td style={{ ...tdBase, borderBottom: border, fontWeight: 600 }}>{s.company.name}</td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: SANS, fontSize: 12.5, fontWeight: 600 }}>
                            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: hm.dot, display: 'inline-block' }} />
                            {hm.label}
                          </span>
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 700, color: s.cashflow >= 0 ? '#1A6B4A' : '#C13535' }}>
                          {fmtINR(s.cashflow)}
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', color: '#C13535' }}>
                          {fmtINR(Math.abs(s.gstPayable))}
                        </td>
                        <td style={{ ...tdMuted, borderBottom: border }}>
                          {s.lastActivity ? new Date(s.lastActivity).toLocaleDateString('en-IN') : 'Never'}
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <button
                            onClick={e => { e.stopPropagation(); router.push(`/admin/${s.company.id}`); }}
                            style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '4px 12px', borderRadius: 5, border: 'none', backgroundColor: '#FDF0EF', color: '#C13535' }}
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && pending.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: '48px 24px', textAlign: 'center' }}>
                        <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#1A6B4A', margin: 0 }}>All clients are healthy</p>
                        <p style={{ fontFamily: SANS, fontSize: 13, color: '#A09EA8', margin: '4px 0 0' }}>No businesses need review right now</p>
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
