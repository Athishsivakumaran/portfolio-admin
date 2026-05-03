'use client';
import { create } from 'zustand';
import { supabase } from '@/lib/supabaseClient';
import { apiClient } from '@/lib/client/api';
import type { Company, UserProfile } from '@/types';

interface CompanyState {
  company: Company | null;
  profile: UserProfile | null;
  loading: boolean;
  fetchCompany: () => Promise<void>;
  ensureProfile: (userId: string, email: string, name?: string) => Promise<void>;
  updateCompany: (data: Partial<Company> & { logo_url?: string | null }) => Promise<void>;
}

export const useCompanyStore = create<CompanyState>((set, get) => ({
  company: null,
  profile: null,
  loading: false,

  fetchCompany: async () => {
    set({ loading: true });
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { set({ loading: false }); return; }
      const { profile, company } = await apiClient.get<{ profile: UserProfile; company: Company }>('/api/v1/company/me');
      set({ profile, company, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  updateCompany: async (data) => {
    const company = get().company;
    if (!company) return;
    const updated = await apiClient.patch<Company>('/api/v1/company/me', data);
    set({ company: updated });
  },

  ensureProfile: async () => {
    await useCompanyStore.getState().fetchCompany();
  },
}));
