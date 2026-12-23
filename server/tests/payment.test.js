import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import Stripe from 'stripe';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';
import {
  createAdmin,
  createEvent,
  createOrganizer,
  createUser,
  hour,
  makeTier,
  tierByName,
  unique,
} from './helpers/fixtures.js';
import { Booking, Coupon, Event, Notification, Organizer, Payment, User } from '../src/models/index.js';
import { expireHolds } from '../src/services/booking.service.js';
import { createBookingRouter } from '../src/routes/booking.routes.js';
import { createPaymentRouter } from '../src/routes/payment.routes.js';
import { createUserRateLimiter } from '../src/middleware/rateLimit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import * as stripeService from '../src/services/stripe.service.js';

vi.mock('../src/services/stripe.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createPaymentIntent: vi.fn(),
    retrievePaymentIntent: vi.fn(),
    createRefund: vi.fn(),
    listRefunds: vi.fn(),
  };
});

const app = createApp();
const WEBHOOK_SECRET = env.STRIPE_WEBHOOK_SECRET;

let organizerUser;
let organizer;
let alice;
let bob;
let admin;
let event;
let generalId;
let vipId;

let piCounter = 0;
let refundCounter = 0;
const intentSecrets = new Map();

async function createHold(auth, { eventId = event._id, tierId = generalId, quantity = 1, ...extra } = {}) {
  const res = await request(app)
    .post('/api/bookings')
    .set('Authorization', auth)
    .set('Idempotency-Key', unique('idem'))
    .send({ eventId, items: [{ ticketTypeId: tierId, quantity }], ...extra });
  expect(res.status).toBe(201);
  return res.body.data.booking;
}

function createIntent(auth, bookingId) {
  return request(app).post('/api/payments/intents').set('Authorization', auth).send({ bookingId });
}

function intentObject(payment, overrides = {}) {
  return {
    id: payment.providerPaymentIntentId,
    object: 'payment_intent',
    amount: payment.amount,
    amount_received: payment.amount,
    currency: payment.currency.toLowerCase(),
    status: 'succeeded',
    latest_charge: {
      id: 'ch_test_123',
      payment_method_details: { card: { brand: 'visa', last4: '4242' } },
      receipt_url: 'https://pay.example/receipt',
    },
    ...overrides,
  };
}

function eventPayload(type, object, id = unique('evt')) {
  return { id, object: 'event', type, data: { object } };
}

function sendWebhook(payload, { signature, secret = WEBHOOK_SECRET } = {}) {
  const raw = JSON.stringify(payload);
  const sig =
    signature ?? Stripe.webhooks.generateTestHeaderString({ payload: raw, secret });
  return request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', sig)
    .send(raw);
}

async function confirmHold(auth, booking, objectOverrides = {}, eventId = unique('evt')) {
  const intent = await createIntent(auth, booking._id);
  expect(intent.status).toBe(200);
  const payment = await Payment.findById(intent.body.data.paymentId);
  const res = await sendWebhook(
    eventPayload('payment_intent.succeeded', intentObject(payment, objectOverrides), eventId)
  );
  expect(res.status).toBe(200);
  return { intent: intent.body.data, payment, webhook: res, eventId };
}

async function getDetail(auth, bookingRef) {
  return request(app).get(`/api/bookings/${bookingRef}`).set('Authorization', auth);
}

describe('Payment and webhook API (Phase 5)', () => {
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
    vi.clearAllMocks();
    intentSecrets.clear();
    piCounter = 0;
    refundCounter = 0;

    stripeService.createPaymentIntent.mockImplementation(async (params) => {
      piCounter += 1;
      const id = `pi_test_${piCounter}`;
      const secret = `${id}_secret_test`;
      intentSecrets.set(id, secret);
      return {
        id,
        client_secret: secret,
        status: 'requires_payment_method',
        amount: params.amount,
        currency: params.currency,
      };
    });
    stripeService.retrievePaymentIntent.mockImplementation(async (id) => ({
      id,
      client_secret: intentSecrets.get(id) ?? `${id}_secret_test`,
      status: 'requires_payment_method',
    }));
    stripeService.createRefund.mockImplementation(async (params) => {
      refundCounter += 1;
      return { id: `re_test_${refundCounter}`, amount: params.amount, status: 'succeeded' };
    });
    stripeService.listRefunds.mockResolvedValue({ data: [] });

    organizerUser = await createUser({ role: 'ORGANIZER', name: 'Nova Live Owner' });
    organizer = await createOrganizer(organizerUser.user._id, 'Nova Live');
    alice = await createUser({ name: 'Alice Sharma' });
    bob = await createUser({ name: 'Bob Verma' });
    admin = await createAdmin();
    event = await createEvent(organizer._id);
    generalId = String(tierByName(event, 'General')._id);
    vipId = String(tierByName(event, 'VIP')._id);
  });

  describe('POST /api/payments/intents', () => {
    it('creates a PaymentIntent with the server-side amount and reuses it for the same booking', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });

      const first = await createIntent(alice.auth, booking._id);
      expect(first.status).toBe(200);
      expect(first.body.message).toBe('Payment intent ready');
      expect(first.body.data).toMatchObject({
        clientSecret: 'pi_test_1_secret_test',
        amount: 200000,
        currency: 'INR',
      });
      expect(first.body.data.paymentId).toBeTruthy();

      expect(stripeService.createPaymentIntent).toHaveBeenCalledTimes(1);
      const [params, options] = stripeService.createPaymentIntent.mock.calls[0];
      expect(params).toMatchObject({
        amount: 200000,
        currency: 'inr',
        metadata: {
          bookingId: booking._id,
          bookingRef: booking.bookingRef,
          userId: String(alice.user._id),
        },
        automatic_payment_methods: { enabled: true },
      });
      expect(options).toEqual({ idempotencyKey: `payment-intent-${booking.bookingRef}-1` });

      const payment = await Payment.findById(first.body.data.paymentId);
      expect(payment.status).toBe('REQUIRES_PAYMENT');
      expect(payment.amount).toBe(200000);
      expect(payment.currency).toBe('INR');
      expect(payment.providerPaymentIntentId).toBe('pi_test_1');
      expect(String(payment.bookingId)).toBe(booking._id);
      expect(String(payment.organizerId)).toBe(String(organizer._id));
      expect(payment.toObject()).not.toHaveProperty('clientSecret');

      const second = await createIntent(alice.auth, booking._id);
      expect(second.status).toBe(200);
      expect(second.body.data.paymentId).toBe(first.body.data.paymentId);
      expect(second.body.data.clientSecret).toBe(first.body.data.clientSecret);
      expect(stripeService.createPaymentIntent).toHaveBeenCalledTimes(1);
      expect(stripeService.retrievePaymentIntent).toHaveBeenCalledWith('pi_test_1');
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(1);
    });

    it('rejects invalid, foreign and non-pending bookings', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });

      const foreign = await createIntent(bob.auth, booking._id);
      expect(foreign.status).toBe(404);

      const missing = await createIntent(alice.auth, '64b000000000000000000000');
      expect(missing.status).toBe(404);

      const invalid = await createIntent(alice.auth, 'not-an-id');
      expect(invalid.status).toBe(400);

      const unauth = await request(app)
        .post('/api/payments/intents')
        .send({ bookingId: booking._id });
      expect(unauth.status).toBe(401);

      await confirmHold(alice.auth, booking);
      const again = await createIntent(alice.auth, booking._id);
      expect(again.status).toBe(409);
      expect(again.body.message).toBe('Booking is not awaiting payment');
    });

    it('expires a lapsed hold, releases stock and rejects the intent', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      await Booking.updateOne({ _id: booking._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

      const res = await createIntent(alice.auth, booking._id);
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/reservation has expired/i);
      expect(stripeService.createPaymentIntent).not.toHaveBeenCalled();

      const stored = await Booking.findById(booking._id);
      expect(stored.status).toBe('EXPIRED');
      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(0);
    });

    it('confirms a free booking directly without creating a Stripe intent', async () => {
      const freeEvent = await createEvent(organizer._id, {
        slug: unique('free'),
        ticketTypes: [
          makeTier({
            name: 'Free Entry',
            price: 0,
            quantityTotal: 4,
            maxPerBooking: 4,
            salesEndAt: new Date(event.startDate.getTime() - hour),
          }),
        ],
      });
      const freeTierId = String(tierByName(freeEvent, 'Free Entry')._id);
      const booking = await createHold(alice.auth, {
        eventId: freeEvent._id,
        tierId: freeTierId,
        quantity: 2,
        attendees: [{ name: 'Alice Sharma' }, { name: 'Friend One' }],
      });
      expect(booking.totalAmount).toBe(0);

      const res = await createIntent(alice.auth, booking._id);
      expect(res.status).toBe(200);
      expect(res.body.data.free).toBe(true);
      expect(res.body.data.booking.status).toBe('CONFIRMED');
      expect(res.body.data.booking.attendees).toHaveLength(2);
      expect(res.body.data.booking.attendees[1].name).toBe('Friend One');
      expect(res.body.data.booking.attendees[0].ticketCode).toMatch(/^TKT-/);

      expect(stripeService.createPaymentIntent).not.toHaveBeenCalled();
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(0);

      const updatedFreeEvent = await Event.findById(freeEvent._id);
      expect(tierByName(updatedFreeEvent, 'Free Entry').quantitySold).toBe(2);

      const tickets = await request(app)
        .get(`/api/bookings/${booking.bookingRef}/tickets`)
        .set('Authorization', alice.auth);
      expect(tickets.status).toBe(200);
      expect(tickets.body.data.tickets).toHaveLength(2);

      const repeated = await createIntent(alice.auth, booking._id);
      expect(repeated.status).toBe(409);
    });
  });

  describe('POST /api/payments/webhook — signature verification', () => {
    it('rejects missing, malformed and wrongly signed webhooks with 400', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const intent = await createIntent(alice.auth, booking._id);
      const payment = await Payment.findById(intent.body.data.paymentId);
      const payload = eventPayload('payment_intent.succeeded', intentObject(payment));

      const missing = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(payload));
      expect(missing.status).toBe(400);

      const garbage = await sendWebhook(payload, { signature: 't=1,v1=deadbeef' });
      expect(garbage.status).toBe(400);
      expect(garbage.body.message).toBe('Invalid webhook signature');

      // Correctly signed with a different secret.
      const wrongSecret = await sendWebhook(payload, { secret: 'whsec_wrong_secret' });
      expect(wrongSecret.status).toBe(400);

      // Signature for one payload replayed with a changed payload.
      const raw = JSON.stringify(payload);
      const signature = Stripe.webhooks.generateTestHeaderString({ payload: raw, secret: WEBHOOK_SECRET });
      const tampered = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', signature)
        .send(raw.replace('"succeeded"', '"succeeded" '));
      expect(tampered.status).toBe(400);

      // Nothing was confirmed.
      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
      expect((await Payment.findById(payment._id)).status).toBe('REQUIRES_PAYMENT');
    });

    it('returns 400 for a signed but malformed event and ignores unknown event types', async () => {
      const malformed = await sendWebhook({ hello: 'world' });
      expect(malformed.status).toBe(400);

      const unknownType = await sendWebhook(
        eventPayload('customer.created', { id: 'cus_test_1', object: 'customer' })
      );
      expect(unknownType.status).toBe(200);
      expect(unknownType.body.data).toMatchObject({ received: true, ignored: true });

      const unknownIntent = await sendWebhook(
        eventPayload('payment_intent.succeeded', {
          id: 'pi_unknown',
          amount: 1000,
          amount_received: 1000,
          currency: 'inr',
        })
      );
      expect(unknownIntent.status).toBe(200);
      expect(unknownIntent.body.data).toMatchObject({ received: true, ignored: true });
    });
  });

  describe('POST /api/payments/webhook — payment confirmation and tickets', () => {
    it('confirms the booking and issues unique tickets on a verified payment_intent.succeeded', async () => {
      const booking = await createHold(alice.auth, {
        quantity: 2,
        attendees: [{ name: 'Alice Sharma', email: 'alice@example.com' }, { name: 'Friend Two' }],
      });
      const intent = await createIntent(alice.auth, booking._id);
      expect(intent.status).toBe(200);
      const payment = await Payment.findById(intent.body.data.paymentId);
      const eventId = unique('evt');

      const res = await sendWebhook(
        eventPayload('payment_intent.succeeded', intentObject(payment), eventId)
      );
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ received: true });

      const updatedPayment = await Payment.findById(payment._id).select('+processedWebhookEventIds');
      expect(updatedPayment.status).toBe('SUCCEEDED');
      expect(updatedPayment.providerChargeId).toBe('ch_test_123');
      expect(updatedPayment.paymentMethod).toBe('card: visa ****4242');
      expect(updatedPayment.receiptUrl).toBe('https://pay.example/receipt');
      expect(updatedPayment.paidAt).toBeTruthy();
      expect(updatedPayment.refundRequired).toBe(false);
      expect(updatedPayment.processedWebhookEventIds).toContain(eventId);

      const stored = await Booking.findById(booking._id);
      expect(stored.status).toBe('CONFIRMED');
      expect(stored.confirmedAt).toBeTruthy();
      expect(String(stored.paymentId)).toBe(String(payment._id));
      expect(stored.attendees).toHaveLength(2);
      const codes = stored.attendees.map((attendee) => attendee.ticketCode);
      expect(codes[0]).toMatch(/^TKT-[A-Z0-9]{8}$/);
      expect(codes[1]).toMatch(/^TKT-[A-Z0-9]{8}$/);
      expect(new Set(codes).size).toBe(2);
      expect(stored.attendees[0]).toMatchObject({ name: 'Alice Sharma', email: 'alice@example.com' });
      expect(stored.attendees[1].name).toBe('Friend Two');
      expect(JSON.stringify(stored.toObject())).not.toContain('4242');

      // Stock was reserved by the hold and is not incremented again on confirmation.
      const updatedEvent = await Event.findById(event._id);
      expect(tierByName(updatedEvent, 'General').quantitySold).toBe(2);

      const detail = await getDetail(alice.auth, booking.bookingRef);
      expect(detail.status).toBe(200);
      expect(detail.body.data.booking.status).toBe('CONFIRMED');
      expect(detail.body.data.booking.attendees).toHaveLength(2);
      expect(detail.body.data.booking.payment).toMatchObject({
        status: 'SUCCEEDED',
        amount: 200000,
        currency: 'INR',
        paymentMethod: 'card: visa ****4242',
      });
      expect(detail.body.data.booking.payment).not.toHaveProperty('clientSecret');

      const tickets = await request(app)
        .get(`/api/bookings/${booking.bookingRef}/tickets`)
        .set('Authorization', alice.auth);
      expect(tickets.status).toBe(200);
      expect(tickets.body.data.bookingRef).toBe(booking.bookingRef);
      expect(tickets.body.data.tickets.map((ticket) => ticket.ticketCode).sort()).toEqual([...codes].sort());
      expect(tickets.body.data.tickets[0].name).toBe('Alice Sharma');

      const notes = await Notification.find({ userId: alice.user._id });
      expect(notes.filter((note) => note.type === 'BOOKING_CONFIRMED')).toHaveLength(1);
      expect(notes.filter((note) => note.type === 'PAYMENT_SUCCEEDED')).toHaveLength(1);
    });

    it('treats duplicate webhook deliveries idempotently and issues tickets only once', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      const { payment, eventId } = await confirmHold(alice.auth, booking, {}, 'evt_fixed_duplicate');

      const stored = await Booking.findById(booking._id);
      const originalCodes = stored.attendees.map((a) => a.ticketCode);
      const noteCount = await Notification.countDocuments({ userId: alice.user._id });
      const object = intentObject(payment);

      // Exact same Stripe event ID as the confirming delivery.
      const sameEvent = eventPayload('payment_intent.succeeded', object, eventId);
      const firstDelivery = await sendWebhook(sameEvent);
      expect(firstDelivery.status).toBe(200);
      expect(firstDelivery.body.data).toMatchObject({ received: true, duplicate: true });
      const secondDelivery = await sendWebhook(sameEvent);
      expect(secondDelivery.status).toBe(200);
      expect(secondDelivery.body.data).toMatchObject({ received: true, duplicate: true });

      // Same payment, brand new event ID (Stripe retry after endpoint reset).
      const newEventDelivery = await sendWebhook(eventPayload('payment_intent.succeeded', object));
      expect(newEventDelivery.status).toBe(200);
      expect(newEventDelivery.body.data).toMatchObject({ received: true });

      const after = await Booking.findById(booking._id);
      expect(after.status).toBe('CONFIRMED');
      expect(after.attendees.map((a) => a.ticketCode)).toEqual(originalCodes);
      expect(await Payment.countDocuments({ bookingId: booking._id })).toBe(1);
      expect(await Notification.countDocuments({ userId: alice.user._id })).toBe(noteCount);
    });

    it('handles out-of-order failure/cancel events after success without downgrading state', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);
      const paidAt = (await Payment.findById(payment._id)).paidAt;
      const code = (await Booking.findById(booking._id)).attendees[0].ticketCode;

      const failed = await sendWebhook(
        eventPayload('payment_intent.payment_failed', {
          id: payment.providerPaymentIntentId,
          last_payment_error: { code: 'card_declined' },
        })
      );
      expect(failed.status).toBe(200);

      const canceled = await sendWebhook(
        eventPayload('payment_intent.canceled', { id: payment.providerPaymentIntentId })
      );
      expect(canceled.status).toBe(200);

      const afterPayment = await Payment.findById(payment._id);
      expect(afterPayment.status).toBe('SUCCEEDED');
      expect(afterPayment.failureReason).toBeFalsy();
      expect(afterPayment.paidAt.getTime()).toBe(paidAt.getTime());
      const afterBooking = await Booking.findById(booking._id);
      expect(afterBooking.status).toBe('CONFIRMED');
      expect(afterBooking.attendees[0].ticketCode).toBe(code);
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'PAYMENT_FAILED' })).toBe(0);
    });

    it('marks a failed payment, keeps the hold, and allows a retry with a new PaymentIntent', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const firstIntent = await createIntent(alice.auth, booking._id);
      const firstPayment = await Payment.findById(firstIntent.body.data.paymentId);

      const failed = await sendWebhook(
        eventPayload('payment_intent.payment_failed', {
          id: firstPayment.providerPaymentIntentId,
          last_payment_error: { code: 'card_declined', decline_code: 'insufficient_funds' },
        })
      );
      expect(failed.status).toBe(200);

      const afterFailure = await Payment.findById(firstPayment._id);
      expect(afterFailure.status).toBe('FAILED');
      expect(afterFailure.failureReason).toBe('card_declined: insufficient_funds');
      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
      expect((await Event.findById(event._id)).ticketTypes[0].quantitySold).toBe(1);
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'PAYMENT_FAILED' })).toBe(1);

      const tickets = await request(app)
        .get(`/api/bookings/${booking.bookingRef}/tickets`)
        .set('Authorization', alice.auth);
      expect(tickets.status).toBe(409);

      // Retry creates a new PaymentIntent (attempt 2); failed intent is not reused.
      const retry = await createIntent(alice.auth, booking._id);
      expect(retry.status).toBe(200);
      expect(retry.body.data.paymentId).not.toBe(String(firstPayment._id));
      expect(retry.body.data.clientSecret).toBe('pi_test_2_secret_test');
      expect(stripeService.createPaymentIntent).toHaveBeenCalledTimes(2);
      expect(stripeService.createPaymentIntent.mock.calls[1][1].idempotencyKey).toBe(
        `payment-intent-${booking.bookingRef}-2`
      );

      const secondPayment = await Payment.findById(retry.body.data.paymentId);
      await sendWebhook(eventPayload('payment_intent.succeeded', intentObject(secondPayment)));

      expect((await Payment.findById(firstPayment._id)).status).toBe('FAILED');
      expect((await Payment.findById(secondPayment._id)).status).toBe('SUCCEEDED');
      const confirmed = await Booking.findById(booking._id);
      expect(confirmed.status).toBe('CONFIRMED');
      expect(String(confirmed.paymentId)).toBe(String(secondPayment._id));
      const detail = await getDetail(alice.auth, booking.bookingRef);
      expect(detail.body.data.booking.payment._id).toBe(String(secondPayment._id));
      expect((await Event.findById(event._id)).ticketTypes[0].quantitySold).toBe(1);
    });

    it('rejects a succeeded webhook whose amount or currency does not match the booking', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      const intent = await createIntent(alice.auth, booking._id);
      const payment = await Payment.findById(intent.body.data.paymentId);

      const wrongAmount = await sendWebhook(
        eventPayload(
          'payment_intent.succeeded',
          intentObject(payment, { amount_received: 199999 })
        )
      );
      expect(wrongAmount.status).toBe(200);

      const afterAmount = await Payment.findById(payment._id);
      expect(afterAmount.status).toBe('FAILED');
      expect(afterAmount.failureReason).toMatch(/amount or currency does not match/i);
      expect((await Booking.findById(booking._id)).status).toBe('PENDING_PAYMENT');
      expect(
        (await Booking.findById(booking._id)).attendees.every((a) => !a.ticketCode)
      ).toBe(true);
      const noTicketsYet = await request(app)
        .get(`/api/bookings/${booking.bookingRef}/tickets`)
        .set('Authorization', alice.auth);
      expect(noTicketsYet.status).toBe(409);
      expect((await Event.findById(event._id)).ticketTypes[0].quantitySold).toBe(2);

      // Currency mismatch on a fresh booking.
      const secondBooking = await createHold(bob.auth, { quantity: 1 });
      const secondIntent = await createIntent(bob.auth, secondBooking._id);
      const secondPayment = await Payment.findById(secondIntent.body.data.paymentId);
      const wrongCurrency = await sendWebhook(
        eventPayload(
          'payment_intent.succeeded',
          intentObject(secondPayment, { currency: 'usd' })
        )
      );
      expect(wrongCurrency.status).toBe(200);
      expect((await Payment.findById(secondPayment._id)).status).toBe('FAILED');
      expect((await Booking.findById(secondBooking._id)).status).toBe('PENDING_PAYMENT');
      expect(
        (await Booking.findById(secondBooking._id)).attendees.every((a) => !a.ticketCode)
      ).toBe(true);
    });

    it('revives an EXPIRED booking when stock can be re-reserved on a late payment', async () => {
      const small = await createEvent(organizer._id, {
        slug: unique('late-ok'),
        ticketTypes: [
          makeTier({ name: 'General', price: 100000, quantityTotal: 3, maxPerBooking: 3 }),
        ],
      });
      const tierId = String(tierByName(small, 'General')._id);
      const booking = await createHold(alice.auth, {
        eventId: small._id,
        tierId,
        quantity: 2,
      });
      const intent = await createIntent(alice.auth, booking._id);
      const payment = await Payment.findById(intent.body.data.paymentId);

      await Booking.updateOne({ _id: booking._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      const expired = await expireHolds();
      expect(expired.expired).toBe(1);
      expect((await Booking.findById(booking._id)).status).toBe('EXPIRED');
      expect(tierByName(await Event.findById(small._id), 'General').quantitySold).toBe(0);

      const res = await sendWebhook(eventPayload('payment_intent.succeeded', intentObject(payment)));
      expect(res.status).toBe(200);

      const revived = await Booking.findById(booking._id);
      expect(revived.status).toBe('CONFIRMED');
      expect(revived.cancellationReason).toBeUndefined();
      expect(revived.attendees).toHaveLength(2);
      expect(revived.attendees.every((a) => /^TKT-/.test(a.ticketCode))).toBe(true);
      expect(tierByName(await Event.findById(small._id), 'General').quantitySold).toBe(2);

      const paid = await Payment.findById(payment._id);
      expect(paid.status).toBe('SUCCEEDED');
      expect(paid.refundRequired).toBe(false);
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'BOOKING_CONFIRMED' })).toBe(1);
    });

    it('never issues tickets for a late payment when inventory is gone; marks refundRequired and refunds as admin', async () => {
      const tiny = await createEvent(organizer._id, {
        slug: unique('late-gone'),
        ticketTypes: [
          makeTier({ name: 'General', price: 100000, quantityTotal: 1, maxPerBooking: 1 }),
        ],
      });
      const tierId = String(tierByName(tiny, 'General')._id);

      const booking = await createHold(alice.auth, { eventId: tiny._id, tierId, quantity: 1 });
      const intent = await createIntent(alice.auth, booking._id);
      const payment = await Payment.findById(intent.body.data.paymentId);

      await Booking.updateOne({ _id: booking._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await expireHolds();
      expect(tierByName(await Event.findById(tiny._id), 'General').quantitySold).toBe(0);

      // Another user takes the last ticket before the late webhook arrives.
      const bobHold = await createHold(bob.auth, { eventId: tiny._id, tierId, quantity: 1 });
      expect(tierByName(await Event.findById(tiny._id), 'General').quantitySold).toBe(1);

      const res = await sendWebhook(eventPayload('payment_intent.succeeded', intentObject(payment)));
      expect(res.status).toBe(200);

      const stored = await Booking.findById(booking._id);
      expect(stored.status).toBe('EXPIRED');
      expect(stored.attendees.every((a) => !a.ticketCode)).toBe(true);
      expect(tierByName(await Event.findById(tiny._id), 'General').quantitySold).toBe(1);

      const paid = await Payment.findById(payment._id);
      expect(paid.status).toBe('SUCCEEDED');
      expect(paid.refundRequired).toBe(true);
      expect(paid.paidAt).toBeTruthy();

      const tickets = await request(app)
        .get(`/api/bookings/${booking.bookingRef}/tickets`)
        .set('Authorization', alice.auth);
      expect(tickets.status).toBe(409);

      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'SYSTEM' })).toBe(1);

      // Refund permissions: owner cannot refund, non-admin is forbidden, admin succeeds.
      const ownerRefund = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', alice.auth)
        .send({});
      expect(ownerRefund.status).toBe(403);

      const forbidden = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', bob.auth)
        .send({});
      expect(forbidden.status).toBe(403);

      const refunded = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Late payment recovery' });
      expect(refunded.status).toBe(200);
      expect(refunded.body.data.payment.status).toBe('REFUNDED');
      expect(refunded.body.data.payment.refundRequired).toBe(false);
      expect(refunded.body.data.payment.amountRefunded).toBe(100000);
      expect(refunded.body.data.payment.refunds[0]).toMatchObject({
        providerRefundId: 're_test_1',
        amount: 100000,
        reason: 'Late payment recovery',
        status: 'SUCCEEDED',
      });
      expect(stripeService.createRefund).toHaveBeenCalledTimes(1);
      const [refundParams, refundOptions] = stripeService.createRefund.mock.calls[0];
      expect(refundParams).toEqual({
        payment_intent: payment.providerPaymentIntentId,
        amount: 100000,
        metadata: {
          paymentId: String(payment._id),
          bookingId: String(booking._id),
          reason: 'Late payment recovery',
        },
      });
      expect(refundOptions.idempotencyKey).toMatch(new RegExp(`^refund-${payment._id}-`));

      expect((await Booking.findById(booking._id)).status).toBe('EXPIRED');
      expect((await Booking.findById(bobHold._id)).status).toBe('PENDING_PAYMENT');
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'REFUND_PROCESSED' })).toBe(1);

      const secondRefund = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(secondRefund.status).toBe(409);
    });

    it('flags a second successful payment for an already-confirmed booking for refund without regenerating tickets', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment: firstPayment } = await confirmHold(alice.auth, booking);
      const before = await Booking.findById(booking._id);
      const originalCode = before.attendees[0].ticketCode;

      const duplicatePayment = await Payment.create({
        bookingId: booking._id,
        userId: alice.user._id,
        organizerId: organizer._id,
        amount: before.totalAmount,
        currency: before.currency,
        providerPaymentIntentId: 'pi_duplicate_test',
        status: 'REQUIRES_PAYMENT',
      });

      const res = await sendWebhook(
        eventPayload('payment_intent.succeeded', intentObject(duplicatePayment))
      );
      expect(res.status).toBe(200);

      const after = await Booking.findById(booking._id);
      expect(after.status).toBe('CONFIRMED');
      expect(String(after.paymentId)).toBe(String(firstPayment._id));
      expect(after.attendees[0].ticketCode).toBe(originalCode);
      expect((await Payment.findById(firstPayment._id)).refundRequired).toBe(false);

      const duplicate = await Payment.findById(duplicatePayment._id);
      expect(duplicate.status).toBe('SUCCEEDED');
      expect(duplicate.refundRequired).toBe(true);
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'SYSTEM' })).toBe(1);

      // Refunding the duplicate payment must not change the confirmed booking.
      const refunded = await request(app)
        .post(`/api/payments/${duplicate._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Duplicate payment' });
      expect(refunded.status).toBe(200);
      expect(refunded.body.data.payment.status).toBe('REFUNDED');
      expect((await Booking.findById(booking._id)).status).toBe('CONFIRMED');
    });
  });

  describe('concurrency and idempotency guards', () => {
    it('persists only one payment attempt and client secret under concurrent intent requests', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });

      const [first, second] = await Promise.all([
        createIntent(alice.auth, booking._id),
        createIntent(alice.auth, booking._id),
      ]);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(first.body.data.paymentId).toBe(second.body.data.paymentId);
      expect(first.body.data.clientSecret).toBe(second.body.data.clientSecret);

      const stored = await Payment.find({ bookingId: booking._id });
      expect(stored).toHaveLength(1);
      expect(stored[0].status).toBe('REQUIRES_PAYMENT');
      const expectedSecret = intentSecrets.get(stored[0].providerPaymentIntentId);
      expect(first.body.data.clientSecret).toBe(expectedSecret);

      // Both requests used the same Stripe idempotency key.
      const keys = stripeService.createPaymentIntent.mock.calls.map(
        (call) => call[1]?.idempotencyKey
      );
      expect(new Set(keys).size).toBe(1);
    });

    it('issues at most one refund and one 409 under concurrent admin refund requests', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      stripeService.createRefund.mockImplementation(async (params) => {
        refundCounter += 1;
        await new Promise((resolve) => setTimeout(resolve, 30));
        return { id: `re_concurrent_${refundCounter}`, amount: params.amount, status: 'succeeded' };
      });

      const [first, second] = await Promise.all([
        request(app)
          .post(`/api/payments/${payment._id}/refund`)
          .set('Authorization', admin.auth)
          .send({ reason: 'Concurrent refund' }),
        request(app)
          .post(`/api/payments/${payment._id}/refund`)
          .set('Authorization', admin.auth)
          .send({ reason: 'Concurrent refund' }),
      ]);

      const statuses = [first.status, second.status].sort();
      expect(statuses).toEqual([200, 409]);
      expect(stripeService.createRefund).toHaveBeenCalledTimes(1);

      const stored = await Payment.findById(payment._id);
      expect(stored.status).toBe('REFUNDED');
      expect(stored.amountRefunded).toBe(payment.amount);
      expect(stored.refunds).toHaveLength(1);
      expect(stored.refundInProgress).toBe(false);
      expect((await Booking.findById(booking._id)).status).toBe('REFUNDED');
      expect(
        await Notification.countDocuments({ userId: alice.user._id, type: 'REFUND_PROCESSED' })
      ).toBe(1);
    });

    it('rate limits booking and payment-intent routes per user (20 per 10 min)', async () => {
      const carol = await createUser({ name: 'Carol Rate' });
      const fakeBookingId = '64b000000000000000000999';

      // Isolated app with fresh limiter instances so the global test counters
      // and the shared API limiter are not affected.
      const limitedApp = express();
      limitedApp.use(express.json());
      limitedApp.use(
        '/api/bookings',
        createBookingRouter({ limiter: createUserRateLimiter({ limit: 20 }) })
      );
      limitedApp.use(
        '/api/payments',
        createPaymentRouter({ limiter: createUserRateLimiter({ limit: 20 }) })
      );
      limitedApp.use(errorHandler);

      for (let i = 0; i < 20; i += 1) {
        const res = await request(limitedApp)
          .post('/api/payments/intents')
          .set('Authorization', carol.auth)
          .send({ bookingId: fakeBookingId });
        expect(res.status).toBe(404);
      }
      const blockedIntent = await request(limitedApp)
        .post('/api/payments/intents')
        .set('Authorization', carol.auth)
        .send({ bookingId: fakeBookingId });
      expect(blockedIntent.status).toBe(429);

      for (let i = 0; i < 20; i += 1) {
        const res = await request(limitedApp)
          .post('/api/bookings')
          .set('Authorization', carol.auth)
          .set('Idempotency-Key', unique('idem-rate'))
          .send({ eventId: fakeBookingId, items: [] });
        expect(res.status).toBe(400);
      }
      const blockedBooking = await request(limitedApp)
        .post('/api/bookings')
        .set('Authorization', carol.auth)
        .set('Idempotency-Key', unique('idem-rate'))
        .send({ eventId: fakeBookingId, items: [] });
      expect(blockedBooking.status).toBe(429);
    });

    it('releases the refund claim after a Stripe error so a later retry can succeed', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      stripeService.createRefund.mockRejectedValueOnce(new Error('Stripe is down'));
      const failed = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(failed.status).toBe(502);
      expect((await Payment.findById(payment._id)).refundInProgress).toBe(false);

      const retried = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(retried.status).toBe(200);
      expect((await Payment.findById(payment._id)).status).toBe('REFUNDED');
    });

    it('recovers a stale refund claim (crashed request) and reuses the same Stripe idempotency key', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      // Simulate a crashed refund request that left the claim behind.
      await Payment.updateOne(
        { _id: payment._id },
        {
          $set: {
            refundInProgress: true,
            refundStartedAt: new Date(Date.now() - 11 * 60 * 1000),
            refundClaimId: 'crashed-claim-1',
          },
        }
      );

      const refunded = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Recovered refund' });
      expect(refunded.status).toBe(200);

      // The retry checks Stripe's refund list before it creates a refund.
      expect(stripeService.listRefunds).toHaveBeenCalledWith({
        payment_intent: payment.providerPaymentIntentId,
        limit: 100,
      });
      expect(stripeService.createRefund).toHaveBeenCalledTimes(1);
      const [params, options] = stripeService.createRefund.mock.calls[0];
      expect(options.idempotencyKey).toBe(`refund-${payment._id}-crashed-claim-1`);
      expect(params.amount).toBe(payment.amount);

      const stored = await Payment.findById(payment._id);
      expect(stored.status).toBe('REFUNDED');
      expect(stored.refundInProgress).toBe(false);
      expect(stored.refundClaimId).toBeUndefined();
      expect(stored.refundStartedAt).toBeUndefined();
      expect(stored.refunds).toHaveLength(1);
    });

    it('recovers after a long outage (>24h) by recording the Stripe refund that already exists and never issuing a second one', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      // More than 24 hours: Stripe has expired the old idempotency key, so a
      // retry with that key alone would create a second refund.
      await Payment.updateOne(
        { _id: payment._id },
        {
          $set: {
            refundInProgress: true,
            refundStartedAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
            refundClaimId: 'old-claim-1',
          },
        }
      );
      stripeService.listRefunds.mockResolvedValue({
        data: [
          {
            id: 're_already_done',
            amount: payment.amount,
            status: 'succeeded',
            payment_intent: payment.providerPaymentIntentId,
            metadata: { reason: 'Customer cancelled' },
          },
        ],
      });

      const refunded = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Retry after outage' });
      expect(refunded.status).toBe(200);
      expect(refunded.body.data.payment.status).toBe('REFUNDED');
      expect(refunded.body.data.payment.amountRefunded).toBe(payment.amount);

      // No new Stripe refund, no new idempotency key use.
      expect(stripeService.createRefund).not.toHaveBeenCalled();
      expect(stripeService.listRefunds).toHaveBeenCalledTimes(1);

      const stored = await Payment.findById(payment._id);
      expect(stored.status).toBe('REFUNDED');
      expect(stored.amountRefunded).toBe(payment.amount);
      expect(stored.refundInProgress).toBe(false);
      expect(stored.refundClaimId).toBeUndefined();
      expect(stored.refundStartedAt).toBeUndefined();
      expect(stored.refunds).toHaveLength(1);
      expect(stored.refunds[0].providerRefundId).toBe('re_already_done');
      expect(stored.refunds[0].reason).toBe('Customer cancelled');
      expect((await Booking.findById(booking._id)).status).toBe('REFUNDED');
      expect(
        await Notification.countDocuments({ userId: alice.user._id, type: 'REFUND_PROCESSED' })
      ).toBe(1);

      // A later retry cannot refund again.
      const second = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(second.status).toBe(409);
      expect(stripeService.createRefund).not.toHaveBeenCalled();
      expect((await Payment.findById(payment._id)).refunds).toHaveLength(1);
    });

    it('treats failed Stripe refunds as not refunded, creates one refund after a long outage, and blocks a duplicate retry', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      await Payment.updateOne(
        { _id: payment._id },
        {
          $set: {
            refundInProgress: true,
            refundStartedAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
            refundClaimId: 'old-claim-2',
          },
        }
      );
      stripeService.listRefunds.mockResolvedValue({
        data: [
          { id: 're_failed_old', amount: payment.amount, status: 'failed' },
          { id: 're_canceled_old', amount: payment.amount, status: 'canceled' },
        ],
      });

      const refunded = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(refunded.status).toBe(200);
      expect(stripeService.createRefund).toHaveBeenCalledTimes(1);
      expect(stripeService.createRefund.mock.calls[0][0].amount).toBe(payment.amount);

      const stored = await Payment.findById(payment._id);
      expect(stored.status).toBe('REFUNDED');
      expect(stored.refunds).toHaveLength(1);
      expect(stored.refunds[0].providerRefundId).toBe('re_test_1');
      expect(stored.refundClaimId).toBeUndefined();

      // Duplicate retry is rejected and does not touch Stripe.
      const second = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(second.status).toBe(409);
      expect(stripeService.createRefund).toHaveBeenCalledTimes(1);
      expect(stripeService.listRefunds).toHaveBeenCalledTimes(1);
      expect((await Payment.findById(payment._id)).refunds).toHaveLength(1);
    });

    it('does not create another refund when Stripe already has a pending refund, and does not list refunds for a first attempt', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      // First attempt: no previous claim, so no refund list call is needed.
      const fresh = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(fresh.status).toBe(200);
      expect(stripeService.listRefunds).not.toHaveBeenCalled();
      expect(stripeService.createRefund).toHaveBeenCalledTimes(1);

      // Pending refund left behind by a crashed or long-outage attempt.
      const secondBooking = await createHold(bob.auth, { quantity: 1 });
      const second = await confirmHold(bob.auth, secondBooking);
      await Payment.updateOne(
        { _id: second.payment._id },
        {
          $set: {
            refundInProgress: true,
            refundStartedAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
            refundClaimId: 'old-claim-3',
          },
        }
      );
      stripeService.listRefunds.mockResolvedValue({
        data: [
          {
            id: 're_pending_old',
            amount: second.payment.amount,
            status: 'pending',
            payment_intent: second.payment.providerPaymentIntentId,
          },
        ],
      });
      stripeService.createRefund.mockClear();

      const recovered = await request(app)
        .post(`/api/payments/${second.payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(recovered.status).toBe(200);
      expect(stripeService.createRefund).not.toHaveBeenCalled();

      const stored = await Payment.findById(second.payment._id);
      expect(stored.refunds).toHaveLength(1);
      expect(stored.refunds[0].providerRefundId).toBe('re_pending_old');
      expect(stored.refunds[0].status).toBe('PENDING');
      expect(stored.refundInProgress).toBe(false);
      expect(stored.refundClaimId).toBeUndefined();
    });

    it('keeps the refund claim released when the Stripe refund list cannot be reached', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);
      await Payment.updateOne(
        { _id: payment._id },
        {
          $set: {
            refundInProgress: true,
            refundStartedAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
            refundClaimId: 'old-claim-4',
          },
        }
      );
      stripeService.listRefunds.mockRejectedValueOnce(new Error('Stripe is down'));

      const failed = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(failed.status).toBe(502);
      expect(stripeService.createRefund).not.toHaveBeenCalled();

      const stored = await Payment.findById(payment._id);
      expect(stored.status).toBe('SUCCEEDED');
      expect(stored.refundInProgress).toBe(false);
      expect(stored.refunds).toHaveLength(0);
    });

    it('blocks a fresh refund claim, but lets refund webhooks through after a claim goes stale', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      await Payment.updateOne(
        { _id: payment._id },
        {
          $set: {
            refundInProgress: true,
            refundStartedAt: new Date(),
            refundClaimId: 'active-claim',
          },
        }
      );

      const blocked = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({});
      expect(blocked.status).toBe(409);
      expect(stripeService.createRefund).not.toHaveBeenCalled();

      const chargeRefunded = {
        id: 'ch_test_123',
        payment_intent: payment.providerPaymentIntentId,
        amount_refunded: payment.amount,
        refunds: {
          data: [{ id: 're_webhook_1', amount: payment.amount, status: 'succeeded' }],
        },
      };

      // Active claim: webhook is asked to retry.
      const activeWebhook = await sendWebhook(eventPayload('charge.refunded', chargeRefunded));
      expect(activeWebhook.status).toBe(409);

      // Stale claim: the webhook is processed.
      await Payment.updateOne(
        { _id: payment._id },
        { $set: { refundStartedAt: new Date(Date.now() - 11 * 60 * 1000) } }
      );
      const staleWebhook = await sendWebhook(eventPayload('charge.refunded', chargeRefunded));
      expect(staleWebhook.status).toBe(200);
      expect((await Payment.findById(payment._id)).amountRefunded).toBe(payment.amount);
    });
  });

  describe('refunds, cancellation and payment history', () => {
    it('requires a refund on confirmed-booking cancellation, releases stock once and refunds to REFUNDED', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      const { payment } = await confirmHold(alice.auth, booking);
      expect(tierByName(await Event.findById(event._id), 'General').quantitySold).toBe(2);

      const unauth = await request(app).post(`/api/bookings/${booking.bookingRef}/cancel`).send({});
      expect(unauth.status).toBe(401);

      const cancelled = await request(app)
        .post(`/api/bookings/${booking.bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.data.booking.status).toBe('CANCELLED');
      expect(cancelled.body.data.refundRequired).toBe(true);
      expect(tierByName(await Event.findById(event._id), 'General').quantitySold).toBe(0);
      expect((await Payment.findById(payment._id)).refundRequired).toBe(true);

      // Duplicate cancel is rejected and does not release stock twice.
      const other = await createHold(bob.auth, { quantity: 2 });
      expect(other.quantity).toBeUndefined();
      const duplicate = await request(app)
        .post(`/api/bookings/${booking.bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      expect(duplicate.status).toBe(409);
      expect(tierByName(await Event.findById(event._id), 'General').quantitySold).toBe(2);

      const refunded = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Customer cancelled' });
      expect(refunded.status).toBe(200);
      expect(refunded.body.data.payment.status).toBe('REFUNDED');
      expect(refunded.body.data.payment.refundRequired).toBe(false);
      expect(refunded.body.data.payment.amountRefunded).toBe(200000);

      const stored = await Booking.findById(booking._id);
      expect(stored.status).toBe('CANCELLED'); // Refund does not overwrite CANCELLED.
      expect(stored.refundedAt).toBeUndefined();
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'REFUND_PROCESSED' })).toBe(1);
    });

    it('rejects cancelling a confirmed booking after the event has started', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      await confirmHold(alice.auth, booking);
      await Event.updateOne({ _id: event._id }, { $set: { startDate: new Date(Date.now() - hour) } });

      const res = await request(app)
        .post(`/api/bookings/${booking.bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Booking can no longer be cancelled after the event has started');
      expect((await Booking.findById(booking._id)).status).toBe('CONFIRMED');
      expect(tierByName(await Event.findById(event._id), 'General').quantitySold).toBe(2);
    });

    it('completes cancellation for a cancelled event without releasing frozen stock', async () => {
      const booking = await createHold(alice.auth, { quantity: 2 });
      await confirmHold(alice.auth, booking);
      await Event.updateOne({ _id: event._id }, { $set: { status: 'CANCELLED' } });

      const res = await request(app)
        .post(`/api/bookings/${booking.bookingRef}/cancel`)
        .set('Authorization', alice.auth)
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.data.booking.status).toBe('CANCELLED');
      expect(res.body.data.booking.cancellationReason).toBe('EVENT_CANCELLED');
      expect(res.body.data.refundRequired).toBe(true);
      expect(tierByName(await Event.findById(event._id), 'General').quantitySold).toBe(2);
    });

    it('keeps the payment unchanged when the Stripe refund call fails', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);
      stripeService.createRefund.mockRejectedValueOnce(new Error('Stripe is down'));

      const res = await request(app)
        .post(`/api/payments/${payment._id}/refund`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Event cancelled' });
      expect(res.status).toBe(502);
      const stored = await Payment.findById(payment._id);
      expect(stored.status).toBe('SUCCEEDED');
      expect(stored.amountRefunded).toBe(0);
      expect(stored.refunds).toHaveLength(0);
    });

    it('syncs refund.updated and charge.refunded webhooks to payment and booking state', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);
      expect(payment.amount).toBe(100000);

      const refundEvent = eventPayload('refund.updated', {
        id: 're_sync_1',
        object: 'refund',
        payment_intent: payment.providerPaymentIntentId,
        amount: 100000,
        status: 'succeeded',
        created: Math.floor(Date.now() / 1000),
        metadata: { reason: 'Synced refund' },
      });
      const first = await sendWebhook(refundEvent);
      expect(first.status).toBe(200);

      let updated = await Payment.findById(payment._id);
      expect(updated.status).toBe('REFUNDED');
      expect(updated.amountRefunded).toBe(100000);
      expect(updated.refunds).toHaveLength(1);
      expect(updated.refunds[0]).toMatchObject({
        providerRefundId: 're_sync_1',
        amount: 100000,
        status: 'SUCCEEDED',
        reason: 'Synced refund',
      });
      let storedBooking = await Booking.findById(booking._id);
      expect(storedBooking.status).toBe('REFUNDED');
      expect(storedBooking.refundedAt).toBeTruthy();

      const duplicate = await sendWebhook(refundEvent);
      expect(duplicate.status).toBe(200);
      expect(duplicate.body.data).toMatchObject({ received: true, duplicate: true });
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'REFUND_PROCESSED' })).toBe(1);

      // A failed second refund does not undo the succeeded refund.
      const failedRefund = await sendWebhook(
        eventPayload('refund.updated', {
          id: 're_sync_2',
          object: 'refund',
          payment_intent: payment.providerPaymentIntentId,
          amount: 100000,
          status: 'failed',
        })
      );
      expect(failedRefund.status).toBe(200);
      updated = await Payment.findById(payment._id);
      expect(updated.status).toBe('REFUNDED');
      expect(updated.amountRefunded).toBe(100000);
      expect(updated.refunds.find((r) => r.providerRefundId === 're_sync_2').status).toBe('FAILED');

      // charge.refunded on another confirmed booking.
      const bobBooking = await createHold(bob.auth, { quantity: 1 });
      const { payment: bobPayment } = await confirmHold(bob.auth, bobBooking);
      const chargeEvent = await sendWebhook(
        eventPayload('charge.refunded', {
          id: bobPayment.providerChargeId,
          object: 'charge',
          payment_intent: bobPayment.providerPaymentIntentId,
          amount: 100000,
          amount_refunded: 100000,
          refunds: { data: [{ id: 're_charge_1', amount: 100000, status: 'succeeded' }] },
        })
      );
      expect(chargeEvent.status).toBe(200);
      const bobAfter = await Payment.findById(bobPayment._id);
      expect(bobAfter.status).toBe('REFUNDED');
      expect(bobAfter.amountRefunded).toBe(100000);
      expect(bobAfter.refunds[0].providerRefundId).toBe('re_charge_1');
      expect((await Booking.findById(bobBooking._id)).status).toBe('REFUNDED');
    });

    it('lists payment history for the owner only and hides internal fields', async () => {
      const booking = await createHold(alice.auth, { quantity: 1 });
      const { payment } = await confirmHold(alice.auth, booking);

      const mine = await request(app).get('/api/payments/me').set('Authorization', alice.auth);
      expect(mine.status).toBe(200);
      expect(mine.body.data).toHaveLength(1);
      expect(mine.body.meta).toMatchObject({ page: 1, limit: 12, total: 1, totalPages: 1 });
      expect(mine.body.data[0]).toMatchObject({
        _id: String(payment._id),
        bookingId: booking._id,
        amount: 100000,
        currency: 'INR',
        status: 'SUCCEEDED',
      });
      expect(mine.body.data[0]).not.toHaveProperty('clientSecret');
      expect(mine.body.data[0]).not.toHaveProperty('processedWebhookEventIds');

      const others = await request(app).get('/api/payments/me').set('Authorization', bob.auth);
      expect(others.status).toBe(200);
      expect(others.body.data).toHaveLength(0);

      const ownerView = await request(app)
        .get(`/api/payments/${payment._id}`)
        .set('Authorization', alice.auth);
      expect(ownerView.status).toBe(200);
      expect(ownerView.body.data.payment.status).toBe('SUCCEEDED');

      const otherView = await request(app)
        .get(`/api/payments/${payment._id}`)
        .set('Authorization', bob.auth);
      expect(otherView.status).toBe(404);

      const adminView = await request(app)
        .get(`/api/payments/${payment._id}`)
        .set('Authorization', admin.auth);
      expect(adminView.status).toBe(200);

      const invalid = await request(app).get('/api/payments/nope').set('Authorization', alice.auth);
      expect(invalid.status).toBe(400);

      const unauth = await request(app).get('/api/payments/me');
      expect(unauth.status).toBe(401);
    });
  });
});
