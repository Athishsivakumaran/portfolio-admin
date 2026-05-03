'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import type { Receipt, NewReceiptForm } from '@/types';

export interface UpdateReceiptPatch {
  date?: string;
  payment_mode?: Receipt['payment_mode'];
  reference_number?: string | null;
  narration?: string | null;
  amount?: number;
  tds_amount?: number;
}

interface ReceiptState {
  receipts: Receipt[];
  loading: boolean;
  companyId: string | null;
  fetchReceipts: (companyId: string) => Promise<void>;
  createReceipt: (form: NewReceiptForm, companyId: string) => Promise<void>;
  updateReceipt: (id: string, patch: UpdateReceiptPatch, companyId: string) => Promise<void>;
  deleteReceipt: (id: string, companyId: string) => Promise<void>;
}

export const useReceiptStore = create<ReceiptState>((set, get) => ({
  receipts: [],
  loading: false,
  companyId: null,

  fetchReceipts: async (companyId) => {
    set({ loading: true, companyId });
    const data = await apiClient.get<Receipt[]>('/api/v1/receipts', { companyId });
    set({ receipts: data ?? [], loading: false });
  },

  createReceipt: async (form, companyId) => {
    await apiClient.post<Receipt>('/api/v1/receipts', { companyId, form });
    await get().fetchReceipts(companyId);
    await useInvoiceStore.getState().fetchInvoices(companyId);
  },

  // ── Update an existing receipt; reconciles linked invoice's received_amount + status if amount/tds changed ──
  updateReceipt: async (id, patch, companyId) => {
    await apiClient.patch<Receipt>(`/api/v1/receipts/${id}`, { companyId, patch });
    await get().fetchReceipts(companyId);
    await useInvoiceStore.getState().fetchInvoices(companyId);
  },

  // ── Delete a receipt; reverses linked invoice's received_amount + status ──
  deleteReceipt: async (id, companyId) => {
    await apiClient.delete(`/api/v1/receipts/${id}`, { companyId });
    await get().fetchReceipts(companyId);
    await useInvoiceStore.getState().fetchInvoices(companyId);
  },
}));
