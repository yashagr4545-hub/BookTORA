import { Notification } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { buildMeta } from '../utils/pagination.js';
import { logger } from '../utils/logger.js';

/**
 * Create an in-app notification. Never throws: notification failures are
 * logged and must not roll back a booking or payment operation
 * (DATABASE_SCHEMA.md §3.7).
 */
export async function notify({ userId, type, title, message, link, metadata }) {
  try {
    const doc = { userId, type, title, message };
    if (link) doc.link = link;
    if (metadata !== undefined) doc.metadata = metadata;
    return await Notification.create(doc);
  } catch (error) {
    logger.warn('Notification could not be created', error);
    return null;
  }
}

export function serializeNotification(notification) {
  return {
    _id: String(notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    link: notification.link ?? null,
    isRead: Boolean(notification.isRead),
    readAt: notification.readAt ?? null,
    createdAt: notification.createdAt,
  };
}

/**
 * GET /api/notifications/me
 * Own notifications only, newest first, optional unread filter and pagination.
 */
export async function listMyNotifications({ user, query }) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 12;
  const filter = { userId: user._id };
  if (query.unreadOnly) filter.isRead = false;

  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Notification.countDocuments(filter),
  ]);

  return {
    notifications: notifications.map(serializeNotification),
    meta: buildMeta({ page, limit, total }),
  };
}

export async function getUnreadCount({ user }) {
  const count = await Notification.countDocuments({ userId: user._id, isRead: false });
  return { count };
}

/** PATCH /api/notifications/me/read-all */
export async function markAllNotificationsRead({ user }) {
  const now = new Date();
  const result = await Notification.updateMany(
    { userId: user._id, isRead: false },
    { $set: { isRead: true, readAt: now } }
  );
  return { modifiedCount: result.modifiedCount ?? 0 };
}

/**
 * PATCH /api/notifications/:id/read
 * Ownership is part of the query; another user's id gives 404.
 */
export async function markNotificationRead({ user, notificationId }) {
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, userId: user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (!notification) {
    const exists = await Notification.exists({ _id: notificationId, userId: user._id });
    if (!exists) throw ApiError.notFound('Notification not found');
  }

  const finalDoc =
    notification || (await Notification.findOne({ _id: notificationId, userId: user._id }));
  return { notification: serializeNotification(finalDoc) };
}

/** DELETE /api/notifications/:id — own notifications only. */
export async function deleteNotification({ user, notificationId }) {
  const deleted = await Notification.findOneAndDelete({
    _id: notificationId,
    userId: user._id,
  });
  if (!deleted) throw ApiError.notFound('Notification not found');
}

export default notify;
