/**
 * Operational error that carries an HTTP status code and the public error shape.
 * Throw this from services and middleware; the central error handler formats it.
 */
export class ApiError extends Error {
  constructor(statusCode, message, errors = undefined) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.isOperational = true;
    if (errors !== undefined) this.errors = errors;
    Error.captureStackTrace?.(this, ApiError);
  }

  static badRequest(message = 'Bad request', errors) {
    return new ApiError(400, message, errors);
  }

  static unauthorized(message = 'Authentication required', errors) {
    return new ApiError(401, message, errors);
  }

  static forbidden(message = 'You are not allowed to do this', errors) {
    return new ApiError(403, message, errors);
  }

  static notFound(message = 'Resource not found', errors) {
    return new ApiError(404, message, errors);
  }

  static conflict(message = 'Request conflicts with current state', errors) {
    return new ApiError(409, message, errors);
  }

  static tooManyRequests(message = 'Too many requests', errors) {
    return new ApiError(429, message, errors);
  }
}

export default ApiError;
