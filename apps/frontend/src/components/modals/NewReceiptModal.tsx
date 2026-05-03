'use client';
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { TypeToggle } from '@/components/ui/TypeToggle';
import { FormField, inputClass, selectClass } from '@/components/ui/FormField';
import { CustomerPicker } from '@/components/ui/CustomerPicker';
import { useReceiptStore } from '@/store/useReceiptStore';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { todayISO, formatCurrency } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import type { NewReceiptForm, Invoice, ReceiptType } from '@/types';

const schema = z.object({
  receipt_type: z.enum(['invoice', 'standalone']),
  date: z.string().min(1, 'Required'),
  customer_id: z.string().nullable().optional(),
  customer_name: z.string().min(1, 'Required'),
  customer_gstin: z.string().nullable().optional(),
  invoice_id: z.string().nullable().optional(),
  narration: z.string().nullable().optional(),
  amount: z.number({ message: 'Enter a valid amount' })
    .positive('Amount must be greater than zero'),
  payment_mode: z.enum(['NEFT', 'IMPS', 'UPI', 'Cash', 'Cheque']),
  reference_number: z.string().nullable().optional(),
  tds_amount: z.number().min(0, 'TDS cannot be negative').optional(),
}).refine(
  d => (d.tds_amount ?? 0) <= d.amount,
  { message: 'TDS cannot exceed the receipt amount', path: ['tds_amount'] }
);

interface Props {
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
  prefilledInvoice?: Invoice;
}

export function NewReceiptModal({ isOpen, onClose, companyId, prefilledInvoice }: Props) {
  const { createReceipt } = useReceiptStore();
  const { invoices, fetchInvoices } = useInvoiceStore();
  const { company } = useCompanyStore();
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receiptType, setReceiptType] = useState<ReceiptType>(prefilledInvoice ? 'invoice' : 'standalone');

  const { register, handleSubmit, watch, setValue, formState: { errors }, reset } = useForm<NewReceiptForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      receipt_type: 'invoice',
      date: todayISO(),
      customer_id: prefilledInvoice?.customer_id,
      customer_name: prefilledInvoice?.customer_name ?? '',
      customer_gstin: prefilledInvoice?.customer_gstin ?? '',
      invoice_id: prefilledInvoice?.id ?? '',
      amount: prefilledInvoice ? Math.round(prefilledInvoice.total_amount - prefilledInvoice.received_amount - (prefilledInvoice.credited_amount ?? 0)) : 0,
      payment_mode: 'NEFT',
      tds_amount: 0,
    },
  });

  useEffect(() => {
    if (isOpen && companyId) fetchInvoices(companyId);
  }, [isOpen, companyId, fetchInvoices]);

  useEffect(() => {
    if (prefilledInvoice) {
      setReceiptType('invoice');
      setValue('receipt_type', 'invoice');
      setValue('customer_id', prefilledInvoice.customer_id);
      setValue('customer_name', prefilledInvoice.customer_name);
      setValue('customer_gstin', prefilledInvoice.customer_gstin);
      setValue('invoice_id', prefilledInvoice.id);
      setValue('amount', Math.round(prefilledInvoice.total_amount - prefilledInvoice.received_amount - (prefilledInvoice.credited_amount ?? 0)));
    }
  }, [prefilledInvoice, setValue]);

  const selectedInvoiceId = watch('invoice_id');
  const selectedCustomerId = watch('customer_id');
  const amount = watch('amount') || 0;
  const tds = watch('tds_amount') || 0;
  const net = amount - tds;

  // BUG-06: Overpayment detection
  const selectedInvoice = invoices.find(i => i.id === selectedInvoiceId);
  const invoiceBalance = selectedInvoice
    ? Math.round(selectedInvoice.total_amount - selectedInvoice.received_amount - (selectedInvoice.credited_amount ?? 0))
    : null;
  const overpayBy = invoiceBalance !== null && amount > invoiceBalance
    ? amount - invoiceBalance
    : 0;
  const isGrossOverpay = invoiceBalance !== null && amount > invoiceBalance * 10;

  // Strict filter: only invoices linked to the selected customer via customer_id.
  // Legacy invoices without customer_id are intentionally hidden.
  const unpaidInvoices = invoices.filter(
    i => i.status !== 'Paid' && i.status !== 'Draft' && !!selectedCustomerId && i.customer_id === selectedCustomerId
  );

  const handleTypeChange = (v: 'invoice' | 'standalone' | 'bill') => {
    const t = v as ReceiptType;
    setReceiptType(t);
    setValue('receipt_type', t);
  };

  const handleInvoiceSelect = (invoiceId: string) => {
    setValue('invoice_id', invoiceId);
    const inv = invoices.find(i => i.id === invoiceId);
    if (inv) {
      setValue('customer_id', inv.customer_id);
      setValue('customer_name', inv.customer_name);
      setValue('customer_gstin', inv.customer_gstin);
      setValue('amount', Math.round(inv.total_amount - inv.received_amount - (inv.credited_amount ?? 0)));
    }
  };

  const handleClose = () => {
    reset();
    setReceiptType('invoice');
    setSubmitError(null);
    onClose();
  };

  const onSubmit = async (data: NewReceiptForm) => {
    if (!companyId) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await createReceipt({ ...data, receipt_type: receiptType }, companyId);
      handleClose();
    } catch (e) {
      console.error('[NewReceiptModal] save failed:', e);
      const msg = e instanceof Error ? e.message : 'Failed to save receipt';
      setSubmitError(msg);
    } finally {
      setSaving(false);
    }
  };

  const onInvalid = (errs: typeof errors) => {
    const list = Object.entries(errs)
      .map(([k, v]) => (v as { message?: string })?.message ?? k)
      .filter(Boolean);
    console.warn('[NewReceiptModal] validation failed:', errs);
    setSubmitError(
      list.length
        ? `Please fix: ${list.join(' · ')}`
        : 'Some fields have errors — check the highlighted fields.'
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="New Receipt"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose}>Cancel</Button>
          <Button loading={saving} disabled={isGrossOverpay} onClick={handleSubmit(onSubmit, onInvalid)}>Save Receipt</Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit(onSubmit, onInvalid)}>
        <TypeToggle
          value={receiptType}
          onChange={handleTypeChange}
          options={[
            { value: 'invoice', label: 'Against Invoice' },
            { value: 'standalone', label: 'Standalone / Advance' },
          ]}
        />

        <FormField label="Date" required error={errors.date?.message}>
          <input type="date" {...register('date')} className={inputClass} />
        </FormField>

        <FormField label="Customer" required error={errors.customer_name?.message}>
          <CustomerPicker
            companyId={companyId}
            value={{ id: watch('customer_id') ?? undefined, name: watch('customer_name') ?? '', gstin: watch('customer_gstin') ?? undefined }}
            onChange={c => {
              const prevId = watch('customer_id');
              setValue('customer_id', c.id, { shouldValidate: false });
              setValue('customer_name', c.name, { shouldValidate: true });
              setValue('customer_gstin', c.gstin, { shouldValidate: false });
              if (c.id !== prevId) setValue('invoice_id', '');
            }}
            defaultState={company?.state ?? undefined}
          />
        </FormField>

        {receiptType === 'invoice' && (
          <FormField label="Invoice" error={errors.invoice_id?.message}>
            <select
              value={selectedInvoiceId ?? ''}
              onChange={e => handleInvoiceSelect(e.target.value)}
              className={selectClass}
              disabled={!selectedCustomerId}
            >
              <option value="">
                {!selectedCustomerId
                  ? 'Pick a customer first…'
                  : unpaidInvoices.length === 0
                    ? 'No unpaid invoices for this customer'
                    : 'Select invoice...'}
              </option>
              {unpaidInvoices.map(inv => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoice_number} — {inv.customer_name} — Balance: {formatCurrency(inv.total_amount - inv.received_amount - (inv.credited_amount ?? 0))}
                </option>
              ))}
            </select>
          </FormField>
        )}

        {receiptType === 'standalone' && (
          <FormField label="Narration / Purpose" error={errors.narration?.message}>
            <input {...register('narration')} className={inputClass} placeholder="e.g. Advance payment, Security deposit" />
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#EAF4EF', border: '1px solid #b2d8c5', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5 }}>
            <span style={{ color: '#6B7280', fontWeight: 500 }}>Net Received</span>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#1A6B4A' }}>{formatCurrency(net)}</span>
          </div>
        )}

        {/* BUG-06: Overpayment feedback */}
        {isGrossOverpay && (
          <div style={{ backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5, color: '#C13535' }}>
            Amount is {Math.round(amount / (invoiceBalance || 1))}× the invoice balance. Check for a typo before saving.
          </div>
        )}
        {!isGrossOverpay && overpayBy > 0 && (
          <div style={{ backgroundColor: '#FEF4E8', border: '1px solid #f0c89a', borderRadius: 8, padding: '8px 12px', fontFamily: SANS, fontSize: 12.5, color: '#A8560A' }}>
            Receipt exceeds invoice balance by ₹{Math.round(overpayBy).toLocaleString('en-IN')}. Excess will be recorded as advance.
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
