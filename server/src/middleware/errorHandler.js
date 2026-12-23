import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

function formatZodIssues(issues, fallbackField = 'body') {
  return issues.map((issue) => ({
    field: issue.path && issue.path.length > 0 ? issue.path.join('.') : fallbackField,
    message: issue.message,
  }));
}

/**
 * Convert any thrown value into a safe public error shape.
 * Stack traces and internal messages never leave the server in production.
 */
function normalizeError(err) {
  if (err instanceof ApiError) {
    return { statusCode: err.statusCode, message: err.message, errors: err.errors };
  }

  if (err instanceof ZodError) {
    return { statusCode: 400, message: 'Validation failed', errors: formatZodIssues(err.issues) };
  }

  if (err && err.name === 'ValidationError' && err.errors) {
    const errors = Object.values(err.errors).map((item) => ({
      field: item.path || 'body',
      message: item.message,
    }));
    return { statusCode: 400, message: 'Validation failed', errors };
  }

  if (err && err.name === 'CastError') {
    const field = err.path || 'identifier';
    return {
      statusCode: 400,
      message: `Invalid value for ${field}`,
      errors: [{ field, message: 'Invalid identifier format' }],
    };
  }

  if (err && err.code === 11000) {
    const fields = Object.keys(err.keyValue || {});
    return {
      statusCode: 409,
      message: fields.length > 0 ? `Duplicate value for ${fields.join(', ')}` : 'Duplicate value',
      errors: fields.map((field) => ({ field, message: `${field} already exists` })),
    };
  }

  if (err && ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(err.name)) {
    return { statusCode: 401, message: 'Invalid or expired token' };
  }

  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    return { statusCode: 413, message: 'Request body is too large' };
  }

  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
    return { statusCode: 400, message: 'Invalid JSON body' };
  }

  return { statusCode: 500, message: 'Internal server error' };
}

/**
 * Central error handler. Must be the last middleware in the stack.
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const { statusCode, message, errors } = normalizeError(err);

  if (statusCode >= 500) {
    const reason = err instanceof Error ? err.message : 'Unknown error';
    logger.error(`Unhandled error on ${req.method} ${req.originalUrl}: ${reason}`, err);
  } else {
    logger.debug(`${req.method} ${req.originalUrl} -> ${statusCode} ${message}`);
  }

  const body = { success: false, message };
  if (errors && errors.length > 0) body.errors = errors;

  // Stack traces are only returned in local development, never in production or tests.
  if (statusCode >= 500 && env.NODE_ENV === 'development' && err instanceof Error && err.stack) {
    body.stack = err.stack;
  }

  return res.status(statusCode).json(body);
}

export default errorHandler;
