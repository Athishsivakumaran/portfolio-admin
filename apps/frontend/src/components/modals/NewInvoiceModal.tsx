'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { X, Plus, Trash2, Info } from 'lucide-react';
import { apiClient } from '@/lib/client/api';
import { useInvoiceStore, DuplicateInvoiceNumberError } from '@/store/useInvoiceStore';
import { useCompanyStore } from '@/store/useCompanyStore';
import { numberToWords } from '@/lib/numberToWords';
import { todayISO, futureDateISO } from '@/lib/formatters';
import { SANS } from '@/lib/fonts';
import type { Customer, Invoice, InvoiceStatus } from '@/types';

// ─── Constants ────────────────────────────────────────────────────────────────

const INDIAN_STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh',
  'Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka',
  'Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram',
  'Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana',
  'Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu',
  'Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry',
];

const GST_RATES = [0, 5, 12, 18, 28];
const PAYMENT_TERMS = ['Net 30 days','Net 15 days','Net 7 days','Due on receipt','50% advance','Custom'];

// ─── Form schema ──────────────────────────────────────────────────────────────

const UNIT_OPTIONS = ['NOS', 'KGS', 'PCS', 'MTR', 'LTR', 'SQM', 'BOX', 'SET', 'PKT', 'Other'];

// Indian phone: 10 digits starting 6-9, optional +91/91/0 prefix. Spaces/dashes stripped.
const isValidPhone = (v: string) =>
  /^(\+91|91|0)?[6-9]\d{9}$/.test(v.replace(/[\s-]/g, ''));
const isValidEmail = (v: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

const lineItemSchema = z.object({
  description: z.string(),
  hsn_sac: z.string().optional(),
  unit: z.string().optional(),
  quantity: z.number().min(0),
  rate: z.number().min(0),
  discount_percent: z.number().min(0).max(100),
  amount: z.number(),
  // PHASE 4: per-line GST rate (0, 5, 12, 18, 28)
  gst_rate: z.number(),
});

const schema = z.object({
  customer_name: z.string().min(2, 'Enter at least 2 characters'),
  customer_id: z.string().optional(),
  customer_gstin: z.string().optional().refine(
    v => {
      const t = (v ?? '').trim().toUpperCase();
      // Empty OR short (legacy/partial): allow. Only enforce strict format on full 15-char input.
      return t.length !== 15 || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(t);
    },
    { message: 'Invalid GSTIN format (15 chars: 33ABCDE1234F1Z5)' }
  ),
  customer_phone: z.string().optional().refine(
    v => !v || !v.trim() || isValidPhone(v.trim()),
    { message: 'Invalid phone (10 digits, with optional +91/0 prefix)' }
  ),
  customer_email: z.string().optional().refine(
    v => !v || !v.trim() || isValidEmail(v.trim()),
    { message: 'Invalid email format' }
  ),
  invoice_date: z.string().min(1, 'Date required'),
  due_date: z.string(),
  payment_terms: z.string(),
  place_of_supply: z.string().min(1, 'Place of supply required'),
  gst_rate: z.number().optional(),  // PHASE 4: deprecated at invoice level, kept for backward compat
  reference_number: z.string().optional(),
  line_items: z.array(lineItemSchema).min(1),
  notes: z.string().optional(),
  shipping_address: z.string().optional(),  // BUG FIX v2 #5
}).refine(
  d => !d.due_date || !d.invoice_date || d.due_date >= d.invoice_date,
  { message: 'Due date cannot be before the invoice date', path: ['due_date'] }
);

type FormValues = z.infer<typeof schema>;

// ─── Style helpers ────────────────────────────────────────────────────────────

const inp: React.CSSProperties = {
  width: '100%', fontFamily: SANS, fontSize: 13, padding: '8px 10px',
  border: '1px solid #E5E7EB', borderRadius: 10, outline: 'none',
  backgroundColor: '#FFF', color: '#1A1D23', boxSizing: 'border-box',
};
const inpRO: React.CSSProperties = { ...inp, backgroundColor: '#F7F8FA', color: '#6B7280', cursor: 'default' };
const lbl: React.CSSProperties = {
  display: 'block', fontFamily: SANS, fontSize: 11, fontWeight: 600,
  color: '#6B7280', marginBottom: 5, letterSpacing: '0.2px',
};
const errTxt: React.CSSProperties = { fontFamily: SANS, fontSize: 11, color: '#C13535', marginTop: 3 };
const sectionHdr: React.CSSProperties = {
  fontFamily: SANS, fontSize: 10.5, fontWeight: 700, color: '#9CA3AF',
  textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 10,
  paddingBottom: 6, borderBottom: '1px solid #F0EEE8', display: 'block',
};

// PHASE 6: Show empty string when numeric value is 0 or missing
const showIfNonzero = (v: number | string | null | undefined): string => {
  if (v === null || v === undefined || v === '' || v === 0) return '';
  return String(v);
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
  editInvoice?: Invoice;
}

// ─── Main component ───────────────────────────────────────────────────────────

export function NewInvoiceModal({ isOpen, onClose, companyId, editInvoice }: Props) {
  const { createInvoice, updateInvoiceFull } = useInvoiceStore();
  const { company } = useCompanyStore();
  const companyState = company?.state ?? 'Tamil Nadu';

  // Animation
  const [mounted, setMounted] = useState(false);

  // Saving states
  const [saving, setSaving] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Customer typeahead
  const [customerSearch, setCustomerSearch] = useState('');
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [customerResults, setCustomerResults] = useState<Customer[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [customerFromDB, setCustomerFromDB] = useState(false);
  // BUG FIX v2 #3: Track selected customer's address for display
  const [selectedCustomerAddress, setSelectedCustomerAddress] = useState('');
  const [selectedCustomerCity, setSelectedCustomerCity] = useState('');
  // BUG FIX v2 #5: Ship-to toggle. Default: same as bill to.
  const [shipToDifferent, setShipToDifferent] = useState(false);
  const customerInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Logistics / transport
  const [logisticsOpen, setLogisticsOpen] = useState(false);
  const [logistics, setLogistics] = useState({
    delivery_note: '', dispatched_through: '', motor_vehicle_no: '',
    destination: '', terms_of_delivery: '', buyers_order_no: '',
  });
  const logisticsFilled = Object.values(logistics).filter(v => v.trim()).length;

  // Prepared by (free text)
  const [preparedBy, setPreparedBy] = useState<string>('');

  // Inline add-customer form (also used for editing)
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [editingCustomerMode, setEditingCustomerMode] = useState(false); // true = edit existing, false = add new
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [newCust, setNewCust] = useState({ name: '', gstin: '', state: companyState, phone: '', email: '', address: '', city: '' });
  const [custSaving, setCustSaving] = useState(false);
  const [custError, setCustError] = useState('');

  // RHF
  const {
    register, watch, setValue, control, getValues,
    formState: { errors }, reset, setError, trigger,
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      invoice_date: todayISO(),
      due_date: futureDateISO(30),
      payment_terms: 'Net 30 days',
      place_of_supply: companyState,
      // PHASE 4+6: gst_rate moved to per-line; quantity starts at 0 (empty field)
      line_items: [{ description: '', hsn_sac: '', unit: 'NOS', quantity: 0, rate: 0, discount_percent: 0, amount: 0, gst_rate: 18 }],
      notes: '',
      shipping_address: '',  // BUG FIX v2 #5
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'line_items' });

  const lineItems    = watch('line_items') ?? [];
  const placeOfSupply = watch('place_of_supply') ?? '';
  const isIntrastate  = !!placeOfSupply && placeOfSupply === companyState;

  // PHASE 4: Live totals with per-line GST rates
  let subtotal = 0;
  let totalDiscount = 0;
  let taxableAmount = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  for (const li of lineItems) {
    const q = li.quantity || 0;
    const r = li.rate || 0;
    const d = li.discount_percent || 0;
    const g = li.gst_rate ?? 18;
    const gross = q * r;
    const disc = gross * (d / 100);
    const lineTaxable = gross - disc;
    const lineGst = lineTaxable * (g / 100);

    subtotal += gross;
    totalDiscount += disc;
    taxableAmount += lineTaxable;

    if (isIntrastate) {
      cgst += lineGst / 2;
      sgst += lineGst / 2;
    } else {
      igst += lineGst;
    }
  }

  const gstAmount  = cgst + sgst + igst;
  const grandTotal = taxableAmount + gstAmount;

  // For the GST hint bar (displays rate info)
  const allGstRates = [...new Set(lineItems.map(li => li.gst_rate ?? 18))].sort((a, b) => a - b);
  const mixedRates = allGstRates.length > 1;

  const refreshCustomers = useCallback(async () => {
    try {
      const customers = await apiClient.get<Customer[]>('/api/v1/customers', { companyId });
      setAllCustomers(customers ?? []);
      return customers ?? [];
    } catch {
      setAllCustomers([]);
      return [];
    }
  }, [companyId]);

  const handleClose = useCallback(() => {
    reset();
    setCustomerSearch('');
    setCustomerFromDB(false);
    setDropdownOpen(false);
    setAddingCustomer(false);
    setEditingCustomerMode(false);
    setEditingCustomerId(null);
    setPreparedBy('');
    setSaveError('');
    setLogisticsOpen(false);
    setLogistics({ delivery_note: '', dispatched_through: '', motor_vehicle_no: '', destination: '', terms_of_delivery: '', buyers_order_no: '' });
    // BUG FIX v2 #3 + #5: Clear address tracking
    setSelectedCustomerAddress('');
    setSelectedCustomerCity('');
    setShipToDifferent(false);
    onClose();
  }, [reset, onClose]);

  // ─── Effects ───────────────────────────────────────────────────────────────

  // Pre-fill Prepared By when editing
  useEffect(() => {
    if (isOpen && editInvoice) {
      setPreparedBy(editInvoice.prepared_by_name ?? '');
    }
    if (!isOpen) setPreparedBy('');
  }, [isOpen, editInvoice]);

  // Modal open: animation, autofocus
  useEffect(() => {
    if (isOpen) {
      void refreshCustomers();
      requestAnimationFrame(() => setMounted(true));
      setTimeout(() => customerInputRef.current?.focus(), 80);
    } else {
      setMounted(false);
    }
  }, [isOpen, companyId, refreshCustomers]);

  // Update place_of_supply default when company loads
  useEffect(() => {
    if (company?.state && !getValues('place_of_supply')) {
      setValue('place_of_supply', company.state);
    }
  }, [company?.state, getValues, setValue]);

  // PHASE 1: Populate form when editing an existing invoice.
  // Wraps logic in async `hydrate()` so we can re-fetch line_items if they're
  // missing from the cached editInvoice before populating the form.
  useEffect(() => {
    if (isOpen && editInvoice) {
      const hydrate = async () => {
        let sourceInvoice = editInvoice;

        // PHASE 1: If line_items are missing from the cached editInvoice,
        // re-fetch them explicitly before populating the form.
        if (!sourceInvoice.line_items || sourceInvoice.line_items.length === 0) {
          try {
            const data = await apiClient.get<Invoice & { line_items?: Invoice['line_items'] }>(`/api/v1/invoices/${sourceInvoice.id}`);
            if (data.line_items && data.line_items.length > 0) {
              sourceInvoice = { ...sourceInvoice, line_items: data.line_items };
            }
          } catch (error) {
            console.error('[edit hydration] could not fetch line items', error);
          }
        }

        const mappedLineItems = (sourceInvoice.line_items ?? []).map(li => ({
          description: li.description,
          hsn_sac: li.hsn_sac ?? '',
          unit: (li as typeof li & { unit?: string }).unit ?? 'NOS',
          quantity: li.quantity,
          rate: li.rate,
          discount_percent: li.discount_percent ?? 0,
          amount: li.amount,
          // PHASE 4: per-line GST rate; fall back to invoice header rate
          gst_rate: li.gst_rate ?? sourceInvoice.gst_rate ?? 18,
        }));

        const applyReset = (phone: string, email: string) => {
          reset({
            customer_name: sourceInvoice.customer_name,
            customer_id: sourceInvoice.customer_id ?? '',
            customer_gstin: sourceInvoice.customer_gstin ?? '',
            customer_phone: phone,
            customer_email: email,
            invoice_date: sourceInvoice.date,
            due_date: sourceInvoice.due_date ?? '',
            payment_terms: sourceInvoice.payment_terms ?? 'Net 30 days',
            place_of_supply: sourceInvoice.place_of_supply ?? companyState,
            reference_number: sourceInvoice.reference_number ?? '',
            line_items: mappedLineItems.length > 0 ? mappedLineItems : [{ description: '', hsn_sac: '', unit: 'NOS', quantity: 0, rate: 0, discount_percent: 0, amount: 0, gst_rate: 18 }],
            notes: sourceInvoice.notes ?? '',
            shipping_address: sourceInvoice.shipping_address ?? '',  // BUG FIX v2 #5
          });
          setCustomerSearch(sourceInvoice.customer_name);
          setCustomerFromDB(!!sourceInvoice.customer_id);
          setLogistics({
            delivery_note: sourceInvoice.delivery_note ?? '',
            dispatched_through: sourceInvoice.dispatched_through ?? '',
            motor_vehicle_no: sourceInvoice.motor_vehicle_no ?? '',
            destination: sourceInvoice.destination ?? '',
            terms_of_delivery: sourceInvoice.terms_of_delivery ?? '',
            buyers_order_no: sourceInvoice.buyers_order_no ?? '',
          });
          // BUG FIX v2 #5: If editing an invoice with a ship-to address, mark toggle on
          setShipToDifferent(!!sourceInvoice.shipping_address);
        };

        if (sourceInvoice.customer_id) {
          const customers = allCustomers.length > 0 ? allCustomers : await refreshCustomers();
          const customer = customers.find(c => c.id === sourceInvoice.customer_id);
          applyReset(customer?.phone ?? '', customer?.email ?? '');
          // BUG FIX v2 #3: Hydrate address state for edit mode
          setSelectedCustomerAddress(customer?.address ?? '');
          setSelectedCustomerCity(customer?.city ?? '');
        } else {
          applyReset('', '');
          setSelectedCustomerAddress('');
          setSelectedCustomerCity('');
        }
      };

      hydrate();
    }
  }, [isOpen, editInvoice, allCustomers, refreshCustomers, companyState, reset]);

  // Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setDropdownOpen(false); handleClose(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, handleClose]);

  // Customer search debounce
  // BUG FIX #4: Skip the search if a customer is already selected from DB.
  useEffect(() => {
    if (customerFromDB) {
      setCustomerResults([]);
      setDropdownOpen(false);
      return;
    }
    if (customerSearch.length < 2) {
      setCustomerResults([]);
      setDropdownOpen(false);
      return;
    }
    const timer = setTimeout(async () => {
      const query = customerSearch.trim().toLowerCase();
      const matches = allCustomers
        .filter(customer => customer.name.toLowerCase().includes(query))
        .slice(0, 8);
      setCustomerResults(matches);
      setDropdownOpen(true);
      setHighlightedIdx(-1);
    }, 300);
    return () => clearTimeout(timer);
  }, [customerSearch, customerFromDB, allCustomers]);

  // Re-compute due_date when invoice date changes
  const watchedDate = watch('invoice_date');
  useEffect(() => {
    const customerId = getValues('customer_id');
    if (!customerId || !watchedDate) return;
    const customer = allCustomers.find(c => c.id === customerId);
    const terms = customer?.payment_terms_days ?? 30;
    const due = new Date(watchedDate);
    due.setDate(due.getDate() + terms);
    setValue('due_date', due.toISOString().slice(0, 10));
  }, [watchedDate, allCustomers]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const selectCustomer = (c: Customer) => {
    setValue('customer_name', c.name);
    setValue('customer_id', c.id);
    setValue('customer_gstin', c.gstin ?? '');
    setValue('customer_phone', c.phone ?? '');
    setValue('customer_email', c.email ?? '');
    // BUG FIX v2 #3: Track address fields for read-only display
    setSelectedCustomerAddress(c.address ?? '');
    setSelectedCustomerCity(c.city ?? '');
    if (c.state) setValue('place_of_supply', c.state);

    const terms = c.payment_terms_days ?? 30;
    const invoiceDate = getValues('invoice_date') || new Date().toISOString().slice(0, 10);
    const due = new Date(invoiceDate);
    due.setDate(due.getDate() + terms);
    setValue('due_date', due.toISOString().slice(0, 10));

    setCustomerSearch(c.name);
    setCustomerFromDB(true);
    setDropdownOpen(false);
    setCustomerResults([]);
    setHighlightedIdx(-1);
    customerInputRef.current?.blur();
  };

  const clearCustomer = () => {
    setCustomerFromDB(false);
    setValue('customer_id', '');
    setValue('customer_gstin', '');
    setValue('customer_phone', '');
    setValue('customer_email', '');
    // BUG FIX v2 #3: Clear address tracking
    setSelectedCustomerAddress('');
    setSelectedCustomerCity('');
  };

  const handleCustomerInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCustomerSearch(val);
    setValue('customer_name', val);
    if (customerFromDB) clearCustomer();
  };

  const handleCustomerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen) return;
    const total = customerResults.length + 1;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx(i => Math.min(i + 1, total - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx(i => Math.max(i - 1, -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIdx >= 0 && highlightedIdx < customerResults.length) {
        selectCustomer(customerResults[highlightedIdx]);
      } else if (highlightedIdx === customerResults.length) {
        setNewCust(c => ({ ...c, name: customerSearch }));
        setAddingCustomer(true);
        setDropdownOpen(false);
      }
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  const handleSaveNewCustomer = async () => {
    if (!newCust.name.trim()) { setCustError('Name is required'); return; }
    if (!newCust.state.trim()) { setCustError('State is required'); return; }
    const gstinVal = newCust.gstin.trim();
    if (gstinVal && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstinVal)) {
      setCustError('Invalid GSTIN format (expected 15 chars, e.g. 33ABCDE1234F1Z5)');
      return;
    }
    const phoneVal = newCust.phone.trim();
    if (phoneVal && !isValidPhone(phoneVal)) {
      setCustError('Invalid phone (10 digits, with optional +91/0 prefix)');
      return;
    }
    const emailVal = newCust.email.trim();
    if (emailVal && !isValidEmail(emailVal)) {
      setCustError('Invalid email format');
      return;
    }
    setCustSaving(true);
    setCustError('');

    const trimmedName = newCust.name.trim();

    if (editingCustomerMode && editingCustomerId) {
      try {
        const data = await apiClient.post<Customer>('/api/v1/customers/upsert', {
          companyId,
          draft: {
            id: editingCustomerId,
            name: trimmedName,
            gstin: newCust.gstin.trim() || null,
            state: newCust.state.trim(),
            phone: newCust.phone.trim() || null,
            email: newCust.email.trim() || null,
            address: newCust.address.trim() || null,
            city: newCust.city.trim() || null,
          },
        });
        await refreshCustomers();
        setCustSaving(false);
        // Refresh displayed address and form fields
        setSelectedCustomerAddress(data.address ?? '');
        setSelectedCustomerCity(data.city ?? '');
        setValue('customer_gstin', data.gstin ?? '');
        setValue('customer_phone', data.phone ?? '');
        setValue('customer_email', data.email ?? '');
        if (data.state) setValue('place_of_supply', data.state);
        setAddingCustomer(false);
        setEditingCustomerMode(false);
        setEditingCustomerId(null);
        setNewCust({ name: '', gstin: '', state: companyState, phone: '', email: '', address: '', city: '' });
      } catch (error) {
        setCustSaving(false);
        setCustError(error instanceof Error ? error.message : 'Failed to update customer');
      }
      return;
    }

    const existing = allCustomers.find(customer =>
      customer.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (existing) {
      setCustSaving(false);
      setCustError(`A customer named "${existing.name}" already exists. Search for them above instead.`);
      return;
    }

    try {
      const data = await apiClient.post<Customer>('/api/v1/customers/upsert', {
        companyId,
        draft: {
          name: trimmedName,
          gstin: newCust.gstin.trim() || null,
          state: newCust.state.trim(),
          phone: newCust.phone.trim() || null,
          email: newCust.email.trim() || null,
          address: newCust.address.trim() || null,
          city: newCust.city.trim() || null,
        },
      });
      await refreshCustomers();
      setCustSaving(false);
      selectCustomer(data);
      setAddingCustomer(false);
      setNewCust({ name: '', gstin: '', state: companyState, phone: '', email: '', address: '', city: '' });
    } catch (error) {
      setCustSaving(false);
      setCustError(error instanceof Error ? error.message : 'Failed to save customer');
    }
  };

  const handlePaymentTerms = (terms: string) => {
    setValue('payment_terms', terms);
    if (terms === 'Custom') return;
    const days = terms === 'Net 15 days' ? 15 : terms === 'Net 7 days' ? 7
      : (terms === 'Due on receipt' || terms === '50% advance') ? 0 : 30;
    setValue('due_date', futureDateISO(days));
  };

  const handleSave = async (status: 'Draft' | 'Pending' | string) => {
    setSaveError('');
    const values = getValues();

    if (!values.customer_name?.trim() || values.customer_name.trim().length < 2) {
      setError('customer_name', { message: 'Enter at least 2 characters' });
      setSaveError('Customer name is required (at least 2 characters).');
      return;
    }

    // BUG-04: Block negative quantities
    const negQty = values.line_items.find(li => li.description.trim() && li.quantity < 0);
    if (negQty) {
      setSaveError(`Quantity cannot be negative ("${negQty.description}"). Use a Credit Note for reversals.`);
      return;
    }

    // BUG-05: Block discount out of range (clamp in onChange should prevent this, but guard at save)
    const badDisc = values.line_items.find(li => (li.discount_percent ?? 0) > 100 || (li.discount_percent ?? 0) < 0);
    if (badDisc) {
      setSaveError(`Discount must be between 0% and 100% ("${badDisc.description}").`);
      return;
    }

    if (status === 'Pending') {
      const valid = await trigger();
      if (!valid) {
        // Run Zod directly because the destructured `errors` is stale right after trigger()
        const parsed = schema.safeParse(values);
        const errs = parsed.success
          ? []
          : parsed.error.issues.map(i => `${i.path.join('.') || '(root)'}: ${i.message}`);
        setSaveError(
          errs.length
            ? `Please fix: ${errs.join(' · ')}`
            : 'Some fields have errors — check the highlighted fields.'
        );
        return;
      }
      const hasItem = values.line_items.some(li => li.description.trim() && li.quantity > 0 && li.rate > 0);
      if (!hasItem || grandTotal <= 0) {
        setSaveError('Add at least one line item with a description and amount greater than zero.');
        return;
      }
    }

    const isSavingDraft = status === 'Draft';
    if (isSavingDraft) setSavingDraft(true); else setSaving(true);


    const formData = {
      customer_name: values.customer_name,
      customer_id: values.customer_id || undefined,
      customer_gstin: values.customer_gstin || undefined,
      invoice_number: undefined,
      date: values.invoice_date,
      due_date: values.due_date || undefined,
      payment_terms: values.payment_terms,
      place_of_supply: values.place_of_supply,
      reference_number: values.reference_number || undefined,
      line_items: values.line_items.map(li => ({
        description: li.description,
        hsn_sac: li.hsn_sac || undefined,
        unit: li.unit || 'NOS',
        quantity: li.quantity,
        rate: li.rate,
        discount_percent: li.discount_percent,
        amount: li.quantity * li.rate * (1 - (li.discount_percent || 0) / 100),
        // PHASE 4: include per-line gst_rate
        gst_rate: li.gst_rate ?? 18,
      })),
      notes: values.notes || undefined,
      // BUG FIX v2 #5: Include shipping_address only if toggle is on
      shipping_address: shipToDifferent && values.shipping_address?.trim()
        ? values.shipping_address.trim()
        : undefined,
      status: status as InvoiceStatus,
      delivery_note: logistics.delivery_note || undefined,
      dispatched_through: logistics.dispatched_through || undefined,
      motor_vehicle_no: logistics.motor_vehicle_no || undefined,
      destination: logistics.destination || undefined,
      terms_of_delivery: logistics.terms_of_delivery || undefined,
      buyers_order_no: logistics.buyers_order_no || undefined,
      prepared_by_name: preparedBy.trim() || undefined,
    };

    try {
      if (editInvoice) {
        await updateInvoiceFull(editInvoice.id, formData, companyId, companyState);
      } else {
        await createInvoice(formData, companyId, companyState);
      }
      handleClose();
    } catch (err) {
      if (err instanceof DuplicateInvoiceNumberError) {
        setSaveError(
          `Invoice number ${err.invoiceNumber} is already in use for this fiscal year. ` +
          `This usually means a concurrent issue just grabbed the number — try saving again.`
        );
        setSavingDraft(false);
        setSaving(false);
        return;
      }
      // PHASE 0: Show the REAL error message instead of a generic one
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Invoice save failed]', err);
      setSaveError(`Failed to save: ${msg}`);
    } finally {
      setSavingDraft(false);
      setSaving(false);
    }
  };

  // ─── GST hint (PHASE 4) ──────────────────────────────────────────────────

  const gstHint = (() => {
    if (allGstRates.length === 0 || (allGstRates.length === 1 && allGstRates[0] === 0)) {
      return { bg: '#F7F8FA', border: '#E5E7EB', color: '#6B7280', text: 'GST exempt supply — no tax will be applied' };
    }
    const ratesText = mixedRates ? `mixed rates (${allGstRates.map(r => r + '%').join(', ')})` : `${allGstRates[0]}%`;
    if (isIntrastate) {
      return { bg: '#EAF4EF', border: '#b2d8c5', color: '#1A6B4A', text: `Same state (${companyState}) → CGST + SGST split per line · ${ratesText}` };
    }
    return { bg: '#EBF2FB', border: '#bdd5ef', color: '#1B4F82', text: `Interstate supply (${placeOfSupply || '—'}) → IGST per line · ${ratesText}` };
  })();

  // ─── Guard ────────────────────────────────────────────────────────────────

  if (!isOpen) return null;

  // ─── Shared input focus handlers ──────────────────────────────────────────

  const onFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    e.currentTarget.style.borderColor = '#1A6B4A';
  };
  const onBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    e.currentTarget.style.borderColor = '#E5E7EB';
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      backgroundColor: `rgba(0,0,0,${mounted ? 0.4 : 0})`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 16,
      transition: 'background-color 0.15s',
    }}
      onClick={e => { if (e.target === e.currentTarget) handleClose(); }}
    >
      <div style={{
        background: '#FFF', borderRadius: 14, maxWidth: 820, width: '100%',
        maxHeight: '92vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 8px 40px rgba(0,0,0,0.16)',
        opacity: mounted ? 1 : 0,
        transform: mounted ? 'translateY(0) scale(1)' : 'translateY(12px) scale(0.98)',
        transition: 'opacity 0.18s ease-out, transform 0.18s ease-out',
      }}>

        {/* ── Header ── */}
        <div style={{
          padding: '16px 24px', borderBottom: '1px solid #E5E7EB',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontFamily: SANS, fontSize: 15, fontWeight: 700, color: '#1A1D23', letterSpacing: '-0.2px' }}>
              {editInvoice ? 'Edit Invoice' : 'New Invoice'}
            </span>
            <span style={{ fontFamily: SANS, fontSize: 12, backgroundColor: '#EAF4EF', color: '#1A6B4A', padding: '3px 10px', borderRadius: 20, fontWeight: 600 }}>
              {editInvoice
                ? (editInvoice.invoice_number || '— Draft —')
                : 'Assigned when you Issue'} · {editInvoice ? editInvoice.status : 'Draft'}
            </span>
          </div>
          <button onClick={handleClose} style={{
            width: 28, height: 28, borderRadius: 10, border: 'none', cursor: 'pointer',
            backgroundColor: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#6B7280', flexShrink: 0,
          }}
            onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
          >
            <X size={14} />
          </button>
        </div>

        {/* ── Body (scrollable) ── */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* ── Section 1: Customer ── */}
          <section>
            <span style={sectionHdr}>Customer</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Row 1: Name + GSTIN */}
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>Customer Name <span style={{ color: '#C13535' }}>*</span></label>
                  <div>
                    <input
                      ref={customerInputRef}
                      value={customerSearch}
                      onChange={handleCustomerInputChange}
                      onKeyDown={handleCustomerKeyDown}
                      onFocus={e => { e.currentTarget.style.borderColor = '#1A6B4A'; if (customerSearch.length >= 2) setDropdownOpen(true); }}
                      onBlur={e => { e.currentTarget.style.borderColor = '#E5E7EB'; setTimeout(() => setDropdownOpen(false), 120); }}
                      placeholder="Search or type customer name…"
                      autoComplete="off"
                      style={{ ...inp }}
                    />
                  </div>
                </div>

                <div>
                  <label style={lbl}>Customer GSTIN</label>
                  <input
                    {...register('customer_gstin', {
                      setValueAs: (v: string) => (v ?? '').toUpperCase().trim(),
                    })}
                    readOnly={customerFromDB}
                    placeholder="33AABCS1234F1ZX"
                    maxLength={15}
                    style={{
                      ...(customerFromDB ? inpRO : inp),
                      fontSize: 13.5,
                      fontWeight: 500,
                      textTransform: 'uppercase',
                    }}
                    onFocus={onFocus} onBlur={onBlur}
                  />
                  {!customerFromDB && errors.customer_gstin && <span style={errTxt}>{errors.customer_gstin.message}</span>}
                </div>
                </div>

                    {dropdownOpen && (
                      <div ref={dropdownRef} style={{
                        position: 'absolute', top: 'calc(100% - 12px)', left: 0, right: 0,
                        zIndex: 200, background: '#FFF', border: '1px solid #E5E7EB',
                        borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                        overflow: 'hidden', marginTop: 4,
                      }}>
                        {customerResults.length === 0 && customerSearch.length >= 2 && (
                          <div style={{ padding: '10px 12px', fontFamily: SANS, fontSize: 12.5, color: '#9CA3AF' }}>
                            No customers found for &quot;{customerSearch}&quot;
                          </div>
                        )}
                        {customerResults.map((c, i) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={() => selectCustomer(c)}
                            style={{
                              display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between',
                              padding: '10px 12px', border: 'none', cursor: 'pointer', textAlign: 'left',
                              backgroundColor: highlightedIdx === i ? '#F7F8FA' : '#FFF',
                              borderBottom: '1px solid #F7F8FA',
                            }}
                            onMouseEnter={() => setHighlightedIdx(i)}
                          >
                            <div>
                              <div style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, color: '#1A1D23' }}>{c.name}</div>
                                <div style={{ fontFamily: SANS, fontSize: 11, color: '#9CA3AF', marginTop: 1 }}>
                                {c.gstin
                                  ? <>{c.gstin}{c.state ? <span style={{ fontFamily: SANS }}> · {c.state}</span> : null}</>
                                  : <span style={{ fontFamily: SANS, fontStyle: 'italic' }}>No GSTIN{c.state ? ` · ${c.state}` : ''}</span>
                                }
                              </div>
                            </div>
                          </button>
                        ))}
                        <button
                          type="button"
                          onMouseDown={() => { setNewCust(n => ({ ...n, name: customerSearch })); setAddingCustomer(true); setDropdownOpen(false); }}
                          style={{
                            display: 'block', width: '100%', padding: '10px 12px',
                            border: 'none', cursor: 'pointer', textAlign: 'left',
                            backgroundColor: highlightedIdx === customerResults.length ? '#D4EDDA' : '#EAF4EF',
                            borderTop: customerResults.length > 0 ? '1px solid #b2d8c5' : 'none',
                            fontFamily: SANS, fontSize: 13, fontWeight: 600, color: '#1A6B4A',
                          }}
                          onMouseEnter={() => setHighlightedIdx(customerResults.length)}
                        >
                          + Add &quot;{customerSearch}&quot; as new customer
                        </button>
                      </div>
                    )}
              </div>
              {errors.customer_name && <span style={errTxt}>{errors.customer_name.message}</span>}

              {/* Row 2: Phone + Email */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>Phone</label>
                  <input
                    {...register('customer_phone')}
                    readOnly={customerFromDB}
                    placeholder="+91 98765 43210"
                    style={customerFromDB ? inpRO : inp}
                    onFocus={onFocus} onBlur={onBlur}
                  />
                </div>
                <div>
                  <label style={lbl}>Email</label>
                  <input
                    {...register('customer_email')}
                    readOnly={customerFromDB}
                    placeholder="accounts@customer.com"
                    style={customerFromDB ? inpRO : inp}
                    onFocus={onFocus} onBlur={onBlur}
                  />
                </div>
              </div>

              {/* BUG FIX v2 #3: Customer Address */}
              {customerFromDB && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                    <label style={{ ...lbl, marginBottom: 0 }}>Bill To Address</label>
                    <button
                      type="button"
                      onClick={() => {
                        const custId = getValues('customer_id');
                        if (!custId) return;
                        setEditingCustomerId(custId);
                        setEditingCustomerMode(true);
                        setNewCust({
                          name: customerSearch,
                          gstin: getValues('customer_gstin') ?? '',
                          state: getValues('place_of_supply') ?? companyState,
                          phone: getValues('customer_phone') ?? '',
                          email: getValues('customer_email') ?? '',
                          address: selectedCustomerAddress,
                          city: selectedCustomerCity,
                        });
                        setAddingCustomer(true);
                        setCustError('');
                      }}
                      style={{ fontFamily: SANS, fontSize: 11, fontWeight: 600, color: '#1A6B4A', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    >
                      Edit customer details
                    </button>
                  </div>
                  <div style={{
                    ...inpRO,
                    padding: '8px 10px',
                    minHeight: 36,
                    fontFamily: SANS,
                    fontSize: 12.5,
                    color: '#6B7280',
                    whiteSpace: 'pre-line',
                  }}>
                    {[selectedCustomerAddress, selectedCustomerCity].filter(Boolean).join(', ') || '— No address saved —'}
                  </div>
                </div>
              )}

              {/* Inline add customer form */}
              {addingCustomer && (
                <div
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !(e.target as HTMLElement).matches('textarea, select')) {
                      e.preventDefault();
                      if (!custSaving) handleSaveNewCustomer();
                    }
                  }}
                  style={{ border: '1px solid #E5E7EB', borderRadius: 8, padding: 14, backgroundColor: '#F9FAFB', marginTop: 4 }}
                >
                  <p style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, color: '#1A1D23', marginBottom: 10 }}>{editingCustomerMode ? 'Edit Customer Details' : 'Add New Customer'}</p>
                  {custError && <div style={{ marginBottom: 10, padding: '7px 10px', backgroundColor: '#FDF0EF', borderRadius: 10, fontFamily: SANS, fontSize: 12, color: '#C13535' }}>{custError}</div>}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                    <div>
                      <label style={lbl}>Name *</label>
                      <input value={newCust.name} onChange={e => setNewCust(c => ({ ...c, name: e.target.value }))} style={inp} onFocus={onFocus} onBlur={onBlur} />
                    </div>
                    <div>
                      <label style={lbl}>GSTIN</label>
                      <input value={newCust.gstin} onChange={e => setNewCust(c => ({ ...c, gstin: e.target.value.toUpperCase() }))} style={{ ...inp, fontSize: 13.5, fontWeight: 500 }} maxLength={15} onFocus={onFocus} onBlur={onBlur} />
                    </div>
                    <div style={{ gridColumn: '1/-1' }}>
                      <label style={lbl}>Address</label>
                      <textarea
                        value={newCust.address}
                        onChange={e => setNewCust(c => ({ ...c, address: e.target.value }))}
                        rows={2}
                        placeholder="Street, area, landmark…"
                        style={{ ...inp, resize: 'none' }}
                        onFocus={onFocus} onBlur={onBlur}
                      />
                    </div>
                    <div>
                      <label style={lbl}>City</label>
                      <input value={newCust.city} onChange={e => setNewCust(c => ({ ...c, city: e.target.value }))} style={inp} placeholder="Madurai" onFocus={onFocus} onBlur={onBlur} />
                    </div>
                    <div>
                      <label style={lbl}>State *</label>
                      <select value={newCust.state} onChange={e => setNewCust(c => ({ ...c, state: e.target.value }))} style={inp} onFocus={onFocus} onBlur={onBlur}>
                        <option value="">Select state</option>
                        {INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={lbl}>Phone</label>
                      <input value={newCust.phone} onChange={e => setNewCust(c => ({ ...c, phone: e.target.value }))} style={inp} onFocus={onFocus} onBlur={onBlur} />
                    </div>
                    <div>
                      <label style={lbl}>Email</label>
                      <input value={newCust.email} onChange={e => setNewCust(c => ({ ...c, email: e.target.value }))} style={inp} onFocus={onFocus} onBlur={onBlur} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" onClick={handleSaveNewCustomer} disabled={custSaving} style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, padding: '7px 14px', borderRadius: 10, border: 'none', backgroundColor: '#1A6B4A', color: '#FFF', cursor: 'pointer', opacity: custSaving ? 0.7 : 1 }}>
                      {custSaving ? 'Saving…' : 'Save Customer'}
                    </button>
                    <button type="button" onClick={() => { setAddingCustomer(false); setEditingCustomerMode(false); setEditingCustomerId(null); setCustError(''); }} style={{ fontFamily: SANS, fontSize: 12, fontWeight: 600, padding: '7px 14px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#F7F8FA', color: '#1A1D23', cursor: 'pointer' }}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* BUG FIX v2 #5: Ship-to address toggle */}
              <div style={{ marginTop: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontFamily: SANS, fontSize: 12.5, color: '#4B5563' }}>
                  <input
                    type="checkbox"
                    checked={shipToDifferent}
                    onChange={e => {
                      setShipToDifferent(e.target.checked);
                      if (!e.target.checked) setValue('shipping_address', '');
                    }}
                  />
                  Ship to different address (Consignee)
                </label>
                {shipToDifferent && (
                  <div style={{ marginTop: 8 }}>
                    <textarea
                      {...register('shipping_address')}
                      rows={3}
                      placeholder="Consignee address — building, street, city, state, pincode…"
                      style={{ ...inp, resize: 'none' }}
                      onFocus={onFocus} onBlur={onBlur}
                    />
                    <p style={{ fontFamily: SANS, fontSize: 11, color: '#9CA3AF', marginTop: 4 }}>
                      This address prints under &quot;Ship to (Consignee)&quot; on the invoice PDF, in addition to the buyer&apos;s billing address.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ── Section 2: Invoice Details ── */}
          <section>
            <span style={sectionHdr}>Invoice Details</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Row 1 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>Invoice Date <span style={{ color: '#C13535' }}>*</span></label>
                  <input type="date" {...register('invoice_date')} style={inp} onFocus={onFocus} onBlur={onBlur} />
                  {errors.invoice_date && <span style={errTxt}>{errors.invoice_date.message}</span>}
                </div>
                <div>
                  <label style={lbl}>Due Date</label>
                  <input
                    type="date"
                    {...register('due_date')}
                    min={watch('invoice_date') || undefined}
                    style={inp} onFocus={onFocus} onBlur={onBlur}
                  />
                  {errors.due_date && <span style={errTxt}>{errors.due_date.message}</span>}
                </div>
                <div>
                  <label style={lbl}>Payment Terms</label>
                  <select
                    value={watch('payment_terms')}
                    onChange={e => handlePaymentTerms(e.target.value)}
                    style={inp} onFocus={onFocus} onBlur={onBlur}
                  >
                    {PAYMENT_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              {/* Row 2 — PHASE 4: GST Rate removed (moved to per-line); 3-column grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>Place of Supply <span style={{ color: '#C13535' }}>*</span></label>
                  <select {...register('place_of_supply')} style={inp} onFocus={onFocus} onBlur={onBlur}>
                    <option value="">Select state</option>
                    {INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  {errors.place_of_supply && <span style={errTxt}>{errors.place_of_supply.message}</span>}
                </div>
                <div>
                  <label style={lbl}>Reference / PO #</label>
                  <input {...register('reference_number')} placeholder="PO-12345" style={inp} onFocus={onFocus} onBlur={onBlur} />
                </div>
                <div>
                  <label style={lbl}>Prepared By</label>
                  <input
                    type="text"
                    value={preparedBy}
                    onChange={e => setPreparedBy(e.target.value)}
                    placeholder="e.g. Pravin"
                    style={inp}
                    onFocus={onFocus} onBlur={onBlur}
                  />
                </div>
              </div>

              {/* GST Hint bar */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '9px 13px', borderRadius: 8,
                backgroundColor: gstHint.bg, border: `1px solid ${gstHint.border}`, color: gstHint.color,
                fontFamily: SANS, fontSize: 12.5,
                transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
              }}>
                <Info size={14} style={{ flexShrink: 0 }} />
                {gstHint.text}
              </div>
            </div>
          </section>

          {/* ── Section 2b: Logistics ── */}
          <section>
            <button
              type="button"
              onClick={() => setLogisticsOpen(o => !o)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                fontFamily: SANS, fontSize: 12.5, fontWeight: 600, color: '#6B7280',
                marginBottom: logisticsOpen ? 10 : 0,
              }}
            >
              <span style={{ fontSize: 10, transition: 'transform 0.15s', display: 'inline-block', transform: logisticsOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}>▶</span>
              {logisticsOpen
                ? 'Logistics / Transport Details (Optional)'
                : `Logistics / Transport Details (Optional)${logisticsFilled > 0 ? ` · ${logisticsFilled} field${logisticsFilled > 1 ? 's' : ''} filled` : ''}`
              }
            </button>
            {logisticsOpen && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                {([
                  { key: 'delivery_note', label: 'Delivery Note No.', placeholder: 'DN-001' },
                  { key: 'dispatched_through', label: 'Dispatched Through', placeholder: 'VAN, TRUCK' },
                  { key: 'motor_vehicle_no', label: 'Motor Vehicle No.', placeholder: 'TN84Q2506' },
                  { key: 'destination', label: 'Destination', placeholder: 'YOUR MILL' },
                  { key: 'terms_of_delivery', label: 'Terms of Delivery', placeholder: 'Ex-Works' },
                  { key: 'buyers_order_no', label: "Buyer's Order No.", placeholder: 'PO-2024-089' },
                ] as const).map(f => (
                  <div key={f.key}>
                    <label style={lbl}>{f.label}</label>
                    <input
                      value={logistics[f.key]}
                      onChange={e => setLogistics(l => ({ ...l, [f.key]: e.target.value }))}
                      placeholder={f.placeholder}
                      style={inp}
                      onFocus={onFocus} onBlur={onBlur}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ── Section 3: Line Items ── */}
          <section>
            <span style={sectionHdr}>Line Items</span>

            <div style={{ border: '1px solid #E5E7EB', borderRadius: 8, overflow: 'hidden' }}>
              {/* PHASE 4: Table header — 9 columns including GST % */}
              <div style={{ display: 'grid', gridTemplateColumns: '2.5fr 80px 55px 65px 95px 65px 75px 85px 32px', backgroundColor: '#F7F8FA', borderBottom: '1px solid #E5E7EB' }}>
                {['Description','HSN/SAC','Unit','Qty','Rate (₹)','Disc %','GST %','Amount',''].map((h, i) => (
                  <div key={i} style={{
                    padding: '7px 10px', fontFamily: SANS, fontSize: 10, fontWeight: 700,
                    textTransform: 'uppercase', letterSpacing: '0.5px', color: '#9CA3AF',
                    textAlign: i >= 2 && i <= 7 ? 'right' : 'left',
                    borderRight: i < 8 ? '1px solid #E5E7EB' : 'none',
                  }}>{h}</div>
                ))}
              </div>

              {/* Rows */}
              {fields.map((field, i) => {
                const qty  = lineItems[i]?.quantity || 0;
                const rate = lineItems[i]?.rate || 0;
                const disc = lineItems[i]?.discount_percent || 0;
                const amt  = qty * rate * (1 - disc / 100);
                const isLast = i === fields.length - 1;
                return (
                  <div key={field.id} style={{
                    display: 'grid', gridTemplateColumns: '2.5fr 80px 55px 65px 95px 65px 75px 85px 32px',
                    borderBottom: isLast ? 'none' : '1px solid #F0EEE8',
                    transition: 'background 0.1s',
                  }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#FAFFFE'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = ''; }}
                  >
                    {/* Description */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 8px' }}>
                      <input
                        {...register(`line_items.${i}.description`)}
                        placeholder="Item or service description…"
                        style={{ width: '100%', fontFamily: SANS, fontSize: 13, color: '#1A1D23', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }}
                      />
                    </div>
                    {/* HSN/SAC */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }} title="HSN code for goods, SAC code for services. Required for GSTR-1.">
                      <input
                        {...register(`line_items.${i}.hsn_sac`)}
                        placeholder="HSN/SAC"
                        style={{ width: '100%', fontFamily: SANS, fontSize: 12, color: '#1A1D23', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }}
                      />
                    </div>
                    {/* Unit */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 4px' }}>
                      <select
                        {...register(`line_items.${i}.unit`)}
                        style={{ width: '100%', fontFamily: SANS, fontSize: 11.5, color: '#1A1D23', padding: '6px 2px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box', cursor: 'pointer' }}
                      >
                        {UNIT_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                    {/* PHASE 6: Qty — starts empty (defaultValue 0 shown as ''); P1-16: clamp negatives */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }}>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder=""
                        defaultValue={showIfNonzero(lineItems[i]?.quantity)}
                        onKeyDown={e => { if (e.key === '-') e.preventDefault(); }}
                        onChange={e => {
                          const v = e.target.value;
                          const n = v === '' ? 0 : Number(v);
                          const clamped = Number.isFinite(n) ? Math.max(0, n) : 0;
                          if (n < 0) e.target.value = String(clamped);
                          setValue(`line_items.${i}.quantity`, clamped, { shouldValidate: false });
                        }}
                        style={{ width: '100%', fontSize: 13.5, fontWeight: 500, color: '#1A1D23', textAlign: 'right', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }}
                      />
                    </div>
                    {/* PHASE 6: Rate — starts empty; clamp negatives */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }}>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder=""
                        defaultValue={showIfNonzero(lineItems[i]?.rate)}
                        onKeyDown={e => { if (e.key === '-') e.preventDefault(); }}
                        onChange={e => {
                          const v = e.target.value;
                          const n = v === '' ? 0 : Number(v);
                          const clamped = Number.isFinite(n) ? Math.max(0, n) : 0;
                          if (n < 0) e.target.value = String(clamped);
                          setValue(`line_items.${i}.rate`, clamped, { shouldValidate: false });
                        }}
                        style={{ width: '100%', fontSize: 13.5, fontWeight: 500, color: '#1A1D23', textAlign: 'right', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }}
                      />
                    </div>
                    {/* PHASE 6: Disc % — starts empty; clamp negatives */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 6px' }}>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder=""
                        defaultValue={showIfNonzero(lineItems[i]?.discount_percent)}
                        onKeyDown={e => { if (e.key === '-') e.preventDefault(); }}
                        onChange={e => {
                          const v = e.target.value;
                          const n = v === '' ? 0 : Number(v);
                          const clamped = isNaN(n) ? 0 : Math.max(0, Math.min(100, n));
                          if (n < 0) e.target.value = String(clamped);
                          setValue(`line_items.${i}.discount_percent`, clamped, { shouldValidate: false });
                        }}
                        style={{ width: '100%', fontSize: 13.5, fontWeight: 500, color: '#1A1D23', textAlign: 'right', padding: '6px 4px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box' }}
                      />
                    </div>
                    {/* PHASE 4: GST % per line (controlled via Controller) */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '4px 4px' }}>
                      <Controller
                        control={control}
                        name={`line_items.${i}.gst_rate`}
                        render={({ field }) => (
                          <select
                            value={field.value ?? 18}
                            onChange={e => field.onChange(Number(e.target.value))}
                            onBlur={field.onBlur}
                            style={{ width: '100%', fontFamily: SANS, fontSize: 12.5, color: '#1A1D23', padding: '6px 2px', border: 'none', outline: 'none', background: 'transparent', boxSizing: 'border-box', cursor: 'pointer', textAlign: 'right' }}
                          >
                            {GST_RATES.map(r => <option key={r} value={r}>{r === 0 ? 'Exempt' : `${r}%`}</option>)}
                          </select>
                        )}
                      />
                    </div>
                    {/* Amount (computed) */}
                    <div style={{ borderRight: '1px solid #F0EEE8', padding: '8px 10px', fontSize: 13.5, fontWeight: 600, color: '#1A1D23', textAlign: 'right', display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                      ₹{Math.round(amt).toLocaleString('en-IN')}
                    </div>
                    {/* Delete */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px 2px' }}>
                      <button
                        type="button"
                        onClick={() => remove(i)}
                        disabled={fields.length === 1}
                        style={{
                          width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          borderRadius: 4, border: 'none', cursor: fields.length === 1 ? 'not-allowed' : 'pointer',
                          backgroundColor: 'transparent', color: '#C8C5BC', opacity: fields.length === 1 ? 0.3 : 1,
                          transition: 'all 0.12s',
                        }}
                        onMouseEnter={e => { if (fields.length > 1) { e.currentTarget.style.backgroundColor = '#FDF0EF'; e.currentTarget.style.color = '#C13535'; } }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#C8C5BC'; }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* PHASE 4+6: Add line item — quantity 0, gst_rate 18 */}
              <button
                type="button"
                onClick={() => append({ description: '', hsn_sac: '', unit: 'NOS', quantity: 0, rate: 0, discount_percent: 0, amount: 0, gst_rate: 18 })}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  width: '100%', padding: '10px 14px',
                  backgroundColor: '#FAFFFE', borderTop: '1px solid #E5E7EB',
                  fontFamily: SANS, fontSize: 12.5, fontWeight: 600, color: '#1A6B4A',
                  cursor: 'pointer', textAlign: 'left',
                  transition: 'background 0.12s',
                }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#EAF4EF'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#FAFFFE'; }}
              >
                <Plus size={13} /> Add line item
              </button>
            </div>

            {/* Totals panel */}
            <div style={{ backgroundColor: '#F7F8FA', borderRadius: 10, padding: '14px 16px', marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 13, color: '#6B7280' }}>
                <span>Subtotal</span>
                <span style={{ fontSize: 13.5, fontWeight: 500 }}>₹{Math.round(subtotal).toLocaleString('en-IN')}</span>
              </div>

              {totalDiscount > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 13, color: '#C13535' }}>
                    <span>Total Discount</span>
                    <span style={{ fontSize: 13.5, fontWeight: 500 }}>− ₹{Math.round(totalDiscount).toLocaleString('en-IN')}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 13, color: '#6B7280' }}>
                    <span>Taxable Amount</span>
                    <span style={{ fontSize: 13.5, fontWeight: 500 }}>₹{Math.round(taxableAmount).toLocaleString('en-IN')}</span>
                  </div>
                </>
              )}

              {/* PHASE 4: Per-rate GST breakdown */}
              {gstAmount > 0 && (
                isIntrastate ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>
                      <span>CGST{mixedRates ? ' (mixed)' : ` (${allGstRates[0] / 2}%)`}</span>
                      <span style={{ fontSize: 13.5, fontWeight: 500 }}>₹{Math.round(cgst).toLocaleString('en-IN')}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>
                      <span>SGST{mixedRates ? ' (mixed)' : ` (${allGstRates[0] / 2}%)`}</span>
                      <span style={{ fontSize: 13.5, fontWeight: 500 }}>₹{Math.round(sgst).toLocaleString('en-IN')}</span>
                    </div>
                  </>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 12, color: '#9CA3AF' }}>
                    <span>IGST{mixedRates ? ' (mixed)' : ` (${allGstRates[0]}%)`}</span>
                    <span style={{ fontSize: 13.5, fontWeight: 500 }}>₹{Math.round(igst).toLocaleString('en-IN')}</span>
                  </div>
                )
              )}

              <div style={{ height: 1, backgroundColor: '#E5E7EB', margin: '4px 0' }} />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontFamily: SANS, fontSize: 14, fontWeight: 700, color: '#1A1D23' }}>Grand Total</div>
                  <div style={{ fontFamily: SANS, fontSize: 11, color: '#9CA3AF', marginTop: 2 }}>Inclusive of all taxes</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 22, fontWeight: 700, color: '#1A6B4A' }}>
                    ₹{Math.round(grandTotal).toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontFamily: SANS, fontSize: 11.5, color: '#9CA3AF', marginTop: 2 }}>
                    {grandTotal > 0 ? numberToWords(Math.round(grandTotal)) : '—'}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── Section 4: Additional Details — PHASE 7: blue bank banner removed ── */}
          <section>
            <span style={sectionHdr}>Additional Details</span>
            <div style={{ marginBottom: 12 }}>
              <label style={lbl}>Notes to Customer</label>
              <textarea
                {...register('notes')}
                rows={3}
                placeholder="e.g. Thank you for your business. Payment via NEFT/UPI preferred."
                style={{ ...inp, resize: 'none' }}
                onFocus={onFocus} onBlur={onBlur}
              />
            </div>
          </section>

          {saveError && (
            <div style={{ padding: '10px 14px', backgroundColor: '#FDF0EF', border: '1px solid #F5C6C6', borderRadius: 8, fontFamily: SANS, fontSize: 13, color: '#C13535' }}>
              {saveError}
            </div>
          )}

        </div>

        {/* ── Footer ── */}
        <div style={{
          padding: '14px 24px', borderTop: '1px solid #E5E7EB', backgroundColor: '#F9FAFB',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <span style={{ fontFamily: SANS, fontSize: 11.5, color: '#9CA3AF' }}>
            PDF invoice generated automatically when you Issue
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {/* Cancel */}
            <button
              type="button" onClick={handleClose}
              style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#FFF', color: '#6B7280', cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#FFF'; }}
            >Cancel</button>

            {/* Save Draft — hidden in edit mode */}
            {!editInvoice && (
              <button
                type="button" onClick={() => handleSave('Draft')} disabled={savingDraft || saving}
                style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10, border: '1px solid #E5E7EB', backgroundColor: '#F7F8FA', color: '#1A1D23', cursor: 'pointer', opacity: savingDraft ? 0.7 : 1 }}
                onMouseEnter={e => { if (!savingDraft) e.currentTarget.style.backgroundColor = '#E8E5DF'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#F7F8FA'; }}
              >{savingDraft ? 'Saving…' : 'Save Draft'}</button>
            )}

            {/* Save Changes / Issue Invoice */}
            <button
              type="button" onClick={() => handleSave(editInvoice ? (editInvoice.status as 'Draft' | 'Pending') : 'Pending')} disabled={saving || savingDraft}
              style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 10, border: 'none', backgroundColor: '#1A6B4A', color: '#FFF', cursor: 'pointer', opacity: saving ? 0.7 : 1 }}
              onMouseEnter={e => { if (!saving) e.currentTarget.style.backgroundColor = '#155c3e'; }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#1A6B4A'; }}
            >{saving ? 'Saving…' : editInvoice ? 'Save Changes' : 'Issue Invoice'}</button>
          </div>
        </div>

      </div>
    </div>
  );
}
