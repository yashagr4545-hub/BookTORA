import api, { apiGet } from './api';
import type { ApiEnvelope, PaginationMeta } from '@/types/api';
import type {
  AdminActivity,
  AdminBookingDetail,
  AdminBookingListItem,
  AdminEventDetail,
  AdminEventStats,
  AdminEventSummary,
  AdminOrganizer,
  AdminOrganizerDetail,
  AdminPayment,
  AdminStatsResult,
  AdminUser,
  AdminUserDetail,
} from '@/types/admin';

function fallbackMeta(page = 1, limit = 20, count = 0): PaginationMeta {
  return { page, limit, total: count, totalPages: count > 0 ? 1 : 0 };
}

function compactParams(params: Record<string, string | number | boolean | undefined>) {
  const result: Record<string, string | number | boolean | undefined> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') result[key] = value;
  }
  return result;
}

/* Dashboard */

export async function getAdminStats(): Promise<AdminStatsResult> {
  const envelope = await apiGet<AdminStatsResult>('/admin/stats');
  return envelope.data;
}

export interface RevenueAnalytics {
  groupBy: string;
  from: string;
  to: string;
  currency: string;
  buckets: { period: string; volume: number; refunds: number; revenue: number }[];
  totals: { volume: number; refunds: number; revenue: number };
}

export async function getRevenueAnalytics(params: {
  from?: string;
  to?: string;
  groupBy?: 'day' | 'week' | 'month';
} = {}): Promise<RevenueAnalytics> {
  const envelope = await apiGet<RevenueAnalytics>(
    '/admin/analytics/revenue',
    compactParams({ from: params.from, to: params.to, groupBy: params.groupBy })
  );
  return envelope.data;
}

/* Users */

export interface AdminUserListParams {
  q?: string;
  role?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
}

export async function listAdminUsers(
  params: AdminUserListParams = {}
): Promise<{ users: AdminUser[]; meta: PaginationMeta }> {
  const envelope = await apiGet<AdminUser[]>(
    '/admin/users',
    compactParams({
      q: params.q,
      role: params.role,
      isActive: params.isActive,
      page: params.page,
      limit: params.limit ?? 20,
    })
  );
  const users = Array.isArray(envelope.data) ? envelope.data : [];
  return { users, meta: envelope.meta ?? fallbackMeta(params.page ?? 1, 20, users.length) };
}

export async function getAdminUser(userId: string): Promise<AdminUserDetail> {
  const envelope = await apiGet<AdminUserDetail>(`/admin/users/${encodeURIComponent(userId)}`);
  return envelope.data;
}

export async function updateAdminUser(
  userId: string,
  input: { role?: 'USER' | 'ADMIN'; isActive?: boolean }
): Promise<AdminUser> {
  const response = await api.patch<ApiEnvelope<{ user: AdminUser }>>(
    `/admin/users/${encodeURIComponent(userId)}`,
    input
  );
  return response.data.data.user;
}

/* Organizers */

export interface AdminOrganizerListParams {
  q?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export async function listAdminOrganizers(
  params: AdminOrganizerListParams = {}
): Promise<{ organizers: AdminOrganizer[]; meta: PaginationMeta }> {
  const envelope = await apiGet<AdminOrganizer[]>(
    '/admin/organizers',
    compactParams({
      q: params.q,
      status: params.status,
      page: params.page,
      limit: params.limit ?? 20,
    })
  );
  const organizers = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    organizers,
    meta: envelope.meta ?? fallbackMeta(params.page ?? 1, 20, organizers.length),
  };
}

export async function getAdminOrganizer(organizerId: string): Promise<AdminOrganizerDetail> {
  const envelope = await apiGet<AdminOrganizerDetail>(
    `/admin/organizers/${encodeURIComponent(organizerId)}`
  );
  return envelope.data;
}

async function organizerAction(
  organizerId: string,
  action: 'approve' | 'reject' | 'suspend' | 'restore',
  body?: { reason?: string }
): Promise<AdminOrganizer> {
  const response = await api.post<ApiEnvelope<{ organizer: AdminOrganizer }>>(
    `/admin/organizers/${encodeURIComponent(organizerId)}/${action}`,
    body ?? {}
  );
  return response.data.data.organizer;
}

export function approveOrganizer(organizerId: string): Promise<AdminOrganizer> {
  return organizerAction(organizerId, 'approve');
}

export function rejectOrganizer(organizerId: string, reason: string): Promise<AdminOrganizer> {
  return organizerAction(organizerId, 'reject', { reason });
}

export function suspendOrganizer(organizerId: string, reason: string): Promise<AdminOrganizer> {
  return organizerAction(organizerId, 'suspend', { reason });
}

export function restoreOrganizer(organizerId: string): Promise<AdminOrganizer> {
  return organizerAction(organizerId, 'restore');
}

/* Events */

export interface AdminEventListParams {
  q?: string;
  status?: string;
  category?: string;
  organizerId?: string;
  page?: number;
  limit?: number;
}

export async function listAdminEvents(
  params: AdminEventListParams = {}
): Promise<{ events: AdminEventSummary[]; meta: PaginationMeta }> {
  const envelope = await apiGet<AdminEventSummary[]>(
    '/admin/events',
    compactParams({
      q: params.q,
      status: params.status,
      category: params.category,
      organizerId: params.organizerId,
      page: params.page,
      limit: params.limit ?? 20,
    })
  );
  const events = Array.isArray(envelope.data) ? envelope.data : [];
  return { events, meta: envelope.meta ?? fallbackMeta(params.page ?? 1, 20, events.length) };
}

export async function getAdminEvent(
  eventId: string
): Promise<{ event: AdminEventDetail; stats: AdminEventStats }> {
  const envelope = await apiGet<{ event: AdminEventDetail; stats: AdminEventStats }>(
    `/admin/events/${encodeURIComponent(eventId)}`
  );
  return envelope.data;
}

async function eventAction(
  eventId: string,
  action: 'approve' | 'reject' | 'unpublish',
  body?: { reason?: string }
): Promise<AdminEventDetail> {
  const response = await api.post<ApiEnvelope<{ event: AdminEventDetail }>>(
    `/admin/events/${encodeURIComponent(eventId)}/${action}`,
    body ?? {}
  );
  return response.data.data.event;
}

export function approveEvent(eventId: string): Promise<AdminEventDetail> {
  return eventAction(eventId, 'approve');
}

export function rejectEvent(eventId: string, reason: string): Promise<AdminEventDetail> {
  return eventAction(eventId, 'reject', { reason });
}

export function unpublishEvent(eventId: string, reason?: string): Promise<AdminEventDetail> {
  return eventAction(eventId, 'unpublish', reason ? { reason } : {});
}

export async function featureEvent(
  eventId: string,
  isFeatured: boolean
): Promise<AdminEventDetail> {
  const response = await api.patch<ApiEnvelope<{ event: AdminEventDetail }>>(
    `/admin/events/${encodeURIComponent(eventId)}/feature`,
    { isFeatured }
  );
  return response.data.data.event;
}

export async function deleteAdminEvent(eventId: string): Promise<void> {
  await api.delete(`/admin/events/${encodeURIComponent(eventId)}`);
}

/* Bookings */

export interface AdminBookingListParams {
  q?: string;
  status?: string;
  paymentStatus?: string;
  eventId?: string;
  userId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export async function listAdminBookings(
  params: AdminBookingListParams = {}
): Promise<{ bookings: AdminBookingListItem[]; meta: PaginationMeta }> {
  const envelope = await apiGet<AdminBookingListItem[]>(
    '/admin/bookings',
    compactParams({
      q: params.q,
      status: params.status,
      paymentStatus: params.paymentStatus,
      eventId: params.eventId,
      userId: params.userId,
      from: params.from,
      to: params.to,
      page: params.page,
      limit: params.limit ?? 20,
    })
  );
  const bookings = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    bookings,
    meta: envelope.meta ?? fallbackMeta(params.page ?? 1, 20, bookings.length),
  };
}

export async function getAdminBooking(bookingRef: string): Promise<AdminBookingDetail> {
  const envelope = await apiGet<{ booking: AdminBookingDetail }>(
    `/admin/bookings/${encodeURIComponent(bookingRef)}`
  );
  return envelope.data.booking;
}

/* Payments */

export interface AdminPaymentListParams {
  q?: string;
  status?: string;
  refundRequired?: boolean;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export async function listAdminPayments(
  params: AdminPaymentListParams = {}
): Promise<{ payments: AdminPayment[]; meta: PaginationMeta }> {
  const envelope = await apiGet<AdminPayment[]>(
    '/admin/payments',
    compactParams({
      q: params.q,
      status: params.status,
      refundRequired: params.refundRequired,
      from: params.from,
      to: params.to,
      page: params.page,
      limit: params.limit ?? 20,
    })
  );
  const payments = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    payments,
    meta: envelope.meta ?? fallbackMeta(params.page ?? 1, 20, payments.length),
  };
}

/* Activity */

export interface AdminActivityListParams {
  action?: string;
  targetType?: string;
  page?: number;
  limit?: number;
}

export async function listAdminActivity(
  params: AdminActivityListParams = {}
): Promise<{ activity: AdminActivity[]; meta: PaginationMeta }> {
  const envelope = await apiGet<AdminActivity[]>(
    '/admin/activity',
    compactParams({
      action: params.action,
      targetType: params.targetType,
      page: params.page,
      limit: params.limit ?? 20,
    })
  );
  const activity = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    activity,
    meta: envelope.meta ?? fallbackMeta(params.page ?? 1, 20, activity.length),
  };
}
