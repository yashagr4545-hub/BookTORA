import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDb, stopTestDb } from './helpers/db.js';
import { env } from '../src/config/env.js';

const app = createApp();

describe('GET /api/health', () => {
  afterAll(async () => {
    await stopTestDb();
  });

  it('returns 503 and reports the database as disconnected when there is no connection', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Database is not connected');
    expect(res.body.data.status).toBe('unavailable');
    expect(res.body.data.db).toBe('disconnected');
    expect(res.body.data.environment).toBe('test');
    expect(typeof res.body.data.uptime).toBe('number');
    expect(new Date(res.body.data.timestamp).toISOString()).toBe(res.body.data.timestamp);
  });

  it('returns 200 with status ok and db connected against a real MongoDB', async () => {
    await startTestDb();

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      message: 'Service is healthy',
      data: {
        status: 'ok',
        db: 'connected',
        environment: 'test',
      },
    });
    expect(new Date(res.body.data.timestamp).toISOString()).toBe(res.body.data.timestamp);
    expect(res.body.data.uptime).toBeGreaterThanOrEqual(0);
  });

  it('never exposes environment variables or credentials', async () => {
    const res = await request(app).get('/api/health');
    const body = res.text;

    expect(body).not.toContain(env.MONGODB_URI);
    expect(body).not.toContain(env.JWT_ACCESS_SECRET);
    expect(body).not.toContain('mongodb://');
    expect(body).not.toContain('password');
  });

  it('returns 503 again after the database connection is lost', async () => {
    await stopTestDb();

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.data.status).toBe('unavailable');
    expect(res.body.data.db).toBe('disconnected');
  });
});
