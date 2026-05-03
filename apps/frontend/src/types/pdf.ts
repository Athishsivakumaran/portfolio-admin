export interface InvoicePDFData {
  company: {
    name: string;
    address: string;
    city: string;
    state: string;
    state_code: string;
    pincode: string;
    phone: string;
    email: string;
    gstin: string;
    pan: string;
    logo_url?: string;
    bank_name?: string;
    bank_account?: string;
    bank_ifsc?: string;
    bank_branch?: string;
    invoice_declaration?: string;
    invoice_jurisdiction?: string;
  };
  invoice: {
    number: string;
    date: string;
    due_date?: string;
    payment_terms?: string;
    reference_number?: string;
    buyers_order_no?: string;
    delivery_note?: string;
    dispatched_through?: string;
    motor_vehicle_no?: string;
    destination?: string;
    terms_of_delivery?: string;
  };
  customer: {
    name: string;
    address?: string;
    city?: string;
    state?: string;
    state_code?: string;
    gstin?: string;
    phone?: string;
    place_of_supply: string;
  };
  line_items: Array<{
    sl_no: number;
    description: string;
    hsn_sac?: string;
    quantity: number;
    unit: string;
    rate: number;
    discount_percent: number;
    taxable_amount: number;
    gst_rate: number;  // PHASE 4: per-line GST rate
  }>;
  totals: {
    subtotal: number;
    total_discount: number;
    taxable_amount: number;
    cgst_rate: number;
    cgst_amount: number;
    sgst_rate: number;
    sgst_amount: number;
    igst_rate: number;
    igst_amount: number;
    total_tax: number;
    grand_total: number;
    amount_in_words: string;
    tax_in_words: string;
    total_items: number;  // PHASE 5: count of printed line items
    rate_wise?: Array<{   // PHASE 4: rate-wise GST breakdown
      rate: number;
      taxable: number;
      cgst: number;
      sgst: number;
      igst: number;
    }>;
  };
  gst_type: 'CGST+SGST' | 'IGST';
  shipping_address?: string | null;  // BUG FIX v2 #5
}
