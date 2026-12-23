import { env } from '../config/env.js';
import {
  ADMIN_ACTIVITY_ACTIONS,
  ADMIN_ACTIVITY_TARGET_TYPES,
  BOOKING_STATUSES,
  BOOKING_STATUS_VALUES,
  EVENT_STATUSES,
  NOTIFICATION_TYPES,
  ORGANIZER_STATUSES,
  PAYMENT_STATUSES,
  USER_ROLES,
} from '../config/constants.js';
import { Booking, Event, Organizer, Payment, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { buildMeta } from '../utils/pagination.js';
import {
  expireBookingIfDue,
  serializeBookingDetail,
  serializeBookingSummary,
} from './booking.service.js';
import { isRefundClaimActive, serializePayment } from './payment.service.js';
import { notify } from './notification.service.js';
import { getRecentAdminActivity, logAdminActivity } from './activity.service.js';

const REVENUE_PAYMENT_STATUSES = [
  PAYMENT_STATUSES.SUCCEEDED,
  PAYMENT_STATUSES.PARTIALLY_REFUNDED,
  PAYMENT_STATUSES.REFUNDED,
];

const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_DAYS = 30;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function startOfUtcDay(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function utcDateKey(date) {
  return date.toISOString().slice(0, 10);
}

function buildDateKeys(from, to) {
  const keys = [];
  const cursor = new Date(from.getTime());
  while (cursor <= to) {
    keys.push(utcDateKey(cursor));
    cursor.setTime(cursor.getTime() + DAY_MS);
  }
  return keys;
}

/* -------------------------------------------------------------------------- */
/* Serializers                                                                 */
/* -------------------------------------------------------------------------- */

export function serializeAdminUser(user) {
  if (!user) return null;
  return {
    _id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone ?? null,
    avatarUrl: user.avatarUrl ?? null,
    isEmailVerified: Boolean(user.isEmailVerified),
    isActive: Boolean(user.isActive),
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function serializeUserBrief(user) {
  if (!user) return null;
  return {
    _id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: Boolean(user.isActive),
  };
}

function serializeOrganizer(organizer, user, eventCount) {
  const result = {
    _id: String(organizer._id),
    userId: String(organizer.userId),
    organizationName: organizer.organizationName,
    slug: organizer.slug,
    bio: organizer.bio ?? null,
    logoUrl: organizer.logoUrl ?? null,
    website: organizer.website ?? null,
    contactEmail: organizer.contactEmail,
    contactPhone: organizer.contactPhone,
    status: organizer.status,
    rejectionReason: organizer.rejectionReason ?? null,
    commissionRate: organizer.commissionRate ?? 0,
    approvedBy: organizer.approvedBy ? String(organizer.approvedBy) : null,
    approvedAt: organizer.approvedAt ?? null,
    createdAt: organizer.createdAt,
    updatedAt: organizer.updatedAt,
    user: serializeUserBrief(user),
  };
  if (eventCount !== undefined) result.eventCount = eventCount;
  return result;
}

function serializeAdminPaymentRecord(payment) {
  const base = serializePayment(payment);
  return {
    ...base,
    bookingId: String(payment.bookingId),
    refundInProgress: isRefundClaimActive(payment),
    refunds: (payment.refunds || []).map((refund) => ({
      providerRefundId: refund.providerRefundId ?? null,
      amount: refund.amount,
      reason: refund.reason ?? null,
      status: refund.status,
      createdBy: refund.createdBy ? String(refund.createdBy) : null,
      createdAt: refund.createdAt ?? null,
    })),
  };
}

function serializeEventOrganizer(organizer) {
  if (!organizer) return null;
  return {
    _id: String(organizer._id),
    userId: String(organizer.userId),
    organizationName: organizer.organizationName,
    slug: organizer.slug,
    contactEmail: organizer.contactEmail ?? null,
    contactPhone: organizer.contactPhone ?? null,
    status: organizer.status,
  };
}

function serializeAdminEventSummary(event, organizer, bookingStats = null) {
  const venue = event.venue || {};
  const tiers = event.ticketTypes || [];
  const prices = tiers.map((tier) => tier.price);
  return {
    _id: String(event._id),
    title: event.title,
    slug: event.slug,
    status: event.status,
    category: event.category,
    coverImageUrl: event.coverImageUrl,
    venue: {
      name: venue.name,
      city: venue.city,
      ...(venue.state ? { state: venue.state } : {}),
      ...(venue.country ? { country: venue.country } : {}),
    },
    startDate: event.startDate,
    endDate: event.endDate,
    timezone: event.timezone,
    organizer: organizer
      ? { _id: String(organizer._id), organizationName: organizer.organizationName, slug: organizer.slug }
      : null,
    isFeatured: Boolean(event.isFeatured),
    totalSold: event.totalSold ?? 0,
    capacity: tiers.reduce((sum, tier) => sum + (tier.quantityTotal ?? 0), 0),
    ...(prices.length > 0
      ? {
          minPrice: Math.min(...prices),
          maxPrice: Math.max(...prices),
          currency: String(tiers[0].currency || env.DEFAULT_CURRENCY).toUpperCase(),
        }
      : { minPrice: 0, maxPrice: 0, currency: env.DEFAULT_CURRENCY }),
    bookingStats,
    publishedAt: event.publishedAt ?? null,
    rejectionReason: event.rejectionReason ?? null,
    createdAt: event.createdAt,
  };
}

function serializeAdminEventDetail(event, organizer) {
  return {
    ...serializeAdminEventSummary(event, organizer, null),
    description: event.description,
    tags: event.tags || [],
    galleryImageUrls: event.galleryImageUrls || [],
    isOnline: Boolean(event.isOnline),
    onlineUrl: event.onlineUrl ?? null,
    cancelledAt: event.cancelledAt ?? null,
    cancellationReason: event.cancellationReason ?? null,
    ratingAverage: event.ratingAverage ?? 0,
    ratingCount: event.ratingCount ?? 0,
    ticketTypes: (event.ticketTypes || []).map((tier) => ({
      _id: String(tier._id),
      name: tier.name,
      description: tier.description ?? null,
      price: tier.price,
      currency: tier.currency,
      quantityTotal: tier.quantityTotal,
      quantitySold: tier.quantitySold ?? 0,
      available: Math.max(0, tier.quantityTotal - (tier.quantitySold ?? 0)),
      maxPerBooking: tier.maxPerBooking,
      salesStartAt: tier.salesStartAt,
      salesEndAt: tier.salesEndAt,
      isActive: Boolean(tier.isActive),
    })),
    organizer: serializeEventOrganizer(organizer),
    updatedAt: event.updatedAt,
  };
}

/* -------------------------------------------------------------------------- */
/* Dashboard statistics and analytics                                          */
/* -------------------------------------------------------------------------- */

async function getUserRegistrationRows(from, to) {
  return User.aggregate([
    { $match: { createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
        count: { $sum: 1 },
      },
    },
  ]);
}

async function getBookingTrendRows(from, to) {
  return Booking.aggregate([
    { $match: { createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
        count: { $sum: 1 },
      },
    },
  ]);
}

async function getRevenueTrendRows(from, to) {
  return Payment.aggregate([
    {
      $match: {
        status: { $in: REVENUE_PAYMENT_STATUSES },
        paidAt: { $gte: from, $lte: to },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: 'UTC' } },
        amount: {
          $sum: { $subtract: ['$amount', { $ifNull: ['$amountRefunded', 0] }] },
        },
      },
    },
  ]);
}

/**
 * GET /api/admin/stats
 * Real MongoDB counts, revenue from successful payments (net of refunds),
 * 30-day trend charts and recent admin activity.
 */
export async function getAdminStats() {
  const now = new Date();
  const from = startOfUtcDay(new Date(now.getTime() - (TREND_DAYS - 1) * DAY_MS));

  const [
    totalUsers,
    totalOrganizers,
    pendingOrganizers,
    publishedEvents,
    pendingEvents,
    totalBookings,
    confirmedBookings,
    cancelledBookings,
    paymentTotals,
    userRows,
    bookingRows,
    revenueRows,
    categoryRows,
    bookingStatusRows,
    recentActivity,
  ] = await Promise.all([
    User.countDocuments({}),
    Organizer.countDocuments({ status: ORGANIZER_STATUSES.APPROVED }),
    Organizer.countDocuments({ status: ORGANIZER_STATUSES.PENDING }),
    Event.countDocuments({ status: EVENT_STATUSES.PUBLISHED }),
    Event.countDocuments({ status: EVENT_STATUSES.PENDING_REVIEW }),
    Booking.countDocuments({}),
    Booking.countDocuments({ status: BOOKING_STATUSES.CONFIRMED }),
    Booking.countDocuments({ status: BOOKING_STATUSES.CANCELLED }),
    Payment.aggregate([
      { $match: { status: { $in: REVENUE_PAYMENT_STATUSES } } },
      {
        $group: {
          _id: null,
          totalVolume: { $sum: '$amount' },
          totalRefunds: { $sum: { $ifNull: ['$amountRefunded', 0] } },
          paymentCount: { $sum: 1 },
        },
      },
    ]),
    getUserRegistrationRows(from, now),
    getBookingTrendRows(from, now),
    getRevenueTrendRows(from, now),
    Event.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
    Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    getRecentAdminActivity(8),
  ]);

  const totals = paymentTotals[0] || { totalVolume: 0, totalRefunds: 0, paymentCount: 0 };
  const totalPaymentVolume = totals.totalVolume ?? 0;
  const totalRefunds = totals.totalRefunds ?? 0;
  const netRevenue = totalPaymentVolume - totalRefunds;

  const dateKeys = buildDateKeys(from, now);
  const userMap = new Map(userRows.map((row) => [row._id, row.count]));
  const bookingMap = new Map(bookingRows.map((row) => [row._id, row.count]));
  const revenueMap = new Map(revenueRows.map((row) => [row._id, row.amount]));

  const categoryMap = new Map(categoryRows.map((row) => [row._id, row.count]));
  const statusMap = new Map(bookingStatusRows.map((row) => [row._id, row.count]));

  return {
    stats: {
      totalUsers,
      totalOrganizers,
      pendingOrganizers,
      publishedEvents,
      pendingEvents,
      totalBookings,
      confirmedBookings,
      cancelledBookings,
      totalPaymentVolume,
      totalRefunds,
      netRevenue,
      completedPayments: totals.paymentCount ?? 0,
    },
    charts: {
      userRegistrations: dateKeys.map((date) => ({ date, value: userMap.get(date) ?? 0 })),
      bookings: dateKeys.map((date) => ({ date, value: bookingMap.get(date) ?? 0 })),
      revenue: dateKeys.map((date) => ({ date, value: revenueMap.get(date) ?? 0 })),
      eventCategories: [...categoryMap.entries()]
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
      bookingStatuses: BOOKING_STATUS_VALUES.map((status) => ({
        status,
        count: statusMap.get(status) ?? 0,
      })),
    },
    recentActivity,
    range: { from: from.toISOString(), to: now.toISOString(), days: TREND_DAYS },
    currency: env.DEFAULT_CURRENCY,
  };
}

/**
 * GET /api/admin/analytics/revenue
 * Revenue over time from successful payments minus refunds, grouped by day,
 * week or month (UTC). Pending/failed payments are excluded.
 */
export async function getRevenueAnalytics({ query = {} } = {}) {
  const now = new Date();
  const to = query.to ? new Date(query.to) : now;
  const from = query.from
    ? new Date(query.from)
    : startOfUtcDay(new Date(now.getTime() - (TREND_DAYS - 1) * DAY_MS));
  const groupBy = query.groupBy ?? 'day';
  const format = groupBy === 'month' ? '%Y-%m' : groupBy === 'week' ? '%G-W%V' : '%Y-%m-%d';

  const rows = await Payment.aggregate([
    {
      $match: {
        status: { $in: REVENUE_PAYMENT_STATUSES },
        paidAt: { $gte: from, $lte: to },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format, date: '$paidAt', timezone: 'UTC' } },
        volume: { $sum: '$amount' },
        refunds: { $sum: { $ifNull: ['$amountRefunded', 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const buckets = rows.map((row) => ({
    period: row._id,
    volume: row.volume,
    refunds: row.refunds,
    revenue: row.volume - row.refunds,
  }));
  const totals = buckets.reduce(
    (sum, bucket) => ({
      volume: sum.volume + bucket.volume,
      refunds: sum.refunds + bucket.refunds,
      revenue: sum.revenue + bucket.revenue,
    }),
    { volume: 0, refunds: 0, revenue: 0 }
  );

  return {
    groupBy,
    from: from.toISOString(),
    to: to.toISOString(),
    currency: env.DEFAULT_CURRENCY,
    buckets,
    totals,
  };
}

/* -------------------------------------------------------------------------- */
/* User management                                                             */
/* -------------------------------------------------------------------------- */

export async function listAdminUsers({ query = {} } = {}) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const filter = {};
  if (query.role) filter.role = query.role;
  if (query.isActive !== undefined) filter.isActive = query.isActive;
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return { users: users.map(serializeAdminUser), meta: buildMeta({ page, limit, total }) };
}

export async function getAdminUser({ userId }) {
  const user = await User.findById(userId).lean();
  if (!user) throw ApiError.notFound('User not found');

  const [organizer, bookingCount, bookings] = await Promise.all([
    Organizer.findOne({ userId: user._id }).lean(),
    Booking.countDocuments({ userId: user._id }),
    Booking.find({ userId: user._id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const organizerEventCount = organizer
    ? await Event.countDocuments({ organizerId: organizer._id })
    : undefined;

  return {
    user: serializeAdminUser(user),
    organizer: organizer ? serializeOrganizer(organizer, user, organizerEventCount) : null,
    bookingCount,
    bookings: bookings.map(serializeBookingSummary),
  };
}

/**
 * PATCH /api/admin/users/:id
 * - Role changes are limited to USER <-> ADMIN. Organizer access is granted
 *   only through organizer approval/rejection/suspension.
 * - An admin cannot change their own role or active status.
 * - The last active administrator cannot be demoted or deactivated.
 * - Suspending a user clears their refresh session.
 */
export async function updateAdminUser({ adminUser, userId, body }) {
  const target = await User.findById(userId);
  if (!target) throw ApiError.notFound('User not found');

  const nextRole = body.role !== undefined ? body.role : target.role;
  const nextActive = body.isActive !== undefined ? body.isActive : target.isActive;
  const roleChanged = nextRole !== target.role;
  const activeChanged = nextActive !== target.isActive;

  if (!roleChanged && !activeChanged) {
    return { user: serializeAdminUser(target) };
  }

  if (body.role !== undefined && body.role === USER_ROLES.ORGANIZER) {
    throw ApiError.badRequest('Organizer role is granted by approving an organizer application');
  }
  if (target.role === USER_ROLES.ORGANIZER && roleChanged) {
    throw ApiError.badRequest(
      'Organizer accounts are managed through organizer approval and suspension'
    );
  }

  const isSelf = String(target._id) === String(adminUser._id);
  const targetIsActiveAdmin = target.role === USER_ROLES.ADMIN && target.isActive;
  const losesAdmin =
    targetIsActiveAdmin && (nextRole !== USER_ROLES.ADMIN || nextActive === false);

  if (losesAdmin) {
    const otherActiveAdmins = await User.countDocuments({
      _id: { $ne: target._id },
      role: USER_ROLES.ADMIN,
      isActive: true,
    });
    if (otherActiveAdmins === 0) {
      throw new ApiError(409, 'At least one active administrator must remain');
    }
  }
  if (isSelf) {
    throw ApiError.badRequest('You cannot change your own role or account status');
  }

  const update = { $set: {} };
  if (roleChanged) update.$set.role = nextRole;
  if (activeChanged) update.$set.isActive = nextActive;
  if (activeChanged && nextActive === false) {
    update.$unset = { refreshTokenHash: 1, refreshTokenExpiresAt: 1 };
  }

  const updated = await User.findByIdAndUpdate(target._id, update, {
    returnDocument: 'after',
    runValidators: true,
  });

  if (roleChanged) {
    await logAdminActivity({
      adminId: adminUser._id,
      action: ADMIN_ACTIVITY_ACTIONS.USER_ROLE_CHANGED,
      targetType: ADMIN_ACTIVITY_TARGET_TYPES.USER,
      targetId: String(updated._id),
      metadata: { name: updated.name, fromRole: target.role, toRole: nextRole },
    });
  }
  if (activeChanged) {
    await logAdminActivity({
      adminId: adminUser._id,
      action: nextActive
        ? ADMIN_ACTIVITY_ACTIONS.USER_REACTIVATED
        : ADMIN_ACTIVITY_ACTIONS.USER_SUSPENDED,
      targetType: ADMIN_ACTIVITY_TARGET_TYPES.USER,
      targetId: String(updated._id),
      metadata: { name: updated.name, from: target.isActive, to: nextActive },
    });
  }

  return { user: serializeAdminUser(updated) };
}

/* -------------------------------------------------------------------------- */
/* Organizer management                                                        */
/* -------------------------------------------------------------------------- */

export async function listAdminOrganizers({ query = {} } = {}) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const conditions = [];
  if (query.status) conditions.push({ status: query.status });
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), 'i');
    const matchingUsers = await User.find({ $or: [{ name: pattern }, { email: pattern }] })
      .select('_id')
      .lean();
    const userIds = matchingUsers.map((user) => user._id);
    conditions.push({
      $or: [
        { organizationName: pattern },
        { contactEmail: pattern },
        ...(userIds.length > 0 ? [{ userId: { $in: userIds } }] : []),
      ],
    });
  }
  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const [organizers, total] = await Promise.all([
    Organizer.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Organizer.countDocuments(filter),
  ]);

  const userIds = [...new Set(organizers.map((organizer) => String(organizer.userId)))];
  const organizerIds = organizers.map((organizer) => organizer._id);
  const [users, eventCounts] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select('name email role isActive').lean(),
    Event.aggregate([
      { $match: { organizerId: { $in: organizerIds } } },
      { $group: { _id: '$organizerId', count: { $sum: 1 } } },
    ]),
  ]);
  const userMap = new Map(users.map((user) => [String(user._id), user]));
  const eventCountMap = new Map(eventCounts.map((row) => [String(row._id), row.count]));

  return {
    organizers: organizers.map((organizer) =>
      serializeOrganizer(
        organizer,
        userMap.get(String(organizer.userId)) || null,
        eventCountMap.get(String(organizer._id)) ?? 0
      )
    ),
    meta: buildMeta({ page, limit, total }),
  };
}

export async function getAdminOrganizer({ organizerId }) {
  const organizer = await Organizer.findById(organizerId).lean();
  if (!organizer) throw ApiError.notFound('Organizer not found');

  const [user, events] = await Promise.all([
    User.findById(organizer.userId).select('name email role phone isActive createdAt').lean(),
    Event.find({ organizerId: organizer._id }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);

  return {
    organizer: serializeOrganizer(organizer, user, events.length),
    events: events.map((event) => serializeAdminEventSummary(event, organizer)),
  };
}

async function loadOrganizerUser(organizer) {
  const user = await User.findById(organizer.userId);
  if (!user) throw ApiError.notFound('Organizer user not found');
  return user;
}

/** PENDING -> APPROVED; grants the ORGANIZER role. */
export async function approveOrganizer({ adminUser, organizerId }) {
  const organizer = await Organizer.findById(organizerId);
  if (!organizer) throw ApiError.notFound('Organizer not found');
  if (organizer.status === ORGANIZER_STATUSES.APPROVED) {
    throw new ApiError(409, 'Organizer is already approved');
  }
  if (organizer.status !== ORGANIZER_STATUSES.PENDING) {
    throw new ApiError(409, `Organizer application cannot be approved from status ${organizer.status}`);
  }

  const user = await loadOrganizerUser(organizer);
  const previousStatus = organizer.status;

  const updated = await Organizer.findByIdAndUpdate(
    organizer._id,
    {
      $set: { status: ORGANIZER_STATUSES.APPROVED, approvedBy: adminUser._id, approvedAt: new Date() },
      $unset: { rejectionReason: 1 },
    },
    { returnDocument: 'after' }
  ).lean();

  if (user.role !== USER_ROLES.ADMIN && user.role !== USER_ROLES.ORGANIZER) {
    await User.updateOne({ _id: user._id }, { $set: { role: USER_ROLES.ORGANIZER } });
    user.role = USER_ROLES.ORGANIZER;
  }

  await notify({
    userId: user._id,
    type: NOTIFICATION_TYPES.ORGANIZER_APPROVED,
    title: 'Organizer application approved',
    message: `Your organizer application for ${organizer.organizationName} was approved.`,
    link: '/dashboard',
    metadata: { organizerId: String(organizer._id) },
  });
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.ORGANIZER_APPROVED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.ORGANIZER,
    targetId: String(organizer._id),
    metadata: {
      organizationName: organizer.organizationName,
      userId: String(user._id),
      previousStatus,
    },
  });

  return { organizer: serializeOrganizer(updated, user) };
}

/** PENDING -> REJECTED with a recorded reason. Rejection keeps the USER role. */
export async function rejectOrganizer({ adminUser, organizerId, reason }) {
  const organizer = await Organizer.findById(organizerId);
  if (!organizer) throw ApiError.notFound('Organizer not found');
  if (organizer.status === ORGANIZER_STATUSES.REJECTED) {
    throw new ApiError(409, 'Organizer application is already rejected');
  }
  if (organizer.status !== ORGANIZER_STATUSES.PENDING) {
    throw new ApiError(409, `Organizer application cannot be rejected from status ${organizer.status}`);
  }

  const user = await loadOrganizerUser(organizer);
  const previousStatus = organizer.status;

  const updated = await Organizer.findByIdAndUpdate(
    organizer._id,
    {
      $set: { status: ORGANIZER_STATUSES.REJECTED, rejectionReason: reason },
      $unset: { approvedBy: 1, approvedAt: 1 },
    },
    { returnDocument: 'after' }
  ).lean();

  if (user.role !== USER_ROLES.ADMIN && user.role !== USER_ROLES.USER) {
    await User.updateOne({ _id: user._id }, { $set: { role: USER_ROLES.USER } });
    user.role = USER_ROLES.USER;
  }

  await notify({
    userId: user._id,
    type: NOTIFICATION_TYPES.ORGANIZER_REJECTED,
    title: 'Organizer application rejected',
    message: `Your organizer application for ${organizer.organizationName} was rejected. Reason: ${reason}`,
    metadata: { organizerId: String(organizer._id) },
  });
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.ORGANIZER_REJECTED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.ORGANIZER,
    targetId: String(organizer._id),
    metadata: {
      organizationName: organizer.organizationName,
      userId: String(user._id),
      previousStatus,
      reason,
    },
  });

  return { organizer: serializeOrganizer(updated, user) };
}

/** APPROVED -> SUSPENDED. Role stays ORGANIZER; organizer endpoints are blocked. */
export async function suspendOrganizer({ adminUser, organizerId, reason }) {
  const organizer = await Organizer.findById(organizerId);
  if (!organizer) throw ApiError.notFound('Organizer not found');
  if (organizer.status === ORGANIZER_STATUSES.SUSPENDED) {
    throw new ApiError(409, 'Organizer is already suspended');
  }
  if (organizer.status !== ORGANIZER_STATUSES.APPROVED) {
    throw new ApiError(409, 'Only approved organizers can be suspended');
  }

  const user = await loadOrganizerUser(organizer);
  const updated = await Organizer.findByIdAndUpdate(
    organizer._id,
    { $set: { status: ORGANIZER_STATUSES.SUSPENDED } },
    { returnDocument: 'after' }
  ).lean();

  await notify({
    userId: user._id,
    type: NOTIFICATION_TYPES.ORGANIZER_SUSPENDED,
    title: 'Organizer account suspended',
    message: `Your organizer account for ${organizer.organizationName} was suspended. Reason: ${reason}`,
    metadata: { organizerId: String(organizer._id) },
  });
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.ORGANIZER_SUSPENDED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.ORGANIZER,
    targetId: String(organizer._id),
    metadata: {
      organizationName: organizer.organizationName,
      userId: String(user._id),
      previousStatus: organizer.status,
      reason,
    },
  });

  return { organizer: serializeOrganizer(updated, user) };
}

/** SUSPENDED -> APPROVED; ensures the user still has the ORGANIZER role. */
export async function restoreOrganizer({ adminUser, organizerId }) {
  const organizer = await Organizer.findById(organizerId);
  if (!organizer) throw ApiError.notFound('Organizer not found');
  if (organizer.status !== ORGANIZER_STATUSES.SUSPENDED) {
    throw new ApiError(409, 'Only suspended organizers can be restored');
  }

  const user = await loadOrganizerUser(organizer);
  const updated = await Organizer.findByIdAndUpdate(
    organizer._id,
    {
      $set: { status: ORGANIZER_STATUSES.APPROVED, approvedBy: adminUser._id, approvedAt: new Date() },
    },
    { returnDocument: 'after' }
  ).lean();

  if (user.role !== USER_ROLES.ADMIN && user.role !== USER_ROLES.ORGANIZER) {
    await User.updateOne({ _id: user._id }, { $set: { role: USER_ROLES.ORGANIZER } });
    user.role = USER_ROLES.ORGANIZER;
  }

  await notify({
    userId: user._id,
    type: NOTIFICATION_TYPES.ORGANIZER_APPROVED,
    title: 'Organizer account restored',
    message: `Your organizer account for ${organizer.organizationName} was restored.`,
    link: '/dashboard',
    metadata: { organizerId: String(organizer._id) },
  });
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.ORGANIZER_RESTORED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.ORGANIZER,
    targetId: String(organizer._id),
    metadata: {
      organizationName: organizer.organizationName,
      userId: String(user._id),
      previousStatus: organizer.status,
    },
  });

  return { organizer: serializeOrganizer(updated, user) };
}

/* -------------------------------------------------------------------------- */
/* Event management and moderation                                             */
/* -------------------------------------------------------------------------- */

async function getEventBookingStats(eventId) {
  const [statusRows, paymentRows] = await Promise.all([
    Booking.aggregate([
      { $match: { eventId } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          tickets: {
            $sum: {
              $reduce: {
                input: '$items',
                initialValue: 0,
                in: { $add: ['$$value', '$$this.quantity'] },
              },
            },
          },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: { $in: REVENUE_PAYMENT_STATUSES } } },
      {
        $lookup: {
          from: 'bookings',
          localField: 'bookingId',
          foreignField: '_id',
          as: 'booking',
        },
      },
      { $match: { 'booking.eventId': eventId } },
      {
        $group: {
          _id: null,
          volume: { $sum: '$amount' },
          refunds: { $sum: { $ifNull: ['$amountRefunded', 0] } },
        },
      },
    ]),
  ]);

  const statusMap = new Map(BOOKING_STATUS_VALUES.map((status) => [status, 0]));
  let ticketsSold = 0;
  let totalBookings = 0;
  for (const row of statusRows) {
    statusMap.set(row._id, row.count);
    totalBookings += row.count;
    if (row._id === BOOKING_STATUSES.CONFIRMED) ticketsSold += row.tickets ?? 0;
  }
  const money = paymentRows[0] || { volume: 0, refunds: 0 };
  const paymentVolume = money.volume ?? 0;
  const refunds = money.refunds ?? 0;

  return {
    bookingsByStatus: BOOKING_STATUS_VALUES.map((status) => ({
      status,
      count: statusMap.get(status) ?? 0,
    })),
    totalBookings,
    confirmedBookings: statusMap.get(BOOKING_STATUSES.CONFIRMED) ?? 0,
    cancelledBookings: statusMap.get(BOOKING_STATUSES.CANCELLED) ?? 0,
    pendingBookings: statusMap.get(BOOKING_STATUSES.PENDING_PAYMENT) ?? 0,
    ticketsSold,
    paymentVolume,
    refunds,
    netRevenue: paymentVolume - refunds,
    currency: env.DEFAULT_CURRENCY,
  };
}

export async function listAdminEvents({ query = {} } = {}) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const conditions = [];
  if (query.status) conditions.push({ status: query.status });
  if (query.category) conditions.push({ category: query.category });
  if (query.organizerId) conditions.push({ organizerId: query.organizerId });
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), 'i');
    const matchingOrganizerIds = await Organizer.find({ organizationName: pattern }).distinct('_id');
    conditions.push({
      $or: [
        { title: pattern },
        ...(matchingOrganizerIds.length > 0 ? [{ organizerId: { $in: matchingOrganizerIds } }] : []),
      ],
    });
  }
  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Event.countDocuments(filter),
  ]);

  const [organizers, bookingRows] = await Promise.all([
    Organizer.find({ _id: { $in: events.map((event) => event.organizerId) } })
      .select('organizationName slug')
      .lean(),
    Booking.aggregate([
      { $match: { eventId: { $in: events.map((event) => event._id) } } },
      { $group: { _id: { eventId: '$eventId', status: '$status' }, count: { $sum: 1 } } },
    ]),
  ]);
  const organizerMap = new Map(organizers.map((organizer) => [String(organizer._id), organizer]));
  const statsMap = new Map();
  for (const row of bookingRows) {
    const key = String(row._id.eventId);
    if (!statsMap.has(key)) {
      statsMap.set(key, {
        totalBookings: 0,
        confirmedBookings: 0,
        cancelledBookings: 0,
        pendingBookings: 0,
      });
    }
    const stats = statsMap.get(key);
    stats.totalBookings += row.count;
    if (row._id.status === BOOKING_STATUSES.CONFIRMED) stats.confirmedBookings += row.count;
    if (row._id.status === BOOKING_STATUSES.CANCELLED) stats.cancelledBookings += row.count;
    if (row._id.status === BOOKING_STATUSES.PENDING_PAYMENT) stats.pendingBookings += row.count;
  }

  return {
    events: events.map((event) =>
      serializeAdminEventSummary(
        event,
        organizerMap.get(String(event.organizerId)) || null,
        statsMap.get(String(event._id)) || {
          totalBookings: 0,
          confirmedBookings: 0,
          cancelledBookings: 0,
          pendingBookings: 0,
        }
      )
    ),
    meta: buildMeta({ page, limit, total }),
  };
}

export async function getAdminEvent({ eventId }) {
  const event = await Event.findById(eventId).lean();
  if (!event) throw ApiError.notFound('Event not found');
  const [organizer, stats] = await Promise.all([
    Organizer.findById(event.organizerId).lean(),
    getEventBookingStats(event._id),
  ]);
  return { event: serializeAdminEventDetail(event, organizer), stats };
}

/** PENDING_REVIEW -> PUBLISHED. */
export async function approveEvent({ adminUser, eventId }) {
  const event = await Event.findById(eventId);
  if (!event) throw ApiError.notFound('Event not found');
  if (event.status === EVENT_STATUSES.PUBLISHED) {
    throw new ApiError(409, 'Event is already published');
  }
  if (event.status !== EVENT_STATUSES.PENDING_REVIEW) {
    throw new ApiError(409, `Event cannot be approved from status ${event.status}`);
  }

  const previousStatus = event.status;
  const updated = await Event.findByIdAndUpdate(
    event._id,
    {
      $set: { status: EVENT_STATUSES.PUBLISHED, publishedAt: new Date() },
      $unset: { rejectionReason: 1 },
    },
    { returnDocument: 'after' }
  ).lean();
  const organizer = await Organizer.findById(updated.organizerId).lean();

  if (organizer) {
    const organizerUser = await User.findById(organizer.userId).select('_id').lean();
    if (organizerUser) {
      await notify({
        userId: organizerUser._id,
        type: NOTIFICATION_TYPES.EVENT_APPROVED,
        title: 'Event approved',
        message: `Your event "${updated.title}" was approved and is now live.`,
        link: `/events/${updated.slug}`,
        metadata: { eventId: String(updated._id) },
      });
    }
  }
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.EVENT_APPROVED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.EVENT,
    targetId: String(updated._id),
    metadata: {
      title: updated.title,
      organizerId: String(updated.organizerId),
      previousStatus,
    },
  });

  return { event: serializeAdminEventDetail(updated, organizer) };
}

/** PENDING_REVIEW -> REJECTED with a recorded reason. */
export async function rejectEvent({ adminUser, eventId, reason }) {
  const event = await Event.findById(eventId);
  if (!event) throw ApiError.notFound('Event not found');
  if (event.status === EVENT_STATUSES.REJECTED) {
    throw new ApiError(409, 'Event is already rejected');
  }
  if (event.status !== EVENT_STATUSES.PENDING_REVIEW) {
    throw new ApiError(409, `Event cannot be rejected from status ${event.status}`);
  }

  const previousStatus = event.status;
  const updated = await Event.findByIdAndUpdate(
    event._id,
    { $set: { status: EVENT_STATUSES.REJECTED, rejectionReason: reason } },
    { returnDocument: 'after' }
  ).lean();
  const organizer = await Organizer.findById(updated.organizerId).lean();

  if (organizer) {
    const organizerUser = await User.findById(organizer.userId).select('_id').lean();
    if (organizerUser) {
      await notify({
        userId: organizerUser._id,
        type: NOTIFICATION_TYPES.EVENT_REJECTED,
        title: 'Event rejected',
        message: `Your event "${updated.title}" was rejected. Reason: ${reason}`,
        metadata: { eventId: String(updated._id) },
      });
    }
  }
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.EVENT_REJECTED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.EVENT,
    targetId: String(updated._id),
    metadata: {
      title: updated.title,
      organizerId: String(updated.organizerId),
      previousStatus,
      reason,
    },
  });

  return { event: serializeAdminEventDetail(updated, organizer) };
}

/**
 * PUBLISHED -> DRAFT only when there are no active (CONFIRMED or
 * PENDING_PAYMENT) bookings. Events with paid tickets are never unpublished
 * silently, so existing tickets stay valid.
 */
export async function unpublishEvent({ adminUser, eventId, reason }) {
  const event = await Event.findById(eventId);
  if (!event) throw ApiError.notFound('Event not found');
  if (event.status !== EVENT_STATUSES.PUBLISHED) {
    throw new ApiError(409, 'Only published events can be unpublished');
  }

  const activeBookings = await Booking.countDocuments({
    eventId: event._id,
    status: { $in: [BOOKING_STATUSES.CONFIRMED, BOOKING_STATUSES.PENDING_PAYMENT] },
  });
  if (activeBookings > 0) {
    throw new ApiError(
      409,
      'Event has active bookings and cannot be unpublished. Existing tickets remain valid.'
    );
  }

  const updated = await Event.findByIdAndUpdate(
    event._id,
    { $set: { status: EVENT_STATUSES.DRAFT, isFeatured: false }, $unset: { publishedAt: 1 } },
    { returnDocument: 'after' }
  ).lean();
  const organizer = await Organizer.findById(updated.organizerId).lean();

  if (organizer) {
    const organizerUser = await User.findById(organizer.userId).select('_id').lean();
    if (organizerUser) {
      await notify({
        userId: organizerUser._id,
        type: NOTIFICATION_TYPES.SYSTEM,
        title: 'Event unpublished',
        message: `Your event "${updated.title}" was unpublished by an administrator.${reason ? ` Reason: ${reason}` : ''}`,
        metadata: { eventId: String(updated._id) },
      });
    }
  }
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.EVENT_UNPUBLISHED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.EVENT,
    targetId: String(updated._id),
    metadata: {
      title: updated.title,
      organizerId: String(updated.organizerId),
      previousStatus: event.status,
      ...(reason ? { reason } : {}),
    },
  });

  return { event: serializeAdminEventDetail(updated, organizer) };
}

export async function setEventFeatured({ adminUser, eventId, isFeatured }) {
  const event = await Event.findById(eventId);
  if (!event) throw ApiError.notFound('Event not found');
  const updated = await Event.findByIdAndUpdate(
    event._id,
    { $set: { isFeatured: Boolean(isFeatured) } },
    { returnDocument: 'after' }
  ).lean();
  const organizer = await Organizer.findById(updated.organizerId).lean();

  await logAdminActivity({
    adminId: adminUser._id,
    action: isFeatured
      ? ADMIN_ACTIVITY_ACTIONS.EVENT_FEATURED
      : ADMIN_ACTIVITY_ACTIONS.EVENT_UNFEATURED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.EVENT,
    targetId: String(updated._id),
    metadata: { title: updated.title, isFeatured: Boolean(isFeatured) },
  });

  return { event: serializeAdminEventDetail(updated, organizer) };
}

/**
 * Hard delete only DRAFT or REJECTED events with no booking records of any
 * status. Anything with bookings is preserved for ticket/payment history.
 */
export async function deleteAdminEvent({ adminUser, eventId }) {
  const event = await Event.findById(eventId);
  if (!event) throw ApiError.notFound('Event not found');
  if (event.status !== EVENT_STATUSES.DRAFT && event.status !== EVENT_STATUSES.REJECTED) {
    throw new ApiError(409, 'Only draft or rejected events can be deleted');
  }
  const bookingCount = await Booking.countDocuments({ eventId: event._id });
  if (bookingCount > 0) {
    throw new ApiError(409, 'Event has booking records and cannot be deleted');
  }

  await Event.deleteOne({ _id: event._id });
  await logAdminActivity({
    adminId: adminUser._id,
    action: ADMIN_ACTIVITY_ACTIONS.EVENT_DELETED,
    targetType: ADMIN_ACTIVITY_TARGET_TYPES.EVENT,
    targetId: String(event._id),
    metadata: {
      title: event.title,
      status: event.status,
      organizerId: String(event.organizerId),
    },
  });

  return { deleted: true };
}

/* -------------------------------------------------------------------------- */
/* Booking oversight                                                          */
/* -------------------------------------------------------------------------- */

function serializeAdminBookingSummary(booking, user, payment) {
  return {
    ...serializeBookingSummary(booking),
    user: user ? serializeUserBrief(user) : null,
    payment: payment
      ? {
          _id: String(payment._id),
          status: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          amountRefunded: payment.amountRefunded ?? 0,
          refundRequired: Boolean(payment.refundRequired),
          refundInProgress: isRefundClaimActive(payment),
          paymentMethod: payment.paymentMethod ?? null,
          paidAt: payment.paidAt ?? null,
        }
      : null,
  };
}

export async function listAdminBookings({ query = {} } = {}) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const conditions = [];
  if (query.status) conditions.push({ status: query.status });
  if (query.eventId) conditions.push({ eventId: query.eventId });
  if (query.userId) conditions.push({ userId: query.userId });
  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = query.from;
    if (query.to) range.$lte = query.to;
    conditions.push({ createdAt: range });
  }
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), 'i');
    const matchingUsers = await User.find({ $or: [{ name: pattern }, { email: pattern }] })
      .select('_id')
      .lean();
    const userIds = matchingUsers.map((user) => user._id);
    conditions.push({
      $or: [
        { bookingRef: pattern },
        ...(userIds.length > 0 ? [{ userId: { $in: userIds } }] : []),
      ],
    });
  }
  if (query.paymentStatus) {
    const bookingIds = await Payment.distinct('bookingId', { status: query.paymentStatus });
    if (bookingIds.length === 0) {
      return { bookings: [], meta: buildMeta({ page, limit, total: 0 }) };
    }
    conditions.push({ _id: { $in: bookingIds } });
  }
  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Booking.countDocuments(filter),
  ]);

  const bookingIds = bookings.map((booking) => booking._id);
  const userIds = [...new Set(bookings.map((booking) => String(booking.userId)))];
  const [users, payments] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select('name email role isActive').lean(),
    Payment.find({ bookingId: { $in: bookingIds } }).sort({ createdAt: -1 }).lean(),
  ]);
  const userMap = new Map(users.map((user) => [String(user._id), user]));
  const paymentsByBooking = new Map();
  for (const payment of payments) {
    const key = String(payment.bookingId);
    if (!paymentsByBooking.has(key)) paymentsByBooking.set(key, []);
    paymentsByBooking.get(key).push(payment);
  }

  const items = bookings.map((booking) => {
    const bookingPayments = paymentsByBooking.get(String(booking._id)) || [];
    const linked = booking.paymentId
      ? bookingPayments.find((payment) => String(payment._id) === String(booking.paymentId))
      : null;
    const payment = linked || bookingPayments[0] || null;
    return serializeAdminBookingSummary(
      booking,
      userMap.get(String(booking.userId)) || null,
      payment
    );
  });

  return { bookings: items, meta: buildMeta({ page, limit, total }) };
}

export async function getAdminBooking({ bookingRef }) {
  const normalized = String(bookingRef).trim().toUpperCase();
  const booking = await Booking.findOne({ bookingRef: normalized });
  if (!booking) throw ApiError.notFound('Booking not found');

  const current = await expireBookingIfDue(booking);
  const [user, organizer, payments] = await Promise.all([
    User.findById(current.userId).lean(),
    Organizer.findById(current.organizerId).lean(),
    Payment.find({ bookingId: current._id }).sort({ createdAt: -1 }).lean(),
  ]);
  const linked = current.paymentId
    ? payments.find((payment) => String(payment._id) === String(current.paymentId))
    : null;
  const latestPayment = linked || payments[0] || null;

  const detail = serializeBookingDetail(current, { viewer: 'admin', payment: latestPayment });

  return {
    booking: {
      ...detail,
      user: serializeAdminUser(user),
      organizer: organizer
        ? {
            _id: String(organizer._id),
            organizationName: organizer.organizationName,
            slug: organizer.slug,
            contactEmail: organizer.contactEmail,
            contactPhone: organizer.contactPhone,
            status: organizer.status,
          }
        : null,
      payments: payments.map(serializeAdminPaymentRecord),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Payment and refund oversight                                                */
/* -------------------------------------------------------------------------- */

export async function listAdminPayments({ query = {} } = {}) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const conditions = [];
  if (query.status) conditions.push({ status: query.status });
  if (query.refundRequired !== undefined) conditions.push({ refundRequired: query.refundRequired });
  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = query.from;
    if (query.to) range.$lte = query.to;
    conditions.push({ createdAt: range });
  }
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), 'i');
    const [bookingIds, matchingUsers] = await Promise.all([
      Booking.find({ bookingRef: pattern }).distinct('_id'),
      User.find({ $or: [{ name: pattern }, { email: pattern }] }).select('_id').lean(),
    ]);
    const userIds = matchingUsers.map((user) => user._id);
    const or = [];
    if (bookingIds.length > 0) or.push({ bookingId: { $in: bookingIds } });
    if (userIds.length > 0) or.push({ userId: { $in: userIds } });
    if (or.length === 0) {
      return { payments: [], meta: buildMeta({ page, limit, total: 0 }) };
    }
    conditions.push({ $or: or });
  }
  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  const bookingIds = [...new Set(payments.map((payment) => String(payment.bookingId)))];
  const userIds = [...new Set(payments.map((payment) => String(payment.userId)))];
  const [bookings, users] = await Promise.all([
    Booking.find({ _id: { $in: bookingIds } })
      .select('bookingRef userId eventId status totalAmount currency eventSnapshot')
      .lean(),
    User.find({ _id: { $in: userIds } }).select('name email role isActive').lean(),
  ]);
  const bookingMap = new Map(bookings.map((booking) => [String(booking._id), booking]));
  const userMap = new Map(users.map((user) => [String(user._id), user]));

  return {
    payments: payments.map((payment) => {
      const booking = bookingMap.get(String(payment.bookingId)) || null;
      const user = userMap.get(String(payment.userId)) || null;
      return {
        ...serializeAdminPaymentRecord(payment),
        booking: booking
          ? {
              _id: String(booking._id),
              bookingRef: booking.bookingRef,
              status: booking.status,
              eventTitle: booking.eventSnapshot?.title ?? null,
              totalAmount: booking.totalAmount,
            }
          : null,
        user: serializeUserBrief(user),
      };
    }),
    meta: buildMeta({ page, limit, total }),
  };
}
