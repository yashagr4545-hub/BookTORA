import { describe, it, expect, vi } from 'vitest';
import { ApiError } from '../src/utils/ApiError.js';
import { sendResponse } from '../src/utils/sendResponse.js';
import { catchAsync } from '../src/utils/catchAsync.js';
import { getPagination, buildMeta } from '../src/utils/pagination.js';
import { logger } from '../src/utils/logger.js';

function createMockRes() {
  return {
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

describe('ApiError', () => {
  it('stores status code, message and optional errors', () => {
    const error = new ApiError(409, 'Sold out', [{ field: 'items', message: 'No tickets left' }]);

    expect(error).toBeInstanceOf(Error);
    expect(error.statusCode).toBe(409);
    expect(error.message).toBe('Sold out');
    expect(error.errors).toEqual([{ field: 'items', message: 'No tickets left' }]);
    expect(error.isOperational).toBe(true);
  });

  it('provides helpers for common status codes', () => {
    expect(ApiError.badRequest().statusCode).toBe(400);
    expect(ApiError.unauthorized().statusCode).toBe(401);
    expect(ApiError.forbidden().statusCode).toBe(403);
    expect(ApiError.notFound().statusCode).toBe(404);
    expect(ApiError.conflict().statusCode).toBe(409);
    expect(ApiError.tooManyRequests().statusCode).toBe(429);
  });
});

describe('sendResponse', () => {
  it('sends the standard envelope without meta', () => {
    const res = createMockRes();
    sendResponse(res, { message: 'Events fetched', data: [{ id: 1 }] });

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ success: true, message: 'Events fetched', data: [{ id: 1 }] });
    expect(res.body).not.toHaveProperty('meta');
  });

  it('includes meta and custom status code for paginated lists', () => {
    const res = createMockRes();
    const meta = { page: 1, limit: 12, total: 57, totalPages: 5 };
    sendResponse(res, { statusCode: 201, message: 'Created', data: {}, meta });

    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({ success: true, message: 'Created', data: {}, meta });
  });
});

describe('catchAsync', () => {
  it('forwards rejected promises to next', async () => {
    const failure = new Error('async failure');
    const next = vi.fn();
    const handler = catchAsync(async () => {
      throw failure;
    });

    handler({}, createMockRes(), next);
    await new Promise((resolve) => setImmediate(resolve));

    expect(next).toHaveBeenCalledWith(failure);
  });

  it('does not call next when the handler succeeds', async () => {
    const next = vi.fn();
    const res = createMockRes();
    const handler = catchAsync(async (req, response) => {
      response.status(200).json({ success: true });
    });

    handler({}, res, next);
    await new Promise((resolve) => setImmediate(resolve));

    expect(next).not.toHaveBeenCalled();
    expect(res.body).toEqual({ success: true });
  });
});

describe('pagination', () => {
  it('applies defaults for missing or invalid values', () => {
    expect(getPagination({})).toEqual({ page: 1, limit: 12, skip: 0 });
    expect(getPagination({ page: '0', limit: '-3' })).toEqual({ page: 1, limit: 12, skip: 0 });
    expect(getPagination({ page: 'abc', limit: 'xyz' })).toEqual({ page: 1, limit: 12, skip: 0 });
  });

  it('computes skip and caps the limit', () => {
    expect(getPagination({ page: '3', limit: '20' })).toEqual({ page: 3, limit: 20, skip: 40 });
    expect(getPagination({ page: 1, limit: 500 }).limit).toBe(100);
  });

  it('builds pagination meta', () => {
    expect(buildMeta({ page: 1, limit: 12, total: 57 })).toEqual({
      page: 1,
      limit: 12,
      total: 57,
      totalPages: 5,
    });
    expect(buildMeta({ page: 2, limit: 10, total: 0 })).toEqual({
      page: 2,
      limit: 10,
      total: 0,
      totalPages: 0,
    });
  });
});

describe('logger', () => {
  it('is silent during tests', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    logger.info('hello');
    logger.warn('careful');
    logger.error('boom', new Error('failed'));

    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('logs messages and error details outside production, without stack in production', () => {
    const originalEnv = process.env.NODE_ENV;
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      process.env.NODE_ENV = 'development';
      logger.info('server started');
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(String(logSpy.mock.calls[0][0])).toContain('server started');

      logger.error('request failed', new Error('db down'));
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const loggedError = JSON.parse(errorSpy.mock.calls[0][1]);
      expect(loggedError.name).toBe('Error');
      expect(loggedError.message).toBe('db down');

      process.env.NODE_ENV = 'production';
      logger.error('request failed', new Error('db down'));
      const prodLogged = JSON.parse(errorSpy.mock.calls[1][1]);
      expect(prodLogged).not.toHaveProperty('stack');
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });
});
