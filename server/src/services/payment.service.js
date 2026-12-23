import {
  BOOKING_STATUSES,
  DEMO_PAYMENT_METHODS,
  DEMO_PAYMENT_METHOD_VALUES,
  NOTIFICATION_TYPES,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  REFUND_STATUSES,
  USER_ROLES,
} from '../config/constants.js';
import { env } from '../config/env.js';
import { Booking, Payment } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { buildMeta } from '../utils/pagination.js';
import { logger } from '../utils/logger.js';
import { randomUUID } from '../utils/codes.js';
import * as stripeService from './stripe.service.js';
import { releaseItems, reserveTier } from './inventory.service.js';
import {
  conditionalConfirm,
  expireBookingById,
  getPaymentForBooking,
  notifyBookingConfirmed,
  serializeBookingDetail,
} from './booking.service.js';
import { notify } from './notification.service.js';

/* -------------------------------------------------------------------------- */
/* Serialization                                                               */
/* -------------------------------------------------------------------------- */

export function serializePayment(payment) {
  return {
    _id: String(payment._id),
    bookingId: String(payment.bookingId),
    amount: payment.amount,
    currency: payment.currency,
    provider: payment.provider,
    isDemo: payment.provider === PAYMENT_PROVIDERS.DEMO,
    status: payment.status,
    providerPaymentIntentId: payment.providerPaymentIntentId ?? null,
    providerChargeId: payment.providerChargeId ?? null,
    paymentMethod: payment.paymentMethod ?? null,
    amountRefunded: payment.amountRefunded ?? 0,
    refundRequired: Boolean(payment.refundRequired),
    failureReason: payment.failureReason ?? null,
    refunds: (payment.refunds || []).map((refund) => ({
      providerRefundId: refund.providerRefundId ?? null,
      amount: refund.amount,
      reason: refund.reason ?? null,
      status: refund.status,
      createdAt: refund.createdAt ?? null,
    })),
    paidAt: payment.paidAt ?? null,
    receiptUrl: payment.receiptUrl ?? null,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

/* -------------------------------------------------------------------------- */
/* PaymentIntent creation                                                      */
/* -------------------------------------------------------------------------- */

function mapStripeError(error) {
  // Configuration errors (for example a missing Stripe key) must stay clear
  // configuration errors, not look like a network outage.
  if (error instanceof ApiError) return error;
  logger.warn('Stripe request failed', error instanceof Error ? error : undefined);
  return new ApiError(502, 'Could not reach the payment provider. Please try again.');
}

async function confirmFreeBooking(booking, now) {
  const confirmed = await conditionalConfirm(
    booking._id,
    { status: BOOKING_STATUSES.PENDING_PAYMENT, expiresAt: { $gt: now } },
    {},
    now
  );

  if (confirmed) {
    await notifyBookingConfirmed(confirmed);
    return { free: true, booking: confirmed };
  }

  const fresh = await Booking.findById(booking._id);
  if (fresh && fresh.status === BOOKING_STATUSES.PENDING_PAYMENT && fresh.expiresAt <= now) {
    await expireBookingById(fresh._id, now);
  }
  const current = await Booking.findById(booking._id);
  if (current?.status === BOOKING_STATUSES.CONFIRMED) {
    return { free: true, booking: current };
  }
  if (current?.status === BOOKING_STATUSES.EXPIRED) {
    throw new ApiError(409, 'Reservation has expired. Please start a new booking.');
  }
  throw new ApiError(409, 'Booking is not awaiting payment');
}

/**
 * POST /api/payments/intents
 * Creates or reuses a Stripe PaymentIntent for a pending booking owned by the
 * signed-in user. Amount and currency come from the server-side booking only.
 */
export async function createPaymentIntentForBooking({ user, bookingId }) {
  const now = new Date();
  const booking = await Booking.findById(bookingId);
  if (!booking || String(booking.userId) !== String(user._id)) {
    throw ApiError.notFound('Booking not found');
  }

  if (
    booking.status === BOOKING_STATUSES.PENDING_PAYMENT &&
    booking.expiresAt &&
    booking.expiresAt <= now
  ) {
    await expireBookingById(booking._id, now);
    throw new ApiError(409, 'Reservation has expired. Please start a new booking.');
  }

  if (booking.status !== BOOKING_STATUSES.PENDING_PAYMENT) {
    throw new ApiError(409, 'Booking is not awaiting payment');
  }

  // Free booking (free event or 100% coupon): confirm on the server, no Stripe intent.
  if (booking.totalAmount === 0) {
    const result = await confirmFreeBooking(booking, now);
    const payment = await getPaymentForBooking(result.booking);
    return {
      free: true,
      booking: serializeBookingDetail(result.booking, { viewer: 'owner', payment }),
    };
  }

  // Reuse a usable PaymentIntent instead of creating a duplicate.
  const reusable = await Payment.findOne({
    bookingId: booking._id,
    status: { $in: [PAYMENT_STATUSES.REQUIRES_PAYMENT, PAYMENT_STATUSES.PROCESSING] },
    providerPaymentIntentId: { $type: 'string' },
  }).sort({ createdAt: -1 });

  if (reusable) {
    let existingIntent = null;
    try {
      existingIntent = await stripeService.retrievePaymentIntent(reusable.providerPaymentIntentId);
    } catch (error) {
      // Do not create a second intent when the existing one cannot be checked.
      logger.warn('Could not retrieve existing PaymentIntent', error instanceof Error ? error : undefined);
      throw mapStripeError(error);
    }

    if (
      existingIntent?.client_secret &&
      existingIntent.status !== 'canceled' &&
      existingIntent.status !== 'succeeded'
    ) {
      if (
        existingIntent.status === 'processing' &&
        reusable.status === PAYMENT_STATUSES.REQUIRES_PAYMENT
      ) {
        await Payment.updateOne(
          { _id: reusable._id, status: PAYMENT_STATUSES.REQUIRES_PAYMENT },
          { $set: { status: PAYMENT_STATUSES.PROCESSING } }
        );
      }
      return {
        paymentId: String(reusable._id),
        clientSecret: existingIntent.client_secret,
        amount: reusable.amount,
        currency: reusable.currency,
      };
    }

    if (existingIntent?.status === 'canceled') {
      await Payment.updateOne(
        {
          _id: reusable._id,
          status: { $in: [PAYMENT_STATUSES.REQUIRES_PAYMENT, PAYMENT_STATUSES.PROCESSING] },
        },
        { $set: { status: PAYMENT_STATUSES.CANCELED, failureReason: 'Payment intent was canceled' } }
      );
    }
  }

  const attemptNumber = (await Payment.countDocuments({ bookingId: booking._id })) + 1;
  const idempotencyKey = `payment-intent-${booking.bookingRef}-${attemptNumber}`;

  let intent;
  try {
    intent = await stripeService.createPaymentIntent(
      {
        amount: booking.totalAmount,
        currency: booking.currency.toLowerCase(),
        metadata: {
          bookingId: String(booking._id),
          bookingRef: booking.bookingRef,
          userId: String(user._id),
        },
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey }
    );
  } catch (error) {
    throw mapStripeError(error);
  }

  if (!intent?.id || !intent?.client_secret) {
    throw new ApiError(502, 'Payment provider returned an invalid response');
  }

  let payment;
  try {
    payment = await Payment.create({
      bookingId: booking._id,
      userId: user._id,
      organizerId: booking.organizerId,
      amount: booking.totalAmount,
      currency: booking.currency,
      provider: PAYMENT_PROVIDERS.STRIPE,
      providerPaymentIntentId: intent.id,
      idempotencyKey,
      status: PAYMENT_STATUSES.REQUIRES_PAYMENT,
    });
  } catch (error) {
    if (error?.code === 11000) {
      // A concurrent request won the race (same Stripe idempotency key).
      // Return that single stored attempt and its matching client secret.
      const existing = await Payment.findOne({
        $or: [{ idempotencyKey }, { providerPaymentIntentId: intent.id }],
      });
      if (existing) {
        let clientSecret = null;
        if (existing.providerPaymentIntentId) {
          try {
            const existingIntent = await stripeService.retrievePaymentIntent(
              existing.providerPaymentIntentId
            );
            clientSecret = existingIntent?.client_secret ?? null;
          } catch {
            clientSecret = null;
          }
        }
        return {
          paymentId: String(existing._id),
          clientSecret: clientSecret || intent.client_secret,
          amount: existing.amount,
          currency: existing.currency,
        };
      }
    }
    throw error;
  }

  return {
    paymentId: String(payment._id),
    clientSecret: intent.client_secret,
    amount: payment.amount,
    currency: payment.currency,
  };
}

/* -------------------------------------------------------------------------- */
/* Development-only demo payment provider                                      */
/* -------------------------------------------------------------------------- */

/** True only outside production and only with the explicit env switch on. */
export function isDemoPaymentsEnabled() {
  return env.NODE_ENV !== 'production' && env.DEMO_PAYMENTS_ENABLED === true;
}

/** Public payment configuration used by checkout to pick the right UI. */
export function getPaymentConfig() {
  const demo = isDemoPaymentsEnabled();
  return {
    demoPaymentsEnabled: demo,
    provider: demo ? PAYMENT_PROVIDERS.DEMO : PAYMENT_PROVIDERS.STRIPE,
    stripeConfigured: Boolean(env.STRIPE_SECRET_KEY),
    demoMethods: demo ? [...DEMO_PAYMENT_METHOD_VALUES] : [],
    currency: env.DEFAULT_CURRENCY,
  };
}

function demoMethodLabel(method, { upiId, bank } = {}) {
  let label;
  if (method === DEMO_PAYMENT_METHODS.UPI) label = `Demo UPI (${upiId || 'demo@booktora'})`;
  else if (method === DEMO_PAYMENT_METHODS.CREDIT_CARD) label = 'Demo Credit Card';
  else if (method === DEMO_PAYMENT_METHODS.DEBIT_CARD) label = 'Demo Debit Card';
  else if (method === DEMO_PAYMENT_METHODS.NET_BANKING) {
    label = bank ? `Demo Net Banking (${bank})` : 'Demo Net Banking';
  } else label = 'Demo Payment';
  return label.slice(0, 80);
}

/**
 * POST /api/payments/demo
 * Server-side simulated payment confirmation for development only.
 *
 * The server checks ownership, booking status, expiry, amount and currency
 * itself. A successful demo payment follows the same path as a verified Stripe
 * webhook: one conditional booking confirmation that generates unique ticket
 * codes, then payment SUCCEEDED. One payment record per booking (unique
 * idempotency key) makes retries and duplicate confirmations safe.
 */
export async function confirmDemoPaymentForBooking({ user, input }) {
  if (env.NODE_ENV === 'production') {
    throw new ApiError(403, 'Demo payments are not available in production');
  }
  if (env.DEMO_PAYMENTS_ENABLED !== true) {
    throw new ApiError(403, 'Demo payments are disabled on this server');
  }

  const now = new Date();
  const booking = await Booking.findById(input.bookingId);
  if (!booking || String(booking.userId) !== String(user._id)) {
    throw ApiError.notFound('Booking not found');
  }

  if (String(input.currency).toUpperCase() !== String(booking.currency).toUpperCase()) {
    throw new ApiError(400, 'Payment currency does not match the booking');
  }
  if (input.amount !== booking.totalAmount) {
    throw new ApiError(400, 'Payment amount does not match the booking total');
  }
  if (booking.totalAmount <= 0) {
    throw new ApiError(400, 'This booking does not need a demo payment');
  }

  if (
    booking.status === BOOKING_STATUSES.PENDING_PAYMENT &&
    booking.expiresAt &&
    booking.expiresAt <= now
  ) {
    await expireBookingById(booking._id, now);
    throw new ApiError(409, 'Reservation has expired. Please start a new booking.');
  }

  // Idempotent replay: a booking already confirmed by its demo payment returns
  // the same confirmation and the same tickets; no second payment is created.
  if (booking.status === BOOKING_STATUSES.CONFIRMED) {
    const existing = await getPaymentForBooking(booking);
    if (
      existing &&
      existing.provider === PAYMENT_PROVIDERS.DEMO &&
      existing.status === PAYMENT_STATUSES.SUCCEEDED
    ) {
      return {
        alreadyConfirmed: true,
        booking: serializeBookingDetail(booking, { viewer: 'owner', payment: existing }),
        payment: serializePayment(existing),
      };
    }
    throw new ApiError(409, 'Booking is already confirmed');
  }

  if (booking.status !== BOOKING_STATUSES.PENDING_PAYMENT) {
    throw new ApiError(
      409,
      booking.status === BOOKING_STATUSES.EXPIRED
        ? 'Reservation has expired. Please start a new booking.'
        : 'Booking is not awaiting payment'
    );
  }

  const label = demoMethodLabel(input.method, input);
  const idempotencyKey = `demo-${booking.bookingRef}`;
  const demoIntentId = `demo_pi_${booking.bookingRef}`;

  let payment = await Payment.findOne({ bookingId: booking._id, idempotencyKey });
  if (!payment) {
    try {
      payment = await Payment.create({
        bookingId: booking._id,
        userId: user._id,
        organizerId: booking.organizerId,
        amount: booking.totalAmount,
        currency: booking.currency,
        provider: PAYMENT_PROVIDERS.DEMO,
        providerPaymentIntentId: demoIntentId,
        idempotencyKey,
        paymentMethod: label,
        status: PAYMENT_STATUSES.PROCESSING,
      });
    } catch (error) {
      if (error?.code === 11000) {
        // Another request won the race; reuse that single payment record.
        payment = await Payment.findOne({
          $or: [{ idempotencyKey }, { providerPaymentIntentId: demoIntentId }],
        });
      }
      if (!payment) throw error;
    }
  }

  if (payment.status === PAYMENT_STATUSES.SUCCEEDED) {
    const fresh = await Booking.findById(booking._id);
    if (
      fresh &&
      fresh.status === BOOKING_STATUSES.CONFIRMED &&
      String(fresh.paymentId) === String(payment._id)
    ) {
      return {
        alreadyConfirmed: true,
        booking: serializeBookingDetail(fresh, { viewer: 'owner', payment }),
        payment: serializePayment(payment),
      };
    }
    throw new ApiError(409, 'Booking is already confirmed');
  }

  // A previous attempt that ended FAILED/CANCELED can only exist if the hold
  // was not confirmed. Reuse the same single payment record for the retry.
  if (
    payment.status === PAYMENT_STATUSES.FAILED ||
    payment.status === PAYMENT_STATUSES.CANCELED
  ) {
    const reset = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $in: [PAYMENT_STATUSES.FAILED, PAYMENT_STATUSES.CANCELED] } },
      { $set: { status: PAYMENT_STATUSES.PROCESSING, paymentMethod: label }, $unset: { failureReason: 1 } },
      { returnDocument: 'after' }
    );
    if (reset) payment = reset;
  }

  // Same single-winner guard as the Stripe webhook path: confirms the booking
  // and generates unique ticket codes exactly once.
  const confirmed = await conditionalConfirm(
    booking._id,
    { status: BOOKING_STATUSES.PENDING_PAYMENT, expiresAt: { $gt: now } },
    { paymentId: payment._id },
    now
  );

  if (confirmed) {
    await markPaymentSucceeded(
      payment._id,
      {
        providerChargeId: `demo_ch_${booking.bookingRef}`,
        paymentMethod: payment.paymentMethod || label,
      },
      false
    );
    const updatedPayment = (await Payment.findById(payment._id)) || payment;
    await notifyBookingConfirmed(confirmed);
    await notifyPaymentSucceeded(confirmed, updatedPayment);
    return {
      alreadyConfirmed: false,
      booking: serializeBookingDetail(confirmed, { viewer: 'owner', payment: updatedPayment }),
      payment: serializePayment(updatedPayment),
    };
  }

  // Confirmation did not win: another request confirmed it or the hold lapsed.
  let current = await Booking.findById(booking._id);
  if (
    current &&
    current.status === BOOKING_STATUSES.PENDING_PAYMENT &&
    current.expiresAt &&
    current.expiresAt <= now
  ) {
    await expireBookingById(current._id, now);
    current = await Booking.findById(current._id);
  }

  if (
    current &&
    current.status === BOOKING_STATUSES.CONFIRMED &&
    String(current.paymentId) === String(payment._id)
  ) {
    const updatedPayment = (await Payment.findById(payment._id)) || payment;
    if (updatedPayment.status !== PAYMENT_STATUSES.SUCCEEDED) {
      await markPaymentSucceeded(
        payment._id,
        {
          providerChargeId: `demo_ch_${booking.bookingRef}`,
          paymentMethod: updatedPayment.paymentMethod || label,
        },
        false
      );
    }
    const finalPayment = (await Payment.findById(payment._id)) || updatedPayment;
    return {
      alreadyConfirmed: true,
      booking: serializeBookingDetail(current, { viewer: 'owner', payment: finalPayment }),
      payment: serializePayment(finalPayment),
    };
  }

  const failureReason =
    current?.status === BOOKING_STATUSES.CONFIRMED
      ? 'Booking was already confirmed by another payment'
      : current?.status === BOOKING_STATUSES.EXPIRED
        ? 'Reservation expired before payment confirmation'
        : 'Booking is no longer awaiting payment';

  await Payment.updateOne(
    {
      _id: payment._id,
      status: { $nin: [PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.REFUNDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
    },
    { $set: { status: PAYMENT_STATUSES.FAILED, failureReason } }
  );

  if (current?.status === BOOKING_STATUSES.CONFIRMED) {
    throw new ApiError(409, 'Booking is already confirmed');
  }
  if (current?.status === BOOKING_STATUSES.EXPIRED) {
    throw new ApiError(409, 'Reservation has expired. Please start a new booking.');
  }
  throw new ApiError(409, 'Booking is not awaiting payment');
}

/* -------------------------------------------------------------------------- */
/* Webhook event processing                                                    */
/* -------------------------------------------------------------------------- */

const HANDLED_INTENT_TYPES = new Set([
  'payment_intent.succeeded',
  'payment_intent.payment_failed',
  'payment_intent.canceled',
  'payment_intent.processing',
]);

const HANDLED_REFUND_TYPES = new Set(['charge.refunded', 'refund.created', 'refund.updated']);

async function claimEvent(paymentId, eventId) {
  return Payment.findOneAndUpdate(
    { _id: paymentId, processedWebhookEventIds: { $ne: eventId } },
    { $addToSet: { processedWebhookEventIds: eventId } },
    { returnDocument: 'after' }
  );
}

async function releaseClaim(paymentId, eventId) {
  await Payment.updateOne({ _id: paymentId }, { $pull: { processedWebhookEventIds: eventId } });
}

function mapRefundStatus(status) {
  if (status === 'succeeded') return REFUND_STATUSES.SUCCEEDED;
  if (status === 'failed' || status === 'canceled') return REFUND_STATUSES.FAILED;
  return REFUND_STATUSES.PENDING;
}

function describeCard(paymentMethodDetails) {
  const card = paymentMethodDetails?.card;
  if (!card) return null;
  const brand = typeof card.brand === 'string' ? card.brand : 'card';
  const last4 = typeof card.last4 === 'string' ? card.last4 : '';
  return last4 ? `card: ${brand} ****${last4}` : `card: ${brand}`;
}

function extractChargeDetails(object) {
  const latest = object.latest_charge;
  if (latest && typeof latest === 'object') {
    return {
      providerChargeId: latest.id,
      paymentMethod: describeCard(latest.payment_method_details),
      receiptUrl: latest.receipt_url,
    };
  }
  if (typeof latest === 'string') return { providerChargeId: latest };

  const charge = object.charges?.data?.[0];
  if (charge) {
    return {
      providerChargeId: charge.id,
      paymentMethod: describeCard(charge.payment_method_details),
      receiptUrl: charge.receipt_url,
    };
  }
  return {};
}

function safeFailureReason(paymentError) {
  if (!paymentError || typeof paymentError !== 'object') return 'payment_failed';
  const parts = [paymentError.code, paymentError.decline_code].filter(
    (part) => typeof part === 'string' && part.length > 0
  );
  return (parts.join(': ') || 'payment_failed').slice(0, 200);
}

async function markPaymentSucceeded(paymentId, details = {}, refundRequired = false) {
  const set = { status: PAYMENT_STATUSES.SUCCEEDED, paidAt: new Date() };
  if (details.providerChargeId) set.providerChargeId = details.providerChargeId;
  if (details.paymentMethod) set.paymentMethod = details.paymentMethod;
  if (details.receiptUrl) set.receiptUrl = details.receiptUrl;
  if (refundRequired) set.refundRequired = true;

  await Payment.updateOne(
    {
      _id: paymentId,
      status: { $nin: [PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.REFUNDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
    },
    { $set: set }
  );

  if (refundRequired) {
    await Payment.updateOne(
      {
        _id: paymentId,
        status: { $in: [PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
      },
      { $set: { refundRequired: true } }
    );
  }
}

async function notifyPaymentSucceeded(booking, payment) {
  await notify({
    userId: booking.userId,
    type: NOTIFICATION_TYPES.PAYMENT_SUCCEEDED,
    title: 'Payment successful',
    message: `Payment for booking ${booking.bookingRef} was successful.`,
    link: `/account/bookings/${booking.bookingRef}`,
    metadata: {
      bookingRef: booking.bookingRef,
      paymentId: String(payment._id),
      amount: payment.amount,
      currency: payment.currency,
    },
  });
}

async function notifyRefundRequired(booking, payment) {
  await notify({
    userId: booking.userId,
    type: NOTIFICATION_TYPES.SYSTEM,
    title: 'Payment received — refund pending',
    message: `We received your payment for booking ${booking.bookingRef}, but the reservation is no longer available. A refund will be processed.`,
    link: `/account/bookings/${booking.bookingRef}`,
    metadata: {
      bookingRef: booking.bookingRef,
      paymentId: String(payment._id),
      refundRequired: true,
    },
  });
}

async function handleIntentSucceeded(paymentId, object) {
  const now = new Date();
  const payment = await Payment.findById(paymentId);
  if (!payment) return;

  const booking = await Booking.findById(payment.bookingId);
  if (!booking) return;

  const receivedAmount = Number.isInteger(object.amount_received)
    ? object.amount_received
    : object.amount;
  const currency = typeof object.currency === 'string' ? object.currency.toUpperCase() : '';

  // The webhook amount/currency must match both the payment record and the booking.
  if (
    receivedAmount !== payment.amount ||
    currency !== payment.currency ||
    payment.amount !== booking.totalAmount ||
    currency !== booking.currency
  ) {
    logger.error('Stripe webhook amount or currency mismatch');
    await Payment.updateOne(
      {
        _id: payment._id,
        status: { $nin: [PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.REFUNDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
      },
      {
        $set: {
          status: PAYMENT_STATUSES.FAILED,
          failureReason: 'Payment amount or currency does not match the booking',
        },
      }
    );
    return;
  }

  const details = extractChargeDetails(object);
  let current = await Booking.findById(booking._id);

  // A hold that lapsed before this event is expired first (releases stock once).
  if (
    current.status === BOOKING_STATUSES.PENDING_PAYMENT &&
    current.expiresAt &&
    current.expiresAt <= now
  ) {
    await expireBookingById(current._id, now);
    current = await Booking.findById(current._id);
  }

  // Normal path: confirm the unexpired hold exactly once.
  if (current.status === BOOKING_STATUSES.PENDING_PAYMENT) {
    const confirmed = await conditionalConfirm(
      current._id,
      { status: BOOKING_STATUSES.PENDING_PAYMENT, expiresAt: { $gt: now } },
      { paymentId: payment._id },
      now
    );

    if (confirmed) {
      await markPaymentSucceeded(payment._id, details, false);
      await notifyBookingConfirmed(confirmed);
      await notifyPaymentSucceeded(confirmed, payment);
      return;
    }

    // Lost a race with expiry/cancel; re-read and use the late-payment path.
    current = await Booking.findById(current._id);
  }

  // Already confirmed by this same payment (e.g. a retried delivery with a new event id).
  if (current.status === BOOKING_STATUSES.CONFIRMED) {
    if (String(current.paymentId) === String(payment._id)) {
      await markPaymentSucceeded(payment._id, details, false);
    } else {
      // A second successful payment for a booking already confirmed by another one.
      await markPaymentSucceeded(payment._id, details, true);
      await notifyRefundRequired(current, payment);
    }
    return;
  }

  // Late payment after the hold expired: try to re-reserve stock and revive.
  if (current.status === BOOKING_STATUSES.EXPIRED) {
    const reReserved = [];
    let allReserved = true;
    try {
      for (const item of current.items) {
        const ok = await reserveTier({
          eventId: current.eventId,
          ticketTypeId: item.ticketTypeId,
          quantity: item.quantity,
          now,
        });
        if (!ok) {
          allReserved = false;
          break;
        }
        reReserved.push(item);
      }
    } catch (error) {
      logger.warn('Late payment re-reservation failed', error instanceof Error ? error : undefined);
      allReserved = false;
    }

    if (allReserved) {
      const revived = await conditionalConfirm(
        current._id,
        { status: BOOKING_STATUSES.EXPIRED },
        { paymentId: payment._id },
        now,
        { cancellationReason: '' }
      );

      if (revived) {
        await markPaymentSucceeded(payment._id, details, false);
        await notifyBookingConfirmed(revived);
        await notifyPaymentSucceeded(revived, payment);
        return;
      }
      // Lost the race: give the stock back.
      await releaseItems(current.eventId, reReserved);
    } else if (reReserved.length > 0) {
      await releaseItems(current.eventId, reReserved);
    }

    // Inventory is not available: never issue tickets. Refund is required.
    await markPaymentSucceeded(payment._id, details, true);
    await notifyRefundRequired(current, payment);
    return;
  }

  // CANCELLED, REFUNDED or any other terminal state: keep the money tracked for refund.
  await markPaymentSucceeded(payment._id, details, true);
  await notifyRefundRequired(current, payment);
}

async function handleIntentFailed(paymentId, object) {
  const failureReason = safeFailureReason(object.last_payment_error);
  const updated = await Payment.findOneAndUpdate(
    {
      _id: paymentId,
      status: {
        $nin: [
          PAYMENT_STATUSES.SUCCEEDED,
          PAYMENT_STATUSES.REFUNDED,
          PAYMENT_STATUSES.PARTIALLY_REFUNDED,
          PAYMENT_STATUSES.FAILED,
          PAYMENT_STATUSES.CANCELED,
        ],
      },
    },
    { $set: { status: PAYMENT_STATUSES.FAILED, failureReason } },
    { returnDocument: 'after' }
  );

  if (updated) {
    await notify({
      userId: updated.userId,
      type: NOTIFICATION_TYPES.PAYMENT_FAILED,
      title: 'Payment failed',
      message:
        'Your payment could not be completed. You can try again before the reservation expires.',
      metadata: { paymentId: String(updated._id), bookingId: String(updated.bookingId) },
    });
  }
}

async function handleIntentCanceled(paymentId, object) {
  const failureReason =
    typeof object.cancellation_reason === 'string'
      ? `Payment intent canceled: ${object.cancellation_reason}`.slice(0, 200)
      : 'Payment intent was canceled';

  await Payment.updateOne(
    {
      _id: paymentId,
      status: {
        $nin: [
          PAYMENT_STATUSES.SUCCEEDED,
          PAYMENT_STATUSES.REFUNDED,
          PAYMENT_STATUSES.PARTIALLY_REFUNDED,
        ],
      },
    },
    { $set: { status: PAYMENT_STATUSES.CANCELED, failureReason } }
  );
}

async function handleIntentProcessing(paymentId) {
  await Payment.updateOne(
    { _id: paymentId, status: PAYMENT_STATUSES.REQUIRES_PAYMENT },
    { $set: { status: PAYMENT_STATUSES.PROCESSING } }
  );
}

async function findPaymentForRefundObject(type, object) {
  const or = [];
  const intentRef =
    typeof object.payment_intent === 'string' ? object.payment_intent : object.payment_intent?.id;
  const chargeRef = typeof object.charge === 'string' ? object.charge : object.charge?.id;

  if (type === 'charge.refunded') {
    if (typeof object.id === 'string') or.push({ providerChargeId: object.id });
    if (intentRef) or.push({ providerPaymentIntentId: intentRef });
  } else {
    if (intentRef) or.push({ providerPaymentIntentId: intentRef });
    if (chargeRef) or.push({ providerChargeId: chargeRef });
    if (typeof object.id === 'string') or.push({ 'refunds.providerRefundId': object.id });
  }

  if (or.length === 0) return null;
  return Payment.findOne({ $or: or });
}

async function notifyRefundProcessed(payment, booking) {
  const bookingRef = booking?.bookingRef;
  await notify({
    userId: payment.userId,
    type: NOTIFICATION_TYPES.REFUND_PROCESSED,
    title: 'Refund processed',
    message: bookingRef
      ? `Your refund for booking ${bookingRef} has been processed.`
      : 'Your refund has been processed.',
    ...(bookingRef ? { link: `/account/bookings/${bookingRef}` } : {}),
    metadata: { paymentId: String(payment._id), ...(bookingRef ? { bookingRef } : {}) },
  });
}

async function handleRefundEvent(paymentId, type, object) {
  const now = new Date();
  const payment = await Payment.findById(paymentId);
  if (!payment) return;

  // Let Stripe retry if an admin refund is mid-flight so the stored refund
  // list is not overwritten by a stale webhook snapshot. A stale claim left by
  // a crashed request does not block webhooks.
  if (isRefundClaimActive(payment)) {
    throw new ApiError(409, 'Refund processing in progress');
  }

  const wasFullyRefunded = payment.status === PAYMENT_STATUSES.REFUNDED;
  const refunds = (payment.refunds || []).map((refund) =>
    typeof refund.toObject === 'function' ? refund.toObject() : { ...refund }
  );
  let amountRefunded = payment.amountRefunded || 0;

  if (type === 'charge.refunded') {
    const reported = Number.isInteger(object.amount_refunded) ? object.amount_refunded : 0;
    amountRefunded = Math.min(payment.amount, Math.max(amountRefunded, reported));

    const list = Array.isArray(object.refunds?.data) ? object.refunds.data : [];
    for (const item of list) {
      if (!item?.id) continue;
      const status = mapRefundStatus(item.status);
      const existing = refunds.find((refund) => refund.providerRefundId === item.id);
      if (existing) {
        existing.status = status;
        if (Number.isInteger(item.amount)) existing.amount = item.amount;
      } else {
        refunds.push({
          providerRefundId: item.id,
          amount: Number.isInteger(item.amount) ? item.amount : 0,
          status,
          createdAt: item.created ? new Date(item.created * 1000) : now,
        });
      }
    }
  } else {
    const refundStatus = mapRefundStatus(object.status);
    const refundAmount = Number.isInteger(object.amount) ? object.amount : 0;
    const existing = refunds.find((refund) => refund.providerRefundId === object.id);

    if (existing) {
      existing.status = refundStatus;
      if (refundAmount > 0) existing.amount = refundAmount;
      if (!existing.reason && object.metadata?.reason) existing.reason = object.metadata.reason;
    } else if (typeof object.id === 'string') {
      refunds.push({
        providerRefundId: object.id,
        amount: refundAmount,
        status: refundStatus,
        ...(object.metadata?.reason ? { reason: object.metadata.reason } : {}),
        createdAt: object.created ? new Date(object.created * 1000) : now,
      });
    }

    amountRefunded = refunds
      .filter((refund) => refund.status === REFUND_STATUSES.SUCCEEDED)
      .reduce((sum, refund) => sum + (refund.amount || 0), 0);
  }

  amountRefunded = Math.min(payment.amount, Math.max(0, amountRefunded));

  let nextStatus = payment.status;
  if (payment.amount > 0 && amountRefunded >= payment.amount) {
    nextStatus = PAYMENT_STATUSES.REFUNDED;
  } else if (amountRefunded > 0) {
    nextStatus =
      payment.status === PAYMENT_STATUSES.REFUNDED
        ? PAYMENT_STATUSES.REFUNDED
        : PAYMENT_STATUSES.PARTIALLY_REFUNDED;
  }

  const set = { amountRefunded, refunds };
  if (nextStatus !== payment.status) set.status = nextStatus;
  if (payment.amount > 0 && amountRefunded >= payment.amount) set.refundRequired = false;

  await Payment.updateOne({ _id: payment._id }, { $set: set });

  const fullyRefunded = payment.amount > 0 && amountRefunded >= payment.amount;
  if (fullyRefunded && !wasFullyRefunded) {
    const booking = await Booking.findById(payment.bookingId);
    // Only refund the booking when this was the payment that confirmed it;
    // refunding a duplicate/late payment must not touch another payment's booking.
    const bookingUpdated = await Booking.findOneAndUpdate(
      { _id: payment.bookingId, status: BOOKING_STATUSES.CONFIRMED, paymentId: payment._id },
      { $set: { status: BOOKING_STATUSES.REFUNDED, refundedAt: now } },
      { returnDocument: 'after' }
    );
    if (bookingUpdated || payment.refundRequired) {
      await notifyRefundProcessed(payment, bookingUpdated || booking);
    }
  }
}

/**
 * Process a verified Stripe webhook event. Idempotent by Stripe event ID;
 * duplicates and out-of-order events never downgrade a confirmed state.
 */
export async function handleWebhookEvent(event) {
  if (
    !event ||
    typeof event !== 'object' ||
    !event.id ||
    typeof event.type !== 'string' ||
    !event.data?.object
  ) {
    throw new ApiError(400, 'Malformed webhook event');
  }

  const { id: eventId, type } = event;
  const object = event.data.object;

  if (HANDLED_INTENT_TYPES.has(type)) {
    const payment = await Payment.findOne({ providerPaymentIntentId: object.id });
    if (!payment) return { received: true, ignored: true };

    const claimed = await claimEvent(payment._id, eventId);
    if (!claimed) return { received: true, duplicate: true };

    try {
      if (type === 'payment_intent.succeeded') {
        await handleIntentSucceeded(claimed._id, object);
      } else if (type === 'payment_intent.payment_failed') {
        await handleIntentFailed(claimed._id, object);
      } else if (type === 'payment_intent.canceled') {
        await handleIntentCanceled(claimed._id, object);
      } else {
        await handleIntentProcessing(claimed._id);
      }
      return { received: true };
    } catch (error) {
      await releaseClaim(claimed._id, eventId);
      throw error;
    }
  }

  if (HANDLED_REFUND_TYPES.has(type)) {
    const payment = await findPaymentForRefundObject(type, object);
    if (!payment) return { received: true, ignored: true };

    const claimed = await claimEvent(payment._id, eventId);
    if (!claimed) return { received: true, duplicate: true };

    try {
      await handleRefundEvent(claimed._id, type, object);
      return { received: true };
    } catch (error) {
      await releaseClaim(claimed._id, eventId);
      throw error;
    }
  }

  return { received: true, ignored: true };
}

/* -------------------------------------------------------------------------- */
/* Payment history and refunds                                                 */
/* -------------------------------------------------------------------------- */

export async function listMyPayments({ user, query }) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 12;
  const filter = { userId: user._id };
  if (query.status) filter.status = query.status;

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  return {
    payments: payments.map(serializePayment),
    meta: buildMeta({ page, limit, total }),
  };
}

export async function getPaymentById({ user, paymentId }) {
  const payment = await Payment.findById(paymentId);
  if (!payment) throw ApiError.notFound('Payment not found');

  const isOwner = String(payment.userId) === String(user._id);
  const isAdmin = user.role === USER_ROLES.ADMIN;
  if (!isOwner && !isAdmin) throw ApiError.notFound('Payment not found');

  return { payment: serializePayment(payment) };
}

/** A refund claim older than this is treated as abandoned (crashed request). */
export const REFUND_CLAIM_STALE_MS = 10 * 60 * 1000;

/** True when a refund claim is active and not stale from a crashed request. */
export function isRefundClaimActive(payment, now = Date.now()) {
  if (!payment?.refundInProgress) return false;
  if (!payment.refundStartedAt) return true;
  return now - new Date(payment.refundStartedAt).getTime() < REFUND_CLAIM_STALE_MS;
}

/**
 * POST /api/payments/:id/refund (admin only)
 * Full refund of the remaining amount through Stripe.
 */
export async function refundPayment({ paymentId, reason, adminUser }) {
  const existing = await Payment.findById(paymentId);
  if (!existing) throw ApiError.notFound('Payment not found');

  // Demo payments never touched Stripe and carry no real money. Reverse them
  // locally; demo payments cannot exist in production.
  if (existing.provider === PAYMENT_PROVIDERS.DEMO) {
    if (env.NODE_ENV === 'production') {
      throw new ApiError(403, 'Demo payments cannot be refunded in production');
    }
    if (![PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED].includes(existing.status)) {
      throw new ApiError(409, 'Payment cannot be refunded in its current state');
    }
    const remaining = existing.amount - (existing.amountRefunded || 0);
    if (remaining <= 0) throw new ApiError(409, 'Payment is already fully refunded');

    const refundedAt = new Date();
    const payment = await Payment.findOneAndUpdate(
      {
        _id: existing._id,
        status: { $in: [PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
        refundInProgress: { $ne: true },
      },
      {
        $set: {
          status: PAYMENT_STATUSES.REFUNDED,
          amountRefunded: existing.amount,
          refundRequired: false,
          refundInProgress: false,
        },
        $unset: { refundClaimId: 1, refundStartedAt: 1 },
        $push: {
          refunds: {
            providerRefundId: `demo_re_${existing._id}`,
            amount: remaining,
            ...(reason ? { reason } : {}),
            status: REFUND_STATUSES.SUCCEEDED,
            createdBy: adminUser._id,
            createdAt: refundedAt,
          },
        },
      },
      { returnDocument: 'after' }
    );
    if (!payment) throw new ApiError(409, 'Payment cannot be refunded in its current state');

    const bookingUpdated = await Booking.findOneAndUpdate(
      { _id: existing.bookingId, status: BOOKING_STATUSES.CONFIRMED, paymentId: existing._id },
      { $set: { status: BOOKING_STATUSES.REFUNDED, refundedAt } },
      { returnDocument: 'after' }
    );
    await notifyRefundProcessed(payment, bookingUpdated);
    return { payment: serializePayment(payment) };
  }

  const claimedAt = new Date();
  const staleBefore = new Date(claimedAt.getTime() - REFUND_CLAIM_STALE_MS);
  const newClaimId = randomUUID();

  // Atomic claim: exactly one refund request can own this payment at a time.
  // Concurrent requests see refundInProgress: true and get 409, so Stripe is
  // called at most once and the refund cannot be issued twice. A claim older
  // than REFUND_CLAIM_STALE_MS can be taken over; the existing refundClaimId is
  // reused so the Stripe idempotency key stays the same and Stripe returns the
  // original refund instead of creating a second one.
  const payment = await Payment.findOneAndUpdate(
    {
      _id: existing._id,
      status: { $in: [PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
      $or: [{ refundInProgress: { $ne: true } }, { refundStartedAt: { $lt: staleBefore } }],
    },
    [
      {
        $set: {
          refundInProgress: true,
          refundStartedAt: claimedAt,
          refundClaimId: { $ifNull: ['$refundClaimId', newClaimId] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  );

  if (!payment) {
    if (
      ![PAYMENT_STATUSES.SUCCEEDED, PAYMENT_STATUSES.PARTIALLY_REFUNDED].includes(
        existing.status
      )
    ) {
      throw new ApiError(409, 'Payment cannot be refunded in its current state');
    }
    throw new ApiError(409, 'A refund for this payment is already in progress');
  }

  // Release the short-lived lock but keep refundClaimId so a retry after a
  // failed or crashed call reuses the same Stripe idempotency key.
  const releaseClaim = () =>
    Payment.updateOne(
      { _id: payment._id },
      { $set: { refundInProgress: false }, $unset: { refundStartedAt: 1 } }
    );

  try {
    const amount = payment.amount - (payment.amountRefunded || 0);
    if (amount <= 0) throw new ApiError(409, 'Payment is already fully refunded');
    if (!payment.providerPaymentIntentId) {
      throw new ApiError(409, 'Payment is missing a Stripe reference');
    }

    const metadata = {
      paymentId: String(payment._id),
      bookingId: String(payment.bookingId),
    };
    if (reason) metadata.reason = reason;

    const claimId = payment.refundClaimId || newClaimId;

    // A claim id here means an earlier refund attempt never finished. That
    // attempt may still have reached Stripe even after an outage longer than
    // 24 hours. Stripe keeps idempotency keys for 24 hours only, so the old
    // key alone could create a second refund. Check Stripe's refund list
    // first and record any refund that already exists.
    if (existing.refundClaimId) {
      const reconciled = await reconcileExistingRefund(payment, adminUser, reason);
      if (reconciled) return reconciled;
    }

    let refund;
    try {
      refund = await stripeService.createRefund(
        { payment_intent: payment.providerPaymentIntentId, amount, metadata },
        { idempotencyKey: `refund-${payment._id}-${claimId}` }
      );
    } catch (error) {
      throw mapStripeError(error);
    }

    if (!refund?.id) throw new ApiError(502, 'Payment provider returned an invalid response');

    const refundAmount = Number.isInteger(refund.amount) ? refund.amount : amount;
    return await finalizeRefund({
      payment,
      adminUser,
      refundEntries: [
        {
          providerRefundId: refund.id,
          amount: refundAmount,
          ...(reason ? { reason } : {}),
          status: mapRefundStatus(refund.status),
        },
      ],
    });
  } catch (error) {
    await releaseClaim();
    throw error;
  }
}

/**
 * Store one or more Stripe refunds on the payment, clear the claim, and move the
 * booking to REFUNDED when the payment is fully refunded. `targetAmountRefunded`
 * lets the reconciliation path use Stripe's live total as the source of truth.
 */
async function finalizeRefund({ payment, adminUser, refundEntries, targetAmountRefunded }) {
  const now = new Date();
  const added = refundEntries.reduce(
    (sum, entry) => sum + (Number.isInteger(entry.amount) ? entry.amount : 0),
    0
  );
  const newAmountRefunded = Math.min(
    payment.amount,
    targetAmountRefunded ?? (payment.amountRefunded || 0) + added
  );
  const fullyRefunded = newAmountRefunded >= payment.amount;
  const entries = refundEntries.map((entry) => ({
    ...entry,
    createdBy: adminUser._id,
    createdAt: now,
  }));
  const set = {
    amountRefunded: newAmountRefunded,
    status: fullyRefunded ? PAYMENT_STATUSES.REFUNDED : PAYMENT_STATUSES.PARTIALLY_REFUNDED,
    refundInProgress: false,
  };
  if (fullyRefunded) set.refundRequired = false;
  const unset = { refundClaimId: 1, refundStartedAt: 1 };

  // Never store the same Stripe refund twice (for example if a webhook
  // already recorded it). Clear the claim in both cases.
  const updated =
    entries.length > 0
      ? await Payment.findOneAndUpdate(
          {
            _id: payment._id,
            'refunds.providerRefundId': {
              $nin: entries.map((entry) => entry.providerRefundId),
            },
          },
          { $set: set, $push: { refunds: { $each: entries } }, $unset: unset },
          { returnDocument: 'after' }
        )
      : null;
  if (!updated) {
    await Payment.updateOne({ _id: payment._id }, { $set: set, $unset: unset });
  }

  if (fullyRefunded) {
    const booking = await Booking.findById(payment.bookingId);
    // Only refund the booking when this was the payment that confirmed it:
    // refunding a duplicate/late payment must not touch another payment's booking.
    const bookingUpdated = await Booking.findOneAndUpdate(
      { _id: payment.bookingId, status: BOOKING_STATUSES.CONFIRMED, paymentId: payment._id },
      { $set: { status: BOOKING_STATUSES.REFUNDED, refundedAt: now } },
      { returnDocument: 'after' }
    );
    if (bookingUpdated || payment.refundRequired) {
      await notifyRefundProcessed(updated || payment, bookingUpdated || booking);
    }
  }

  const finalPayment = updated || (await Payment.findById(payment._id)) || payment;
  return { payment: serializePayment(finalPayment) };
}

/**
 * Compare Stripe's refund list with the pending payment before a retry. Returns
 * a result when Stripe already has a live refund (money moved or is moving), so
 * the caller must not create another one. Returns null when it is safe to retry.
 */
async function reconcileExistingRefund(payment, adminUser, reason) {
  let list;
  try {
    list = await stripeService.listRefunds({
      payment_intent: payment.providerPaymentIntentId,
      limit: 100,
    });
  } catch (error) {
    // Cannot verify with Stripe: the caller releases the claim so the admin can retry.
    throw mapStripeError(error);
  }

  const stripeRefunds = Array.isArray(list?.data) ? list.data : [];
  // Failed and canceled refunds did not move money; every other status did or
  // may still complete.
  const live = stripeRefunds.filter(
    (refund) => refund?.id && refund.status !== 'failed' && refund.status !== 'canceled'
  );
  const liveTotal = live.reduce(
    (sum, refund) => sum + (Number.isInteger(refund.amount) ? refund.amount : 0),
    0
  );
  if (liveTotal <= (payment.amountRefunded || 0)) return null;

  const known = new Set((payment.refunds || []).map((refund) => refund.providerRefundId));
  const missing = live
    .filter((refund) => !known.has(refund.id))
    .map((refund) => ({
      providerRefundId: refund.id,
      amount: Number.isInteger(refund.amount) ? refund.amount : 0,
      ...(refund.metadata?.reason || reason ? { reason: refund.metadata?.reason || reason } : {}),
      status: mapRefundStatus(refund.status),
    }));

  return finalizeRefund({
    payment,
    adminUser,
    refundEntries: missing,
    targetAmountRefunded: liveTotal,
  });
}
