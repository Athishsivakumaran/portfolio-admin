export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return '₹' + Number(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

export function formatCurrencyFull(amount: number): string {
  return '₹' + Number(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(2);
  return `${dd}/${mm}/${yy}`;
}

export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

export function futureDateISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

export function daysDiff(fromDate: string, toDate: string = todayISO()): number {
  const from = new Date(fromDate).getTime();
  const to = new Date(toDate).getTime();
  return Math.floor((to - from) / (1000 * 60 * 60 * 24));
}

export function getMonthLabel(date: Date = new Date()): string {
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function formatPDFAmount(amount: number): string {
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatPDFAmountRound(amount: number): string {
  return Math.round(amount).toLocaleString('en-IN');
}

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Format ISO date string as "DD MMM YY" (e.g., "11 Apr 26").
 * This is the locked global date format for all register tables.
 */
export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS_SHORT[d.getMonth()];
  const year = String(d.getFullYear()).slice(-2);
  return `${day} ${month} ${year}`;
}

/**
 * Resolve a date preset to concrete from/to ISO date strings.
 * Used by the date filter on every register.
 */
export function resolveDatePreset(
  preset: 'today' | 'this_month' | 'last_month' | 'this_fy' | 'custom'
): { from: string; to: string } {
  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  switch (preset) {
    case 'today':
      return { from: iso(today), to: iso(today) };

    case 'this_month': {
      const from = new Date(today.getFullYear(), today.getMonth(), 1);
      const to = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { from: iso(from), to: iso(to) };
    }

    case 'last_month': {
      const from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const to = new Date(today.getFullYear(), today.getMonth(), 0);
      return { from: iso(from), to: iso(to) };
    }

    case 'this_fy': {
      // Indian FY runs Apr 1 – Mar 31
      const m = today.getMonth(); // 0-11
      const y = today.getFullYear();
      const fyStartYear = m >= 3 ? y : y - 1; // Apr is month 3
      const from = new Date(fyStartYear, 3, 1);
      const to = new Date(fyStartYear + 1, 2, 31);
      return { from: iso(from), to: iso(to) };
    }

    case 'custom':
    default:
      return { from: '', to: '' };
  }
}

export function getMonthOptions(count = 12): { value: string; label: string }[] {
  const options = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; // YYYY-MM
    const label = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    options.push({ value, label });
  }
  return options;
}
