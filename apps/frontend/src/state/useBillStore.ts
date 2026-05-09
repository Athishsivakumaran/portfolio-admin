'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';
import type { Bill, NewBillForm } from '@/types';

interface BillState {
  bills: Bill[];
  loading: boolean;
  companyId: string | null;
  fetchBills: (companyId: string) => Promise<void>;
  createBill: (form: NewBillForm, companyId: string) => Promise<void>;
  updateBill: (id: string, fields: Partial<Bill>, companyId: string) => Promise<void>;
  updatePaid: (billId: string, paid: number, companyId: string) => Promise<void>;
  deleteBill: (billId: string, companyId: string) => Promise<void>;
}

export const useBillStore = create<BillState>((set, get) => ({
  bills: [],
  loading: false,
  companyId: null,

  fetchBills: async (companyId) => {
    set({ loading: true, companyId });
    const data = await apiClient.get<Bill[]>('/api/v1/bills', { companyId });
    set({ bills: data ?? [], loading: false });
  },

  createBill: async (form, companyId) => {
    await apiClient.post<Bill>('/api/v1/bills', { companyId, form });
    await get().fetchBills(companyId);
  },

  updateBill: async (id, fields, companyId) => {
    await apiClient.patch<Bill>(`/api/v1/bills/${id}`, { companyId, fields });
    await get().fetchBills(companyId);
  },

  updatePaid: async (billId, paid, companyId) => {
    await apiClient.patch<Bill>(`/api/v1/bills/${billId}/paid`, { companyId, paid });
    await get().fetchBills(companyId);
  },

  deleteBill: async (billId, companyId) => {
    await apiClient.delete(`/api/v1/bills/${billId}`, { companyId });
    await get().fetchBills(companyId);
  },
}));
