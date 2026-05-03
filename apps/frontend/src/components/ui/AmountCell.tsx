import { Rupee } from './Rupee';

interface AmountCellProps {
  amount: number | null | undefined;
  color?: 'default' | 'green' | 'red' | 'amber' | 'blue';
  rounded?: boolean;
  /**
   * When true, renders an em-dash for zero amounts instead of "₹0".
   * Use on Received/Balance columns where zero means "nothing yet" rather than a meaningful zero.
   */
  emptyWhenZero?: boolean;
}

const colorMap: Record<string, string> = {
  default: '#1A1D23',
  green:   '#1A6B4A',
  red:     '#C13535',
  amber:   '#A8560A',
  blue:    '#1B4F82',
};

const EM_DASH_STYLE = { color: '#9CA3AF', fontSize: 13 };

export function AmountCell({
  amount,
  color = 'default',
  rounded = true,
  emptyWhenZero = false,
}: AmountCellProps) {
  if (amount === null || amount === undefined) {
    return <span style={EM_DASH_STYLE}>—</span>;
  }

  const val = rounded ? Math.round(Number(amount)) : Number(amount);

  if (emptyWhenZero && val === 0) {
    return <span style={EM_DASH_STYLE}>—</span>;
  }

  // Zero amounts always render in muted grey, regardless of color prop
  const resolvedColor = val === 0 && color !== 'default' ? '#9CA3AF' : colorMap[color];

  return (
    <span style={{ fontSize: 13.5, fontWeight: 500, color: resolvedColor }}>
      <Rupee />{val.toLocaleString('en-IN')}
    </span>
  );
}
