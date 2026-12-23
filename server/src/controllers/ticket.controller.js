import * as bookingService from '../services/booking.service.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';

/**
 * GET /api/tickets/verify/:ticketCode
 * Public verification used by the QR reference on every ticket.
 * Unknown or unconfirmed ticket codes return 200 with { valid: false }.
 */
export const verifyTicket = catchAsync(async (req, res) => {
  const data = await bookingService.verifyTicketByCode({
    ticketCode: req.params.ticketCode,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: data.valid ? 'Ticket is valid' : 'Ticket could not be verified',
    data,
  });
});
