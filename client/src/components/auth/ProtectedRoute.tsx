import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';

/**
 * Route guard for checkout and account pages. Sends guests to /login with a
 * redirect query so they return to the same page after signing in.
 */
export function ProtectedRoute() {
  const { isAuthenticated, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div className="container-page py-16">
        <LoadingSkeleton count={1} label="Checking your session" />
      </div>
    );
  }

  if (!isAuthenticated) {
    const redirect = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />;
  }

  return <Outlet />;
}

export default ProtectedRoute;
