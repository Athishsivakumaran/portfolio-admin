import type { AgingBucket } from '@/types';

export interface AgingBucketData {
  bucket: AgingBucket;
  total: number;
  count: number;
  color: string;
}

export function getAgingBucket(days: number): AgingBucket {
  if (days <= 30) return '0-30 days';
  if (days <= 60) return '31-60 days';
  if (days <= 90) return '61-90 days';
  return '90+ days';
}

export function getAgingColor(bucket: AgingBucket): string {
  const colors: Record<AgingBucket, string> = {
    '0-30 days':  'text-green-700 bg-green-50',
    '31-60 days': 'text-amber-700 bg-amber-50',
    '61-90 days': 'text-orange-700 bg-orange-50',
    '90+ days':   'text-red-700 bg-red-50',
  };
  return colors[bucket];
}

export function getAgingBarColor(bucket: AgingBucket): string {
  const colors: Record<AgingBucket, string> = {
    '0-30 days':  '#1A6B4A',
    '31-60 days': '#A8560A',
    '61-90 days': '#C05A0A',
    '90+ days':   '#C13535',
  };
  return colors[bucket];
}

export function buildAgingSummary(items: { balance: number; days: number }[]): AgingBucketData[] {
  const buckets: AgingBucket[] = ['0-30 days', '31-60 days', '61-90 days', '90+ days'];
  const map: Record<AgingBucket, AgingBucketData> = {
    '0-30 days':  { bucket: '0-30 days',  total: 0, count: 0, color: '#1A6B4A' },
    '31-60 days': { bucket: '31-60 days', total: 0, count: 0, color: '#A8560A' },
    '61-90 days': { bucket: '61-90 days', total: 0, count: 0, color: '#C05A0A' },
    '90+ days':   { bucket: '90+ days',   total: 0, count: 0, color: '#C13535' },
  };

  items.forEach(item => {
    const b = getAgingBucket(item.days);
    map[b].total += item.balance;
    map[b].count += 1;
  });

  return buckets.map(b => map[b]);
}
