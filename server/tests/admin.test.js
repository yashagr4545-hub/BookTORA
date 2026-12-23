import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';
import {
  createAdmin,
  createEvent,
  createOrganizer,
  createUser,
  hour,
  makeTier,
  unique,
} from './helpers/fixtures.js';
import {
  AdminActivityLog,
  Booking,
  Event,
  Notification,
  Organizer,
  Payment,
  User,
} from '../src/models/index.js';
import * as stripeService from '../src/services/stripe.service.js';

vi.mock('../src/services/stripe.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createRefund: vi.fn(),
  };
});

const app = createApp();

let refCounter = 0;
function nextBookingRef() {
  refCounter += 1;
  return `BT-${refCounter.toString(36).toUpperCase().padStart(6, '0')}`;
}

async function createBookingDoc({
  user,
  event,
  organizer,
  status = 'CONFIRMED',
  unitPrice = 100000,
  quantity = 1,
  createdAt,
}) {
  const tier = event.ticketTypes[0];
  const subtotal = unitPrice * quantity;
  const doc = {
    bookingRef: nextBookingRef(),
    userId: user._id,
    eventId: event._id,
    organizerId: organizer._id,
    eventSnapshot: {
      title: event.title,
      slug: event.slug,
      coverImageUrl: event.coverImageUrl,
      startDate: event.startDate,
      endDate: event.endDate,
      venue: { name: event.venue.name, city: event.venue.city },
      timezone: event.timezone,
    },
    items: [
      {
        ticketTypeId: tier._id,
        name: tier.name,
        unitPrice,
        quantity,
        subtotal,
      },
    ],
    subtotalAmount: subtotal,
    discountAmount: 0,
    platformFeeAmount: 0,
    totalAmount: subtotal,
    currency: 'INR',
    status,
  };
  if (status === 'PENDING_PAYMENT') doc.expiresAt = new Date(Date.now() + hour);
  if (status === 'CONFIRMED') {
    doc.confirmedAt = new Date();
    doc.attendees = Array.from({ length: quantity }, (_, index) => ({
      name: user.name,
      ticketCode: `TKT-${unique(`c${index}`).toUpperCase()}`,
    }));
  }
  if (status === 'CANCELLED') doc.cancelledAt = new Date();
  if (status === 'REFUNDED') doc.refundedAt = new Date();
  const booking = await Booking.create(doc);
  if (createdAt) {
    await Booking.collection.updateOne({ _id: booking._id }, { $set: { createdAt } });
  }
  return booking;
}

async function createPaymentDoc({
  booking,
  amount = booking.totalAmount,
  status = 'SUCCEEDED',
  amountRefunded = 0,
  refundRequired = false,
  refunds = [],
  paidAt,
  providerPaymentIntentId,
}) {
  const paidStatuses = ['SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'];
  return Payment.create({
    bookingId: booking._id,
    userId: booking.userId,
    organizerId: booking.organizerId,
    amount,
    currency: 'INR',
    provider: 'STRIPE',
    providerPaymentIntentId: providerPaymentIntentId ?? unique('pi_test'),
    status,
    amountRefunded,
    refundRequired,
    refunds,
    ...(paidStatuses.includes(status) ? { paidAt: paidAt ?? new Date() } : {}),
  });
}

async function createPendingOrganizer(user, organizationName = 'Pending Live') {
  return Organizer.create({
    userId: user._id,
    organizationName,
    slug: unique('pending-live'),
    bio: 'We organize live events.',
    contactEmail: 'pending@example.com',
    contactPhone: '+91 98765 43210',
    status: 'PENDING',
  });
}

function adminGet(path, auth) {
  return request(app).get(path).set('Authorization', auth);
}

describe('Admin platform management API (Phase 7)', () => {
  beforeAll(async () => {
    await startTestDb();
    await Promise.all([
      User.init(),
      Organizer.init(),
      Event.init(),
      Booking.init(),
      Payment.init(),
      Notification.init(),
      AdminActivityLog.init(),
    ]);
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    vi.clearAllMocks();
    stripeService.createRefund.mockReset();
  });

  /* ---------------------------------------------------------------------- */
  /* Authorization                                                          */
  /* ---------------------------------------------------------------------- */

  describe('authorization', () => {
    it('rejects guests with 401 and normal users and organizers with 403 on admin endpoints', async () => {
      const admin = await createAdmin();
      const normalUser = await createUser({ name: 'Normal User' });
      const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Organizer User' });
      await createOrganizer(organizerUser.user._id, 'Nova Live');
      const fakeId = '64b000000000000000000999';

      const paths = [
        '/api/admin/stats',
        '/api/admin/analytics/revenue',
        '/api/admin/users',
        `/api/admin/users/${normalUser.user._id}`,
        '/api/admin/organizers',
        `/api/admin/events`,
        '/api/admin/bookings',
        '/api/admin/payments',
        '/api/admin/activity',
      ];

      for (const path of paths) {
        const guestRes = await request(app).get(path);
        expect(guestRes.status, `guest ${path}`).toBe(401);
        const userRes = await adminGet(path, normalUser.auth);
        expect(userRes.status, `user ${path}`).toBe(403);
        const organizerRes = await adminGet(path, organizerUser.auth);
        expect(organizerRes.status, `organizer ${path}`).toBe(403);
      }

      const guestMutation = await request(app)
        .post(`/api/admin/events/${fakeId}/approve`)
        .send({});
      expect(guestMutation.status).toBe(401);
      const userMutation = await request(app)
        .patch(`/api/admin/users/${normalUser.user._id}`)
        .set('Authorization', normalUser.auth)
        .send({ isActive: false });
      expect(userMutation.status).toBe(403);

      const adminRes = await adminGet('/api/admin/stats', admin.auth);
      expect(adminRes.status).toBe(200);
      const usersRes = await adminGet('/api/admin/users', admin.auth);
      expect(usersRes.status).toBe(200);
    });

    it('keeps non-admin refunds forbidden', async () => {
      const user = await createUser();
      const res = await request(app)
        .post('/api/payments/64b000000000000000000999/refund')
        .set('Authorization', user.auth)
        .send({ reason: 'Not allowed' });
      expect(res.status).toBe(403);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Dashboard statistics and revenue                                       */
  /* ---------------------------------------------------------------------- */

  describe('dashboard stats and analytics', () => {
    it('returns zeroed statistics and empty charts for an empty platform', async () => {
      const admin = await createAdmin();
      const res = await adminGet('/api/admin/stats', admin.auth);
      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Admin dashboard stats fetched');
      const { stats, charts, recentActivity } = res.body.data;
      expect(stats).toMatchObject({
        totalUsers: 1,
        totalOrganizers: 0,
        pendingOrganizers: 0,
        publishedEvents: 0,
        pendingEvents: 0,
        totalBookings: 0,
        confirmedBookings: 0,
        cancelledBookings: 0,
        totalPaymentVolume: 0,
        totalRefunds: 0,
        netRevenue: 0,
        completedPayments: 0,
      });
      expect(charts.userRegistrations).toHaveLength(30);
      expect(charts.bookings).toHaveLength(30);
      expect(charts.revenue).toHaveLength(30);
      expect(charts.userRegistrations.at(-1).value).toBe(1);
      expect(charts.userRegistrations.slice(0, -1).every((row) => row.value === 0)).toBe(true);
      expect(charts.bookings.every((row) => row.value === 0)).toBe(true);
      expect(charts.revenue.every((row) => row.value === 0)).toBe(true);
      expect(charts.eventCategories).toEqual([]);
      expect(charts.bookingStatuses).toHaveLength(5);
      expect(charts.bookingStatuses.every((row) => row.count === 0)).toBe(true);
      expect(recentActivity).toEqual([]);
    });

    it('calculates real counts, net revenue excluding pending/failed payments, charts and recent activity', async () => {
      const admin = await createAdmin('Admin User');
      const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Organizer Owner' });
      const organizer = await createOrganizer(organizerUser.user._id, 'Nova Live');
      const applicant = await createUser({ name: 'Applicant User' });
      await createPendingOrganizer(applicant.user, 'Applicant Live');
      const alice = await createUser({ name: 'Alice Sharma' });
      const bob = await createUser({ name: 'Bob Verma' });

      const musicEvent = await createEvent(organizer._id, {
        title: 'Music Fest',
        slug: unique('music-fest'),
        category: 'MUSIC',
      });
      const techEvent = await createEvent(organizer._id, {
        title: 'Tech Summit',
        slug: unique('tech-summit'),
        category: 'TECH',
      });
      const pendingEvent = await createEvent(organizer._id, {
        title: 'Pending Fest',
        slug: unique('pending-fest'),
        category: 'MUSIC',
        status: 'PENDING_REVIEW',
      });

      const confirmed = await createBookingDoc({
        user: alice.user,
        event: musicEvent,
        organizer,
        status: 'CONFIRMED',
        unitPrice: 200000,
      });
      const cancelled = await createBookingDoc({
        user: bob.user,
        event: techEvent,
        organizer,
        status: 'CANCELLED',
        unitPrice: 50000,
      });
      const pending = await createBookingDoc({
        user: alice.user,
        event: musicEvent,
        organizer,
        status: 'PENDING_PAYMENT',
        unitPrice: 30000,
      });

      await createPaymentDoc({ booking: confirmed, amount: 200000, status: 'SUCCEEDED' });
      await createPaymentDoc({
        booking: cancelled,
        amount: 100000,
        status: 'PARTIALLY_REFUNDED',
        amountRefunded: 40000,
      });
      await createPaymentDoc({
        booking: cancelled,
        amount: 50000,
        status: 'REFUNDED',
        amountRefunded: 50000,
      });
      await createPaymentDoc({ booking: pending, amount: 999999, status: 'REQUIRES_PAYMENT' });
      await createPaymentDoc({ booking: confirmed, amount: 888888, status: 'FAILED' });

      const featureRes = await request(app)
        .patch(`/api/admin/events/${musicEvent._id}/feature`)
        .set('Authorization', admin.auth)
        .send({ isFeatured: true });
      expect(featureRes.status).toBe(200);

      const res = await adminGet('/api/admin/stats', admin.auth);
      expect(res.status).toBe(200);
      const { stats, charts, recentActivity, range } = res.body.data;

      expect(stats).toMatchObject({
        totalUsers: 5,
        totalOrganizers: 1,
        pendingOrganizers: 1,
        publishedEvents: 2,
        pendingEvents: 1,
        totalBookings: 3,
        confirmedBookings: 1,
        cancelledBookings: 1,
        totalPaymentVolume: 350000,
        totalRefunds: 90000,
        netRevenue: 260000,
        completedPayments: 3,
      });

      expect(range.days).toBe(30);
      expect(charts.userRegistrations.at(-1).value).toBe(5);
      expect(charts.bookings.at(-1).value).toBe(3);
      expect(charts.revenue.at(-1).value).toBe(260000);
      expect(charts.eventCategories).toEqual([
        { category: 'MUSIC', count: 2 },
        { category: 'TECH', count: 1 },
      ]);
      const statusCounts = Object.fromEntries(
        charts.bookingStatuses.map((row) => [row.status, row.count])
      );
      expect(statusCounts.CONFIRMED).toBe(1);
      expect(statusCounts.CANCELLED).toBe(1);
      expect(statusCounts.PENDING_PAYMENT).toBe(1);
      expect(statusCounts.EXPIRED).toBe(0);

      expect(recentActivity).toHaveLength(1);
      expect(recentActivity[0]).toMatchObject({
        action: 'EVENT_FEATURED',
        targetType: 'EVENT',
        targetId: String(musicEvent._id),
      });
      expect(recentActivity[0].admin).toMatchObject({ name: 'Admin User' });
    });

    it('returns revenue analytics grouped by day/month from successful payments minus refunds', async () => {
      const admin = await createAdmin();
      const organizerUser = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(organizerUser.user._id);
      const user = await createUser();
      const event = await createEvent(organizer._id);
      const booking = await createBookingDoc({ user: user.user, event, organizer });
      const today = new Date();
      await createPaymentDoc({
        booking,
        amount: 150000,
        status: 'SUCCEEDED',
        paidAt: today,
      });
      await createPaymentDoc({
        booking,
        amount: 80000,
        status: 'PARTIALLY_REFUNDED',
        amountRefunded: 30000,
        paidAt: today,
      });
      await createPaymentDoc({ booking, amount: 500000, status: 'PROCESSING' });
      await createPaymentDoc({ booking, amount: 500000, status: 'FAILED' });

      const from = new Date(today.getTime() - 24 * hour).toISOString();
      const to = new Date(today.getTime() + 24 * hour).toISOString();
      const res = await adminGet(
        `/api/admin/analytics/revenue?groupBy=day&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        admin.auth
      );
      expect(res.status).toBe(200);
      expect(res.body.data.totals).toEqual({ volume: 230000, refunds: 30000, revenue: 200000 });
      expect(res.body.data.buckets).toHaveLength(1);
      expect(res.body.data.buckets[0]).toMatchObject({
        volume: 230000,
        refunds: 30000,
        revenue: 200000,
      });

      const monthRes = await adminGet('/api/admin/analytics/revenue?groupBy=month', admin.auth);
      expect(monthRes.status).toBe(200);
      expect(monthRes.body.data.groupBy).toBe('month');
      expect(monthRes.body.data.totals.revenue).toBe(200000);

      const badGroup = await adminGet('/api/admin/analytics/revenue?groupBy=year', admin.auth);
      expect(badGroup.status).toBe(400);
      const badRange = await adminGet(
        `/api/admin/analytics/revenue?from=${encodeURIComponent(to)}&to=${encodeURIComponent(from)}`,
        admin.auth
      );
      expect(badRange.status).toBe(400);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* User management                                                        */
  /* ---------------------------------------------------------------------- */

  describe('user management', () => {
    it('lists users with search, role/status filters, pagination and no sensitive fields', async () => {
      const admin = await createAdmin('Admin User');
      const alice = await createUser({ name: 'Alice Sharma' });
      await createUser({ name: 'Bob Verma' });
      const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Nova Owner' });
      await createOrganizer(organizerUser.user._id, 'Nova Live');
      await User.updateOne({ _id: admin.user._id }, { $set: { isActive: true } });

      const all = await adminGet('/api/admin/users', admin.auth);
      expect(all.status).toBe(200);
      expect(all.body.data).toHaveLength(4);
      expect(all.body.meta).toMatchObject({ page: 1, limit: 20, total: 4, totalPages: 1 });
      for (const user of all.body.data) {
        expect(user).not.toHaveProperty('passwordHash');
        expect(user).not.toHaveProperty('refreshTokenHash');
        expect(user).not.toHaveProperty('refreshTokenExpiresAt');
        expect(user).not.toHaveProperty('tokenVersion');
      }
      expect(JSON.stringify(all.body)).not.toContain('passwordHash');
      expect(JSON.stringify(all.body)).not.toContain('$2b$');

      const byName = await adminGet('/api/admin/users?q=Alice', admin.auth);
      expect(byName.body.data).toHaveLength(1);
      expect(byName.body.data[0].email).toBe(alice.user.email);

      const byEmail = await adminGet(
        `/api/admin/users?q=${encodeURIComponent(alice.user.email)}`,
        admin.auth
      );
      expect(byEmail.body.data).toHaveLength(1);
      expect(byEmail.body.data[0]._id).toBe(String(alice.user._id));

      const admins = await adminGet('/api/admin/users?role=ADMIN', admin.auth);
      expect(admins.body.data).toHaveLength(1);
      expect(admins.body.data[0].role).toBe('ADMIN');

      const organizers = await adminGet('/api/admin/users?role=ORGANIZER', admin.auth);
      expect(organizers.body.data).toHaveLength(1);

      const suspended = await adminGet('/api/admin/users?isActive=false', admin.auth);
      expect(suspended.body.data).toHaveLength(0);
      const active = await adminGet('/api/admin/users?isActive=true', admin.auth);
      expect(active.body.data).toHaveLength(4);

      const page1 = await adminGet('/api/admin/users?page=1&limit=2', admin.auth);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.meta).toMatchObject({ total: 4, totalPages: 2 });

      const invalidRole = await adminGet('/api/admin/users?role=SUPERUSER', admin.auth);
      expect(invalidRole.status).toBe(400);
      const invalidActive = await adminGet('/api/admin/users?isActive=maybe', admin.auth);
      expect(invalidActive.status).toBe(400);
    });

    it('returns user details with booking history and organizer summary', async () => {
      const admin = await createAdmin();
      const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Organizer Owner' });
      const organizer = await createOrganizer(organizerUser.user._id, 'Nova Live');
      const alice = await createUser({ name: 'Alice Sharma' });
      const event = await createEvent(organizer._id, { title: 'History Event' });
      const booking = await createBookingDoc({ user: alice.user, event, organizer });
      await createOrganizer(alice.user._id, 'Alice Events');

      const res = await adminGet(`/api/admin/users/${alice.user._id}`, admin.auth);
      expect(res.status).toBe(200);
      expect(res.body.data.user).toMatchObject({
        _id: String(alice.user._id),
        name: 'Alice Sharma',
        email: alice.user.email,
        role: 'USER',
        isActive: true,
      });
      expect(res.body.data.user).not.toHaveProperty('passwordHash');
      expect(res.body.data.organizer).toMatchObject({
        organizationName: 'Alice Events',
        status: 'APPROVED',
        eventCount: 0,
      });
      expect(res.body.data.bookingCount).toBe(1);
      expect(res.body.data.bookings[0]).toMatchObject({
        bookingRef: booking.bookingRef,
        status: 'CONFIRMED',
        event: { title: 'History Event' },
      });
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');

      const invalidId = await adminGet('/api/admin/users/not-an-id', admin.auth);
      expect(invalidId.status).toBe(400);
      const missing = await adminGet('/api/admin/users/64b000000000000000000999', admin.auth);
      expect(missing.status).toBe(404);
    });

    it('changes roles, suspends and reactivates users, and records activity', async () => {
      const admin = await createAdmin();
      const alice = await createUser({ name: 'Alice Sharma' });
      const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Organizer Owner' });
      const organizer = await createOrganizer(organizerUser.user._id);

      const suspended = await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({ isActive: false });
      expect(suspended.status).toBe(200);
      expect(suspended.body.message).toBe('User updated');
      expect(suspended.body.data.user.isActive).toBe(false);
      const stored = await User.findById(alice.user._id);
      expect(stored.isActive).toBe(false);
      expect(stored.refreshTokenHash).toBeUndefined();

      const loginDisabled = await request(app)
        .post('/api/auth/login')
        .send({ email: alice.user.email, password: 'Str0ngPass1' });
      expect(loginDisabled.status).toBe(403);

      const reactivated = await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({ isActive: true });
      expect(reactivated.status).toBe(200);
      expect(reactivated.body.data.user.isActive).toBe(true);

      const promoted = await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'ADMIN' });
      expect(promoted.status).toBe(200);
      expect(promoted.body.data.user.role).toBe('ADMIN');

      const logs = await AdminActivityLog.find({ targetId: String(alice.user._id) }).lean();
      expect(logs.map((log) => log.action).sort()).toEqual([
        'USER_REACTIVATED',
        'USER_ROLE_CHANGED',
        'USER_SUSPENDED',
      ]);
      const roleLog = logs.find((log) => log.action === 'USER_ROLE_CHANGED');
      expect(roleLog.metadata).toMatchObject({ fromRole: 'USER', toRole: 'ADMIN' });
      expect(JSON.stringify(logs)).not.toContain('passwordHash');

      const toOrganizer = await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'ORGANIZER' });
      expect(toOrganizer.status).toBe(400);

      const organizerRoleChange = await request(app)
        .patch(`/api/admin/users/${organizerUser.user._id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'USER' });
      expect(organizerRoleChange.status).toBe(400);
      expect((await Organizer.findById(organizer._id)).status).toBe('APPROVED');

      const emptyBody = await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({});
      expect(emptyBody.status).toBe(400);
      const badRole = await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'SUPERUSER' });
      expect(badRole.status).toBe(400);
      const badActive = await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({ isActive: 'false' });
      expect(badActive.status).toBe(400);
    });

    it('prevents self-demotion and protects the last active administrator', async () => {
      const admin = await createAdmin('Only Admin');

      const selfDemote = await request(app)
        .patch(`/api/admin/users/${admin.user._id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'USER' });
      expect(selfDemote.status).toBe(409);
      expect(selfDemote.body.message).toMatch(/at least one active administrator/i);
      const selfSuspend = await request(app)
        .patch(`/api/admin/users/${admin.user._id}`)
        .set('Authorization', admin.auth)
        .send({ isActive: false });
      expect(selfSuspend.status).toBe(409);

      const unchanged = await User.findById(admin.user._id);
      expect(unchanged.role).toBe('ADMIN');
      expect(unchanged.isActive).toBe(true);

      // With a second active admin, self-demotion is still blocked as a self action.
      const second = await createAdmin('Second Admin');
      const selfDemoteWithBackup = await request(app)
        .patch(`/api/admin/users/${admin.user._id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'USER' });
      expect(selfDemoteWithBackup.status).toBe(400);
      expect(selfDemoteWithBackup.body.message).toMatch(/cannot change your own role/i);

      // An admin may demote another admin while at least one active admin remains.
      const demoteOther = await request(app)
        .patch(`/api/admin/users/${second.user._id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'USER' });
      expect(demoteOther.status).toBe(200);
      expect(demoteOther.body.data.user.role).toBe('USER');

      // The demoted admin loses access at once (role comes from the database).
      const forbidden = await adminGet('/api/admin/stats', second.auth);
      expect(forbidden.status).toBe(403);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Organizer management                                                   */
  /* ---------------------------------------------------------------------- */

  describe('organizer management', () => {
    it('lists, filters, searches and shows organizer details with events', async () => {
      const admin = await createAdmin();
      const applicant = await createUser({ name: 'Pending Applicant' });
      const pending = await createPendingOrganizer(applicant.user, 'Pending Live');
      const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Nova Owner' });
      const approved = await createOrganizer(organizerUser.user._id, 'Nova Live');
      const event = await createEvent(approved._id, { title: 'Nova Event' });
      const rejectedUser = await createUser({ name: 'Rejected Applicant' });
      await Organizer.create({
        userId: rejectedUser.user._id,
        organizationName: 'Rejected Live',
        slug: unique('rejected-live'),
        contactEmail: 'rejected@example.com',
        contactPhone: '+91 98765 43210',
        status: 'REJECTED',
        rejectionReason: 'Incomplete details',
      });

      const all = await adminGet('/api/admin/organizers', admin.auth);
      expect(all.status).toBe(200);
      expect(all.body.data).toHaveLength(3);
      expect(all.body.meta.total).toBe(3);

      const pendingList = await adminGet('/api/admin/organizers?status=PENDING', admin.auth);
      expect(pendingList.body.data).toHaveLength(1);
      expect(pendingList.body.data[0].organizationName).toBe('Pending Live');
      expect(pendingList.body.data[0].user.email).toBe(applicant.user.email);
      expect(pendingList.body.data[0].eventCount).toBe(0);

      const approvedList = await adminGet('/api/admin/organizers?status=APPROVED', admin.auth);
      expect(approvedList.body.data).toHaveLength(1);
      expect(approvedList.body.data[0].eventCount).toBe(1);

      const byOrg = await adminGet('/api/admin/organizers?q=Nova', admin.auth);
      expect(byOrg.body.data).toHaveLength(1);
      const byUser = await adminGet('/api/admin/organizers?q=Applicant', admin.auth);
      expect(byUser.body.data).toHaveLength(2);
      const noMatch = await adminGet('/api/admin/organizers?q=zzzzzz', admin.auth);
      expect(noMatch.body.data).toHaveLength(0);

      const detail = await adminGet(`/api/admin/organizers/${approved._id}`, admin.auth);
      expect(detail.status).toBe(200);
      expect(detail.body.data.organizer).toMatchObject({
        organizationName: 'Nova Live',
        status: 'APPROVED',
        user: { name: 'Nova Owner' },
      });
      expect(detail.body.data.events).toHaveLength(1);
      expect(detail.body.data.events[0]).toMatchObject({
        title: 'Nova Event',
        _id: String(event._id),
      });
      expect(JSON.stringify(detail.body)).not.toContain('stripeAccountId');

      expect((await adminGet('/api/admin/organizers/bad-id', admin.auth)).status).toBe(400);
      expect(
        (await adminGet('/api/admin/organizers/64b000000000000000000999', admin.auth)).status
      ).toBe(404);
      expect((await adminGet('/api/admin/organizers?status=UNKNOWN', admin.auth)).status).toBe(400);
    });

    it('approves a pending organizer, grants ORGANIZER role, notifies and logs activity', async () => {
      const admin = await createAdmin();
      const applicant = await createUser({ name: 'Pending Applicant' });
      const pending = await createPendingOrganizer(applicant.user, 'Pending Live');

      const res = await request(app)
        .post(`/api/admin/organizers/${pending._id}/approve`)
        .set('Authorization', admin.auth);
      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Organizer approved');
      expect(res.body.data.organizer).toMatchObject({
        status: 'APPROVED',
        approvedBy: String(admin.user._id),
        rejectionReason: null,
      });
      const updatedUser = await User.findById(applicant.user._id);
      expect(updatedUser.role).toBe('ORGANIZER');
      const notification = await Notification.findOne({
        userId: applicant.user._id,
        type: 'ORGANIZER_APPROVED',
      });
      expect(notification).toBeTruthy();
      const log = await AdminActivityLog.findOne({ action: 'ORGANIZER_APPROVED' });
      expect(log).toMatchObject({
        targetType: 'ORGANIZER',
        targetId: String(pending._id),
        adminId: admin.user._id,
      });
      expect(log.metadata).toMatchObject({
        organizationName: 'Pending Live',
        previousStatus: 'PENDING',
      });

      const again = await request(app)
        .post(`/api/admin/organizers/${pending._id}/approve`)
        .set('Authorization', admin.auth);
      expect(again.status).toBe(409);
      expect(
        (await request(app).post('/api/admin/organizers/bad-id/approve').set('Authorization', admin.auth))
          .status
      ).toBe(400);
    });

    it('rejects an application with a required reason and keeps the USER role', async () => {
      const admin = await createAdmin();
      const applicant = await createUser({ name: 'Reject Applicant' });
      const pending = await createPendingOrganizer(applicant.user, 'Reject Live');

      const noReason = await request(app)
        .post(`/api/admin/organizers/${pending._id}/reject`)
        .set('Authorization', admin.auth)
        .send({});
      expect(noReason.status).toBe(400);

      const res = await request(app)
        .post(`/api/admin/organizers/${pending._id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Business details are incomplete' });
      expect(res.status).toBe(200);
      expect(res.body.data.organizer).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'Business details are incomplete',
      });
      const user = await User.findById(applicant.user._id);
      expect(user.role).toBe('USER');
      expect(
        await Notification.exists({ userId: applicant.user._id, type: 'ORGANIZER_REJECTED' })
      ).toBeTruthy();
      const log = await AdminActivityLog.findOne({ action: 'ORGANIZER_REJECTED' });
      expect(log.metadata).toMatchObject({
        reason: 'Business details are incomplete',
        previousStatus: 'PENDING',
      });

      const again = await request(app)
        .post(`/api/admin/organizers/${pending._id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Again' });
      expect(again.status).toBe(409);
    });

    it('suspends and restores an approved organizer while keeping the role', async () => {
      const admin = await createAdmin();
      const organizerUser = await createUser({ role: 'ORGANIZER', name: 'Nova Owner' });
      const organizer = await createOrganizer(organizerUser.user._id, 'Nova Live');

      const noReason = await request(app)
        .post(`/api/admin/organizers/${organizer._id}/suspend`)
        .set('Authorization', admin.auth)
        .send({});
      expect(noReason.status).toBe(400);

      const suspended = await request(app)
        .post(`/api/admin/organizers/${organizer._id}/suspend`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Policy violation' });
      expect(suspended.status).toBe(200);
      expect(suspended.body.data.organizer.status).toBe('SUSPENDED');
      expect((await User.findById(organizerUser.user._id)).role).toBe('ORGANIZER');
      expect(
        await Notification.exists({ userId: organizerUser.user._id, type: 'ORGANIZER_SUSPENDED' })
      ).toBeTruthy();

      const suspendAgain = await request(app)
        .post(`/api/admin/organizers/${organizer._id}/suspend`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Again' });
      expect(suspendAgain.status).toBe(409);

      const restored = await request(app)
        .post(`/api/admin/organizers/${organizer._id}/restore`)
        .set('Authorization', admin.auth);
      expect(restored.status).toBe(200);
      expect(restored.body.data.organizer.status).toBe('APPROVED');
      expect((await User.findById(organizerUser.user._id)).role).toBe('ORGANIZER');
      const actions = (await AdminActivityLog.find().lean()).map((log) => log.action).sort();
      expect(actions).toEqual(['ORGANIZER_RESTORED', 'ORGANIZER_SUSPENDED']);

      // A pending application cannot be suspended or restored.
      const applicant = await createUser();
      const pending = await createPendingOrganizer(applicant.user, 'Pending Live');
      const badSuspend = await request(app)
        .post(`/api/admin/organizers/${pending._id}/suspend`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Not approved yet' });
      expect(badSuspend.status).toBe(409);
      const badRestore = await request(app)
        .post(`/api/admin/organizers/${pending._id}/restore`)
        .set('Authorization', admin.auth);
      expect(badRestore.status).toBe(409);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Event management and moderation                                        */
  /* ---------------------------------------------------------------------- */

  describe('event management and moderation', () => {
    it('lists all events with status/category/organizer filters, search and pagination', async () => {
      const admin = await createAdmin();
      const owner1 = await createUser({ role: 'ORGANIZER', name: 'Owner One' });
      const org1 = await createOrganizer(owner1.user._id, 'Nova Live');
      const owner2 = await createUser({ role: 'ORGANIZER', name: 'Owner Two' });
      const org2 = await createOrganizer(owner2.user._id, 'Pulse Events');
      const published = await createEvent(org1._id, {
        title: 'Published Music',
        slug: unique('pub-music'),
        category: 'MUSIC',
      });
      const pending = await createEvent(org1._id, {
        title: 'Pending Tech',
        slug: unique('pend-tech'),
        category: 'TECH',
        status: 'PENDING_REVIEW',
      });
      const draft = await createEvent(org2._id, {
        title: 'Draft Comedy',
        slug: unique('draft-comedy'),
        category: 'COMEDY',
        status: 'DRAFT',
      });

      const all = await adminGet('/api/admin/events', admin.auth);
      expect(all.status).toBe(200);
      expect(all.body.data).toHaveLength(3);
      expect(all.body.meta.total).toBe(3);
      const listItem = all.body.data.find((event) => event._id === String(published._id));
      expect(listItem.organizer).toMatchObject({ organizationName: 'Nova Live' });
      expect(listItem.bookingStats).toMatchObject({ totalBookings: 0 });

      const pendingList = await adminGet('/api/admin/events?status=PENDING_REVIEW', admin.auth);
      expect(pendingList.body.data).toHaveLength(1);
      expect(pendingList.body.data[0]._id).toBe(String(pending._id));

      const techList = await adminGet('/api/admin/events?category=TECH', admin.auth);
      expect(techList.body.data).toHaveLength(1);

      const org2List = await adminGet(`/api/admin/events?organizerId=${org2._id}`, admin.auth);
      expect(org2List.body.data).toHaveLength(1);
      expect(org2List.body.data[0].title).toBe('Draft Comedy');

      const byTitle = await adminGet('/api/admin/events?q=Pending', admin.auth);
      expect(byTitle.body.data).toHaveLength(1);
      const byOrganizer = await adminGet('/api/admin/events?q=Pulse', admin.auth);
      expect(byOrganizer.body.data).toHaveLength(1);
      expect(byOrganizer.body.data[0]._id).toBe(String(draft._id));

      const paged = await adminGet('/api/admin/events?page=1&limit=2', admin.auth);
      expect(paged.body.data).toHaveLength(2);
      expect(paged.body.meta).toMatchObject({ total: 3, totalPages: 2 });

      const emptySearch = await adminGet('/api/admin/events?q=', admin.auth);
      expect(emptySearch.status).toBe(200);
      expect(emptySearch.body.data).toHaveLength(3);
      const longSearch = await adminGet(`/api/admin/events?q=${'a'.repeat(101)}`, admin.auth);
      expect(longSearch.status).toBe(400);
      expect((await adminGet('/api/admin/events?status=BOGUS', admin.auth)).status).toBe(400);
      expect((await adminGet('/api/admin/events?category=BOGUS', admin.auth)).status).toBe(400);
    });

    it('returns event details and real booking/payment statistics', async () => {
      const admin = await createAdmin();
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id, 'Nova Live');
      const event = await createEvent(organizer._id, {
        title: 'Stats Event',
        slug: unique('stats-event'),
      });
      const user = await createUser();
      const confirmed = await createBookingDoc({
        user: user.user,
        event,
        organizer,
        unitPrice: 100000,
        quantity: 2,
      });
      const cancelled = await createBookingDoc({
        user: user.user,
        event,
        organizer,
        status: 'CANCELLED',
        unitPrice: 50000,
      });
      await createBookingDoc({
        user: user.user,
        event,
        organizer,
        status: 'PENDING_PAYMENT',
        unitPrice: 30000,
      });
      await createPaymentDoc({
        booking: confirmed,
        amount: 200000,
        status: 'PARTIALLY_REFUNDED',
        amountRefunded: 50000,
      });
      await createPaymentDoc({ booking: cancelled, amount: 50000, status: 'REFUNDED', amountRefunded: 50000 });
      await createPaymentDoc({ booking: confirmed, amount: 70000, status: 'FAILED' });

      const res = await adminGet(`/api/admin/events/${event._id}`, admin.auth);
      expect(res.status).toBe(200);
      const { event: detail, stats } = res.body.data;
      expect(detail).toMatchObject({
        _id: String(event._id),
        title: 'Stats Event',
        description: event.description,
        organizer: { organizationName: 'Nova Live', contactEmail: 'hello@novalive.example' },
      });
      expect(detail.ticketTypes[0]).toHaveProperty('quantitySold', 0);
      expect(stats).toMatchObject({
        totalBookings: 3,
        confirmedBookings: 1,
        cancelledBookings: 1,
        pendingBookings: 1,
        ticketsSold: 2,
        paymentVolume: 250000,
        refunds: 100000,
        netRevenue: 150000,
      });

      expect((await adminGet('/api/admin/events/bad-id', admin.auth)).status).toBe(400);
      expect(
        (await adminGet('/api/admin/events/64b000000000000000000999', admin.auth)).status
      ).toBe(404);
    });

    it('approves and rejects pending events with notifications and activity logs', async () => {
      const admin = await createAdmin();
      const owner = await createUser({ role: 'ORGANIZER', name: 'Owner' });
      const organizer = await createOrganizer(owner.user._id, 'Nova Live');
      const toApprove = await createEvent(organizer._id, {
        title: 'Approve Me',
        slug: unique('approve-me'),
        status: 'PENDING_REVIEW',
      });
      const toReject = await createEvent(organizer._id, {
        title: 'Reject Me',
        slug: unique('reject-me'),
        status: 'PENDING_REVIEW',
      });
      const draft = await createEvent(organizer._id, {
        title: 'Still Draft',
        slug: unique('still-draft'),
        status: 'DRAFT',
      });

      const approved = await request(app)
        .post(`/api/admin/events/${toApprove._id}/approve`)
        .set('Authorization', admin.auth);
      expect(approved.status).toBe(200);
      expect(approved.body.message).toBe('Event approved');
      expect(approved.body.data.event).toMatchObject({
        status: 'PUBLISHED',
        rejectionReason: null,
      });
      expect(approved.body.data.event.publishedAt).toBeTruthy();
      const stored = await Event.findById(toApprove._id);
      expect(stored.status).toBe('PUBLISHED');
      expect(
        await Notification.exists({ userId: owner.user._id, type: 'EVENT_APPROVED' })
      ).toBeTruthy();
      expect(await AdminActivityLog.exists({ action: 'EVENT_APPROVED' })).toBeTruthy();

      const publicVisible = await request(app).get(`/api/events/${toApprove.slug}`);
      expect(publicVisible.status).toBe(200);

      const again = await request(app)
        .post(`/api/admin/events/${toApprove._id}/approve`)
        .set('Authorization', admin.auth);
      expect(again.status).toBe(409);
      const draftApprove = await request(app)
        .post(`/api/admin/events/${draft._id}/approve`)
        .set('Authorization', admin.auth);
      expect(draftApprove.status).toBe(409);

      const noReason = await request(app)
        .post(`/api/admin/events/${toReject._id}/reject`)
        .set('Authorization', admin.auth)
        .send({});
      expect(noReason.status).toBe(400);
      const rejected = await request(app)
        .post(`/api/admin/events/${toReject._id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Event details need correction' });
      expect(rejected.status).toBe(200);
      expect(rejected.body.data.event).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'Event details need correction',
      });
      expect(
        await Notification.exists({ userId: owner.user._id, type: 'EVENT_REJECTED' })
      ).toBeTruthy();
      const rejectLog = await AdminActivityLog.findOne({ action: 'EVENT_REJECTED' });
      expect(rejectLog.metadata).toMatchObject({ reason: 'Event details need correction' });

      const rejectAgain = await request(app)
        .post(`/api/admin/events/${toReject._id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Again' });
      expect(rejectAgain.status).toBe(409);
    });

    it('unpublishes events without active bookings but protects events with paid tickets', async () => {
      const admin = await createAdmin();
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id);
      const user = await createUser();
      const cleanEvent = await createEvent(organizer._id, {
        title: 'Clean Event',
        slug: unique('clean-event'),
        isFeatured: true,
      });
      const bookedEvent = await createEvent(organizer._id, {
        title: 'Booked Event',
        slug: unique('booked-event'),
      });

      const cleanRes = await request(app)
        .post(`/api/admin/events/${cleanEvent._id}/unpublish`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Temporarily hidden' });
      expect(cleanRes.status).toBe(200);
      expect(cleanRes.body.message).toBe('Event unpublished');
      expect(cleanRes.body.data.event).toMatchObject({ status: 'DRAFT', isFeatured: false });
      expect(await AdminActivityLog.exists({ action: 'EVENT_UNPUBLISHED' })).toBeTruthy();
      expect(
        await Notification.exists({ userId: owner.user._id, type: 'SYSTEM' })
      ).toBeTruthy();
      const publicAfter = await request(app).get(`/api/events/${cleanEvent.slug}`);
      expect(publicAfter.status).toBe(404);

      const confirmedBooking = await createBookingDoc({
        user: user.user,
        event: bookedEvent,
        organizer,
      });
      const ticketCodesBefore = confirmedBooking.attendees.map((a) => a.ticketCode);
      const blocked = await request(app)
        .post(`/api/admin/events/${bookedEvent._id}/unpublish`)
        .set('Authorization', admin.auth)
        .send({});
      expect(blocked.status).toBe(409);
      expect(blocked.body.message).toMatch(/active bookings/i);
      const eventAfter = await Event.findById(bookedEvent._id);
      expect(eventAfter.status).toBe('PUBLISHED');
      const bookingAfter = await Booking.findById(confirmedBooking._id);
      expect(bookingAfter.status).toBe('CONFIRMED');
      expect(bookingAfter.attendees.map((a) => a.ticketCode)).toEqual(ticketCodesBefore);

      const notPublished = await request(app)
        .post(`/api/admin/events/${cleanEvent._id}/unpublish`)
        .set('Authorization', admin.auth)
        .send({});
      expect(notPublished.status).toBe(409);
    });

    it('toggles featured status and deletes only safe draft/rejected events without bookings', async () => {
      const admin = await createAdmin();
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id);
      const user = await createUser();
      const published = await createEvent(organizer._id, {
        title: 'Featured Event',
        slug: unique('featured-event'),
      });
      const draft = await createEvent(organizer._id, {
        title: 'Draft Event',
        slug: unique('draft-event'),
        status: 'DRAFT',
      });
      const rejected = await createEvent(organizer._id, {
        title: 'Rejected Event',
        slug: unique('rejected-event'),
        status: 'REJECTED',
        rejectionReason: 'Bad dates',
      });
      const draftWithBooking = await createEvent(organizer._id, {
        title: 'Draft With Booking',
        slug: unique('draft-with-booking'),
        status: 'DRAFT',
      });
      await createBookingDoc({
        user: user.user,
        event: draftWithBooking,
        organizer,
        status: 'PENDING_PAYMENT',
      });

      const featured = await request(app)
        .patch(`/api/admin/events/${published._id}/feature`)
        .set('Authorization', admin.auth)
        .send({ isFeatured: true });
      expect(featured.status).toBe(200);
      expect(featured.body.data.event.isFeatured).toBe(true);
      expect(await AdminActivityLog.exists({ action: 'EVENT_FEATURED' })).toBeTruthy();
      const unfeatured = await request(app)
        .patch(`/api/admin/events/${published._id}/feature`)
        .set('Authorization', admin.auth)
        .send({ isFeatured: false });
      expect(unfeatured.status).toBe(200);
      expect(unfeatured.body.data.event.isFeatured).toBe(false);
      expect(await AdminActivityLog.exists({ action: 'EVENT_UNFEATURED' })).toBeTruthy();
      const badFeature = await request(app)
        .patch(`/api/admin/events/${published._id}/feature`)
        .set('Authorization', admin.auth)
        .send({ isFeatured: 'yes' });
      expect(badFeature.status).toBe(400);

      const deletePublished = await request(app)
        .delete(`/api/admin/events/${published._id}`)
        .set('Authorization', admin.auth);
      expect(deletePublished.status).toBe(409);

      const deleteDraftWithBooking = await request(app)
        .delete(`/api/admin/events/${draftWithBooking._id}`)
        .set('Authorization', admin.auth);
      expect(deleteDraftWithBooking.status).toBe(409);
      expect(await Event.exists({ _id: draftWithBooking._id })).toBeTruthy();

      const deleteDraft = await request(app)
        .delete(`/api/admin/events/${draft._id}`)
        .set('Authorization', admin.auth);
      expect(deleteDraft.status).toBe(200);
      expect(await Event.exists({ _id: draft._id })).toBeNull();

      const deleteRejected = await request(app)
        .delete(`/api/admin/events/${rejected._id}`)
        .set('Authorization', admin.auth);
      expect(deleteRejected.status).toBe(200);
      const deleteLogs = await AdminActivityLog.find({ action: 'EVENT_DELETED' }).lean();
      expect(deleteLogs).toHaveLength(2);
      expect(deleteLogs.map((log) => log.metadata.title).sort()).toEqual([
        'Draft Event',
        'Rejected Event',
      ]);
      expect(deleteLogs.every((log) => log.targetType === 'EVENT')).toBe(true);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Bookings, payments and refunds                                         */
  /* ---------------------------------------------------------------------- */

  describe('booking and payment oversight', () => {
    it('lists and searches all bookings with booking/payment filters and details', async () => {
      const admin = await createAdmin();
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id, 'Nova Live');
      const alice = await createUser({ name: 'Alice Sharma' });
      const bob = await createUser({ name: 'Bob Verma' });
      const event = await createEvent(organizer._id, { title: 'Oversight Event' });
      const otherEvent = await createEvent(organizer._id, {
        title: 'Other Event',
        slug: unique('other-event'),
      });

      const aliceBooking = await createBookingDoc({
        user: alice.user,
        event,
        organizer,
        status: 'CONFIRMED',
      });
      const alicePayment = await createPaymentDoc({
        booking: aliceBooking,
        status: 'SUCCEEDED',
        amount: 100000,
      });
      await Booking.updateOne({ _id: aliceBooking._id }, { $set: { paymentId: alicePayment._id } });
      const bobBooking = await createBookingDoc({
        user: bob.user,
        event: otherEvent,
        organizer,
        status: 'CANCELLED',
      });
      const bobPayment = await createPaymentDoc({
        booking: bobBooking,
        status: 'REFUNDED',
        amount: 100000,
        amountRefunded: 100000,
        refundRequired: true,
        refunds: [
          {
            providerRefundId: 're_admin_1',
            amount: 100000,
            reason: 'Cancelled',
            status: 'SUCCEEDED',
            createdBy: admin.user._id,
            createdAt: new Date(),
          },
        ],
      });

      const all = await adminGet('/api/admin/bookings', admin.auth);
      expect(all.status).toBe(200);
      expect(all.body.data).toHaveLength(2);
      const first = all.body.data.find((booking) => booking.bookingRef === aliceBooking.bookingRef);
      expect(first.user).toMatchObject({ name: 'Alice Sharma', email: alice.user.email });
      expect(first.payment).toMatchObject({ status: 'SUCCEEDED', amount: 100000 });
      expect(first).not.toHaveProperty('idempotencyKey');

      const byStatus = await adminGet('/api/admin/bookings?status=CONFIRMED', admin.auth);
      expect(byStatus.body.data).toHaveLength(1);
      expect(byStatus.body.data[0].bookingRef).toBe(aliceBooking.bookingRef);

      const byPaymentStatus = await adminGet('/api/admin/bookings?paymentStatus=SUCCEEDED', admin.auth);
      expect(byPaymentStatus.body.data).toHaveLength(1);
      expect(byPaymentStatus.body.data[0].bookingRef).toBe(aliceBooking.bookingRef);

      const byRef = await adminGet(`/api/admin/bookings?q=${aliceBooking.bookingRef}`, admin.auth);
      expect(byRef.body.data).toHaveLength(1);
      const byUserName = await adminGet('/api/admin/bookings?q=Bob', admin.auth);
      expect(byUserName.body.data).toHaveLength(1);
      expect(byUserName.body.data[0].bookingRef).toBe(bobBooking.bookingRef);
      const byUserEmail = await adminGet(
        `/api/admin/bookings?q=${encodeURIComponent(bob.user.email)}`,
        admin.auth
      );
      expect(byUserEmail.body.data).toHaveLength(1);
      const byEvent = await adminGet(`/api/admin/bookings?eventId=${event._id}`, admin.auth);
      expect(byEvent.body.data).toHaveLength(1);
      const byUser = await adminGet(`/api/admin/bookings?userId=${bob.user._id}`, admin.auth);
      expect(byUser.body.data).toHaveLength(1);

      const paged = await adminGet('/api/admin/bookings?page=1&limit=1', admin.auth);
      expect(paged.body.data).toHaveLength(1);
      expect(paged.body.meta).toMatchObject({ total: 2, totalPages: 2 });

      expect((await adminGet('/api/admin/bookings?status=BOGUS', admin.auth)).status).toBe(400);
      expect((await adminGet('/api/admin/bookings?paymentStatus=BOGUS', admin.auth)).status).toBe(400);
      expect((await adminGet('/api/admin/bookings?userId=bad-id', admin.auth)).status).toBe(400);

      const detail = await adminGet(`/api/admin/bookings/${bobBooking.bookingRef}`, admin.auth);
      expect(detail.status).toBe(200);
      const booking = detail.body.data.booking;
      expect(booking).toMatchObject({
        bookingRef: bobBooking.bookingRef,
        status: 'CANCELLED',
        user: { name: 'Bob Verma', email: bob.user.email },
        organizer: { organizationName: 'Nova Live' },
      });
      expect(booking.payments).toHaveLength(1);
      expect(booking.payments[0]).toMatchObject({
        _id: String(bobPayment._id),
        status: 'REFUNDED',
        amountRefunded: 100000,
        refundInProgress: false,
      });
      expect(booking.payments[0].refunds[0]).toMatchObject({
        providerRefundId: 're_admin_1',
        status: 'SUCCEEDED',
        createdBy: String(admin.user._id),
      });
      expect(JSON.stringify(detail.body)).not.toContain('processedWebhookEventIds');

      expect((await adminGet('/api/admin/bookings/BAD', admin.auth)).status).toBe(400);
      expect((await adminGet('/api/admin/bookings/BT-ZZZZZZ', admin.auth)).status).toBe(404);
    });

    it('lists payments with status/search/refundRequired filters and booking/user summaries', async () => {
      const admin = await createAdmin();
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id);
      const alice = await createUser({ name: 'Alice Sharma' });
      const bob = await createUser({ name: 'Bob Verma' });
      const event = await createEvent(organizer._id);
      const aliceBooking = await createBookingDoc({ user: alice.user, event, organizer });
      const bobBooking = await createBookingDoc({ user: bob.user, event, organizer });
      const successPayment = await createPaymentDoc({
        booking: aliceBooking,
        status: 'SUCCEEDED',
        amount: 120000,
      });
      await createPaymentDoc({
        booking: bobBooking,
        status: 'SUCCEEDED',
        amount: 80000,
        refundRequired: true,
      });
      await createPaymentDoc({ booking: aliceBooking, status: 'FAILED', amount: 120000 });

      const all = await adminGet('/api/admin/payments', admin.auth);
      expect(all.status).toBe(200);
      expect(all.body.data).toHaveLength(3);
      const successRow = all.body.data.find((payment) => payment._id === String(successPayment._id));
      expect(successRow.booking).toMatchObject({ bookingRef: aliceBooking.bookingRef });
      expect(successRow.user).toMatchObject({ name: 'Alice Sharma', email: alice.user.email });
      expect(successRow.refunds).toEqual([]);
      expect(successRow).not.toHaveProperty('processedWebhookEventIds');

      const succeeded = await adminGet('/api/admin/payments?status=SUCCEEDED', admin.auth);
      expect(succeeded.body.data).toHaveLength(2);
      const failed = await adminGet('/api/admin/payments?status=FAILED', admin.auth);
      expect(failed.body.data).toHaveLength(1);
      const flagged = await adminGet('/api/admin/payments?refundRequired=true', admin.auth);
      expect(flagged.body.data).toHaveLength(1);
      expect(flagged.body.data[0].booking.bookingRef).toBe(bobBooking.bookingRef);

      const byBookingRef = await adminGet(
        `/api/admin/payments?q=${aliceBooking.bookingRef}`,
        admin.auth
      );
      expect(byBookingRef.body.data).toHaveLength(2);
      const byUser = await adminGet('/api/admin/payments?q=Bob', admin.auth);
      expect(byUser.body.data).toHaveLength(1);
      const noMatch = await adminGet('/api/admin/payments?q=nobody-here', admin.auth);
      expect(noMatch.body.data).toHaveLength(0);

      expect((await adminGet('/api/admin/payments?status=NOPE', admin.auth)).status).toBe(400);
      expect((await adminGet('/api/admin/payments?refundRequired=maybe', admin.auth)).status).toBe(400);
    });

    it('processes an admin refund through the existing service and logs activity', async () => {
      const admin = await createAdmin('Admin User');
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id);
      const alice = await createUser({ name: 'Alice Sharma' });
      const event = await createEvent(organizer._id);
      const booking = await createBookingDoc({
        user: alice.user,
        event,
        organizer,
        status: 'CONFIRMED',
        unitPrice: 100000,
      });
      const payment = await createPaymentDoc({
        booking,
        status: 'SUCCEEDED',
        amount: 100000,
        refundRequired: true,
      });
      await Booking.updateOne({ _id: booking._id }, { $set: { paymentId: payment._id } });
      stripeService.createRefund.mockResolvedValueOnce({
        id: 're_admin_success',
        amount: 100000,
        status: 'succeeded',
      });

      const res = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Customer request' });
      expect(res.status).toBe(200);
      expect(res.body.data.payment).toMatchObject({
        status: 'REFUNDED',
        amountRefunded: 100000,
        refundRequired: false,
      });
      const [refundParams, refundOptions] = stripeService.createRefund.mock.calls[0];
      expect(refundParams).toMatchObject({ payment_intent: payment.providerPaymentIntentId, amount: 100000 });
      expect(refundOptions.idempotencyKey).toMatch(new RegExp(`^refund-${payment._id}-`));

      const storedBooking = await Booking.findById(booking._id);
      expect(storedBooking.status).toBe('REFUNDED');
      const log = await AdminActivityLog.findOne({ action: 'REFUND_PROCESSED' });
      expect(log).toMatchObject({
        targetType: 'PAYMENT',
        targetId: String(payment._id),
        adminId: admin.user._id,
      });
      expect(log.metadata).toMatchObject({
        paymentId: String(payment._id),
        bookingId: String(booking._id),
        amount: 100000,
        amountRefunded: 100000,
        status: 'REFUNDED',
        reason: 'Customer request',
      });
      expect(JSON.stringify(log.metadata)).not.toMatch(/card|secret|token|password/i);
    });

    it('never marks a payment refunded when Stripe fails, and records no refund activity', async () => {
      const admin = await createAdmin();
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id);
      const alice = await createUser();
      const event = await createEvent(organizer._id);
      const booking = await createBookingDoc({ user: alice.user, event, organizer });
      const payment = await createPaymentDoc({ booking, status: 'SUCCEEDED', amount: 100000 });
      await Booking.updateOne({ _id: booking._id }, { $set: { paymentId: payment._id } });
      stripeService.createRefund.mockRejectedValueOnce(new Error('Stripe unavailable'));

      const res = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Retry later' });
      expect(res.status).toBe(502);
      const stored = await Payment.findById(payment._id);
      expect(stored.status).toBe('SUCCEEDED');
      expect(stored.amountRefunded).toBe(0);
      expect(stored.refundInProgress).toBe(false);
      expect(stored.refunds).toHaveLength(0);
      expect((await Booking.findById(booking._id)).status).toBe('CONFIRMED');
      expect(await AdminActivityLog.exists({ action: 'REFUND_PROCESSED' })).toBeNull();
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Activity log                                                           */
  /* ---------------------------------------------------------------------- */

  describe('activity log', () => {
    it('lists admin activity with admin details, filters, pagination and no sensitive metadata', async () => {
      const admin = await createAdmin('Admin User');
      const alice = await createUser({ name: 'Alice Sharma' });
      const owner = await createUser({ role: 'ORGANIZER' });
      const organizer = await createOrganizer(owner.user._id, 'Nova Live');
      const event = await createEvent(organizer._id, {
        title: 'Activity Event',
        slug: unique('activity-event'),
      });

      const empty = await adminGet('/api/admin/activity', admin.auth);
      expect(empty.status).toBe(200);
      expect(empty.body.data).toEqual([]);
      expect(empty.body.meta).toMatchObject({ total: 0, totalPages: 0 });

      await request(app)
        .patch(`/api/admin/users/${alice.user._id}`)
        .set('Authorization', admin.auth)
        .send({ isActive: false });
      await request(app)
        .patch(`/api/admin/events/${event._id}/feature`)
        .set('Authorization', admin.auth)
        .send({ isFeatured: true });
      await request(app)
        .post(`/api/admin/organizers/${organizer._id}/suspend`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Audit check' });

      const all = await adminGet('/api/admin/activity', admin.auth);
      expect(all.status).toBe(200);
      expect(all.body.data).toHaveLength(3);
      expect(all.body.data[0].action).toBe('ORGANIZER_SUSPENDED');
      expect(all.body.data[0].admin).toMatchObject({
        _id: String(admin.user._id),
        name: 'Admin User',
        email: admin.user.email,
      });
      expect(all.body.data[0].metadata).toMatchObject({ reason: 'Audit check' });
      expect(all.body.data.every((item) => item.createdAt)).toBe(true);

      const byAction = await adminGet('/api/admin/activity?action=USER_SUSPENDED', admin.auth);
      expect(byAction.body.data).toHaveLength(1);
      expect(byAction.body.data[0].targetId).toBe(String(alice.user._id));
      const byTarget = await adminGet('/api/admin/activity?targetType=EVENT', admin.auth);
      expect(byTarget.body.data).toHaveLength(1);
      expect(byTarget.body.data[0].action).toBe('EVENT_FEATURED');

      const paged = await adminGet('/api/admin/activity?page=1&limit=2', admin.auth);
      expect(paged.body.data).toHaveLength(2);
      expect(paged.body.meta).toMatchObject({ total: 3, totalPages: 2 });

      const serialized = JSON.stringify(all.body);
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('refreshToken');
      expect(serialized).not.toContain('$2b$');
      expect((await adminGet('/api/admin/activity?action=BOGUS', admin.auth)).status).toBe(400);
      expect((await adminGet('/api/admin/activity?targetType=BOGUS', admin.auth)).status).toBe(400);
    });
  });
});
