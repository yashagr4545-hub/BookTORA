import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { couponValidateLimiter } from '../middleware/rateLimit.js';
import { validateCouponSchema } from '../validators/coupon.validator.js';
import { validateCoupon } from '../controllers/coupon.controller.js';

export function createCouponRouter({ limiter = couponValidateLimiter } = {}) {
  const router = Router();

  // API_SPECIFICATION.md §1.6: 60 requests / 10 min / user.
  router.post('/validate', authenticate, limiter, validate({ body: validateCouponSchema }), validateCoupon);

  return router;
}

export default createCouponRouter();
