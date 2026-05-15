'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';
import type {
  Invoice,
  NewInvoiceForm,
  SalesFilters,
  SalesSort,
  SalesKPIs,
  SalesFilterCounts,
  SalesPagination,
} from '@/types';
import { resolveDatePreset } from '@/lib/formatters';

export class DuplicateInvoiceNumberError extends Error {
  constructor(public invoiceNumber: string) {
    super(`Invoice number ${invoiceNumber} already exists for this fiscal year`);
    this.name = 'DuplicateInvoiceNumberError';
  }
}

const DEFAULT_KPIS: SalesKPIs = {
  total_invoiced: 0,
  collected: 0,
  outstanding: 0,
  overdue: 0,
  overdue_count: 0,
  gst_output: 0,
  credits_applied: 0,
};

const DEFAULT_FILTER_COUNTS: SalesFilterCounts = {
  all: 0, draft: 0, pending: 0, partial: 0, paid: 0, overdue: 0,
};

const DEFAULT_FILTERS: SalesFilters = {
  search: '',
  status: 'All',
  dateFrom: '',
  dateTo: '',
  datePreset: 'this_fy',
};

const DEFAULT_SORT: SalesSort = {
  field: 'invoice_number',
  direction: 'desc',
};

interface InvoiceState {
  // Data (current page only — filtered by datePreset/status/search)
  invoices: Invoice[];
  // Unfiltered company-wide invoices for dashboard/charts
  chartInvoices: Invoice[];
  kpis: SalesKPIs;
  filterCounts: SalesFilterCounts;

  // Pagination
  pagination: SalesPagination;

  // Filters & sort
  filters: SalesFilters;
  sort: SalesSort;

  // UI state
  selectedIds: string[];
  loading: boolean;
  mutating: boolean;

  // Setters
  setFilters: (patch: Partial<SalesFilters>) => void;
  setSort: (sort: SalesSort) => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: 25 | 50 | 100) => void;
  toggleSelected: (id: string) => void;
  toggleSelectAll: (allIdsOnPage: string[]) => void;
  clearSelected: () => void;

  // Data ops
  fetchInvoices: (companyId: string) => Promise<void>;
  fetchInvoicesForCharts: (companyId: string) => Promise<void>;
  createInvoice: (form: NewInvoiceForm, companyId: string, companyState?: string) => Promise<void>;
  updateInvoice: (id: string, fields: Partial<Invoice>, companyId: string) => Promise<void>;
  updateInvoiceFull: (id: string, form: NewInvoiceForm, companyId: string, companyState?: string) => Promise<void>;
  updateReceived: (invoiceId: string, received: number, companyId: string) => Promise<void>;
  approveInvoice: (id: string, companyId: string) => Promise<void>;
  deleteInvoice: (id: string, companyId: string) => Promise<void>;
  bulkDelete: (ids: string[], companyId: string) => Promise<void>;
}

export const useInvoiceStore = create<InvoiceState>((set, get) => ({
  invoices: [],
  chartInvoices: [],
  kpis: DEFAULT_KPIS,
  filterCounts: DEFAULT_FILTER_COUNTS,
  pagination: { page: 1, pageSize: 25, totalCount: 0 },
  filters: DEFAULT_FILTERS,
  sort: DEFAULT_SORT,
  selectedIds: [],
  loading: false,
  mutating: false,

  setFilters: (patch) => {
    set({
      filters: { ...get().filters, ...patch },
      pagination: { ...get().pagination, page: 1 },
      selectedIds: [],
    });
  },

  setSort: (sort) => {
    set({ sort, pagination: { ...get().pagination, page: 1 } });
  },

  setPage: (page) => {
    set({ pagination: { ...get().pagination, page }, selectedIds: [] });
  },

  setPageSize: (pageSize) => {
    set({ pagination: { ...get().pagination, pageSize, page: 1 }, selectedIds: [] });
  },

  toggleSelected: (id) => {
    const current = get().selectedIds;
    set({
      selectedIds: current.includes(id)
        ? current.filter(x => x !== id)
        : [...current, id],
    });
  },

  toggleSelectAll: (allIdsOnPage) => {
    const current = get().selectedIds;
    const allSelected = allIdsOnPage.every(id => current.includes(id));
    set({
      selectedIds: allSelected
        ? current.filter(id => !allIdsOnPage.includes(id))
        : Array.from(new Set([...current, ...allIdsOnPage])),
    });
  },

  clearSelected: () => set({ selectedIds: [] }),

  fetchInvoices: async (companyId) => {
    if (!companyId) return;
    set({ loading: true });

    const { filters, sort, pagination } = get();

    let { dateFrom, dateTo } = filters;
    if (filters.datePreset !== 'custom') {
      const resolved = resolveDatePreset(filters.datePreset);
      dateFrom = resolved.from;
      dateTo = resolved.to;
    }

    const response = await apiClient.get<{
      invoices: Invoice[];
      totalCount: number;
      kpis: SalesKPIs;
      filterCounts: SalesFilterCounts;
    }>('/api/v1/invoices', {
      companyId,
      search: filters.search || undefined,
      status: filters.status,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      page: pagination.page,
      pageSize: pagination.pageSize,
      sortField: sort.field,
      sortDirection: sort.direction,
    });

    set({
      invoices: response.invoices ?? [],
      kpis: response.kpis ?? DEFAULT_KPIS,
      filterCounts: response.filterCounts ?? DEFAULT_FILTER_COUNTS,
      pagination: { ...get().pagination, totalCount: response.totalCount ?? 0 },
      loading: false,
    });
  },

  // Unfiltered fetch for dashboard charts/insights/recents.
  // Does NOT touch the filtered `invoices` array used by Sales page.
  fetchInvoicesForCharts: async (companyId) => {
    if (!companyId) return;
    try {
      const data = await apiClient.get<Invoice[]>('/api/v1/invoices/charts', { companyId });
      set({ chartInvoices: data ?? [] });
    } catch (error) {
      console.error('[fetchInvoicesForCharts] failed:', error);
    }
  },

  createInvoice: async (form, companyId, companyState) => {
    set({ mutating: true });
    await apiClient.post<Invoice>('/api/v1/invoices', { companyId, companyState, form });
    await get().fetchInvoices(companyId);
    set({ mutating: false });
  },

  updateInvoice: async (id, fields, companyId) => {
    set({ mutating: true });
    await apiClient.patch<Invoice>(`/api/v1/invoices/${id}`, { companyId, fields });
    await get().fetchInvoices(companyId);
    set({ mutating: false });
  },

  updateInvoiceFull: async (id, form, companyId, companyState) => {
    set({ mutating: true });

    if (!form.line_items || form.line_items.length === 0) {
      set({ mutating: false });
      throw new Error(
        'Cannot update invoice with zero line items. ' +
        'This guard prevents silent data loss. ' +
        'If you want to remove all items, delete the invoice instead.'
      );
    }

    await apiClient.put<Invoice>(`/api/v1/invoices/${id}`, { companyId, companyState, form });
    await get().fetchInvoices(companyId);
    set({ mutating: false });
  },

  approveInvoice: async (id, companyId) => {
    set({ mutating: true });
    await apiClient.post<Invoice>(`/api/v1/invoices/${id}/approve`, { companyId });
    await get().fetchInvoices(companyId);
    set({ mutating: false });
  },

  deleteInvoice: async (id, companyId) => {
    set({ mutating: true });
    await apiClient.delete(`/api/v1/invoices/${id}`, { companyId });
    await get().fetchInvoices(companyId);
    set({ mutating: false });
  },

  bulkDelete: async (ids, companyId) => {
    set({ mutating: true });
    await apiClient.post('/api/v1/invoices/bulk-delete', { companyId, ids });
    set({ selectedIds: [] });
    await get().fetchInvoices(companyId);
    set({ mutating: false });
  },

  updateReceived: async (invoiceId, received, companyId) => {
    set({ mutating: true });
    await apiClient.patch<Invoice>(`/api/v1/invoices/${invoiceId}/received`, { companyId, received });
    await get().fetchInvoices(companyId);
    set({ mutating: false });
  },
}));
