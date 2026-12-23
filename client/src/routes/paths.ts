export const paths = {
  home: '/',
  events: '/events',
  eventDetails: (slug: string) => `/events/${encodeURIComponent(slug)}`,
  checkout: (slug: string) => `/checkout/${encodeURIComponent(slug)}`,
  login: '/login',
  register: '/register',
  dashboard: '/dashboard',
  dashboardProfile: '/dashboard/profile',
  dashboardBookings: '/dashboard/bookings',
  dashboardBookingDetails: (bookingRef: string) =>
    `/dashboard/bookings/${encodeURIComponent(bookingRef)}`,
  dashboardBookingTickets: (bookingRef: string) =>
    `/dashboard/bookings/${encodeURIComponent(bookingRef)}/tickets`,
  dashboardSecurity: '/dashboard/security',
  dashboardNotifications: '/dashboard/notifications',
  bookings: '/account/bookings',
  bookingDetails: (bookingRef: string) =>
    `/account/bookings/${encodeURIComponent(bookingRef)}`,
  ticketVerify: (ticketCode: string) =>
    `/tickets/verify/${encodeURIComponent(ticketCode)}`,
  admin: '/admin',
  adminUsers: '/admin/users',
  adminUserDetails: (userId: string) => `/admin/users/${encodeURIComponent(userId)}`,
  adminOrganizers: '/admin/organizers',
  adminOrganizerDetails: (organizerId: string) =>
    `/admin/organizers/${encodeURIComponent(organizerId)}`,
  adminEvents: '/admin/events',
  adminEventDetails: (eventId: string) => `/admin/events/${encodeURIComponent(eventId)}`,
  adminBookings: '/admin/bookings',
  adminBookingDetails: (bookingRef: string) =>
    `/admin/bookings/${encodeURIComponent(bookingRef)}`,
  adminPayments: '/admin/payments',
  adminActivity: '/admin/activity',
} as const;
