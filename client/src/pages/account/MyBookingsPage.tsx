import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Search, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { ApiError } from '@/services/api';
import * as bookingService from '@/services/booking.service';
import type { BookingListFilter } from '@/types/dashboard';
import { bookingStatusLabel, bookingStatusTone } from '@/utils/booking';
import { formatCurrency, formatEventDate } from '@/utils/format';
import { cn } from '@/utils/cn';

const FILTERS: { value: BookingListFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'pending', label: 'Pending' },
];

export function MyBookingsPage() {
  const [filter, setFilter] = useState<BookingListFilter>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: ['bookings', 'me', { filter, q: debouncedSearch, page }],
    queryFn: () =>
      bookingService.listMyBookings({
        ...(filter !== 'all' ? { filter } : {}),
        ...(debouncedSearch ? { q: debouncedSearch } : {}),
        page,
        limit: 6,
      }),
  });

  const hasActiveFilters = filter !== 'all' || debouncedSearch.length > 0;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Account</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">My bookings</h1>
          <p className="mt-2 text-sm text-slate-600">
            View your reservations, tickets and payment status.
          </p>
        </div>
        <ButtonLink to="/events" variant="secondary" size="sm">
          Explore events
        </ButtonLink>
      </div>

      <div className="mt-6 space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter bookings">
          {FILTERS.map((option) => {
            const active = filter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(option.value);
                  setPage(1);
                }}
                className={cn(
                  'rounded-full border px-4 py-2 text-sm font-semibold transition',
                  active
                    ? 'border-violet-300 bg-violet-50 text-violet-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="relative max-w-md">
          <label htmlFor="booking-search" className="sr-only">
            Search bookings
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="booking-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by event name or booking reference"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          />
        </div>
      </div>

      <div className="mt-6">
        {query.isPending ? (
          <LoadingSkeleton count={3} label="Loading your bookings" />
        ) : query.isError ? (
          <ErrorState
            title="Bookings could not be loaded"
            message={
              query.error instanceof ApiError || query.error instanceof Error
                ? query.error.message
                : 'Please try again in a moment.'
            }
            onRetry={() => {
              void query.refetch();
            }}
          />
        ) : query.data.bookings.length === 0 ? (
          <EmptyState
            icon={Ticket}
            title={hasActiveFilters ? 'No matching bookings' : 'No bookings yet'}
            description={
              hasActiveFilters
                ? 'No bookings match your filter or search. Try another option.'
                : 'When you reserve tickets, your bookings appear here.'
            }
            action={
              hasActiveFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setFilter('all');
                    setSearch('');
                    setPage(1);
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <ButtonLink to="/events">Explore events</ButtonLink>
              )
            }
          />
        ) : (
          <>
            <ul className="space-y-4">
              {query.data.bookings.map((booking) => (
                <li
                  key={booking.bookingRef}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={bookingStatusTone(booking.status)}>
                          {bookingStatusLabel(booking.status)}
                        </Badge>
                        <span className="text-xs font-bold tracking-wide text-slate-500">
                          {booking.bookingRef}
                        </span>
                      </div>
                      <h2 className="mt-2 text-lg font-bold text-navy-950">{booking.event.title}</h2>
                      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="h-4 w-4 text-violet-600" aria-hidden="true" />
                          {formatEventDate(booking.event.startDate, booking.event.timezone)}
                        </span>
                        {booking.event.venue?.name && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-4 w-4 text-violet-600" aria-hidden="true" />
                            {booking.event.venue.name}
                            {booking.event.venue.city ? `, ${booking.event.venue.city}` : ''}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-extrabold text-navy-950 tabular-nums">
                        {formatCurrency(booking.totalAmount, booking.currency)}
                      </p>
                      <p className="mt-0.5 flex items-center justify-end gap-1 text-xs text-slate-500">
                        <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                        {booking.ticketCount} {booking.ticketCount === 1 ? 'ticket' : 'tickets'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
                    <ButtonLink
                      to={`/dashboard/bookings/${encodeURIComponent(booking.bookingRef)}`}
                      size="sm"
                    >
                      View booking
                    </ButtonLink>
                    <Link
                      to={`/events/${encodeURIComponent(booking.event.slug)}`}
                      className="inline-flex items-center rounded-full px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      Event page
                    </Link>
                  </div>
                </li>
              ))}
            </ul>

            {query.data.meta.totalPages > 1 && (
              <nav
                aria-label="Bookings pagination"
                className="mt-6 flex items-center justify-between gap-3"
              >
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Previous
                </Button>
                <p className="text-sm text-slate-600">
                  Page {query.data.meta.page} of {query.data.meta.totalPages}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= query.data.meta.totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default MyBookingsPage;
