import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  CreditCard,
  LayoutDashboard,
  Menu,
  ScrollText,
  ShieldCheck,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/utils/cn';

const ADMIN_LINKS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users, end: false },
  { to: '/admin/organizers', label: 'Organizers', icon: Building2, end: false },
  { to: '/admin/events', label: 'Events', icon: CalendarDays, end: false },
  { to: '/admin/bookings', label: 'Bookings', icon: Ticket, end: false },
  { to: '/admin/payments', label: 'Payments & Refunds', icon: CreditCard, end: false },
  { to: '/admin/activity', label: 'Activity Log', icon: ScrollText, end: false },
];

export function AdminLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link to="/admin" className="flex items-center gap-2.5 rounded-xl">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-navy-900 to-violet-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-extrabold tracking-tight text-navy-950">
                BOOKTORA
              </span>
              <span className="block text-[10px] font-bold tracking-[0.18em] text-violet-600 uppercase">
                Admin
              </span>
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden max-w-[180px] truncate text-sm font-semibold text-slate-600 sm:block">
              {user?.name ?? 'Administrator'}
            </span>
            <Link
              to="/"
              className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy-950 shadow-sm transition hover:border-navy-300 hover:bg-slate-50 sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Main Website
            </Link>
            <Button
              variant="secondary"
              size="sm"
              className="lg:hidden"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="admin-nav"
              aria-label={open ? 'Close admin menu' : 'Open admin menu'}
            >
              {open ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:px-8">
        <aside className="lg:w-60 lg:shrink-0">
          <nav
            id="admin-nav"
            aria-label="Admin navigation"
            className={cn(
              'rounded-2xl border border-slate-200 bg-white p-2 shadow-card lg:block',
              open ? 'block' : 'hidden'
            )}
          >
            <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
              {ADMIN_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                          isActive
                            ? 'bg-violet-50 text-violet-700'
                            : 'text-slate-700 hover:bg-slate-50 hover:text-navy-950'
                        )
                      }
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {item.label}
                    </NavLink>
                  </li>
                );
              })}
              <li className="border-t border-slate-100 pt-1 sm:col-span-2 lg:col-span-1">
                <Link
                  to="/"
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-navy-950"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back to Main Website
                </Link>
              </li>
            </ul>
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default AdminLayout;
