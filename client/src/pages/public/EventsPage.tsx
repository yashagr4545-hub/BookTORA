import { useEffect, useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { EventGrid } from '@/components/events/EventGrid';
import { useEventFilters } from '@/hooks/useEventFilters';
import { CATEGORY_LIST, CITY_SUGGESTIONS } from '@/data/categories';
import { EVENT_SORTS, type EventSort } from '@/types/event';
import * as eventService from '@/services/event.service';

const SORT_LABELS: Record<EventSort, string> = {
  startDate: 'Date: soonest first',
  '-startDate': 'Date: latest first',
  price: 'Price: low to high',
  '-price': 'Price: high to low',
  '-rating': 'Top rated',
  '-createdAt': 'Newly added',
};

/** Convert a rupee input (for example "150") to integer paise. */
function toPaise(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const rupees = Number(trimmed);
  if (!Number.isFinite(rupees) || rupees < 0) return undefined;
  return Math.round(rupees * 100);
}

export function EventsPage() {
  const { filters, queryParams, hasActiveFilters, updateFilters, clearFilters } =
    useEventFilters();

  const query = useQuery({
    queryKey: ['events', queryParams],
    queryFn: () => eventService.getEvents(queryParams),
    placeholderData: keepPreviousData,
  });

  const [priceDraft, setPriceDraft] = useState({
    min: typeof filters.priceMin === 'number' ? String(filters.priceMin / 100) : '',
    max: typeof filters.priceMax === 'number' ? String(filters.priceMax / 100) : '',
  });

  useEffect(() => {
    setPriceDraft({
      min: typeof filters.priceMin === 'number' ? String(filters.priceMin / 100) : '',
      max: typeof filters.priceMax === 'number' ? String(filters.priceMax / 100) : '',
    });
  }, [filters.priceMin, filters.priceMax]);

  function applyPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({
      priceMin: toPaise(priceDraft.min),
      priceMax: toPaise(priceDraft.max),
    });
  }

  return (
    <div className="container-page py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-navy-950">Events</h1>
        <p className="mt-2 text-sm text-slate-600">
          Discover and book events near you.
        </p>
      </div>

      {/* Search bar */}
      <div className="mb-6">
        <label htmlFor="events-search" className="sr-only">
          Search events
        </label>
        <input
          id="events-search"
          type="search"
          value={filters.q}
          onChange={(e) => updateFilters({ q: e.target.value })}
          placeholder="Search events..."
          className="w-full rounded-full border border-slate-200 bg-white px-5 py-3 text-sm shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
        />
      </div>

      {/* Category filters */}
      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        <button
          type="button"
          onClick={() => updateFilters({ category: '' })}
          aria-pressed={!filters.category}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
            !filters.category
              ? 'bg-navy-950 text-white'
              : 'border border-slate-200 bg-white text-navy-950 hover:bg-slate-50'
          }`}
        >
          All
        </button>
        {CATEGORY_LIST.map((category) => (
          <button
            key={category.value}
            type="button"
            onClick={() => updateFilters({ category: category.value })}
            aria-pressed={filters.category === category.value}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              filters.category === category.value
                ? 'bg-navy-950 text-white'
                : 'border border-slate-200 bg-white text-navy-950 hover:bg-slate-50'
            }`}
          >
            {category.label}
          </button>
        ))}
      </div>

      {/* City, sort, price and free filters */}
      <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-3">
        <div>
          <label htmlFor="events-city" className="label-field">
            City
          </label>
          <select
            id="events-city"
            value={filters.city}
            onChange={(e) => updateFilters({ city: e.target.value })}
            className="input-field"
          >
            <option value="">All cities</option>
            {CITY_SUGGESTIONS.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="events-sort" className="label-field">
            Sort by
          </label>
          <select
            id="events-sort"
            value={filters.sort}
            onChange={(e) => updateFilters({ sort: e.target.value as EventSort })}
            className="input-field"
          >
            {EVENT_SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={applyPrice} className="flex items-end gap-2">
          <div>
            <label htmlFor="events-price-min" className="label-field">
              Min price (₹)
            </label>
            <input
              id="events-price-min"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              placeholder="0"
              value={priceDraft.min}
              onChange={(e) => setPriceDraft((draft) => ({ ...draft, min: e.target.value }))}
              className="input-field w-28"
            />
          </div>
          <div>
            <label htmlFor="events-price-max" className="label-field">
              Max price (₹)
            </label>
            <input
              id="events-price-max"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              placeholder="Any"
              value={priceDraft.max}
              onChange={(e) => setPriceDraft((draft) => ({ ...draft, max: e.target.value }))}
              className="input-field w-28"
            />
          </div>
          <Button type="submit" variant="secondary">
            Apply
          </Button>
        </form>

        <label className="inline-flex h-[42px] cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-sm font-semibold text-navy-950 shadow-sm">
          <input
            type="checkbox"
            checked={filters.free}
            onChange={(e) => updateFilters({ free: e.target.checked })}
            className="h-4 w-4 accent-violet-600"
          />
          Free events only
        </label>

        {hasActiveFilters && (
          <Button variant="ghost" onClick={clearFilters}>
            Clear Filters
          </Button>
        )}
      </div>

      {query.isPending ? (
        <div className="space-y-6" role="status" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading events</span>
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-80 w-full rounded-2xl" />
            ))}
          </div>
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Events could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.events.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No events found"
          description="Try another search or clear your filters"
          action={
            hasActiveFilters ? (
              <Button variant="secondary" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="mb-4 flex items-center justify-between gap-3 text-sm text-slate-600">
            <span>
              {query.data.meta.total} {query.data.meta.total === 1 ? 'event' : 'events'}
            </span>
            {query.isFetching && <span className="text-xs text-slate-400">Updating...</span>}
          </div>
          <EventGrid events={query.data.events} />
          <div className="mt-8">
            <Pagination
              page={query.data.meta.page}
              totalPages={query.data.meta.totalPages}
              onPageChange={(page) => updateFilters({ page })}
            />
          </div>
        </>
      )}
    </div>
  );
}
