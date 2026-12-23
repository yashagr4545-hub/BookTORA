import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { notFoundHandler } from '../src/middleware/notFound.js';
import { catchAsync } from '../src/utils/catchAsync.js';
import { ApiError } from '../src/utils/ApiError.js';

const app = createApp();

function createMockRes() {
  return {
    headersSent: false,
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function runErrorHandler(error) {
  const res = createMockRes();
  errorHandler(error, { method: 'GET', originalUrl: '/api/test' }, res, () => {});
  return res;
}

function buildErrorApp() {
  const testApp = express();
  testApp.use(express.json());

  testApp.get('/api-error', () => {
    throw new ApiError(409, 'Sold out', [{ field: 'items', message: 'No tickets left' }]);
  });
  testApp.get(
    '/async-error',
    catchAsync(async () => {
      throw ApiError.forbidden('Not allowed');
    })
  );
  testApp.get('/boom', () => {
    throw new Error('secret internal detail that must not leak');
  });

  testApp.use(notFoundHandler);
  testApp.use(errorHandler);
  return testApp;
}

describe('application initialization', () => {
  it('creates an Express app without starting a listener', () => {
    expect(typeof app).toBe('function');
    expect(typeof app.listen).toBe('function');
    expect(app.get('x-powered-by')).toBeFalsy();
  });
});

describe('security middleware', () => {
  it('sets helmet security headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/health').set('Cookie', 'session=abc');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
  });

  it('allows the configured client origin with credentials', async () => {
    const res = await request(app).get('/api/health').set('Origin', env.CLIENT_URL);

    expect(res.headers['access-control-allow-origin']).toBe(env.CLIENT_URL);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers.vary).toContain('Origin');
  });

  it('rejects requests from unknown origins and sends no CORS allow header', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://evil.example');

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ success: false, message: 'Origin is not allowed by CORS' });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows the local loopback alias of the client origin outside production', async () => {
    const alias = env.CLIENT_URL.replace('localhost', '127.0.0.1');
    const res = await request(app).get('/api/health').set('Origin', alias);

    // The test app has no database connection, so health may be 503. CORS is
    // the point here: the origin is allowed instead of rejected with 403.
    expect(res.status).not.toBe(403);
    expect(res.headers['access-control-allow-origin']).toBe(alias);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('rejects the local loopback alias in production', async () => {
    const originalEnv = env.NODE_ENV;
    env.NODE_ENV = 'production';
    try {
      const alias = env.CLIENT_URL.replace('localhost', '127.0.0.1');
      const res = await request(app).get('/api/health').set('Origin', alias);
      expect(res.status).toBe(403);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      env.NODE_ENV = originalEnv;
    }
  });

  it('answers CORS preflight requests for allowed origins', async () => {
    const res = await request(app)
      .options('/api/health')
      .set('Origin', env.CLIENT_URL)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type, authorization, idempotency-key');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(env.CLIENT_URL);
    expect(res.headers['access-control-allow-methods']).toContain('POST');
    expect(res.headers['access-control-allow-headers'].toLowerCase()).toContain('authorization');
    expect(res.headers['access-control-allow-headers'].toLowerCase()).toContain('idempotency-key');
  });

  it('rejects bodies larger than the JSON limit with 413', async () => {
    const res = await request(app)
      .post('/api/anything')
      .set('Origin', env.CLIENT_URL)
      .send({ data: 'x'.repeat(120 * 1024) });

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ success: false, message: 'Request body is too large' });
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(app)
      .post('/api/anything')
      .set('Origin', env.CLIENT_URL)
      .set('Content-Type', 'application/json')
      .send('{ "broken": ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'Invalid JSON body' });
  });

  it('adds rate limit headers to API responses', async () => {
    const res = await request(app).get('/api/health');

    const rateLimitHeader = res.headers.ratelimit ?? res.headers['ratelimit-limit'];
    expect(rateLimitHeader).toBeDefined();
  });

  it('returns 429 with the error envelope when a rate limit is exceeded', async () => {
    const limitedApp = express();
    limitedApp.use(createRateLimiter({ windowMs: 60_000, limit: 2, message: 'Slow down' }));
    limitedApp.get('/limited', (req, res) => res.json({ success: true }));

    expect((await request(limitedApp).get('/limited')).status).toBe(200);
    expect((await request(limitedApp).get('/limited')).status).toBe(200);

    const third = await request(limitedApp).get('/limited');
    expect(third.status).toBe(429);
    expect(third.body).toEqual({ success: false, message: 'Slow down' });
  });
});

describe('404 handling', () => {
  it('returns the error envelope for unknown API routes without the query string', async () => {
    const res = await request(app).get('/api/does-not-exist?token=secret');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      message: 'Route not found: GET /api/does-not-exist',
    });
    expect(res.text).not.toContain('token=secret');
  });

  it('returns 404 for non-API routes', async () => {
    const res = await request(app).post('/unknown');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Route not found: POST /unknown');
  });
});

describe('central error handler', () => {
  const errorApp = buildErrorApp();

  it('formats ApiError with status, message and errors array', async () => {
    const res = await request(errorApp).get('/api-error');

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      message: 'Sold out',
      errors: [{ field: 'items', message: 'No tickets left' }],
    });
    expect(res.body).not.toHaveProperty('stack');
  });

  it('handles errors thrown in async handlers', async () => {
    const res = await request(errorApp).get('/async-error');

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ success: false, message: 'Not allowed' });
  });

  it('hides internal error messages and stack traces outside development', async () => {
    const res = await request(errorApp).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: 'Internal server error' });
    expect(res.text).not.toContain('secret internal detail');
    expect(res.body).not.toHaveProperty('stack');
  });

  it('never returns stack traces in production', async () => {
    const originalEnv = env.NODE_ENV;
    try {
      env.NODE_ENV = 'production';
      const res = await request(errorApp).get('/boom');

      expect(res.status).toBe(500);
      expect(res.body).toEqual({ success: false, message: 'Internal server error' });
      expect(res.body).not.toHaveProperty('stack');
      expect(res.text).not.toContain('secret internal detail');
    } finally {
      env.NODE_ENV = originalEnv;
    }
  });

  it('maps Mongoose ValidationError to 400', () => {
    const error = new Error('Model validation failed');
    error.name = 'ValidationError';
    error.errors = {
      email: { path: 'email', message: 'Email is invalid' },
    };

    const res = runErrorHandler(error);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: 'Validation failed',
      errors: [{ field: 'email', message: 'Email is invalid' }],
    });
  });

  it('maps Mongoose CastError to 400', () => {
    const error = new Error('Cast to ObjectId failed');
    error.name = 'CastError';
    error.path = '_id';

    const res = runErrorHandler(error);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: 'Invalid value for _id',
      errors: [{ field: '_id', message: 'Invalid identifier format' }],
    });
  });

  it('maps duplicate key errors (code 11000) to 409', () => {
    const error = new Error('E11000 duplicate key error');
    error.code = 11000;
    error.keyValue = { email: 'aarav@example.com' };

    const res = runErrorHandler(error);

    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({
      success: false,
      message: 'Duplicate value for email',
      errors: [{ field: 'email', message: 'email already exists' }],
    });
  });

  it('maps ZodError to 400 with field errors', () => {
    const schema = z.object({
      email: z.email({ error: 'Invalid email address' }),
      age: z.number().int(),
    });
    const result = schema.safeParse({ email: 'nope', age: 'ten' });

    const res = runErrorHandler(result.error);

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        { field: 'email', message: 'Invalid email address' },
        expect.objectContaining({ field: 'age' }),
      ])
    );
  });

  it('maps invalid JWT errors to 401', () => {
    const expired = new Error('jwt expired');
    expired.name = 'TokenExpiredError';

    const res = runErrorHandler(expired);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Invalid or expired token' });
  });
});
