import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bookingLimiter } from '../middleware/rateLimit.js';
import {
  bookingRefParamSchema,
  createBookingSchema,
  listBookingsQuerySchema,
} from '../validators/booking.validator.js';
import {
  cancelBooking,
  createBooking,
  getBookingDetail,
  getBookingTickets,
  listMyBookings,
} from '../controllers/booking.controller.js';

export function createBookingRouter({ limiter = bookingLimiter } = {}) {
  const router = Router();

  // API_SPECIFICATION.md §1.6: 20 requests / 10 min / user.
  router.post('/', authenticate, limiter, validate({ body: createBookingSchema }), createBooking);
  router.get('/me', authenticate, validate({ query: listBookingsQuerySchema }), listMyBookings);
  router.get(
    '/:bookingRef',
    authenticate,
    validate({ params: bookingRefParamSchema }),
    getBookingDetail
  );
  router.post(
    '/:bookingRef/cancel',
    authenticate,
    validate({ params: bookingRefParamSchema }),
    cancelBooking
  );
  router.get(
    '/:bookingRef/tickets',
    authenticate,
    validate({ params: bookingRefParamSchema }),
    getBookingTickets
  );

  return router;
}

export default createBookingRouter();
