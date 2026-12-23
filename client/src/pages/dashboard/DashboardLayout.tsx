import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Bell,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  Ticket,
  UserRound,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import { getInitials } from '@/utils/format';
import { cn } from '@/utils/cn';

const DASHBOARD_LINKS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/profile', label: 'My Profile', icon: UserRound, end: false },
  { to: '/dashboard/bookings', label: 'My Bookings', icon: Ticket, end: false },
  { to: '/dashboard/security', label: 'Account Security', icon: ShieldCheck, end: false },
  { to: '/dashboard/notifications', label: 'Notifications', icon: Bell, end: false },
];

export function DashboardLayout() {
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
    <div className="container-page py-6 sm:py-8">
      <div className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-8">
        <aside>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
            <div className="flex items-center gap-3">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt=""
                  className="h-11 w-11 shrink-0 rounded-2xl bg-violet-50 object-cover"
                />
              ) : (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-sm font-extrabold text-violet-700">
                  {getInitials(user?.name ?? 'BOOKTORA')}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-navy-950">{user?.name ?? 'Member'}</p>
                <p className="truncate text-xs text-slate-500">{user?.email ?? ''}</p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              className="mt-4 w-full lg:hidden"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="dashboard-nav"
              aria-label={open ? 'Close dashboard menu' : 'Open dashboard menu'}
            >
              {open ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
              {open ? 'Close menu' : 'Dashboard menu'}
            </Button>
          </div>

          <nav
            id="dashboard-nav"
            aria-label="Dashboard"
            className={cn('mt-4', open ? 'block' : 'hidden lg:block')}
          >
            <ul className="space-y-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-card">
              {DASHBOARD_LINKS.map((item) => {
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
            </ul>
          </nav>
        </aside>

        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

export default DashboardLayout;
