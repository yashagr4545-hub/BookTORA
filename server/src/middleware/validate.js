import { ApiError } from '../utils/ApiError.js';

const TARGETS = ['params', 'query', 'body'];

/**
 * Zod validation middleware.
 *
 * Usage: router.post('/', validate({ body: createSchema, query: listSchema }), controller)
 *
 * - Parses and replaces req.body, req.query and req.params with typed data.
 * - Strips unknown keys (prevents mass assignment of fields like role or price).
 * - Returns 400 with { success: false, message: 'Validation failed', errors: [{ field, message }] }.
 */
export function validate(schemas) {
  if (!schemas || typeof schemas !== 'object') {
    throw new TypeError('validate() requires an object with Zod schemas for body, query or params');
  }

  return function validateRequest(req, res, next) {
    for (const target of TARGETS) {
      const schema = schemas[target];
      if (!schema) continue;

      const result = schema.safeParse(req[target] ?? {});
      if (!result.success) {
        const errors = result.error.issues.map((issue) => ({
          field: issue.path.length > 0 ? issue.path.join('.') : target,
          message: issue.message,
        }));
        return next(new ApiError(400, 'Validation failed', errors));
      }

      if (target === 'query') {
        // Express 5 defines req.query as a getter without a setter.
        Object.defineProperty(req, 'query', {
          value: result.data,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } else {
        req[target] = result.data;
      }
    }
    return next();
  };
}

export default validate;
