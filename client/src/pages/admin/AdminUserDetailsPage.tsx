import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Building2, CheckCircle2, ChevronRight, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/api';
import * as adminService from '@/services/admin.service';
import {
  formatDateTime,
  formatShortDate,
  roleLabel,
  roleTone,
} from '@/utils/admin';
import { bookingStatusLabel, bookingStatusTone } from '@/utils/booking';
import { formatCurrency } from '@/utils/format';

export function AdminUserDetailsPage() {
  const { id: userId = '' } = useParams();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();

  const query = useQuery({
    queryKey: ['admin', 'users', userId],
    queryFn: () => adminService.getAdminUser(userId),
    enabled: Boolean(userId),
  });

  const [selectedRole, setSelectedRole] = useState<'USER' | 'ADMIN'>('USER');
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (query.data && (query.data.user.role === 'USER' || query.data.user.role === 'ADMIN')) {
      setSelectedRole(query.data.user.role);
    }
  }, [query.data]);

  if (query.isPending) {
    return (
      <div role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading user</span>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        title="User could not be loaded"
        message={query.error instanceof Error ? query.error.message : 'Please try again.'}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const { user, organizer, bookingCount, bookings } = query.data;
  const isSelf = String(currentUser?._id) === String(user._id);
  const isOrganizerAccount = user.role === 'ORGANIZER';
  const roleChanged = selectedRole !== user.role;

  async function applyUpdate(input: { role?: 'USER' | 'ADMIN'; isActive?: boolean }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await adminService.updateAdminUser(user._id, input);
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      setFeedback('User updated.');
      setRoleDialogOpen(false);
      setStatusDialogOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the user.');
      setRoleDialogOpen(false);
      setStatusDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-violet-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All users
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight text-navy-950">{user.name}</h1>
          <Badge tone={roleTone(user.role)}>{roleLabel(user.role)}</Badge>
          <Badge tone={user.isActive ? 'success' : 'danger'}>
            {user.isActive ? 'Active' : 'Suspended'}
          </Badge>
        </div>
        <p className="mt-1 text-sm text-slate-600">{user.email}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-navy-950">User information</h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Email</dt>
                <dd className="mt-1 break-all font-semibold text-navy-950">{user.email}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Phone</dt>
                <dd className="mt-1 font-semibold text-navy-950">{user.phone ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Email verified</dt>
                <dd className="mt-1 font-semibold text-navy-950">
                  {user.isEmailVerified ? 'Yes' : 'No'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Joined</dt>
                <dd className="mt-1 font-semibold text-navy-950">{formatShortDate(user.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">Last sign-in</dt>
                <dd className="mt-1 font-semibold text-navy-950">{formatDateTime(user.lastLoginAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500 uppercase">User ID</dt>
                <dd className="mt-1 font-mono text-xs font-semibold break-all text-slate-600">
                  {user._id}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-navy-950">Booking history</h2>
              <span className="text-xs font-semibold text-slate-500">
                {bookingCount} {bookingCount === 1 ? 'booking' : 'bookings'}
              </span>
            </div>
            {bookings.length === 0 ? (
              <EmptyState
                className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center"
                icon={Ticket}
                title="No bookings"
                description="This user has not made any bookings."
              />
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {bookings.map((booking) => (
                  <li key={booking.bookingRef}>
                    <Link
                      to={`/admin/bookings/${booking.bookingRef}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 transition hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={bookingStatusTone(booking.status)}>
                            {bookingStatusLabel(booking.status)}
                          </Badge>
                          <span className="text-xs font-bold text-slate-500">{booking.bookingRef}</span>
                        </div>
                        <p className="mt-1 font-semibold text-navy-950">{booking.event.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatShortDate(booking.createdAt)} · {booking.ticketCount}{' '}
                          {booking.ticketCount === 1 ? 'ticket' : 'tickets'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-sm font-extrabold text-navy-950">
                        {formatCurrency(booking.totalAmount, booking.currency)}
                        <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {organizer && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-bold text-navy-950">
                  <Building2 className="h-5 w-5 text-violet-600" aria-hidden="true" />
                  Organizer profile
                </h2>
                <Link
                  to={`/admin/organizers/${organizer._id}`}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-violet-700 hover:text-violet-800"
                >
                  Open organizer
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              <p className="mt-3 font-bold text-navy-950">{organizer.organizationName}</p>
              <p className="text-xs text-slate-500">
                {organizer.eventCount ?? 0} events · contact {organizer.contactEmail}
              </p>
            </section>
          )}
        </div>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-navy-950">Role and access</h2>
            {isSelf && (
              <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                You cannot change your own role or account status.
              </p>
            )}
            {isOrganizerAccount && (
              <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                Organizer accounts are managed through organizer approval and suspension.
              </p>
            )}
            <div className="mt-4">
              <label htmlFor="admin-role-select" className="text-sm font-semibold text-navy-950">
                Role
              </label>
              <select
                id="admin-role-select"
                value={selectedRole}
                onChange={(event) => setSelectedRole(event.target.value as 'USER' | 'ADMIN')}
                disabled={isSelf || isOrganizerAccount || busy}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value="USER">User</option>
                <option value="ADMIN">Admin</option>
              </select>
            </div>
            <Button
              variant="secondary"
              className="mt-3 w-full"
              disabled={isSelf || isOrganizerAccount || !roleChanged || busy}
              onClick={() => setRoleDialogOpen(true)}
            >
              Update role
            </Button>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-navy-950">Account status</h3>
              <p className="mt-1 text-xs text-slate-500">
                Suspending blocks sign-in and API access. Booking and payment history is kept.
              </p>
              <Button
                variant={user.isActive ? 'primary' : 'secondary'}
                className={
                  user.isActive
                    ? 'mt-3 w-full bg-rose-600 hover:bg-rose-700 active:bg-rose-800'
                    : 'mt-3 w-full'
                }
                disabled={isSelf || busy}
                onClick={() => setStatusDialogOpen(true)}
              >
                {user.isActive ? 'Suspend account' : 'Reactivate account'}
              </Button>
            </div>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={roleDialogOpen}
        title={`Change role for ${user.name}?`}
        description={`This changes the account role from ${roleLabel(user.role)} to ${roleLabel(selectedRole)}. Admin access takes effect immediately.`}
        confirmLabel="Change role"
        tone={selectedRole === 'USER' ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={() => {
          void applyUpdate({ role: selectedRole });
        }}
        onCancel={() => setRoleDialogOpen(false)}
      />

      <ConfirmDialog
        open={statusDialogOpen}
        title={user.isActive ? `Suspend ${user.name}?` : `Reactivate ${user.name}?`}
        description={
          user.isActive
            ? 'The user will be signed out and cannot sign in or call authenticated APIs until reactivated.'
            : 'The account will be able to sign in and use the platform again.'
        }
        confirmLabel={user.isActive ? 'Suspend account' : 'Reactivate account'}
        tone={user.isActive ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={() => {
          void applyUpdate({ isActive: !user.isActive });
        }}
        onCancel={() => setStatusDialogOpen(false)}
      />
    </div>
  );
}

export default AdminUserDetailsPage;
