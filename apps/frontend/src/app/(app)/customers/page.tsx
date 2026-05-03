'use client';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, Plus, Pencil, Trash2, AlertTriangle, FileText } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useCustomerStore, type Customer } from '@/store/useCustomerStore';
import { useToast } from '@/store/useToastStore';
import { CustomerEditModal } from '@/components/modals/CustomerEditModal';
import { SANS } from '@/lib/fonts';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const hasBadGstin = (c: Customer): boolean => {
  const g = (c.gstin ?? '').trim().toUpperCase();
  return g.length > 0 && !GSTIN_REGEX.test(g);
};

const th: React.CSSProperties = {
  fontFamily: SANS, fontSize: 10.5, fontWeight: 700, color: '#6B7280',
  textTransform: 'uppercase', letterSpacing: 0.4,
  padding: '10px 12px', textAlign: 'left', borderBottom: '1px solid #E5E7EB',
  backgroundColor: '#F9FAFB',
};
const td: React.CSSProperties = {
  fontFamily: SANS, fontSize: 13, color: '#1A1D23',
  padding: '10px 12px', borderBottom: '1px solid #F3F4F6',
};

export default function CustomersPage() {
  const { company } = useCompanyStore();
  const { customers, loading, fetchCustomers, deleteCustomer } = useCustomerStore();
  const toast = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [onlyBadGstin, setOnlyBadGstin] = useState(
    searchParams.get('filter') === 'malformed_gstin'
  );
  const [editing, setEditing] = useState<Customer | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (company?.id) fetchCustomers(company.id);
  }, [company?.id, fetchCustomers]);

  const filtered = useMemo(() => {
    let list = customers;
    if (onlyBadGstin) list = list.filter(hasBadGstin);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(c =>
        c.name.toLowerCase().includes(q) ||
        (c.gstin ?? '').toLowerCase().includes(q) ||
        (c.city ?? '').toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [customers, search, onlyBadGstin]);

  const badCount = useMemo(() => customers.filter(hasBadGstin).length, [customers]);

  const confirmDelete = async () => {
    if (!pendingDelete || !company?.id) return;
    setDeleting(true);
    try {
      await deleteCustomer(pendingDelete.id, company.id);
      setPendingDelete(null);
    } catch (e) {
      console.error('[CustomersPage] delete failed:', e);
      toast.error(e instanceof Error ? e.message : 'Failed to delete customer.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ padding: '24px 28px', maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontFamily: SANS, fontSize: 22, fontWeight: 700, color: '#1A1D23', letterSpacing: '-0.3px' }}>Customers</h1>
          <p style={{ fontFamily: SANS, fontSize: 13, color: '#9CA3AF', marginTop: 4 }}>
            {customers.length} total
            {badCount > 0 && (
              <span style={{ color: '#A8560A', marginLeft: 8 }}>
                · {badCount} with malformed GSTIN
              </span>
            )}
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '9px 16px', borderRadius: 10, border: 'none', backgroundColor: '#1A6B4A', color: '#FFF', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Plus size={14} /> New Customer
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 260, maxWidth: 420 }}>
          <Search size={14} style={{ position: 'absolute', top: 11, left: 12, color: '#9CA3AF' }} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name, GSTIN, city, phone…"
            style={{ width: '100%', padding: '9px 12px 9px 34px', border: '1px solid #E5E7EB', borderRadius: 10, fontFamily: SANS, fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
          />
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: SANS, fontSize: 12.5, color: '#6B7280', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={onlyBadGstin}
            onChange={e => setOnlyBadGstin(e.target.checked)}
          />
          Show only malformed GSTIN
        </label>
      </div>

      <div style={{ backgroundColor: '#FFF', border: '1px solid #E5E7EB', borderRadius: 12, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Name</th>
              <th style={th}>GSTIN</th>
              <th style={th}>State</th>
              <th style={th}>Phone</th>
              <th style={th}>Email</th>
              <th style={{ ...th, textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} style={{ ...td, textAlign: 'center', color: '#9CA3AF' }}>Loading…</td>
              </tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} style={{ ...td, textAlign: 'center', color: '#9CA3AF', padding: '32px 12px' }}>
                  {customers.length === 0 ? 'No customers yet. Click "New Customer" to add one.' : 'No customers match your filters.'}
                </td>
              </tr>
            )}
            {!loading && filtered.map(c => {
              const bad = hasBadGstin(c);
              return (
                <tr key={c.id}>
                  <td style={td}>
                    <div style={{ fontWeight: 600 }}>{c.name}</div>
                    {c.city && <div style={{ fontSize: 11.5, color: '#9CA3AF' }}>{c.city}</div>}
                  </td>
                  <td style={{ ...td, fontFamily: SANS, fontSize: 12 }}>
                    {c.gstin ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: bad ? '#A8560A' : '#1A1D23' }}>
                        {c.gstin}
                        {bad && <AlertTriangle size={13} style={{ color: '#A8560A' }} />}
                      </span>
                    ) : <span style={{ color: '#D1D5DB' }}>—</span>}
                  </td>
                  <td style={td}>{c.state ?? <span style={{ color: '#D1D5DB' }}>—</span>}</td>
                  <td style={td}>{c.phone ?? <span style={{ color: '#D1D5DB' }}>—</span>}</td>
                  <td style={td}>{c.email ?? <span style={{ color: '#D1D5DB' }}>—</span>}</td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    <button
                      onClick={() => router.push(`/customers/${c.id}/statement`)}
                      style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 6, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#1B4F82', cursor: 'pointer', marginRight: 6, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <FileText size={11} /> Statement
                    </button>
                    <button
                      onClick={() => setEditing(c)}
                      style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 6, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#1A1D23', cursor: 'pointer', marginRight: 6, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      onClick={() => setPendingDelete(c)}
                      style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 6, border: '1px solid #F5C6C6', backgroundColor: '#FFF', color: '#C13535', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <CustomerEditModal
        customer={editing}
        isOpen={!!editing}
        onClose={() => setEditing(null)}
        companyId={company?.id ?? ''}
        defaultState={company?.state ?? undefined}
      />
      <CustomerEditModal
        customer={null}
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        companyId={company?.id ?? ''}
        defaultState={company?.state ?? undefined}
      />

      {pendingDelete && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 200, backgroundColor: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={e => e.target === e.currentTarget && setPendingDelete(null)}
        >
          <div style={{ backgroundColor: '#FFF', borderRadius: 14, maxWidth: 420, width: '100%', padding: 20, boxShadow: '0 8px 32px rgba(0,0,0,0.12)' }}>
            <h3 style={{ fontFamily: SANS, fontSize: 15, fontWeight: 700, color: '#1A1D23', marginBottom: 8 }}>
              Delete {pendingDelete.name}?
            </h3>
            <p style={{ fontFamily: SANS, fontSize: 13, color: '#6B7280', marginBottom: 16 }}>
              This customer will be hidden from your list. Existing invoices and receipts tied to this customer are preserved.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
                style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#6B7280', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10, border: 'none', backgroundColor: '#C13535', color: '#FFF', cursor: 'pointer', opacity: deleting ? 0.7 : 1 }}
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
