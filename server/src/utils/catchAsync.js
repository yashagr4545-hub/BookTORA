/**
 * Wrap an async route handler so a rejected promise goes to Express `next`.
 * Express 5 already forwards rejected promises; this helper keeps the intent explicit.
 */
export function catchAsync(handler) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export default catchAsync;
