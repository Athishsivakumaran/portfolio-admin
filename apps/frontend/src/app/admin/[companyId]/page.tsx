'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, PencilLine, UserPlus } from 'lucide-react';
import { apiClient } from '@/lib/client/api';
import { formatDate } from '@/lib/formatters';
import { SANS, MONO, thBase, thRight, tdBase, tdMono, tdMuted } from '@/lib/fonts';
import type { BusinessUserRole, BusinessUserStatus, BusinessUserSummary, Company } from '@/types';

function fmtINR(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return 'Never';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function KpiCard({ label, value, color }: { label: string; value: number; color?: string }) {
  const colors: Record<string, string> = { green: '#1A6B4A', red: '#C13535', blue: '#1B4F82', amber: '#A8560A' };
  const textColor = color ? colors[color] ?? '#18171A' : '#18171A';
  return (
    <div style={{ flex: 1, minWidth: 140, background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 10, padding: '14px 16px' }}>
      <p style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, color: '#A09EA8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>{label}</p>
      <p style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, color: textColor, fontVariantNumeric: 'tabular-nums' }}>{fmtINR(value)}</p>
    </div>
  );
}

function AlertBanner({ message }: { message: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', backgroundColor: '#FFF8EC', border: '1px solid #F6D860', borderRadius: 8 }}>
      <AlertTriangle size={14} style={{ color: '#A8560A', flexShrink: 0 }} />
      <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#A8560A', fontWeight: 500 }}>{message}</span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#6A6870', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
        {label}
      </label>
      {children}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  fontFamily: SANS,
  fontSize: 13,
  padding: '8px 10px',
  border: '1px solid #E2DFD8',
  borderRadius: 6,
  outline: 'none',
  backgroundColor: '#FFF',
  color: '#18171A',
  boxSizing: 'border-box',
};

const ROLE_META: Record<BusinessUserRole, { label: string; description: string; bg: string; color: string }> = {
  owner: {
    label: 'Owner',
    description: 'Full company access, settings, and accounting control',
    bg: '#EAF4EF',
    color: '#1A6B4A',
  },
  accountant: {
    label: 'Accountant',
    description: 'Operational write access for invoices, bills, receipts, and payments',
    bg: '#EBF2FB',
    color: '#1B4F82',
  },
  viewer: {
    label: 'Viewer',
    description: 'Read-only access across the business',
    bg: '#F5F4F1',
    color: '#5F5E5A',
  },
};

const STATUS_META: Record<BusinessUserStatus, { label: string; bg: string; color: string }> = {
  invited: { label: 'Invited', bg: '#FFF8EC', color: '#A8560A' },
  active: { label: 'Active', bg: '#EAF4EF', color: '#1A6B4A' },
  disabled: { label: 'Disabled', bg: '#FDF0EF', color: '#C13535' },
};

function RoleBadge({ role }: { role: BusinessUserRole }) {
  const meta = ROLE_META[role];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', padding: '3px 9px', borderRadius: 999, backgroundColor: meta.bg, color: meta.color, fontFamily: SANS, fontSize: 11.5, fontWeight: 700 }}>
      {meta.label}
    </span>
  );
}

function StatusBadge({ status }: { status: BusinessUserStatus }) {
  const meta = STATUS_META[status];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', padding: '3px 9px', borderRadius: 999, backgroundColor: meta.bg, color: meta.color, fontFamily: SANS, fontSize: 11.5, fontWeight: 700 }}>
      {meta.label}
    </span>
  );
}

type EntryType = 'Invoice' | 'Bill' | 'Receipt' | 'Payment';

interface Entry {
  id: string;
  date: string;
  type: EntryType;
  category: string;
  amount: number;
  notes?: string;
  raw: Record<string, unknown>;
}

type TeamProvisionResponse = {
  user: BusinessUserSummary;
  invitationSent: boolean;
  wasExistingAuthUser: boolean;
};

function InviteUserModal({
  companyId,
  onClose,
  onSaved,
}: {
  companyId: string;
  onClose: () => void;
  onSaved: (result: TeamProvisionResponse) => void;
}) {
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    role: 'accountant' as BusinessUserRole,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const handleSave = async () => {
    if (!form.fullName.trim()) {
      setError('Full name is required');
      return;
    }
    if (!form.email.trim()) {
      setError('Email is required');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const result = await apiClient.post<TeamProvisionResponse>(`/api/v1/admin/companies/${companyId}/users`, {
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        role: form.role,
      });
      onSaved(result);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Invite failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}>
      <div style={{ background: '#FFF', borderRadius: 12, width: 460, boxShadow: '0 8px 32px rgba(0,0,0,0.14)', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
        <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid #E2DFD8' }}>
          <h3 style={{ fontFamily: SANS, fontSize: 16, fontWeight: 700, color: '#18171A', margin: 0 }}>Invite Business User</h3>
          <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', margin: '4px 0 0' }}>
            Create a user for this business and assign their role up front.
          </p>
        </div>

        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error && (
            <div style={{ padding: '8px 12px', backgroundColor: '#FDF0EF', borderRadius: 6, color: '#C13535', fontSize: 12.5, fontFamily: SANS }}>
              {error}
            </div>
          )}

          <Field label="Full Name">
            <input value={form.fullName} onChange={(event) => set('fullName', event.target.value)} placeholder="Ananya Sharma" style={inputStyle} />
          </Field>

          <Field label="Email">
            <input value={form.email} onChange={(event) => set('email', event.target.value)} placeholder="ananya@client.com" style={inputStyle} />
          </Field>

          <Field label="Role">
            <select value={form.role} onChange={(event) => set('role', event.target.value)} style={inputStyle}>
              <option value="owner">Owner</option>
              <option value="accountant">Accountant</option>
              <option value="viewer">Viewer</option>
            </select>
          </Field>

          <div style={{ padding: '12px 14px', borderRadius: 8, backgroundColor: '#FAFAF8', border: '1px solid #E2DFD8' }}>
            <p style={{ fontFamily: SANS, fontSize: 12, fontWeight: 700, color: '#18171A', margin: '0 0 4px' }}>
              {ROLE_META[form.role].label}
            </p>
            <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870', margin: 0 }}>
              {ROLE_META[form.role].description}
            </p>
          </div>
        </div>

        <div style={{ padding: '14px 22px', borderTop: '1px solid #E2DFD8', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button onClick={onClose} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', cursor: 'pointer' }}>
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: 'none', backgroundColor: '#1B4F82', color: '#FFF', cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
            {saving ? 'Saving…' : 'Invite User'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditUserModal({
  companyId,
  user,
  onClose,
  onSaved,
}: {
  companyId: string;
  user: BusinessUserSummary;
  onClose: () => void;
  onSaved: (user: BusinessUserSummary) => void;
}) {
  const [form, setForm] = useState({
    fullName: user.full_name ?? '',
    role: user.role,
    status: user.status === 'disabled' ? 'disabled' : 'active',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const handleSave = async () => {
    if (!form.fullName.trim()) {
      setError('Full name is required');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const updated = await apiClient.patch<BusinessUserSummary>(`/api/v1/admin/companies/${companyId}/users/${user.id}`, {
        fullName: form.fullName.trim(),
        role: form.role,
        status: form.status,
      });
      onSaved(updated);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}>
      <div style={{ background: '#FFF', borderRadius: 12, width: 460, boxShadow: '0 8px 32px rgba(0,0,0,0.14)', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
        <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid #E2DFD8' }}>
          <h3 style={{ fontFamily: SANS, fontSize: 16, fontWeight: 700, color: '#18171A', margin: 0 }}>Edit Team Member</h3>
          <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', margin: '4px 0 0' }}>
            Update the role or access status for this business user.
          </p>
        </div>

        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error && (
            <div style={{ padding: '8px 12px', backgroundColor: '#FDF0EF', borderRadius: 6, color: '#C13535', fontSize: 12.5, fontFamily: SANS }}>
              {error}
            </div>
          )}

          <Field label="Email">
            <input value={user.email} disabled style={{ ...inputStyle, backgroundColor: '#F5F4F1', color: '#6A6870' }} />
          </Field>

          <Field label="Full Name">
            <input value={form.fullName} onChange={(event) => set('fullName', event.target.value)} style={inputStyle} />
          </Field>

          <Field label="Role">
            <select value={form.role} onChange={(event) => set('role', event.target.value)} style={inputStyle}>
              <option value="owner">Owner</option>
              <option value="accountant">Accountant</option>
              <option value="viewer">Viewer</option>
            </select>
          </Field>

          <Field label="Access Status">
            <select value={form.status} onChange={(event) => set('status', event.target.value)} style={inputStyle}>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </Field>

          <div style={{ padding: '12px 14px', borderRadius: 8, backgroundColor: '#FAFAF8', border: '1px solid #E2DFD8' }}>
            <p style={{ fontFamily: SANS, fontSize: 12, fontWeight: 700, color: '#18171A', margin: '0 0 4px' }}>
              {ROLE_META[form.role].label}
            </p>
            <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870', margin: 0 }}>
              {ROLE_META[form.role].description}
            </p>
          </div>

          {user.role === 'owner' && (
            <p style={{ margin: 0, fontFamily: SANS, fontSize: 12, color: '#A8560A' }}>
              At least one active owner must remain on every business.
            </p>
          )}
        </div>

        <div style={{ padding: '14px 22px', borderTop: '1px solid #E2DFD8', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button onClick={onClose} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', cursor: 'pointer' }}>
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving} style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 6, border: 'none', backgroundColor: '#1B4F82', color: '#FFF', cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditEntryModal({ entry, onClose, onSaved }: { entry: Entry; onClose: () => void; onSaved: () => void }) {
  const canEditAmount = entry.type === 'Receipt' || entry.type === 'Payment';

  const [notes, setNotes] = useState(entry.notes ?? '');
  const [amount, setAmount] = useState(String(entry.amount));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    setSaving(true);
    setError('');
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
        <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', marginBottom: 18 }}>{entry.type} · {formatDate(entry.date)} · {entry.category}</p>

        {error && <div style={{ marginBottom: 12, padding: '8px 12px', backgroundColor: '#FDF0EF', borderRadius: 6, color: '#C13535', fontSize: 12.5, fontFamily: SANS }}>{error}</div>}

        {canEditAmount ? (
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontFamily: SANS, fontSize: 11.5, fontWeight: 600, color: '#6A6870', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.4px' }}>Amount (₹)</label>
            <input
              type="number"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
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
            onChange={(event) => setNotes(event.target.value)}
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

export default function BusinessDetailPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = use(params);
  const router = useRouter();

  const [company, setCompany] = useState<Company | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [users, setUsers] = useState<BusinessUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [editEntry, setEditEntry] = useState<Entry | null>(null);
  const [showInviteUser, setShowInviteUser] = useState(false);
  const [editUser, setEditUser] = useState<BusinessUserSummary | null>(null);
  const [teamNotice, setTeamNotice] = useState('');

  const [typeFilter, setTypeFilter] = useState<EntryType | 'All'>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [totalRevenue, setTotalRevenue] = useState(0);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [gstPayable, setGstPayable] = useState(0);
  const [inflow, setInflow] = useState(0);
  const [outflow, setOutflow] = useState(0);

  const fetchTeamUsers = async () => {
    const team = await apiClient.get<BusinessUserSummary[]>(`/api/v1/admin/companies/${companyId}/users`);
    setUsers(team ?? []);
  };

  const refreshBusiness = async () => {
    const businessData = await apiClient.get<{
      company: Company;
      entries: Entry[];
      totals: {
        totalRevenue: number;
        totalExpenses: number;
        gstPayable: number;
        inflow: number;
        outflow: number;
      };
    }>(`/api/v1/admin/companies/${companyId}`);

    setCompany(businessData.company ?? null);
    setEntries(businessData.entries ?? []);
    setTotalRevenue(businessData.totals?.totalRevenue ?? 0);
    setTotalExpenses(businessData.totals?.totalExpenses ?? 0);
    setGstPayable(businessData.totals?.gstPayable ?? 0);
    setInflow(businessData.totals?.inflow ?? 0);
    setOutflow(businessData.totals?.outflow ?? 0);
  };

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const [businessData, teamData] = await Promise.all([
          apiClient.get<{
            company: Company;
            entries: Entry[];
            totals: {
              totalRevenue: number;
              totalExpenses: number;
              gstPayable: number;
              inflow: number;
              outflow: number;
            };
          }>(`/api/v1/admin/companies/${companyId}`),
          apiClient.get<BusinessUserSummary[]>(`/api/v1/admin/companies/${companyId}/users`),
        ]);

        if (cancelled) return;

        setCompany(businessData.company ?? null);
        setEntries(businessData.entries ?? []);
        setUsers(teamData ?? []);
        setTotalRevenue(businessData.totals?.totalRevenue ?? 0);
        setTotalExpenses(businessData.totals?.totalExpenses ?? 0);
        setGstPayable(businessData.totals?.gstPayable ?? 0);
        setInflow(businessData.totals?.inflow ?? 0);
        setOutflow(businessData.totals?.outflow ?? 0);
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
  }, [companyId]);

  const cashflow = inflow - outflow;
  const daysSince = company ? Math.floor((Date.now() - new Date(entries[0]?.date ?? company.created_at).getTime()) / (1000 * 60 * 60 * 24)) : 0;

  const alerts: string[] = [];
  if (cashflow < 0) alerts.push('Negative cashflow — business is spending more than it collects');
  if (cashflow < 50000) alerts.push('Low cashflow — below ₹50,000 threshold');
  if (daysSince >= 14 && entries.length > 0) alerts.push(`No activity in ${daysSince} days`);
  if (gstPayable > cashflow * 0.5) alerts.push('High GST liability relative to cashflow');

  const activeUsers = users.filter((user) => user.status === 'active').length;
  const invitedUsers = users.filter((user) => user.status === 'invited').length;
  const disabledUsers = users.filter((user) => user.status === 'disabled').length;
  const ownerUsers = users.filter((user) => user.role === 'owner' && user.status !== 'disabled').length;

  if (ownerUsers === 0) {
    alerts.push('No active owner is assigned to this business');
  }

  const TYPE_FILTERS: (EntryType | 'All')[] = ['All', 'Invoice', 'Bill', 'Receipt', 'Payment'];
  const filtered = entries.filter((entry) => {
    const matchType = typeFilter === 'All' || entry.type === typeFilter;
    const matchFrom = !dateFrom || entry.date >= dateFrom;
    const matchTo = !dateTo || entry.date <= dateTo;
    return matchType && matchFrom && matchTo;
  });

  const TYPE_COLORS: Record<EntryType, { bg: string; color: string }> = {
    Invoice: { bg: '#EAF4EF', color: '#1A6B4A' },
    Bill: { bg: '#FDF0EF', color: '#C13535' },
    Receipt: { bg: '#EBF2FB', color: '#1B4F82' },
    Payment: { bg: '#F1EFE8', color: '#5F5E5A' },
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <div style={{ width: 24, height: 24, border: '2px solid #E2DFD8', borderTopColor: '#1B4F82', borderRadius: '50%' }} className="animate-spin" />
      </div>
    );
  }

  if (!company) {
    return (
      <div style={{ padding: 40, fontFamily: SANS, color: '#A09EA8' }}>Business not found.</div>
    );
  }

  return (
    <>
      <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid #E2DFD8', backgroundColor: '#FFF' }}>
        <button
          onClick={() => router.push('/admin')}
          style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', background: 'none', border: 'none', cursor: 'pointer', marginBottom: 12, padding: 0 }}
        >
          <ArrowLeft size={13} /> Back to All Businesses
        </button>

        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontFamily: SANS, fontSize: 20, fontWeight: 700, color: '#18171A', margin: 0, letterSpacing: '-0.3px' }}>
              {company.name}
            </h1>
            <div style={{ display: 'flex', gap: 16, marginTop: 5, flexWrap: 'wrap' }}>
              {company.owner_name && <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>Owner: {company.owner_name}</span>}
              {company.business_type && <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>Type: {company.business_type}</span>}
              {company.gstin && <span style={{ fontFamily: MONO, fontSize: 11.5, color: '#A09EA8' }}>GST: {company.gstin}</span>}
              {company.phone && <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>{company.phone}</span>}
              {company.email && <span style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870' }}>{company.email}</span>}
            </div>
          </div>

          <button
            onClick={() => setShowInviteUser(true)}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: '8px 14px', borderRadius: 6, border: 'none', backgroundColor: '#1B4F82', color: '#FFF', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <UserPlus size={14} />
            Invite User
          </button>
        </div>
      </div>

      <div className="pk-page-shell" style={{ maxWidth: 1300 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <KpiCard label="Total Revenue" value={totalRevenue} color="green" />
          <KpiCard label="Total Expenses" value={totalExpenses} color="red" />
          <KpiCard label="Net Cashflow" value={cashflow} color={cashflow >= 0 ? 'green' : 'red'} />
          <KpiCard label="GST Payable" value={gstPayable} color="amber" />
        </div>

        {alerts.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {alerts.map((message, index) => <AlertBanner key={`${message}-${index}`} message={message} />)}
          </div>
        )}

        <div className="pk-grid-sidebar">
          <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
            <div style={{ padding: '18px 20px 14px', borderBottom: '1px solid #E2DFD8', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontFamily: SANS, fontSize: 16, fontWeight: 700, color: '#18171A', margin: 0 }}>Team Members</h2>
                <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#A09EA8', margin: '4px 0 0' }}>
                  Master admin can provision business users and control their access here.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: MONO, fontSize: 11.5, color: '#6A6870', backgroundColor: '#F5F4F1', padding: '4px 8px', borderRadius: 999 }}>Active {activeUsers}</span>
                <span style={{ fontFamily: MONO, fontSize: 11.5, color: '#A8560A', backgroundColor: '#FFF8EC', padding: '4px 8px', borderRadius: 999 }}>Invited {invitedUsers}</span>
                <span style={{ fontFamily: MONO, fontSize: 11.5, color: '#C13535', backgroundColor: '#FDF0EF', padding: '4px 8px', borderRadius: 999 }}>Disabled {disabledUsers}</span>
              </div>
            </div>

            <div style={{ padding: '16px 20px' }}>
              {teamNotice && (
                <div style={{ marginBottom: 14, padding: '10px 12px', backgroundColor: '#EAF4EF', border: '1px solid #b2d8c5', borderRadius: 8, fontFamily: SANS, fontSize: 12.5, color: '#1A6B4A' }}>
                  {teamNotice}
                </div>
              )}

              <div className="overflow-x-auto">
                <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse', fontFamily: SANS }}>
                  <thead>
                    <tr>
                      <th style={thBase}>User</th>
                      <th style={thBase}>Role</th>
                      <th style={thBase}>Status</th>
                      <th style={thBase}>Last Login</th>
                      <th style={thBase}>Invited</th>
                      <th style={thBase}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user, index) => {
                      const isLast = index === users.length - 1;
                      const border = isLast ? 'none' : '1px solid #E2DFD8';
                      return (
                        <tr key={user.id}>
                          <td style={{ ...tdBase, borderBottom: border }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                              <span style={{ fontWeight: 600 }}>{user.full_name || 'Unnamed user'}</span>
                              <span style={{ fontFamily: MONO, fontSize: 11.5, color: '#6A6870' }}>{user.email}</span>
                            </div>
                          </td>
                          <td style={{ ...tdBase, borderBottom: border }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              <RoleBadge role={user.role} />
                              <span style={{ fontSize: 11.5, color: '#6A6870' }}>{ROLE_META[user.role].description}</span>
                            </div>
                          </td>
                          <td style={{ ...tdBase, borderBottom: border }}>
                            <StatusBadge status={user.status} />
                          </td>
                          <td style={{ ...tdMuted, borderBottom: border, fontFamily: SANS }}>
                            {formatDateTime(user.last_login_at)}
                          </td>
                          <td style={{ ...tdMuted, borderBottom: border, fontFamily: SANS }}>
                            {formatDateTime(user.invited_at)}
                          </td>
                          <td style={{ ...tdBase, borderBottom: border }}>
                            <button
                              onClick={() => {
                                setEditUser(user);
                                setTeamNotice('');
                              }}
                              style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: '4px 10px', borderRadius: 5, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            >
                              <PencilLine size={12} />
                              Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {users.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ padding: '36px 20px', textAlign: 'center' }}>
                          <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#6A6870', margin: 0 }}>No users assigned yet</p>
                          <p style={{ fontFamily: SANS, fontSize: 13, color: '#A09EA8', margin: '4px 0 0' }}>
                            Invite an owner or accountant to activate this business.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, padding: '18px 20px' }}>
              <h3 style={{ fontFamily: SANS, fontSize: 15, fontWeight: 700, color: '#18171A', margin: '0 0 10px' }}>Role Guide</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(['owner', 'accountant', 'viewer'] as BusinessUserRole[]).map((role) => (
                  <div key={role} style={{ padding: '12px 14px', borderRadius: 8, backgroundColor: '#FAFAF8', border: '1px solid #E2DFD8' }}>
                    <div style={{ marginBottom: 6 }}>
                      <RoleBadge role={role} />
                    </div>
                    <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870', margin: 0 }}>
                      {ROLE_META[role].description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, padding: '18px 20px' }}>
              <h3 style={{ fontFamily: SANS, fontSize: 15, fontWeight: 700, color: '#18171A', margin: '0 0 10px' }}>Access Model</h3>
              <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870', margin: '0 0 8px' }}>
                `admin` users stay platform-wide and manage businesses from the master admin console.
              </p>
              <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870', margin: '0 0 8px' }}>
                Business users belong to this company only in the current data model.
              </p>
              <p style={{ fontFamily: SANS, fontSize: 12.5, color: '#6A6870', margin: 0 }}>
                Disabled users cannot access the backend even if they still have an old session token.
              </p>
            </div>
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 4 }}>
              {TYPE_FILTERS.map((filterType) => (
                <button
                  key={filterType}
                  onClick={() => setTypeFilter(filterType)}
                  style={{
                    fontFamily: SANS,
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '5px 12px',
                    borderRadius: 20,
                    border: 'none',
                    backgroundColor: typeFilter === filterType ? '#18171A' : '#F5F4F1',
                    color: typeFilter === filterType ? '#FFF' : '#6A6870',
                    transition: 'all 0.12s',
                  }}
                >
                  {filterType}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                style={{ fontFamily: SANS, fontSize: 12.5, padding: '5px 9px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none' }}
              />
              <span style={{ fontFamily: SANS, fontSize: 12, color: '#A09EA8' }}>to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                style={{ fontFamily: SANS, fontSize: 12.5, padding: '5px 9px', border: '1px solid #E2DFD8', borderRadius: 6, outline: 'none' }}
              />
              {(dateFrom || dateTo) && (
                <button
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  style={{ fontFamily: SANS, fontSize: 12, color: '#A09EA8', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div style={{ background: '#FFF', border: '1px solid #E2DFD8', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
            <div className="overflow-x-auto">
              <table style={{ width: '100%', minWidth: 700, borderCollapse: 'collapse', fontFamily: SANS }}>
                <thead>
                  <tr>
                    <th style={thBase}>Date</th>
                    <th style={thBase}>Type</th>
                    <th style={thBase}>Party</th>
                    <th style={thRight}>Amount</th>
                    <th style={thBase}>Notes</th>
                    <th style={thBase}></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry, index) => {
                    const isLast = index === filtered.length - 1;
                    const border = isLast ? 'none' : '1px solid #E2DFD8';
                    const typeColor = TYPE_COLORS[entry.type];
                    return (
                      <tr
                        key={`${entry.type}-${entry.id}`}
                        style={{ transition: 'background 0.1s' }}
                        onMouseEnter={(event) => { (event.currentTarget as HTMLElement).style.backgroundColor = '#FAFAF8'; }}
                        onMouseLeave={(event) => { (event.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                      >
                        <td style={{ ...tdMuted, borderBottom: border, whiteSpace: 'nowrap', fontFamily: SANS }}>{formatDate(entry.date)}</td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 12, backgroundColor: typeColor.bg, color: typeColor.color, fontFamily: SANS, fontSize: 11.5, fontWeight: 700 }}>
                            {entry.type}
                          </span>
                        </td>
                        <td style={{ ...tdBase, borderBottom: border, fontWeight: 500, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.category}
                        </td>
                        <td style={{ ...tdMono, borderBottom: border, textAlign: 'right', fontWeight: 700, color: (entry.type === 'Invoice' || entry.type === 'Receipt') ? '#1A6B4A' : '#C13535' }}>
                          {fmtINR(entry.amount)}
                        </td>
                        <td style={{ ...tdMuted, borderBottom: border, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: SANS }}>
                          {entry.notes ?? '—'}
                        </td>
                        <td style={{ ...tdBase, borderBottom: border }}>
                          <button
                            onClick={() => setEditEntry(entry)}
                            style={{ fontFamily: SANS, fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: '3px 10px', borderRadius: 5, border: '1px solid #E2DFD8', backgroundColor: '#F5F4F1', color: '#18171A', transition: 'all 0.12s' }}
                            onMouseEnter={(event) => {
                              (event.currentTarget as HTMLElement).style.backgroundColor = '#1B4F82';
                              (event.currentTarget as HTMLElement).style.color = '#FFF';
                              (event.currentTarget as HTMLElement).style.borderColor = '#1B4F82';
                            }}
                            onMouseLeave={(event) => {
                              (event.currentTarget as HTMLElement).style.backgroundColor = '#F5F4F1';
                              (event.currentTarget as HTMLElement).style.color = '#18171A';
                              (event.currentTarget as HTMLElement).style.borderColor = '#E2DFD8';
                            }}
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: '48px 24px', textAlign: 'center' }}>
                        <p style={{ fontFamily: SANS, fontSize: 14, fontWeight: 600, color: '#6A6870', margin: 0 }}>No entries yet</p>
                        <p style={{ fontFamily: SANS, fontSize: 13, color: '#A09EA8', margin: '4px 0 0' }}>Entries will appear here once the business starts transacting</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {showInviteUser && (
        <InviteUserModal
          companyId={companyId}
          onClose={() => setShowInviteUser(false)}
          onSaved={(result) => {
            setTeamNotice(
              result.invitationSent
                ? `Invitation sent to ${result.user.email} as ${ROLE_META[result.user.role].label}.`
                : `${result.user.email} was linked to this business as ${ROLE_META[result.user.role].label}.`,
            );
            void fetchTeamUsers();
          }}
        />
      )}

      {editUser && (
        <EditUserModal
          companyId={companyId}
          user={editUser}
          onClose={() => setEditUser(null)}
          onSaved={(user) => {
            setTeamNotice(`Updated ${user.email}. Role is now ${ROLE_META[user.role].label} and status is ${STATUS_META[user.status].label}.`);
            void fetchTeamUsers();
          }}
        />
      )}

      {editEntry && (
        <EditEntryModal
          entry={editEntry}
          onClose={() => setEditEntry(null)}
          onSaved={() => {
            void refreshBusiness();
          }}
        />
      )}
    </>
  );
}
