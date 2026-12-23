import api, { apiGet } from './api';
import type { ApiEnvelope, PaginationMeta } from '@/types/api';
import type {
  Booking,
  BookingSummary,
  BookingTicketList,
} from '@/types/booking';

export interface CreateBookingInput {
  eventId: string;
  items: { ticketTypeId: string; quantity: number }[];
  couponCode?: string;
  attendees?: { name?: string; email?: string }[];
}

function defaultMeta(page: number, limit: number, total: number): PaginationMeta {
  return { page, limit, total, totalPages: total > 0 ? Math.ceil(total / limit) : 0 };
}

/**
 * Booking API service (docs/API_SPECIFICATION.md §2.4).
 * All prices, totals, discounts and ticket availability are computed by the
 * server; the client only sends event/tier/quantity/attendee choices.
 */
export async function createBooking(
  input: CreateBookingInput,
  idempotencyKey: string
): Promise<Booking> {
  const response = await api.post<ApiEnvelope<{ booking: Booking }>>('/bookings', input, {
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return response.data.data.booking;
}

export interface ListBookingsParams {
  status?: string;
  filter?: 'all' | 'upcoming' | 'completed' | 'cancelled' | 'pending';
  q?: string;
  page?: number;
  limit?: number;
}

export async function listMyBookings(
  params: ListBookingsParams = {}
): Promise<{ bookings: BookingSummary[]; meta: PaginationMeta }> {
  const envelope = await apiGet<BookingSummary[]>('/bookings/me', {
    status: params.status,
    filter: params.filter,
    q: params.q,
    page: params.page,
    limit: params.limit,
  });
  const bookings = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    bookings,
    meta:
      envelope.meta ??
      defaultMeta(params.page ?? 1, params.limit ?? 12, bookings.length),
  };
}

export async function getBookingDetail(bookingRef: string): Promise<Booking> {
  const envelope = await apiGet<{ booking: Booking }>(
    `/bookings/${encodeURIComponent(bookingRef)}`
  );
  return envelope.data.booking;
}

export async function cancelBooking(
  bookingRef: string
): Promise<{ booking: Booking; refundRequired: boolean }> {
  const response = await api.post<ApiEnvelope<{ booking: Booking; refundRequired: boolean }>>(
    `/bookings/${encodeURIComponent(bookingRef)}/cancel`
  );
  return response.data.data;
}

export async function getBookingTickets(bookingRef: string): Promise<BookingTicketList> {
  const envelope = await apiGet<BookingTicketList>(
    `/bookings/${encodeURIComponent(bookingRef)}/tickets`
  );
  return envelope.data;
}
