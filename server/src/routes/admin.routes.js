import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { USER_ROLES } from '../config/constants.js';
import {
  adminBookingRefParamSchema,
  adminEventFeatureSchema,
  adminIdParamSchema,
  adminListActivityQuerySchema,
  adminListBookingsQuerySchema,
  adminListEventsQuerySchema,
  adminListOrganizersQuerySchema,
  adminListPaymentsQuerySchema,
  adminListUsersQuerySchema,
  adminOptionalReasonBodySchema,
  adminReasonBodySchema,
  adminRevenueAnalyticsQuerySchema,
  adminUpdateUserSchema,
} from '../validators/admin.validator.js';
import {
  approveEvent,
  approveOrganizer,
  deleteEvent,
  featureEvent,
  getBooking,
  getEvent,
  getOrganizer,
  getRevenueAnalytics,
  getStats,
  getUser,
  listActivity,
  listBookings,
  listEvents,
  listOrganizers,
  listPayments,
  listUsers,
  rejectEvent,
  rejectOrganizer,
  restoreOrganizer,
  suspendOrganizer,
  unpublishEvent,
  updateUser,
} from '../controllers/admin.controller.js';

/**
 * Admin platform management API. Every route requires a valid Bearer token
 * and an active account whose database role is ADMIN.
 */
const router = Router();

router.use(authenticate, authorize(USER_ROLES.ADMIN));

router.get('/stats', getStats);
router.get(
  '/analytics/revenue',
  validate({ query: adminRevenueAnalyticsQuerySchema }),
  getRevenueAnalytics
);

router.get('/users', validate({ query: adminListUsersQuerySchema }), listUsers);
router.get('/users/:id', validate({ params: adminIdParamSchema }), getUser);
router.patch(
  '/users/:id',
  validate({ params: adminIdParamSchema, body: adminUpdateUserSchema }),
  updateUser
);

router.get('/organizers', validate({ query: adminListOrganizersQuerySchema }), listOrganizers);
router.get('/organizers/:id', validate({ params: adminIdParamSchema }), getOrganizer);
router.post('/organizers/:id/approve', validate({ params: adminIdParamSchema }), approveOrganizer);
router.post(
  '/organizers/:id/reject',
  validate({ params: adminIdParamSchema, body: adminReasonBodySchema }),
  rejectOrganizer
);
router.post(
  '/organizers/:id/suspend',
  validate({ params: adminIdParamSchema, body: adminReasonBodySchema }),
  suspendOrganizer
);
router.post('/organizers/:id/restore', validate({ params: adminIdParamSchema }), restoreOrganizer);

router.get('/events', validate({ query: adminListEventsQuerySchema }), listEvents);
router.get('/events/:id', validate({ params: adminIdParamSchema }), getEvent);
router.post('/events/:id/approve', validate({ params: adminIdParamSchema }), approveEvent);
router.post(
  '/events/:id/reject',
  validate({ params: adminIdParamSchema, body: adminReasonBodySchema }),
  rejectEvent
);
router.post(
  '/events/:id/unpublish',
  validate({ params: adminIdParamSchema, body: adminOptionalReasonBodySchema }),
  unpublishEvent
);
router.patch(
  '/events/:id/feature',
  validate({ params: adminIdParamSchema, body: adminEventFeatureSchema }),
  featureEvent
);
router.delete('/events/:id', validate({ params: adminIdParamSchema }), deleteEvent);

router.get('/bookings', validate({ query: adminListBookingsQuerySchema }), listBookings);
router.get(
  '/bookings/:bookingRef',
  validate({ params: adminBookingRefParamSchema }),
  getBooking
);

router.get('/payments', validate({ query: adminListPaymentsQuerySchema }), listPayments);

router.get('/activity', validate({ query: adminListActivityQuerySchema }), listActivity);

export default router;
