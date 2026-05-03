'use client';
import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

const maxWidths = {
  sm: 460,
  md: 560,
  lg: 760,
};

export function Modal({ isOpen, onClose, title, children, footer, size = 'md' }: ModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    if (isOpen) document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed', inset: 0,
        backgroundColor: 'rgba(17,24,39,0.5)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="modal-shell"
        style={{
          backgroundColor: 'var(--surface)',
          borderRadius: 20,
          boxShadow: '0 20px 60px rgba(0,0,0,0.15), 0 4px 16px rgba(0,0,0,0.08)',
          width: '100%',
          maxWidth: maxWidths[size],
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          animation: 'modalIn 0.2s ease-out',
        }}
      >
        <style>{`
          @keyframes modalIn {
            from { opacity: 0; transform: translateY(12px); }
            to   { opacity: 1; transform: translateY(0); }
          }
        `}</style>

        {/* Header */}
        <div
          className="pk-actions-wrap shrink-0"
          style={{ padding: '20px 24px 16px', borderBottom: '1px solid #F3F4F6', justifyContent: 'space-between' }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 700, color: '#1A1D23' }}>{title}</h2>
          <button
            onClick={onClose}
            style={{
              background: '#F3F4F6', border: 'none', cursor: 'pointer',
              width: 28, height: 28, borderRadius: 8, color: '#6B7280',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 0.12s',
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#E5E7EB'; (e.currentTarget as HTMLElement).style.color = '#1A1D23'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#F3F4F6'; (e.currentTarget as HTMLElement).style.color = '#6B7280'; }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '20px 24px' }}>
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div
            className="pk-actions-wrap shrink-0"
            style={{
              padding: '16px 24px',
              borderTop: '1px solid #F3F4F6',
              backgroundColor: '#FAFAFA',
              borderRadius: '0 0 20px 20px',
              justifyContent: 'space-between',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
