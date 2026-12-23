import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';

/**
 * Frontend guard for admin pages. The backend still enforces ADMIN on every
 * /api/admin route; this guard only decides what the UI shows.
 */
export function AdminRoute() {
  const { user, isAuthenticated, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div className="container-page py-16" role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">Checking your session</span>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="mt-4 h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    const redirect = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />;
  }

  if (user.role !== 'ADMIN') {
    return (
      <div className="container-page flex min-h-[70vh] flex-col items-center justify-center py-16 text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-8 w-8" aria-hidden="true" />
        </span>
        <p className="mt-4 text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">
          Admin area
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">Access denied</h1>
        <p className="mt-2 max-w-md text-sm text-slate-600">
          This area is only for administrators. Your account does not have admin access.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/dashboard">Go to my dashboard</ButtonLink>
          <ButtonLink to="/" variant="secondary">
            Back to home
          </ButtonLink>
        </div>
      </div>
    );
  }

  return <Outlet />;
}

export default AdminRoute;
