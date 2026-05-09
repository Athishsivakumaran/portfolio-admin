'use client';
import { create } from 'zustand';
import { apiClient } from '@/lib/client/api';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import type { CreditNote, NewCreditNoteForm } from '@/types';

interface CreditNoteState {
  creditNotes: CreditNote[];       // per-invoice list (used inside InvoiceDetailModal)
  allCreditNotes: CreditNote[];    // company-wide list (used in CreditNotesTable)
  loading: boolean;
  mutating: boolean;

  fetchCreditNotes: (invoiceId: string) => Promise<void>;
  fetchAllCreditNotes: (companyId: string) => Promise<void>;
  createCreditNote: (form: NewCreditNoteForm, companyId: string, companyState?: string) => Promise<void>;
  updateCreditNote: (id: string, form: NewCreditNoteForm, companyId: string, companyState?: string) => Promise<void>;
  deleteCreditNote: (id: string, invoiceId: string, amount: number, companyId: string) => Promise<void>;
}

export const useCreditNoteStore = create<CreditNoteState>((set, get) => ({
  creditNotes: [],
  allCreditNotes: [],
  loading: false,
  mutating: false,

  fetchCreditNotes: async (invoiceId) => {
    set({ loading: true });
    const data = await apiClient.get<CreditNote[]>('/api/v1/credit-notes', { invoiceId });
    set({ creditNotes: data ?? [], loading: false });
  },

  fetchAllCreditNotes: async (companyId) => {
    set({ loading: true });
    const data = await apiClient.get<CreditNote[]>('/api/v1/credit-notes', { companyId });
    set({ allCreditNotes: data ?? [], loading: false });
  },

  createCreditNote: async (form, companyId, companyState) => {
    set({ mutating: true });
    try {
      await apiClient.post<CreditNote>('/api/v1/credit-notes', { companyId, companyState, form });
      await get().fetchCreditNotes(form.invoice_id);
      await get().fetchAllCreditNotes(companyId);
      await useInvoiceStore.getState().fetchInvoices(companyId);
    } finally {
      set({ mutating: false });
    }
  },

  updateCreditNote: async (id, form, companyId, companyState) => {
    set({ mutating: true });
    try {
      await apiClient.patch<CreditNote>(`/api/v1/credit-notes/${id}`, { companyId, companyState, form });
      await get().fetchCreditNotes(form.invoice_id);
      await get().fetchAllCreditNotes(companyId);
      await useInvoiceStore.getState().fetchInvoices(companyId);
    } finally {
      set({ mutating: false });
    }
  },

  deleteCreditNote: async (id, invoiceId, amount, companyId) => {
    set({ mutating: true });
    try {
      await apiClient.delete(`/api/v1/credit-notes/${id}`, { companyId, invoiceId, amount });
      await get().fetchCreditNotes(invoiceId);
      await get().fetchAllCreditNotes(companyId);
      await useInvoiceStore.getState().fetchInvoices(companyId);
    } finally {
      set({ mutating: false });
    }
  },
}));
