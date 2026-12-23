import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setAuthSession } from '@/lib/authToken';
import { ApiError } from '@/services/api';
import * as userService from '@/services/user.service';
import * as bookingService from '@/services/booking.service';
import * as notificationService from '@/services/notification.service';
import type { AuthUser } from '@/types/auth';
import type { BookingSummary } from '@/types/booking';
import type { DashboardStatsResult, NotificationItem } from '@/types/dashboard';
import { renderApp, getLocation } from '@/test/utils';

vi.mock('@/services/user.service');
vi.mock('@/services/booking.service');
vi.mock('@/services/notification.service');

const getDashboardStats = vi.mocked(userService.getDashboardStats);
const getProfile = vi.mocked(userService.getProfile);
const updateProfile = vi.mocked(userService.updateProfile);
const changePassword = vi.mocked(userService.changePassword);
const listMyBookings = vi.mocked(bookingService.listMyBookings);
const listNotifications = vi.mocked(notificationService.listNotifications);
const markNotificationRead = vi.mocked(notificationService.markNotificationRead);
const markAllNotificationsRead = vi.mocked(notificationService.markAllNotificationsRead);
const deleteNotification = vi.mocked(notificationService.deleteNotification);

const baseUser: AuthUser = {
  _id: '64b000000000000000000031',
  name: 'Alice Sharma',
  email: 'alice@example.com',
  role: 'USER',
  phone: null,
  avatarUrl: null,
  isEmailVerified: false,
  createdAt: '2026-01-05T10:00:00.000Z',
  lastLoginAt: '2026-12-20T09:30:00.000Z',
};

function makeSummary(overrides: Partial<BookingSummary> = {}): BookingSummary {
  return {
    _id: '64b000000000000000000021',
    bookingRef: 'BT-ABC123',
    status: 'CONFIRMED',
    event: {
      title: 'Alpha Rock Festival',
      slug: 'alpha-rock-festival',
      coverImageUrl: null,
      startDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      endDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000).toISOString(),
      venue: { name: 'Test Arena', city: 'Mumbai' },
      timezone: 'Asia/Kolkata',
    },
    ticketCount: 2,
    totalAmount: 200000,
    currency: 'INR',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeStats(overrides: Partial<DashboardStatsResult> = {}): DashboardStatsResult {
  return {
    stats: {
      totalBookings: 4,
      upcomingEvents: 2,
      completedEvents: 1,
      cancelledBookings: 1,
      pendingBookings: 1,
    },
    profileCompletion: {
      completed: 3,
      total: 5,
      percent: 60,
      missing: [
        { key: 'phone', label: 'Phone number' },
        { key: 'avatarUrl', label: 'Profile photo' },
      ],
    },
    recentBookings: [makeSummary()],
    ...overrides,
  };
}

function makeNotification(overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    _id: '64b000000000000000000051',
    type: 'BOOKING_CONFIRMED',
    title: 'Booking confirmed',
    message: 'Your booking BT-ABC123 is confirmed.',
    link: '/dashboard/bookings/BT-ABC123',
    isRead: false,
    readAt: null,
    createdAt: '2026-12-21T10:00:00.000Z',
    ...overrides,
  };
}

function signIn(user: AuthUser = baseUser) {
  setAuthSession({ user, accessToken: 'test-access-token' });
}

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
  getDashboardStats.mockResolvedValue(makeStats());
  getProfile.mockResolvedValue(baseUser);
  listMyBookings.mockResolvedValue({
    bookings: [makeSummary()],
    meta: { page: 1, limit: 6, total: 1, totalPages: 1 },
  });
  listNotifications.mockResolvedValue({
    notifications: [
      makeNotification(),
      makeNotification({
        _id: '64b000000000000000000052',
        title: 'Payment successful',
        message: 'Payment received.',
        isRead: true,
        readAt: '2026-12-21T11:00:00.000Z',
      }),
    ],
    meta: { page: 1, limit: 8, total: 2, totalPages: 1 },
  });
  markNotificationRead.mockImplementation(async (id) =>
    makeNotification({ _id: id, isRead: true, readAt: new Date().toISOString() })
  );
  markAllNotificationsRead.mockResolvedValue(1);
  deleteNotification.mockResolvedValue(undefined);
});

describe('User dashboard (Phase 6)', () => {
  it('redirects guests from the dashboard to login with a redirect', async () => {
    setAuthSession({ user: null, accessToken: null });
    renderApp('/dashboard');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' })
    ).toBeInTheDocument();
    expect(getLocation()).toBe('/login?redirect=%2Fdashboard');
    expect(getDashboardStats).not.toHaveBeenCalled();
  });

  it('shows the welcome message, real stats, profile completion, recent bookings and quick links', async () => {
    renderApp('/dashboard');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back, Alice' })
    ).toBeInTheDocument();

    const totalCard = screen.getByText('Total bookings').parentElement?.parentElement;
    expect(totalCard).toBeTruthy();
    expect(within(totalCard as HTMLElement).getByText('4')).toBeInTheDocument();
    expect(within(totalCard as HTMLElement).getByText('1 awaiting payment')).toBeInTheDocument();

    const upcomingCard = screen.getByText('Upcoming events').parentElement?.parentElement;
    expect(within(upcomingCard as HTMLElement).getByText('2')).toBeInTheDocument();
    const completedCard = screen.getByText('Completed events').parentElement?.parentElement;
    expect(within(completedCard as HTMLElement).getByText('1')).toBeInTheDocument();
    const cancelledCard = screen.getByText('Cancelled bookings').parentElement?.parentElement;
    expect(within(cancelledCard as HTMLElement).getByText('1')).toBeInTheDocument();

    expect(screen.getByRole('progressbar', { name: 'Profile completion' })).toHaveAttribute(
      'aria-valuenow',
      '60'
    );
    expect(screen.getByText('3 of 5 profile items complete.')).toBeInTheDocument();
    expect(screen.getByText('Phone number')).toBeInTheDocument();
    expect(screen.getByText('Alpha Rock Festival')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view all bookings/i })).toHaveAttribute(
      'href',
      '/dashboard/bookings'
    );
    const nav = screen.getByLabelText('Dashboard');
    expect(nav.querySelectorAll('a')).toHaveLength(5);
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '/dashboard'
    );
    expect(within(nav).getByRole('link', { name: 'My Profile' })).toHaveAttribute(
      'href',
      '/dashboard/profile'
    );
    expect(within(nav).getByRole('link', { name: 'My Bookings' })).toHaveAttribute(
      'href',
      '/dashboard/bookings'
    );
    expect(within(nav).getByRole('link', { name: 'Account Security' })).toHaveAttribute(
      'href',
      '/dashboard/security'
    );
    expect(within(nav).getByRole('link', { name: 'Notifications' })).toHaveAttribute(
      'href',
      '/dashboard/notifications'
    );
  });

  it('shows an empty dashboard state for a new user with no bookings', async () => {
    getDashboardStats.mockResolvedValue(
      makeStats({
        stats: {
          totalBookings: 0,
          upcomingEvents: 0,
          completedEvents: 0,
          cancelledBookings: 0,
          pendingBookings: 0,
        },
        recentBookings: [],
      })
    );
    renderApp('/dashboard');

    expect(await screen.findByText('No bookings yet')).toBeInTheDocument();
    expect(screen.getByText(/your dashboard is ready/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Browse events' })[0]
    ).toHaveAttribute('href', '/events');
  });

  it('handles dashboard API failure and retries', async () => {
    const user = userEvent.setup();
    getDashboardStats.mockRejectedValueOnce(new ApiError('Stats are unavailable', 500));
    renderApp('/dashboard');

    expect(await screen.findByText('Dashboard could not be loaded')).toBeInTheDocument();
    expect(screen.getByText('Stats are unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back, Alice' })
    ).toBeInTheDocument();
  });

  it('toggles the mobile dashboard navigation and navigates between sections', async () => {
    const user = userEvent.setup();
    renderApp('/dashboard');
    await screen.findByRole('heading', { level: 1, name: 'Welcome back, Alice' });

    const nav = document.getElementById('dashboard-nav') as HTMLElement;
    expect(nav).toHaveClass('hidden');
    const toggle = screen.getByRole('button', { name: 'Open dashboard menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Close dashboard menu' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(nav).not.toHaveClass('hidden');

    await user.click(within(nav).getByRole('link', { name: 'My Bookings' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'My bookings' })
    ).toBeInTheDocument();
    expect(getLocation()).toBe('/dashboard/bookings');
    await waitFor(() => {
      expect(document.getElementById('dashboard-nav')).toHaveClass('hidden');
    });
  });

  describe('My profile', () => {
    it('loads the profile, updates supported fields and shows success feedback', async () => {
      const user = userEvent.setup();
      const profileWithPhone: AuthUser = { ...baseUser, phone: '+919876543210' };
      getProfile.mockResolvedValue(profileWithPhone);
      updateProfile.mockResolvedValue({ ...profileWithPhone, name: 'Alice Updated' });
      renderApp('/dashboard/profile');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'My profile' })
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Full name')).toHaveValue('Alice Sharma');
      expect(screen.getByLabelText('Email')).toHaveValue('alice@example.com');
      expect(screen.getByLabelText('Email')).toBeDisabled();
      expect(screen.getByLabelText('Phone number (optional)')).toHaveValue('+919876543210');
      expect(screen.getByText('Not verified')).toBeInTheDocument();

      await user.clear(screen.getByLabelText('Full name'));
      await user.type(screen.getByLabelText('Full name'), 'Alice Updated');
      await user.click(screen.getByRole('button', { name: /save changes/i }));

      await waitFor(() => {
        expect(updateProfile).toHaveBeenCalledWith({
          name: 'Alice Updated',
          phone: '+919876543210',
          avatarUrl: null,
        });
      });
      expect(await screen.findByText('Profile updated.')).toBeInTheDocument();
      expect(screen.getAllByRole('link', { name: 'Dashboard' }).length).toBeGreaterThan(0);
    });

    it('validates profile input and shows server validation errors', async () => {
      const user = userEvent.setup();
      renderApp('/dashboard/profile');
      await screen.findByRole('heading', { level: 1, name: 'My profile' });

      await user.type(screen.getByLabelText('Phone number (optional)'), 'abc');
      await user.clear(screen.getByLabelText('Full name'));
      await user.type(screen.getByLabelText('Full name'), 'A');
      await user.click(screen.getByRole('button', { name: /save changes/i }));

      expect(screen.getByText('Name must be at least 2 characters.')).toBeInTheDocument();
      expect(
        screen.getByText('Enter 7 to 15 digits, with an optional + at the start.')
      ).toBeInTheDocument();
      expect(updateProfile).not.toHaveBeenCalled();

      await user.clear(screen.getByLabelText('Full name'));
      await user.type(screen.getByLabelText('Full name'), 'Alice Sharma');
      await user.clear(screen.getByLabelText('Phone number (optional)'));
      await user.type(screen.getByLabelText('Phone number (optional)'), '+919876543210');
      updateProfile.mockRejectedValueOnce(
        new ApiError('Validation failed', 400, [
          { field: 'phone', message: 'Phone is not accepted by the server' },
        ])
      );
      await user.click(screen.getByRole('button', { name: /save changes/i }));

      expect(await screen.findByText('Validation failed')).toBeInTheDocument();
      expect(screen.getByText('Phone is not accepted by the server')).toBeInTheDocument();
    });
  });

  describe('Account security', () => {
    it('validates the password form and changes the password, then signs out to login', async () => {
      const user = userEvent.setup();
      renderApp('/dashboard/security');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Account security' })
      ).toBeInTheDocument();
      expect(screen.getByText('Passwords are stored only as secure one-way hashes.')).toBeInTheDocument();

      await user.type(screen.getByLabelText('Current password'), 'Str0ngPass1');
      await user.type(screen.getByLabelText('New password'), 'NewStr0ng2');
      await user.type(screen.getByLabelText('Confirm new password'), 'Different1');
      await user.click(screen.getByRole('button', { name: /update password/i }));
      expect(screen.getByText('The new passwords do not match.')).toBeInTheDocument();
      expect(changePassword).not.toHaveBeenCalled();

      await user.clear(screen.getByLabelText('Confirm new password'));
      await user.type(screen.getByLabelText('Confirm new password'), 'NewStr0ng2');
      changePassword.mockResolvedValueOnce(undefined);
      await user.click(screen.getByRole('button', { name: /update password/i }));

      await waitFor(() => {
        expect(changePassword).toHaveBeenCalledWith({
          currentPassword: 'Str0ngPass1',
          newPassword: 'NewStr0ng2',
        });
      });
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Welcome back' })
      ).toBeInTheDocument();
      expect(
        screen.getByText('Password changed. Sign in again with your new password.')
      ).toBeInTheDocument();
      expect(getLocation()).toBe('/login?notice=password-changed');
    });

    it('shows an API error when the current password is wrong', async () => {
      const user = userEvent.setup();
      changePassword.mockRejectedValueOnce(new ApiError('Current password is incorrect', 400));
      renderApp('/dashboard/security');
      await screen.findByRole('heading', { level: 1, name: 'Account security' });

      await user.type(screen.getByLabelText('Current password'), 'WrongPass1');
      await user.type(screen.getByLabelText('New password'), 'NewStr0ng2');
      await user.type(screen.getByLabelText('Confirm new password'), 'NewStr0ng2');
      await user.click(screen.getByRole('button', { name: /update password/i }));

      expect(await screen.findByText('Current password is incorrect')).toBeInTheDocument();
    });
  });

  describe('My bookings', () => {
    it('lists bookings, filters by view, searches and handles empty results', async () => {
      const user = userEvent.setup();
      renderApp('/dashboard/bookings');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'My bookings' })
      ).toBeInTheDocument();
      expect(await screen.findByText('Alpha Rock Festival')).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'View booking' })
      ).toHaveAttribute('href', '/dashboard/bookings/BT-ABC123');

      await user.click(screen.getByRole('button', { name: 'Completed' }));
      await waitFor(() => {
        expect(listMyBookings).toHaveBeenCalledWith(
          expect.objectContaining({ filter: 'completed', page: 1 })
        );
      });
      expect(screen.getByRole('button', { name: 'Completed' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );

      await user.type(screen.getByLabelText('Search bookings'), 'alpha');
      await waitFor(
        () => {
          expect(listMyBookings).toHaveBeenCalledWith(
            expect.objectContaining({ filter: 'completed', q: 'alpha', page: 1 })
          );
        },
        { timeout: 2000 }
      );

      listMyBookings.mockResolvedValueOnce({
        bookings: [],
        meta: { page: 1, limit: 6, total: 0, totalPages: 0 },
      });
      await user.click(screen.getByRole('button', { name: 'Cancelled' }));
      expect(await screen.findByText('No matching bookings')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Clear filters' }));
      expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows an empty state and handles booking API failure with retry', async () => {
      const user = userEvent.setup();
      listMyBookings.mockResolvedValueOnce({
        bookings: [],
        meta: { page: 1, limit: 6, total: 0, totalPages: 0 },
      });
      renderApp('/dashboard/bookings');
      expect(await screen.findByText('No bookings yet')).toBeInTheDocument();
      const exploreLinks = screen.getAllByRole('link', { name: 'Explore events' });
      expect(exploreLinks.length).toBeGreaterThan(0);
      exploreLinks.forEach((link) => expect(link).toHaveAttribute('href', '/events'));

      listMyBookings.mockRejectedValueOnce(new ApiError('Bookings are unavailable', 500));
      await user.click(screen.getByRole('button', { name: 'Pending' }));
      expect(await screen.findByText('Bookings could not be loaded')).toBeInTheDocument();
      expect(screen.getByText('Bookings are unavailable')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /try again/i }));
      expect(await screen.findByText('Alpha Rock Festival')).toBeInTheDocument();
    });
  });

  describe('Notifications', () => {
    it('lists own notifications, marks read, confirms deletion and marks all read', async () => {
      const user = userEvent.setup();
      renderApp('/dashboard/notifications');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Notifications' })
      ).toBeInTheDocument();
      expect(await screen.findByText('Booking confirmed')).toBeInTheDocument();
      expect(screen.getByText('Payment successful')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /mark as read/i }));
      await waitFor(() => {
        expect(markNotificationRead).toHaveBeenCalledWith('64b000000000000000000051');
      });

      const deleteButton = screen.getByRole('button', {
        name: 'Delete notification: Payment successful',
      });
      await user.click(deleteButton);
      expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument();
      expect(deleteNotification).not.toHaveBeenCalled();

      await user.click(
        screen.getByRole('button', { name: 'Delete notification: Payment successful' })
      );
      await user.click(screen.getByRole('button', { name: 'Confirm delete' }));
      await waitFor(() => {
        expect(deleteNotification).toHaveBeenCalledWith('64b000000000000000000052');
      });

      await user.click(screen.getByRole('button', { name: /mark all as read/i }));
      await waitFor(() => {
        expect(markAllNotificationsRead).toHaveBeenCalledTimes(1);
      });

      const openLinks = screen.getAllByRole('link', { name: /open/i });
      expect(openLinks.length).toBeGreaterThan(0);
      openLinks.forEach((link) =>
        expect(link).toHaveAttribute('href', '/dashboard/bookings/BT-ABC123')
      );
    });

    it('shows an empty notifications state and API error with retry', async () => {
      const user = userEvent.setup();
      listNotifications.mockResolvedValueOnce({
        notifications: [],
        meta: { page: 1, limit: 8, total: 0, totalPages: 0 },
      });
      renderApp('/dashboard/notifications');
      expect(await screen.findByText('No notifications yet')).toBeInTheDocument();

      listNotifications.mockRejectedValueOnce(new ApiError('Notifications failed', 500));
      await user.click(screen.getByLabelText('Show unread only'));
      expect(await screen.findByText('Notifications could not be loaded')).toBeInTheDocument();
      expect(screen.getByText('Notifications failed')).toBeInTheDocument();
      listNotifications.mockResolvedValueOnce({
        notifications: [],
        meta: { page: 1, limit: 8, total: 0, totalPages: 0 },
      });
      await user.click(screen.getByRole('button', { name: /try again/i }));
      expect(await screen.findByText('No unread notifications')).toBeInTheDocument();
    });
  });
});
