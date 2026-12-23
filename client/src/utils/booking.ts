import type { BookingStatus } from '@/types/booking';

export type BookingTone = 'violet' | 'navy' | 'neutral' | 'success' | 'warning' | 'danger';

const STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  CONFIRMED: 'Confirmed',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  REFUNDED: 'Refunded',
};

const STATUS_TONES: Record<BookingStatus, BookingTone> = {
  PENDING_PAYMENT: 'warning',
  CONFIRMED: 'success',
  CANCELLED: 'neutral',
  EXPIRED: 'danger',
  REFUNDED: 'navy',
};

export function bookingStatusLabel(status: string): string {
  return STATUS_LABELS[status as BookingStatus] ?? status;
}

export function bookingStatusTone(status: string): BookingTone {
  return STATUS_TONES[status as BookingStatus] ?? 'neutral';
}

/** Idempotency key for POST /api/bookings. Never stored in browser storage. */
export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
