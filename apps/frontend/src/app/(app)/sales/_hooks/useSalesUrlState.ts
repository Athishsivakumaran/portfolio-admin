'use client';
import { useEffect, useRef } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useInvoiceStore } from '@/store/useInvoiceStore';
import type { InvoiceStatus, DatePreset, SalesSortField, SortDirection } from '@/types';

const VALID_STATUSES: (InvoiceStatus | 'All')[] = ['All', 'Draft', 'Pending', 'Partial', 'Paid', 'Overdue'];
const VALID_PRESETS: DatePreset[] = ['today', 'this_month', 'last_month', 'this_fy', 'custom'];
const VALID_SORTS: SalesSortField[] = [
  'date', 'invoice_number', 'customer_name',
  'taxable_amount', 'gst_amount', 'total_amount', 'received_amount', 'balance',
];
const VALID_PAGE_SIZES = [25, 50, 100] as const;

/**
 * Two-way sync between URL query params and the Zustand store.
 * On mount: read URL → store. On store change: write store → URL.
 */
export function useSalesUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initializedRef = useRef(false);

  const { filters, sort, pagination, setFilters, setSort, setPage, setPageSize } = useInvoiceStore();

  // 1) On mount: hydrate store from URL
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const status = searchParams.get('status') as InvoiceStatus | 'All' | null;
    const preset = searchParams.get('preset') as DatePreset | null;
    const search = searchParams.get('q') ?? '';
    const dateFrom = searchParams.get('from') ?? '';
    const dateTo = searchParams.get('to') ?? '';
    const sortField = searchParams.get('sort') as SalesSortField | null;
    const sortDir = (searchParams.get('dir') as SortDirection | null) ?? 'desc';
    const page = parseInt(searchParams.get('page') ?? '1', 10);
    const pageSize = parseInt(searchParams.get('size') ?? '25', 10);

    if (status && VALID_STATUSES.includes(status)) {
      setFilters({ status });
    }
    if (preset && VALID_PRESETS.includes(preset)) {
      setFilters({ datePreset: preset });
    }
    if (search) setFilters({ search });
    if (dateFrom) setFilters({ dateFrom });
    if (dateTo) setFilters({ dateTo });
    if (sortField && VALID_SORTS.includes(sortField)) {
      setSort({ field: sortField, direction: sortDir });
    }
    if (!isNaN(page) && page > 0) setPage(page);
    if (VALID_PAGE_SIZES.includes(pageSize as 25 | 50 | 100)) {
      setPageSize(pageSize as 25 | 50 | 100);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2) On store change: write back to URL
  useEffect(() => {
    if (!initializedRef.current) return;
    const params = new URLSearchParams();
    if (filters.status !== 'All') params.set('status', filters.status);
    if (filters.datePreset !== 'this_fy') params.set('preset', filters.datePreset);
    if (filters.search) params.set('q', filters.search);
    if (filters.datePreset === 'custom') {
      if (filters.dateFrom) params.set('from', filters.dateFrom);
      if (filters.dateTo) params.set('to', filters.dateTo);
    }
    if (sort.field !== 'invoice_number' || sort.direction !== 'desc') {
      params.set('sort', sort.field);
      params.set('dir', sort.direction);
    }
    if (pagination.page !== 1) params.set('page', String(pagination.page));
    if (pagination.pageSize !== 25) params.set('size', String(pagination.pageSize));

    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [filters, sort, pagination.page, pagination.pageSize, pathname, router]);
}
