import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CreditCard,
  ScrollText,
  Ticket,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { DistributionChart, TrendBarChart } from '@/components/admin/Charts';
import * as adminService from '@/services/admin.service';
import {
  activityActionLabel,
  categoryLabel,
  formatDateTime,
  metadataSummary,
} from '@/utils/admin';
import { bookingStatusLabel } from '@/utils/booking';
import { formatCurrency } from '@/utils/format';

function OverviewSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading admin dashboard</span>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="mt-3 h-4 w-80" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-28 w-full rounded-2xl" />
        ))}
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-64 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export function AdminOverviewPage() {
  const query = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: adminService.getAdminStats,
  });

  if (query.isPending) return <OverviewSkeleton />;

  if (query.isError) {
    return (
      <ErrorState
        title="Admin dashboard could not be loaded"
        message={query.error instanceof Error ? query.error.message : 'Please try again in a moment.'}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const { stats, charts, recentActivity, currency } = query.data;
  const money = (value: number) => formatCurrency(value, currency);

  const statCards = [
    {
      label: 'Total users',
      value: stats.totalUsers,
      icon: Users,
      tone: 'bg-violet-50 text-violet-600',
      note: 'Registered accounts',
    },
    {
      label: 'Total organizers',
      value: stats.totalOrganizers,
      icon: Building2,
      tone: 'bg-navy-50 text-navy-700',
      note: `${stats.pendingOrganizers} pending`,
    },
    {
      label: 'Pending applications',
      value: stats.pendingOrganizers,
      icon: Building2,
      tone: 'bg-amber-50 text-amber-700',
      note: 'Awaiting review',
    },
    {
      label: 'Published events',
      value: stats.publishedEvents,
      icon: CalendarDays,
      tone: 'bg-emerald-50 text-emerald-600',
      note: `${stats.pendingEvents} pending moderation`,
    },
    {
      label: 'Pending events',
      value: stats.pendingEvents,
      icon: CalendarDays,
      tone: 'bg-amber-50 text-amber-700',
      note: 'Awaiting moderation',
    },
    {
      label: 'Total bookings',
      value: stats.totalBookings,
      icon: Ticket,
      tone: 'bg-violet-50 text-violet-600',
      note: `${stats.confirmedBookings} confirmed`,
    },
    {
      label: 'Confirmed bookings',
      value: stats.confirmedBookings,
      icon: Ticket,
      tone: 'bg-emerald-50 text-emerald-600',
      note: `${stats.completedPayments} completed payments`,
    },
    {
      label: 'Cancelled bookings',
      value: stats.cancelledBookings,
      icon: Ticket,
      tone: 'bg-rose-50 text-rose-600',
      note: 'Across all events',
    },
    {
      label: 'Payment volume',
      value: money(stats.totalPaymentVolume),
      icon: CreditCard,
      tone: 'bg-navy-50 text-navy-700',
      note: 'Successful payments only',
    },
    {
      label: 'Total refunds',
      value: money(stats.totalRefunds),
      icon: CreditCard,
      tone: 'bg-rose-50 text-rose-600',
      note: 'Refunded amount',
    },
    {
      label: 'Net revenue',
      value: money(stats.netRevenue),
      icon: CreditCard,
      tone: 'bg-emerald-50 text-emerald-600',
      note: 'Payment volume minus refunds',
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">
            Administration
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">
            Platform overview
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Real platform counts, net revenue from successful payments and recent admin activity.
          </p>
        </div>
        <ButtonLink to="/admin/activity" variant="secondary" size="sm">
          <ScrollText className="h-4 w-4" aria-hidden="true" />
          View activity log
        </ButtonLink>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                  {card.label}
                </p>
                <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-extrabold text-navy-950 tabular-nums">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{card.note}</p>
            </div>
          );
        })}
        <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-navy-950 to-violet-800 p-5 text-white shadow-card">
          <p className="text-xs font-bold tracking-wide text-violet-200 uppercase">
            Net revenue rule
          </p>
          <p className="mt-3 text-sm leading-relaxed text-violet-50">
            Revenue only counts successful payments and subtracts refunds. Pending, failed and
            canceled payments are not counted.
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <TrendBarChart
          title="User registration trend"
          description="New accounts per day (last 30 days)"
          data={charts.userRegistrations.map((point) => ({
            label: point.date.slice(5),
            value: point.value,
          }))}
          tone="violet"
        />
        <TrendBarChart
          title="Booking trend"
          description="Bookings created per day (last 30 days)"
          data={charts.bookings.map((point) => ({
            label: point.date.slice(5),
            value: point.value,
          }))}
          tone="navy"
        />
        <TrendBarChart
          title="Revenue trend"
          description="Net revenue per paid day (last 30 days)"
          data={charts.revenue.map((point) => ({
            label: point.date.slice(5),
            value: point.value,
          }))}
          formatValue={money}
          tone="emerald"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <DistributionChart
          title="Event category distribution"
          description="All events grouped by category"
          data={charts.eventCategories.map((row) => ({
            label: categoryLabel(row.category),
            value: row.count,
          }))}
        />
        <DistributionChart
          title="Booking status distribution"
          description="All bookings grouped by current status"
          data={charts.bookingStatuses
            .filter((row) => row.count > 0)
            .map((row) => ({
              label: bookingStatusLabel(row.status),
              value: row.count,
            }))}
          emptyText="No bookings yet."
        />
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-navy-950">Recent platform activity</h2>
          <Link
            to="/admin/activity"
            className="inline-flex items-center gap-1 text-sm font-semibold text-violet-700 hover:text-violet-800"
          >
            Full activity log
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {recentActivity.length === 0 ? (
          <EmptyState
            className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center"
            icon={ScrollText}
            title="No admin activity yet"
            description="Organizer approvals, event moderation, user changes and refunds appear here."
          />
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {recentActivity.map((item) => (
              <li key={item._id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="violet">{activityActionLabel(item.action)}</Badge>
                    <span className="text-xs font-semibold text-slate-500">
                      {item.targetType} · {item.targetId}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {item.admin?.name ?? 'Unknown admin'} · {metadataSummary(item.metadata)}
                  </p>
                </div>
                <span className="text-xs text-slate-500">{formatDateTime(item.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default AdminOverviewPage;
