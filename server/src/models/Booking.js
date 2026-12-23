import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  BOOKING_CANCELLATION_REASONS,
  BOOKING_CANCELLATION_REASON_VALUES,
  BOOKING_STATUSES,
  BOOKING_STATUS_VALUES,
} from '../config/constants.js';
import { EMAIL_REGEX, integerValidator } from '../utils/validators.js';

const { Schema } = mongoose;

const eventSnapshotSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    coverImageUrl: { type: String, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    venue: {
      name: { type: String, trim: true },
      city: { type: String, trim: true },
    },
    timezone: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const bookingItemSchema = new Schema(
  {
    ticketTypeId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    unitPrice: {
      type: Number,
      required: true,
      min: [0, 'unitPrice cannot be negative'],
      validate: integerValidator('unitPrice'),
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'quantity must be at least 1'],
      validate: integerValidator('quantity'),
    },
    subtotal: {
      type: Number,
      required: true,
      min: [0, 'subtotal cannot be negative'],
      validate: integerValidator('subtotal'),
    },
  },
  { _id: false }
);

const attendeeSchema = new Schema(
  {
    name: { type: String, trim: true },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [254, 'Attendee email must be at most 254 characters'],
      match: [EMAIL_REGEX, 'Attendee email is invalid'],
    },
    ticketCode: { type: String, trim: true, uppercase: true },
    checkedInAt: { type: Date },
  },
  { _id: false }
);

const bookingSchema = new Schema(
  {
    bookingRef: {
      type: String,
      required: [true, 'bookingRef is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^BT-[A-Z0-9]{6}$/, 'bookingRef must look like BT-7K3M9Q'],
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    eventId: {
      type: Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      immutable: true,
    },
    organizerId: { type: Schema.Types.ObjectId, ref: 'Organizer', required: true },
    eventSnapshot: { type: eventSnapshotSchema, required: [true, 'eventSnapshot is required'] },
    items: {
      type: [bookingItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length >= 1,
        message: 'At least one booking item is required',
      },
    },
    attendees: { type: [attendeeSchema], default: [] },
    subtotalAmount: {
      type: Number,
      required: true,
      min: [0, 'subtotalAmount cannot be negative'],
      validate: integerValidator('subtotalAmount'),
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: [0, 'discountAmount cannot be negative'],
      validate: integerValidator('discountAmount'),
    },
    platformFeeAmount: {
      type: Number,
      default: 0,
      min: [0, 'platformFeeAmount cannot be negative'],
      validate: integerValidator('platformFeeAmount'),
    },
    totalAmount: {
      type: Number,
      required: true,
      min: [0, 'totalAmount cannot be negative'],
      validate: integerValidator('totalAmount'),
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: () => env.DEFAULT_CURRENCY,
      match: [/^[A-Z]{3}$/, 'Currency must be a 3-letter code'],
    },
    couponId: { type: Schema.Types.ObjectId, ref: 'Coupon' },
    couponCode: { type: String, uppercase: true, trim: true },
    // True while this booking holds one unit of coupon usage; makes release idempotent.
    couponUsageHeld: { type: Boolean, default: false },
    status: {
      type: String,
      enum: { values: BOOKING_STATUS_VALUES, message: 'Invalid booking status: {VALUE}' },
      default: BOOKING_STATUSES.PENDING_PAYMENT,
    },
    idempotencyKey: { type: String, trim: true, minlength: 8, maxlength: 64 },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    expiresAt: { type: Date },
    confirmedAt: { type: Date },
    cancelledAt: { type: Date },
    cancellationReason: {
      type: String,
      enum: {
        values: BOOKING_CANCELLATION_REASON_VALUES,
        message: 'Invalid cancellation reason: {VALUE}',
      },
    },
    refundedAt: { type: Date },
  },
  { timestamps: true, collection: 'bookings' }
);

bookingSchema.pre('validate', function validateBooking() {
  if (this.status === BOOKING_STATUSES.PENDING_PAYMENT && !this.expiresAt) {
    this.invalidate('expiresAt', 'expiresAt is required for pending bookings');
  }

  const items = Array.isArray(this.items) ? this.items : [];

  items.forEach((item, index) => {
    if (
      item.unitPrice != null &&
      item.quantity != null &&
      item.subtotal != null &&
      item.unitPrice * item.quantity !== item.subtotal
    ) {
      this.invalidate(
        `items.${index}.subtotal`,
        'subtotal must equal unitPrice multiplied by quantity'
      );
    }
  });

  if (items.length > 0 && this.subtotalAmount != null) {
    const itemSum = items.reduce((sum, item) => sum + (item.subtotal ?? 0), 0);
    if (itemSum !== this.subtotalAmount) {
      this.invalidate('subtotalAmount', 'subtotalAmount must equal the sum of item subtotals');
    }
  }

  if (this.subtotalAmount != null) {
    const discount = this.discountAmount ?? 0;
    const fee = this.platformFeeAmount ?? 0;
    if (discount > this.subtotalAmount) {
      this.invalidate('discountAmount', 'discountAmount cannot exceed subtotalAmount');
    }
    if (this.totalAmount != null) {
      const expected = Math.max(0, this.subtotalAmount - discount + fee);
      if (this.totalAmount !== expected) {
        this.invalidate(
          'totalAmount',
          'totalAmount must equal subtotalAmount - discountAmount + platformFeeAmount'
        );
      }
    }
  }
});

// bookingRef has a unique index from the field definition.
bookingSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);
bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ eventId: 1, status: 1 });
bookingSchema.index({ organizerId: 1, createdAt: -1 });
bookingSchema.index(
  { status: 1, expiresAt: 1 },
  { partialFilterExpression: { status: BOOKING_STATUSES.PENDING_PAYMENT } }
);
bookingSchema.index({ paymentId: 1 });
bookingSchema.index(
  { 'attendees.ticketCode': 1 },
  { unique: true, partialFilterExpression: { 'attendees.ticketCode': { $exists: true } } }
);
bookingSchema.index({ createdAt: -1 });

export const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);

export default Booking;
