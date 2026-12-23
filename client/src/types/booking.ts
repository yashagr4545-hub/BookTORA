export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED';

export interface BookingEventSnapshot {
  title: string;
  slug: string;
  coverImageUrl?: string | null;
  startDate: string;
  endDate: string;
  venue?: { name?: string; city?: string } | null;
  timezone: string;
}

export interface BookingItem {
  ticketTypeId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface BookingAttendee {
  name?: string;
  email?: string;
  ticketCode?: string;
}

export interface BookingPaymentSummary {
  _id: string;
  status: string;
  amount: number;
  currency: string;
  paymentMethod?: string | null;
  paidAt?: string | null;
  failureReason?: string | null;
  refundRequired?: boolean;
}

export interface Booking {
  _id: string;
  bookingRef: string;
  status: BookingStatus;
  event: BookingEventSnapshot;
  items: BookingItem[];
  attendees: BookingAttendee[];
  subtotalAmount: number;
  discountAmount: number;
  platformFeeAmount: number;
  totalAmount: number;
  currency: string;
  couponCode?: string | null;
  expiresAt?: string | null;
  confirmedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  createdAt: string;
  updatedAt?: string;
  payment?: BookingPaymentSummary | null;
}

export interface BookingSummary {
  _id: string;
  bookingRef: string;
  status: BookingStatus;
  event: BookingEventSnapshot;
  ticketCount: number;
  totalAmount: number;
  currency: string;
  expiresAt?: string | null;
  confirmedAt?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
}

export interface BookingTicket {
  name?: string | null;
  email?: string | null;
  ticketCode: string;
}

export interface BookingTicketList {
  bookingId: string;
  bookingRef: string;
  status: string;
  confirmedAt?: string | null;
  event: BookingEventSnapshot & {
    venue?: { name?: string; city?: string; addressLine?: string | null; state?: string | null; country?: string | null } | null;
  };
  tickets: BookingTicket[];
  items?: BookingItem[];
  ticketCount?: number;
  totalAmount?: number;
  currency?: string;
  isDemoPayment?: boolean;
  payment?: BookingPaymentSummary | null;
}
