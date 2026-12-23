import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronRight, CreditCard, Search } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import * as adminService from '@/services/admin.service';
import { formatCurrency } from '@/utils/format';
import { paymentStatusMeta } from '@/utils/admin';

const paymentStatusOptions = [
  { value: '', label: 'All statuses' },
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

export function AdminPaymentsPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: ['admin', 'payments', { q: debouncedSearch, status, page }],
    queryFn: () =>
      adminService.listAdminPayments({
        ...(debouncedSearch ? { q: debouncedSearch } : {}),
        ...(status ? { status } : {}),
        page,
        limit: 20,
      }),
  });

  const hasFilters = Boolean(debouncedSearch || status);

  const currentPage = query.data?.meta?.page ?? 1;
  const totalPages = query.data?.meta?.totalPages ?? 0;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">
          Payments &amp; refunds
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">
          Payments
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          View all payment records, refund status and related booking details.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <label htmlFor="admin-payment-search" className="sr-only">
            Search payments
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admin-payment-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by booking or user"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          />
        </div>
        <label htmlFor="admin-payment-status" className="sr-only">
          Filter by payment status
        </label>
        <select
          id="admin-payment-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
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
          <span className="sr-only">Loading payments</span>
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Payments could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.payments.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title={hasFilters ? 'No matching payments' : 'No payments yet'}
          description={
            hasFilters
              ? 'No payments match your search or filters. Try another option.'
              : 'Payment records appear here as users complete bookings.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setStatus('');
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
                  <th className="px-5 py-3.5">Payment</th>
                  <th className="px-5 py-3.5">Booking</th>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Amount</th>
                  <th className="px-5 py-3.5">Refunded</th>
                  <th className="px-5 py-3.5">Method</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data.payments.map((payment) => (
                  <tr key={payment._id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-bold text-navy-950">{payment.booking?.bookingRef}</p>
                      <p className="text-xs text-slate-500">{payment.status}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-navy-950">
                        {payment.booking?.eventTitle ?? '—'}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {payment.user?.name ?? payment.user?.email ?? '—'}
                    </td>
                    <td className="px-5 py-4">
                      <Badge tone={paymentStatusMeta(payment.status).tone}>
                        {paymentStatusMeta(payment.status).label}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-slate-600 tabular-nums">
                      {formatCurrency(payment.amount, payment.currency)}
                    </td>
                    <td className="px-5 py-4 text-slate-600 tabular-nums">
                      {formatCurrency(payment.amountRefunded, payment.currency)}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {payment.paymentMethod ?? '—'}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        to={`/admin/bookings/${encodeURIComponent(payment.booking?._id ?? '')}`}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-violet-700 transition hover:bg-violet-50"
                        aria-label={`View booking ${payment.booking?.bookingRef ?? ''}`}
                      >
                        View
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

export default AdminPaymentsPage;
