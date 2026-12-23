import { z } from 'zod';
import { EVENT_CATEGORY_VALUES } from '../config/constants.js';

const EVENT_SORTS = ['startDate', '-startDate', 'price', '-price', '-rating', '-createdAt'];

export const eventListQuerySchema = z.object({
  q: z.string().trim().max(100, 'q must be at most 100 characters').optional(),
  category: z
    .enum(EVENT_CATEGORY_VALUES, {
      error: `category must be one of: ${EVENT_CATEGORY_VALUES.join(', ')}`,
    })
    .optional(),
  city: z.string().trim().max(80, 'city must be at most 80 characters').optional(),
  dateFrom: z.coerce.date({ error: 'dateFrom must be a valid date' }).optional(),
  dateTo: z.coerce.date({ error: 'dateTo must be a valid date' }).optional(),
  priceMin: z.coerce.number().int('priceMin must be an integer').min(0).optional(),
  priceMax: z.coerce.number().int('priceMax must be an integer').min(0).optional(),
  free: z
    .enum(['true', 'false'], { error: 'free must be true or false' })
    .transform((value) => value === 'true')
    .optional(),
  sort: z.enum(EVENT_SORTS, { error: `sort must be one of: ${EVENT_SORTS.join(', ')}` }).default('startDate'),
  page: z.coerce.number().int('page must be an integer').min(1, 'page must be at least 1').default(1),
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(48, 'limit must be at most 48')
    .default(12),
});

export const featuredEventsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(24, 'limit must be at most 24')
    .default(4),
});

export const eventSlugParamSchema = z.object({
  slug: z
    .string({ error: 'Event slug is required' })
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid event slug'),
});
