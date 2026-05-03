'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';
import { useBillStore } from '@/store/useBillStore';
import type { Payment, NewPaymentForm } from '@/types';

export interface UpdatePaymentPatch {
  date?: string;
  payment_mode?: Payment['payment_mode'];
  reference_number?: string | null;
  narration?: string | null;
  amount?: number;
  tds_amount?: number;
}

interface PaymentState {
  payments: Payment[];
  loading: boolean;
  companyId: string | null;
  fetchPayments: (companyId: string) => Promise<void>;
  createPayment: (form: NewPaymentForm, companyId: string) => Promise<void>;
  updatePayment: (id: string, patch: UpdatePaymentPatch, companyId: string) => Promise<void>;
  deletePayment: (id: string, companyId: string) => Promise<void>;
}

export const usePaymentStore = create<PaymentState>((set, get) => ({
  payments: [],
  loading: false,
  companyId: null,

  fetchPayments: async (companyId) => {
    set({ loading: true, companyId });
    const data = await apiClient.get<Payment[]>('/api/v1/payments', { companyId });
    set({ payments: data ?? [], loading: false });
  },

  createPayment: async (form, companyId) => {
    await apiClient.post<Payment>('/api/v1/payments', { companyId, form });
    await get().fetchPayments(companyId);
    await useBillStore.getState().fetchBills(companyId);
  },

  // ── Update an existing payment; reconciles linked bill's paid_amount + status if amount/tds changed ──
  updatePayment: async (id, patch, companyId) => {
    await apiClient.patch<Payment>(`/api/v1/payments/${id}`, { companyId, patch });
    await get().fetchPayments(companyId);
    await useBillStore.getState().fetchBills(companyId);
  },

  // ── Delete a payment; reverses linked bill's paid_amount + status ──
  deletePayment: async (id, companyId) => {
    await apiClient.delete(`/api/v1/payments/${id}`, { companyId });
    await get().fetchPayments(companyId);
    await useBillStore.getState().fetchBills(companyId);
  },
}));
