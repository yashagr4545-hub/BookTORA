import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  CreditCard,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Ticket,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReasonDialog } from '@/components/admin/ReasonDialog';
import { ApiError } from '@/services/api';
import * as adminService from '@/services/admin.service';
import * as paymentService from '@/services/payment.service';
import { bookingStatusLabel, bookingStatusTone } from '@/utils/booking';
import { formatCurrency, formatEventDate } from '@/utils/format';
import { formatDateTime, paymentStatusMeta, roleLabel } from '@/utils/admin';
import type { AdminBookingDetail, AdminPayment } from '@/types/admin';

function paymentRefundable(payment: AdminPayment): boolean {
  if (payment.refundInProgress) return false;
  if (payment.status !== 'SUCCEEDED' && payment.status !== 'PARTIALLY_REFUNDED') return false;
  return payment.amount - payment.amountRefunded > 0;
}

export function AdminBookingDetailsPage() {
  const { bookingRef = '' } = useParams();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['admin', 'bookings', 'detail', bookingRef],
    queryFn: () => adminService.getAdminBooking(bookingRef),
    enabled: Boolean(bookingRef),
  });

  const [refundTarget, setRefundTarget] = useState<AdminPayment | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (query.isPending) {
    return (
      <div role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading booking</span>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-5 h-9 w-72" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Skeleton className="h-80 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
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
            No booking exists with reference {bookingRef || '—'}.
          </p>
          <div className="mt-6 flex justify-center">
            <ButtonLink to="/admin/bookings">All bookings</ButtonLink>
          </div>
        </section>
      );
    }
    return (
      <ErrorState
        title="Booking could not be loaded"
        message={query.error instanceof Error ? query.error.message : 'Please try again.'}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const booking: AdminBookingDetail = query.data;
  const money = (value: number) => formatCurrency(value, booking.currency);
  const totalTickets = booking.items.reduce((sum, item) => sum + item.quantity, 0);
  const tickets = booking.attendees.filter((attendee) => Boolean(attendee.ticketCode));

  function openRefund(payment: AdminPayment) {
    setRefundTarget(payment);
    setReason('');
    setReasonError(null);
    setActionError(null);
    setFeedback(null);
  }

  async function runRefund() {
    if (!refundTarget || busy) return;
    setBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      await paymentService.refundPayment(refundTarget._id, reason.trim() || undefined);
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      setFeedback('Refund processed.');
      setRefundTarget(null);
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'The refund could not be processed.');
      setRefundTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-violet-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All bookings
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <h1 className="text-3xl font-extrabold tracking-tight text-navy-950">
            {booking.bookingRef}
          </h1>
          <Badge tone={bookingStatusTone(booking.status)}>
            {bookingStatusLabel(booking.status)}
          </Badge>
          {booking.payment && (
            <Badge tone={paymentStatusMeta(booking.payment.status).tone}>
              Payment: {paymentStatusMeta(booking.payment.status).label}
            </Badge>
          )}
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
          <span className="font-semibold text-navy-950">{booking.event.title}</span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-violet-600" aria-hidden="true" />
            {booking.event.venue?.name ?? 'Venue not set'}
            {booking.event.venue?.city ? `, ${booking.event.venue.city}` : ''}
          </span>
          <span>{formatEventDate(booking.event.startDate, booking.event.timezone)}</span>
        </p>
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {actionError}
        </div>
      )}
      {feedback && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {feedback}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
              <Ticket className="h-5 w-5 text-violet-600" aria-hidden="true" />
              Tickets
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {totalTickets} {totalTickets === 1 ? 'ticket' : 'tickets'} across {booking.items.length}{' '}
              {booking.items.length === 1 ? 'tier' : 'tiers'}
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-bold tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 pr-4">Ticket tier</th>
                    <th className="py-2.5 pr-4">Unit price</th>
                    <th className="py-2.5 pr-4">Quantity</th>
                    <th className="py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {booking.items.map((item) => (
                    <tr key={item.ticketTypeId}>
                      <td className="py-3 pr-4 font-semibold text-navy-950">{item.name}</td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">
                        {money(item.unitPrice)}
                      </td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">{item.quantity}</td>
                      <td className="py-3 text-right font-semibold tabular-nums text-navy-950">
                        {money(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {tickets.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="text-sm font-bold text-navy-950">Ticket codes</h3>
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
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
              <CreditCard className="h-5 w-5 text-violet-600" aria-hidden="true" />
              Payments and refunds
            </h2>
            {booking.payments.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 text-sm text-slate-600">
                No payment records exist for this booking.
              </p>
            ) : (
              <ul className="mt-4 space-y-4">
                {booking.payments.map((payment) => {
                  const meta = paymentStatusMeta(payment.status);
                  return (
                    <li key={payment._id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                            {payment.refundRequired && <Badge tone="warning">Refund required</Badge>}
                            {payment.refundInProgress && <Badge tone="violet">Refund in progress</Badge>}
                          </div>
                          <p className="mt-1.5 font-bold text-navy-950 tabular-nums">
                            {money(payment.amount)}
                            {payment.amountRefunded > 0 && (
                              <span className="ml-2 text-xs font-semibold text-slate-600">
                                Refunded: {money(payment.amountRefunded)}
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-slate-500">{payment._id}</p>
                        </div>
                        {paymentRefundable(payment) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                            disabled={busy}
                            onClick={() => openRefund(payment)}
                          >
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            Refund remaining
                          </Button>
                        )}
                      </div>

                      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs font-semibold text-slate-500 uppercase">Method</dt>
                          <dd className="mt-0.5 font-semibold text-navy-950">
                            {payment.paymentMethod ?? '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-slate-500 uppercase">Paid at</dt>
                          <dd className="mt-0.5 font-semibold text-navy-950">
                            {formatDateTime(payment.paidAt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-slate-500 uppercase">Created</dt>
                          <dd className="mt-0.5 font-semibold text-navy-950">
                            {formatDateTime(payment.createdAt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-slate-500 uppercase">Provider</dt>
                          <dd className="mt-0.5 font-semibold text-navy-950">{payment.provider}</dd>
                        </div>
                      </dl>

                      {payment.failureReason && (
                        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                          {payment.failureReason}
                        </p>
                      )}

                      {payment.refunds.length > 0 && (
                        <div className="mt-4 border-t border-slate-100 pt-3">
                          <h3 className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                            Refund history
                          </h3>
                          <ul className="mt-2 space-y-2">
                            {payment.refunds.map((refund, index) => (
                              <li
                                key={refund.providerRefundId ?? index}
                                className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-navy-950 tabular-nums">
                                    {formatCurrency(refund.amount, payment.currency)}
                                  </span>
                                  <Badge tone="neutral">{refund.status}</Badge>
                                </div>
                                <p className="mt-1">
                                  {formatDateTime(refund.createdAt)}
                                  {refund.createdBy ? ` · by ${refund.createdBy}` : ''}
                                  {refund.reason ? ` · ${refund.reason}` : ''}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">Booking timeline</h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Created</dt>
                <dd className="mt-1 font-semibold text-navy-950">{formatDateTime(booking.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Confirmed</dt>
                <dd className="mt-1 font-semibold text-navy-950">{formatDateTime(booking.confirmedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Expires</dt>
                <dd className="mt-1 font-semibold text-navy-950">{formatDateTime(booking.expiresAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Cancelled</dt>
                <dd className="mt-1 font-semibold text-navy-950">{formatDateTime(booking.cancelledAt)}</dd>
              </div>
              {booking.cancellationReason && (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold text-slate-500 uppercase">Cancellation reason</dt>
                  <dd className="mt-1 font-semibold text-navy-950">{booking.cancellationReason}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <CreditCard className="h-4 w-4 text-violet-600" aria-hidden="true" />
              Price breakdown
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-semibold text-navy-950 tabular-nums">
                  {money(booking.subtotalAmount)}
                </dd>
              </div>
              {booking.discountAmount > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">
                    Coupon discount{booking.couponCode ? ` (${booking.couponCode})` : ''}
                  </dt>
                  <dd className="font-semibold text-emerald-700 tabular-nums">
                    −{money(booking.discountAmount)}
                  </dd>
                </div>
              )}
              {booking.platformFeeAmount > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">Platform fee</dt>
                  <dd className="font-semibold text-navy-950 tabular-nums">
                    {money(booking.platformFeeAmount)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
                <dt className="font-bold text-navy-950">Total</dt>
                <dd className="text-lg font-extrabold text-navy-950 tabular-nums">
                  {money(booking.totalAmount)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <UserIcon className="h-4 w-4 text-violet-600" aria-hidden="true" />
              Customer
            </h2>
            {booking.user ? (
              <>
                <p className="mt-3 font-bold text-navy-950">{booking.user.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{roleLabel(booking.user.role)}</Badge>
                  <Badge tone={booking.user.isActive ? 'success' : 'danger'}>
                    {booking.user.isActive ? 'Active' : 'Suspended'}
                  </Badge>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-sm break-all text-slate-600">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  {booking.user.email}
                </p>
                {booking.user.phone && (
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    {booking.user.phone}
                  </p>
                )}
                <Link
                  to={`/admin/users/${booking.user._id}`}
                  className="mt-3 inline-flex text-sm font-semibold text-violet-700 hover:text-violet-800"
                >
                  Open user profile
                </Link>
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-500">User account not found.</p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <Building2 className="h-4 w-4 text-violet-600" aria-hidden="true" />
              Organizer
            </h2>
            {booking.organizer ? (
              <>
                <p className="mt-3 font-bold text-navy-950">{booking.organizer.organizationName}</p>
                <p className="mt-1 text-sm break-all text-slate-600">{booking.organizer.contactEmail}</p>
                <p className="mt-1 text-sm text-slate-600">{booking.organizer.contactPhone}</p>
                <Link
                  to={`/admin/organizers/${booking.organizer._id}`}
                  className="mt-3 inline-flex text-sm font-semibold text-violet-700 hover:text-violet-800"
                >
                  Open organizer
                </Link>
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Organizer not found.</p>
            )}
          </section>        </aside>
      </div>

      <ReasonDialog
        open={Boolean(refundTarget)}
        title="Refund payment?"
        description={
          refundTarget
            ? `This refunds ${formatCurrency(
                refundTarget.amount - refundTarget.amountRefunded,
                refundTarget.currency
              )} through Stripe. The payment only becomes refunded after Stripe confirms it.`
            : ''
        }
        label="Refund reason"
        placeholder="Optional note for the activity log"
        value={reason}
        onChange={(value) => {
          setReason(value);
          setReasonError(null);
        }}
        confirmLabel="Process refund"
        required={false}
        error={reasonError}
        busy={busy}
        onConfirm={() => {
          void runRefund();
        }}
        onCancel={() => {
          if (!busy) setRefundTarget(null);
        }}
      />
    </div>
  );
}

export default AdminBookingDetailsPage;
