'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';
import type { Company } from '@/types';

export interface CompanyStats {
  company: Company;
  lastActivity: string | null;
  recentCount: number;
  totalRevenue: number;
  totalExpenses: number;
  gstPayable: number;
  inflow: number;
  outflow: number;
  cashflow: number;
}

export type ActivityQuality = 'active' | 'low' | 'inactive';
export type HealthStatus = 'healthy' | 'watch' | 'risk';

export function getActivityQuality(stats: CompanyStats): ActivityQuality {
  if (!stats.lastActivity) return 'inactive';
  const daysSince = (Date.now() - new Date(stats.lastActivity).getTime()) / (1000 * 60 * 60 * 24);
  if (daysSince <= 7) return 'active';
  if (daysSince <= 14) return 'low';
  return 'inactive';
}

export function getHealthStatus(stats: CompanyStats): HealthStatus {
  const quality = getActivityQuality(stats);
  if (quality === 'inactive' || stats.cashflow < 0) return 'risk';
  if (quality === 'low' || stats.cashflow < 10000) return 'watch';
  return 'healthy';
}

export function formatTimeAgo(dateStr: string | null): string {
  if (!dateStr) return 'Never';
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

interface AdminState {
  companies: CompanyStats[];
  loading: boolean;
  fetchAllCompanies: () => Promise<void>;
}

export const useAdminStore = create<AdminState>((set) => ({
  companies: [],
  loading: false,

  fetchAllCompanies: async () => {
    set({ loading: true });
    try {
      const stats = await apiClient.get<CompanyStats[]>('/api/v1/admin/company-stats');
      set({ companies: stats ?? [], loading: false });
    } catch {
      set({ loading: false });
    }
  },
}));
