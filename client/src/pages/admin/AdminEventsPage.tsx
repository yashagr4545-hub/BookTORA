import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, Search } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import * as adminService from '@/services/admin.service';
import {
  EVENT_CATEGORY_OPTIONS,
  categoryLabel,
  eventStatusMeta,
  formatShortDate,
} from '@/utils/admin';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'PENDING_REVIEW', label: 'Pending review' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'COMPLETED', label: 'Completed' },
];

const selectClass =
  'rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';

export function AdminEventsPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: ['admin', 'events', { q: debouncedSearch, status, category, page }],
    queryFn: () =>
      adminService.listAdminEvents({
        ...(debouncedSearch ? { q: debouncedSearch } : {}),
        ...(status ? { status } : {}),
        ...(category ? { category } : {}),
        page,
        limit: 20,
      }),
  });

  const hasFilters = Boolean(debouncedSearch || status || category);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Moderation</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">Events</h1>
        <p className="mt-2 text-sm text-slate-600">
          Review all platform events, approve or reject pending submissions and manage published
          events.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <label htmlFor="admin-event-search" className="sr-only">
            Search events
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admin-event-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by title or organizer"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          />
        </div>
        <label htmlFor="admin-event-status" className="sr-only">
          Filter by status
        </label>
        <select
          id="admin-event-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label htmlFor="admin-event-category" className="sr-only">
          Filter by category
        </label>
        <select
          id="admin-event-category"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All categories</option>
          {EVENT_CATEGORY_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {categoryLabel(option)}
            </option>
          ))}
        </select>
      </div>

      {query.isPending ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading events</span>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Events could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : query.data.events.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title={hasFilters ? 'No matching events' : 'No events yet'}
          description={
            hasFilters
              ? 'No events match your search or filters. Try another option.'
              : 'Events created by organizers appear here.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setStatus('');
                  setCategory('');
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3.5">Event</th>
                  <th className="px-5 py-3.5">Organizer</th>
                  <th className="px-5 py-3.5">Category</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Sales</th>
                  <th className="px-5 py-3.5">Start date</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data.events.map((event) => {
                  const meta = eventStatusMeta(event.status);
                  return (
                    <tr key={event._id} className="transition hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-navy-950">{event.title}</p>
                          {event.isFeatured && <Badge tone="violet">Featured</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          {event.venue.name}, {event.venue.city}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-navy-950">
                          {event.organizer?.organizationName ?? '—'}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-slate-600">{categoryLabel(event.category)}</td>
                      <td className="px-5 py-4">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="px-5 py-4 text-slate-600 tabular-nums">
                        {event.bookingStats?.totalBookings ?? 0} bookings
                        <span className="block text-xs text-slate-400">
                          {event.totalSold}/{event.capacity} tickets sold
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-600">{formatShortDate(event.startDate)}</td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          to={`/admin/events/${event._id}`}
                          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-violet-700 transition hover:bg-violet-50"
                          aria-label={`View event ${event.title}`}
                        >
                          View
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={query.data.meta.page} totalPages={query.data.meta.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

export default AdminEventsPage;
