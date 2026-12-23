import { z } from 'zod';
import { BOOKING_STATUS_VALUES } from '../config/constants.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';
import { emailSchema } from './auth.validator.js';

const COUPON_CODE_REGEX = /^[A-Z0-9-]{3,24}$/;

const emptyToUndefined = (value) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/** Optional coupon code: trimmed, uppercased; empty string means "no coupon". */
export const couponCodeSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(COUPON_CODE_REGEX, 'Coupon code must be 3 to 24 characters: A-Z, 0-9 or -')
    .optional()
);

/** Required coupon code for the preview endpoint. */
export const requiredCouponCodeSchema = z
  .string({ error: 'Coupon code is required' })
  .trim()
  .toUpperCase()
  .regex(COUPON_CODE_REGEX, 'Coupon code must be 3 to 24 characters: A-Z, 0-9 or -');

export const bookingItemSchema = z.object({
  ticketTypeId: objectIdSchema,
  quantity: z.coerce
    .number({ error: 'Quantity is required' })
    .int('Quantity must be an integer')
    .min(1, 'Quantity must be at least 1')
    .max(10, 'Quantity must be at most 10'),
});

export const bookingItemsSchema = z
  .array(bookingItemSchema)
  .min(1, 'Select at least one ticket')
  .max(10, 'Too many ticket tiers in one booking')
  .refine((items) => new Set(items.map((item) => item.ticketTypeId)).size === items.length, {
    message: 'Each ticket tier may appear only once',
  })
  .refine((items) => items.reduce((sum, item) => sum + item.quantity, 0) <= 20, {
    message: 'A booking can include at most 20 tickets',
  });

export const attendeeInputSchema = z.object({
  name: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .min(2, 'Attendee name must be at least 2 characters')
      .max(80, 'Attendee name must be at most 80 characters')
      .optional()
  ),
  email: z.preprocess(emptyToUndefined, emailSchema.optional()),
});

export const createBookingSchema = z
  .object({
    eventId: objectIdSchema,
    items: bookingItemsSchema,
    couponCode: couponCodeSchema,
    attendees: z
      .array(attendeeInputSchema)
      .max(20, 'A booking can include at most 20 attendees')
      .optional(),
  })
  .refine(
    (data) => {
      if (!data.attendees) return true;
      const totalQuantity = data.items.reduce((sum, item) => sum + item.quantity, 0);
      return data.attendees.length === totalQuantity;
    },
    { message: 'Provide attendee details for each ticket', path: ['attendees'] }
  );

export const BOOKING_LIST_FILTERS = ['all', 'upcoming', 'completed', 'cancelled', 'pending'];

export const listBookingsQuerySchema = paginationQuerySchema.extend({
  status: z
    .enum(BOOKING_STATUS_VALUES, {
      error: `status must be one of: ${BOOKING_STATUS_VALUES.join(', ')}`,
    })
    .optional(),
  filter: z
    .enum(BOOKING_LIST_FILTERS, {
      error: `filter must be one of: ${BOOKING_LIST_FILTERS.join(', ')}`,
    })
    .optional(),
  q: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1, 'Search text cannot be empty').max(100, 'Search text must be at most 100 characters').optional()
  ),
});

export const bookingRefParamSchema = z.object({
  bookingRef: z
    .string({ error: 'Booking reference is required' })
    .trim()
    .toUpperCase()
    .regex(/^BT-[A-Z0-9]{6}$/, 'Invalid booking reference'),
});
