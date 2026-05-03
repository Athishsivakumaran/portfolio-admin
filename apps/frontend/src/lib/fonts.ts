// Explicit font-family strings for inline styles.
// Using explicit names (not just var()) so they work even before
// the CSS variable is resolved (e.g. during SSR or in iframes).

export const SANS = "var(--font-dm-sans), 'DM Sans', var(--font-noto-sans), 'Noto Sans', system-ui, sans-serif";
export const MONO = "var(--font-jetbrains), 'JetBrains Mono', monospace";

// Pre-built style fragments
export const thBase = {
  fontFamily: SANS,
  fontSize: 11,
  fontWeight: 600,
  textTransform: 'uppercase' as const,
  letterSpacing: '0.6px',
  color: '#9CA3AF',
  padding: '10px 16px',
  backgroundColor: '#F9FAFB',
  borderBottom: '1px solid #E5E7EB',
  whiteSpace: 'nowrap' as const,
  textAlign: 'left' as const,
};

export const thRight = { ...thBase, textAlign: 'right' as const };

export const tdBase = {
  fontFamily: SANS,
  fontSize: 13.5,
  padding: '12px 16px',
  color: '#1A1D23',
  borderBottom: '1px solid #F3F4F6',
};

// Technical identifiers (invoice#, bill#). Kept under the same name for backwards-compat,
// but now uses DM Sans for visual uniformity with the rest of the row.
export const tdMono = {
  ...tdBase,
  fontFamily: SANS,
  fontSize: 12.5,
  fontWeight: 700,
};

export const tdMuted = { ...tdBase, color: '#6B7280', fontSize: 13 };
