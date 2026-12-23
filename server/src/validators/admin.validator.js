import { z } from 'zod';
import {
  ADMIN_ACTIVITY_ACTION_VALUES,
  ADMIN_ACTIVITY_TARGET_TYPE_VALUES,
  BOOKING_STATUS_VALUES,
  EVENT_CATEGORY_VALUES,
  EVENT_STATUS_VALUES,
  ORGANIZER_STATUS_VALUES,
  PAYMENT_STATUS_VALUES,
  USER_ROLE_VALUES,
} from '../config/constants.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const emptyToUndefined = (value) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalSearch = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(1, 'q must not be empty').max(100, 'q must be at most 100 characters').optional()
);

const booleanQuery = (label) =>
  z
    .enum(['true', 'false'], { error: `${label} must be true or false` })
    .transform((value) => value === 'true')
    .optional();

const adminPaginationQuery = paginationQuerySchema.extend({
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(100, 'limit must be at most 100')
    .default(20),
});

export const adminIdParamSchema = z.object({
  id: objectIdSchema,
});

export const adminBookingRefParamSchema = z.object({
  bookingRef: z
    .string({ error: 'Booking reference is required' })
    .trim()
    .toUpperCase()
    .regex(/^BT-[A-Z0-9]{6}$/, 'bookingRef must look like BT-7K3M9Q'),
});

/* Users */

export const adminListUsersQuerySchema = adminPaginationQuery.extend({
  q: optionalSearch,
  role: z
    .enum(USER_ROLE_VALUES, {
      error: `role must be one of: ${USER_ROLE_VALUES.join(', ')}`,
    })
    .optional(),
  isActive: booleanQuery('isActive'),
});

export const adminUpdateUserSchema = z
  .object({
    role: z
      .enum(USER_ROLE_VALUES, {
        error: `role must be one of: ${USER_ROLE_VALUES.join(', ')}`,
      })
      .optional(),
    isActive: z.boolean({ error: 'isActive must be a boolean' }).optional(),
  })
  .refine((data) => data.role !== undefined || data.isActive !== undefined, {
    message: 'At least one field is required',
  });

/* Organizers */

export const adminListOrganizersQuerySchema = adminPaginationQuery.extend({
  status: z
    .enum(ORGANIZER_STATUS_VALUES, {
      error: `status must be one of: ${ORGANIZER_STATUS_VALUES.join(', ')}`,
    })
    .optional(),
  q: optionalSearch,
});

export const adminReasonBodySchema = z.object({
  reason: z
    .string({ error: 'Reason is required' })
    .trim()
    .min(3, 'Reason must be at least 3 characters')
    .max(500, 'Reason must be at most 500 characters'),
});

export const adminOptionalReasonBodySchema = z.object({
  reason: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(500, 'Reason must be at most 500 characters').optional()
  ),
});

/* Events */

export const adminListEventsQuerySchema = adminPaginationQuery.extend({
  status: z
    .enum(EVENT_STATUS_VALUES, {
      error: `status must be one of: ${EVENT_STATUS_VALUES.join(', ')}`,
    })
    .optional(),
  category: z
    .enum(EVENT_CATEGORY_VALUES, {
      error: `category must be one of: ${EVENT_CATEGORY_VALUES.join(', ')}`,
    })
    .optional(),
  organizerId: objectIdSchema.optional(),
  q: optionalSearch,
});

export const adminEventFeatureSchema = z.object({
  isFeatured: z.boolean({ error: 'isFeatured must be a boolean' }),
});

/* Bookings and payments */

const dateRangeFields = {
  from: z.coerce.date({ error: 'from must be a valid date' }).optional(),
  to: z.coerce.date({ error: 'to must be a valid date' }).optional(),
};

const validateDateRange = (data) => !data.from || !data.to || data.from <= data.to;

export const adminListBookingsQuerySchema = adminPaginationQuery
  .extend({
    q: optionalSearch,
    status: z
      .enum(BOOKING_STATUS_VALUES, {
        error: `status must be one of: ${BOOKING_STATUS_VALUES.join(', ')}`,
      })
      .optional(),
    paymentStatus: z
      .enum(PAYMENT_STATUS_VALUES, {
        error: `paymentStatus must be one of: ${PAYMENT_STATUS_VALUES.join(', ')}`,
      })
      .optional(),
    eventId: objectIdSchema.optional(),
    userId: objectIdSchema.optional(),
    ...dateRangeFields,
  })
  .refine(validateDateRange, { message: 'from must be on or before to', path: ['from'] });

export const adminListPaymentsQuerySchema = adminPaginationQuery
  .extend({
    q: optionalSearch,
    status: z
      .enum(PAYMENT_STATUS_VALUES, {
        error: `status must be one of: ${PAYMENT_STATUS_VALUES.join(', ')}`,
      })
      .optional(),
    refundRequired: booleanQuery('refundRequired'),
    ...dateRangeFields,
  })
  .refine(validateDateRange, { message: 'from must be on or before to', path: ['from'] });

/* Analytics and activity */

export const adminRevenueAnalyticsQuerySchema = z
  .object({
    from: z.coerce.date({ error: 'from must be a valid date' }).optional(),
    to: z.coerce.date({ error: 'to must be a valid date' }).optional(),
    groupBy: z
      .enum(['day', 'week', 'month'], { error: 'groupBy must be one of: day, week, month' })
      .default('day'),
  })
  .refine(validateDateRange, { message: 'from must be on or before to', path: ['from'] });

export const adminListActivityQuerySchema = adminPaginationQuery.extend({
  action: z
    .enum(ADMIN_ACTIVITY_ACTION_VALUES, {
      error: `action must be one of: ${ADMIN_ACTIVITY_ACTION_VALUES.join(', ')}`,
    })
    .optional(),
  targetType: z
    .enum(ADMIN_ACTIVITY_TARGET_TYPE_VALUES, {
      error: `targetType must be one of: ${ADMIN_ACTIVITY_TARGET_TYPE_VALUES.join(', ')}`,
    })
    .optional(),
});
