import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';
import {
  createEvent,
  createOrganizer,
  createUser,
  hour,
  makeTier,
  tierByName,
  unique,
} from './helpers/fixtures.js';
import {
  Booking,
  Coupon,
  Event,
  Notification,
  Organizer,
  Payment,
  User,
} from '../src/models/index.js';

const app = createApp();

let organizerUser;
let organizer;
let alice;
let bob;
let event;
let generalId;

async function book(auth, { eventId = event._id, tierId = generalId, quantity = 1 } = {}) {
  const res = await request(app)
    .post('/api/bookings')
    .set('Authorization', auth)
    .set('Idempotency-Key', unique('dash-idem'))
    .send({ eventId, items: [{ ticketTypeId: tierId, quantity }] });
  expect(res.status).toBe(201);
  return res.body.data.booking;
}

async function makeEvent(title, overrides = {}) {
  const created = await createEvent(organizer._id, {
    slug: unique('dash-event'),
    title,
    ticketTypes: [
      makeTier({ name: 'General', quantityTotal: 20, maxPerBooking: 10 }),
    ],
    ...overrides,
  });
  return { event: created, tierId: String(tierByName(created, 'General')._id) };
}

async function addNotification(user, overrides = {}) {
  return Notification.create({
    userId: user._id,
    type: 'BOOKING_CONFIRMED',
    title: 'Booking confirmed',
    message: 'Your booking is confirmed.',
    ...overrides,
  });
}

describe('User dashboard API (Phase 6)', () => {
  beforeAll(async () => {
    await startTestDb();
    await Promise.all([
      User.init(),
      Organizer.init(),
      Event.init(),
      Booking.init(),
      Payment.init(),
      Coupon.init(),
      Notification.init(),
    ]);
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    organizerUser = await createUser({ role: 'ORGANIZER', name: 'Nova Live Owner' });
    organizer = await createOrganizer(organizerUser.user._id, 'Nova Live');
    alice = await createUser({ name: 'Alice Sharma' });
    bob = await createUser({ name: 'Bob Verma' });
    event = await createEvent(organizer._id, {
      ticketTypes: [makeTier({ name: 'General', quantityTotal: 20, maxPerBooking: 10 })],
    });
    generalId = String(tierByName(event, 'General')._id);
  });

  describe('authentication and authorization', () => {
    it('rejects unauthenticated dashboard and notification requests with 401', async () => {
      const fakeId = '64b000000000000000000999';
      const calls = [
        request(app).get('/api/users/me/stats'),
        request(app).get('/api/bookings/me'),
        request(app).get('/api/notifications/me'),
        request(app).get('/api/notifications/me/unread-count'),
        request(app).patch('/api/notifications/me/read-all'),
        request(app).patch(`/api/notifications/${fakeId}/read`),
        request(app).delete(`/api/notifications/${fakeId}`),
      ];
      const responses = await Promise.all(calls);
      for (const res of responses) {
        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
      }
    });

    it('never accepts a userId from the query or body to read another user’s data', async () => {
      await book(bob.auth);
      await addNotification(bob.user);

      const stats = await request(app)
        .get(`/api/users/me/stats?userId=${bob.user._id}`)
        .set('Authorization', alice.auth);
      expect(stats.status).toBe(200);
      expect(stats.body.data.stats.totalBookings).toBe(0);

      const bookings = await request(app)
        .get(`/api/bookings/me?userId=${bob.user._id}`)
        .set('Authorization', alice.auth);
      expect(bookings.status).toBe(200);
      expect(bookings.body.data).toHaveLength(0);

      const notes = await request(app)
        .get(`/api/notifications/me?userId=${bob.user._id}`)
        .set('Authorization', alice.auth);
      expect(notes.status).toBe(200);
      expect(notes.body.data).toHaveLength(0);
    });
  });

  describe('GET /api/users/me/stats', () => {
    it('returns an empty dashboard state for a new user with profile completion', async () => {
      const res = await request(app)
        .get('/api/users/me/stats')
        .set('Authorization', alice.auth);

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Dashboard stats fetched');
      expect(res.body.data.stats).toEqual({
        totalBookings: 0,
        upcomingEvents: 0,
        completedEvents: 0,
        cancelledBookings: 0,
        pendingBookings: 0,
      });
      expect(res.body.data.recentBookings).toEqual([]);
      expect(res.body.data.profileCompletion).toMatchObject({
        completed: 2,
        total: 5,
        percent: 40,
      });
      expect(res.body.data.profileCompletion.missing.map((item) => item.key)).toEqual(
        expect.arrayContaining(['phone', 'avatarUrl', 'isEmailVerified'])
      );
      expect(res.text).not.toMatch(/passwordHash|refreshToken|tokenVersion/);
    });

    it('calculates counts only from the signed-in user’s actual bookings', async () => {
      const events = await Promise.all([
        makeEvent('Upcoming One'),
        makeEvent('Upcoming Two'),
        makeEvent('Completed Night'),
        makeEvent('Cancelled Night'),
        makeEvent('Pending Night'),
        makeEvent('Bob Night'),
      ]);

      // Alice: two upcoming confirmed, one completed, one cancelled, one pending.
      const upcomingOne = await book(alice.auth, {
        eventId: events[0].event._id,
        tierId: events[0].tierId,
      });
      await Booking.updateOne({ _id: upcomingOne._id }, { $set: { status: 'CONFIRMED' } });
      const upcomingTwo = await book(alice.auth, {
        eventId: events[1].event._id,
        tierId: events[1].tierId,
      });
      await Booking.updateOne({ _id: upcomingTwo._id }, { $set: { status: 'CONFIRMED' } });

      const completed = await book(alice.auth, {
        eventId: events[2].event._id,
        tierId: events[2].tierId,
      });
      const pastStart = new Date(Date.now() - 2 * hour);
      const pastEnd = new Date(Date.now() - hour);
      await Booking.updateOne(
        { _id: completed._id },
        {
          $set: {
            status: 'CONFIRMED',
            'eventSnapshot.startDate': pastStart,
            'eventSnapshot.endDate': pastEnd,
          },
        }
      );

      const cancelled = await book(alice.auth, {
        eventId: events[3].event._id,
        tierId: events[3].tierId,
      });
      const cancelRes = await request(app)
        .post(`/api/bookings/${cancelled.bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      expect(cancelRes.status).toBe(200);

      const pending = await book(alice.auth, {
        eventId: events[4].event._id,
        tierId: events[4].tierId,
      });
      expect(pending.status).toBe('PENDING_PAYMENT');

      // Bob has one confirmed booking and must not appear in Alice's counts.
      const bobBooking = await book(bob.auth, {
        eventId: events[5].event._id,
        tierId: events[5].tierId,
      });
      await Booking.updateOne({ _id: bobBooking._id }, { $set: { status: 'CONFIRMED' } });

      const aliceStats = await request(app)
        .get('/api/users/me/stats')
        .set('Authorization', alice.auth);
      expect(aliceStats.status).toBe(200);
      expect(aliceStats.body.data.stats).toEqual({
        totalBookings: 5,
        upcomingEvents: 2,
        completedEvents: 1,
        cancelledBookings: 1,
        pendingBookings: 1,
      });
      expect(aliceStats.body.data.recentBookings).toHaveLength(5);
      expect(aliceStats.body.data.recentBookings[0]).toHaveProperty('bookingRef');
      expect(aliceStats.body.data.recentBookings[0]).toHaveProperty('event.title');
      expect(aliceStats.body.data.recentBookings[0]).not.toHaveProperty('userId');

      const bobStats = await request(app)
        .get('/api/users/me/stats')
        .set('Authorization', bob.auth);
      expect(bobStats.body.data.stats).toEqual({
        totalBookings: 1,
        upcomingEvents: 1,
        completedEvents: 0,
        cancelledBookings: 0,
        pendingBookings: 0,
      });
      expect(bobStats.body.data.recentBookings).toHaveLength(1);
      expect(bobStats.body.data.recentBookings[0].bookingRef).toBe(bobBooking.bookingRef);
    });

    it('returns at most five recent bookings, newest first', async () => {
      for (let i = 0; i < 7; i += 1) {
        const created = await makeEvent(`Recent Event ${i}`);
        await book(alice.auth, { eventId: created.event._id, tierId: created.tierId });
      }

      const res = await request(app)
        .get('/api/users/me/stats')
        .set('Authorization', alice.auth);
      expect(res.status).toBe(200);
      expect(res.body.data.stats.totalBookings).toBe(7);
      expect(res.body.data.recentBookings).toHaveLength(5);
      const createdAtValues = res.body.data.recentBookings.map((item) =>
        new Date(item.createdAt).getTime()
      );
      expect([...createdAtValues].sort((a, b) => b - a)).toEqual(createdAtValues);
    });
  });

  describe('GET /api/bookings/me — dashboard filters and search', () => {
    let upcomingRef;
    let completedRef;
    let cancelledRef;
    let pendingRef;

    beforeEach(async () => {
      const upcomingEvent = await makeEvent('Alpha Rock Festival');
      const upcomingBooking = await book(alice.auth, {
        eventId: upcomingEvent.event._id,
        tierId: upcomingEvent.tierId,
      });
      await Booking.updateOne({ _id: upcomingBooking._id }, { $set: { status: 'CONFIRMED' } });
      upcomingRef = upcomingBooking.bookingRef;

      const completedEvent = await makeEvent('Beta Jazz Evening');
      const completedBooking = await book(alice.auth, {
        eventId: completedEvent.event._id,
        tierId: completedEvent.tierId,
      });
      await Booking.updateOne(
        { _id: completedBooking._id },
        {
          $set: {
            status: 'CONFIRMED',
            'eventSnapshot.startDate': new Date(Date.now() - 2 * hour),
            'eventSnapshot.endDate': new Date(Date.now() - hour),
          },
        }
      );
      completedRef = completedBooking.bookingRef;

      const cancelledEvent = await makeEvent('Gamma Comedy Show');
      const cancelledBooking = await book(alice.auth, {
        eventId: cancelledEvent.event._id,
        tierId: cancelledEvent.tierId,
      });
      await request(app)
        .post(`/api/bookings/${cancelledBooking.bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      cancelledRef = cancelledBooking.bookingRef;

      const pendingEvent = await makeEvent('Delta Tech Meetup');
      const pendingBooking = await book(alice.auth, {
        eventId: pendingEvent.event._id,
        tierId: pendingEvent.tierId,
      });
      pendingRef = pendingBooking.bookingRef;

      // Another user's booking with a similar title must never leak into Alice's list.
      const bobEvent = await makeEvent('Alpha Rock Festival');
      await book(bob.auth, { eventId: bobEvent.event._id, tierId: bobEvent.tierId });
    });

    it('filters by upcoming, completed, cancelled, pending and all', async () => {
      const cases = [
        ['upcoming', [upcomingRef]],
        ['completed', [completedRef]],
        ['cancelled', [cancelledRef]],
        ['pending', [pendingRef]],
        ['all', null],
      ];

      for (const [filter, expectedRefs] of cases) {
        const res = await request(app)
          .get(`/api/bookings/me?filter=${filter}`)
          .set('Authorization', alice.auth);
        expect(res.status).toBe(200);
        if (expectedRefs) {
          expect(res.body.data.map((item) => item.bookingRef)).toEqual(expectedRefs);
          expect(res.body.meta.total).toBe(1);
        } else {
          expect(res.body.data).toHaveLength(4);
          expect(res.body.meta.total).toBe(4);
        }
      }
    });

    it('searches by event name or booking reference for the signed-in user only', async () => {
      const byTitle = await request(app)
        .get('/api/bookings/me?q=alpha')
        .set('Authorization', alice.auth);
      expect(byTitle.status).toBe(200);
      expect(byTitle.body.data.map((item) => item.bookingRef)).toEqual([upcomingRef]);

      const byRef = await request(app)
        .get(`/api/bookings/me?q=${encodeURIComponent(upcomingRef.toLowerCase())}`)
        .set('Authorization', alice.auth);
      expect(byRef.status).toBe(200);
      expect(byRef.body.data.map((item) => item.bookingRef)).toEqual([upcomingRef]);

      const combined = await request(app)
        .get('/api/bookings/me?filter=completed&q=beta')
        .set('Authorization', alice.auth);
      expect(combined.status).toBe(200);
      expect(combined.body.data.map((item) => item.bookingRef)).toEqual([completedRef]);

      // Regex characters are treated as plain text, not a pattern.
      const injection = await request(app)
        .get('/api/bookings/me?q=.*')
        .set('Authorization', alice.auth);
      expect(injection.status).toBe(200);
      expect(injection.body.data).toHaveLength(0);

      // Bob's booking is not visible through Alice's search.
      const bobSearch = await request(app)
        .get('/api/bookings/me?q=Delta')
        .set('Authorization', bob.auth);
      expect(bobSearch.status).toBe(200);
      expect(bobSearch.body.data).toHaveLength(0);
    });

    it('validates filter and search query parameters', async () => {
      const badFilter = await request(app)
        .get('/api/bookings/me?filter=archived')
        .set('Authorization', alice.auth);
      expect(badFilter.status).toBe(400);

      const longQuery = await request(app)
        .get(`/api/bookings/me?q=${'a'.repeat(101)}`)
        .set('Authorization', alice.auth);
      expect(longQuery.status).toBe(400);

      const emptyQuery = await request(app)
        .get('/api/bookings/me?q=')
        .set('Authorization', alice.auth);
      expect(emptyQuery.status).toBe(200);
      expect(emptyQuery.body.data).toHaveLength(4);
    });

    it('keeps other users’ bookings hidden from detail and cancel routes', async () => {
      const detail = await request(app)
        .get(`/api/bookings/${upcomingRef}`)
        .set('Authorization', bob.auth);
      expect(detail.status).toBe(404);

      const cancel = await request(app)
        .post(`/api/bookings/${upcomingRef}/cancel`)
        .set('Authorization', bob.auth)
        .send({});
      expect(cancel.status).toBe(404);
    });
  });

  describe('/api/notifications', () => {
    it('lists only own notifications with unread filtering and pagination', async () => {
      await addNotification(alice.user, { title: 'First notice' });
      await addNotification(alice.user, { title: 'Second notice', isRead: true });
      await addNotification(alice.user, { title: 'Third notice' });
      await addNotification(bob.user, { title: 'Bob notice' });

      const list = await request(app)
        .get('/api/notifications/me')
        .set('Authorization', alice.auth);
      expect(list.status).toBe(200);
      expect(list.body.message).toBe('Notifications fetched');
      expect(list.body.data).toHaveLength(3);
      expect(list.body.meta).toMatchObject({ page: 1, limit: 12, total: 3, totalPages: 1 });
      expect(list.body.data.map((item) => item.title)).not.toContain('Bob notice');
      expect(list.body.data[0]).toMatchObject({
        type: 'BOOKING_CONFIRMED',
        title: expect.any(String),
        message: expect.any(String),
        isRead: expect.any(Boolean),
      });
      expect(list.body.data[0]).not.toHaveProperty('userId');
      expect(list.body.data[0]).not.toHaveProperty('metadata');
      expect(list.text).not.toMatch(/passwordHash|refreshToken/);

      const unread = await request(app)
        .get('/api/notifications/me?unreadOnly=true')
        .set('Authorization', alice.auth);
      expect(unread.status).toBe(200);
      expect(unread.body.data).toHaveLength(2);
      expect(unread.body.data.every((item) => item.isRead === false)).toBe(true);

      const paged = await request(app)
        .get('/api/notifications/me?limit=1&page=2')
        .set('Authorization', alice.auth);
      expect(paged.status).toBe(200);
      expect(paged.body.data).toHaveLength(1);
      expect(paged.body.meta).toMatchObject({ page: 2, limit: 1, total: 3, totalPages: 3 });

      const invalid = await request(app)
        .get('/api/notifications/me?unreadOnly=maybe')
        .set('Authorization', alice.auth);
      expect(invalid.status).toBe(400);
    });

    it('returns the unread count for the signed-in user only', async () => {
      await addNotification(alice.user);
      await addNotification(alice.user, { isRead: true });
      await addNotification(bob.user);

      const aliceCount = await request(app)
        .get('/api/notifications/me/unread-count')
        .set('Authorization', alice.auth);
      expect(aliceCount.status).toBe(200);
      expect(aliceCount.body.data).toEqual({ count: 1 });

      const bobCount = await request(app)
        .get('/api/notifications/me/unread-count')
        .set('Authorization', bob.auth);
      expect(bobCount.body.data).toEqual({ count: 1 });
    });

    it('marks one notification read for the owner and returns 404 for other users', async () => {
      const own = await addNotification(alice.user, { title: 'Own notice' });
      const bobs = await addNotification(bob.user);

      const read = await request(app)
        .patch(`/api/notifications/${own._id}/read`)
        .set('Authorization', alice.auth);
      expect(read.status).toBe(200);
      expect(read.body.message).toBe('Notification marked as read');
      expect(read.body.data.notification).toMatchObject({
        _id: String(own._id),
        isRead: true,
      });
      expect(read.body.data.notification.readAt).toBeTruthy();
      expect((await Notification.findById(own._id)).isRead).toBe(true);

      const wrongOwner = await request(app)
        .patch(`/api/notifications/${own._id}/read`)
        .set('Authorization', bob.auth);
      expect(wrongOwner.status).toBe(404);
      expect(wrongOwner.body.message).toBe('Notification not found');
      expect((await Notification.findById(bobs._id)).isRead).toBe(false);

      const invalidId = await request(app)
        .patch('/api/notifications/not-an-id/read')
        .set('Authorization', alice.auth);
      expect(invalidId.status).toBe(400);

      const unknown = await request(app)
        .patch('/api/notifications/64b000000000000000000999/read')
        .set('Authorization', alice.auth);
      expect(unknown.status).toBe(404);
    });

    it('marks all own notifications read without touching other users', async () => {
      await addNotification(alice.user);
      await addNotification(alice.user);
      const bobs = await addNotification(bob.user);

      const res = await request(app)
        .patch('/api/notifications/me/read-all')
        .set('Authorization', alice.auth);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ modifiedCount: 2 });

      const count = await request(app)
        .get('/api/notifications/me/unread-count')
        .set('Authorization', alice.auth);
      expect(count.body.data).toEqual({ count: 0 });

      const stillUnread = await request(app)
        .get('/api/notifications/me/unread-count')
        .set('Authorization', bob.auth);
      expect(stillUnread.body.data).toEqual({ count: 1 });
      expect((await Notification.findById(bobs._id)).isRead).toBe(false);

      const again = await request(app)
        .patch('/api/notifications/me/read-all')
        .set('Authorization', alice.auth);
      expect(again.body.data).toEqual({ modifiedCount: 0 });
    });

    it('deletes only own notifications', async () => {
      const own = await addNotification(alice.user);
      const bobs = await addNotification(bob.user);

      const wrongOwner = await request(app)
        .delete(`/api/notifications/${own._id}`)
        .set('Authorization', bob.auth);
      expect(wrongOwner.status).toBe(404);
      expect(await Notification.findById(own._id)).toBeTruthy();

      const deleted = await request(app)
        .delete(`/api/notifications/${own._id}`)
        .set('Authorization', alice.auth);
      expect(deleted.status).toBe(200);
      expect(deleted.body.message).toBe('Notification deleted');
      expect(await Notification.findById(own._id)).toBeNull();
      expect(await Notification.findById(bobs._id)).toBeTruthy();

      const repeat = await request(app)
        .delete(`/api/notifications/${own._id}`)
        .set('Authorization', alice.auth);
      expect(repeat.status).toBe(404);

      const invalidId = await request(app)
        .delete('/api/notifications/nope')
        .set('Authorization', alice.auth);
      expect(invalidId.status).toBe(400);
    });
  });
});
