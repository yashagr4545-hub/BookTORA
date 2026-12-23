import { useEffect, useState, type FormEvent } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CATEGORY_LIST, CITY_SUGGESTIONS } from '@/data/categories';
import type { EventFilters } from '@/hooks/useEventFilters';
import type { EventCategory } from '@/types/event';
import { cn } from '@/utils/cn';

interface FilterPanelProps {
  filters: EventFilters;
  hasActiveFilters: boolean;
  onApply: (patch: Partial<EventFilters>) => void;
  onClear: () => void;
}

interface DraftState {
  q: string;
  category: EventCategory | '';
  city: string;
  dateFrom: string;
  dateTo: string;
  priceMin: string;
  priceMax: string;
  free: boolean;
}

function toDraft(filters: EventFilters): DraftState {
  return {
    q: filters.q,
    category: filters.category,
    city: filters.city,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    priceMin: typeof filters.priceMin === 'number' ? String(filters.priceMin / 100) : '',
    priceMax: typeof filters.priceMax === 'number' ? String(filters.priceMax / 100) : '',
    free: filters.free,
  };
}

function parseRupeesToPaise(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return undefined;
  return Math.round(amount * 100);
}

export function FilterPanel({ filters, hasActiveFilters, onApply, onClear }: FilterPanelProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DraftState>(() => toDraft(filters));
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(toDraft(filters));
    setFormError(null);
  }, [
    filters.q,
    filters.category,
    filters.city,
    filters.dateFrom,
    filters.dateTo,
    filters.priceMin,
    filters.priceMax,
    filters.free,
  ]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    const priceMin = parseRupeesToPaise(draft.priceMin);
    const priceMax = parseRupeesToPaise(draft.priceMax);
    if (typeof priceMin === 'number' && typeof priceMax === 'number' && priceMin > priceMax) {
      setFormError('Minimum price cannot be higher than maximum price.');
      return;
    }
    if (draft.dateFrom && draft.dateTo && draft.dateFrom > draft.dateTo) {
      setFormError('Start date must be on or before the end date.');
      return;
    }

    setFormError(null);
    setOpen(false);
    onApply({
      q: draft.q.trim(),
      category: draft.category,
      city: draft.city.trim(),
      dateFrom: draft.dateFrom,
      dateTo: draft.dateTo,
      priceMin,
      priceMax,
      free: draft.free,
    });
  };

  const handleClear = () => {
    setDraft(toDraft({ ...filters, q: '', category: '', city: '', dateFrom: '', dateTo: '', priceMin: undefined, priceMax: undefined, free: false }));
    setFormError(null);
    setOpen(false);
    onClear();
  };

  return (
    <aside aria-label="Event filters" className="lg:sticky lg:top-24 lg:self-start">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="event-filter-form"
        className="mb-4 flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-navy-950 shadow-sm lg:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-violet-600" aria-hidden="true" />
          Filters
          {hasActiveFilters && (
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-700">
              Active
            </span>
          )}
        </span>
        {open ? <X className="h-4 w-4" aria-hidden="true" /> : <span className="text-xs font-medium text-slate-500">Show</span>}
      </button>

      <form
        id="event-filter-form"
        onSubmit={handleSubmit}
        noValidate
        className={cn(
          'space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-card',
          open ? 'block' : 'hidden lg:block'
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-navy-950">Filter events</h2>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-semibold text-violet-700 underline-offset-2 hover:underline"
            >
              Clear all
            </button>
          )}
        </div>

        <div>
          <label htmlFor="filter-search" className="label-field">
            Search events
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="filter-search"
              type="search"
              value={draft.q}
              onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
              placeholder="Title, artist, keyword"
              maxLength={100}
              className="input-field pl-10"
            />
          </div>
        </div>

        <fieldset>
          <legend className="label-field">Category</legend>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={draft.category === ''}
              onClick={() => setDraft((current) => ({ ...current, category: '' }))}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                draft.category === ''
                  ? 'border-violet-600 bg-violet-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:text-violet-700'
              )}
            >
              All
            </button>
            {CATEGORY_LIST.map((category) => (
              <button
                key={category.value}
                type="button"
                aria-pressed={draft.category === category.value}
                onClick={() =>
                  setDraft((current) => ({ ...current, category: category.value }))
                }
                className={cn(
                  'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                  draft.category === category.value
                    ? 'border-violet-600 bg-violet-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:text-violet-700'
                )}
              >
                {category.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="filter-city" className="label-field">
            City
          </label>
          <input
            id="filter-city"
            type="text"
            list="filter-city-suggestions"
            value={draft.city}
            onChange={(event) => setDraft((current) => ({ ...current, city: event.target.value }))}
            placeholder="Any city"
            maxLength={60}
            className="input-field"
          />
          <datalist id="filter-city-suggestions">
            {CITY_SUGGESTIONS.map((city) => (
              <option key={city} value={city} />
            ))}
          </datalist>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="filter-date-from" className="label-field">
              From date
            </label>
            <input
              id="filter-date-from"
              type="date"
              value={draft.dateFrom}
              onChange={(event) =>
                setDraft((current) => ({ ...current, dateFrom: event.target.value }))
              }
              className="input-field"
            />
          </div>
          <div>
            <label htmlFor="filter-date-to" className="label-field">
              To date
            </label>
            <input
              id="filter-date-to"
              type="date"
              value={draft.dateTo}
              onChange={(event) =>
                setDraft((current) => ({ ...current, dateTo: event.target.value }))
              }
              className="input-field"
            />
          </div>
        </div>

        <div>
          <p className="label-field">Starting price (₹)</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="filter-price-min" className="sr-only">
                Minimum starting price in rupees
              </label>
              <input
                id="filter-price-min"
                type="number"
                inputMode="numeric"
                min={0}
                step={50}
                value={draft.priceMin}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, priceMin: event.target.value }))
                }
                placeholder="Min"
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="filter-price-max" className="sr-only">
                Maximum starting price in rupees
              </label>
              <input
                id="filter-price-max"
                type="number"
                inputMode="numeric"
                min={0}
                step={50}
                value={draft.priceMax}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, priceMax: event.target.value }))
                }
                placeholder="Max"
                className="input-field"
              />
            </div>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={draft.free}
            onChange={(event) =>
              setDraft((current) => ({ ...current, free: event.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 text-violet-600 accent-violet-600"
          />
          Free events only
        </label>

        {formError && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {formError}
          </p>
        )}

        <Button type="submit" className="w-full">
          <Search className="h-4 w-4" aria-hidden="true" />
          Apply filters
        </Button>
      </form>
    </aside>
  );
}

export default FilterPanel;
