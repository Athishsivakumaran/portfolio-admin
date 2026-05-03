'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutGrid, List, FileText, LogOut, TrendingUp, Users, Star, Plus, BellRing } from 'lucide-react';
import { apiClient } from '@/lib/client/api';
import { supabase } from '@/lib/supabaseClient';
import { useAdminStore } from '@/store/useAdminStore';
import { getHealthStatus } from '@/store/useAdminStore';
import { SANS } from '@/lib/fonts';

function NavItem({ href, label, icon: Icon, exact, badge }: {
  href: string; label: string; icon: React.ElementType; exact?: boolean; badge?: number;
}) {
  const pathname = usePathname();
  const active   = exact ? pathname === href : pathname.startsWith(href);
  return (
    <Link
      href={href}
      className="flex items-center gap-2.5 transition-all duration-150"
      style={{
        padding: '7.5px 14px', borderRadius: 6, margin: '0 6px 1px',
        borderLeft: active ? '2px solid #60a5fa' : '2px solid transparent',
        backgroundColor: active ? 'rgba(27,79,130,0.25)' : 'transparent',
        color: active ? '#93c5fd' : 'rgba(255,255,255,0.55)',
        fontSize: 13, fontWeight: active ? 600 : 500, textDecoration: 'none',
        display: 'flex', alignItems: 'center',
      }}
      onMouseEnter={e => {
        if (!active) {
          (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.05)';
          (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.8)';
        }
      }}
      onMouseLeave={e => {
        if (!active) {
          (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
          (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.55)';
        }
      }}
    >
      <Icon size={14} strokeWidth={active ? 2 : 1.5} style={{ opacity: active ? 1 : 0.6, flexShrink: 0 }} />
      <span style={{ flex: 1 }}>{label}</span>
      {badge !== undefined && badge > 0 && (
        <span style={{
          backgroundColor: '#ef4444', color: '#fff', fontFamily: SANS,
          fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 10, minWidth: 18, textAlign: 'center',
        }}>{badge}</span>
      )}
    </Link>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <p style={{ fontSize: 9.5, fontWeight: 700, color: 'rgba(255,255,255,0.25)', letterSpacing: '1px', textTransform: 'uppercase', padding: '14px 16px 5px', fontFamily: SANS }}>
      {children}
    </p>
  );
}

export function AdminSidebar() {
  const router   = useRouter();
  const { companies, fetchAllCompanies } = useAdminStore();
  const [userName, setUserName] = useState('Admin');
  const [userInitials, setUserInitials] = useState('A');
  const [accessRequestCount, setAccessRequestCount] = useState(0);

  useEffect(() => {
    if (companies.length === 0) fetchAllCompanies();
    apiClient.get<{ fullName: string | null; email: string | null }>('/api/v1/auth/me').then((auth) => {
      const name = auth.fullName ?? auth.email ?? 'Admin';
      setUserName(name);
      setUserInitials(name.split(' ').map((w: string) => w[0]).slice(0, 2).join('').toUpperCase());
    }).catch(() => {});
    apiClient.get<{ openCount: number; requests: unknown[] }>('/api/v1/admin/access-requests').then((response) => {
      setAccessRequestCount(response.openCount ?? 0);
    }).catch(() => {});
  }, [companies.length, fetchAllCompanies]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push('/');
  };

  const totalClients  = companies.length;
  const pendingCount  = companies.filter(s => getHealthStatus(s) === 'watch' || getHealthStatus(s) === 'risk').length;

  return (
    <aside className="w-[216px] shrink-0 h-screen flex flex-col" style={{ backgroundColor: '#1a1a2e' }}>
      {/* Logo */}
      <div style={{ padding: '18px 16px 14px' }}>
        <div className="flex items-center gap-2.5">
          <div className="shrink-0 flex items-center justify-center" style={{ width: 28, height: 28, backgroundColor: '#1B4F82', borderRadius: 7 }}>
            <TrendingUp size={13} strokeWidth={2} className="text-white" />
          </div>
          <div>
            <p style={{ fontSize: 15, fontWeight: 700, color: 'white', letterSpacing: '-0.3px', lineHeight: 1.2 }}>ProfitKeeper</p>
            <p style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', fontFamily: 'monospace', letterSpacing: '0.6px', textTransform: 'uppercase' }}>Super Admin</p>
          </div>
        </div>
      </div>

      {/* SUPER ADMIN pill */}
      <div style={{ margin: '0 10px 6px' }}>
        <div style={{ backgroundColor: '#1A6B4A', borderRadius: 6, padding: '7px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, color: '#fff', letterSpacing: '1px', textTransform: 'uppercase' }}>Super Admin</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto" style={{ padding: '6px 0' }}>
        <SectionLabel>Overview</SectionLabel>
        <NavItem href="/admin/dashboard" label="Dashboard" icon={LayoutGrid} />

        <SectionLabel>Clients</SectionLabel>
        <NavItem href="/admin"         label="All Clients"     icon={Users}    exact badge={totalClients}  />
        <NavItem href="/admin/pending" label="Pending Review"  icon={Star}          badge={pendingCount}   />

        {/* Add New Client — action link */}
        <Link
          href="/admin?add=true"
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '7.5px 14px', margin: '0 6px 1px', borderRadius: 6,
            color: 'rgba(255,255,255,0.4)', fontSize: 13, textDecoration: 'none',
            borderLeft: '2px solid transparent',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.05)';
            (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.7)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
            (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.4)';
          }}
        >
          <Plus size={13} strokeWidth={1.5} style={{ opacity: 0.6 }} />
          <span>Add New Client</span>
        </Link>

        <SectionLabel>Compliance</SectionLabel>
        <NavItem href="/admin/gst"     label="GST Overview"   icon={FileText}  />
        <NavItem href="/admin/entries" label="All Entries"     icon={List}      />

        <SectionLabel>Follow-up</SectionLabel>
        <NavItem href="/admin/access-requests" label="Access Requests" icon={BellRing} badge={accessRequestCount} />
      </nav>

      {/* Footer — user profile */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', padding: '10px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 8 }}>
          <div style={{ width: 32, height: 32, borderRadius: '50%', backgroundColor: '#1B4F82', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <span style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, color: '#fff' }}>{userInitials}</span>
          </div>
          <div style={{ overflow: 'hidden' }}>
            <p style={{ fontFamily: SANS, fontSize: 12.5, fontWeight: 600, color: 'rgba(255,255,255,0.85)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {userName.split(' ').slice(0, 2).join(' ')}
            </p>
            <p style={{ fontFamily: SANS, fontSize: 10.5, color: 'rgba(255,255,255,0.35)', margin: 0 }}>Super Admin · CA</p>
          </div>
        </div>

        <button
          onClick={handleSignOut}
          className="flex items-center gap-2.5 w-full transition-all duration-150 cursor-pointer"
          style={{ padding: '6px 8px', borderRadius: 6, color: 'rgba(255,255,255,0.4)', fontSize: 12.5, background: 'none', border: 'none' }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(239,68,68,0.12)'; (e.currentTarget as HTMLElement).style.color = 'rgba(252,165,165,0.9)'; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.4)'; }}
        >
          <LogOut size={13} strokeWidth={1.5} style={{ opacity: 0.5 }} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
