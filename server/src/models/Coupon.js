import mongoose from 'mongoose';
import {
  COUPON_OWNER_TYPES,
  COUPON_OWNER_TYPE_VALUES,
  COUPON_SCOPES,
  COUPON_SCOPE_VALUES,
  DISCOUNT_TYPES,
  DISCOUNT_TYPE_VALUES,
  EVENT_CATEGORY_VALUES,
} from '../config/constants.js';
import { integerValidator } from '../utils/validators.js';

const { Schema } = mongoose;

const couponSchema = new Schema(
  {
    code: {
      type: String,
      required: [true, 'Coupon code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9-]{3,24}$/, 'Coupon code must be 3 to 24 characters: A-Z, 0-9 or -'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [200, 'Description must be at most 200 characters'],
    },
    ownerType: {
      type: String,
      enum: { values: COUPON_OWNER_TYPE_VALUES, message: 'Invalid owner type: {VALUE}' },
      default: COUPON_OWNER_TYPES.PLATFORM,
    },
    organizerId: { type: Schema.Types.ObjectId, ref: 'Organizer', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    discountType: {
      type: String,
      required: [true, 'discountType is required'],
      enum: { values: DISCOUNT_TYPE_VALUES, message: 'Invalid discount type: {VALUE}' },
    },
    discountValue: {
      type: Number,
      required: [true, 'discountValue is required'],
      min: [1, 'discountValue must be at least 1'],
      validate: integerValidator('discountValue'),
    },
    maxDiscountAmount: {
      type: Number,
      min: [1, 'maxDiscountAmount must be at least 1'],
      validate: integerValidator('maxDiscountAmount'),
    },
    minOrderAmount: {
      type: Number,
      default: 0,
      min: [0, 'minOrderAmount cannot be negative'],
      validate: integerValidator('minOrderAmount'),
    },
    scope: {
      type: String,
      enum: { values: COUPON_SCOPE_VALUES, message: 'Invalid coupon scope: {VALUE}' },
      default: COUPON_SCOPES.ALL_EVENTS,
    },
    applicableEventIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Event' }],
      default: [],
    },
    applicableCategories: {
      type: [{ type: String, enum: EVENT_CATEGORY_VALUES }],
      default: [],
    },
    maxTotalUses: {
      type: Number,
      default: null,
      validate: {
        validator: (value) => value == null || (Number.isInteger(value) && value >= 1),
        message: 'maxTotalUses must be an integer of at least 1 or null for unlimited',
      },
    },
    maxUsesPerUser: {
      type: Number,
      default: 1,
      min: [1, 'maxUsesPerUser must be at least 1'],
      validate: integerValidator('maxUsesPerUser'),
    },
    usedCount: {
      type: Number,
      default: 0,
      min: [0, 'usedCount cannot be negative'],
      validate: integerValidator('usedCount'),
    },
    validFrom: { type: Date, required: [true, 'validFrom is required'] },
    validUntil: {
      type: Date,
      required: [true, 'validUntil is required'],
      validate: {
        validator(value) {
          return !value || !this.validFrom || value > this.validFrom;
        },
        message: 'validUntil must be after validFrom',
      },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'coupons' }
);

couponSchema.pre('validate', function validateCoupon() {
  if (this.ownerType === COUPON_OWNER_TYPES.ORGANIZER) {
    if (!this.organizerId) {
      this.invalidate('organizerId', 'organizerId is required for organizer coupons');
    }
  } else if (this.organizerId != null) {
    // Platform coupons are not tied to an organizer.
    this.organizerId = null;
  }

  if (this.ownerType === COUPON_OWNER_TYPES.PLATFORM && this.scope !== COUPON_SCOPES.ALL_EVENTS) {
    this.invalidate('scope', 'Platform coupons must use the ALL_EVENTS scope');
  }

  if (
    this.scope === COUPON_SCOPES.SELECTED_EVENTS &&
    (!Array.isArray(this.applicableEventIds) || this.applicableEventIds.length === 0)
  ) {
    this.invalidate('applicableEventIds', 'applicableEventIds is required for SELECTED_EVENTS coupons');
  }

  if (this.discountType === DISCOUNT_TYPES.PERCENT) {
    if (this.discountValue != null && (this.discountValue < 1 || this.discountValue > 90)) {
      this.invalidate('discountValue', 'PERCENT discountValue must be between 1 and 90');
    }
    if (this.maxDiscountAmount == null) {
      this.invalidate('maxDiscountAmount', 'maxDiscountAmount is required for PERCENT coupons');
    }
  }

  if (this.discountType === DISCOUNT_TYPES.FIXED) {
    if (this.discountValue != null && this.discountValue > 10_000_000) {
      this.invalidate('discountValue', 'FIXED discountValue must be at most 10000000 (minor units)');
    }
  }

  if (this.maxTotalUses != null && this.usedCount != null && this.usedCount > this.maxTotalUses) {
    this.invalidate('usedCount', 'usedCount cannot exceed maxTotalUses');
  }
});

// code has a unique index from the field definition.
couponSchema.index({ organizerId: 1, isActive: 1 });
couponSchema.index({ isActive: 1, validFrom: 1, validUntil: 1 });

export const Coupon = mongoose.models.Coupon || mongoose.model('Coupon', couponSchema);

export default Coupon;
