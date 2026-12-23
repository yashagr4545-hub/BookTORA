import { z } from 'zod';

/** MongoDB ObjectId as a 24-character hex string. */
export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

/** Shared pagination query schema. Invalid values fail with 400. */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int('page must be an integer').min(1, 'page must be at least 1').default(1),
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(100, 'limit must be at most 100')
    .default(12),
});
