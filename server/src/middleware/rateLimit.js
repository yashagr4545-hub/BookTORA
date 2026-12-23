import { rateLimit } from 'express-rate-limit';

/**
 * Create a rate limiter that returns the standard error envelope on 429.
 * Route-specific limiters (auth, bookings, payments) are added in later phases.
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  limit = 300,
  message = 'Too many requests. Please try again later.',
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({ success: false, message });
    },
  });
}

/** Global API limit from docs/API_SPECIFICATION.md §1.6: 300 requests / 15 min / IP. */
export const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  message: 'Too many requests. Please try again later.',
});

/**
 * Per-user limiter. Must run after authenticate() so req.user is set; the key
 * is the user id, so users behind the same IP do not share a quota.
 */
export function createUserRateLimiter({
  windowMs = 10 * 60 * 1000,
  limit = 20,
  message = 'Too many requests. Please try again later.',
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => (req.user ? `user:${req.user._id}` : 'anonymous'),
    handler: (req, res) => {
      res.status(429).json({ success: false, message });
    },
  });
}

/** 20 requests / 10 min / user for creating booking holds. */
export const bookingLimiter = createUserRateLimiter({
  limit: 20,
  message: 'Too many booking attempts. Please try again later.',
});

/** 20 requests / 10 min / user for creating payment intents. */
export const paymentIntentLimiter = createUserRateLimiter({
  limit: 20,
  message: 'Too many payment attempts. Please try again later.',
});

/** 60 requests / 10 min / user for coupon previews. */
export const couponValidateLimiter = createUserRateLimiter({
  limit: 60,
  message: 'Too many coupon checks. Please try again later.',
});

export default createRateLimiter;
