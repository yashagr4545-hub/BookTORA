import { Booking, Coupon } from '../models/index.js';
import {
  BOOKING_STATUSES,
  COUPON_OWNER_TYPES,
  COUPON_SCOPES,
  DISCOUNT_TYPES,
} from '../config/constants.js';
import { ApiError } from '../utils/ApiError.js';

export function normalizeCouponCode(code) {
  return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

/** Server-side discount rule from DATABASE_SCHEMA.md §3.8. */
export function computeDiscountAmount(coupon, subtotalAmount) {
  if (coupon.discountType === DISCOUNT_TYPES.PERCENT) {
    const raw = Math.floor((subtotalAmount * coupon.discountValue) / 100);
    const capped = coupon.maxDiscountAmount != null ? Math.min(raw, coupon.maxDiscountAmount) : raw;
    return Math.max(0, Math.min(capped, subtotalAmount));
  }
  return Math.max(0, Math.min(coupon.discountValue, subtotalAmount));
}

function invalidCoupon() {
  return new ApiError(400, 'Coupon is invalid or expired');
}

/**
 * Validate a coupon for an order without reserving usage.
 * Throws 400 for invalid codes / minimum order, 409 for usage limits.
 */
export async function validateCouponForOrder({
  code,
  event,
  subtotalAmount,
  userId,
  now = new Date(),
}) {
  const normalized = normalizeCouponCode(code);
  if (!normalized) throw invalidCoupon();

  const coupon = await Coupon.findOne({ code: normalized }).lean();
  if (!coupon || !coupon.isActive) throw invalidCoupon();

  if (coupon.validFrom > now || coupon.validUntil < now) throw invalidCoupon();
  // The coupon must still be valid when the event starts.
  if (event.startDate && coupon.validUntil < event.startDate) throw invalidCoupon();

  if (
    coupon.ownerType === COUPON_OWNER_TYPES.ORGANIZER &&
    String(coupon.organizerId) !== String(event.organizerId)
  ) {
    throw invalidCoupon();
  }

  if (coupon.scope === COUPON_SCOPES.SELECTED_EVENTS) {
    const eventIds = (coupon.applicableEventIds || []).map(String);
    if (!eventIds.includes(String(event._id))) throw invalidCoupon();
  }

  if (
    Array.isArray(coupon.applicableCategories) &&
    coupon.applicableCategories.length > 0 &&
    !coupon.applicableCategories.includes(event.category)
  ) {
    throw invalidCoupon();
  }

  if (subtotalAmount < (coupon.minOrderAmount ?? 0)) {
    throw new ApiError(400, 'Minimum order amount not met for this coupon');
  }

  if (coupon.maxTotalUses != null && coupon.usedCount >= coupon.maxTotalUses) {
    throw new ApiError(409, 'Coupon usage limit reached');
  }

  if (userId) {
    const usageCount = await Booking.countDocuments({
      userId,
      couponId: coupon._id,
      $or: [
        { status: BOOKING_STATUSES.CONFIRMED },
        { status: BOOKING_STATUSES.PENDING_PAYMENT, expiresAt: { $gt: now } },
      ],
    });
    if (usageCount >= (coupon.maxUsesPerUser ?? 1)) {
      throw new ApiError(409, 'Coupon usage limit reached');
    }
  }

  return { coupon, discountAmount: computeDiscountAmount(coupon, subtotalAmount) };
}

/**
 * Atomically consume one unit of coupon usage. Returns false when the total
 * usage limit is reached or the coupon is inactive.
 */
export async function reserveCouponUsage(couponId) {
  const updated = await Coupon.findOneAndUpdate(
    {
      _id: couponId,
      isActive: true,
      $or: [{ maxTotalUses: null }, { $expr: { $lt: ['$usedCount', '$maxTotalUses'] } }],
    },
    { $inc: { usedCount: 1 } },
    { returnDocument: 'after' }
  );
  return Boolean(updated);
}

/** Release one unit of usage, guarded so usedCount never goes below zero. */
export async function releaseCouponUsage(couponId) {
  if (!couponId) return;
  await Coupon.updateOne({ _id: couponId, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
}
