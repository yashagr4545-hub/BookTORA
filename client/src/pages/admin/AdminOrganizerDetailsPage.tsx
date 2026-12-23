import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Mail,
  Phone,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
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
  organizerStatusMeta,
} from '@/utils/admin';

type OrganizerAction = 'approve' | 'reject' | 'suspend' | 'restore';

export function AdminOrganizerDetailsPage() {
  const { id: organizerId = '' } = useParams();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['admin', 'organizers', organizerId],
    queryFn: () => adminService.getAdminOrganizer(organizerId),
    enabled: Boolean(organizerId),
  });

  const [dialog, setDialog] = useState<OrganizerAction | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (query.isPending) {
    return (
      <div role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading organizer</span>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="mt-6 h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        title="Organizer could not be loaded"
        message={query.error instanceof Error ? query.error.message : 'Please try again.'}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const { organizer, events } = query.data;
  const statusMeta = organizerStatusMeta(organizer.status);

  function openAction(action: OrganizerAction) {
    setDialog(action);
    setReason('');
    setReasonError(null);
    setActionError(null);
    setFeedback(null);
  }

  async function runAction(action: OrganizerAction) {
    if (busy) return;
    setActionError(null);
    setFeedback(null);

    const needsReason = action === 'reject' || action === 'suspend';
    if (needsReason && reason.trim().length < 3) {
      setReasonError('Enter a reason with at least 3 characters.');
      return;
    }

    setBusy(true);
    try {
      if (action === 'approve') {
        await adminService.approveOrganizer(organizer._id);
        setFeedback('Organizer approved.');
      } else if (action === 'reject') {
        await adminService.rejectOrganizer(organizer._id, reason.trim());
        setFeedback('Organizer application rejected.');
      } else if (action === 'suspend') {
        await adminService.suspendOrganizer(organizer._id, reason.trim());
        setFeedback('Organizer suspended.');
      } else {
        await adminService.restoreOrganizer(organizer._id);
        setFeedback('Organizer restored.');
      }
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      setDialog(null);
    } catch (error) {
      setActionError(
        error instanceof ApiError ? error.message : 'The organizer could not be updated.'
      );
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/organizers"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-violet-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All organizers
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight text-navy-950">
            {organizer.organizationName}
          </h1>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Submitted {formatShortDate(organizer.createdAt)} · {events.length}{' '}
          {events.length === 1 ? 'event' : 'events'}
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

      {organizer.status === 'REJECTED' && organizer.rejectionReason && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p className="font-bold">Rejection reason</p>
          <p className="mt-1">{organizer.rejectionReason}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">Submitted information</h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Organization</dt>
                <dd className="mt-1 font-semibold text-navy-950">{organizer.organizationName}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Slug</dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-slate-600">
                  {organizer.slug}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Contact email</dt>
                <dd className="mt-1 flex items-center gap-1.5 font-semibold break-all text-navy-950">
                  <Mail className="h-4 w-4 text-violet-600" aria-hidden="true" />
                  {organizer.contactEmail}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Contact phone</dt>
                <dd className="mt-1 flex items-center gap-1.5 font-semibold text-navy-950">
                  <Phone className="h-4 w-4 text-violet-600" aria-hidden="true" />
                  {organizer.contactPhone}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Website</dt>
                <dd className="mt-1">
                  {organizer.website ? (
                    <a
                      href={organizer.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold break-all text-violet-700 hover:text-violet-800"
                    >
                      {organizer.website}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Commission rate</dt>
                <dd className="mt-1 font-semibold text-navy-950">{organizer.commissionRate}%</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-slate-500 uppercase">Bio</dt>
                <dd className="mt-1 leading-relaxed text-slate-700">{organizer.bio ?? '—'}</dd>
              </div>
              {organizer.approvedAt && (
                <div>
                  <dt className="text-xs font-semibold text-slate-500 uppercase">Approved</dt>
                  <dd className="mt-1 font-semibold text-navy-950">
                    {formatDateTime(organizer.approvedAt)}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">Events created</h2>
            {events.length === 0 ? (
              <EmptyState
                className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center"
                icon={CalendarDays}
                title="No events yet"
                description="Events created by this organizer appear here."
              />
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {events.map((event) => {
                  const meta = eventStatusMeta(event.status);
                  return (
                    <li key={event._id}>
                      <Link
                        to={`/admin/events/${event._id}`}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5 transition hover:bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                            <span className="text-xs font-semibold text-slate-500">
                              {categoryLabel(event.category)}
                            </span>
                          </div>
                          <p className="mt-1 font-bold text-navy-950">{event.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {formatShortDate(event.startDate)} · {event.venue.name}, {event.venue.city}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-bold text-navy-950">
              <Building2 className="h-4 w-4 text-violet-600" aria-hidden="true" />
              Applicant
            </h2>
            <p className="mt-3 font-bold text-navy-950">{organizer.user?.name ?? '—'}</p>
            <p className="break-all text-sm text-slate-600">{organizer.user?.email ?? ''}</p>
            {organizer.user && (
              <Link
                to={`/admin/users/${organizer.user._id}`}
                className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-violet-700 hover:text-violet-800"
              >
                Open user account
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-navy-950">Review actions</h2>
            {organizer.status === 'PENDING' && (
              <div className="mt-3 space-y-2.5">
                <Button className="w-full" onClick={() => openAction('approve')}>
                  Approve organizer
                </Button>
                <Button
                  variant="secondary"
                  className="w-full border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                  onClick={() => openAction('reject')}
                >
                  Reject application
                </Button>
                <p className="text-xs text-slate-500">
                  Approval grants the ORGANIZER role. Rejection keeps the USER role and records the
                  reason.
                </p>
              </div>
            )}
            {organizer.status === 'APPROVED' && (
              <div className="mt-3 space-y-2.5">
                <Button
                  variant="secondary"
                  className="w-full border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                  onClick={() => openAction('suspend')}
                >
                  Suspend organizer
                </Button>
                <p className="text-xs text-slate-500">
                  Suspension blocks organizer endpoints but keeps the ORGANIZER role until restored.
                </p>
              </div>
            )}
            {organizer.status === 'SUSPENDED' && (
              <div className="mt-3 space-y-2.5">
                <Button className="w-full" onClick={() => openAction('restore')}>
                  Restore organizer
                </Button>
                <p className="text-xs text-slate-500">
                  Restoring returns the organizer to APPROVED and restores organizer access.
                </p>
              </div>
            )}
            {organizer.status === 'REJECTED' && (
              <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                Rejected applications can be updated and resubmitted by the organizer.
              </p>
            )}
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={dialog === 'approve'}
        title={`Approve ${organizer.organizationName}?`}
        description="The applicant gets the ORGANIZER role and access to approved organizer features."
        confirmLabel="Approve organizer"
        tone="primary"
        busy={busy}
        onConfirm={() => {
          void runAction('approve');
        }}
        onCancel={() => setDialog(null)}
      />

      <ConfirmDialog
        open={dialog === 'restore'}
        title={`Restore ${organizer.organizationName}?`}
        description="The organizer returns to APPROVED status and regains organizer access."
        confirmLabel="Restore organizer"
        tone="primary"
        busy={busy}
        onConfirm={() => {
          void runAction('restore');
        }}
        onCancel={() => setDialog(null)}
      />

      <ReasonDialog
        open={dialog === 'reject'}
        title={`Reject application from ${organizer.organizationName}?`}
        description="The reason is saved on the organizer record and sent in their notification."
        label="Rejection reason"
        placeholder="Explain what needs to be corrected"
        value={reason}
        onChange={(value) => {
          setReason(value);
          setReasonError(null);
        }}
        confirmLabel="Reject application"
        error={reasonError}
        busy={busy}
        onConfirm={() => {
          void runAction('reject');
        }}
        onCancel={() => setDialog(null)}
      />

      <ReasonDialog
        open={dialog === 'suspend'}
        title={`Suspend ${organizer.organizationName}?`}
        description="The organizer will be blocked from organizer endpoints. Existing events and bookings are kept."
        label="Suspension reason"
        placeholder="Explain why the organizer is suspended"
        value={reason}
        onChange={(value) => {
          setReason(value);
          setReasonError(null);
        }}
        confirmLabel="Suspend organizer"
        error={reasonError}
        busy={busy}
        onConfirm={() => {
          void runAction('suspend');
        }}
        onCancel={() => setDialog(null)}
      />
    </div>
  );
}

export default AdminOrganizerDetailsPage;
