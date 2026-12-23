import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { registerSchema, loginSchema } from '../validators/auth.validator.js';
import { register, login, refresh, logout, me } from '../controllers/auth.controller.js';

// API_SPECIFICATION.md §1.6: 10 requests / 15 min / IP for register and login.
const defaultSensitiveLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many authentication attempts. Please try again later.',
});

// API_SPECIFICATION.md §1.6: 60 requests / 15 min / IP for refresh.
const defaultRefreshLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: 'Too many token refresh requests. Please try again later.',
});

/**
 * Build the auth router. Limiters can be replaced (tests use separate
 * instances), but production wiring uses the defaults above.
 */
export function createAuthRouter({
  sensitiveLimiter = defaultSensitiveLimiter,
  refreshLimiter = defaultRefreshLimiter,
} = {}) {
  const router = Router();

  router.post('/register', sensitiveLimiter, validate({ body: registerSchema }), register);
  router.post('/login', sensitiveLimiter, validate({ body: loginSchema }), login);
  router.post('/refresh', refreshLimiter, refresh);
  router.post('/logout', logout);
  router.get('/me', authenticate, me);

  return router;
}

export default createAuthRouter();
