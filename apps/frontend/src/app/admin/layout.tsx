'use client';
import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/client/api';
import { getReadySession } from '@/lib/authSession';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { Toaster } from '@/components/ui/Toaster';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const run = async () => {
      try {
        const session = await getReadySession();
        if (!session) {
          window.location.replace('/');
          return;
        }

        const data = await apiClient.get<{ role: string | null }>('/api/v1/auth/me');

        if (data.role !== 'admin') {
          window.location.replace('/dashboard');
          return;
        }

        setChecking(false);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : 'Your account could not be opened.';
        window.location.replace(`/?error=${encodeURIComponent(message)}`);
      }
    };
    run();
  }, []);

  if (checking) {
    return (
      <div className="h-screen flex items-center justify-center" style={{ backgroundColor: '#F5F4F1' }}>
        <div className="flex flex-col items-center gap-3">
          <div style={{ width: 24, height: 24, border: '2px solid #E2DFD8', borderTopColor: '#1B4F82', borderRadius: '50%' }} className="animate-spin" />
          <span style={{ fontSize: 12, color: '#A09EA8', fontWeight: 500 }}>Loading</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: '#F5F4F1' }}>
      <AdminSidebar />
      <main className="flex-1 overflow-y-auto flex flex-col">
        {children}
      </main>
      <Toaster />
    </div>
  );
}
