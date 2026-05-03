'use client';
import { create } from 'zustand';

export type Theme = 'light' | 'dark';

interface UIState {
  theme: Theme;
  mobileSidebarOpen: boolean;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  openMobileSidebar: () => void;
  closeMobileSidebar: () => void;
}

const STORAGE_KEY = 'pk:theme';

const applyTheme = (t: Theme) => {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', t);
};

const initialTheme = (): Theme => {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch { /* localStorage may be blocked */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const useUIStore = create<UIState>((set, get) => ({
  theme: 'light',                 // hydrated by ThemeProvider on mount to avoid SSR mismatch
  mobileSidebarOpen: false,
  setTheme: (t) => {
    try { localStorage.setItem(STORAGE_KEY, t); } catch { /* noop */ }
    applyTheme(t);
    set({ theme: t });
  },
  toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
  openMobileSidebar: () => set({ mobileSidebarOpen: true }),
  closeMobileSidebar: () => set({ mobileSidebarOpen: false }),
}));

// Helpers exported for layout-level hydration + media-query sync
export const hydrateTheme = () => {
  const t = initialTheme();
  applyTheme(t);
  useUIStore.setState({ theme: t });
};
