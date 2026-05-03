import type { LucideIcon } from 'lucide-react';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface KPICardProps {
  label: string;
  value: string | number;
  sub?: string;
  accentColor?: string;
  valueColor?: string;
  /** If true, value is text not a currency amount */
  isText?: boolean;
  onClick?: () => void;
  /** Icon component from lucide-react */
  icon?: LucideIcon;
  /** Icon circle background colour */
  iconBg?: string;
  /** Icon colour */
  iconColor?: string;
  /** Trend percentage (positive = up, negative = down) */
  trend?: number | null;
  /** Whether higher is better (default true) */
  higherIsBetter?: boolean;
  /** Label for trend context e.g. "vs last month" */
  trendLabel?: string;
}

export function KPICard({
  label, value, sub, valueColor = '#1A1D23', isText, onClick,
  icon: Icon, iconBg = '#EAF4EF', iconColor = '#1A6B4A',
  trend, higherIsBetter = true, trendLabel,
}: KPICardProps) {
  const formatted = isText
    ? value
    : typeof value === 'number'
      ? '₹' + Math.round(value).toLocaleString('en-IN')
      : value;

  const isUp   = trend != null && trend >= 0;
  const isGood = higherIsBetter ? isUp : !isUp;

  return (
    <div
      onClick={onClick}
      style={{
        backgroundColor: '#FFFFFF',
        border: '1px solid #E5E7EB',
        borderRadius: 16,
        boxShadow: '0 1px 4px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)',
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {/* Top row: icon circle + label */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {Icon && (
            <div style={{
              width: 44, height: 44, borderRadius: 12,
              backgroundColor: iconBg,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              <Icon size={20} color={iconColor} strokeWidth={1.75} />
            </div>
          )}
          <p style={{ fontSize: 13, fontWeight: 500, color: '#6B7280' }}>{label}</p>
        </div>
      </div>

      {/* Value */}
      <p style={{
        fontSize: isText ? 20 : 28,
        fontWeight: 700,
        letterSpacing: '-0.5px',
        color: valueColor,
        lineHeight: 1,
      }}>
        {formatted}
      </p>

      {/* Trend / sub row */}
      {(trend != null || sub || trendLabel) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {trend != null && (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 3,
              padding: '3px 8px', borderRadius: 20,
              fontSize: 12, fontWeight: 600,
              backgroundColor: isGood ? '#EAF4EF' : '#FDF0EF',
              color: isGood ? '#1A6B4A' : '#C13535',
            }}>
              {isUp
                ? <TrendingUp size={12} />
                : <TrendingDown size={12} />}
              {isUp ? '+' : ''}{Math.abs(trend).toFixed(1)}%
            </span>
          )}
          {(trendLabel || sub) && (
            <span style={{ fontSize: 12, color: '#9CA3AF' }}>{trendLabel ?? sub}</span>
          )}
        </div>
      )}
    </div>
  );
}
