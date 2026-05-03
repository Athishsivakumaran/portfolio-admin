'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/client/api';
import { supabase } from '@/lib/supabaseClient';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useUIStore, hydrateTheme } from '@/store/useUIStore';
import { Sidebar } from '@/components/layout/Sidebar';
import { Toaster } from '@/components/ui/Toaster';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { fetchCompany } = useCompanyStore();
  const { mobileSidebarOpen, closeMobileSidebar } = useUIStore();
  const [checking, setChecking] = useState(true);

  // Hydrate the theme from localStorage / OS preference once on mount
  useEffect(() => { hydrateTheme(); }, []);

  useEffect(() => {
    const run = async () => {
      try {
        // getUser() validates the JWT server-side — catches stale/expired sessions
        // that getSession() would accept from local cache.
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!user || error) {
          window.location.replace('/');
          return;
        }

        const data = await apiClient.get<{ role: string | null }>('/api/v1/auth/me');

        if (data.role === 'admin') {
          window.location.replace('/admin');
          return;
        }

        await fetchCompany();
        setChecking(false);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : 'Your account could not be opened.';
        window.location.replace(`/?error=${encodeURIComponent(message)}`);
      }
    };
    run();
  }, [fetchCompany, router]);

  if (checking) {
    return (
      <div className="h-screen flex items-center justify-center" style={{ backgroundColor: '#F7F8FA' }}>
        <div className="flex flex-col items-center gap-3">
          <div style={{ width: 20, height: 20, border: '2px solid #E5E7EB', borderTopColor: '#1A6B4A', borderRadius: '50%' }} className="animate-spin" />
          <span style={{ fontSize: 12, color: '#9CA3AF', fontWeight: 500 }}>Loading</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--background)' }}>
      <Sidebar />
      {mobileSidebarOpen && (
        <div className="mobile-sidebar-backdrop" onClick={closeMobileSidebar} />
      )}
      <main className="flex-1 min-w-0 overflow-y-auto flex flex-col">
        {children}
      </main>
      <Toaster />
    </div>
  );
}
