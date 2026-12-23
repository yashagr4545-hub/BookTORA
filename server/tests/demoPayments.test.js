import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';
import {
  createAdmin,
  createEvent,
  createOrganizer,
  createUser,
  makeTier,
  tierByName,
  unique,
} from './helpers/fixtures.js';
import { Booking, Event, Notification, Organizer, Payment, User } from '../src/models/index.js';

const app = createApp();

let organizerUser;
let organizer;
let alice;
let bob;
let admin;
let event;
let generalId;

async function createHold(auth, { eventId = event._id, tierId = generalId, quantity = 1, ...extra } = {}) {
  const res = await request(app)
    .post('/api/bookings')
    .set('Authorization', auth)
    .set('Idempotency-Key', unique('idem'))
    .send({ eventId, items: [{ ticketTypeId: tierId, quantity }], ...extra });
  expect(res.status).toBe(201);
  return res.body.data.booking;
}

function payDemo(auth, booking, overrides = {}) {
  return request(app)
    .post('/api/payments/demo')
    .set('Authorization', auth)
    .send({
      bookingId: booking._id,
      amount: booking.totalAmount,
      currency: booking.currency,
      method: 'UPI',
      ...overrides,
    });
}

function withEnv(overrides, fn) {
  const original = {};
  for (const key of Object.keys(overrides)) original[key] = env[key];
  Object.assign(env, overrides);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      Object.assign(env, original);
    });
}

describe('Demo payment provider (development only)', () => {
  beforeAll(async () => {
    await startTestDb();
    await Promise.all([
      User.init(),
      Organizer.init(),
      Event.init(),
      Booking.init(),
      Payment.init(),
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
    admin = await createAdmin();
    event = await createEvent(organizer._id);
    generalId = String(tierByName(event, 'General')._id);
  });

  describe('GET /api/payments/config', () => {
    it('reports demo mode as enabled outside production when the flag is on', async () => {
      const res = await request(app).get('/api/payments/config');

      expect(res.status).toBe(200);
      expect(res.body.data.demoPaymentsEnabled).toBe(true);
      expect(res.body.data.provider).toBe('DEMO');
      expect(res.body.data.demoMethods).toEqual(['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING']);
    });

    it('never reports demo mode in production, even with the flag on', async () => {
      await withEnv({ NODE_ENV: 'production', DEMO_PAYMENTS_ENABLED: true }, async () => {
        const res = await request(app).get('/api/payments/config');
        expect(res.status).toBe(200);
        expect(res.body.data.demoPaymentsEnabled).toBe(false);
        expect(res.body.data.provider).toBe('STRIPE');
        expect(res.body.data.demoMethods).toEqual([]);
      });
    });

    it('reports demo mode as disabled when the flag is off', async () => {
      await withEnv({ DEMO_PAYMENTS_ENABLED: false }, async () => {
        const res = await request(app).get('/api/payments/config');
        expect(res.status).toBe(200);
        expect(res.body.data.demoPaymentsEnabled).toBe(false);
        expect(res.body.data.provider).toBe('STRIPE');
      });
    });
  });

  describe('successful demo payment for each method', () => {
    const cases = [
      {
        name: 'UPI',
        payload: { method: 'UPI', upiId: 'demo@booktora' },
        expectedMethod: 'Demo UPI (demo@booktora)',
      },
      {
        name: 'Credit Card',
        payload: { method: 'CREDIT_CARD' },
        expectedMethod: 'Demo Credit Card',
      },
      {
        name: 'Debit Card',
        payload: { method: 'DEBIT_CARD' },
        expectedMethod: 'Demo Debit Card',
      },
      {
        name: 'Net Banking',
        payload: { method: 'NET_BANKING', bank: 'BOOKTORA Demo Bank' },
        expectedMethod: 'Demo Net Banking (BOOKTORA Demo Bank)',
      },
    ];

    for (const testCase of cases) {
      it(`confirms the booking and generates tickets with ${testCase.name}`, async () => {
        const booking = await createHold(alice.auth, { quantity: 2 });
        const res = await payDemo(alice.auth, booking, testCase.payload);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.demo).toBe(true);
        expect(res.body.data.alreadyConfirmed).toBe(false);
        expect(res.body.data.booking.status).toBe('CONFIRMED');
        expect(res.body.data.payment.provider).toBe('DEMO');
        expect(res.body.data.payment.isDemo).toBe(true);
        expect(res.body.data.payment.status).toBe('SUCCEEDED');
        expect(res.body.data.payment.paymentMethod).toBe(testCase.expectedMethod);
        expect(res.body.data.payment.amount).toBe(booking.totalAmount);
        expect(res.body.data.payment.currency).toBe('INR');

        const codes = res.body.data.booking.attendees.map((a) => a.ticketCode);
        expect(codes).toHaveLength(2);
        expect(new Set(codes).size).toBe(2);
        expect(codes.every((code) => /^TKT-[A-Z0-9]{8}$/.test(code))).toBe(true);

        const stored = await Booking.findById(booking._id);
        expect(stored.status).toBe('CONFIRMED');
        expect(stored.confirmedAt).toBeTruthy();
        expect(String(stored.paymentId)).toBe(res.body.data.payment._id);
        expect(stored.attendees.map((a) => a.ticketCode)).toEqual(codes);

        const payments = await Payment.find({ bookingId: booking._id });
        expect(payments).toHaveLength(1);
        expect(payments[0].provider).toBe('DEMO');
        expect(payments[0].status).toBe('SUCCEEDED');
        expect(payments[0].paidAt).toBeTruthy();
        expect(payments[0].idempotencyKey).toBe(`demo-${booking.bookingRef}`);

        const updatedEvent = await Event.findById(event._id);
        expect(tierByName(updatedEvent, 'General').quantitySold).toBe(2);

        const notifications = await Notification.find({ userId: alice.user._id }).lean();
        expect(notifications.some((n) => n.type === 'BOOKING_CONFIRMED')).toBe(true);
        expect(notifications.some((n) => n.type === 'PAYMENT_SUCCEEDED')).toBe(true);
      });
    }

    it('does not store any card number or CVV', async () => {
      const booking = await createHold(alice.auth);
      const res = await payDemo(alice.auth, booking, { method: 'CREDIT_CARD' });

      expect(res.status).toBe(200);
      const payment = await Payment.findOne({ bookingId: booking._id }).lean();
      const serialized = JSON.stringify(payment);
      expect(serialized).not.toMatch(/4242|cardNumber|cvv|cvc/i);
      expect(payment.paymentMethod).toBe('Demo Credit Card');
    });
  });

  describe('server-side validation', () => {
    it('rejects a payment for a booking owned by another user', async () => {
      const booking = await createHold(alice.auth);
      const res = await payDemo(bob.auth, booking);

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Booking not found');
      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);

      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(1);
    });

    it('rejects an incorrect payment amount and leaves the booking unpaid', async () => {
      const booking = await createHold(alice.auth);
      const res = await payDemo(alice.auth, booking, { amount: 19900 });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Payment amount does not match the booking total');
      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);
    });

    it('rejects an incorrect currency', async () => {
      const booking = await createHold(alice.auth);
      const res = await payDemo(alice.auth, booking, { currency: 'USD' });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Payment currency does not match the booking');
      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
    });

    it('rejects unknown fields so raw card data cannot reach the server', async () => {
      const booking = await createHold(alice.auth);
      const res = await payDemo(alice.auth, booking, {
        method: 'CREDIT_CARD',
        cardNumber: '4242424242424242',
        cvv: '123',
      });

      expect(res.status).toBe(400);
      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);
    });

    it('rejects an unknown payment method', async () => {
      const booking = await createHold(alice.auth);
      const res = await payDemo(alice.auth, booking, { method: 'CRYPTO' });

      expect(res.status).toBe(400);
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);
    });

    it('rejects a payment for an expired reservation and releases the stock', async () => {
      const booking = await createHold(alice.auth);
      await Booking.updateOne(
        { _id: booking._id },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
      );

      const res = await payDemo(alice.auth, booking);

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Reservation has expired. Please start a new booking.');
      const stored = await Booking.findById(booking._id);
      expect(stored.status).toBe('EXPIRED');
      expect(stored.attendees.every((a) => !a.ticketCode)).toBe(true);
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);

      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(0);
    });

    it('rejects a cancelled booking', async () => {
      const booking = await createHold(alice.auth);
      const cancel = await request(app)
        .post(`/api/bookings/${booking.bookingRef}/cancel`)
        .set('Authorization', alice.auth);
      expect(cancel.status).toBe(200);

      const res = await payDemo(alice.auth, booking);
      expect(res.status).toBe(409);
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);
    });

    it('requires authentication', async () => {
      const booking = await createHold(alice.auth);
      const res = await request(app).post('/api/payments/demo').send({
        bookingId: booking._id,
        amount: booking.totalAmount,
        currency: booking.currency,
        method: 'UPI',
      });
      expect(res.status).toBe(401);
    });
  });

  describe('idempotency and duplicate prevention', () => {
    it('returns the same confirmation and tickets on a repeated payment', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      const first = await payDemo(alice.auth, booking, { method: 'UPI' });
      expect(first.status).toBe(200);
      const firstCodes = first.body.data.booking.attendees.map((a) => a.ticketCode);

      const second = await payDemo(alice.auth, booking, { method: 'CREDIT_CARD' });
      expect(second.status).toBe(200);
      expect(second.body.data.alreadyConfirmed).toBe(true);
      expect(second.body.data.payment._id).toBe(first.body.data.payment._id);
      expect(second.body.data.payment.paymentMethod).toBe('Demo UPI (demo@booktora)');
      expect(second.body.data.booking.attendees.map((a) => a.ticketCode)).toEqual(firstCodes);

      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(1);
      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(2);
      const stored = await Booking.findById(booking._id);
      expect(stored.attendees).toHaveLength(2);

      const notifications = await Notification.find({
        userId: alice.user._id,
        type: 'PAYMENT_SUCCEEDED',
      });
      expect(notifications).toHaveLength(1);
    });

    it('handles two concurrent confirmation requests with one payment and one ticket set', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      const [one, two] = await Promise.all([
        payDemo(alice.auth, booking, { method: 'UPI' }),
        payDemo(alice.auth, booking, { method: 'UPI' }),
      ]);

      expect(one.status).toBe(200);
      expect(two.status).toBe(200);
      expect(one.body.data.payment._id).toBe(two.body.data.payment._id);
      expect(one.body.data.booking.attendees.map((a) => a.ticketCode)).toEqual(
        two.body.data.booking.attendees.map((a) => a.ticketCode)
      );
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(1);
      const stored = await Booking.findById(booking._id);
      expect(stored.attendees).toHaveLength(2);
    });

    it('does not regenerate tickets or create extra tickets on repeat confirmation', async () => {
      const booking = await createHold(alice.auth, { quantity: 3 });
      const first = await payDemo(alice.auth, booking);
      const codes = first.body.data.booking.attendees.map((a) => a.ticketCode);

      await payDemo(alice.auth, booking);
      await payDemo(alice.auth, booking);

      const stored = await Booking.findById(booking._id);
      expect(stored.attendees).toHaveLength(3);
      expect(stored.attendees.map((a) => a.ticketCode)).toEqual(codes);
      expect(new Set(codes).size).toBe(3);
    });

    it('keeps a database unique index on attendee ticket codes', async () => {
      const indexes = await Booking.collection.indexes();
      const ticketIndex = indexes.find(
        (index) =>
          index.unique === true &&
          Object.prototype.hasOwnProperty.call(index.key, 'attendees.ticketCode')
      );
      expect(ticketIndex).toBeTruthy();
    });

    it('gives different bookings different ticket codes', async () => {
      const firstBooking = await createHold(alice.auth, { quantity: 1 });
      const secondBooking = await createHold(bob.auth, { quantity: 1 });
      const first = await payDemo(alice.auth, firstBooking);
      const second = await payDemo(bob.auth, secondBooking);

      const firstCode = first.body.data.booking.attendees[0].ticketCode;
      const secondCode = second.body.data.booking.attendees[0].ticketCode;
      expect(firstCode).not.toBe(secondCode);
    });

    it('refuses to confirm a demo payment for a booking already confirmed by Stripe', async () => {
      const booking = await createHold(alice.auth);
      const stripePayment = await Payment.create({
        bookingId: booking._id,
        userId: alice.user._id,
        organizerId: organizer._id,
        amount: booking.totalAmount,
        currency: booking.currency,
        provider: 'STRIPE',
        providerPaymentIntentId: `pi_existing_${unique('pi')}`,
        status: 'SUCCEEDED',
        paidAt: new Date(),
      });
      await Booking.updateOne(
        { _id: booking._id },
        {
          $set: {
            status: 'CONFIRMED',
            confirmedAt: new Date(),
            paymentId: stripePayment._id,
            attendees: [{ name: 'Alice Sharma', ticketCode: 'TKT-EXIST123' }],
          },
        }
      );

      const res = await payDemo(alice.auth, booking);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Booking is already confirmed');
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(1);
    });
  });

  describe('tickets and verification', () => {
    it('returns complete ticket data with payment details and full venue address', async () => {
      const booking = await createHold(alice.auth, {
        quantity: 1,
        attendees: [{ name: 'Alice Sharma', email: 'alice@example.com' }],
      });
      await payDemo(alice.auth, booking, { method: 'NET_BANKING', bank: 'Demo Bank' });

      const res = await request(app)
        .get(`/api/bookings/${booking.bookingRef}/tickets`)
        .set('Authorization', alice.auth);

      expect(res.status).toBe(200);
      const data = res.body.data;
      expect(data.bookingRef).toBe(booking.bookingRef);
      expect(data.status).toBe('CONFIRMED');
      expect(data.ticketCount).toBe(1);
      expect(data.isDemoPayment).toBe(true);
      expect(data.payment.paymentMethod).toBe('Demo Net Banking (Demo Bank)');
      expect(data.payment.provider).toBe('DEMO');
      expect(data.payment.isDemo).toBe(true);
      expect(data.payment.amount).toBe(booking.totalAmount);
      expect(data.event.title).toBe('Test Music Night');
      expect(data.event.coverImageUrl).toBeTruthy();
      expect(data.event.venue).toMatchObject({
        name: 'Test Hall',
        addressLine: '1 Main Street',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
      });
      expect(data.items).toHaveLength(1);
      expect(data.items[0].name).toBe('General');
      expect(data.tickets).toHaveLength(1);
      expect(data.tickets[0].name).toBe('Alice Sharma');
      expect(data.tickets[0].ticketCode).toMatch(/^TKT-/);
    });

    it('verifies a real ticket code and rejects unknown or malformed codes', async () => {
      const booking = await createHold(alice.auth, {
        quantity: 2,
        attendees: [{ name: 'Alice Sharma' }, { name: 'Ravi Kumar' }],
      });
      const paid = await payDemo(alice.auth, booking);
      const [firstCode, secondCode] = paid.body.data.booking.attendees.map((a) => a.ticketCode);

      const valid = await request(app).get(`/api/tickets/verify/${firstCode}`);
      expect(valid.status).toBe(200);
      expect(valid.body.data.valid).toBe(true);
      expect(valid.body.data.ticketCode).toBe(firstCode);
      expect(valid.body.data.bookingRef).toBe(booking.bookingRef);
      expect(valid.body.data.attendeeName).toBe('Alice Sharma');
      expect(valid.body.data.ticketCount).toBe(2);
      expect(valid.body.data.event.title).toBe('Test Music Night');
      expect(valid.body.data.event.venue.addressLine).toBe('1 Main Street');
      expect(valid.body.data.isDemoPayment).toBe(true);
      expect(valid.body.data.payment.isDemo).toBe(true);

      const second = await request(app).get(`/api/tickets/verify/${secondCode}`);
      expect(second.body.data.valid).toBe(true);
      expect(second.body.data.attendeeName).toBe('Ravi Kumar');

      const unknown = await request(app).get('/api/tickets/verify/TKT-ZZZZZZZZ');
      expect(unknown.status).toBe(200);
      expect(unknown.body.data.valid).toBe(false);

      const malformed = await request(app).get('/api/tickets/verify/not-a-ticket');
      expect(malformed.status).toBe(200);
      expect(malformed.body.data.valid).toBe(false);
    });

    it('does not verify tickets for an unpaid or cancelled booking', async () => {
      const pending = await createHold(alice.auth);
      const pendingTickets = await request(app)
        .get(`/api/bookings/${pending.bookingRef}/tickets`)
        .set('Authorization', alice.auth);
      expect(pendingTickets.status).toBe(409);
      expect(pendingTickets.body.message).toBe('Tickets are available after payment is confirmed');

      const paid = await createHold(alice.auth, { quantity: 2 });
      const confirmed = await payDemo(alice.auth, paid);
      const code = confirmed.body.data.booking.attendees[0].ticketCode;

      const cancel = await request(app)
        .post(`/api/bookings/${paid.bookingRef}/cancel`)
        .set('Authorization', alice.auth);
      expect(cancel.status).toBe(200);

      const verify = await request(app).get(`/api/tickets/verify/${code}`);
      expect(verify.body.data.valid).toBe(false);
    });

    it('hides tickets from other users', async () => {
      const booking = await createHold(alice.auth);
      await payDemo(alice.auth, booking);

      const res = await request(app)
        .get(`/api/bookings/${booking.bookingRef}/tickets`)
        .set('Authorization', bob.auth);
      expect(res.status).toBe(404);
    });
  });

  describe('production safety and existing Stripe behaviour', () => {
    it('rejects demo payment confirmation in production even when the flag is on', async () => {
      const booking = await createHold(alice.auth);

      await withEnv({ NODE_ENV: 'production', DEMO_PAYMENTS_ENABLED: true }, async () => {
        const res = await payDemo(alice.auth, booking);
        expect(res.status).toBe(403);
        expect(res.body.message).toBe('Demo payments are not available in production');
      });

      const stored = await Booking.findById(booking._id);
      expect(stored.status).toBe('PENDING_PAYMENT');
      expect(stored.attendees.every((a) => !a.ticketCode)).toBe(true);
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);
    });

    it('rejects demo payment confirmation when the flag is off', async () => {
      const booking = await createHold(alice.auth);

      await withEnv({ DEMO_PAYMENTS_ENABLED: false }, async () => {
        const res = await payDemo(alice.auth, booking);
        expect(res.status).toBe(403);
        expect(res.body.message).toBe('Demo payments are disabled on this server');
      });

      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);
    });

    it('returns a configuration error from the Stripe intent route when Stripe is not configured in production', async () => {
      const booking = await createHold(alice.auth);

      await withEnv({ NODE_ENV: 'production', STRIPE_SECRET_KEY: '' }, async () => {
        const res = await request(app)
          .post('/api/payments/intents')
          .set('Authorization', alice.auth)
          .send({ bookingId: booking._id });
        expect(res.status).toBe(503);
        expect(res.body.message).toBe('Payments are not configured on this server');
      });
    });

    it('keeps the Stripe webhook signature check active while demo mode is on', async () => {
      const res = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .send({ id: 'evt_fake', type: 'payment_intent.succeeded', data: { object: {} } });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Missing webhook signature');
    });

    it('lets an admin refund a demo payment locally without calling Stripe', async () => {
      const booking = await createHold(alice.auth);
      const paid = await payDemo(alice.auth, booking);

      const res = await request(app)
        .post(`/api/payments/${paid.body.data.payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Demo refund' });

      expect(res.status).toBe(200);
      expect(res.body.data.payment.status).toBe('REFUNDED');
      expect(res.body.data.payment.amountRefunded).toBe(paid.body.data.payment.amount);
      const storedBooking = await Booking.findById(booking._id);
      expect(storedBooking.status).toBe('REFUNDED');

      const verify = await request(app).get(
        `/api/tickets/verify/${paid.body.data.booking.attendees[0].ticketCode}`
      );
      expect(verify.body.data.valid).toBe(false);
    });
  });
});
