import * as notificationService from '../services/notification.service.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';

/** GET /api/notifications/me */
export const listMyNotifications = catchAsync(async (req, res) => {
  const { notifications, meta } = await notificationService.listMyNotifications({
    user: req.user,
    query: req.query,
  });

  return sendResponse(res, {
    statusCode: 200,
    message: 'Notifications fetched',
    data: notifications,
    meta,
  });
});

/** GET /api/notifications/me/unread-count */
export const getUnreadCount = catchAsync(async (req, res) => {
  const data = await notificationService.getUnreadCount({ user: req.user });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Unread count fetched',
    data,
  });
});

/** PATCH /api/notifications/me/read-all */
export const markAllRead = catchAsync(async (req, res) => {
  const data = await notificationService.markAllNotificationsRead({ user: req.user });
  return sendResponse(res, {
    statusCode: 200,
    message: 'All notifications marked as read',
    data,
  });
});

/** PATCH /api/notifications/:id/read */
export const markOneRead = catchAsync(async (req, res) => {
  const { notification } = await notificationService.markNotificationRead({
    user: req.user,
    notificationId: req.params.id,
  });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Notification marked as read',
    data: { notification },
  });
});

/** DELETE /api/notifications/:id */
export const deleteNotification = catchAsync(async (req, res) => {
  await notificationService.deleteNotification({
    user: req.user,
    notificationId: req.params.id,
  });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Notification deleted',
    data: null,
  });
});
