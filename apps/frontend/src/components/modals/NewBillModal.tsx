'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { FormField, inputClass, selectClass } from '@/components/ui/FormField';
import { VendorPicker } from '@/components/ui/VendorPicker';
import { useBillStore } from '@/store/useBillStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { calculateBillGST } from '@/lib/gstCalculator';
import { todayISO, futureDateISO, formatCurrency } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import type { NewBillForm, GSTType } from '@/types';

const GL_ACCOUNTS = [
  'Purchases / Cost of Goods',
  'Raw Materials',
  'Office Supplies',
  'Freight & Transport',
  'Professional Fees',
  'Rent',
  'Utilities',
  'Fixed Assets',
];

const GST_RATES = [0, 5, 12, 18, 28];

const schema = z.object({
  vendor_id: z.string().optional(),
  vendor_name: z.string().min(1, 'Required'),
  vendor_gstin: z.string().optional(),
  date: z.string().min(1, 'Required'),
  due_date: z.string().optional(),
  gl_account: z.string().min(1, 'Required'),
  gst_type: z.enum(['CGST+SGST', 'IGST', 'None']),
  gst_rate: z.number(),
  taxable_amount: z.number().min(0, 'Required'),
  notes: z.string().optional(),
});

interface Props {
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
}

export function NewBillModal({ isOpen, onClose, companyId }: Props) {
  const { createBill } = useBillStore();
  const { company } = useCompanyStore();
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { register, handleSubmit, watch, setValue, formState: { errors }, reset } = useForm<NewBillForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      vendor_id: undefined,
      vendor_name: '',
      vendor_gstin: '',
      date: todayISO(),
      due_date: futureDateISO(30),
      gl_account: 'Purchases / Cost of Goods',
      gst_type: 'CGST+SGST',
      gst_rate: 18,
      taxable_amount: 0,
    },
  });

  const gstType = watch('gst_type') as GSTType;
  const gstRate = watch('gst_rate');
  const taxableAmount = watch('taxable_amount') || 0;

  const gst = calculateBillGST(taxableAmount, gstRate, gstType);

  const handleClose = () => { reset(); setSubmitError(null); onClose(); };

  const onSubmit = async (data: NewBillForm) => {
    if (!companyId) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await createBill(data, companyId);
      handleClose();
    } catch (e) {
      console.error('[NewBillModal] save failed:', e);
      setSubmitError(e instanceof Error ? e.message : 'Failed to save bill');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="New Bill"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose}>Cancel</Button>
          <Button loading={saving} onClick={handleSubmit(onSubmit)}>Save Bill</Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit(onSubmit)}>
        <FormField label="Vendor" required error={errors.vendor_name?.message}>
          <VendorPicker
            companyId={companyId}
            value={{ id: watch('vendor_id'), name: watch('vendor_name') ?? '', gstin: watch('vendor_gstin') }}
            onChange={v => {
              setValue('vendor_id', v.id, { shouldValidate: false });
              setValue('vendor_name', v.name, { shouldValidate: true });
              setValue('vendor_gstin', v.gstin, { shouldValidate: false });
            }}
            defaultState={company?.state ?? undefined}
          />
        </FormField>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Bill Date" required error={errors.date?.message}>
            <input type="date" {...register('date')} className={inputClass} />
          </FormField>
          <FormField label="Due Date" error={errors.due_date?.message}>
            <input type="date" {...register('due_date')} className={inputClass} />
          </FormField>
        </div>

        <FormField label="GL Account" required error={errors.gl_account?.message}>
          <select {...register('gl_account')} className={selectClass}>
            {GL_ACCOUNTS.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </FormField>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="GST Type" required>
            <select {...register('gst_type')} className={selectClass}>
              <option value="CGST+SGST">CGST + SGST</option>
              <option value="IGST">IGST</option>
              <option value="None">None (Exempt)</option>
            </select>
          </FormField>
          <FormField label="GST Rate" required>
            <select {...register('gst_rate', { valueAsNumber: true })} className={selectClass}>
              {GST_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
            </select>
          </FormField>
        </div>

        <FormField label="Taxable Amount (₹)" required error={errors.taxable_amount?.message}>
          <input
            type="number"
            step="0.01"
            {...register('taxable_amount', { valueAsNumber: true })}
            className={inputClass + ' font-mono'}
            placeholder="0"
          />
        </FormField>

        {/* GST Breakdown */}
        {taxableAmount > 0 && (
          <div style={{ backgroundColor: '#F7F8FA', border: '1px solid #E5E7EB', borderRadius: 8, padding: 12, fontFamily: SANS, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#6B7280' }}>
              <span>Taxable Amount</span>
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>{formatCurrency(taxableAmount)}</span>
            </div>
            {gstType === 'CGST+SGST' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF' }}>
                  <span>CGST ({gstRate / 2}%)</span>
                  <span style={{ fontSize: 13.5 }}>{formatCurrency(gst.cgst)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF' }}>
                  <span>SGST ({gstRate / 2}%)</span>
                  <span style={{ fontSize: 13.5 }}>{formatCurrency(gst.sgst)}</span>
                </div>
              </>
            )}
            {gstType === 'IGST' && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9CA3AF' }}>
                <span>IGST ({gstRate}%)</span>
                <span style={{ fontSize: 13.5 }}>{formatCurrency(gst.igst)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#1A1D23', borderTop: '1px solid #E5E7EB', paddingTop: 8, marginTop: 2 }}>
              <span>Total Bill Amount</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: '#1A6B4A' }}>{formatCurrency(gst.grandTotal)}</span>
            </div>
          </div>
        )}

        <FormField label="Notes">
          <textarea {...register('notes')} className={inputClass} rows={2} placeholder="Optional notes..." />
        </FormField>

        {submitError && (
          <div style={{ backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5, color: '#C13535' }}>
            {submitError}
          </div>
        )}
      </form>
    </Modal>
  );
}
