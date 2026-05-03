'use client';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, Image as ImageIcon } from 'lucide-react';
import { apiClient } from '@/lib/client/api';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useToast } from '@/store/useToastStore';
import { FormField, inputClass, selectClass } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';

const BUSINESS_TYPES = [
  'Proprietorship',
  'Partnership',
  'LLP',
  'Private Limited',
  'Public Limited',
  'HUF',
  'Trust / Society',
  'Other',
];

const STATES = [
  'Tamil Nadu','Maharashtra','Delhi','Karnataka','Gujarat','Rajasthan','West Bengal',
  'Uttar Pradesh','Telangana','Andhra Pradesh','Kerala','Madhya Pradesh','Punjab',
  'Haryana','Bihar','Odisha','Jharkhand','Assam','Chhattisgarh','Himachal Pradesh',
  'Uttarakhand','Goa','Tripura','Meghalaya','Manipur','Nagaland','Arunachal Pradesh',
  'Mizoram','Sikkim','Jammu & Kashmir','Ladakh','Puducherry','Chandigarh',
  'Andaman & Nicobar Islands','Dadra & Nagar Haveli','Lakshadweep',
];

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const schema = z.object({
  name:                   z.string().min(1, 'Required'),
  owner_name:             z.string().optional(),
  business_type:          z.string().optional(),
  gstin:                  z.string().optional(),
  pan:                    z.string().optional(),
  msme_number:            z.string().optional(),
  email:                  z.string().email('Invalid email').optional().or(z.literal('')),
  phone:                  z.string().optional(),
  website:                z.string().optional(),
  address:                z.string().optional(),
  city:                   z.string().optional(),
  state:                  z.string().min(1, 'Required'),
  pincode:                z.string().optional(),
  bank_name:              z.string().optional(),
  bank_account:           z.string().optional(),
  bank_ifsc:              z.string().optional().refine(v => !v || IFSC_REGEX.test(v), { message: 'IFSC must be 11 chars: AAAA0NNNNNN' }),
  bank_branch:            z.string().optional(),
  invoice_declaration:    z.string().max(500, 'Max 500 characters').optional(),
  invoice_jurisdiction:   z.string().optional(),
  invoice_notes:          z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

const DEFAULT_DECLARATION = 'We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct.\nGST is payable on reverse charge basis: No.';

async function fileToBase64(file: File) {
  const bytes = await file.arrayBuffer();
  let binary = '';
  const chunkSize = 0x8000;
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += chunkSize) {
    binary += String.fromCharCode(...view.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export default function SettingsPage() {
  const { company, updateCompany } = useCompanyStore();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Logo state
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { register, handleSubmit, reset, watch, formState: { errors, isDirty } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '', owner_name: '', business_type: '', gstin: '', pan: '',
      msme_number: '', email: '', phone: '', website: '', address: '',
      city: '', state: 'Tamil Nadu', pincode: '',
      bank_name: '', bank_account: '', bank_ifsc: '', bank_branch: '',
      invoice_declaration: DEFAULT_DECLARATION,
      invoice_jurisdiction: '', invoice_notes: '',
    },
  });

  const declarationValue = watch('invoice_declaration') ?? '';

  useEffect(() => {
    if (company) {
      reset({
        name:                 company.name ?? '',
        owner_name:           company.owner_name ?? '',
        business_type:        company.business_type ?? '',
        gstin:                company.gstin ?? '',
        pan:                  company.pan ?? '',
        msme_number:          company.msme_number ?? '',
        email:                company.email ?? '',
        phone:                company.phone ?? '',
        website:              company.website ?? '',
        address:              company.address ?? '',
        city:                 company.city ?? '',
        state:                company.state ?? 'Tamil Nadu',
        pincode:              company.pincode ?? '',
        bank_name:            company.bank_name ?? '',
        bank_account:         company.bank_account ?? '',
        bank_ifsc:            company.bank_ifsc ?? '',
        bank_branch:          company.bank_branch ?? '',
        invoice_declaration:  company.invoice_declaration ?? DEFAULT_DECLARATION,
        invoice_jurisdiction: company.invoice_jurisdiction ?? '',
        invoice_notes:        company.invoice_notes ?? '',
      });
      setLogoUrl(company.logo_url ?? null);
    }
  }, [company, reset]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !company) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.warning('File too large. Maximum size is 2MB.');
      return;
    }
    setLogoUploading(true);
    try {
      const base64Data = await fileToBase64(file);
      const { logoUrl: uploadedLogoUrl } = await apiClient.post<{ logoUrl: string }>('/api/v1/settings/company-logo', {
        fileName: file.name,
        contentType: file.type || 'image/png',
        base64Data,
      });
      setLogoUrl(uploadedLogoUrl);
      await updateCompany({ logo_url: uploadedLogoUrl });
    } catch (err) {
      console.error('Logo upload failed:', err);
      toast.error('Logo upload failed. Please try again.');
    } finally {
      setLogoUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveLogo = async () => {
    if (!company) return;
    setLogoUrl(null);
    await updateCompany({ logo_url: null });
  };

  const onSubmit = async (data: FormValues) => {
    setSaving(true);
    await updateCompany({ ...data, logo_url: logoUrl ?? undefined });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
    reset(data);
  };

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '24px 28px' }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: '#1A1D23', letterSpacing: '-0.3px' }}>Company Settings</h1>
        <p style={{ fontSize: 13, color: '#9CA3AF', marginTop: 4 }}>Update your business profile and compliance details</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Business Identity */}
        <Section title="Business Identity">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Company / Business Name" required error={errors.name?.message}>
              <input {...register('name')} className={inputClass} placeholder="Prakash Traders Pvt Ltd" />
            </FormField>
            <FormField label="Business Owner Name" error={errors.owner_name?.message}>
              <input {...register('owner_name')} className={inputClass} placeholder="Prakash R" />
            </FormField>
          </div>
          <FormField label="Type of Business" error={errors.business_type?.message}>
            <select {...register('business_type')} className={selectClass}>
              <option value="">Select type...</option>
              {BUSINESS_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </FormField>
        </Section>

        {/* GST & Compliance */}
        <Section title="GST & Compliance">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="GSTIN" error={errors.gstin?.message}>
              <input {...register('gstin')} className={inputClass + ' font-mono'} placeholder="33AABCP1234F1ZX" maxLength={15} />
            </FormField>
            <FormField label="PAN" error={errors.pan?.message}>
              <input {...register('pan')} className={inputClass + ' font-mono'} placeholder="AABCP1234F" maxLength={10} />
            </FormField>
          </div>
          <FormField label="MSME / Udyam Registration Number" error={errors.msme_number?.message}>
            <input {...register('msme_number')} className={inputClass + ' font-mono'} placeholder="UDYAM-TN-01-0000000" />
          </FormField>
        </Section>

        {/* Contact Details */}
        <Section title="Contact Details">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Email ID" error={errors.email?.message}>
              <input {...register('email')} type="email" className={inputClass} placeholder="accounts@company.com" />
            </FormField>
            <FormField label="Phone Number" error={errors.phone?.message}>
              <input {...register('phone')} className={inputClass + ' font-mono'} placeholder="+91 98765 43210" />
            </FormField>
          </div>
          <FormField label="Website" error={errors.website?.message}>
            <input {...register('website')} className={inputClass} placeholder="https://www.company.com" />
          </FormField>
        </Section>

        {/* Address */}
        <Section title="Registered Address">
          <FormField label="Street Address" error={errors.address?.message}>
            <textarea {...register('address')} className={inputClass} rows={2} placeholder="Door No., Street, Area" />
          </FormField>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="City" error={errors.city?.message}>
              <input {...register('city')} className={inputClass} placeholder="Chennai" />
            </FormField>
            <FormField label="State" required error={errors.state?.message}>
              <select {...register('state')} className={selectClass}>
                {STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Pincode" error={errors.pincode?.message}>
              <input {...register('pincode')} className={inputClass + ' font-mono'} placeholder="600001" maxLength={6} />
            </FormField>
          </div>
        </Section>

        {/* Invoice Settings */}
        <Section title="Invoice Settings">

          {/* Logo */}
          <div>
            <p className="text-xs font-bold text-gray-900 mb-1">Company Logo</p>
            <p className="text-xs text-gray-400 mb-2">Your logo will appear on the top-left of every PDF invoice</p>
            <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/jpg" className="hidden" onChange={handleLogoUpload} />
            {logoUrl ? (
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt="Company logo" className="w-[120px] h-[80px] object-contain border border-gray-200 rounded" />
                <div className="flex flex-col gap-1 mt-1">
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={logoUploading}
                    className="text-xs font-semibold text-green-700 hover:underline disabled:opacity-50">
                    {logoUploading ? 'Uploading…' : 'Change'}
                  </button>
                  <button type="button" onClick={handleRemoveLogo}
                    className="text-xs font-semibold text-red-600 hover:underline">
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => fileInputRef.current?.click()} disabled={logoUploading}
                className="flex flex-col items-center justify-center w-[120px] h-[80px] border-2 border-dashed border-gray-300 rounded cursor-pointer hover:border-green-500 transition-colors disabled:opacity-50">
                {logoUploading ? (
                  <span className="text-xs text-gray-400">Uploading…</span>
                ) : (
                  <>
                    <ImageIcon size={24} className="text-gray-300 mb-1" />
                    <span className="text-xs text-green-700 font-semibold">Upload logo</span>
                    <span className="text-[11px] text-gray-400 mt-0.5">PNG, JPG up to 2MB</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Bank Details */}
          <div>
            <p className="text-xs font-bold text-gray-900 mb-1">Bank Details</p>
            <p className="text-xs text-gray-400 mb-2">Printed in the footer of every PDF invoice so customers know where to pay</p>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Bank Name" error={errors.bank_name?.message}>
                <input {...register('bank_name')} className={inputClass} placeholder="State Bank of India" />
              </FormField>
              <FormField label="Account Number" error={errors.bank_account?.message}>
                <input {...register('bank_account')} className={inputClass + ' font-mono'} placeholder="33776735722" />
              </FormField>
              <FormField label="IFSC Code" error={errors.bank_ifsc?.message}>
                <input {...register('bank_ifsc')} className={inputClass + ' font-mono'} placeholder="SBIN0004059" maxLength={11}
                  onChange={e => { e.target.value = e.target.value.toUpperCase(); }} />
              </FormField>
              <FormField label="Branch Name" error={errors.bank_branch?.message}>
                <input {...register('bank_branch')} className={inputClass} placeholder="Commercial Branch, Rajapalayam" />
              </FormField>
            </div>
          </div>

          {/* Declaration */}
          <div>
            <p className="text-xs font-bold text-gray-900 mb-1">Invoice Declaration</p>
            <p className="text-xs text-gray-400 mb-2">Printed at the bottom of every invoice. Edit to match your business.</p>
            <FormField label="Declaration" error={errors.invoice_declaration?.message}>
              <textarea {...register('invoice_declaration')} rows={4} maxLength={500}
                className={inputClass} style={{ resize: 'vertical' }} />
            </FormField>
            <p className="text-xs text-gray-400 mt-1 text-right">{declarationValue.length} / 500</p>
            <FormField label="Jurisdiction" error={errors.invoice_jurisdiction?.message}>
              <input {...register('invoice_jurisdiction')} className={inputClass} placeholder="e.g. Subject to Rajapalayam Jurisdiction" />
            </FormField>
            <p className="text-[11px] text-gray-400 mt-0.5">Printed below the declaration on the invoice</p>
            <div className="mt-3">
              <FormField label="Default Notes to Customer" error={errors.invoice_notes?.message}>
                <textarea {...register('invoice_notes')} rows={2} className={inputClass} style={{ resize: 'none' }}
                  placeholder="e.g. Thank you for your business. Payment within 30 days." />
              </FormField>
            </div>
          </div>

        </Section>

        {/* Save */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingTop: 8 }}>
          <Button type="submit" loading={saving} disabled={!isDirty && !saving}>
            Save Changes
          </Button>
          {saved && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#1A6B4A', fontWeight: 500 }}>
              <Check size={14} /> Saved successfully
            </span>
          )}
        </div>
      </form>

      <div style={{ marginTop: 16 }}>
        <NumberSequencesSection companyId={company?.id} />
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ backgroundColor: '#FFFFFF', borderRadius: 16, border: '1px solid #E5E7EB', padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ fontSize: 14, fontWeight: 700, color: '#1A1D23', paddingBottom: 10, borderBottom: '1px solid #F3F4F6' }}>{title}</h2>
      {children}
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────
// Number Sequences — customize document number format per doc type
// ───────────────────────────────────────────────────────────────────

type DocType = 'invoice' | 'bill' | 'receipt' | 'payment' | 'credit_note';
type Separator = '-' | '/' | '_';
type FYFormat = 'YY-YY' | 'YYYY-YY' | 'YYYY-YYYY' | 'YYYY';

interface NumberingSetting {
  id: string;
  doc_type: DocType;
  prefix: string;
  separator: Separator;
  include_fy: boolean;
  fy_format: FYFormat;
  padding: number;
}

const DOC_LABELS: Record<DocType, string> = {
  invoice: 'Invoice',
  bill: 'Bill',
  receipt: 'Receipt',
  payment: 'Payment',
  credit_note: 'Credit Note',
};

const formatFY = (fy: string, fmt: FYFormat): string => {
  // fy is 'YYYY-YYYY' (e.g. '2026-2027')
  if (!/^\d{4}-\d{4}$/.test(fy)) return fy;
  const a = fy.slice(0, 4);
  const b = fy.slice(5, 9);
  switch (fmt) {
    case 'YY-YY':     return `${a.slice(2)}-${b.slice(2)}`;
    case 'YYYY-YY':   return `${a}-${b.slice(2)}`;
    case 'YYYY-YYYY': return fy;
    case 'YYYY':      return a;
  }
};

const previewNumber = (s: NumberingSetting, fy: string, nextSeq: number): string => {
  const padded = String(nextSeq).padStart(s.padding, '0');
  return s.include_fy
    ? `${s.prefix}${s.separator}${formatFY(fy, s.fy_format)}${s.separator}${padded}`
    : `${s.prefix}${s.separator}${padded}`;
};

const currentFiscalYear = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return m >= 4 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
};

function NumberSequencesSection({ companyId }: { companyId?: string }) {
  const [rows, setRows] = useState<NumberingSetting[]>([]);
  const [lastSeqByType, setLastSeqByType] = useState<Record<DocType, number>>({} as Record<DocType, number>);
  const [collisionByType, setCollisionByType] = useState<Record<DocType, boolean>>({} as Record<DocType, boolean>);
  const [docsInCurrentFY, setDocsInCurrentFY] = useState<number>(0);
  const [originalRows, setOriginalRows] = useState<NumberingSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fy = currentFiscalYear();

  // Initial load: settings + last sequence number per doc_type for current FY
  useEffect(() => {
    if (!companyId) return;
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const data = await apiClient.get<{
          rows: NumberingSetting[];
          lastSeqByType: Record<DocType, number>;
          docsInCurrentFY: number;
        }>('/api/v1/settings/numbering', { companyId, fiscalYear: fy });
        if (!alive) return;
        const sorted = (data.rows ?? []) as NumberingSetting[];
        setRows(sorted);
        setOriginalRows(JSON.parse(JSON.stringify(sorted)));
        setLastSeqByType((data.lastSeqByType ?? {}) as Record<DocType, number>);
        setDocsInCurrentFY(data.docsInCurrentFY ?? 0);
      } catch (error) {
        if (!alive) return;
        setError(error instanceof Error ? error.message : 'Failed to load numbering settings');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [companyId, fy]);

  // Whenever rows or lastSeqByType change, check for collisions: the projected
  // next number must not already exist in the corresponding doc table.
  useEffect(() => {
    if (!companyId || rows.length === 0) return;
    let alive = true;
    (async () => {
      try {
        const map = await apiClient.post<Record<DocType, boolean>>('/api/v1/settings/numbering/collisions', {
          companyId,
          fiscalYear: fy,
          rows,
        });
        if (!alive) return;
        setCollisionByType(map);
      } catch {
        if (!alive) return;
        setCollisionByType({} as Record<DocType, boolean>);
      }
    })();
    return () => { alive = false; };
  }, [companyId, rows, lastSeqByType, fy]);

  const update = (idx: number, patch: Partial<NumberingSetting>) => {
    setRows(rs => rs.map((r, i) => i === idx ? { ...r, ...patch } : r));
  };

  const handleSave = async () => {
    if (!companyId) return;
    setSaving(true);
    setError(null);
    try {
      // Validate all
      for (const r of rows) {
        if (!r.prefix.trim()) { setError(`${DOC_LABELS[r.doc_type]} prefix cannot be empty`); return; }
        if (r.padding < 1 || r.padding > 8) { setError(`${DOC_LABELS[r.doc_type]} padding must be between 1 and 8`); return; }
      }
      await apiClient.put('/api/v1/settings/numbering', { companyId, rows });
      setSavedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const showSaved = savedAt > 0 && Date.now() - savedAt < 4000;
  const anyCollision = Object.values(collisionByType).some(Boolean);

  // Has the user changed any field vs the loaded values?
  const isDirty = rows.length > 0 && originalRows.length > 0 && rows.some((r, i) => {
    const o = originalRows[i];
    if (!o) return true;
    return r.prefix !== o.prefix || r.separator !== o.separator
        || r.include_fy !== o.include_fy || r.fy_format !== o.fy_format
        || r.padding !== o.padding;
  });

  // FY-start safety check — Indian FY runs Apr 1 → Mar 31. If today is in April, change is "FY start" (safer)
  const today = new Date();
  const isFyStart = today.getMonth() === 3;  // April (0-indexed)
  const showMidYearWarning = isDirty && !isFyStart && docsInCurrentFY > 0;

  return (
    <div style={{ backgroundColor: '#FFFFFF', borderRadius: 16, border: '1px solid #E5E7EB', padding: 24 }}>
      <div style={{ paddingBottom: 10, borderBottom: '1px solid #F3F4F6', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 style={{ fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>Number Sequences</h2>
        <span style={{ fontSize: 11.5, color: '#9CA3AF' }}>Live preview shown for FY {fy}</span>
      </div>

      {loading && <p style={{ fontSize: 13, color: '#9CA3AF' }}>Loading…</p>}

      {!loading && rows.length === 0 && (
        <p style={{ fontSize: 13, color: '#9CA3AF' }}>
          Numbering settings not initialized. Create your first invoice/bill/receipt to seed defaults — or run the latest migration.
        </p>
      )}

      {!loading && rows.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Best-practice advisory */}
          {showMidYearWarning && (
            <div style={{ backgroundColor: '#FEF4E8', border: '1px solid #f0c89a', borderRadius: 10, padding: '10px 14px', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 14, lineHeight: 1.2 }}>⚠</span>
              <div style={{ fontSize: 12.5, color: '#6B4520', lineHeight: 1.4 }}>
                <strong style={{ color: '#A8560A' }}>Best practice:</strong> change number format only at the start of a fiscal year (April 1).
                You already have <strong>{docsInCurrentFY}</strong> document{docsInCurrentFY === 1 ? '' : 's'} in FY {fy} — a mid-year format change creates a discontinuity in your serial numbers, which auditors and CAs may flag.
                You can still proceed if you have a real reason (e.g. restructure, new GSTIN).
              </div>
            </div>
          )}

          {/* Doc cards (one row per doc type) */}
          {rows.map((r, i) => {
            const nextSeq = (lastSeqByType[r.doc_type] ?? 0) + 1;
            const projected = previewNumber(r, fy, nextSeq);
            const colliding = collisionByType[r.doc_type];
            return (
              <div key={r.id} style={{ border: '1px solid #E5E7EB', borderRadius: 10, padding: '12px 14px', backgroundColor: '#FAFAFA' }}>
                {/* Top: doc name + live preview */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#1A1D23' }}>{DOC_LABELS[r.doc_type]}</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11, color: '#9CA3AF' }}>Next →</span>
                    <span style={{ fontFamily: 'monospace', fontSize: 13.5, color: colliding ? '#C13535' : '#1B4F82', fontWeight: 700 }}>
                      {projected}
                    </span>
                    {colliding && (
                      <span style={{ fontSize: 11.5, color: '#C13535', fontWeight: 600 }}>⚠ Already exists in FY {fy}</span>
                    )}
                  </div>
                </div>

                {/* Controls grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 80px 110px 1.4fr 90px', gap: 10, alignItems: 'end' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 3 }}>Prefix</label>
                    <input
                      value={r.prefix}
                      onChange={e => update(i, { prefix: e.target.value })}
                      maxLength={20}
                      className={inputClass}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 3 }}>Sep</label>
                    <select
                      value={r.separator}
                      onChange={e => update(i, { separator: e.target.value as Separator })}
                      className={selectClass}
                      style={{ textAlign: 'center' }}
                    >
                      <option value="-">-</option>
                      <option value="/">/</option>
                      <option value="_">_</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 3 }}>Include FY</label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#1A1D23', cursor: 'pointer', height: 36, paddingLeft: 4 }}>
                      <input type="checkbox" checked={r.include_fy} onChange={e => update(i, { include_fy: e.target.checked })} />
                      {r.include_fy ? 'Yes' : 'No'}
                    </label>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 3 }}>FY Format</label>
                    <select
                      value={r.fy_format}
                      onChange={e => update(i, { fy_format: e.target.value as FYFormat })}
                      className={selectClass}
                      disabled={!r.include_fy}
                      style={{ opacity: r.include_fy ? 1 : 0.5, cursor: r.include_fy ? 'pointer' : 'not-allowed' }}
                    >
                      <option value="YY-YY">25-26</option>
                      <option value="YYYY-YY">2025-26</option>
                      <option value="YYYY-YYYY">2025-2026</option>
                      <option value="YYYY">2025</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 3 }}>Padding</label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={r.padding}
                      onChange={e => update(i, { padding: Number(e.target.value) })}
                      className={inputClass}
                      style={{ textAlign: 'right' }}
                    />
                  </div>
                </div>
              </div>
            );
          })}

          {error && (
            <div style={{ backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, padding: '8px 12px', fontSize: 12.5, color: '#C13535' }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 }}>
            <p style={{ fontSize: 11.5, color: '#9CA3AF', maxWidth: 520 }}>
              Changes apply to <strong>future</strong> documents only. Existing invoice/bill numbers stay as-is. Sequence counter is preserved per fiscal year.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {showSaved && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#1A6B4A', fontWeight: 500 }}>
                  <Check size={14} /> Saved
                </span>
              )}
              <Button onClick={handleSave} loading={saving} disabled={anyCollision}>Save Changes</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
