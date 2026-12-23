import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronRight, Search, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import * as adminService from '@/services/admin.service';
import { bookingStatusLabel, bookingStatusTone } from '@/utils/booking';
import { formatCurrency, formatEventDate } from '@/utils/format';
import type { AdminBookingListItem, AdminUserBrief, AdminBookingPaymentSummary } from '@/types/admin';

const bookingStatusOptions = [
  { value: '', label: 'All statuses' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PENDING_PAYMENT', label: 'Pending payment' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'EXPIRED', label: 'Expired' },
];

type PaymentStatusOption = {
  value: string;
  label: string;
};

const paymentStatusOptions: PaymentStatusOption[] = [
  { value: '', label: 'All payments' },
  { value: 'SUCCEEDED', label: 'Succeeded' },
  { value: 'PARTIALLY_REFUNDED', label: 'Partially refunded' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'REQUIRES_PAYMENT', label: 'Requires payment' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'CANCELED', label: 'Canceled' },
];

const selectClass =
  'rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';

export function AdminBookingsPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [bookingStatus, setBookingStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useQuery<{
    bookings: AdminBookingListItem[];
    meta: { page: number; totalPages: number };
  }>({
    queryKey: ['admin', 'bookings', { q: debouncedSearch, status: bookingStatus, paymentStatus, page }],
    queryFn: () => adminService.listAdminBookings({
      ...(debouncedSearch ? { q: debouncedSearch } : {}),
      ...(bookingStatus ? { status: bookingStatus } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      limit: 20,
      page,
    }),
  });

  const hasFilters = Boolean(debouncedSearch || bookingStatus || paymentStatus);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Management</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">Bookings</h1>
        <p className="mt-2 text-sm text-slate-600">
          View all platform bookings, search by reference or user and check payment status.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <label htmlFor="admin-booking-search" className="sr-only">
            Search bookings
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admin-booking-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by reference or user"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          />
        </div>
        <label htmlFor="admin-booking-status" className="sr-only">
          Filter by booking status
        </label>
        <select
          id="admin-booking-status"
          value={bookingStatus}
          onChange={(event) => {
            setBookingStatus(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          {bookingStatusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label htmlFor="admin-booking-payment-status" className="sr-only">
          Filter by payment status
        </label>
        <select
          id="admin-booking-payment-status"
          value={paymentStatus}
          onChange={(event) => {
            setPaymentStatus(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          {paymentStatusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {query.isPending ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading bookings</span>
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Bookings could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (query.data?.bookings?.length ?? 0) === 0 ? (
        <EmptyState
          icon={Ticket}
          title={hasFilters ? 'No matching bookings' : 'No bookings yet'}
          description={
            hasFilters
              ? 'No bookings match your search or filters. Try another option.'
              : 'Bookings appear here as organizers accept reservations.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setBookingStatus('');
                  setPaymentStatus('');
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
                  <th className="px-5 py-3.5">Reference</th>
                  <th className="px-5 py-3.5">Event</th>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Booking</th>
                  <th className="px-5 py-3.5">Payment</th>
                  <th className="px-5 py-3.5">Total</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data?.bookings?.map((booking) => {
                  const payment = booking.payment as AdminBookingPaymentSummary | null;
                  const user = booking.user as AdminUserBrief | null;
                  return (
                    <tr key={booking._id} className="transition hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <p className="font-bold text-navy-950">{booking.bookingRef}</p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-bold text-navy-950">{booking.event.title}</p>
                        <p className="text-xs text-slate-500">
                          {formatEventDate(booking.event.startDate, booking.event.timezone)}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-navy-950">
                          {user?.name ?? '—'}
                        </p>
                        <p className="text-xs text-slate-500">{user?.email ?? ''}</p>
                      </td>
                      <td className="px-5 py-4">
                        <Badge tone={bookingStatusTone(booking.status)}>
                          {bookingStatusLabel(booking.status)}
                        </Badge>
                      </td>
                      <td className="px-5 py-4">
                        {payment ? (
                          <Badge
                            tone={payment.status === 'SUCCEEDED' ? 'success' : 'warning'}
                          >
                            {payment.status}
                          </Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-slate-600 tabular-nums">
                        {formatCurrency(booking.totalAmount, booking.currency)}
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {new Date(booking.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          to={`/admin/bookings/${encodeURIComponent(booking.bookingRef)}`}
                          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-violet-700 transition hover:bg-violet-50"
                          aria-label={`View booking ${booking.bookingRef}`}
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
          <Pagination
            page={query.data?.meta?.page ?? 1}
            totalPages={query.data?.meta?.totalPages ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

export default AdminBookingsPage;
