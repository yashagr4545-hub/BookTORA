import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { validate } from '../src/middleware/validate.js';
import { paginationQuerySchema, objectIdSchema } from '../src/validators/common.validator.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { notFoundHandler } from '../src/middleware/notFound.js';
import { sendResponse } from '../src/utils/sendResponse.js';

const createUserBodySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'Invalid email address' })),
});

const listQuerySchema = paginationQuerySchema.extend({
  category: z.enum(['MUSIC', 'TECH']).optional(),
});

function buildTestApp() {
  const app = express();
  app.use(express.json());

  app.post('/users', validate({ body: createUserBodySchema }), (req, res) =>
    sendResponse(res, { statusCode: 201, message: 'User accepted', data: { body: req.body } })
  );

  app.get('/items', validate({ query: listQuerySchema }), (req, res) =>
    sendResponse(res, { message: 'Items fetched', data: { query: req.query } })
  );

  app.get('/items/:id', validate({ params: z.object({ id: objectIdSchema }) }), (req, res) =>
    sendResponse(res, { message: 'Item fetched', data: { id: req.params.id } })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const app = buildTestApp();

describe('Zod validation middleware', () => {
  it('accepts valid input, normalizes values and strips unknown keys', async () => {
    const res = await request(app)
      .post('/users')
      .set('Origin', 'http://localhost:5173')
      .send({ name: '  Aarav Sharma  ', email: '  Aarav@Example.COM ', role: 'ADMIN' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.body).toEqual({
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
    });
    expect(res.body.data.body).not.toHaveProperty('role');
  });

  it('rejects invalid bodies with 400 and field-level errors', async () => {
    const res = await request(app)
      .post('/users')
      .set('Origin', 'http://localhost:5173')
      .send({ name: 'A', email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        { field: 'name', message: 'Name must be at least 2 characters' },
        { field: 'email', message: 'Invalid email address' },
      ])
    );
  });

  it('reports a field error when the body is empty', async () => {
    const res = await request(app)
      .post('/users')
      .set('Origin', 'http://localhost:5173')
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'name' }),
        expect.objectContaining({ field: 'email' }),
      ])
    );
  });

  it('applies query defaults when query params are missing', async () => {
    const res = await request(app).get('/items').set('Origin', 'http://localhost:5173');

    expect(res.status).toBe(200);
    expect(res.body.data.query).toEqual({ page: 1, limit: 12 });
  });

  it('coerces and accepts valid query params, and strips unknown params', async () => {
    const res = await request(app)
      .get('/items?page=2&limit=5&category=MUSIC&hack=1')
      .set('Origin', 'http://localhost:5173');

    expect(res.status).toBe(200);
    expect(res.body.data.query).toEqual({ page: 2, limit: 5, category: 'MUSIC' });
  });

  it('rejects invalid query values with 400', async () => {
    const badPage = await request(app)
      .get('/items?page=0')
      .set('Origin', 'http://localhost:5173');
    expect(badPage.status).toBe(400);
    expect(badPage.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'page' })])
    );

    const badLimit = await request(app)
      .get('/items?limit=500')
      .set('Origin', 'http://localhost:5173');
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'limit' })])
    );

    const badCategory = await request(app)
      .get('/items?category=UNKNOWN')
      .set('Origin', 'http://localhost:5173');
    expect(badCategory.status).toBe(400);
    expect(badCategory.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'category' })])
    );
  });

  it('accepts valid ObjectId params and rejects invalid ones', async () => {
    const validId = '665f1a2b3c4d5e6f7a8b9c0d';

    const ok = await request(app).get(`/items/${validId}`).set('Origin', 'http://localhost:5173');
    expect(ok.status).toBe(200);
    expect(ok.body.data.id).toBe(validId);

    const bad = await request(app).get('/items/not-an-id').set('Origin', 'http://localhost:5173');
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({
      success: false,
      message: 'Validation failed',
      errors: [{ field: 'id', message: 'Invalid identifier' }],
    });
  });

  it('throws at setup time when validate() receives no schemas', () => {
    expect(() => validate()).toThrow(TypeError);
  });
});
