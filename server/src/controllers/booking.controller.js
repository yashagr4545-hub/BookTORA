import * as bookingService from '../services/booking.service.js';
import { ApiError } from '../utils/ApiError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';
import { USER_ROLES } from '../config/constants.js';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function readIdempotencyKey(req) {
  const raw = req.get('Idempotency-Key');
  if (raw === undefined) return undefined;
  const key = String(raw).trim();
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new ApiError(400, 'Validation failed', [
      {
        field: 'Idempotency-Key',
        message: 'Idempotency-Key must be 8-64 characters: letters, numbers, - or _',
      },
    ]);
  }
  return key;
}

/**
 * POST /api/bookings
 */
export const createBooking = catchAsync(async (req, res) => {
  const idempotencyKey = readIdempotencyKey(req);
  const { booking, created } = await bookingService.createBooking({
    user: req.user,
    body: req.body,
    idempotencyKey,
  });

  return sendResponse(res, {
    statusCode: created ? 201 : 200,
    message: created
      ? 'Tickets reserved. Complete payment before the hold expires.'
      : 'Existing reservation returned',
    data: { booking: bookingService.serializeBookingDetail(booking) },
  });
});

/**
 * GET /api/bookings/me
 */
export const listMyBookings = catchAsync(async (req, res) => {
  const { bookings, meta } = await bookingService.listMyBookings({
    user: req.user,
    query: req.query,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Bookings fetched',
    data: bookings,
    meta,
  });
});

/**
 * GET /api/bookings/:bookingRef
 */
export const getBookingDetail = catchAsync(async (req, res) => {
  const { booking } = await bookingService.getBookingDetail({
    user: req.user,
    bookingRef: req.params.bookingRef,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Booking fetched',
    data: { booking },
  });
});

/**
 * POST /api/bookings/:bookingRef/cancel
 */
export const cancelBooking = catchAsync(async (req, res) => {
  const { booking, refundRequired } = await bookingService.cancelBooking({
    user: req.user,
    bookingRef: req.params.bookingRef,
  });

  const payment = await bookingService.getPaymentForBooking(booking);
  const viewer =
    req.user.role === USER_ROLES.ADMIN && String(booking.userId) !== String(req.user._id)
      ? 'admin'
      : 'owner';

  return sendResponse(res, {
    statusCode: 200,
    message: refundRequired
      ? 'Booking cancelled. A refund is required and will be processed.'
      : 'Booking cancelled',
    data: {
      booking: bookingService.serializeBookingDetail(booking, { viewer, payment }),
      refundRequired,
    },
  });
});

/**
 * GET /api/bookings/:bookingRef/tickets
 */
export const getBookingTickets = catchAsync(async (req, res) => {
  const data = await bookingService.getBookingTickets({
    user: req.user,
    bookingRef: req.params.bookingRef,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Tickets fetched',
    data,
  });
});
