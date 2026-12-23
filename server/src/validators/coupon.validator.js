import { z } from 'zod';
import { objectIdSchema } from './common.validator.js';
import { bookingItemsSchema, requiredCouponCodeSchema } from './booking.validator.js';

export const validateCouponSchema = z.object({
  code: requiredCouponCodeSchema,
  eventId: objectIdSchema,
  items: bookingItemsSchema,
});
