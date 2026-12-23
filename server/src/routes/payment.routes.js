import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { paymentIntentLimiter } from '../middleware/rateLimit.js';
import { USER_ROLES } from '../config/constants.js';
import {
  createIntentSchema,
  demoPaymentSchema,
  listPaymentsQuerySchema,
  paymentIdParamSchema,
  refundBodySchema,
} from '../validators/payment.validator.js';
import {
  confirmDemoPayment,
  createPaymentIntent,
  getPayment,
  getPaymentConfig,
  listMyPayments,
  refundPayment,
} from '../controllers/payment.controller.js';

/**
 * JSON-body payment routes. The raw-body webhook route is mounted separately
 * in app.js before the global JSON parser.
 */
export function createPaymentRouter({ limiter = paymentIntentLimiter } = {}) {
  const router = Router();

  // Payment mode discovery for checkout (Stripe or development demo mode).
  router.get('/config', getPaymentConfig);

  // API_SPECIFICATION.md §1.6: 20 requests / 10 min / user.
  router.post('/intents', authenticate, limiter, validate({ body: createIntentSchema }), createPaymentIntent);
  // Development-only simulated payment. The service rejects production requests.
  router.post(
    '/demo',
    authenticate,
    limiter,
    validate({ body: demoPaymentSchema }),
    confirmDemoPayment
  );
  router.get('/me', authenticate, validate({ query: listPaymentsQuerySchema }), listMyPayments);
  router.get('/:id', authenticate, validate({ params: paymentIdParamSchema }), getPayment);
  router.post(
    '/:id/refund',
    authenticate,
    authorize(USER_ROLES.ADMIN),
    validate({ params: paymentIdParamSchema, body: refundBodySchema }),
    refundPayment
  );

  return router;
}

export default createPaymentRouter();
