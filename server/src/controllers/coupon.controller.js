import { EVENT_STATUSES } from '../config/constants.js';
import { Event } from '../models/index.js';
import { validateCouponForOrder } from '../services/coupon.service.js';
import {
  calculateTotals,
  priceItems,
} from '../services/booking.service.js';
import { ApiError } from '../utils/ApiError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';

/**
 * POST /api/coupons/validate
 * Previews the server-side discount for a cart. Never reserves coupon usage.
 */
export const validateCoupon = catchAsync(async (req, res) => {
  const now = new Date();
  const { code, eventId, items } = req.body;

  const event = await Event.findById(eventId);
  if (!event || event.status !== EVENT_STATUSES.PUBLISHED) {
    throw ApiError.notFound('Event not found');
  }
  if (event.startDate <= now) {
    throw new ApiError(409, 'Event has already started');
  }

  const pricing = priceItems(event, items, now);
  const { coupon, discountAmount } = await validateCouponForOrder({
    code,
    event,
    subtotalAmount: pricing.subtotal,
    userId: req.user._id,
    now,
  });
  const { platformFeeAmount, totalAmount } = calculateTotals({
    subtotalAmount: pricing.subtotal,
    discountAmount,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Coupon applied',
    data: {
      coupon: {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
      },
      subtotalAmount: pricing.subtotal,
      discountAmount,
      platformFeeAmount,
      totalAmount,
      currency: pricing.currency,
    },
  });
});
