import type { BookingSummary } from './booking';

export interface AdminUser {
  _id: string;
  name: string;
  email: string;
  role: string;
  phone: string | null;
  avatarUrl: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserBrief {
  _id: string;
  name: string;
  email: string;
  role?: string;
  isActive?: boolean;
}

export interface AdminActivity {
  _id: string;
  admin: { _id: string; name: string; email: string } | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminTrendPoint {
  date: string;
  value: number;
}

export interface AdminStats {
  totalUsers: number;
  totalOrganizers: number;
  pendingOrganizers: number;
  publishedEvents: number;
  pendingEvents: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  totalPaymentVolume: number;
  totalRefunds: number;
  netRevenue: number;
  completedPayments: number;
}

export interface AdminStatsResult {
  stats: AdminStats;
  charts: {
    userRegistrations: AdminTrendPoint[];
    bookings: AdminTrendPoint[];
    revenue: AdminTrendPoint[];
    eventCategories: { category: string; count: number }[];
    bookingStatuses: { status: string; count: number }[];
  };
  recentActivity: AdminActivity[];
  range: { from: string; to: string; days: number };
  currency: string;
}

export interface AdminOrganizer {
  _id: string;
  userId: string;
  organizationName: string;
  slug: string;
  bio: string | null;
  logoUrl: string | null;
  website: string | null;
  contactEmail: string;
  contactPhone: string;
  status: string;
  rejectionReason: string | null;
  commissionRate: number;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: AdminUserBrief | null;
  eventCount?: number;
}

export interface AdminEventOrganizer {
  _id: string;
  organizationName: string;
  slug: string;
  userId?: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  status?: string;
}

export interface AdminEventSummary {
  _id: string;
  title: string;
  slug: string;
  status: string;
  category: string;
  coverImageUrl: string;
  venue: {
    name: string;
    city: string;
    state?: string;
    country?: string;
  };
  startDate: string;
  endDate: string;
  timezone: string;
  organizer: AdminEventOrganizer | null;
  isFeatured: boolean;
  totalSold: number;
  capacity: number;
  minPrice: number;
  maxPrice: number;
  currency: string;
  bookingStats: {
    totalBookings: number;
    confirmedBookings: number;
    cancelledBookings: number;
    pendingBookings: number;
  } | null;
  publishedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface AdminEventTicketType {
  _id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  quantityTotal: number;
  quantitySold: number;
  available: number;
  maxPerBooking: number;
  salesStartAt: string;
  salesEndAt: string;
  isActive: boolean;
}

export interface AdminEventDetail extends AdminEventSummary {
  description: string;
  tags: string[];
  galleryImageUrls: string[];
  isOnline: boolean;
  onlineUrl: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  ratingAverage: number;
  ratingCount: number;
  ticketTypes: AdminEventTicketType[];
  updatedAt: string;
}

export interface AdminEventStats {
  bookingsByStatus: { status: string; count: number }[];
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  pendingBookings: number;
  ticketsSold: number;
  paymentVolume: number;
  refunds: number;
  netRevenue: number;
  currency: string;
}

export interface AdminUserDetail {
  user: AdminUser;
  organizer: AdminOrganizer | null;
  bookingCount: number;
  bookings: BookingSummary[];
}

export interface AdminOrganizerDetail {
  organizer: AdminOrganizer;
  events: AdminEventSummary[];
}

export interface AdminBookingPaymentSummary {
  _id: string;
  status: string;
  amount: number;
  currency: string;
  amountRefunded: number;
  refundRequired: boolean;
  refundInProgress: boolean;
  paymentMethod: string | null;
  paidAt: string | null;
}

export interface AdminBookingListItem extends BookingSummary {
  user: AdminUserBrief | null;
  payment: AdminBookingPaymentSummary | null;
}

export interface AdminPaymentRefund {
  providerRefundId: string | null;
  amount: number;
  reason: string | null;
  status: string;
  createdBy?: string | null;
  createdAt: string | null;
}

export interface AdminPayment {
  _id: string;
  bookingId: string;
  amount: number;
  currency: string;
  provider: string;
  status: string;
  providerPaymentIntentId: string | null;
  providerChargeId: string | null;
  paymentMethod: string | null;
  amountRefunded: number;
  refundRequired: boolean;
  failureReason: string | null;
  refundInProgress: boolean;
  refunds: AdminPaymentRefund[];
  paidAt: string | null;
  receiptUrl: string | null;
  createdAt: string;
  updatedAt?: string;
  booking?: {
    _id: string;
    bookingRef: string;
    status: string;
    eventTitle?: string | null;
    totalAmount?: number;
  } | null;
  user?: AdminUserBrief | null;
}

export interface AdminBookingDetail {
  _id: string;
  bookingRef: string;
  status: string;
  event: {
    title: string;
    slug: string;
    coverImageUrl: string | null;
    startDate: string;
    endDate: string;
    venue: { name?: string; city?: string } | null;
    timezone: string;
  };
  items: { ticketTypeId: string; name: string; unitPrice: number; quantity: number; subtotal: number }[];
  attendees: { name?: string; email?: string; ticketCode?: string }[];
  subtotalAmount: number;
  discountAmount: number;
  platformFeeAmount: number;
  totalAmount: number;
  currency: string;
  couponCode: string | null;
  expiresAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt?: string;
  payment: {
    _id: string;
    status: string;
    amount: number;
    currency: string;
    paymentMethod: string | null;
    paidAt: string | null;
    failureReason: string | null;
    refundRequired: boolean;
  } | null;
  userId?: string;
  user: AdminUser | null;
  organizer: {
    _id: string;
    organizationName: string;
    slug: string;
    contactEmail: string;
    contactPhone: string;
    status: string;
  } | null;
  payments: AdminPayment[];
}
