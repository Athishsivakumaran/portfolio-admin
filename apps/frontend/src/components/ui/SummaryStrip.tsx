import { Rupee } from './Rupee';

interface StripItem {
  label: string;
  value: string | number;
  color?: 'default' | 'green' | 'red' | 'amber' | 'blue';
}

const valueColors: Record<string, string> = {
  default: '#1A1D23',
  green:   '#1A6B4A',
  red:     '#C13535',
  amber:   '#A8560A',
  blue:    '#1B4F82',
};

export function SummaryStrip({ items }: { items: StripItem[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length}, 1fr)`, gap: 12 }}>
      {items.map((item) => {
        const color = item.color ?? 'default';
        const rounded = typeof item.value === 'number' ? Math.round(item.value) : null;
        return (
          <div
            key={item.label}
            style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E5E7EB',
              borderRadius: 14,
              padding: '14px 18px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            }}
          >
            <p style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase' as const, letterSpacing: '0.6px', color: '#9CA3AF', marginBottom: 6 }}>
              {item.label}
            </p>
            <p style={{ fontSize: 20, fontWeight: 700, color: valueColors[color] }}>
              {rounded !== null
                ? <><Rupee />{rounded.toLocaleString('en-IN')}</>
                : item.value}
            </p>
          </div>
        );
      })}
    </div>
  );
}
