'use client';
import type { ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  description?: string;
  children?: ReactNode;
}

export function PageHeader({ title, subtitle, description, children }: PageHeaderProps) {
  const openMobileSidebar = useUIStore(s => s.openMobileSidebar);

  return (
    <div
      className="pk-page-header shrink-0"
    >
      <div className="pk-page-header-main">
        <button
          type="button"
          onClick={openMobileSidebar}
          aria-label="Open menu"
          className="mobile-menu-trigger"
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: 6,
            cursor: 'pointer',
            color: 'var(--foreground)',
            marginRight: 8,
            alignItems: 'center',
            alignSelf: 'center',
          }}
        >
          <Menu size={16} />
        </button>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--foreground)', letterSpacing: '-0.3px', lineHeight: 1 }}>
          {title}
        </h1>
        {subtitle && (
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 2 }}>{subtitle}</span>
        )}
        {description && !subtitle && (
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 2 }}>{description}</span>
        )}
      </div>
      {children && (
        <div className="pk-page-header-actions shrink-0">
          {children}
        </div>
      )}
    </div>
  );
}
