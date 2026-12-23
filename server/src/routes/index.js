import { Router } from 'express';
import healthRoutes from './health.routes.js';
import { createAuthRouter } from './auth.routes.js';
import userRoutes from './user.routes.js';
import eventRoutes from './event.routes.js';
import { createBookingRouter } from './booking.routes.js';
import { createPaymentRouter } from './payment.routes.js';
import { createCouponRouter } from './coupon.routes.js';
import notificationRoutes from './notification.routes.js';
import ticketRoutes from './ticket.routes.js';
import adminRoutes from './admin.routes.js';

/**
 * Build the API router mounted at /api.
 * The Stripe webhook (raw body) is mounted separately in app.js before the
 * JSON parser; all other routes here use parsed JSON.
 */
export function createApiRouter({ authLimiters } = {}) {
  const apiRouter = Router();

  apiRouter.use('/health', healthRoutes);
  apiRouter.use('/auth', createAuthRouter(authLimiters));
  apiRouter.use('/users', userRoutes);
  apiRouter.use('/events', eventRoutes);
  apiRouter.use('/bookings', createBookingRouter());
  apiRouter.use('/payments', createPaymentRouter());
  apiRouter.use('/tickets', ticketRoutes);
  apiRouter.use('/coupons', createCouponRouter());
  apiRouter.use('/notifications', notificationRoutes);
  apiRouter.use('/admin', adminRoutes);

  return apiRouter;
}

export default createApiRouter();
