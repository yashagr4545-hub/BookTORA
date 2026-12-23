import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronRight,
  MapPin,
  Star,
  Ticket,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { ReasonDialog } from '@/components/admin/ReasonDialog';
import { ApiError } from '@/services/api';
import * as adminService from '@/services/admin.service';
import {
  categoryLabel,
  eventStatusMeta,
  formatDateTime,
  formatShortDate,
} from '@/utils/admin';
import { bookingStatusLabel } from '@/utils/booking';
import { formatCurrency, formatEventDate } from '@/utils/format';

type EventAction = 'approve' | 'reject' | 'unpublish' | 'delete';

export function AdminEventDetailsPage() {
  const { id: eventId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['admin', 'events', eventId],
    queryFn: () => adminService.getAdminEvent(eventId),
    enabled: Boolean(eventId),
  });

  const [dialog, setDialog] = useState<EventAction | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (query.isPending) {
    return (
      <div role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading event</span>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="mt-6 h-80 w-full rounded-2xl" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        title="Event could not be loaded"
        message={query.error instanceof Error ? query.error.message : 'Please try again.'}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const { event, stats } = query.data;
  const statusMeta = eventStatusMeta(event.status);
  const money = (value: number) => formatCurrency(value, stats.currency);

  function openDialog(action: EventAction) {
    setDialog(action);
    setReason('');
    setReasonError(null);
    setActionError(null);
    setFeedback(null);
  }

  async function runAction(action: EventAction) {
    if (busy) return;
    setActionError(null);
    setFeedback(null);

    if (action === 'reject' && reason.trim().length < 3) {
      setReasonError('Enter a reason with at least 3 characters.');
      return;
    }

    setBusy(true);
    try {
      if (action === 'approve') {
        await adminService.approveEvent(event._id);
        setFeedback('Event approved and published.');
      } else if (action === 'reject') {
        await adminService.rejectEvent(event._id, reason.trim());
        setFeedback('Event rejected.');
      } else if (action === 'unpublish') {
        await adminService.unpublishEvent(event._id, reason.trim() || undefined);
        setFeedback('Event unpublished.');
      } else {
        await adminService.deleteAdminEvent(event._id);
        await queryClient.invalidateQueries({ queryKey: ['admin'] });
        navigate('/admin/events', { replace: true });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      setDialog(null);
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'The event could not be updated.');
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }

  async function toggleFeatured() {
    if (busy) return;
    setActionError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await adminService.featureEvent(event._id, !event.isFeatured);
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      setFeedback(event.isFeatured ? 'Event removed from featured.' : 'Event marked as featured.');
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'The event could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  const canDelete = (event.status === 'DRAFT' || event.status === 'REJECTED') && stats.totalBookings === 0;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/events"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-violet-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All events
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <h1 className="text-3xl font-extrabold tracking-tight text-navy-950">{event.title}</h1>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          {event.isFeatured && <Badge tone="violet">Featured</Badge>}
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {categoryLabel(event.category)} · {formatEventDate(event.startDate, event.timezone)} ·{' '}
          {event.venue.name}, {event.venue.city}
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
      {event.status === 'REJECTED' && event.rejectionReason && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p className="font-bold">Rejection reason</p>
          <p className="mt-1">{event.rejectionReason}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">Event details</h2>
            <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-slate-700">
              {event.description}
            </p>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Venue</dt>
                <dd className="mt-1 flex items-start gap-1.5 font-semibold text-navy-950">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />
                  {event.venue.name}
                  {event.venue.city ? `, ${event.venue.city}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Starts</dt>
                <dd className="mt-1 font-semibold text-navy-950">
                  {formatDateTime(event.startDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Ends</dt>
                <dd className="mt-1 font-semibold text-navy-950">{formatDateTime(event.endDate)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Slug</dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-slate-600">{event.slug}</dd>
              </div>
              {event.publishedAt && (
                <div>
                  <dt className="text-xs font-semibold text-slate-500 uppercase">Published</dt>
                  <dd className="mt-1 font-semibold text-navy-950">
                    {formatDateTime(event.publishedAt)}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Rating</dt>
                <dd className="mt-1 flex items-center gap-1.5 font-semibold text-navy-950">
                  <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  {event.ratingAverage.toFixed(1)} ({event.ratingCount} reviews)
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">Ticket tiers</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-bold tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 pr-4">Tier</th>
                    <th className="py-2.5 pr-4">Price</th>
                    <th className="py-2.5 pr-4">Sold / total</th>
                    <th className="py-2.5 pr-4">Available</th>
                    <th className="py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {event.ticketTypes.map((tier) => (
                    <tr key={tier._id}>
                      <td className="py-3 pr-4 font-semibold text-navy-950">{tier.name}</td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">
                        {formatCurrency(tier.price, tier.currency)}
                      </td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">
                        {tier.quantitySold} / {tier.quantityTotal}
                      </td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">{tier.available}</td>
                      <td className="py-3">
                        <Badge tone={tier.isActive ? 'success' : 'neutral'}>
                          {tier.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-navy-950">Booking statistics</h2>
              <ButtonLink
                to={`/admin/bookings?eventId=${encodeURIComponent(event._id)}`}
                variant="ghost"
                size="sm"
              >
                View bookings
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </ButtonLink>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-500 uppercase">Total bookings</p>
                <p className="mt-1 text-2xl font-extrabold text-navy-950 tabular-nums">
                  {stats.totalBookings}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-500 uppercase">Confirmed</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                  {stats.confirmedBookings}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-500 uppercase">Tickets sold</p>
                <p className="mt-1 text-2xl font-extrabold text-navy-950 tabular-nums">
                  {stats.ticketsSold}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-500 uppercase">Net revenue</p>
                <p className="mt-1 text-2xl font-extrabold text-navy-950 tabular-nums">
                  {money(stats.netRevenue)}
                </p>
              </div>
            </div>
            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
              <div className="flex gap-1.5">
                <dt>Cancelled bookings</dt>
                <dd className="font-bold text-navy-950">{stats.cancelledBookings}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Pending payment</dt>
                <dd className="font-bold text-navy-950">{stats.pendingBookings}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Payment volume</dt>
                <dd className="font-bold text-navy-950">{money(stats.paymentVolume)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Refunds</dt>
                <dd className="font-bold text-navy-950">{money(stats.refunds)}</dd>
              </div>
            </dl>
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Bookings by status">
              {stats.bookingsByStatus
                .filter((row) => row.count > 0)
                .map((row) => (
                  <li key={row.status}>
                    <Badge tone="neutral">
                      {bookingStatusLabel(row.status)}: {row.count}
                    </Badge>
                  </li>
                ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <Building2 className="h-4 w-4 text-violet-600" aria-hidden="true" />
              Organizer
            </h2>
            {event.organizer ? (
              <>
                <p className="mt-3 font-bold text-navy-950">{event.organizer.organizationName}</p>
                <p className="text-sm text-slate-600">{event.organizer.contactEmail}</p>
                <Link
                  to={`/admin/organizers/${event.organizer._id}`}
                  className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-violet-700 hover:text-violet-800"
                >
                  Open organizer
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Organizer not found.</p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-navy-950">Moderation actions</h2>
            <div className="mt-3 space-y-2.5">
              {event.status === 'PENDING_REVIEW' && (
                <>
                  <Button className="w-full" onClick={() => openDialog('approve')}>
                    Approve and publish
                  </Button>
                  <Button
                    variant="secondary"
                    className="w-full border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                    onClick={() => openDialog('reject')}
                  >
                    Reject event
                  </Button>
                </>
              )}

              {event.status === 'PUBLISHED' && (
                <>
                  <Button
                    variant="secondary"
                    className="w-full"
                    disabled={busy}
                    onClick={() => {
                      void toggleFeatured();
                    }}
                  >
                    <Star className="h-4 w-4" aria-hidden="true" />
                    {event.isFeatured ? 'Remove from featured' : 'Mark as featured'}
                  </Button>
                  <Button
                    variant="secondary"
                    className="w-full border-amber-200 text-amber-800 hover:border-amber-300 hover:bg-amber-50"
                    onClick={() => openDialog('unpublish')}
                  >
                    Unpublish event
                  </Button>
                  <p className="text-xs text-slate-500">
                    Events with active bookings cannot be unpublished; existing tickets stay valid.
                  </p>
                </>
              )}

              {(event.status === 'DRAFT' || event.status === 'REJECTED') && (
                <>
                  {canDelete ? (
                    <Button
                      variant="secondary"
                      className="w-full border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                      onClick={() => openDialog('delete')}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete event
                    </Button>
                  ) : (
                    <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                      This event has booking records and cannot be deleted.
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    Only draft or rejected events with no bookings can be deleted.
                  </p>
                </>
              )}

              {(event.status === 'CANCELLED' || event.status === 'COMPLETED') && (
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  No moderation actions are available for {statusMeta.label.toLowerCase()} events.
                </p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-card">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <Ticket className="h-4 w-4 text-violet-600" aria-hidden="true" />
              Record info
            </h2>
            <dl className="mt-3 space-y-2 text-slate-600">
              <div className="flex justify-between gap-3">
                <dt>Created</dt>
                <dd className="font-semibold text-navy-950">{formatShortDate(event.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Capacity</dt>
                <dd className="font-semibold text-navy-950 tabular-nums">{event.capacity}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Tickets sold</dt>
                <dd className="font-semibold text-navy-950 tabular-nums">{event.totalSold}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={dialog === 'approve'}
        title={`Publish "${event.title}"?`}
        description="The event becomes visible on the public events page and can accept bookings."
        confirmLabel="Approve and publish"
        tone="primary"
        busy={busy}
        onConfirm={() => {
          void runAction('approve');
        }}
        onCancel={() => setDialog(null)}
      />

      <ConfirmDialog
        open={dialog === 'delete'}
        title={`Delete "${event.title}"?`}
        description="This permanently deletes the event. It is only allowed when no booking records exist."
        confirmLabel="Delete event"
        tone="danger"
        busy={busy}
        onConfirm={() => {
          void runAction('delete');
        }}
        onCancel={() => setDialog(null)}
      />

      <ReasonDialog
        open={dialog === 'reject'}
        title={`Reject "${event.title}"?`}
        description="The reason is saved on the event and sent to the organizer."
        label="Rejection reason"
        placeholder="Explain what needs to be corrected"
        value={reason}
        onChange={(value) => {
          setReason(value);
          setReasonError(null);
        }}
        confirmLabel="Reject event"
        error={reasonError}
        busy={busy}
        onConfirm={() => {
          void runAction('reject');
        }}
        onCancel={() => setDialog(null)}
      />

      <ReasonDialog
        open={dialog === 'unpublish'}
        title={`Unpublish "${event.title}"?`}
        description="The event returns to draft and is removed from public listings. This is blocked when active bookings exist so paid tickets stay valid."
        label="Reason"
        placeholder="Optional note for the activity log and organizer"
        value={reason}
        onChange={(value) => setReason(value)}
        confirmLabel="Unpublish event"
        required={false}
        busy={busy}
        onConfirm={() => {
          void runAction('unpublish');
        }}
        onCancel={() => setDialog(null)}
      />
    </div>
  );
}

export default AdminEventDetailsPage;
