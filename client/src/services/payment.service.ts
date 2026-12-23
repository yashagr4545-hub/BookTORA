import api, { apiGet } from './api';
import { getBookingDetail } from './booking.service';
import type { ApiEnvelope, PaginationMeta } from '@/types/api';
import type { AdminPayment } from '@/types/admin';
import type { Booking } from '@/types/booking';

export interface CouponPreview {
  coupon: { code: string; discountType: string; discountValue: number };
  subtotalAmount: number;
  discountAmount: number;
  platformFeeAmount: number;
  totalAmount: number;
  currency: string;
}

export interface FreeBookingResult {
  free: true;
  booking: Booking;
}

export interface PaymentIntentResult {
  free?: false;
  paymentId: string;
  clientSecret: string;
  amount: number;
  currency: string;
}

export type DemoPaymentMethod =
  | 'UPI'
  | 'CREDIT_CARD'
  | 'DEBIT_CARD'
  | 'NET_BANKING';

export interface DemoPaymentPayload {
  method: DemoPaymentMethod;
  upiId?: string;
  bank?: string;
}

export interface DemoPaymentResult {
  demo: true;
  alreadyConfirmed: boolean;
  booking: Booking;
  payment: PaymentRecord;
}

export interface PaymentConfig {
  demoPaymentsEnabled: boolean;
  provider: string;
  stripeConfigured: boolean;
  demoMethods: DemoPaymentMethod[];
  currency: string;
}

export type CreateIntentResult = FreeBookingResult | PaymentIntentResult;

export interface PaymentRecord {
  _id: string;
  bookingId: string;
  amount: number;
  currency: string;
  provider: string;
  status: string;
  paymentMethod?: string | null;
  amountRefunded: number;
  refundRequired?: boolean;
  failureReason?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

/** Preview a coupon without reserving usage (POST /api/coupons/validate). */
export async function validateCoupon(input: {
  code: string;
  eventId: string;
  items: { ticketTypeId: string; quantity: number }[];
}): Promise<CouponPreview> {
  const response = await api.post<ApiEnvelope<CouponPreview>>('/coupons/validate', input);
  return response.data.data;
}

/** Discover whether this server allows Stripe or development demo payments. */
export async function getPaymentConfig(): Promise<PaymentConfig> {
  const envelope = await apiGet<PaymentConfig>('/payments/config');
  return envelope.data;
}

/** Confirm a booking with the development-only demo payment provider. */
export async function confirmDemoPayment(
  bookingId: string,
  amount: number,
  currency: string,
  payload: DemoPaymentPayload
): Promise<DemoPaymentResult> {
  const response = await api.post<ApiEnvelope<DemoPaymentResult>>('/payments/demo', {
    bookingId,
    amount,
    currency,
    method: payload.method,
    ...(payload.upiId ? { upiId: payload.upiId } : {}),
    ...(payload.bank ? { bank: payload.bank } : {}),
  });
  return response.data.data;
}

/** Create or reuse a Stripe PaymentIntent for a pending booking. */
export async function createPaymentIntent(bookingId: string): Promise<CreateIntentResult> {
  const response = await api.post<ApiEnvelope<CreateIntentResult>>('/payments/intents', {
    bookingId,
  });
  return response.data.data;
}

export async function listMyPayments(
  params: { status?: string; page?: number; limit?: number } = {}
): Promise<{ payments: PaymentRecord[]; meta: PaginationMeta }> {
  const envelope = await apiGet<PaymentRecord[]>('/payments/me', {
    status: params.status,
    page: params.page,
    limit: params.limit,
  });
  const payments = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    payments,
    meta:
      envelope.meta ?? {
        page: params.page ?? 1,
        limit: params.limit ?? 12,
        total: payments.length,
        totalPages: payments.length > 0 ? 1 : 0,
      },
  };
}

export async function getPayment(paymentId: string): Promise<PaymentRecord> {
  const envelope = await apiGet<{ payment: PaymentRecord }>(
    `/payments/${encodeURIComponent(paymentId)}`
  );
  return envelope.data.payment;
}

/**
 * Admin refund: calls the existing Phase 5 refund endpoint. The backend owns
 * Stripe confirmation, idempotency and concurrency; the client only displays
 * the returned state.
 */
export async function refundPayment(paymentId: string, reason?: string): Promise<AdminPayment> {
  const trimmed = reason?.trim();
  const response = await api.post<ApiEnvelope<{ payment: AdminPayment }>>(
    `/payments/${encodeURIComponent(paymentId)}/refund`,
    trimmed ? { reason: trimmed } : {}
  );
  return response.data.data.payment;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * After Stripe confirms on the client, poll the booking endpoint until the
 * backend status changes from PENDING_PAYMENT. The frontend never treats the
 * Stripe result alone as confirmation; only the backend booking status counts.
 */
export async function waitForBookingConfirmation(
  bookingRef: string,
  { attempts = 15, intervalMs = 2000 }: { attempts?: number; intervalMs?: number } = {}
): Promise<{ booking: Booking; settled: boolean }> {
  let latest: Booking | null = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    latest = await getBookingDetail(bookingRef);
    if (latest.status !== 'PENDING_PAYMENT') {
      return { booking: latest, settled: true };
    }
    if (attempt < attempts - 1) {
      await sleep(intervalMs);
    }
  }
  return { booking: latest as Booking, settled: false };
}
