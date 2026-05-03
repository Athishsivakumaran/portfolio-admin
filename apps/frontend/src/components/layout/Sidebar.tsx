'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutGrid, FileText, ShoppingCart, Receipt, CreditCard,
  BarChart2, Settings, LogOut, TrendingUp, Users, Truck, Sun, Moon,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useCompanyStore } from '@/store/useCompanyStore';
import { useUIStore } from '@/store/useUIStore';
import { useRouter } from 'next/navigation';
import { getFiscalYear } from '@/lib/fiscalYear';

function getIstNowParts(d: Date) {
  const tz = 'Asia/Kolkata';
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
  const date = new Intl.DateTimeFormat('en-IN', {
    timeZone: tz, day: '2-digit', month: 'short',
  }).format(d);
  const time = new Intl.DateTimeFormat('en-IN', {
    timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
  const fyFull = getFiscalYear(ymd);
  const [y1, y2] = fyFull.split('-');
  return { fyBadge: `FY ${y1.slice(2)}-${y2.slice(2)}`, date, time };
}

const navSections = [
  {
    title: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutGrid },
    ],
  },
  {
    title: 'Transactions',
    items: [
      { href: '/sales',     label: 'Sales',     icon: FileText },
      { href: '/purchases', label: 'Purchases', icon: ShoppingCart },
      { href: '/receipts',  label: 'Receipts',  icon: Receipt },
      { href: '/payments',  label: 'Payments',  icon: CreditCard },
    ],
  },
  {
    title: 'Contacts',
    items: [
      { href: '/customers', label: 'Customers', icon: Users },
      { href: '/vendors',   label: 'Vendors',   icon: Truck },
    ],
  },
  {
    title: 'Insights',
    items: [
      { href: '/reports', label: 'Reports', icon: BarChart2 },
    ],
  },
];

const bottomItems = [
  { href: '/settings', label: 'Company Settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { company } = useCompanyStore();
  const { theme, toggleTheme, mobileSidebarOpen, closeMobileSidebar } = useUIStore();

  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const ist = getIstNowParts(now);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push('/');
  };

  const initials = company?.name
    ? company.name.split(' ').map((w: string) => w[0]).slice(0, 2).join('').toUpperCase()
    : 'PK';

  return (
    <aside
      className="app-sidebar w-[220px] shrink-0 h-screen flex flex-col"
      data-mobile-open={mobileSidebarOpen ? 'true' : 'false'}
      style={{ backgroundColor: '#1a1a2e' }}
    >
      {/* Logo section */}
      <div style={{ padding: '20px 18px 16px' }}>
        <div className="flex items-center gap-2.5">
          <div
            className="shrink-0 flex items-center justify-center"
            style={{ width: 32, height: 32, backgroundColor: '#1A6B4A', borderRadius: 10 }}
          >
            <TrendingUp size={14} strokeWidth={2} className="text-white" />
          </div>
          <div>
            <p style={{ fontSize: 16, fontWeight: 700, color: 'white', letterSpacing: '-0.3px', lineHeight: 1.2 }}>
              ProfitKeeper
            </p>
            <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.5px', textTransform: 'uppercase' as const }}>
              GST Bookkeeping
            </p>
          </div>
        </div>
      </div>

      {/* Company chip */}
      {company && (
        <div
          style={{
            margin: '10px 12px 4px',
            padding: '10px 12px',
            backgroundColor: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.10)',
            borderRadius: 12,
          }}
        >
          <p style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.88)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {company.name}
          </p>
          {company.gstin && (
            <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.32)', fontFamily: 'monospace', marginTop: 2 }}>
              {company.gstin}
            </p>
          )}
        </div>
      )}

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto" style={{ padding: '10px 0' }}>
        {navSections.map((section) => (
          <div key={section.title}>
            <p
              style={{
                fontSize: 10,
                fontWeight: 600,
                color: 'rgba(255,255,255,0.28)',
                letterSpacing: '1.2px',
                textTransform: 'uppercase' as const,
                padding: '16px 18px 5px',
              }}
            >
              {section.title}
            </p>
            <div style={{ marginBottom: 4 }}>
              {section.items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(href + '/');
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={closeMobileSidebar}
                    className="flex items-center gap-2.5 transition-all duration-150"
                    style={{
                      padding: '9px 14px',
                      borderRadius: 10,
                      margin: '0 8px 2px',
                      borderLeft: active ? '2px solid #1A6B4A' : '2px solid transparent',
                      backgroundColor: active ? 'rgba(26,107,74,0.22)' : 'transparent',
                      color: active ? '#4ade80' : 'rgba(255,255,255,0.55)',
                      fontSize: 13.5,
                      fontWeight: active ? 600 : 500,
                      textDecoration: 'none',
                    }}
                    onMouseEnter={e => {
                      if (!active) {
                        (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.07)';
                        (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.85)';
                      }
                    }}
                    onMouseLeave={e => {
                      if (!active) {
                        (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
                        (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.55)';
                      }
                    }}
                  >
                    <Icon
                      size={16}
                      strokeWidth={active ? 2 : 1.5}
                      style={{ opacity: active ? 1 : 0.7, flexShrink: 0 }}
                    />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', padding: 14 }}>
        {/* User avatar + FY + IST clock */}
        <div className="flex items-center gap-2 mb-3" style={{ minWidth: 0 }}>
          <div
            className="flex items-center justify-center shrink-0"
            style={{
              width: 30, height: 30, borderRadius: '50%',
              backgroundColor: '#1A6B4A',
              fontSize: 11, fontWeight: 700, color: 'white',
            }}
          >
            {initials}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span
              style={{
                backgroundColor: 'rgba(26,107,74,0.2)',
                color: '#4ade80',
                fontSize: 11,
                fontFamily: 'monospace',
                padding: '3px 8px',
                borderRadius: 20,
                alignSelf: 'flex-start',
              }}
            >
              {ist?.fyBadge ?? 'FY —'}
            </span>
            <span
              style={{
                fontSize: 10,
                color: 'rgba(255,255,255,0.45)',
                fontFamily: 'monospace',
                whiteSpace: 'nowrap',
                paddingLeft: 2,
              }}
              suppressHydrationWarning
            >
              {ist ? `${ist.date} · ${ist.time} IST` : '—'}
            </span>
          </div>
        </div>

        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex items-center gap-2.5 w-full transition-all duration-150 cursor-pointer"
          style={{
            padding: '7px 8px',
            borderRadius: 8,
            color: 'rgba(255,255,255,0.4)',
            fontSize: 12.5,
            background: 'none',
            border: 'none',
            marginBottom: 1,
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.07)';
            (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.85)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
            (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.4)';
          }}
        >
          {theme === 'dark' ? <Sun size={14} strokeWidth={1.5} style={{ opacity: 0.7 }} /> : <Moon size={14} strokeWidth={1.5} style={{ opacity: 0.6 }} />}
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>

        {/* Bottom nav items */}
        {bottomItems.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={closeMobileSidebar}
            className="flex items-center gap-2.5 transition-all duration-150"
            style={{
              padding: '7px 8px',
              borderRadius: 8,
              color: 'rgba(255,255,255,0.4)',
              fontSize: 12.5,
              textDecoration: 'none',
              marginBottom: 1,
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.07)';
              (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.85)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
              (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.4)';
            }}
          >
            <Icon size={14} strokeWidth={1.5} style={{ opacity: 0.6 }} />
            {label}
          </Link>
        ))}

        <button
          onClick={handleSignOut}
          className="flex items-center gap-2.5 w-full transition-all duration-150 cursor-pointer"
          style={{
            padding: '7px 8px',
            borderRadius: 8,
            color: 'rgba(255,255,255,0.4)',
            fontSize: 12.5,
            background: 'none',
            border: 'none',
            marginTop: 1,
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(239,68,68,0.12)';
            (e.currentTarget as HTMLElement).style.color = 'rgba(252,165,165,0.9)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
            (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.4)';
          }}
        >
          <LogOut size={14} strokeWidth={1.5} style={{ opacity: 0.6 }} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
