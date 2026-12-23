import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import * as notificationService from '@/services/notification.service';
import type { NotificationItem } from '@/types/dashboard';

function NotificationsSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading notifications</span>
      <Skeleton className="h-8 w-56" />
      <div className="mt-6 space-y-3">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-24 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['notifications', { unreadOnly, page }],
    queryFn: () => notificationService.listNotifications({ unreadOnly, page, limit: 8 }),
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  }

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'The action could not be completed.';
  }

  const markRead = useMutation({
    mutationFn: (id: string) => notificationService.markNotificationRead(id),
    onMutate: () => setActionError(null),
    onSuccess: invalidate,
    onError: (error) => setActionError(errorMessage(error)),
  });

  const markAll = useMutation({
    mutationFn: () => notificationService.markAllNotificationsRead(),
    onMutate: () => setActionError(null),
    onSuccess: invalidate,
    onError: (error) => setActionError(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => notificationService.deleteNotification(id),
    onMutate: () => setActionError(null),
    onSuccess: () => {
      setConfirmId(null);
      invalidate();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const hasUnread = Boolean(query.data?.notifications.some((item) => !item.isRead));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Account</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">
            Notifications
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Booking, payment and refund updates for your account.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(event) => {
                setUnreadOnly(event.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 accent-violet-600"
            />
            Show unread only
          </label>
          <Button
            variant="secondary"
            size="sm"
            disabled={markAll.isPending || query.isPending || !hasUnread}
            onClick={() => markAll.mutate()}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {markAll.isPending ? 'Marking...' : 'Mark all as read'}
          </Button>
        </div>
      </header>

      {actionError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {actionError}
        </div>
      )}

      {query.isPending ? (
        <NotificationsSkeleton />
      ) : query.isError ? (
        <ErrorState
          title="Notifications could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again in a moment.'}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : query.data.notifications.length === 0 ? (
        <EmptyState
          icon={unreadOnly ? BellOff : Bell}
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description={
            unreadOnly
              ? 'You are all caught up. Turn off the unread filter to see older updates.'
              : 'Booking confirmations, payment updates and refund notices appear here.'
          }
          action={
            unreadOnly ? (
              <Button variant="secondary" onClick={() => setUnreadOnly(false)}>
                Show all notifications
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className="space-y-3">
            {query.data.notifications.map((notification) => (
              <NotificationRow
                key={notification._id}
                notification={notification}
                confirming={confirmId === notification._id}
                busy={
                  (markRead.isPending && markRead.variables === notification._id) ||
                  (remove.isPending && remove.variables === notification._id)
                }
                onMarkRead={() => markRead.mutate(notification._id)}
                onAskDelete={() => setConfirmId(notification._id)}
                onCancelDelete={() => setConfirmId(null)}
                onConfirmDelete={() => remove.mutate(notification._id)}
              />
            ))}
          </ul>

          {query.data.meta.totalPages > 1 && (
            <nav
              aria-label="Notifications pagination"
              className="flex items-center justify-between gap-3"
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
  );
}

function NotificationRow({
  notification,
  confirming,
  busy,
  onMarkRead,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  notification: NotificationItem;
  confirming: boolean;
  busy: boolean;
  onMarkRead: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  return (
    <li
      className={
        notification.isRead
          ? 'rounded-2xl border border-slate-200 bg-white p-5 shadow-card'
          : 'rounded-2xl border border-violet-200 bg-violet-50/40 p-5 shadow-card'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={notification.isRead ? 'neutral' : 'violet'}>
              {notification.isRead ? 'Read' : 'Unread'}
            </Badge>
            <span className="text-xs text-slate-500">
              {new Date(notification.createdAt).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>
          <h2 className="mt-2 font-bold text-navy-950">{notification.title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{notification.message}</p>
          {notification.link && notification.link.startsWith('/') && (
            <Link
              to={notification.link}
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-violet-700 hover:text-violet-800"
            >
              Open
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!notification.isRead && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={onMarkRead}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Mark as read
            </Button>
          )}
          {confirming ? (
            <>
              <Button
                variant="primary"
                size="sm"
                disabled={busy}
                onClick={onConfirmDelete}
                className="bg-rose-600 hover:bg-rose-700"
              >
                {busy ? 'Deleting...' : 'Confirm delete'}
              </Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={onCancelDelete}>
                Cancel
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={onAskDelete}
              aria-label={`Delete notification: ${notification.title}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

export default NotificationsPage;
