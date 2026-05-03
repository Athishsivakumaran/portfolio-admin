'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, BellRing, Plus, Search, X } from 'lucide-react';
import {
  useAdminStore,
  getActivityQuality,
  getHealthStatus,
  formatTimeAgo,
} from '@/store/useAdminStore';
import { apiClient } from '@/lib/client/api';
import { SANS, MONO, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';
import type { BusinessUserSummary } from '@/types';

function fmtINR(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

const ACTIVITY_MAP = {
  active:   { dot: '#16a34a', label: 'Active'   },
  low:      { dot: '#d97706', label: 'Low'      },
  inactive: { dot: '#dc2626', label: 'Inactive' },
};

const HEALTH_MAP = {
  healthy: { dot: '#16a34a', label: 'Healthy' },
  watch:   { dot: '#d97706', label: 'Watch'   },
  risk:    { dot: '#dc2626', label: 'Risk'    },
};

function DotBadge({ dot, label }: { dot: string; label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: SANS, fontSize: 12.5, fontWeight: 600 }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: dot, flexShrink: 0, display: 'inline-block' }} />
      {label}
    </span>
  );
}

// ─── Field helper ──────────────────────────────────────────────────────────
function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#6A6870', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
        {label}{required && <span style={{ color: '#C13535', marginLeft: 2 }}>*</span>}
      </label>
      {children}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', fontFamily: SANS, fontSize: 13, padding: '8px 10px',
  border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none',
  backgroundColor: '#FFF', color: '#18171A', boxSizing: 'border-box',
};

// ─── Add Business Modal ────────────────────────────────────────────────────
function AddBusinessModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({
    name: '', owner_name: '', business_type: '', gstin: '',
    state: 'Maharashtra', phone: '', email: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');
  const [created, setCreated] = useState<{
    company: { id: string; name: string };
    businessUser: BusinessUserSummary | null;
    invitationSent: boolean;
  } | null>(null);

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim()) { setError('Business name is required'); return; }
    if (!form.state.trim()) { setError('State is required'); return; }

    setSaving(true);
    setError('');
    try {
      const data = await apiClient.post<{
        company: { id: string; name: string };
        businessUser: BusinessUserSummary | null;
        invitationSent: boolean;
      }>('/api/v1/admin/companies', {
        name:          form.name.trim(),
        owner_name:    form.owner_name.trim()    || null,
        business_type: form.business_type.trim() || null,
        gstin:         form.gstin.trim()         || null,
        state:         form.state.trim(),
        phone:         form.phone.trim()         || null,
        email:         form.email.trim()         || null,
      });
      setSaving(false);
      setCreated(data);
      onSaved();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Save failed');
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}>
      <div style={{ background: '#FFF', borderRadius: 12, width: '100%', maxWidth: 480, boxShadow: '0 8px 32px rgba(0,0,0,0.14)', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 22px 14px', borderBottom: '1px solid #E2DFD8' }}>
          <h3 style={{ fontFamily: SANS, fontSize: 16, fontWeight: 700, color: '#18171A', margin: 0 }}>{created ? 'Business Created — Next Steps' : 'Add Business'}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#A09EA8', display: 'flex' }}>
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>
          {error && (
            <div style={{ padding: '8px 12px', backgroundColor: '#FDF0EF', borderRadius: 6, color: '#C13535', fontSize: 12.5, fontFamily: SANS }}>
              {error}
            </div>
          )}

          {created ? (
            <>
              <div style={{ padding: '10px 14px', backgroundColor: '#EAF4EF', border: '1px solid #b2d8c5', borderRadius: 8, fontFamily: SANS, fontSize: 12.5, color: '#1A6B4A' }}>
                ✓ <strong>{created.company.name}</strong> is ready for onboarding.
              </div>

              <div style={{ padding: '14px 16px', backgroundColor: '#FAFAF8', border: '1px solid #E2DFD8', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 700, color: '#6A6870', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Owner Access
                  </span>
                  <span style={{
                    fontFamily: SANS,
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: created.businessUser ? (created.invitationSent ? '#1A6B4A' : '#1B4F82') : '#A8560A',
                  }}>
                    {created.businessUser
                      ? created.invitationSent
                        ? 'Invitation sent'
                        : 'Existing user linked'
                      : 'No owner invited yet'}
                  </span>
                </div>
                {created.businessUser ? (
                  <>
                    <p style={{ margin: 0, fontFamily: SANS, fontSize: 13, color: '#18171A' }}>
                      <strong>{created.businessUser.full_name || 'Owner user'}</strong> will have the <code style={{ fontFamily: MONO, fontSize: 11.5 }}>owner</code> role for this business.
                    </p>
                    <p style={{ margin: 0, fontFamily: MONO, fontSize: 12, color: '#6A6870' }}>
                      {created.businessUser.email}
                    </p>
                    <p style={{ margin: 0, fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>
                      {created.invitationSent
                        ? 'The invite email has been issued through Supabase Auth. Once they sign in, their account becomes active automatically.'
                        : 'This email already existed in Supabase Auth, so the user was linked to the business immediately.'}
                    </p>
                  </>
                ) : (
                  <p style={{ margin: 0, fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>
                    No owner email was provided. You can open the business and invite users from the new Team Members section.
                  </p>
                )}
              </div>

              <div style={{ padding: '12px 14px', borderRadius: 8, backgroundColor: '#EBF2FB', border: '1px solid #C7D9EE' }}>
                <p style={{ fontFamily: SANS, fontSize: 12.5, fontWeight: 700, color: '#1B4F82', margin: '0 0 6px' }}>
                  Role defaults in this business
                </p>
                <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#35506B', margin: '0 0 4px' }}>
                  `owner`: full company access, settings, and accounting operations
                </p>
                <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#35506B', margin: '0 0 4px' }}>
                  `accountant`: operational write access for accounting workflows
                </p>
                <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#35506B', margin: 0 }}>
                  `viewer`: read-only access across the business
                </p>
              </div>

              <p style={{ fontFamily: SANS, fontSize: 11.5, color: '#6B7280' }}>
                Businesses, users, and roles are now provisioned from the app. No manual SQL step is required for the normal onboarding flow.
              </p>
            </>
          ) : (
            <>
          <Field label="Business Name" required>
            <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Acme Pvt Ltd" style={inputStyle} />
          </Field>

          <div className="pk-modal-grid-2">
            <Field label="Owner Name">
              <input value={form.owner_name} onChange={e => set('owner_name', e.target.value)} placeholder="Rajesh Kumar" style={inputStyle} />
            </Field>
            <Field label="Business Type">
              <input value={form.business_type} onChange={e => set('business_type', e.target.value)} placeholder="Retail / SaaS / …" style={inputStyle} />
            </Field>
          </div>

          <div className="pk-modal-grid-2">
            <Field label="GST Number">
              <input value={form.gstin} onChange={e => set('gstin', e.target.value.toUpperCase())} placeholder="27AABCU9603R1ZX" style={{ ...inputStyle, fontFamily: MONO, fontSize: 12.5 }} />
            </Field>
            <Field label="State" required>
              <input value={form.state} onChange={e => set('state', e.target.value)} placeholder="Maharashtra" style={inputStyle} />
            </Field>
          </div>

          <div className="pk-modal-grid-2">
            <Field label="Phone">
              <input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="+91 98765 43210" style={inputStyle} />
            </Field>
            <Field label="Email">
              <input value={form.email} onChange={e => set('email', e.target.value)} placeholder="contact@business.com" style={inputStyle} />
            </Field>
          </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '14px 22px', borderTop: '1px solid #E2DFD8', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          {created ? (
            <>
              <button onClick={onClose} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', cursor: 'pointer' }}>
                Close
              </button>
              <button
                onClick={() => {
                  router.push(`/admin/${created.company.id}`);
                  onClose();
                }}
                style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: 'none', backgroundColor: '#1B4F82', color: '#FFF', cursor: 'pointer' }}
              >
                Open Business
              </button>
            </>
          ) : (
            <>
              <button onClick={onClose} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', cursor: 'pointer' }}>
                Cancel
              </button>
              <button onClick={handleSave} disabled={saving} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: 'none', backgroundColor: '#1B4F82', color: '#FFF', cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Saving…' : 'Add Business'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────
export default function AdminPage() {
  const router = useRouter();
  const { companies, loading, fetchAllCompanies } = useAdminStore();
  const [search, setSearch]       = useState('');
  const [showAdd, setShowAdd]     = useState(false);
  const [openAccessRequests, setOpenAccessRequests] = useState(0);

  useEffect(() => {
    fetchAllCompanies();
    apiClient
      .get<{ openCount: number }>('/api/v1/admin/access-requests')
      .then((response) => setOpenAccessRequests(response.openCount ?? 0))
      .catch(() => {});
  }, [fetchAllCompanies]);

  const filtered = companies.filter(s =>
    !search || s.company.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      {/* Page Header */}
      <div className="pk-page-header" style={{ backgroundColor: '#FFF', borderBottom: '1px solid #E2DFD8' }}>
        <div>
          <h1 style={{ fontFamily: SANS, fontSize: 18, fontWeight: 700, color: '#18171A', margin: 0, letterSpacing: '-0.3px' }}>
            All Businesses
          </h1>
          <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', margin: '2px 0 0', fontWeight: 500 }}>
            {companies.length} {companies.length === 1 ? 'business' : 'businesses'} registered
          </p>
        </div>
        <div className="pk-page-header-actions">
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#A09EA8', pointerEvents: 'none' }} />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search business…"
              className="pk-search-input"
              style={{ fontFamily: SANS, fontSize: 13, padding: '7px 12px 7px 30px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none', backgroundColor: '#F5F4F1', color: '#18171A' }}
            />
          </div>
          <button
            onClick={() => setShowAdd(true)}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: '7px 14px', borderRadius: 6, border: 'none', backgroundColor: '#1B4F82', color: '#FFF', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={13} />
            Add Business
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="pk-page-shell" style={{ maxWidth: 1400 }}>
        {openAccessRequests > 0 && (
          <div
            style={{
              marginBottom: 16,
              borderRadius: 12,
              border: '1px solid #F1D8A8',
              background: '#FFFBEB',
              padding: '14px 16px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: '#FEF3C7',
                  color: '#A8560A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <BellRing size={16} />
              </div>
              <div>
                <p style={{ margin: 0, fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#7C2D12' }}>
                  {openAccessRequests} access {openAccessRequests === 1 ? 'request needs' : 'requests need'} follow-up
                </p>
                <p style={{ margin: '4px 0 0', fontFamily: SANS, fontSize: 12.5, color: '#92400E' }}>
                  People without access have asked to be contacted. Review them from the admin queue.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => router.push('/admin/access-requests')}
              style={{
                fontFamily: SANS,
                fontSize: 12.5,
                fontWeight: 700,
                borderRadius: 999,
                border: '1px solid #E7CFA2',
                backgroundColor: '#FFF',
                color: '#7C2D12',
                padding: '8px 14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
              }}
            >
              Review requests
              <ArrowRight size={14} />
            </button>
          </div>
        )}

        <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
          <div className="pk-table-shell">
            {loading ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>
                Loading businesses…
              </div>
            ) : (
              <table style={{ width: '100%', minWidth: 980, borderCollapse: 'collapse', fontFamily: SANS }}>
                <thead>
                  <tr>
                    <th style={thBase}>Business Name</th>
                    <th style={thBase}>Last Activity</th>
                    <th style={thBase}>Activity</th>
                    <th style={thRight}>GST Payable</th>
                    <th style={thRight}>Net Cashflow</th>
                    <th style={thBase}>Health</th>
                    <th style={thBase}></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((stats, idx) => {
                    const isLast = idx === filtered.length - 1;
                    const border = isLast ? 'none' : '1px solid #E2DFD8';
                    const aq     = getActivityQuality(stats);
                    const hs     = getHealthStatus(stats);

                    return (
                      <tr
                        key={stats.company.id}
                        style={{ cursor: 'pointer', transition: 'background 0.1s' }}
                        onClick={() => router.push(`/admin/${stats.company.id}`)}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                      >
                        <td style={{ ...tdBase, borderBottom: border, fontWeight: 600 }}>
                          {stats.company.name}
                          {stats.company.business_type && (
                            <span style={{ fontWeight: 400, color: '#A09EA8', fontSize: 11.5, marginLeft: 6 }}>
                              {stats.company.business_type}
                            </span>
                          )}
                        </td>
                        <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap', fontFamily: SANS }}>
                          {formatTimeAgo(stats.lastActivity)}
                          {stats.recentCount > 0 && (
                            <span style={{ marginLeft: 5, backgroundColor: '#E2DFD8', color: '#6A6870', fontFamily: MONO, fontSize: 10.5, fontWeight: 700, padding: '1px 5px', borderRadius: 10 }}>
                              {stats.recentCount}
                            </span>
                          )}
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <DotBadge {...ACTIVITY_MAP[aq]} />
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 600, color: stats.gstPayable >= 0 ? '#C13535' : '#1A6B4A' }}>
                          {fmtINR(Math.abs(stats.gstPayable))}
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 600, color: stats.cashflow >= 0 ? '#1A6B4A' : '#C13535' }}>
                          {stats.cashflow < 0 ? '-' : ''}{fmtINR(Math.abs(stats.cashflow))}
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <DotBadge {...HEALTH_MAP[hs]} />
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <button
                            onClick={e => { e.stopPropagation(); router.push(`/admin/${stats.company.id}`); }}
                            style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '4px 12px', borderRadius: 5, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', transition: 'all 0.12s' }}
                            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#1B4F82'; (e.currentTarget as HTMLElement).style.color = '#FFF'; (e.currentTarget as HTMLElement).style.borderColor = '#1B4F82'; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F5F4F1'; (e.currentTarget as HTMLElement).style.color = '#18171A'; (e.currentTarget as HTMLElement).style.borderColor = '#E2DFD8'; }}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {!loading && filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ padding: '48px 24px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#A09EA8" strokeWidth="1.5" opacity={0.35}>
                            <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-4 0v2"/>
                          </svg>
                          <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#6A6870' }}>
                            {search ? 'No businesses match your search' : 'No businesses yet'}
                          </p>
                          <p style={{ fontFamily: SANS, fontSize: 13, color: '#A09EA8' }}>
                            {search ? 'Try a different name' : 'Click "+ Add Business" to get started'}
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {showAdd && (
        <AddBusinessModal
          onClose={() => setShowAdd(false)}
          onSaved={() => fetchAllCompanies()}
        />
      )}
    </>
  );
}
