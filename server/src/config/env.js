import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');

// Load server/.env when present. Existing process.env values take precedence.
dotenv.config({ path: path.join(serverRoot, '.env'), quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_URL: z.url({ error: 'CLIENT_URL must be a valid URL' }).default('http://localhost:5173'),

  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required')
    .refine((value) => /^mongodb(\+srv)?:\/\/.+/.test(value), {
      message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://',
    }),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/, 'JWT_ACCESS_EXPIRES_IN must look like 15m, 12h or 7d')
    .default('15m'),
  JWT_REFRESH_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/, 'JWT_REFRESH_EXPIRES_IN must look like 7d or 12h')
    .default('7d'),
  COOKIE_SECURE: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .default(false)
    .transform((value) => value === true || value === 'true'),
  // SameSite for the refresh cookie. Use 'lax' when the frontend and API share
  // a site (for example app.example.com and api.example.com). Use 'none' only
  // when they are on different sites; it requires HTTPS (Secure is forced on).
  COOKIE_SAME_SITE: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['lax', 'strict', 'none']))
    .default('lax'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  // Explicit development-only simulated payment mode. Ignored when
  // NODE_ENV=production: demo confirmations are always rejected there.
  DEMO_PAYMENTS_ENABLED: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .default(false)
    .transform((value) => value === true || value === 'true'),

  HOLD_EXPIRY_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  PLATFORM_FEE_PERCENT: z.coerce.number().min(0).max(100).default(0),
  DEFAULT_CURRENCY: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'DEFAULT_CURRENCY must be a 3-letter currency code')
    .default('INR'),

  ADMIN_EMAIL: z.email({ error: 'ADMIN_EMAIL must be a valid email address' }).optional(),
  ADMIN_PASSWORD: z.string().min(8, 'ADMIN_PASSWORD must be at least 8 characters').max(72).optional(),
});

/**
 * Empty strings in .env (for example `ADMIN_EMAIL=`) mean "not set".
 * They become undefined so optional fields work and defaults apply.
 */
function normalizeRaw(raw) {
  const normalized = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      normalized[key] = trimmed === '' ? undefined : trimmed;
    } else {
      normalized[key] = value;
    }
  }
  return normalized;
}

/**
 * Validate and parse environment variables.
 * Throws an Error with a clear field-by-field message when a value is missing or invalid.
 */
export function parseEnv(raw = process.env) {
  const result = envSchema.safeParse(normalizeRaw(raw));
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `- ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}

// Validated at import time so the application fails fast on bad configuration.
export const env = parseEnv(process.env);
