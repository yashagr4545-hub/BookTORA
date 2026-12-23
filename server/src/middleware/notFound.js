import { ApiError } from '../utils/ApiError.js';

/**
 * 404 handler for unmatched routes. Registered after all routes.
 */
export function notFoundHandler(req, res, next) {
  const pathOnly = req.originalUrl.split('?')[0];
  return next(new ApiError(404, `Route not found: ${req.method} ${pathOnly}`));
}

export default notFoundHandler;
