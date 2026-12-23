import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { Button, ButtonLink } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/utils/cn';

const NAV_LINKS = [
  { label: 'Home', to: '/', end: true },
  { label: 'Events', to: '/events', end: false },
  { label: 'Featured', to: '/#featured', end: false },
  { label: 'Categories', to: '/#categories', end: false },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-full px-3 py-2 text-sm font-semibold transition-colors',
    isActive ? 'bg-violet-50 text-violet-700' : 'text-slate-700 hover:bg-slate-100 hover:text-navy-950'
  );

export function Navbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuth();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="container-page flex h-18 items-center justify-between gap-4">
        <Link
          to="/"
          aria-label="BOOKTORA home"
          className="rounded-xl focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          <Logo />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) =>
            link.to.includes('#') ? (
              <Link
                key={link.label}
                to={link.to}
                className="rounded-full px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-navy-950"
              >
                {link.label}
              </Link>
            ) : (
              <NavLink key={link.label} to={link.to} end={link.end} className={linkClass}>
                {link.label}
              </NavLink>
            )
          )}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {isAuthenticated ? (
            <>
              <span className="max-w-[140px] truncate text-sm font-semibold text-slate-600">
                {user?.name}
              </span>
              <NavLink
                to="/dashboard"
                className={({ isActive }) =>
                  cn(
                    'rounded-full px-4 py-2 text-sm font-semibold transition',
                    isActive ? 'bg-violet-50 text-violet-700' : 'text-navy-950 hover:bg-slate-100'
                  )
                }
              >
                Dashboard
              </NavLink>
              <Button variant="secondary" size="sm" onClick={() => void handleLogout()}>
                Log out
              </Button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-full px-4 py-2 text-sm font-semibold text-navy-950 transition hover:bg-slate-100"
              >
                Log in
              </Link>
              <ButtonLink to="/register" size="sm">
                Sign up
              </ButtonLink>
            </>
          )}
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="h-10 w-10 px-0 lg:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="mobile-navigation"
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </Button>
      </div>

      <div
        id="mobile-navigation"
        className={cn('border-t border-slate-200 bg-white lg:hidden', open ? 'block' : 'hidden')}
      >
        <nav aria-label="Mobile" className="container-page flex flex-col gap-1 py-4">
          {NAV_LINKS.map((link) =>
            link.to.includes('#') ? (
              <Link
                key={link.label}
                to={link.to}
                className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                {link.label}
              </Link>
            ) : (
              <NavLink
                key={link.label}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-xl px-3 py-2.5 text-sm font-semibold',
                    isActive ? 'bg-violet-50 text-violet-700' : 'text-slate-700 hover:bg-slate-100'
                  )
                }
              >
                {link.label}
              </NavLink>
            )
          )}
          <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-4">
            {isAuthenticated ? (
              <>
                <NavLink
                  to="/dashboard"
                  className="flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-navy-950 hover:bg-slate-50"
                >
                  Dashboard
                </NavLink>
                <Button
                  variant="secondary"
                  className="flex-1"
                  size="md"
                  onClick={() => void handleLogout()}
                >
                  Log out
                </Button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-navy-950 hover:bg-slate-50"
                >
                  Log in
                </Link>
                <ButtonLink to="/register" className="flex-1" size="md">
                  Sign up
                </ButtonLink>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}

export default Navbar;
