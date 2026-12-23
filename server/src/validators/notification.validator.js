import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z
    .enum(['true', 'false'], { error: 'unreadOnly must be true or false' })
    .transform((value) => value === 'true')
    .optional(),
});

export const notificationIdParamSchema = z.object({
  id: objectIdSchema,
});
