import * as paymentService from '../services/payment.service.js';
import * as stripeService from '../services/stripe.service.js';
import { logAdminActivity } from '../services/activity.service.js';
import {
  ADMIN_ACTIVITY_ACTIONS,
  ADMIN_ACTIVITY_TARGET_TYPES,
} from '../config/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';

/**
 * POST /api/payments/intents
 */
export const createPaymentIntent = catchAsync(async (req, res) => {
  const result = await paymentService.createPaymentIntentForBooking({
    user: req.user,
    bookingId: req.body.bookingId,
  });

  if (result.free) {
    return sendResponse(res, {
      statusCode: 200,
      message: 'Booking confirmed',
      data: { free: true, booking: result.booking },
    });
  }

  return sendResponse(res, {
    statusCode: 200,
    message: 'Payment intent ready',
    data: {
      paymentId: result.paymentId,
      clientSecret: result.clientSecret,
      amount: result.amount,
      currency: result.currency,
    },
  });
});

/**
 * GET /api/payments/config
 * Tells the checkout which payment mode this server allows.
 */
export const getPaymentConfig = catchAsync(async (_req, res) =>
  sendResponse(res, {
    statusCode: 200,
    message: 'Payment configuration fetched',
    data: paymentService.getPaymentConfig(),
  })
);

/**
 * POST /api/payments/demo
 * Development-only simulated payment confirmation. Rejected in production.
 */
export const confirmDemoPayment = catchAsync(async (req, res) => {
  const result = await paymentService.confirmDemoPaymentForBooking({
    user: req.user,
    input: req.body,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: result.alreadyConfirmed
      ? 'Demo payment already confirmed'
      : 'Demo payment confirmed',
    data: {
      demo: true,
      alreadyConfirmed: result.alreadyConfirmed,
      booking: result.booking,
      payment: result.payment,
    },
  });
});

/**
 * POST /api/payments/webhook (raw body, Stripe signature verified)
 * The verified webhook is the only authoritative source of payment success.
 */
export const handleStripeWebhook = catchAsync(async (req, res) => {
  const signature = req.headers['stripe-signature'];
  if (typeof signature !== 'string' || !signature) {
    throw ApiError.badRequest('Missing webhook signature');
  }

  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  if (!rawBody) {
    throw ApiError.badRequest('Invalid webhook payload');
  }

  const event = stripeService.constructWebhookEvent(rawBody, signature);
  const result = await paymentService.handleWebhookEvent(event);

  return sendResponse(res, {
    statusCode: 200,
    message: 'Webhook received',
    data: result,
  });
});

/**
 * GET /api/payments/me
 */
export const listMyPayments = catchAsync(async (req, res) => {
  const { payments, meta } = await paymentService.listMyPayments({
    user: req.user,
    query: req.query,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Payments fetched',
    data: payments,
    meta,
  });
});

/**
 * GET /api/payments/:id
 */
export const getPayment = catchAsync(async (req, res) => {
  const { payment } = await paymentService.getPaymentById({
    user: req.user,
    paymentId: req.params.id,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Payment fetched',
    data: { payment },
  });
});

/**
 * POST /api/payments/:id/refund (admin)
 */
export const refundPayment = catchAsync(async (req, res) => {
  const { payment } = await paymentService.refundPayment({
    paymentId: req.params.id,
    reason: req.body.reason,
    adminUser: req.user,
  });

  await logAdminActivity({
    adminId: req.user._id,
    action: ADMIN_ACTIVITY_ACTIONS.REFUND_PROCESSED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.PAYMENT,
    targetId: String(payment._id),
    metadata: {
      paymentId: String(payment._id),
      bookingId: String(payment.bookingId),
      amount: payment.amount,
      amountRefunded: payment.amountRefunded,
      status: payment.status,
      ...(req.body.reason ? { reason: req.body.reason } : {}),
    },
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Refund processed',
    data: { payment },
  });
});
