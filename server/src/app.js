import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import { createApiRouter } from './routes/index.js';
import paymentWebhookRoutes from './routes/paymentWebhook.routes.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { notFoundHandler } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { ApiError } from './utils/ApiError.js';

const stripTrailingSlash = (value) => value.replace(/\/+$/, '');
const allowedOrigin = stripTrailingSlash(env.CLIENT_URL);
const isTest = env.NODE_ENV === 'test';
const LOOPBACK_ALIASES = new Map([
  ['localhost', '127.0.0.1'],
  ['127.0.0.1', 'localhost'],
]);

/**
 * True when the request origin is the configured CLIENT_URL.
 * Local development also accepts the other loopback spelling of CLIENT_URL
 * (localhost vs 127.0.0.1) with the same protocol and port, because Vite
 * prints 127.0.0.1 while CLIENT_URL commonly uses localhost. Production stays
 * strict to the exact CLIENT_URL origin.
 */
export function isAllowedOrigin(origin) {
  if (!origin) return true;
  const normalized = stripTrailingSlash(origin);
  if (normalized === allowedOrigin) return true;
  if (env.NODE_ENV === 'production') return false;
  try {
    const requested = new URL(normalized);
    const allowed = new URL(allowedOrigin);
    return (
      LOOPBACK_ALIASES.get(requested.hostname) === allowed.hostname &&
      requested.protocol === allowed.protocol &&
      requested.port === allowed.port
    );
  } catch {
    return false;
  }
}

export function buildCorsOptions() {
  return {
    origin(origin, callback) {
      // No Origin header: curl, server-to-server, same-origin requests.
      if (isAllowedOrigin(origin)) return callback(null, true);
      return callback(new ApiError(403, 'Origin is not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    maxAge: 600,
  };
}

/**
 * Build the Express application without starting a listener.
 * server.js owns startup; tests use this factory directly.
 */
export function createApp({ authLimiters } = {}) {
  const app = express();

  app.disable('x-powered-by');
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors(buildCorsOptions()));

  // Request logging is disabled during tests to keep output readable.
  if (!isTest) {
    app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  }

  // Stripe webhook: must receive the raw body for signature verification, so it
  // is mounted BEFORE the global JSON parser.
  app.use('/api/payments/webhook', paymentWebhookRoutes);

  // JSON payload limit. The Stripe webhook (Phase 5) needs the raw body and
  // is mounted before this parser.
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api', apiLimiter, createApiRouter({ authLimiters }));

// Health check endpoint
app.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'booktora-api',
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

  return app;
}

export default createApp;
