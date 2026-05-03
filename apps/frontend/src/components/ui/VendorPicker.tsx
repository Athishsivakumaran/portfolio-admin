'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Check, X } from 'lucide-react';
import { useVendorStore, type Vendor } from '@/store/useVendorStore';
import { VendorEditModal } from '@/components/modals/VendorEditModal';
import { SANS } from '@/lib/fonts';

interface Props {
  companyId: string;
  value: { id?: string; name: string; gstin?: string };
  onChange: (v: { id?: string; name: string; gstin?: string }) => void;
  error?: string;
  defaultState?: string;
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 10px', border: '1px solid #E5E7EB', borderRadius: 8,
  fontSize: 13, fontFamily: SANS, outline: 'none', boxSizing: 'border-box',
};

export function VendorPicker({ companyId, value, onChange, error, defaultState }: Props) {
  const { vendors, fetchVendors } = useVendorStore();
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const query = value.name;

  useEffect(() => {
    if (companyId) fetchVendors(companyId);
  }, [companyId, fetchVendors]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return vendors.slice(0, 8);
    return vendors
      .filter(v =>
        v.name.toLowerCase().includes(q) ||
        (v.gstin ?? '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [vendors, query]);

  const pickVendor = (v: Vendor) => {
    onChange({ id: v.id, name: v.name, gstin: v.gstin ?? undefined });
    setOpen(false);
  };

  const clearPick = () => {
    onChange({ id: undefined, name: '', gstin: undefined });
    setOpen(true);
  };

  const exactMatch = vendors.some(v => v.name.toLowerCase() === query.trim().toLowerCase());
  const showCreate = query.trim().length > 1 && !exactMatch;

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      {value.id ? (
        // Locked / chosen state
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', backgroundColor: '#EAF4EF', border: '1px solid #b2d8c5', borderRadius: 8 }}>
          <Check size={14} style={{ color: '#1A6B4A' }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, color: '#1A1D23', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value.name}</div>
            {value.gstin && (
              <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 11, color: '#6B7280' }}>{value.gstin}</div>
            )}
          </div>
          <button
            type="button"
            onClick={clearPick}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6B7280', padding: 2 }}
            aria-label="Change vendor"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <>
          <input
            type="text"
            value={query}
            onChange={e => {
              const v = e.target.value;
              onChange({ id: undefined, name: v, gstin: value.gstin });
              setOpen(true);
              setHighlight(0);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={e => {
              if (!open) return;
              const total = matches.length + (showCreate ? 1 : 0);
              if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight(h => (h + 1) % total); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight(h => (h - 1 + total) % total); }
              else if (e.key === 'Enter') {
                e.preventDefault();
                if (highlight < matches.length) pickVendor(matches[highlight]);
                else if (showCreate) setCreateOpen(true);
              } else if (e.key === 'Escape') setOpen(false);
            }}
            placeholder="Search or type vendor name…"
            style={inputStyle}
          />
          {open && (matches.length > 0 || showCreate) && (
            <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 50, backgroundColor: '#FFF', border: '1px solid #E5E7EB', borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.08)', maxHeight: 260, overflowY: 'auto' }}>
              {matches.map((v, i) => {
                const hl = i === highlight;
                return (
                  <div
                    key={v.id}
                    onMouseDown={e => { e.preventDefault(); pickVendor(v); }}
                    onMouseEnter={() => setHighlight(i)}
                    style={{ padding: '8px 12px', cursor: 'pointer', backgroundColor: hl ? '#F9FAFB' : 'transparent', borderBottom: '1px solid #F3F4F6' }}
                  >
                    <div style={{ fontFamily: SANS, fontSize: 13, fontWeight: 600, color: '#1A1D23' }}>{v.name}</div>
                    {v.gstin && (
                      <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 11, color: '#9CA3AF' }}>{v.gstin}</div>
                    )}
                  </div>
                );
              })}
              {showCreate && (
                <div
                  onMouseDown={e => { e.preventDefault(); setCreateOpen(true); }}
                  onMouseEnter={() => setHighlight(matches.length)}
                  style={{ padding: '8px 12px', cursor: 'pointer', backgroundColor: highlight === matches.length ? '#F9FAFB' : 'transparent', display: 'flex', alignItems: 'center', gap: 8 }}
                >
                  <Plus size={13} style={{ color: '#1A6B4A' }} />
                  <span style={{ fontFamily: SANS, fontSize: 13, color: '#1A6B4A', fontWeight: 600 }}>
                    Create new vendor: &ldquo;{query.trim()}&rdquo;
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {error && <span style={{ fontFamily: SANS, fontSize: 11.5, color: '#C13535', marginTop: 4, display: 'block' }}>{error}</span>}

      <VendorEditModal
        vendor={null}
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        companyId={companyId}
        defaultState={defaultState}
        initialName={query.trim()}
        onSaved={v => {
          onChange({ id: v.id, name: v.name, gstin: v.gstin ?? undefined });
          setOpen(false);
        }}
      />
    </div>
  );
}
