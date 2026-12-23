import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';
import {
  createAdmin,
  createEvent,
  createOrganizer,
  createUser,
  day,
  hour,
  makeTier,
  tierByName,
  unique,
} from './helpers/fixtures.js';
import { Booking, Coupon, Event, Notification, Organizer, Payment, User } from '../src/models/index.js';
import { expireBookingById, expireHolds } from '../src/services/booking.service.js';
import { env } from '../src/config/env.js';

const app = createApp();

let organizerUser;
let organizer;
let alice;
let bob;
let event;
let generalId;
let vipId;

async function book({ auth, eventId = event._id, items, ...extra }) {
  const requestBuilder = request(app).post('/api/bookings').set('Authorization', auth);
  if (extra.idempotencyKey !== null) {
    requestBuilder.set('Idempotency-Key', extra.idempotencyKey || unique('idem'));
  }
  delete extra.idempotencyKey;
  return requestBuilder.send({ eventId, items, ...extra });
}

function general(qty = 1) {
  return [{ ticketTypeId: generalId, quantity: qty }];
}

describe('Booking API (Phase 5)', () => {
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
    event = await createEvent(organizer._id);
    generalId = String(tierByName(event, 'General')._id);
    vipId = String(tierByName(event, 'VIP')._id);
  });

  describe('POST /api/bookings', () => {
    it('creates a pending reservation with server-calculated totals and a 10-minute hold', async () => {
      const before = Date.now();
      const res = await book({
        auth: alice.auth,
        items: general(2),
        // Tampered fields must be ignored (stripped by validation).
        totalAmount: 1,
        subtotalAmount: 1,
        discountAmount: 999999,
        status: 'CONFIRMED',
        userId: String(bob.user._id),
        unitPrice: 1,
      });

      expect(res.status).toBe(201);
      expect(res.body.message).toBe('Tickets reserved. Complete payment before the hold expires.');
      const booking = res.body.data.booking;
      expect(booking.bookingRef).toMatch(/^BT-[A-Z0-9]{6}$/);
      expect(booking.status).toBe('PENDING_PAYMENT');
      expect(booking.subtotalAmount).toBe(200000);
      expect(booking.discountAmount).toBe(0);
      expect(booking.platformFeeAmount).toBe(0);
      expect(booking.totalAmount).toBe(200000);
      expect(booking.currency).toBe('INR');
      expect(booking.items).toEqual([
        { ticketTypeId: generalId, name: 'General', unitPrice: 100000, quantity: 2, subtotal: 200000 },
      ]);
      expect(booking.event.title).toBe('Test Music Night');
      expect(booking.attendees).toEqual([]);
      expect(booking.expiresAt).toBeTruthy();

      const holdMs = new Date(booking.expiresAt).getTime() - before;
      expect(holdMs).toBeGreaterThan((env.HOLD_EXPIRY_MINUTES - 1) * 60 * 1000);
      expect(holdMs).toBeLessThanOrEqual(env.HOLD_EXPIRY_MINUTES * 60 * 1000 + 5000);

      // Stored under the signed-in user, never the spoofed userId.
      const stored = await Booking.findOne({ bookingRef: booking.bookingRef });
      expect(String(stored.userId)).toBe(String(alice.user._id));

      // Stock reserved atomically.
      const updated = await Event.findById(event._id);
      expect(tierByName(updated, 'General').quantitySold).toBe(2);
      expect(tierByName(updated, 'VIP').quantitySold).toBe(0);
    });

    it('stores attendee details for each ticket and defaults missing names to the user name', async () => {
      const res = await book({
        auth: alice.auth,
        items: general(2),
        attendees: [
          { name: 'Alice Sharma', email: 'ALICE@Example.com' },
          { email: 'friend@example.com' },
        ],
      });

      expect(res.status).toBe(201);
      const stored = await Booking.findOne({ bookingRef: res.body.data.booking.bookingRef }).lean();
      expect(stored.attendees).toEqual([
        { name: 'Alice Sharma', email: 'alice@example.com' },
        { name: 'Alice Sharma', email: 'friend@example.com' },
      ]);

      const mismatch = await book({
        auth: alice.auth,
        items: general(2),
        attendees: [{ name: 'Only One' }],
      });
      expect(mismatch.status).toBe(400);
      expect(mismatch.body.errors[0].field).toBe('attendees');

      const invalidEmail = await book({
        auth: alice.auth,
        items: general(1),
        attendees: [{ name: 'A', email: 'not-an-email' }],
      });
      expect(invalidEmail.status).toBe(400);
    });

    it('rejects a ticket tier that does not belong to the event', async () => {
      const otherEvent = await createEvent(organizer._id);
      const otherTierId = String(tierByName(otherEvent, 'General')._id);

      const res = await book({
        auth: alice.auth,
        items: [{ ticketTypeId: otherTierId, quantity: 1 }],
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Invalid ticket tier');

      const missing = await book({
        auth: alice.auth,
        items: [{ ticketTypeId: '64b000000000000000000000', quantity: 1 }],
      });
      expect(missing.status).toBe(400);
      expect(missing.body.message).toBe('Invalid ticket tier');

      const duplicateTier = await book({
        auth: alice.auth,
        items: [
          { ticketTypeId: generalId, quantity: 1 },
          { ticketTypeId: generalId, quantity: 1 },
        ],
      });
      expect(duplicateTier.status).toBe(400);
    });

    it('rejects insufficient inventory without changing stock', async () => {
      const res = await book({
        auth: alice.auth,
        items: [{ ticketTypeId: vipId, quantity: 2 }],
      });
      expect(res.status).toBe(201);

      const second = await book({ auth: bob.auth, items: [{ ticketTypeId: vipId, quantity: 1 }] });
      expect(second.status).toBe(409);
      expect(second.body.message).toBe('Tickets are sold out or not available');
      expect(second.body.errors[0].field).toBe('items');

      const updated = await Event.findById(event._id);
      expect(tierByName(updated, 'VIP').quantitySold).toBe(2);
    });

    it('rejects quantities above the tier maximum and invalid quantities', async () => {
      const tooMany = await book({ auth: alice.auth, items: general(5) });
      expect(tooMany.status).toBe(400);

      const zero = await book({ auth: alice.auth, items: general(0) });
      expect(zero.status).toBe(400);

      const overItemMax = await book({
        auth: alice.auth,
        items: [{ ticketTypeId: generalId, quantity: 11 }],
      });
      expect(overItemMax.status).toBe(400);
      expect((await Event.findById(event._id)).ticketTypes[0].quantitySold).toBe(0);
    });

    it('is all-or-nothing across multiple tiers (compensates the first reservation)', async () => {
      // General has 5, VIP only 2. Ask for 4 General + 2 VIP after VIP is partly sold.
      const pre = await book({ auth: bob.auth, items: [{ ticketTypeId: vipId, quantity: 1 }] });
      expect(pre.status).toBe(201);

      const res = await book({
        auth: alice.auth,
        items: [
          { ticketTypeId: generalId, quantity: 4 },
          { ticketTypeId: vipId, quantity: 2 },
        ],
      });
      expect(res.status).toBe(409);

      const updated = await Event.findById(event._id);
      expect(tierByName(updated, 'General').quantitySold).toBe(0);
      expect(tierByName(updated, 'VIP').quantitySold).toBe(1);
    });

    it('prevents overselling under concurrent requests', async () => {
      const limited = await createEvent(organizer._id, {
        slug: unique('limited'),
        ticketTypes: [
          makeTier({ name: 'General', price: 50000, quantityTotal: 5, maxPerBooking: 2 }),
        ],
      });
      const tierId = String(tierByName(limited, 'General')._id);

      const users = await Promise.all(
        Array.from({ length: 9 }, (_, index) => createUser({ name: `Racer ${index}` }))
      );

      const responses = await Promise.all(
        users.map((u) =>
          book({
            auth: u.auth,
            eventId: limited._id,
            items: [{ ticketTypeId: tierId, quantity: 1 }],
          })
        )
      );

      const created = responses.filter((r) => r.status === 201);
      const rejected = responses.filter((r) => r.status === 409);
      expect(created).toHaveLength(5);
      expect(rejected).toHaveLength(4);
      rejected.forEach((r) => expect(r.body.message).toBe('Tickets are sold out or not available'));

      const updated = await Event.findById(limited._id);
      expect(tierByName(updated, 'General').quantitySold).toBe(5);
      const bookings = await Booking.find({ eventId: limited._id });
      expect(bookings).toHaveLength(5);
      expect(new Set(bookings.map((b) => b.bookingRef)).size).toBe(5);
    });

    it('returns the same booking for a repeated Idempotency-Key and reserves stock once', async () => {
      const key = unique('idem');
      const first = await book({ auth: alice.auth, items: general(2), idempotencyKey: key });
      expect(first.status).toBe(201);

      const second = await book({ auth: alice.auth, items: general(2), idempotencyKey: key });
      expect(second.status).toBe(200);
      expect(second.body.message).toBe('Existing reservation returned');
      expect(second.body.data.booking.bookingRef).toBe(first.body.data.booking.bookingRef);

      const updated = await Event.findById(event._id);
      expect(tierByName(updated, 'General').quantitySold).toBe(2);
    });

    it('returns an existing active hold for the same user and identical items', async () => {
      const first = await book({ auth: alice.auth, items: general(1) });
      expect(first.status).toBe(201);

      const second = await book({ auth: alice.auth, items: general(1) });
      expect(second.status).toBe(200);
      expect(second.body.data.booking.bookingRef).toBe(first.body.data.booking.bookingRef);

      // A different quantity is a different hold and reserves additional stock.
      const third = await book({ auth: alice.auth, items: general(2) });
      expect(third.status).toBe(201);
      expect(third.body.data.booking.bookingRef).not.toBe(first.body.data.booking.bookingRef);

      const updated = await Event.findById(event._id);
      expect(tierByName(updated, 'General').quantitySold).toBe(3);
    });

    it('rejects non-published, started and missing events', async () => {
      const draft = await createEvent(organizer._id, { slug: unique('draft'), status: 'DRAFT' });
      const draftRes = await book({
        auth: alice.auth,
        eventId: draft._id,
        items: [{ ticketTypeId: tierByName(draft, 'General')._id, quantity: 1 }],
      });
      expect(draftRes.status).toBe(409);

      const pastStart = new Date(Date.now() - hour);
      const started = await createEvent(organizer._id, {
        slug: unique('started'),
        startDate: pastStart,
        endDate: new Date(Date.now() + hour),
        ticketTypes: [
          makeTier({
            name: 'General',
            price: 50000,
            quantityTotal: 5,
            salesStartAt: new Date(Date.now() - day),
            salesEndAt: new Date(pastStart.getTime() - hour),
          }),
        ],
      });
      const startedRes = await book({
        auth: alice.auth,
        eventId: started._id,
        items: [{ ticketTypeId: tierByName(started, 'General')._id, quantity: 1 }],
      });
      expect(startedRes.status).toBe(409);
      expect(startedRes.body.message).toBe('Event has already started');

      const missing = await book({
        auth: alice.auth,
        eventId: '64b000000000000000000000',
        items: general(1),
      });
      expect(missing.status).toBe(404);
    });

    it('requires authentication and a valid Idempotency-Key format', async () => {
      const unauth = await request(app)
        .post('/api/bookings')
        .send({ eventId: event._id, items: general(1) });
      expect(unauth.status).toBe(401);

      const badKey = await book({ auth: alice.auth, items: general(1), idempotencyKey: 'short' });
      expect(badKey.status).toBe(400);
      expect(badKey.body.errors[0].field).toBe('Idempotency-Key');

      const noKey = await book({ auth: alice.auth, items: general(1), idempotencyKey: null });
      expect(noKey.status).toBe(201);
    });
  });

  describe('holds, expiry and inventory release', () => {
    it('expires lapsed holds, releases stock and coupon usage exactly once, and notifies the user', async () => {
      const coupon = await Coupon.create({
        code: 'SAVE10',
        createdBy: organizerUser.user._id,
        discountType: 'PERCENT',
        discountValue: 10,
        maxDiscountAmount: 100000,
        scope: 'ALL_EVENTS',
        maxTotalUses: 1,
        maxUsesPerUser: 1,
        validFrom: new Date(Date.now() - day),
        validUntil: new Date(Date.now() + 30 * day),
      });

      const created = await book({ auth: alice.auth, items: general(2), couponCode: 'save10' });
      expect(created.status).toBe(201);
      expect(created.body.data.booking.discountAmount).toBe(20000);
      expect(created.body.data.booking.totalAmount).toBe(180000);
      expect((await Coupon.findById(coupon._id)).usedCount).toBe(1);

      const bookingId = created.body.data.booking._id;
      const past = new Date(Date.now() - 1000);
      await Booking.updateOne({ _id: bookingId }, { $set: { expiresAt: past } });

      const first = await expireHolds({ now: new Date() });
      expect(first.expired).toBe(1);
      const second = await expireHolds({ now: new Date() });
      expect(second.expired).toBe(0);

      const booking = await Booking.findById(bookingId);
      expect(booking.status).toBe('EXPIRED');
      expect(booking.cancellationReason).toBe('HOLD_EXPIRED');
      expect(booking.couponUsageHeld).toBe(false);

      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(0);
      expect((await Coupon.findById(coupon._id)).usedCount).toBe(0);

      const notes = await Notification.find({ userId: alice.user._id, type: 'BOOKING_EXPIRED' });
      expect(notes).toHaveLength(1);

      // Coupon can be used again by the same user after expiry released it.
      const again = await book({ auth: alice.auth, items: general(1), couponCode: 'SAVE10' });
      expect(again.status).toBe(201);
    });

    it('lets only one of two concurrent expiry attempts win and releases stock once', async () => {
      const created = await book({ auth: alice.auth, items: general(3) });
      const bookingId = created.body.data.booking._id;
      await Booking.updateOne(
        { _id: bookingId },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
      );

      const now = new Date();
      const results = await Promise.all([
        expireBookingById(bookingId, now),
        expireBookingById(bookingId, now),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);

      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(0);

      const { body } = await request(app)
        .get(`/api/bookings/${created.body.data.booking.bookingRef}`)
        .set('Authorization', alice.auth);
      expect(body.data.booking.status).toBe('EXPIRED');
    });

    it('lazily expires a lapsed hold when the booking detail is fetched', async () => {
      const created = await book({ auth: alice.auth, items: general(2) });
      const bookingRef = created.body.data.booking.bookingRef;
      await Booking.updateOne({ bookingRef }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

      const res = await request(app)
        .get(`/api/bookings/${bookingRef}`)
        .set('Authorization', alice.auth);

      expect(res.status).toBe(200);
      expect(res.body.data.booking.status).toBe('EXPIRED');
      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(0);
    });

    it('does not release stock for holds on an event that already started', async () => {
      const created = await book({ auth: alice.auth, items: general(2) });
      const bookingId = created.body.data.booking._id;
      await Booking.updateOne(
        { _id: bookingId },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
      );
      // Simulate the event having started after the hold was created.
      await Event.updateOne({ _id: event._id }, { $set: { startDate: new Date(Date.now() - hour) } });

      const result = await expireHolds({ now: new Date() });
      expect(result.expired).toBe(1);
      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(2);
    });
  });

  describe('cancellation', () => {
    it('cancels a pending booking, releases stock and coupon usage, and rejects duplicate cancellation', async () => {
      const coupon = await Coupon.create({
        code: 'ONCE5',
        createdBy: organizerUser.user._id,
        discountType: 'FIXED',
        discountValue: 5000,
        scope: 'ALL_EVENTS',
        maxTotalUses: 5,
        maxUsesPerUser: 2,
        validFrom: new Date(Date.now() - day),
        validUntil: new Date(Date.now() + 30 * day),
      });

      const created = await book({ auth: alice.auth, items: general(2), couponCode: 'ONCE5' });
      const bookingRef = created.body.data.booking.bookingRef;
      expect((await Event.findById(event._id)).ticketTypes[0].quantitySold).toBe(2);
      expect((await Coupon.findById(coupon._id)).usedCount).toBe(1);

      const cancelled = await request(app)
        .post(`/api/bookings/${bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});

      expect(cancelled.status).toBe(200);
      expect(cancelled.body.data.booking.status).toBe('CANCELLED');
      expect(cancelled.body.data.booking.cancellationReason).toBe('USER_CANCELLED');
      expect(cancelled.body.data.refundRequired).toBe(false);

      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(0);
      expect((await Coupon.findById(coupon._id)).usedCount).toBe(0);

      // Duplicate cancellation is rejected and must not release stock again.
      const other = await book({ auth: bob.auth, items: general(2) });
      expect(other.status).toBe(201);
      const duplicate = await request(app)
        .post(`/api/bookings/${bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.message).toBe('Booking can no longer be cancelled');

      const finalEvent = await Event.findById(event._id);
      expect(tierByName(finalEvent, 'General').quantitySold).toBe(2);
      expect((await Booking.findOne({ bookingRef })).status).toBe('CANCELLED');
    });

    it('returns 409 and expires a lapsed hold when cancel is called after expiry', async () => {
      const created = await book({ auth: alice.auth, items: general(1) });
      const bookingRef = created.body.data.booking.bookingRef;
      await Booking.updateOne({ bookingRef }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

      const res = await request(app)
        .post(`/api/bookings/${bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Reservation has expired');
      expect((await Booking.findOne({ bookingRef })).status).toBe('EXPIRED');
      expect((await Event.findById(event._id)).ticketTypes[0].quantitySold).toBe(0);
    });

    it('is rejected for EXPIRED bookings', async () => {
      const created = await book({ auth: alice.auth, items: general(1) });
      const bookingRef = created.body.data.booking.bookingRef;
      await Booking.updateOne({ bookingRef }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await expireHolds();

      const res = await request(app)
        .post(`/api/bookings/${bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      expect(res.status).toBe(409);
    });
  });

  describe('coupons and previews', () => {
    async function createCoupon(overrides = {}) {
      return Coupon.create({
        code: 'WELCOME10',
        createdBy: organizerUser.user._id,
        discountType: 'PERCENT',
        discountValue: 10,
        maxDiscountAmount: 50000,
        minOrderAmount: 0,
        scope: 'ALL_EVENTS',
        maxTotalUses: 5,
        maxUsesPerUser: 1,
        validFrom: new Date(Date.now() - day),
        validUntil: new Date(Date.now() + 30 * day),
        ...overrides,
      });
    }

    it('previews a coupon discount with server-side pricing and never reserves usage', async () => {
      const coupon = await createCoupon();

      const res = await request(app)
        .post('/api/coupons/validate')
        .set('Authorization', alice.auth)
        .send({ code: 'welcome10', eventId: event._id, items: general(2) });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        coupon: { code: 'WELCOME10', discountType: 'PERCENT', discountValue: 10 },
        subtotalAmount: 200000,
        discountAmount: 20000,
        platformFeeAmount: 0,
        totalAmount: 180000,
        currency: 'INR',
      });
      expect((await Coupon.findById(coupon._id)).usedCount).toBe(0);

      const invalid = await request(app)
        .post('/api/coupons/validate')
        .set('Authorization', alice.auth)
        .send({ code: 'NOPE123', eventId: event._id, items: general(1) });
      expect(invalid.status).toBe(400);
      expect(invalid.body.message).toBe('Coupon is invalid or expired');

      const unauth = await request(app)
        .post('/api/coupons/validate')
        .send({ code: 'WELCOME10', eventId: event._id, items: general(1) });
      expect(unauth.status).toBe(401);
    });

    it('applies fixed and percent coupons with caps and enforces total and per-user limits', async () => {
      const percent = await createCoupon({ code: 'CAP500', discountValue: 50, maxDiscountAmount: 50000 });
      const fixed = await createCoupon({ code: 'FLAT5000', discountType: 'FIXED', discountValue: 5000, maxDiscountAmount: undefined });

      const pctRes = await book({ auth: alice.auth, items: general(2), couponCode: 'cap500' });
      expect(pctRes.status).toBe(201);
      expect(pctRes.body.data.booking.discountAmount).toBe(50000); // 50% = 100000, capped at 50000
      expect(pctRes.body.data.booking.totalAmount).toBe(150000);

      // Per-user limit: alice already holds a booking with this coupon.
      const secondEvent = await createEvent(organizer._id, { slug: unique('second') });
      const perUser = await book({
        auth: alice.auth,
        eventId: secondEvent._id,
        items: [{ ticketTypeId: tierByName(secondEvent, 'General')._id, quantity: 1 }],
        couponCode: 'CAP500',
      });
      expect(perUser.status).toBe(409);
      expect(perUser.body.message).toBe('Coupon usage limit reached');

      expect((await Coupon.findById(percent._id)).usedCount).toBe(1);

      const fixedRes = await book({ auth: bob.auth, items: general(1), couponCode: 'FLAT5000' });
      expect(fixedRes.status).toBe(201);
      expect(fixedRes.body.data.booking.discountAmount).toBe(5000);
      expect(fixedRes.body.data.booking.totalAmount).toBe(95000);
      expect((await Coupon.findById(fixed._id)).usedCount).toBe(1);
    });

    it('rejects coupons that are inactive, out of scope, expired, below minimum or exhausted', async () => {
      await createCoupon({ code: 'INACTIVE', isActive: false });
      const inactive = await book({ auth: alice.auth, items: general(1), couponCode: 'INACTIVE' });
      expect(inactive.status).toBe(400);

      const future = await createCoupon({
        code: 'FUTURE',
        validFrom: new Date(Date.now() + day),
        validUntil: new Date(Date.now() + 30 * day),
      });
      void future;
      const notStarted = await book({ auth: alice.auth, items: general(1), couponCode: 'FUTURE' });
      expect(notStarted.status).toBe(400);

      const expiredEnd = new Date(event.createdAt.getTime());
      await createCoupon({
        code: 'EXPIRED',
        validFrom: new Date(Date.now() - 10 * day),
        validUntil: new Date(Date.now() + day), // before the event start
        maxDiscountAmount: 50000,
      });
      void expiredEnd;
      const expired = await book({ auth: alice.auth, items: general(1), couponCode: 'EXPIRED' });
      expect(expired.status).toBe(400);
      expect(expired.body.message).toBe('Coupon is invalid or expired');

      await createCoupon({
        code: 'MINORDER',
        minOrderAmount: 500000,
        maxDiscountAmount: 50000,
      });
      const minOrder = await book({ auth: alice.auth, items: general(1), couponCode: 'MINORDER' });
      expect(minOrder.status).toBe(400);
      expect(minOrder.body.message).toBe('Minimum order amount not met for this coupon');

      await createCoupon({
        code: 'ONLYONE',
        maxTotalUses: 1,
        maxUsesPerUser: 5,
        maxDiscountAmount: 50000,
      });
      const first = await book({ auth: alice.auth, items: general(1), couponCode: 'ONLYONE' });
      expect(first.status).toBe(201);
      const secondEvent = await createEvent(organizer._id, { slug: unique('limit') });
      const exhausted = await book({
        auth: bob.auth,
        eventId: secondEvent._id,
        items: [{ ticketTypeId: tierByName(secondEvent, 'General')._id, quantity: 1 }],
        couponCode: 'ONLYONE',
      });
      expect(exhausted.status).toBe(409);
      expect(exhausted.body.message).toBe('Coupon usage limit reached');

      // Stock was released when the coupon failed on create.
      const updatedEvent = await Event.findById(secondEvent._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(0);
    });

    it('honours an organizer coupon only for that organizer’s events', async () => {
      const otherOrganizerUser = await createUser({ role: 'ORGANIZER', name: 'Other Org' });
      const otherOrganizer = await createOrganizer(otherOrganizerUser.user._id, 'Other Org');

      await createCoupon({
        code: 'NOVAONLY',
        ownerType: 'ORGANIZER',
        organizerId: organizer._id,
        scope: 'SELECTED_EVENTS',
        applicableEventIds: [event._id],
        maxDiscountAmount: 50000,
      });
      const ok = await book({ auth: alice.auth, items: general(1), couponCode: 'NOVAONLY' });
      expect(ok.status).toBe(201);

      const otherEvent = await createEvent(otherOrganizer._id, { slug: unique('other-org') });
      const blocked = await book({
        auth: bob.auth,
        eventId: otherEvent._id,
        items: [{ ticketTypeId: tierByName(otherEvent, 'General')._id, quantity: 1 }],
        couponCode: 'NOVAONLY',
      });
      expect(blocked.status).toBe(400);
      expect((await Event.findById(otherEvent._id)).ticketTypes[0].quantitySold).toBe(0);
    });
  });

  describe('reading bookings and access control', () => {
    it('lists only the signed-in user’s bookings, newest first, with pagination and status filter', async () => {
      const first = await book({ auth: alice.auth, items: general(1) });
      const second = await book({
        auth: alice.auth,
        items: [{ ticketTypeId: vipId, quantity: 1 }],
      });
      await book({ auth: bob.auth, items: general(1) });

      const res = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', alice.auth);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta).toMatchObject({ page: 1, limit: 12, total: 2, totalPages: 1 });
      expect(res.body.data[0].bookingRef).toBe(second.body.data.booking.bookingRef);
      expect(res.body.data[1].bookingRef).toBe(first.body.data.booking.bookingRef);
      expect(res.body.data[0]).not.toHaveProperty('items');
      expect(res.body.data[0].ticketCount).toBe(1);

      const paged = await request(app)
        .get('/api/bookings/me?limit=1&page=2')
        .set('Authorization', alice.auth);
      expect(paged.body.data).toHaveLength(1);
      expect(paged.body.data[0].bookingRef).toBe(first.body.data.booking.bookingRef);
      expect(paged.body.meta).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });

      const filtered = await request(app)
        .get('/api/bookings/me?status=CONFIRMED')
        .set('Authorization', alice.auth);
      expect(filtered.body.data).toHaveLength(0);

      const invalidQuery = await request(app)
        .get('/api/bookings/me?status=NOPE')
        .set('Authorization', alice.auth);
      expect(invalidQuery.status).toBe(400);
    });

    it('hides other users’ bookings and rejects invalid references', async () => {
      const created = await book({ auth: alice.auth, items: general(1) });
      const bookingRef = created.body.data.booking.bookingRef;

      const detail = await request(app)
        .get(`/api/bookings/${bookingRef}`)
        .set('Authorization', alice.auth);
      expect(detail.status).toBe(200);
      expect(detail.body.data.booking.bookingRef).toBe(bookingRef);
      expect(detail.body.data.booking.payment).toBeNull();

      const otherDetail = await request(app)
        .get(`/api/bookings/${bookingRef}`)
        .set('Authorization', bob.auth);
      expect(otherDetail.status).toBe(404);

      const otherTickets = await request(app)
        .get(`/api/bookings/${bookingRef}/tickets`)
        .set('Authorization', bob.auth);
      expect(otherTickets.status).toBe(404);

      const otherCancel = await request(app)
        .post(`/api/bookings/${bookingRef}/cancel`)
        .set('Authorization', bob.auth)
        .send({});
      expect(otherCancel.status).toBe(404);

      const unauth = await request(app).get(`/api/bookings/${bookingRef}`);
      expect(unauth.status).toBe(401);

      const badRef = await request(app)
        .get('/api/bookings/NOT-A-REF')
        .set('Authorization', alice.auth);
      expect(badRef.status).toBe(400);

      const unknown = await request(app)
        .get('/api/bookings/BT-ZZZZZZ')
        .set('Authorization', alice.auth);
      expect(unknown.status).toBe(404);
    });

    it('allows the event organizer (guest list, no payment) and admins (full) to view a booking', async () => {
      const admin = await createAdmin();
      const created = await book({ auth: alice.auth, items: general(1) });
      const bookingRef = created.body.data.booking.bookingRef;

      const organizerView = await request(app)
        .get(`/api/bookings/${bookingRef}`)
        .set('Authorization', organizerUser.auth);
      expect(organizerView.status).toBe(200);
      expect(organizerView.body.data.booking).not.toHaveProperty('payment');
      expect(organizerView.body.data.booking.attendees).toEqual([{ name: 'Alice Sharma' }]);

      // An organizer of a different event cannot see it.
      const otherOrgUser = await createUser({ role: 'ORGANIZER', name: 'Other Org' });
      await createOrganizer(otherOrgUser.user._id, 'Other Org');
      const denied = await request(app)
        .get(`/api/bookings/${bookingRef}`)
        .set('Authorization', otherOrgUser.auth);
      expect(denied.status).toBe(404);

      const adminView = await request(app)
        .get(`/api/bookings/${bookingRef}`)
        .set('Authorization', admin.auth);
      expect(adminView.status).toBe(200);
      expect(adminView.body.data.booking.userId).toBe(String(alice.user._id));
      expect(adminView.body.data.booking).toHaveProperty('payment');
    });

    it('never returns ticket codes before payment is confirmed', async () => {
      const created = await book({ auth: alice.auth, items: general(2) });
      const bookingRef = created.body.data.booking.bookingRef;

      const detail = await request(app)
        .get(`/api/bookings/${bookingRef}`)
        .set('Authorization', alice.auth);
      expect(detail.body.data.booking.attendees).toEqual([]);

      const tickets = await request(app)
        .get(`/api/bookings/${bookingRef}/tickets`)
        .set('Authorization', alice.auth);
      expect(tickets.status).toBe(409);
      expect(tickets.body.message).toBe('Tickets are available after payment is confirmed');
    });
  });
});
