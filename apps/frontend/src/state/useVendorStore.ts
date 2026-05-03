'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';

export interface Vendor {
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

export type VendorDraft = Omit<Vendor, 'id' | 'company_id' | 'is_active' | 'created_at'> & {
  id?: string;
};

interface VendorState {
  vendors: Vendor[];
  loading: boolean;
  companyId: string | null;
  fetchVendors: (companyId: string) => Promise<void>;
  upsertVendor: (draft: VendorDraft, companyId: string) => Promise<Vendor>;
  deleteVendor: (id: string, companyId: string) => Promise<void>;
}

export const useVendorStore = create<VendorState>((set, get) => ({
  vendors: [],
  loading: false,
  companyId: null,

  fetchVendors: async (companyId) => {
    set({ loading: true, companyId });
    try {
      const data = await apiClient.get<Vendor[]>('/api/v1/vendors', { companyId });
      set({ vendors: data ?? [], loading: false });
    } catch (error) {
      console.error('[fetchVendors] failed:', error);
      set({ loading: false });
      throw error instanceof Error ? error : new Error('Failed to fetch vendors');
    }
  },

  upsertVendor: async (draft, companyId) => {
    const data = await apiClient.post<Vendor>('/api/v1/vendors/upsert', { companyId, draft });
    await get().fetchVendors(companyId);
    return data;
  },

  deleteVendor: async (id, companyId) => {
    await apiClient.delete(`/api/v1/vendors/${id}`, { companyId });
    await get().fetchVendors(companyId);
  },
}));
