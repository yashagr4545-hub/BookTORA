import { useQuery } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { EventGrid } from '@/components/events/EventGrid';
import { useEventFilters } from '@/hooks/useEventFilters';
import * as eventService from '@/services/event.service';

export function EventsPage() {
  const { filters, queryParams, hasActiveFilters, updateFilters, clearFilters } =
    useEventFilters();

  const query = useQuery({
    queryKey: ['events', queryParams],
    queryFn: () => eventService.getEvents(queryParams),
  });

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
        <input
          type="search"
          value={filters.q}
          onChange={(e) => updateFilters({ q: e.target.value })}
          placeholder="Search events..."
          className="w-full rounded-full border border-slate-200 bg-white px-5 py-3 text-sm shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          aria-label="Search events"
        />
      </div>

      {/* Category filters */}
      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => updateFilters({ category: '' })}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
            !filters.category
              ? 'bg-navy-950 text-white'
              : 'border border-slate-200 bg-white text-navy-950 hover:bg-slate-50'
          }`}
        >
          All
        </button>
        {['MUSIC', 'TECH', 'SPORTS', 'FOOD', 'COMEDY', 'BUSINESS', 'ARTS', 'COMMUNITY', 'EDUCATION', 'OTHER'].map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => updateFilters({ category: cat as any })}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                filters.category === cat
                  ? 'bg-navy-950 text-white'
                  : 'border border-slate-200 bg-white text-navy-950 hover:bg-slate-50'
              }`}
            >
              {cat.charAt(0) + cat.slice(1).toLowerCase()}
            </button>
          )
        )}
      </div>

      {/* City filter */}
      <div className="mb-6">
        <select
          value={filters.city}
          onChange={(e) => updateFilters({ city: e.target.value })}
          className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          aria-label="Filter by city"
        >
          <option value="">All cities</option>
          {['Mumbai', 'Bengaluru', 'Delhi', 'Pune', 'Hyderabad', 'Goa', 'Jaipur', 'Kolkata', 'Chennai', 'Ahmedabad'].map(
            (city) => (
              <option key={city} value={city}>
                {city}
              </option>
            )
          )}
        </select>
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
          <div className="mb-4 text-sm text-slate-600">
            {query.data.meta.total} events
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