import * as adminService from '../services/admin.service.js';
import * as activityService from '../services/activity.service.js';
import { catchAsync } from '../utils/catchAsync.js';
import { sendResponse } from '../utils/sendResponse.js';

/** GET /api/admin/stats */
export const getStats = catchAsync(async (req, res) => {
  const data = await adminService.getAdminStats();
  return sendResponse(res, {
    statusCode: 200,
    message: 'Admin dashboard stats fetched',
    data,
  });
});

/** GET /api/admin/analytics/revenue */
export const getRevenueAnalytics = catchAsync(async (req, res) => {
  const data = await adminService.getRevenueAnalytics({ query: req.query });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Revenue analytics fetched',
    data,
  });
});

/* Users */

export const listUsers = catchAsync(async (req, res) => {
  const { users, meta } = await adminService.listAdminUsers({ query: req.query });
  return sendResponse(res, { statusCode: 200, message: 'Users fetched', data: users, meta });
});

export const getUser = catchAsync(async (req, res) => {
  const data = await adminService.getAdminUser({ userId: req.params.id });
  return sendResponse(res, { statusCode: 200, message: 'User fetched', data });
});

export const updateUser = catchAsync(async (req, res) => {
  const data = await adminService.updateAdminUser({
    adminUser: req.user,
    userId: req.params.id,
    body: req.body,
  });
  return sendResponse(res, { statusCode: 200, message: 'User updated', data });
});

/* Organizers */

export const listOrganizers = catchAsync(async (req, res) => {
  const { organizers, meta } = await adminService.listAdminOrganizers({ query: req.query });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Organizers fetched',
    data: organizers,
    meta,
  });
});

export const getOrganizer = catchAsync(async (req, res) => {
  const data = await adminService.getAdminOrganizer({ organizerId: req.params.id });
  return sendResponse(res, { statusCode: 200, message: 'Organizer fetched', data });
});

export const approveOrganizer = catchAsync(async (req, res) => {
  const data = await adminService.approveOrganizer({
    adminUser: req.user,
    organizerId: req.params.id,
  });
  return sendResponse(res, { statusCode: 200, message: 'Organizer approved', data });
});

export const rejectOrganizer = catchAsync(async (req, res) => {
  const data = await adminService.rejectOrganizer({
    adminUser: req.user,
    organizerId: req.params.id,
    reason: req.body.reason,
  });
  return sendResponse(res, { statusCode: 200, message: 'Organizer rejected', data });
});

export const suspendOrganizer = catchAsync(async (req, res) => {
  const data = await adminService.suspendOrganizer({
    adminUser: req.user,
    organizerId: req.params.id,
    reason: req.body.reason,
  });
  return sendResponse(res, { statusCode: 200, message: 'Organizer suspended', data });
});

export const restoreOrganizer = catchAsync(async (req, res) => {
  const data = await adminService.restoreOrganizer({
    adminUser: req.user,
    organizerId: req.params.id,
  });
  return sendResponse(res, { statusCode: 200, message: 'Organizer restored', data });
});

/* Events */

export const listEvents = catchAsync(async (req, res) => {
  const { events, meta } = await adminService.listAdminEvents({ query: req.query });
  return sendResponse(res, { statusCode: 200, message: 'Events fetched', data: events, meta });
});

export const getEvent = catchAsync(async (req, res) => {
  const data = await adminService.getAdminEvent({ eventId: req.params.id });
  return sendResponse(res, { statusCode: 200, message: 'Event fetched', data });
});

export const approveEvent = catchAsync(async (req, res) => {
  const data = await adminService.approveEvent({
    adminUser: req.user,
    eventId: req.params.id,
  });
  return sendResponse(res, { statusCode: 200, message: 'Event approved', data });
});

export const rejectEvent = catchAsync(async (req, res) => {
  const data = await adminService.rejectEvent({
    adminUser: req.user,
    eventId: req.params.id,
    reason: req.body.reason,
  });
  return sendResponse(res, { statusCode: 200, message: 'Event rejected', data });
});

export const unpublishEvent = catchAsync(async (req, res) => {
  const data = await adminService.unpublishEvent({
    adminUser: req.user,
    eventId: req.params.id,
    reason: req.body.reason,
  });
  return sendResponse(res, { statusCode: 200, message: 'Event unpublished', data });
});

export const featureEvent = catchAsync(async (req, res) => {
  const data = await adminService.setEventFeatured({
    adminUser: req.user,
    eventId: req.params.id,
    isFeatured: req.body.isFeatured,
  });
  return sendResponse(res, { statusCode: 200, message: 'Event updated', data });
});

export const deleteEvent = catchAsync(async (req, res) => {
  await adminService.deleteAdminEvent({ adminUser: req.user, eventId: req.params.id });
  return sendResponse(res, { statusCode: 200, message: 'Event deleted', data: null });
});

/* Bookings, payments and activity */

export const listBookings = catchAsync(async (req, res) => {
  const { bookings, meta } = await adminService.listAdminBookings({ query: req.query });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Bookings fetched',
    data: bookings,
    meta,
  });
});

export const getBooking = catchAsync(async (req, res) => {
  const data = await adminService.getAdminBooking({ bookingRef: req.params.bookingRef });
  return sendResponse(res, { statusCode: 200, message: 'Booking fetched', data });
});

export const listPayments = catchAsync(async (req, res) => {
  const { payments, meta } = await adminService.listAdminPayments({ query: req.query });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Payments fetched',
    data: payments,
    meta,
  });
});

export const listActivity = catchAsync(async (req, res) => {
  const { activity, meta } = await activityService.listAdminActivity({ query: req.query });
  return sendResponse(res, {
    statusCode: 200,
    message: 'Activity fetched',
    data: activity,
    meta,
  });
});
