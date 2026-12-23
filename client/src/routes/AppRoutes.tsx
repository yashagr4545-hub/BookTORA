import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AdminRoute } from '@/components/auth/AdminRoute';
import { HomePage } from '@/pages/public/HomePage';
import { EventsPage } from '@/pages/public/EventsPage';
import { TicketVerificationPage } from '@/pages/TicketVerificationPage';
import { EventDetailsPage } from '@/pages/public/EventDetailsPage';
import { NotFoundPage } from '@/pages/public/NotFoundPage';
import { LoginPage, RegisterPage } from '@/pages/auth/AuthLayout';

// Public discovery pages and auth pages load in the initial bundle. Checkout,
// the user dashboard and the admin console are split into their own chunks so
// visitors do not download them before they open those routes.
const CheckoutPage = lazy(() => import('@/pages/checkout/CheckoutPage'));
const DashboardLayout = lazy(() => import('@/pages/dashboard/DashboardLayout'));
const DashboardOverviewPage = lazy(() => import('@/pages/dashboard/DashboardOverviewPage'));
const ProfilePage = lazy(() => import('@/pages/dashboard/ProfilePage'));
const SecurityPage = lazy(() => import('@/pages/dashboard/SecurityPage'));
const NotificationsPage = lazy(() => import('@/pages/dashboard/NotificationsPage'));
const MyBookingsPage = lazy(() => import('@/pages/account/MyBookingsPage'));
const BookingDetailsPage = lazy(() => import('@/pages/account/BookingDetailsPage'));
const TicketsPage = lazy(() => import('@/pages/account/TicketsPage'));
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'));
const AdminOverviewPage = lazy(() => import('@/pages/admin/AdminOverviewPage'));
const AdminUsersPage = lazy(() => import('@/pages/admin/AdminUsersPage'));
const AdminUserDetailsPage = lazy(() => import('@/pages/admin/AdminUserDetailsPage'));
const AdminOrganizersPage = lazy(() => import('@/pages/admin/AdminOrganizersPage'));
const AdminOrganizerDetailsPage = lazy(() => import('@/pages/admin/AdminOrganizerDetailsPage'));
const AdminEventsPage = lazy(() => import('@/pages/admin/AdminEventsPage'));
const AdminEventDetailsPage = lazy(() => import('@/pages/admin/AdminEventDetailsPage'));
const AdminBookingsPage = lazy(() => import('@/pages/admin/AdminBookingsPage'));
const AdminBookingDetailsPage = lazy(() => import('@/pages/admin/AdminBookingDetailsPage'));
const AdminPaymentsPage = lazy(() => import('@/pages/admin/AdminPaymentsPage'));
const AdminActivityPage = lazy(() => import('@/pages/admin/AdminActivityPage'));

function PageFallback() {
  return (
    <div
      role="status"
      className="flex min-h-[40vh] items-center justify-center px-4 text-sm font-medium text-slate-500"
    >
      Loading...
    </div>
  );
}

function withBoundary(element: ReactNode) {
  return <Suspense fallback={<PageFallback />}>{element}</Suspense>;
}

/** Scroll to top on route change, or to the hash target on the home page. */
function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    if (hash) {
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0 });
  }, [pathname, hash]);

  return null;
}

export function AppRoutes() {
  return (
    <>
      <ScrollManager />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/events/:slug" element={<EventDetailsPage />} />
          <Route path="/tickets/verify/:ticketCode" element={withBoundary(<TicketVerificationPage />)} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/checkout/:slug" element={withBoundary(<CheckoutPage />)} />

            <Route path="/dashboard" element={withBoundary(<DashboardLayout />)}>
              <Route index element={withBoundary(<DashboardOverviewPage />)} />
              <Route path="profile" element={withBoundary(<ProfilePage />)} />
              <Route path="bookings" element={withBoundary(<MyBookingsPage />)} />
              <Route path="bookings/:bookingRef" element={withBoundary(<BookingDetailsPage />)} />
              <Route path="bookings/:bookingRef/tickets" element={withBoundary(<TicketsPage />)} />
              <Route path="security" element={withBoundary(<SecurityPage />)} />
              <Route path="notifications" element={withBoundary(<NotificationsPage />)} />
            </Route>

            <Route
              path="/account/bookings"
              element={<Navigate to="/dashboard/bookings" replace />}
            />
            <Route
              path="/account/bookings/:bookingRef"
              element={
                <div className="container-page py-8">
                  {withBoundary(<BookingDetailsPage />)}
                </div>
              }
            />
          </Route>

          <Route element={<AdminRoute />}>
            <Route path="/admin" element={withBoundary(<AdminLayout />)}>
              <Route index element={withBoundary(<AdminOverviewPage />)} />
              <Route path="users" element={withBoundary(<AdminUsersPage />)} />
              <Route path="users/:id" element={withBoundary(<AdminUserDetailsPage />)} />
              <Route path="organizers" element={withBoundary(<AdminOrganizersPage />)} />
              <Route
                path="organizers/:id"
                element={withBoundary(<AdminOrganizerDetailsPage />)}
              />
              <Route path="events" element={withBoundary(<AdminEventsPage />)} />
              <Route path="events/:id" element={withBoundary(<AdminEventDetailsPage />)} />
              <Route path="bookings" element={withBoundary(<AdminBookingsPage />)} />
              <Route
                path="bookings/:bookingRef"
                element={withBoundary(<AdminBookingDetailsPage />)}
              />
              <Route path="payments" element={withBoundary(<AdminPaymentsPage />)} />
              <Route path="activity" element={withBoundary(<AdminActivityPage />)} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  );
}

export default AppRoutes;
