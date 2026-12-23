import { ArrowUpDown } from 'lucide-react';
import type { EventSort } from '@/types/event';

const SORT_OPTIONS: { value: EventSort; label: string }[] = [
  { value: 'startDate', label: 'Date: Soonest first' },
  { value: '-startDate', label: 'Date: Latest first' },
  { value: 'price', label: 'Price: Low to high' },
  { value: '-price', label: 'Price: High to low' },
  { value: '-rating', label: 'Rating: Highest rated' },
  { value: '-createdAt', label: 'Newest listings' },
];

interface SortDropdownProps {
  value: EventSort;
  onChange: (value: EventSort) => void;
  className?: string;
}

export function SortDropdown({ value, onChange, className }: SortDropdownProps) {
  return (
    <div className={className}>
      <label htmlFor="event-sort" className="label-field">
        Sort events
      </label>
      <div className="relative">
        <ArrowUpDown
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <select
          id="event-sort"
          value={value}
          onChange={(event) => onChange(event.target.value as EventSort)}
          className="input-field appearance-none py-2.5 pr-8 pl-10 font-medium"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default SortDropdown;
