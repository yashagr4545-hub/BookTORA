import { cn } from '@/utils/cn';
import { formatCurrency } from '@/utils/format';

interface PriceDisplayProps {
  amount: number;
  currency?: string;
  from?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-xl',
};

/**
 * One money formatter for the whole UI. Amounts are integer minor units.
 */
export function PriceDisplay({
  amount,
  currency = 'INR',
  from = false,
  className,
  size = 'md',
}: PriceDisplayProps) {
  if (amount === 0) {
    return (
      <span className={cn('font-bold text-emerald-600', SIZE_CLASSES[size], className)}>
        Free
      </span>
    );
  }

  return (
    <span className={cn('font-bold text-navy-950 tabular-nums', SIZE_CLASSES[size], className)}>
      {from && <span className="mr-1 text-xs font-medium text-slate-500">From</span>}
      {formatCurrency(amount, currency)}
    </span>
  );
}

export default PriceDisplay;
