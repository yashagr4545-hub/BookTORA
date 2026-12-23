import api, { apiGet } from './api';
import type { ApiEnvelope, PaginationMeta } from '@/types/api';
import type { NotificationItem } from '@/types/dashboard';

export async function listNotifications(
  params: { unreadOnly?: boolean; page?: number; limit?: number } = {}
): Promise<{ notifications: NotificationItem[]; meta: PaginationMeta }> {
  const envelope = await apiGet<NotificationItem[]>('/notifications/me', {
    ...(params.unreadOnly ? { unreadOnly: 'true' } : {}),
    page: params.page,
    limit: params.limit,
  });
  const notifications = Array.isArray(envelope.data) ? envelope.data : [];
  return {
    notifications,
    meta:
      envelope.meta ?? {
        page: params.page ?? 1,
        limit: params.limit ?? 12,
        total: notifications.length,
        totalPages: notifications.length > 0 ? 1 : 0,
      },
  };
}

export async function getUnreadCount(): Promise<number> {
  const envelope = await apiGet<{ count: number }>('/notifications/me/unread-count');
  return envelope.data.count;
}

export async function markAllNotificationsRead(): Promise<number> {
  const response = await api.patch<ApiEnvelope<{ modifiedCount: number }>>(
    '/notifications/me/read-all'
  );
  return response.data.data.modifiedCount;
}

export async function markNotificationRead(id: string): Promise<NotificationItem> {
  const response = await api.patch<ApiEnvelope<{ notification: NotificationItem }>>(
    `/notifications/${encodeURIComponent(id)}/read`
  );
  return response.data.data.notification;
}

export async function deleteNotification(id: string): Promise<void> {
  await api.delete(`/notifications/${encodeURIComponent(id)}`);
}
