'use client';
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { TypeToggle } from '@/components/ui/TypeToggle';
import { FormField, inputClass, selectClass } from '@/components/ui/FormField';
import { VendorPicker } from '@/components/ui/VendorPicker';
import { usePaymentStore } from '@/store/usePaymentStore';
import { useBillStore } from '@/store/useBillStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { todayISO, formatCurrency } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import type { NewPaymentForm, Bill, PaymentType } from '@/types';

const schema = z.object({
  payment_type: z.enum(['bill', 'standalone']),
  date: z.string().min(1, 'Required'),
  vendor_id: z.string().nullable().optional(),
  vendor_name: z.string().min(1, 'Required'),
  vendor_gstin: z.string().nullable().optional(),
  bill_id: z.string().nullable().optional(),
  narration: z.string().nullable().optional(),
  amount: z.number().min(0.01, 'Amount is required'),
  payment_mode: z.enum(['NEFT', 'IMPS', 'UPI', 'Cash', 'Cheque']),
  reference_number: z.string().nullable().optional(),
  tds_amount: z.number().optional(),
});

interface Props {
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
  prefilledBill?: Bill;
}

export function NewPaymentModal({ isOpen, onClose, companyId, prefilledBill }: Props) {
  const { createPayment } = usePaymentStore();
  const { bills, fetchBills } = useBillStore();
  const { company } = useCompanyStore();
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [paymentType, setPaymentType] = useState<PaymentType>(prefilledBill ? 'bill' : 'bill');

  const { register, handleSubmit, watch, setValue, formState: { errors }, reset } = useForm<NewPaymentForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      payment_type: 'bill',
      date: todayISO(),
      vendor_id: prefilledBill?.vendor_id,
      vendor_name: prefilledBill?.vendor_name ?? '',
      vendor_gstin: prefilledBill?.vendor_gstin ?? '',
      bill_id: prefilledBill?.id ?? '',
      amount: prefilledBill ? (prefilledBill.total_amount - prefilledBill.paid_amount) : 0,
      payment_mode: 'NEFT',
      tds_amount: 0,
    },
  });

  useEffect(() => {
    if (isOpen && companyId) fetchBills(companyId);
  }, [isOpen, companyId, fetchBills]);

  useEffect(() => {
    if (prefilledBill) {
      setPaymentType('bill');
      setValue('payment_type', 'bill');
      setValue('vendor_id', prefilledBill.vendor_id);
      setValue('vendor_name', prefilledBill.vendor_name);
      setValue('vendor_gstin', prefilledBill.vendor_gstin);
      setValue('bill_id', prefilledBill.id);
      setValue('amount', prefilledBill.total_amount - prefilledBill.paid_amount);
    }
  }, [prefilledBill, setValue]);

  const selectedBillId = watch('bill_id');
  const selectedVendorId = watch('vendor_id');
  const amount = watch('amount') || 0;
  const tds = watch('tds_amount') || 0;
  const net = amount - tds;

  // Strict filter: only bills linked to the selected vendor via vendor_id.
  // Legacy bills without vendor_id are intentionally hidden.
  const unpaidBills = bills.filter(
    b => b.status !== 'Paid' && !!selectedVendorId && b.vendor_id === selectedVendorId
  );

  const handleTypeChange = (v: 'invoice' | 'standalone' | 'bill') => {
    const t = v as PaymentType;
    setPaymentType(t);
    setValue('payment_type', t);
  };

  const handleBillSelect = (billId: string) => {
    setValue('bill_id', billId);
    const bill = bills.find(b => b.id === billId);
    if (bill) {
      setValue('vendor_id', bill.vendor_id);
      setValue('vendor_name', bill.vendor_name);
      setValue('vendor_gstin', bill.vendor_gstin);
      setValue('amount', bill.total_amount - bill.paid_amount);
    }
  };

  const handleClose = () => {
    reset();
    setPaymentType('bill');
    setSubmitError(null);
    onClose();
  };

  const onSubmit = async (data: NewPaymentForm) => {
    if (!companyId) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await createPayment({ ...data, payment_type: paymentType }, companyId);
      handleClose();
    } catch (e) {
      console.error('[NewPaymentModal] save failed:', e);
      setSubmitError(e instanceof Error ? e.message : 'Failed to save payment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="New Payment"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose}>Cancel</Button>
          <Button loading={saving} onClick={handleSubmit(onSubmit)}>Save Payment</Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit(onSubmit)}>
        <TypeToggle
          value={paymentType}
          onChange={handleTypeChange}
          options={[
            { value: 'bill', label: 'Against Bill' },
            { value: 'standalone', label: 'Standalone / Advance' },
          ]}
        />

        <FormField label="Date" required error={errors.date?.message}>
          <input type="date" {...register('date')} className={inputClass} />
        </FormField>

        <FormField label="Vendor" required error={errors.vendor_name?.message}>
          <VendorPicker
            companyId={companyId}
            value={{ id: watch('vendor_id') ?? undefined, name: watch('vendor_name') ?? '', gstin: watch('vendor_gstin') ?? undefined }}
            onChange={v => {
              const prevId = watch('vendor_id');
              setValue('vendor_id', v.id, { shouldValidate: false });
              setValue('vendor_name', v.name, { shouldValidate: true });
              setValue('vendor_gstin', v.gstin, { shouldValidate: false });
              // Clear the selected bill if the vendor changed
              if (v.id !== prevId) setValue('bill_id', '');
            }}
            defaultState={company?.state ?? undefined}
          />
        </FormField>

        {paymentType === 'bill' && (
          <FormField label="Bill" error={errors.bill_id?.message}>
            <select
              value={selectedBillId ?? ''}
              onChange={e => handleBillSelect(e.target.value)}
              className={selectClass}
              disabled={!selectedVendorId}
            >
              <option value="">
                {!selectedVendorId
                  ? 'Pick a vendor first…'
                  : unpaidBills.length === 0
                    ? 'No unpaid bills for this vendor'
                    : 'Select bill...'}
              </option>
              {unpaidBills.map(bill => (
                <option key={bill.id} value={bill.id}>
                  {bill.bill_number} — {bill.vendor_name} — Balance: {formatCurrency(bill.total_amount - bill.paid_amount)}
                </option>
              ))}
            </select>
          </FormField>
        )}

        {paymentType === 'standalone' && (
          <FormField label="Narration / Purpose" error={errors.narration?.message}>
            <input {...register('narration')} className={inputClass} placeholder="e.g. Rent, Salary, Advance to vendor" />
          </FormField>
        )}

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Amount (₹)" required error={errors.amount?.message}>
            <input
              type="number"
              step="0.01"
              {...register('amount', { valueAsNumber: true })}
              className={inputClass + ' font-mono'}
              placeholder="0"
            />
          </FormField>
          <FormField label="TDS Deducted (₹)" error={errors.tds_amount?.message}>
            <input
              type="number"
              step="0.01"
              {...register('tds_amount', { valueAsNumber: true })}
              className={inputClass + ' font-mono'}
              placeholder="0"
            />
          </FormField>
        </div>

        {amount > 0 && tds > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#FDF0EF', border: '1px solid #f0b8b8', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5 }}>
            <span style={{ color: '#6B7280', fontWeight: 500 }}>Net Paid</span>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#C13535' }}>{formatCurrency(net)}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Payment Mode" required>
            <select {...register('payment_mode')} className={selectClass}>
              {['NEFT', 'IMPS', 'UPI', 'Cash', 'Cheque'].map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Ref / UTR Number">
            <input {...register('reference_number')} className={inputClass + ' font-mono'} placeholder="UTR / Ref" />
          </FormField>
        </div>

        {submitError && (
          <div style={{ backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5, color: '#C13535' }}>
            {submitError}
          </div>
        )}
      </form>
    </Modal>
  );
}
