import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
} from '../validators/notification.validator.js';
import {
  deleteNotification,
  getUnreadCount,
  listMyNotifications,
  markAllRead,
  markOneRead,
} from '../controllers/notification.controller.js';

const router = Router();

router.use(authenticate);

router.get('/me', validate({ query: listNotificationsQuerySchema }), listMyNotifications);
router.get('/me/unread-count', getUnreadCount);
router.patch('/me/read-all', markAllRead);
router.patch('/:id/read', validate({ params: notificationIdParamSchema }), markOneRead);
router.delete('/:id', validate({ params: notificationIdParamSchema }), deleteNotification);

export default router;
