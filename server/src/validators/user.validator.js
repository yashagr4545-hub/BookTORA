import { z } from 'zod';
import { isHttpUrl } from '../utils/validators.js';
import { nameSchema, passwordSchema } from './auth.validator.js';

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?\d{7,15}$/, 'Phone must contain 7 to 15 digits with an optional +');

const avatarUrlSchema = z
  .string()
  .trim()
  .max(2048, 'Avatar URL must be at most 2048 characters')
  .refine(isHttpUrl, 'Avatar URL must be a valid http(s) URL');

/**
 * Only name, phone and avatarUrl can be changed. Unknown keys (role, email,
 * isActive, passwordHash, ...) are stripped by Zod before this schema runs.
 */
export const updateProfileSchema = z
  .object({
    name: nameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
    avatarUrl: avatarUrlSchema.nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export const changePasswordSchema = z.object({
  currentPassword: z
    .string({ error: 'Current password is required' })
    .min(1, 'Current password is required')
    .max(200, 'Current password is too long'),
  newPassword: passwordSchema,
});
