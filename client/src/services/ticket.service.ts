import { apiGet } from './api';

export interface TicketVerificationResult {
  valid: boolean;
  ticketCode?: string | null;
  status?: string;
  bookingRef?: string;
  attendeeName?: string | null;
  checkedInAt?: string | null;
  confirmedAt?: string | null;
  ticketCount?: number;
  items?: { name: string; quantity: number; unitPrice: number; subtotal: number }[];
  event?: {
    title: string;
    slug: string;
    coverImageUrl?: string | null;
    startDate: string;
    endDate: string;
    timezone: string;
    venue?: { name?: string; city?: string; addressLine?: string | null; state?: string | null; country?: string | null } | null;
  };
  isDemoPayment?: boolean;
  payment?: { status: string; provider?: string | null; isDemo?: boolean; paymentMethod?: string | null; amount?: number; currency?: string; paidAt?: string | null } | null;
}

export async function verifyTicket(ticketCode: string): Promise<TicketVerificationResult> {
  const envelope = await apiGet<TicketVerificationResult>(
    `/tickets/verify/${encodeURIComponent(ticketCode)}`
  );
  return envelope.data;
}
