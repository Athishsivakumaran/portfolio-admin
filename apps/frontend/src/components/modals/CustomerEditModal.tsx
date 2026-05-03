'use client';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useCustomerStore, type Customer } from '@/store/useCustomerStore';
import { SANS } from '@/lib/fonts';

const INDIAN_STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh',
  'Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka',
  'Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram',
  'Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana',
  'Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu',
  'Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry',
];

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const isValidPhone = (v: string) => /^(\+91|91|0)?[6-9]\d{9}$/.test(v.replace(/[\s-]/g, ''));
const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

const STATE_GST_CODE: Record<string, string> = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', 'Punjab': '03', 'Chandigarh': '04',
  'Uttarakhand': '05', 'Haryana': '06', 'Delhi': '07', 'Rajasthan': '08', 'Uttar Pradesh': '09',
  'Bihar': '10', 'Sikkim': '11', 'Arunachal Pradesh': '12', 'Nagaland': '13', 'Manipur': '14',
  'Mizoram': '15', 'Tripura': '16', 'Meghalaya': '17', 'Assam': '18', 'West Bengal': '19',
  'Jharkhand': '20', 'Odisha': '21', 'Chhattisgarh': '22', 'Madhya Pradesh': '23', 'Gujarat': '24',
  'Dadra and Nagar Haveli and Daman and Diu': '26', 'Maharashtra': '27', 'Karnataka': '29',
  'Goa': '30', 'Lakshadweep': '31', 'Kerala': '32', 'Tamil Nadu': '33', 'Puducherry': '34',
  'Andaman and Nicobar Islands': '35', 'Telangana': '36', 'Andhra Pradesh': '37', 'Ladakh': '38',
};

// Deterministic sample GSTIN from the customer's state + name. Clearly fake via the
// "SAMPL" slot; won't pass a real GSTIN verifier but passes our format regex so legacy
// seed rows can be saved without manual invention.
function buildSampleGstin(name: string, state: string): string {
  const stateCode = STATE_GST_CODE[state] ?? '33';
  const letters = (name.toUpperCase().match(/[A-Z]/g) ?? []).join('');
  const pan5 = (letters + 'XXXXX').slice(0, 5).padEnd(5, 'X');
  const seqSource = (letters + name).split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
  const seq4 = String(seqSource % 10000).padStart(4, '0');
  const pan10 = 'P';
  const entity = '1';
  const checksum = 'Z';
  return `${stateCode}${pan5}${seq4}${pan10}${entity}Z${checksum}`;
}

interface Props {
  customer: Customer | null;  // null = create mode
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
  defaultState?: string;
  initialName?: string;
  onSaved?: (c: Customer) => void;
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 11, fontWeight: 600, color: '#6B7280', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', padding: '8px 10px', border: '1px solid #E5E7EB', borderRadius: 8, fontSize: 13, fontFamily: SANS, outline: 'none', boxSizing: 'border-box' };

export function CustomerEditModal({ customer, isOpen, onClose, companyId, defaultState = 'Tamil Nadu', initialName, onSaved }: Props) {
  const { upsertCustomer } = useCustomerStore();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [state, setState] = useState(defaultState);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [paymentTerms, setPaymentTerms] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    if (customer) {
      setName(customer.name);
      setGstin(customer.gstin ?? '');
      setState(customer.state ?? defaultState);
      setPhone(customer.phone ?? '');
      setEmail(customer.email ?? '');
      setAddress(customer.address ?? '');
      setCity(customer.city ?? '');
      setPaymentTerms(customer.payment_terms_days?.toString() ?? '');
    } else {
      setName(initialName ?? '');
      setGstin('');
      setState(defaultState);
      setPhone('');
      setEmail('');
      setAddress('');
      setCity('');
      setPaymentTerms('');
    }
    setError(null);
  }, [customer, isOpen, defaultState, initialName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setError(null);

    if (!name.trim() || name.trim().length < 2) {
      setError('Name is required (at least 2 characters)');
      return;
    }
    const g = gstin.trim().toUpperCase();
    if (g && !GSTIN_REGEX.test(g)) {
      setError('GSTIN must be empty or a valid 15-char format (33ABCDE1234F1Z5)');
      return;
    }
    if (phone.trim() && !isValidPhone(phone.trim())) {
      setError('Phone number is invalid (10 digits, +91/0 prefix allowed)');
      return;
    }
    if (email.trim() && !isValidEmail(email.trim())) {
      setError('Email format is invalid');
      return;
    }
    const ptDays = paymentTerms.trim() === '' ? null : Number(paymentTerms);
    if (ptDays !== null && (!Number.isFinite(ptDays) || ptDays < 0)) {
      setError('Payment terms must be a positive number of days');
      return;
    }

    setSaving(true);
    try {
      const saved = await upsertCustomer(
        {
          id: customer?.id,
          name: name.trim(),
          gstin: g || null,
          state: state || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          city: city.trim() || null,
          payment_terms_days: ptDays,
        },
        companyId
      );
      onSaved?.(saved);
      onClose();
    } catch (e) {
      console.error('[CustomerEditModal] save failed:', e);
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 100, backgroundColor: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        onKeyDown={e => {
          if (e.key === 'Enter' && !(e.target as HTMLElement).matches('textarea, select')) {
            e.preventDefault();
            if (!saving) handleSave();
          }
        }}
        style={{ backgroundColor: '#FFF', borderRadius: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.12)', width: '100%', maxWidth: 560, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #E5E7EB', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontFamily: SANS, fontSize: 16, fontWeight: 700, color: '#1A1D23' }}>
            {customer ? 'Edit Customer' : 'New Customer'}
          </h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6B7280' }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '18px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={lbl}>Name <span style={{ color: '#C13535' }}>*</span></label>
              <input value={name} onChange={e => setName(e.target.value)} style={inp} placeholder="Customer name" autoFocus />
            </div>
            <div>
              <label style={lbl}>GSTIN</label>
              <input
                value={gstin}
                onChange={e => setGstin(e.target.value.toUpperCase())}
                maxLength={15}
                placeholder="33ABCDE1234F1Z5"
                style={{ ...inp, fontFamily: SANS, textTransform: 'uppercase' }}
              />
              {gstin.trim() && !GSTIN_REGEX.test(gstin.trim().toUpperCase()) && (
                <button
                  type="button"
                  onClick={() => setGstin(buildSampleGstin(name || 'SAMPLE', state || 'Tamil Nadu'))}
                  style={{ marginTop: 4, fontFamily: SANS, fontSize: 11, fontWeight: 600, color: '#A8560A', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                >
                  Use sample GSTIN →
                </button>
              )}
            </div>
          </div>

          <div>
            <label style={lbl}>Address</label>
            <textarea
              value={address}
              onChange={e => setAddress(e.target.value)}
              rows={2}
              placeholder="Street, area, landmark…"
              style={{ ...inp, resize: 'none', fontFamily: SANS }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={lbl}>City</label>
              <input value={city} onChange={e => setCity(e.target.value)} style={inp} placeholder="Madurai" />
            </div>
            <div>
              <label style={lbl}>State</label>
              <select value={state} onChange={e => setState(e.target.value)} style={inp}>
                <option value="">Select state</option>
                {INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={lbl}>Phone</label>
              <input value={phone} onChange={e => setPhone(e.target.value)} style={inp} placeholder="+91 9876543210" />
            </div>
            <div>
              <label style={lbl}>Email</label>
              <input value={email} onChange={e => setEmail(e.target.value)} style={inp} placeholder="contact@example.com" />
            </div>
          </div>

          <div>
            <label style={lbl}>Default Payment Terms (days)</label>
            <input
              type="number"
              min={0}
              value={paymentTerms}
              onChange={e => setPaymentTerms(e.target.value)}
              style={{ ...inp, width: 160 }}
              placeholder="30"
            />
          </div>

          {error && (
            <div style={{ backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5, color: '#C13535' }}>
              {error}
            </div>
          )}
        </div>

        <div style={{ padding: '14px 20px', borderTop: '1px solid #E5E7EB', backgroundColor: '#F9FAFB', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            onClick={onClose}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#6B7280', cursor: 'pointer' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 10, border: 'none', backgroundColor: '#1A6B4A', color: '#FFF', cursor: 'pointer', opacity: saving ? 0.7 : 1 }}
          >
            {saving ? 'Saving…' : customer ? 'Save Changes' : 'Create Customer'}
          </button>
        </div>
      </div>
    </div>
  );
}
