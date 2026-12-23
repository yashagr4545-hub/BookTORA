import { z } from 'zod';
import { DEMO_PAYMENT_METHOD_VALUES, PAYMENT_STATUS_VALUES } from '../config/constants.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const createIntentSchema = z.object({
  bookingId: objectIdSchema,
});

export const paymentIdParamSchema = z.object({
  id: objectIdSchema,
});

export const refundBodySchema = z.object({
  reason: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(300, 'Reason must be at most 300 characters').optional()
  ),
});

const upiIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{2,40}@[A-Za-z0-9.-]{2,30}$/, 'Enter a UPI ID like demo@booktora');

/**
 * Demo payment confirmation. Strict: unknown fields are rejected, so raw card
 * numbers, CVV or other card data can never be sent to or stored by the server.
 * The client does not send card data; it only chooses a demo method.
 */
export const demoPaymentSchema = z
  .object({
    bookingId: objectIdSchema,
    amount: z.number().int('amount must be an integer number of paise').nonnegative('amount cannot be negative'),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/, 'currency must be a 3-letter code'),
    method: z.enum(DEMO_PAYMENT_METHOD_VALUES, {
      error: `method must be one of: ${DEMO_PAYMENT_METHOD_VALUES.join(', ')}`,
    }),
    // Demo-only, non-sensitive selections for the ticket label.
    upiId: upiIdSchema.optional(),
    bank: z.string().trim().min(2).max(40).optional(),
  })
  .strict();

export const listPaymentsQuerySchema = paginationQuerySchema.extend({
  status: z
    .enum(PAYMENT_STATUS_VALUES, {
      error: `status must be one of: ${PAYMENT_STATUS_VALUES.join(', ')}`,
    })
    .optional(),
});
