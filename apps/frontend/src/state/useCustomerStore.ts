'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';

export interface Customer {
  id: string;
  company_id: string;
  name: string;
  gstin: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  is_active: boolean;
  payment_terms_days: number | null;
  created_at?: string;
}

export type CustomerDraft = Omit<Customer, 'id' | 'company_id' | 'is_active' | 'created_at'> & {
  id?: string;
};

interface CustomerState {
  customers: Customer[];
  loading: boolean;
  companyId: string | null;
  fetchCustomers: (companyId: string) => Promise<void>;
  upsertCustomer: (draft: CustomerDraft, companyId: string) => Promise<Customer>;
  deleteCustomer: (id: string, companyId: string) => Promise<void>;
}

export const useCustomerStore = create<CustomerState>((set, get) => ({
  customers: [],
  loading: false,
  companyId: null,

  fetchCustomers: async (companyId) => {
    set({ loading: true, companyId });
    try {
      const data = await apiClient.get<Customer[]>('/api/v1/customers', { companyId });
      set({ customers: data ?? [], loading: false });
    } catch (error) {
      console.error('[fetchCustomers] failed:', error);
      set({ loading: false });
      throw error instanceof Error ? error : new Error('Failed to fetch customers');
    }
  },

  upsertCustomer: async (draft, companyId) => {
    const data = await apiClient.post<Customer>('/api/v1/customers/upsert', { companyId, draft });
    await get().fetchCustomers(companyId);
    return data;
  },

  deleteCustomer: async (id, companyId) => {
    await apiClient.delete(`/api/v1/customers/${id}`, { companyId });
    await get().fetchCustomers(companyId);
  },
}));
