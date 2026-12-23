import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setAuthSession } from '@/lib/authToken';
import { ApiError } from '@/services/api';
import * as adminService from '@/services/admin.service';
import * as paymentService from '@/services/payment.service';
import { getHealth } from '@/services/health.service';
import type { AuthUser } from '@/types/auth';
import type {
  AdminActivity,
  AdminBookingDetail,
  AdminEventDetail,
  AdminEventSummary,
  AdminOrganizer,
  AdminPayment,
  AdminStatsResult,
  AdminUser,
} from '@/types/admin';
import { renderApp, getLocation } from '@/test/utils';

vi.mock('@/services/admin.service');
vi.mock('@/services/payment.service');

const getAdminStats = vi.mocked(adminService.getAdminStats);
const listAdminUsers = vi.mocked(adminService.listAdminUsers);
const getAdminUser = vi.mocked(adminService.getAdminUser);
const updateAdminUser = vi.mocked(adminService.updateAdminUser);
const listAdminOrganizers = vi.mocked(adminService.listAdminOrganizers);
const getAdminOrganizer = vi.mocked(adminService.getAdminOrganizer);
const approveOrganizer = vi.mocked(adminService.approveOrganizer);
const rejectOrganizer = vi.mocked(adminService.rejectOrganizer);
const suspendOrganizer = vi.mocked(adminService.suspendOrganizer);
const restoreOrganizer = vi.mocked(adminService.restoreOrganizer);
const listAdminEvents = vi.mocked(adminService.listAdminEvents);
const getAdminEvent = vi.mocked(adminService.getAdminEvent);
const approveEvent = vi.mocked(adminService.approveEvent);
const rejectEvent = vi.mocked(adminService.rejectEvent);
const unpublishEvent = vi.mocked(adminService.unpublishEvent);
const deleteAdminEvent = vi.mocked(adminService.deleteAdminEvent);
const featureEvent = vi.mocked(adminService.featureEvent);
const listAdminBookings = vi.mocked(adminService.listAdminBookings);
const getAdminBooking = vi.mocked(adminService.getAdminBooking);
const listAdminPayments = vi.mocked(adminService.listAdminPayments);
const listAdminActivity = vi.mocked(adminService.listAdminActivity);
const refundPayment = vi.mocked(paymentService.refundPayment);

const adminUser: AuthUser = {
  _id: '64b000000000000000000001',
  name: 'Admin One',
  email: 'admin@booktora.test',
  role: 'ADMIN',
  phone: null,
  avatarUrl: null,
  isEmailVerified: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  lastLoginAt: '2026-12-20T09:30:00.000Z',
};

const memberUser: AuthUser = {
  ...adminUser,
  _id: '64b000000000000000000002',
  name: 'Maya User',
  email: 'maya@booktora.test',
  role: 'USER',
  isEmailVerified: false,
};

function makeAdminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    _id: '64b000000000000000000010',
    name: 'Ravi Kumar',
    email: 'ravi@booktora.test',
    role: 'USER',
    phone: '+919876543210',
    avatarUrl: null,
    isEmailVerified: true,
    isActive: true,
    lastLoginAt: '2026-12-19T09:30:00.000Z',
    createdAt: '2026-02-01T10:00:00.000Z',
    updatedAt: '2026-02-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeActivity(overrides: Partial<AdminActivity> = {}): AdminActivity {
  return {
    _id: '64b0000000000000000000a1',
    admin: { _id: adminUser._id, name: 'Admin One', email: 'admin@booktora.test' },
    action: 'EVENT_APPROVED',
    targetType: 'EVENT',
    targetId: '64b0000000000000000000e1',
    metadata: { title: 'Alpha Rock Festival' },
    createdAt: '2026-12-21T10:00:00.000Z',
    ...overrides,
  };
}

function makeStats(overrides: Partial<AdminStatsResult['stats']> = {}): AdminStatsResult {
  return {
    stats: {
      totalUsers: 42,
      totalOrganizers: 7,
      pendingOrganizers: 2,
      publishedEvents: 11,
      pendingEvents: 3,
      totalBookings: 25,
      confirmedBookings: 18,
      cancelledBookings: 4,
      totalPaymentVolume: 5000000,
      totalRefunds: 500000,
      netRevenue: 4500000,
      completedPayments: 20,
      ...overrides,
    },
    charts: {
      userRegistrations: [{ date: '2026-12-20', value: 3 }],
      bookings: [{ date: '2026-12-20', value: 5 }],
      revenue: [{ date: '2026-12-20', value: 120000 }],
      eventCategories: [{ category: 'MUSIC', count: 4 }],
      bookingStatuses: [
        { status: 'CONFIRMED', count: 18 },
        { status: 'CANCELLED', count: 4 },
      ],
    },
    recentActivity: [makeActivity()],
    range: { from: '2026-11-22T00:00:00.000Z', to: '2026-12-21T23:59:59.000Z', days: 30 },
    currency: 'INR',
  };
}

function makeOrganizer(overrides: Partial<AdminOrganizer> = {}): AdminOrganizer {
  return {
    _id: '64b0000000000000000000f1',
    userId: '64b000000000000000000010',
    organizationName: 'Soundwave Live',
    slug: 'soundwave-live',
    bio: 'We run music events.',
    logoUrl: null,
    website: 'https://soundwave.example.com',
    contactEmail: 'hello@soundwave.test',
    contactPhone: '+919876543210',
    status: 'PENDING',
    rejectionReason: null,
    commissionRate: 10,
    approvedBy: null,
    approvedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    user: {
      _id: '64b000000000000000000010',
      name: 'Ravi Kumar',
      email: 'ravi@booktora.test',
      role: 'USER',
      isActive: true,
    },
    eventCount: 2,
    ...overrides,
  };
}

function makeEventSummary(overrides: Partial<AdminEventSummary> = {}): AdminEventSummary {
  return {
    _id: '64b0000000000000000000e1',
    title: 'Alpha Rock Festival',
    slug: 'alpha-rock-festival',
    status: 'PENDING_REVIEW',
    category: 'MUSIC',
    coverImageUrl: 'https://cdn.example.com/cover.jpg',
    venue: { name: 'Test Arena', city: 'Mumbai', state: 'MH', country: 'India' },
    startDate: '2027-01-10T12:00:00.000Z',
    endDate: '2027-01-10T16:00:00.000Z',
    timezone: 'Asia/Kolkata',
    organizer: {
      _id: '64b0000000000000000000f1',
      organizationName: 'Soundwave Live',
      slug: 'soundwave-live',
      contactEmail: 'hello@soundwave.test',
    },
    isFeatured: false,
    totalSold: 10,
    capacity: 100,
    minPrice: 50000,
    maxPrice: 150000,
    currency: 'INR',
    bookingStats: {
      totalBookings: 4,
      confirmedBookings: 3,
      cancelledBookings: 1,
      pendingBookings: 0,
    },
    publishedAt: null,
    rejectionReason: null,
    createdAt: '2026-12-05T10:00:00.000Z',
    ...overrides,
  };
}

function makeEventDetail(overrides: Partial<AdminEventDetail> = {}): AdminEventDetail {
  const summary = makeEventSummary(overrides);
  return {
    ...summary,
    description: 'Two stages, ten bands and a full day of rock.',
    tags: ['rock', 'festival'],
    galleryImageUrls: [],
    isOnline: false,
    onlineUrl: null,
    cancelledAt: null,
    cancellationReason: null,
    ratingAverage: 4.5,
    ratingCount: 12,
    ticketTypes: [
      {
        _id: '64b0000000000000000000t1',
        name: 'General',
        description: null,
        price: 50000,
        currency: 'INR',
        quantityTotal: 100,
        quantitySold: 10,
        available: 90,
        maxPerBooking: 5,
        salesStartAt: '2026-12-01T00:00:00.000Z',
        salesEndAt: '2027-01-09T00:00:00.000Z',
        isActive: true,
      },
    ],
    updatedAt: '2026-12-05T10:00:00.000Z',
    ...overrides,
  };
}

function makeEventStats(overrides: Partial<Awaited<ReturnType<typeof adminService.getAdminEvent>>['stats']> = {}) {
  return {
    bookingsByStatus: [{ status: 'CONFIRMED', count: 3 }],
    totalBookings: 4,
    confirmedBookings: 3,
    cancelledBookings: 1,
    pendingBookings: 0,
    ticketsSold: 10,
    paymentVolume: 500000,
    refunds: 0,
    netRevenue: 500000,
    currency: 'INR',
    ...overrides,
  };
}

function makePayment(overrides: Partial<AdminPayment> = {}): AdminPayment {
  return {
    _id: '64b0000000000000000000p1',
    bookingId: '64b0000000000000000000b1',
    amount: 200000,
    currency: 'INR',
    provider: 'STRIPE',
    status: 'SUCCEEDED',
    providerPaymentIntentId: 'pi_test_123',
    providerChargeId: 'ch_test_123',
    paymentMethod: 'card',
    amountRefunded: 0,
    refundRequired: false,
    failureReason: null,
    refundInProgress: false,
    refunds: [],
    paidAt: '2026-12-15T10:05:00.000Z',
    receiptUrl: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:05:00.000Z',
    booking: {
      _id: '64b0000000000000000000b1',
      bookingRef: 'BT-ABC123',
      status: 'CONFIRMED',
      eventTitle: 'Alpha Rock Festival',
      totalAmount: 200000,
    },
    user: { _id: '64b000000000000000000010', name: 'Ravi Kumar', email: 'ravi@booktora.test' },
    ...overrides,
  };
}

function makeBookingDetail(overrides: Partial<AdminBookingDetail> = {}): AdminBookingDetail {
  const payment = makePayment();
  return {
    _id: '64b0000000000000000000b1',
    bookingRef: 'BT-ABC123',
    status: 'CONFIRMED',
    event: {
      title: 'Alpha Rock Festival',
      slug: 'alpha-rock-festival',
      coverImageUrl: null,
      startDate: '2027-01-10T12:00:00.000Z',
      endDate: '2027-01-10T16:00:00.000Z',
      venue: { name: 'Test Arena', city: 'Mumbai' },
      timezone: 'Asia/Kolkata',
    },
    items: [
      { ticketTypeId: '64b0000000000000000000t1', name: 'General', unitPrice: 100000, quantity: 2, subtotal: 200000 },
    ],
    attendees: [
      { name: 'Ravi Kumar', email: 'ravi@booktora.test', ticketCode: 'TKT-1111' },
      { name: 'Neha Rao', email: 'neha@booktora.test', ticketCode: 'TKT-2222' },
    ],
    subtotalAmount: 200000,
    discountAmount: 0,
    platformFeeAmount: 0,
    totalAmount: 200000,
    currency: 'INR',
    couponCode: null,
    expiresAt: null,
    confirmedAt: '2026-12-15T10:05:00.000Z',
    cancelledAt: null,
    cancellationReason: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:05:00.000Z',
    payment: {
      _id: payment._id,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      paymentMethod: payment.paymentMethod,
      paidAt: payment.paidAt,
      failureReason: null,
      refundRequired: false,
    },
    userId: '64b000000000000000000010',
    user: makeAdminUser(),
    organizer: {
      _id: '64b0000000000000000000f1',
      organizationName: 'Soundwave Live',
      slug: 'soundwave-live',
      contactEmail: 'hello@soundwave.test',
      contactPhone: '+919876543210',
      status: 'APPROVED',
    },
    payments: [payment],
    ...overrides,
  };
}

function signIn(user: AuthUser) {
  setAuthSession({ user, accessToken: 'test-access-token' });
}

const meta = (page = 1, total = 1) => ({ page, limit: 20, total, totalPages: total > 0 ? 1 : 0 });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getHealth).mockResolvedValue({ status: 'ok', db: 'connected' });
  signIn(adminUser);
  getAdminStats.mockResolvedValue(makeStats());
  listAdminUsers.mockResolvedValue({ users: [makeAdminUser()], meta: meta() });
  getAdminUser.mockResolvedValue({
    user: makeAdminUser(),
    organizer: null,
    bookingCount: 1,
    bookings: [],
  });
  updateAdminUser.mockResolvedValue(makeAdminUser());
  listAdminOrganizers.mockResolvedValue({ organizers: [makeOrganizer()], meta: meta() });
  getAdminOrganizer.mockResolvedValue({
    organizer: makeOrganizer(),
    events: [makeEventSummary()],
  });
  approveOrganizer.mockResolvedValue(makeOrganizer({ status: 'APPROVED' }));
  rejectOrganizer.mockResolvedValue(makeOrganizer({ status: 'REJECTED', rejectionReason: 'Fix details' }));
  suspendOrganizer.mockResolvedValue(makeOrganizer({ status: 'SUSPENDED' }));
  restoreOrganizer.mockResolvedValue(makeOrganizer({ status: 'APPROVED' }));
  listAdminEvents.mockResolvedValue({ events: [makeEventSummary()], meta: meta() });
  getAdminEvent.mockResolvedValue({ event: makeEventDetail(), stats: makeEventStats() });
  approveEvent.mockResolvedValue(makeEventDetail({ status: 'PUBLISHED' }));
  rejectEvent.mockResolvedValue(makeEventDetail({ status: 'REJECTED' }));
  unpublishEvent.mockResolvedValue(makeEventDetail({ status: 'DRAFT' }));
  deleteAdminEvent.mockResolvedValue(undefined);
  featureEvent.mockResolvedValue(makeEventDetail({ status: 'PUBLISHED', isFeatured: true }));
  listAdminBookings.mockResolvedValue({
    bookings: [
      {
        _id: '64b0000000000000000000b1',
        bookingRef: 'BT-ABC123',
        status: 'CONFIRMED',
        event: makeBookingDetail().event,
        ticketCount: 2,
        totalAmount: 200000,
        currency: 'INR',
        createdAt: '2026-12-15T10:00:00.000Z',
        user: { _id: '64b000000000000000000010', name: 'Ravi Kumar', email: 'ravi@booktora.test' },
        payment: {
          _id: '64b0000000000000000000p1',
          status: 'SUCCEEDED',
          amount: 200000,
          currency: 'INR',
          amountRefunded: 0,
          refundRequired: false,
          refundInProgress: false,
          paymentMethod: 'card',
          paidAt: '2026-12-15T10:05:00.000Z',
        },
      },
    ],
    meta: meta(),
  });
  getAdminBooking.mockResolvedValue(makeBookingDetail());
  listAdminPayments.mockResolvedValue({ payments: [makePayment()], meta: meta() });
  listAdminActivity.mockResolvedValue({ activity: [makeActivity()], meta: meta() });
  refundPayment.mockResolvedValue(makePayment({ status: 'REFUNDED', amountRefunded: 200000 }));
});

describe('Admin route access', () => {
  it('redirects guests to login with a redirect back to the admin page', async () => {
    setAuthSession({ user: null, accessToken: null });
    renderApp('/admin');

    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
    expect(getLocation()).toBe('/login?redirect=%2Fadmin');
    expect(getAdminStats).not.toHaveBeenCalled();
  });

  it('shows access denied for signed-in non-admin users', async () => {
    signIn(memberUser);
    renderApp('/admin/users');

    expect(await screen.findByRole('heading', { level: 1, name: 'Access denied' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Admin navigation' })).not.toBeInTheDocument();
    expect(getAdminStats).not.toHaveBeenCalled();
    expect(listAdminUsers).not.toHaveBeenCalled();
  });

  it('renders the standalone admin layout with navigation for admins', async () => {
    renderApp('/admin');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Platform overview' })
    ).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Admin navigation' });
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/admin');
    expect(within(nav).getByRole('link', { name: 'Users' })).toHaveAttribute('href', '/admin/users');
    expect(within(nav).getByRole('link', { name: 'Organizers' })).toHaveAttribute(
      'href',
      '/admin/organizers'
    );
    expect(within(nav).getByRole('link', { name: 'Events' })).toHaveAttribute('href', '/admin/events');
    expect(within(nav).getByRole('link', { name: 'Bookings' })).toHaveAttribute(
      'href',
      '/admin/bookings'
    );
    expect(within(nav).getByRole('link', { name: 'Payments & Refunds' })).toHaveAttribute(
      'href',
      '/admin/payments'
    );
    expect(within(nav).getByRole('link', { name: 'Activity Log' })).toHaveAttribute(
      'href',
      '/admin/activity'
    );
    const mainLinks = within(nav).getAllByRole('link', { name: 'Back to Main Website' });
    expect(mainLinks[0]).toHaveAttribute('href', '/');
  });
});

describe('Admin overview', () => {
  it('shows real stats, net revenue, charts and recent activity', async () => {
    renderApp('/admin');

    expect(await screen.findByRole('heading', { level: 1, name: 'Platform overview' })).toBeInTheDocument();

    const usersCard = screen.getByText('Total users').parentElement?.parentElement as HTMLElement;
    expect(within(usersCard).getByText('42')).toBeInTheDocument();
    const pendingCard = screen.getByText('Pending applications').parentElement
      ?.parentElement as HTMLElement;
    expect(within(pendingCard).getByText('2')).toBeInTheDocument();
    const revenueCard = screen.getByText('Net revenue').parentElement?.parentElement as HTMLElement;
    expect(
      within(revenueCard).getAllByText((text) => text.replace(/\s/g, '').includes('45,000')).length
    ).toBeGreaterThan(0);

    expect(screen.getByText('User registration trend')).toBeInTheDocument();
    expect(screen.getByText('Booking trend')).toBeInTheDocument();
    expect(screen.getByText('Revenue trend')).toBeInTheDocument();
    expect(screen.getByText('Event category distribution')).toBeInTheDocument();
    expect(screen.getByText('Booking status distribution')).toBeInTheDocument();

    expect(screen.getAllByText('Event approved').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Admin One/).length).toBeGreaterThan(0);
  });

  it('shows the loading state while stats load', () => {
    getAdminStats.mockReturnValueOnce(new Promise(() => {}));
    renderApp('/admin');

    expect(screen.getByText('Loading admin dashboard')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('shows an empty recent activity state on the overview', async () => {
    getAdminStats.mockResolvedValueOnce({ ...makeStats(), recentActivity: [] });
    renderApp('/admin');
    expect(await screen.findByText('No admin activity yet')).toBeInTheDocument();
  });

  it('shows an overview error state and retries', async () => {
    const user = userEvent.setup();
    getAdminStats.mockRejectedValueOnce(new ApiError('Stats are unavailable', 500));
    renderApp('/admin');

    expect(await screen.findByText('Admin dashboard could not be loaded')).toBeInTheDocument();
    expect(screen.getByText('Stats are unavailable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Platform overview' })
    ).toBeInTheDocument();
  });
});

describe('Admin user management', () => {
  it('lists users, filters by status and shows an empty filter result', async () => {
    const user = userEvent.setup();
    renderApp('/admin/users');

    expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument();
    expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
    expect(screen.getByText('ravi@booktora.test')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View user Ravi Kumar' })).toHaveAttribute(
      'href',
      '/admin/users/64b000000000000000000010'
    );

    await user.selectOptions(screen.getByLabelText('Filter by account status'), 'suspended');
    await waitFor(() => {
      expect(listAdminUsers).toHaveBeenCalledWith(expect.objectContaining({ isActive: false }));
    });

    listAdminUsers.mockResolvedValueOnce({ users: [], meta: meta(1, 0) });
    await user.selectOptions(screen.getByLabelText('Filter by role'), 'ADMIN');
    expect(await screen.findByText('No matching users')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByLabelText('Filter by role')).toHaveValue('');
  });

  it('shows the users loading, empty and error states', async () => {
    const user = userEvent.setup();
    listAdminUsers.mockReturnValueOnce(new Promise(() => {}));
    renderApp('/admin/users');
    expect(screen.getByText('Loading users')).toBeInTheDocument();

    listAdminUsers.mockResolvedValueOnce({ users: [], meta: meta(1, 0) });
    renderApp('/admin/users');
    expect(await screen.findByText('No users yet')).toBeInTheDocument();

    listAdminUsers.mockRejectedValueOnce(new ApiError('Users are unavailable', 500));
    renderApp('/admin/users');
    expect(await screen.findByText('Users could not be loaded')).toBeInTheDocument();
    listAdminUsers.mockResolvedValue({ users: [makeAdminUser()], meta: meta() });
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
  });

  it('shows user details, changes role, suspends the account and protects the current admin', async () => {
    const user = userEvent.setup();
    renderApp('/admin/users/64b000000000000000000010');

    expect(await screen.findByRole('heading', { level: 1, name: 'Ravi Kumar' })).toBeInTheDocument();
    expect(screen.getAllByText('ravi@booktora.test').length).toBeGreaterThan(0);

    await user.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
    await user.click(screen.getByRole('button', { name: 'Update role' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Change role' }));
    await waitFor(() => {
      expect(updateAdminUser).toHaveBeenCalledWith('64b000000000000000000010', { role: 'ADMIN' });
    });

    await user.click(screen.getByRole('button', { name: 'Suspend account' }));
    const suspendDialog = await screen.findByRole('dialog');
    await user.click(within(suspendDialog).getByRole('button', { name: 'Suspend account' }));
    await waitFor(() => {
      expect(updateAdminUser).toHaveBeenCalledWith('64b000000000000000000010', { isActive: false });
    });
    expect(await screen.findByText('User updated.')).toBeInTheDocument();
  });

  it('disables role and status controls on the current admin account', async () => {
    getAdminUser.mockResolvedValue({
      user: makeAdminUser({ _id: adminUser._id, name: 'Admin One' }),
      organizer: null,
      bookingCount: 0,
      bookings: [],
    });
    renderApp(`/admin/users/${adminUser._id}`);

    expect(
      await screen.findByText(/cannot change your own role or account status/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update role' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Suspend account' })).toBeDisabled();
  });

  it('shows the last-admin server error when an update is rejected', async () => {
    const user = userEvent.setup();
    updateAdminUser.mockRejectedValueOnce(new ApiError('At least one active administrator is required', 409));
    renderApp('/admin/users/64b000000000000000000010');
    await screen.findByRole('heading', { level: 1, name: 'Ravi Kumar' });

    await user.click(screen.getByRole('button', { name: 'Suspend account' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'At least one active administrator is required'
    );
  });
});

describe('Admin organizer management', () => {
  it('lists organizers, filters by status and opens details', async () => {
    const user = userEvent.setup();
    renderApp('/admin/organizers');

    expect(await screen.findByRole('heading', { level: 1, name: 'Organizers' })).toBeInTheDocument();
    expect(await screen.findByText('Soundwave Live')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review organizer Soundwave Live' })).toHaveAttribute(
      'href',
      '/admin/organizers/64b0000000000000000000f1'
    );

    await user.click(screen.getByRole('button', { name: 'Approved' }));
    await waitFor(() => {
      expect(listAdminOrganizers).toHaveBeenCalledWith(expect.objectContaining({ status: 'APPROVED' }));
    });
  });

  it('shows organizer loading, empty and error states', async () => {
    const user = userEvent.setup();
    listAdminOrganizers.mockReturnValueOnce(new Promise(() => {}));
    renderApp('/admin/organizers');
    expect(screen.getByText('Loading organizers')).toBeInTheDocument();

    listAdminOrganizers.mockResolvedValueOnce({ organizers: [], meta: meta(1, 0) });
    renderApp('/admin/organizers');
    expect(await screen.findByText('No organizer applications yet')).toBeInTheDocument();

    listAdminOrganizers.mockRejectedValueOnce(new ApiError('Organizers unavailable', 500));
    renderApp('/admin/organizers');
    expect(await screen.findByText('Organizers could not be loaded')).toBeInTheDocument();
    listAdminOrganizers.mockResolvedValue({ organizers: [makeOrganizer()], meta: meta() });
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Soundwave Live')).toBeInTheDocument();
  });

  it('approves a pending organizer after confirmation', async () => {
    const user = userEvent.setup();
    renderApp('/admin/organizers/64b0000000000000000000f1');

    expect(await screen.findByRole('heading', { level: 1, name: 'Soundwave Live' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve organizer' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Approve organizer' }));

    await waitFor(() => {
      expect(approveOrganizer).toHaveBeenCalledWith('64b0000000000000000000f1');
    });
    expect(await screen.findByText('Organizer approved.')).toBeInTheDocument();
  });

  it('validates the rejection reason and rejects a pending organizer', async () => {
    const user = userEvent.setup();
    renderApp('/admin/organizers/64b0000000000000000000f1');
    await screen.findByRole('heading', { level: 1, name: 'Soundwave Live' });

    await user.click(screen.getByRole('button', { name: 'Reject application' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Rejection reason'), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Reject application' }));
    expect(within(dialog).getByText('Enter a reason with at least 3 characters.')).toBeInTheDocument();
    expect(rejectOrganizer).not.toHaveBeenCalled();

    await user.clear(within(dialog).getByLabelText('Rejection reason'));
    await user.type(within(dialog).getByLabelText('Rejection reason'), '  Fix contact details  ');
    await user.click(within(dialog).getByRole('button', { name: 'Reject application' }));
    await waitFor(() => {
      expect(rejectOrganizer).toHaveBeenCalledWith(
        '64b0000000000000000000f1',
        'Fix contact details'
      );
    });
    expect(await screen.findByText('Organizer application rejected.')).toBeInTheDocument();
  });

  it('suspends an approved organizer with a reason', async () => {
    const user = userEvent.setup();
    getAdminOrganizer.mockResolvedValue({
      organizer: makeOrganizer({ status: 'APPROVED' }),
      events: [],
    });
    renderApp('/admin/organizers/64b0000000000000000000f1');
    await screen.findByRole('heading', { level: 1, name: 'Soundwave Live' });

    await user.click(screen.getByRole('button', { name: 'Suspend organizer' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Suspension reason'), 'Too many complaints');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend organizer' }));
    await waitFor(() => {
      expect(suspendOrganizer).toHaveBeenCalledWith(
        '64b0000000000000000000f1',
        'Too many complaints'
      );
    });
    expect(await screen.findByText('Organizer suspended.')).toBeInTheDocument();
  });

  it('restores a suspended organizer after confirmation', async () => {
    const user = userEvent.setup();
    getAdminOrganizer.mockResolvedValue({
      organizer: makeOrganizer({ status: 'SUSPENDED' }),
      events: [],
    });
    renderApp('/admin/organizers/64b0000000000000000000f1');
    await screen.findByRole('heading', { level: 1, name: 'Soundwave Live' });

    await user.click(screen.getByRole('button', { name: 'Restore organizer' }));
    const restoreDialog = await screen.findByRole('dialog');
    await user.click(within(restoreDialog).getByRole('button', { name: 'Restore organizer' }));
    await waitFor(() => {
      expect(restoreOrganizer).toHaveBeenCalledWith('64b0000000000000000000f1');
    });
    expect(await screen.findByText('Organizer restored.')).toBeInTheDocument();
  });
});

describe('Admin event moderation', () => {
  it('lists events and filters by status', async () => {
    const user = userEvent.setup();
    renderApp('/admin/events');

    expect(await screen.findByRole('heading', { level: 1, name: 'Events' })).toBeInTheDocument();
    expect(await screen.findByText('Alpha Rock Festival')).toBeInTheDocument();
    expect(screen.getByText('Soundwave Live')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View event Alpha Rock Festival' })).toHaveAttribute(
      'href',
      '/admin/events/64b0000000000000000000e1'
    );

    listAdminEvents.mockResolvedValueOnce({ events: [], meta: meta(1, 0) });
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'PENDING_REVIEW');
    await waitFor(() => {
      expect(listAdminEvents).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'PENDING_REVIEW' })
      );
    });
    expect(await screen.findByText('No matching events')).toBeInTheDocument();
  });

  it('shows event loading, empty and error states', async () => {
    const user = userEvent.setup();
    listAdminEvents.mockReturnValueOnce(new Promise(() => {}));
    renderApp('/admin/events');
    expect(screen.getByText('Loading events')).toBeInTheDocument();

    listAdminEvents.mockResolvedValueOnce({ events: [], meta: meta(1, 0) });
    renderApp('/admin/events');
    expect(await screen.findByText('No events yet')).toBeInTheDocument();

    listAdminEvents.mockRejectedValueOnce(new ApiError('Events unavailable', 500));
    renderApp('/admin/events');
    expect(await screen.findByText('Events could not be loaded')).toBeInTheDocument();
    listAdminEvents.mockResolvedValue({ events: [makeEventSummary()], meta: meta() });
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Alpha Rock Festival')).toBeInTheDocument();
  });

  it('approves and rejects a pending event with reason validation', async () => {
    const user = userEvent.setup();
    renderApp('/admin/events/64b0000000000000000000e1');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Alpha Rock Festival' })
    ).toBeInTheDocument();
    expect(screen.getByText('Booking statistics')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Approve and publish' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    await waitFor(() => {
      expect(approveEvent).toHaveBeenCalledWith('64b0000000000000000000e1');
    });
    expect(await screen.findByText('Event approved and published.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reject event' }));
    const rejectDialog = await screen.findByRole('dialog');
    await user.click(within(rejectDialog).getByRole('button', { name: 'Reject event' }));
    expect(
      within(rejectDialog).getByText('Enter a reason with at least 3 characters.')
    ).toBeInTheDocument();
    expect(rejectEvent).not.toHaveBeenCalled();

    await user.type(within(rejectDialog).getByLabelText('Rejection reason'), 'Fix the venue');
    await user.click(within(rejectDialog).getByRole('button', { name: 'Reject event' }));
    await waitFor(() => {
      expect(rejectEvent).toHaveBeenCalledWith('64b0000000000000000000e1', 'Fix the venue');
    });
    expect(await screen.findByText('Event rejected.')).toBeInTheDocument();
  });

  it('features and unpublishes a published event', async () => {
    const user = userEvent.setup();
    getAdminEvent.mockResolvedValue({
      event: makeEventDetail({ status: 'PUBLISHED', publishedAt: '2026-12-06T10:00:00.000Z' }),
      stats: makeEventStats(),
    });
    renderApp('/admin/events/64b0000000000000000000e1');
    await screen.findByRole('heading', { level: 1, name: 'Alpha Rock Festival' });

    await user.click(screen.getByRole('button', { name: 'Mark as featured' }));
    await waitFor(() => {
      expect(featureEvent).toHaveBeenCalledWith('64b0000000000000000000e1', true);
    });
    expect(await screen.findByText('Event marked as featured.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Unpublish event' }));
    const unpublishDialog = await screen.findByRole('dialog');
    await user.click(within(unpublishDialog).getByRole('button', { name: 'Unpublish event' }));
    await waitFor(() => {
      expect(unpublishEvent).toHaveBeenCalledWith('64b0000000000000000000e1', undefined);
    });
    expect(await screen.findByText('Event unpublished.')).toBeInTheDocument();
  });

  it('deletes an empty draft event and returns to the events list', async () => {
    const user = userEvent.setup();
    getAdminEvent.mockResolvedValue({
      event: makeEventDetail({ status: 'DRAFT' }),
      stats: makeEventStats({
        totalBookings: 0,
        confirmedBookings: 0,
        cancelledBookings: 0,
        ticketsSold: 0,
      }),
    });
    renderApp('/admin/events/64b0000000000000000000e1');
    await screen.findByRole('heading', { level: 1, name: 'Alpha Rock Festival' });

    await user.click(screen.getByRole('button', { name: 'Delete event' }));
    const deleteDialog = await screen.findByRole('dialog');
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete event' }));
    await waitFor(() => {
      expect(deleteAdminEvent).toHaveBeenCalledWith('64b0000000000000000000e1');
    });
    await waitFor(() => {
      expect(getLocation()).toBe('/admin/events');
    });
  });

  it('hides delete for events that have bookings', async () => {
    getAdminEvent.mockResolvedValue({
      event: makeEventDetail({ status: 'DRAFT' }),
      stats: makeEventStats({ totalBookings: 2 }),
    });
    renderApp('/admin/events/64b0000000000000000000e1');
    await screen.findByRole('heading', { level: 1, name: 'Alpha Rock Festival' });

    expect(screen.queryByRole('button', { name: 'Delete event' })).not.toBeInTheDocument();
    expect(screen.getByText(/has booking records and cannot be deleted/i)).toBeInTheDocument();
  });
});

describe('Admin booking and payment oversight', () => {
  it('lists bookings, filters and shows empty and error states', async () => {
    const user = userEvent.setup();
    renderApp('/admin/bookings');

    expect(await screen.findByRole('heading', { level: 1, name: 'Bookings' })).toBeInTheDocument();
    expect(await screen.findByText('BT-ABC123')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View booking BT-ABC123' })).toHaveAttribute(
      'href',
      '/admin/bookings/BT-ABC123'
    );

    listAdminBookings.mockResolvedValueOnce({ bookings: [], meta: meta(1, 0) });
    await user.selectOptions(screen.getByLabelText('Filter by booking status'), 'CANCELLED');
    await waitFor(() => {
      expect(listAdminBookings).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'CANCELLED' })
      );
    });
    expect(await screen.findByText('No matching bookings')).toBeInTheDocument();

    listAdminBookings.mockRejectedValueOnce(new ApiError('Bookings unavailable', 500));
    renderApp('/admin/bookings');
    expect(await screen.findByText('Bookings could not be loaded')).toBeInTheDocument();
    listAdminBookings.mockResolvedValueOnce({
      bookings: [],
      meta: meta(1, 0),
    });
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('No bookings yet')).toBeInTheDocument();
  });

  it('shows booking details with tickets, amounts, user, organizer and payment records', async () => {
    renderApp('/admin/bookings/BT-ABC123');

    expect(await screen.findByRole('heading', { level: 1, name: 'BT-ABC123' })).toBeInTheDocument();
    expect(screen.getByText('Alpha Rock Festival')).toBeInTheDocument();
    expect(screen.getByText('General')).toBeInTheDocument();
    expect(screen.getByText('Ticket codes')).toBeInTheDocument();
    expect(screen.getByText('TKT-1111')).toBeInTheDocument();
    expect(screen.getByText('TKT-2222')).toBeInTheDocument();
    expect(screen.getAllByText('Ravi Kumar').length).toBeGreaterThan(0);
    expect(screen.getByText('Soundwave Live')).toBeInTheDocument();
    expect(screen.getByText('Payments and refunds')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All bookings' })).toHaveAttribute(
      'href',
      '/admin/bookings'
    );
  });

  it('shows booking details loading, not found and error states', async () => {
    const user = userEvent.setup();
    getAdminBooking.mockReturnValueOnce(new Promise(() => {}));
    renderApp('/admin/bookings/BT-ABC123');
    expect(screen.getByText('Loading booking')).toBeInTheDocument();

    getAdminBooking.mockRejectedValueOnce(new ApiError('Booking not found', 404));
    renderApp('/admin/bookings/BT-MISSING');
    expect(await screen.findByRole('heading', { level: 1, name: 'Booking not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All bookings' })).toHaveAttribute(
      'href',
      '/admin/bookings'
    );

    getAdminBooking.mockRejectedValueOnce(new ApiError('Booking failed to load', 500));
    renderApp('/admin/bookings/BT-ABC123');
    expect(await screen.findByText('Booking could not be loaded')).toBeInTheDocument();
    getAdminBooking.mockResolvedValue(makeBookingDetail());
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { level: 1, name: 'BT-ABC123' })).toBeInTheDocument();
  });

  it('processes a refund through the existing refund service and shows refund history', async () => {
    const user = userEvent.setup();
    renderApp('/admin/bookings/BT-ABC123');
    await screen.findByRole('heading', { level: 1, name: 'BT-ABC123' });

    await user.click(screen.getByRole('button', { name: 'Refund remaining' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/through Stripe/i)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Refund reason/i), 'Event cancelled');
    await user.click(within(dialog).getByRole('button', { name: 'Process refund' }));

    await waitFor(() => {
      expect(refundPayment).toHaveBeenCalledWith('64b0000000000000000000p1', 'Event cancelled');
    });
    expect(await screen.findByText('Refund processed.')).toBeInTheDocument();
  });

  it('shows the refund history and hides the refund button when nothing is left to refund', async () => {
    getAdminBooking.mockResolvedValueOnce(
      makeBookingDetail({
        status: 'REFUNDED',
        payments: [
          makePayment({
            status: 'REFUNDED',
            amountRefunded: 200000,
            refunds: [
              {
                providerRefundId: 're_test_1',
                amount: 200000,
                reason: 'Event cancelled',
                status: 'SUCCEEDED',
                createdBy: adminUser._id,
                createdAt: '2026-12-16T10:00:00.000Z',
              },
            ],
          }),
        ],
      })
    );
    renderApp('/admin/bookings/BT-ABC123');
    await screen.findByRole('heading', { level: 1, name: 'BT-ABC123' });

    expect(screen.getByText('Refund history')).toBeInTheDocument();
    expect(screen.getByText(/Event cancelled/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refund remaining' })).not.toBeInTheDocument();
  });

  it('shows a refund error when Stripe fails', async () => {
    const user = userEvent.setup();
    refundPayment.mockRejectedValueOnce(new ApiError('Stripe refund failed', 502));
    renderApp('/admin/bookings/BT-ABC123');
    await screen.findByRole('heading', { level: 1, name: 'BT-ABC123' });

    await user.click(screen.getByRole('button', { name: 'Refund remaining' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Process refund' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Stripe refund failed');
  });

  it('lists payments, filters by status and shows empty and error states', async () => {
    const user = userEvent.setup();
    renderApp('/admin/payments');

    expect(await screen.findByRole('heading', { level: 1, name: 'Payments' })).toBeInTheDocument();
    expect(await screen.findByText('BT-ABC123')).toBeInTheDocument();
    expect(screen.getByText('Alpha Rock Festival')).toBeInTheDocument();

    listAdminPayments.mockResolvedValueOnce({ payments: [], meta: meta(1, 0) });
    await user.selectOptions(screen.getByLabelText('Filter by payment status'), 'REFUNDED');
    await waitFor(() => {
      expect(listAdminPayments).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'REFUNDED' })
      );
    });
    expect(await screen.findByText('No matching payments')).toBeInTheDocument();

    listAdminPayments.mockRejectedValueOnce(new ApiError('Payments unavailable', 500));
    renderApp('/admin/payments');
    expect(await screen.findByText('Payments could not be loaded')).toBeInTheDocument();
    listAdminPayments.mockResolvedValueOnce({ payments: [], meta: meta(1, 0) });
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('No payments yet')).toBeInTheDocument();
  });
});

describe('Admin activity log', () => {
  it('lists activity entries and filters by action and target', async () => {
    const user = userEvent.setup();
    renderApp('/admin/activity');

    expect(await screen.findByRole('heading', { level: 1, name: 'Activity log' })).toBeInTheDocument();
    expect(await screen.findByText('Event approved')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('EVENT_APPROVED')).toBeInTheDocument();
    expect(within(table).getByText('Admin One')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by action'), 'REFUND_PROCESSED');
    await waitFor(() => {
      expect(listAdminActivity).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REFUND_PROCESSED' })
      );
    });

    listAdminActivity.mockResolvedValueOnce({ activity: [], meta: meta(1, 0) });
    await user.selectOptions(screen.getByLabelText('Filter by target'), 'PAYMENT');
    await waitFor(() => {
      expect(listAdminActivity).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REFUND_PROCESSED', targetType: 'PAYMENT' })
      );
    });
    expect(await screen.findByText('No matching activity')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByLabelText('Filter by action')).toHaveValue('');
  });

  it('shows activity loading, empty and error states', async () => {
    const user = userEvent.setup();
    listAdminActivity.mockReturnValueOnce(new Promise(() => {}));
    renderApp('/admin/activity');
    expect(screen.getByText('Loading activity')).toBeInTheDocument();

    listAdminActivity.mockResolvedValueOnce({ activity: [], meta: meta(1, 0) });
    renderApp('/admin/activity');
    expect(await screen.findByText('No activity yet')).toBeInTheDocument();

    listAdminActivity.mockRejectedValueOnce(new ApiError('Activity unavailable', 500));
    renderApp('/admin/activity');
    expect(await screen.findByText('Activity could not be loaded')).toBeInTheDocument();
    listAdminActivity.mockResolvedValue({ activity: [makeActivity()], meta: meta() });
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Event approved')).toBeInTheDocument();
  });
});
