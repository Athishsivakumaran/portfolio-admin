'use client';
import { X, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';
import { useToastStore } from '@/store/useToastStore';

const iconMap: Record<string, React.ReactNode> = {
  success: (
    <div style={{ width: 20, height: 20, borderRadius: '50%', backgroundColor: '#1A6B4A', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <CheckCircle size={12} color="white" strokeWidth={2.5} />
    </div>
  ),
  error: (
    <div style={{ width: 20, height: 20, borderRadius: '50%', backgroundColor: '#C13535', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <XCircle size={12} color="white" strokeWidth={2.5} />
    </div>
  ),
  warning: (
    <div style={{ width: 20, height: 20, borderRadius: '50%', backgroundColor: '#A8560A', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <AlertTriangle size={12} color="white" strokeWidth={2.5} />
    </div>
  ),
  info: (
    <div style={{ width: 20, height: 20, borderRadius: '50%', backgroundColor: '#1B4F82', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <CheckCircle size={12} color="white" strokeWidth={2.5} />
    </div>
  ),
};

export function Toaster() {
  const { toasts, remove } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div style={{
      position: 'fixed',
      bottom: 24,
      right: 24,
      zIndex: 9999,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      pointerEvents: 'none',
    }}>
      {toasts.map(toast => (
        <div
          key={toast.id}
          style={{
            backgroundColor: '#1A1D23',
            color: '#FFFFFF',
            padding: '12px 18px',
            borderRadius: 12,
            fontSize: 13.5,
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            minWidth: 240,
            maxWidth: 380,
            boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
            pointerEvents: 'all',
            animation: 'toastIn 0.2s ease-out',
          }}
        >
          <style>{`
            @keyframes toastIn {
              from { opacity: 0; transform: translateY(8px); }
              to   { opacity: 1; transform: translateY(0); }
            }
          `}</style>
          {iconMap[toast.type] ?? iconMap.info}
          <span style={{ flex: 1 }}>{toast.message}</span>
          <button
            onClick={() => remove(toast.id)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.5)', padding: 2, display: 'flex', alignItems: 'center', borderRadius: 4 }}
            onMouseEnter={e => { e.currentTarget.style.color = '#FFFFFF'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.5)'; }}
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
