import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  CreditCard,
  MapPin,
  ShieldCheck,
  Ticket,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiError } from '@/services/api';
import * as bookingService from '@/services/booking.service';
import type { Booking } from '@/types/booking';
import { formatCountdown, useCountdown } from '@/hooks/useCountdown';
import { bookingStatusLabel, bookingStatusTone } from '@/utils/booking';
import {
  formatCurrency,
  formatEventDate,
  formatEventTimeRange,
} from '@/utils/format';

function paymentStatusLabel(status: string): string {
  switch (status) {
    case 'SUCCEEDED':
      return 'Paid';
    case 'REQUIRES_PAYMENT':
      return 'Awaiting payment';
    case 'PROCESSING':
      return 'Payment processing';
    case 'FAILED':
      return 'Payment failed';
    case 'CANCELED':
      return 'Payment cancelled';
    case 'REFUNDED':
      return 'Refunded';
    case 'PARTIALLY_REFUNDED':
      return 'Partially refunded';
    default:
      return status;
  }
}

function StatusMessage({
  tone,
  children,
}: {
  tone: 'violet' | 'success' | 'warning' | 'danger' | 'neutral';
  children: ReactNode;
}) {
  const classes = {
    violet: 'border-violet-200 bg-violet-50 text-navy-900',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    danger: 'border-rose-200 bg-rose-50 text-rose-800',
    neutral: 'border-slate-200 bg-slate-50 text-slate-700',
  }[tone];
  return (
    <div role="status" className={`rounded-xl border p-4 text-sm leading-relaxed ${classes}`}>
      {children}
    </div>
  );
}

export function BookingDetailsPage() {
  const { bookingRef = '' } = useParams();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const query = useQuery({
    queryKey: ['bookings', 'detail', bookingRef],
    queryFn: () => bookingService.getBookingDetail(bookingRef),
    enabled: Boolean(bookingRef),
    refetchInterval: (current) =>
      current.state.data?.status === 'PENDING_PAYMENT' ? 5000 : false,
  });

  const booking: Booking | undefined = query.data;
  const secondsLeft = useCountdown(
    booking?.status === 'PENDING_PAYMENT' ? booking.expiresAt : null,
    booking?.status === 'PENDING_PAYMENT'
  );

  async function handleCancel() {
    if (!booking || cancelling) return;
    setCancelling(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const result = await bookingService.cancelBooking(booking.bookingRef);
      queryClient.setQueryData(['bookings', 'detail', bookingRef], result.booking);
      setActionMessage(
        result.refundRequired
          ? 'Booking cancelled. Your payment is flagged for a refund and will be processed.'
          : 'Booking cancelled. Any reserved tickets were released.'
      );
      void queryClient.invalidateQueries({ queryKey: ['bookings', 'me'] });
    } catch (error) {
      setActionError(
        error instanceof ApiError ? error.message : 'Could not cancel this booking. Please try again.'
      );
    } finally {
      setCancelling(false);
    }
  }

  if (query.isPending) {
    return (
      <div className="py-2" role="status" aria-busy="true">
        <span className="sr-only">Loading booking</span>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="mt-5 h-10 w-2/3" />
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <section className="py-10 text-center">
          <XCircle className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h1 className="mt-3 text-2xl font-extrabold text-navy-950">Booking not found</h1>
          <p className="mt-2 text-sm text-slate-600">
            This booking does not exist or you do not have access to it.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <ButtonLink to="/dashboard/bookings">My bookings</ButtonLink>
            <ButtonLink to="/events" variant="secondary">
              Explore events
            </ButtonLink>
          </div>
        </section>
      );
    }
    return (
      <div className="py-2">
        <ErrorState
          title="Booking could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => {
            void query.refetch();
          }}
        />
      </div>
    );
  }

  if (!booking) return null;

  const canCancel =
    booking.status === 'PENDING_PAYMENT' || booking.status === 'CONFIRMED';
  const tickets = booking.attendees.filter((attendee) => Boolean(attendee.ticketCode));

  return (
    <section className="py-2">
      <Link
        to="/dashboard/bookings"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-violet-700"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All bookings
      </Link>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={bookingStatusTone(booking.status)}>
              {bookingStatusLabel(booking.status)}
            </Badge>
            <span className="text-xs font-bold tracking-wide text-slate-500">
              {booking.bookingRef}
            </span>
          </div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-navy-950">
            {booking.event.title}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-violet-600" aria-hidden="true" />
              {formatEventDate(booking.event.startDate, booking.event.timezone)}
            </span>
            {formatEventTimeRange(
              booking.event.startDate,
              booking.event.endDate,
              booking.event.timezone
            ) && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-violet-600" aria-hidden="true" />
                {formatEventTimeRange(
                  booking.event.startDate,
                  booking.event.endDate,
                  booking.event.timezone
                )}
              </span>
            )}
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
          <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Total</p>
          <p className="text-2xl font-extrabold text-navy-950 tabular-nums">
            {formatCurrency(booking.totalAmount, booking.currency)}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {booking.status === 'PENDING_PAYMENT' && (
            <StatusMessage tone="warning">
              <p className="flex items-center gap-2 font-bold">
                <Clock className="h-4 w-4" aria-hidden="true" />
                {secondsLeft !== null && secondsLeft > 0
                  ? `Awaiting payment. Reservation expires in ${formatCountdown(secondsLeft)}.`
                  : 'This reservation has expired. Refreshing status...'}
              </p>
              <p className="mt-1.5">
                Tickets are held temporarily and are not confirmed until payment is verified by
                our server.
              </p>
              <div className="mt-3">
                <ButtonLink
                  to={`/checkout/${encodeURIComponent(booking.event.slug)}`}
                  size="sm"
                >
                  Continue to payment
                </ButtonLink>
              </div>
            </StatusMessage>
          )}

          {booking.status === 'CONFIRMED' && (
            <StatusMessage tone="success">
              <p className="font-bold">Your booking is confirmed.</p>
              <p className="mt-1.5">
                Payment was verified by our server. Show each ticket code at the venue.
              </p>
            </StatusMessage>
          )}

          {booking.status === 'CANCELLED' && (
            <StatusMessage tone="neutral">
              <p className="font-bold">This booking was cancelled.</p>
              {booking.payment?.refundRequired && (
                <p className="mt-1.5">
                  A refund is required for the payment on this booking and will be processed by
                  the BOOKTORA team.
                </p>
              )}
            </StatusMessage>
          )}

          {booking.status === 'EXPIRED' && (
            <StatusMessage tone="danger">
              <p className="font-bold">This reservation expired before payment was completed.</p>
              <p className="mt-1.5">The reserved tickets were released.</p>
            </StatusMessage>
          )}

          {booking.status === 'REFUNDED' && (
            <StatusMessage tone="violet">
              <p className="font-bold">This booking was refunded.</p>
              <p className="mt-1.5">
                Refunded amount: {formatCurrency(booking.payment?.amount ?? booking.totalAmount, booking.currency)}.
              </p>
            </StatusMessage>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">Tickets</h2>
            <ul className="mt-4 space-y-2 text-sm">
              {booking.items.map((item) => (
                <li key={item.ticketTypeId} className="flex items-center justify-between gap-3">
                  <span className="text-slate-700">
                    {item.name} × {item.quantity}
                  </span>
                  <span className="font-semibold text-navy-950 tabular-nums">
                    {formatCurrency(item.subtotal, booking.currency)}
                  </span>
                </li>
              ))}
            </ul>

            {tickets.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-navy-950">
                  <Ticket className="h-4 w-4 text-violet-600" aria-hidden="true" />
                  Ticket codes
                </h3>
                <ul className="mt-3 space-y-2.5">
                  {tickets.map((ticket, index) => (
                    <li
                      key={ticket.ticketCode ?? index}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy-950">
                          {ticket.name || 'Attendee'}
                        </p>
                        {ticket.email && <p className="text-xs text-slate-500">{ticket.email}</p>}
                      </div>
                      <code className="rounded-lg bg-violet-50 px-2.5 py-1 text-sm font-bold tracking-wide text-violet-700">
                        {ticket.ticketCode}
                      </code>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {booking.status === 'PENDING_PAYMENT' && (
              <p className="mt-4 text-xs text-slate-500">
                Ticket codes appear here after payment is confirmed by our server.
              </p>
            )}
          </div>

          {(actionMessage || actionError) && (
            <div
              role={actionError ? 'alert' : 'status'}
              className={
                actionError
                  ? 'rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700'
                  : 'rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800'
              }
            >
              {actionError ?? actionMessage}
            </div>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-lift">
            <h2 className="text-lg font-bold text-navy-950">Price breakdown</h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-semibold text-navy-950 tabular-nums">
                  {formatCurrency(booking.subtotalAmount, booking.currency)}
                </dd>
              </div>
              {booking.discountAmount > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">
                    Coupon discount{booking.couponCode ? ` (${booking.couponCode})` : ''}
                  </dt>
                  <dd className="font-semibold text-emerald-700 tabular-nums">
                    −{formatCurrency(booking.discountAmount, booking.currency)}
                  </dd>
                </div>
              )}
              {booking.platformFeeAmount > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">Platform fee</dt>
                  <dd className="font-semibold text-navy-950 tabular-nums">
                    {formatCurrency(booking.platformFeeAmount, booking.currency)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
                <dt className="font-bold text-navy-950">Total</dt>
                <dd className="text-lg font-extrabold text-navy-950 tabular-nums">
                  {formatCurrency(booking.totalAmount, booking.currency)}
                </dd>
              </div>
            </dl>
          </div>

          {booking.payment && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
                <CreditCard className="h-4 w-4 text-violet-600" aria-hidden="true" />
                Payment
              </h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">Status</dt>
                  <dd className="font-semibold text-navy-950">
                    {paymentStatusLabel(booking.payment.status)}
                  </dd>
                </div>
                {booking.payment.paymentMethod && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-600">Method</dt>
                    <dd className="font-semibold text-navy-950">
                      {booking.payment.paymentMethod}
                    </dd>
                  </div>
                )}
                {booking.payment.paidAt && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-600">Paid at</dt>
                    <dd className="font-semibold text-navy-950">
                      {new Date(booking.payment.paidAt).toLocaleString('en-IN')}
                    </dd>
                  </div>
                )}
              </dl>
              {booking.payment.refundRequired && (
                <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  A refund is required for this payment and will be processed.
                </p>
              )}
            </div>
          )}

          {canCancel && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-navy-950">Need to cancel?</h2>
              <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-slate-600">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />
                {booking.status === 'CONFIRMED'
                  ? 'You can cancel before the event starts. Paid bookings are flagged for a full refund.'
                  : 'Cancelling releases your reserved tickets immediately.'}
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => void handleCancel()}
                disabled={cancelling}
              >
                {cancelling ? 'Cancelling...' : 'Cancel booking'}
              </Button>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

export default BookingDetailsPage;
