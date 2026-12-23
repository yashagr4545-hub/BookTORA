import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  PAYMENT_PROVIDERS,
  PAYMENT_PROVIDER_VALUES,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_VALUES,
  REFUND_STATUSES,
  REFUND_STATUS_VALUES,
} from '../config/constants.js';
import { integerValidator } from '../utils/validators.js';

const { Schema } = mongoose;

const refundSchema = new Schema(
  {
    providerRefundId: { type: String, trim: true },
    amount: {
      type: Number,
      required: true,
      min: [1, 'Refund amount must be at least 1'],
      validate: integerValidator('Refund amount'),
    },
    reason: { type: String, trim: true },
    status: {
      type: String,
      enum: { values: REFUND_STATUS_VALUES, message: 'Invalid refund status: {VALUE}' },
      default: REFUND_STATUSES.PENDING,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const paymentSchema = new Schema(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organizerId: { type: Schema.Types.ObjectId, ref: 'Organizer', required: true },
    amount: {
      type: Number,
      required: true,
      min: [0, 'Amount cannot be negative'],
      validate: integerValidator('amount'),
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: () => env.DEFAULT_CURRENCY,
      match: [/^[A-Z]{3}$/, 'Currency must be a 3-letter code'],
    },
    provider: {
      type: String,
      enum: { values: PAYMENT_PROVIDER_VALUES, message: 'Invalid payment provider: {VALUE}' },
      default: PAYMENT_PROVIDERS.STRIPE,
    },
    providerPaymentIntentId: { type: String, trim: true },
    // Stripe idempotency key for the intent attempt; unique so concurrent
    // requests cannot persist two payment attempts for the same booking.
    idempotencyKey: { type: String, trim: true },
    providerChargeId: { type: String, trim: true },
    paymentMethod: { type: String, trim: true },
    status: {
      type: String,
      enum: { values: PAYMENT_STATUS_VALUES, message: 'Invalid payment status: {VALUE}' },
      default: PAYMENT_STATUSES.REQUIRES_PAYMENT,
    },
    amountRefunded: {
      type: Number,
      default: 0,
      min: [0, 'amountRefunded cannot be negative'],
      validate: integerValidator('amountRefunded'),
    },
    failureReason: { type: String, trim: true },
    // True when money was captured but the booking could not be confirmed
    // (late payment after expiry/cancellation or duplicate payment).
    refundRequired: { type: Boolean, default: false },
    // Short-lived atomic claim so two concurrent admin refund requests cannot
    // both call Stripe and issue a double refund.
    refundInProgress: { type: Boolean, default: false },
    // Time the current claim started. A claim older than the stale window is
    // treated as abandoned (for example after a server crash) and can be retried.
    refundStartedAt: { type: Date },
    // Stable id reused across retries so the Stripe refund idempotency key does
    // not change after a crash; Stripe then returns the original refund.
    refundClaimId: { type: String, trim: true },
    refunds: { type: [refundSchema], default: [] },
    processedWebhookEventIds: { type: [String], default: [], select: false },
    paidAt: { type: Date },
    receiptUrl: { type: String, trim: true },
  },
  { timestamps: true, collection: 'payments' }
);

paymentSchema.pre('validate', function validatePayment() {
  if (this.amount != null && this.amountRefunded != null && this.amountRefunded > this.amount) {
    this.invalidate('amountRefunded', 'amountRefunded cannot exceed amount');
  }

  const seenRefundIds = new Set();
  (this.refunds || []).forEach((refund, index) => {
    if (refund.providerRefundId) {
      if (seenRefundIds.has(refund.providerRefundId)) {
        this.invalidate(
          `refunds.${index}.providerRefundId`,
          'providerRefundId must be unique within a payment'
        );
      }
      seenRefundIds.add(refund.providerRefundId);
    }
  });
});

paymentSchema.index(
  { providerPaymentIntentId: 1 },
  { unique: true, partialFilterExpression: { providerPaymentIntentId: { $type: 'string' } } }
);
paymentSchema.index({ bookingId: 1, status: 1 });
paymentSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ organizerId: 1, status: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index(
  { 'refunds.providerRefundId': 1 },
  { unique: true, partialFilterExpression: { 'refunds.providerRefundId': { $type: 'string' } } }
);

export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);

export default Payment;
