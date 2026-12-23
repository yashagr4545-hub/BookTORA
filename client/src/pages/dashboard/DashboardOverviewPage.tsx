import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
  Ticket,
  UserRound,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import * as userService from '@/services/user.service';
import { bookingStatusLabel, bookingStatusTone } from '@/utils/booking';
import { formatCurrency, formatEventDate } from '@/utils/format';
import { cn } from '@/utils/cn';

const QUICK_LINKS = [
  {
    to: '/dashboard/bookings',
    label: 'My bookings',
    description: 'View tickets, payments and cancel eligible bookings.',
    icon: Ticket,
  },
  {
    to: '/dashboard/profile',
    label: 'My profile',
    description: 'Update your name, phone number and profile photo.',
    icon: UserRound,
  },
  {
    to: '/dashboard/security',
    label: 'Account security',
    description: 'Change your password and review account safety.',
    icon: ShieldCheck,
  },
  {
    to: '/dashboard/notifications',
    label: 'Notifications',
    description: 'Booking, payment and refund updates.',
    icon: Bell,
  },
];

function OverviewSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading dashboard</span>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="mt-3 h-4 w-80" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28 w-full rounded-2xl" />
        ))}
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-56 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    </div>
  );
}

export function DashboardOverviewPage() {
  const { user } = useAuth();
  const firstName = (user?.name ?? 'there').trim().split(/\s+/)[0] || 'there';

  const query = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: userService.getDashboardStats,
  });

  if (query.isPending) return <OverviewSkeleton />;

  if (query.isError) {
    return (
      <ErrorState
        title="Dashboard could not be loaded"
        message={query.error instanceof Error ? query.error.message : 'Please try again in a moment.'}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const { stats, profileCompletion, recentBookings } = query.data;

  const statCards = [
    {
      label: 'Total bookings',
      value: stats.totalBookings,
      icon: Ticket,
      tone: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Upcoming events',
      value: stats.upcomingEvents,
      icon: CalendarClock,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Completed events',
      value: stats.completedEvents,
      icon: CheckCircle2,
      tone: 'bg-navy-50 text-navy-700',
    },
    {
      label: 'Cancelled bookings',
      value: stats.cancelledBookings,
      icon: CalendarX2,
      tone: 'bg-rose-50 text-rose-600',
    },
  ];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Dashboard</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">
          Welcome back, {firstName}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Here is what is happening with your bookings and account.
        </p>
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
                <span className={cn('inline-flex h-9 w-9 items-center justify-center rounded-xl', card.tone)}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold text-navy-950 tabular-nums">
                {card.value}
              </p>
              {card.label === 'Total bookings' && stats.pendingBookings > 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  {stats.pendingBookings} awaiting payment
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-navy-950">Profile completion</h2>
              <p className="mt-1 text-xs text-slate-500">
                Keep your details current for smoother bookings.
              </p>
            </div>
            <span className="text-2xl font-extrabold text-violet-700 tabular-nums">
              {profileCompletion.percent}%
            </span>
          </div>
          <div
            className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Profile completion"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={profileCompletion.percent}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-navy-900 to-violet-500 transition-all duration-500"
              style={{ width: `${profileCompletion.percent}%` }}
            />
          </div>
          <p className="mt-3 text-xs text-slate-600">
            {profileCompletion.completed} of {profileCompletion.total} profile items complete.
          </p>
          {profileCompletion.missing.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Missing profile items">
              {profileCompletion.missing.map((item) => (
                <li key={item.key}>
                  <Badge tone="warning">{item.label}</Badge>
                </li>
              ))}
            </ul>
          )}
          <ButtonLink to="/dashboard/profile" variant="secondary" size="sm" className="mt-4">
            Edit profile
          </ButtonLink>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h2 className="text-lg font-bold text-navy-950">Quick links</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {QUICK_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="group flex h-full flex-col rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-violet-300 hover:bg-violet-50/60"
                  >
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white text-violet-600 shadow-sm">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="mt-3 flex items-center gap-1 text-sm font-bold text-navy-950">
                      {link.label}
                      <ChevronRight
                        className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-violet-600"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="mt-1 text-xs leading-relaxed text-slate-600">
                      {link.description}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-navy-950">Recent booking activity</h2>
          <ButtonLink to="/dashboard/bookings" variant="ghost" size="sm">
            View all bookings
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
        </div>

        {recentBookings.length === 0 ? (
          <EmptyState
            className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 px-6 py-12 text-center"
            icon={Ticket}
            title="No bookings yet"
            description="When you reserve tickets for an event, your bookings appear here."
            action={<ButtonLink to="/events">Explore events</ButtonLink>}
          />
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {recentBookings.map((booking) => (
              <li key={booking.bookingRef}>
                <Link
                  to={`/dashboard/bookings/${encodeURIComponent(booking.bookingRef)}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-4 transition hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={bookingStatusTone(booking.status)}>
                        {bookingStatusLabel(booking.status)}
                      </Badge>
                      <span className="text-xs font-bold tracking-wide text-slate-500">
                        {booking.bookingRef}
                      </span>
                    </div>
                    <p className="mt-1.5 font-bold text-navy-950">{booking.event.title}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <CalendarDays className="h-3.5 w-3.5 text-violet-600" aria-hidden="true" />
                      {formatEventDate(booking.event.startDate, booking.event.timezone)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-extrabold text-navy-950 tabular-nums">
                      {formatCurrency(booking.totalAmount, booking.currency)}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {booking.ticketCount} {booking.ticketCount === 1 ? 'ticket' : 'tickets'}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {stats.totalBookings === 0 && (
        <div className="rounded-2xl border border-violet-100 bg-violet-50/60 p-5 text-sm text-navy-900">
          <p className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />
            Your dashboard is ready. Browse events and reserve your first ticket to see activity
            here.
          </p>
          <div className="mt-4">
            <ButtonLink to="/events" size="sm">
              Browse events
            </ButtonLink>
          </div>
        </div>
      )}
    </div>
  );
}

export default DashboardOverviewPage;
