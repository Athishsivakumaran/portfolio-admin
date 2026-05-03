'use client';

interface FilterBarProps {
  search: string;
  onSearchChange: (v: string) => void;
  searchPlaceholder?: string;
  filters: string[];
  activeFilter: string;
  onFilterChange: (v: string) => void;
}

export function FilterBar({
  search, onSearchChange, searchPlaceholder = 'Search…',
  filters, activeFilter, onFilterChange,
}: FilterBarProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      {/* Search input */}
      <input
        type="text"
        placeholder={searchPlaceholder}
        value={search}
        onChange={e => onSearchChange(e.target.value)}
        style={{
          fontSize: 13.5, color: '#1A1D23',
          padding: '9px 14px', width: 280, maxWidth: '100%',
          border: '1px solid #E5E7EB', borderRadius: 10,
          backgroundColor: '#FFFFFF', outline: 'none',
          transition: 'border-color 0.12s, box-shadow 0.12s',
        }}
        onFocus={e => {
          e.currentTarget.style.borderColor = '#1A6B4A';
          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(26,107,74,0.08)';
        }}
        onBlur={e => {
          e.currentTarget.style.borderColor = '#E5E7EB';
          e.currentTarget.style.boxShadow = 'none';
        }}
      />

      {/* Filter pills */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {filters.map(f => {
          const active = activeFilter === f;
          return (
            <button
              key={f}
              onClick={() => onFilterChange(f)}
              style={{
                fontSize: 13, fontWeight: 500,
                padding: '7px 16px', borderRadius: 20, cursor: 'pointer',
                border: active ? 'none' : '1px solid #E5E7EB',
                backgroundColor: active ? '#1A6B4A' : '#FFFFFF',
                color: active ? '#FFFFFF' : '#6B7280',
                transition: 'all 0.12s',
                boxShadow: active ? '0 2px 8px rgba(26,107,74,0.25)' : 'none',
              }}
              onMouseEnter={e => {
                if (!active) {
                  e.currentTarget.style.borderColor = '#1A6B4A';
                  e.currentTarget.style.color = '#1A6B4A';
                }
              }}
              onMouseLeave={e => {
                if (!active) {
                  e.currentTarget.style.borderColor = '#E5E7EB';
                  e.currentTarget.style.color = '#6B7280';
                }
              }}
            >
              {f}
            </button>
          );
        })}
      </div>
    </div>
  );
}
