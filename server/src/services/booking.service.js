import { env } from '../config/env.js';
import {
  BOOKING_CANCELLATION_REASONS,
  BOOKING_STATUSES,
  EVENT_STATUSES,
  NOTIFICATION_TYPES,
  ORGANIZER_STATUSES,
  PAYMENT_PROVIDERS,
  USER_ROLES,
} from '../config/constants.js';
import { Booking, Event, Organizer, Payment } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { buildMeta } from '../utils/pagination.js';
import { generateBookingRef, generateTicketCode } from '../utils/codes.js';
import { releaseItems, reserveTier } from './inventory.service.js';
import {
  releaseCouponUsage,
  reserveCouponUsage,
  validateCouponForOrder,
} from './coupon.service.js';
import { notify } from './notification.service.js';

/* -------------------------------------------------------------------------- */
/* Pricing helpers (server-side only)                                          */
/* -------------------------------------------------------------------------- */

export function itemTotalQuantity(items = []) {
  return items.reduce((sum, item) => sum + (item.quantity ?? 0), 0);
}

export function computePlatformFee(subtotalAmount) {
  if (!env.PLATFORM_FEE_PERCENT) return 0;
  return Math.round((subtotalAmount * env.PLATFORM_FEE_PERCENT) / 100);
}

/**
 * Validate the requested items against the event tiers and compute the
 * server-side subtotal. Never trusts prices or totals from the client.
 */
export function priceItems(event, items, now = new Date()) {
  const tiers = new Map((event.ticketTypes || []).map((tier) => [String(tier._id), tier]));
  const lines = [];
  let subtotal = 0;

  for (const item of items) {
    const tier = tiers.get(String(item.ticketTypeId));
    if (!tier) {
      throw new ApiError(400, 'Invalid ticket tier', [
        { field: 'items', message: 'One or more ticket tiers do not belong to this event' },
      ]);
    }

    if (!tier.isActive || tier.salesStartAt > now || tier.salesEndAt < now) {
      throw new ApiError(409, 'Tickets are sold out or not available', [
        { field: 'items', message: `${tier.name} is not on sale` },
      ]);
    }

    if (item.quantity > tier.maxPerBooking) {
      throw new ApiError(
        400,
        `Quantity exceeds the maximum of ${tier.maxPerBooking} per booking for ${tier.name}`,
        [{ field: 'items', message: `Maximum ${tier.maxPerBooking} tickets per booking for ${tier.name}` }]
      );
    }

    const available = Math.max(0, tier.quantityTotal - (tier.quantitySold ?? 0));
    if (item.quantity > available) {
      throw new ApiError(409, 'Tickets are sold out or not available', [
        {
          field: 'items',
          message:
            available === 0
              ? `${tier.name} is sold out`
              : `${tier.name} has only ${available} ticket(s) left`,
        },
      ]);
    }

    const lineSubtotal = tier.price * item.quantity;
    subtotal += lineSubtotal;
    lines.push({
      ticketTypeId: tier._id,
      name: tier.name,
      unitPrice: tier.price,
      quantity: item.quantity,
      subtotal: lineSubtotal,
    });
  }

  const firstTier = tiers.get(String(items[0].ticketTypeId));
  const currency = String(firstTier?.currency || env.DEFAULT_CURRENCY).toUpperCase();

  return { lines, subtotal, currency };
}

export function calculateTotals({ subtotalAmount, discountAmount = 0 }) {
  const platformFeeAmount = computePlatformFee(subtotalAmount);
  const totalAmount = Math.max(0, subtotalAmount - discountAmount + platformFeeAmount);
  return { platformFeeAmount, totalAmount };
}

/* -------------------------------------------------------------------------- */
/* Serialization                                                               */
/* -------------------------------------------------------------------------- */

function serializeEvent(booking) {
  const snapshot = booking.eventSnapshot || {};
  return {
    title: snapshot.title,
    slug: snapshot.slug,
    coverImageUrl: snapshot.coverImageUrl ?? null,
    startDate: snapshot.startDate,
    endDate: snapshot.endDate,
    venue: snapshot.venue ?? null,
    timezone: snapshot.timezone,
  };
}

function serializeItems(items = []) {
  return items.map((item) => ({
    ticketTypeId: String(item.ticketTypeId),
    name: item.name,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    subtotal: item.subtotal,
  }));
}

function serializeAttendee(attendee) {
  const result = {};
  if (attendee.name) result.name = attendee.name;
  if (attendee.email) result.email = attendee.email;
  if (attendee.ticketCode) result.ticketCode = attendee.ticketCode;
  return result;
}

export function serializePaymentSummary(payment) {
  if (!payment) return null;
  return {
    _id: String(payment._id),
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    provider: payment.provider ?? null,
    isDemo: payment.provider === PAYMENT_PROVIDERS.DEMO,
    paymentMethod: payment.paymentMethod ?? null,
    paidAt: payment.paidAt ?? null,
    failureReason: payment.failureReason ?? null,
    refundRequired: Boolean(payment.refundRequired),
  };
}

export function serializeBookingSummary(booking) {
  return {
    _id: String(booking._id),
    bookingRef: booking.bookingRef,
    status: booking.status,
    event: serializeEvent(booking),
    ticketCount: itemTotalQuantity(booking.items),
    totalAmount: booking.totalAmount,
    currency: booking.currency,
    expiresAt: booking.expiresAt ?? null,
    confirmedAt: booking.confirmedAt ?? null,
    cancelledAt: booking.cancelledAt ?? null,
    createdAt: booking.createdAt,
  };
}

export function serializeBookingDetail(booking, { viewer = 'owner', payment = null } = {}) {
  const base = {
    _id: String(booking._id),
    bookingRef: booking.bookingRef,
    status: booking.status,
    event: serializeEvent(booking),
    items: serializeItems(booking.items),
    subtotalAmount: booking.subtotalAmount,
    discountAmount: booking.discountAmount,
    platformFeeAmount: booking.platformFeeAmount,
    totalAmount: booking.totalAmount,
    currency: booking.currency,
    couponCode: booking.couponCode ?? null,
    expiresAt: booking.expiresAt ?? null,
    confirmedAt: booking.confirmedAt ?? null,
    cancelledAt: booking.cancelledAt ?? null,
    cancellationReason: booking.cancellationReason ?? null,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };

  if (viewer === 'organizer') {
    // Guest list for check-in: no payment details.
    base.attendees = (booking.attendees || []).map(serializeAttendee);
    return base;
  }

  // Attendees (with ticket codes) are only exposed once the booking is confirmed.
  base.attendees =
    booking.status === BOOKING_STATUSES.CONFIRMED
      ? (booking.attendees || []).map(serializeAttendee)
      : [];
  base.payment = serializePaymentSummary(payment);
  if (viewer === 'admin') base.userId = String(booking.userId);
  return base;
}

/* -------------------------------------------------------------------------- */
/* Creation                                                                    */
/* -------------------------------------------------------------------------- */

function itemsSignature(items = []) {
  return items
    .map((item) => `${item.ticketTypeId}:${item.quantity}`)
    .sort()
    .join('|');
}

function buildEventSnapshot(event) {
  return {
    title: event.title,
    slug: event.slug,
    coverImageUrl: event.coverImageUrl,
    startDate: event.startDate,
    endDate: event.endDate,
    venue: { name: event.venue.name, city: event.venue.city },
    timezone: event.timezone,
  };
}

function buildHoldAttendees(input, totalQuantity, userName) {
  if (Array.isArray(input) && input.length > 0) {
    if (input.length !== totalQuantity) {
      throw new ApiError(400, 'Validation failed', [
        { field: 'attendees', message: 'Provide attendee details for each ticket' },
      ]);
    }
    return input.map((attendee) => ({
      name: attendee.name || userName,
      ...(attendee.email ? { email: attendee.email } : {}),
    }));
  }
  return Array.from({ length: totalQuantity }, () => ({ name: userName }));
}

function isDuplicateKeyOn(error, field) {
  if (!error || error.code !== 11000) return false;
  if (error.keyPattern && Object.prototype.hasOwnProperty.call(error.keyPattern, field)) return true;
  if (error.keyValue && Object.prototype.hasOwnProperty.call(error.keyValue, field)) return true;
  return false;
}

async function createBookingWithUniqueRef(doc) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await Booking.create({ ...doc, bookingRef: generateBookingRef() });
    } catch (error) {
      if (isDuplicateKeyOn(error, 'bookingRef')) continue;
      throw error;
    }
  }
  throw new Error('Could not generate a unique booking reference');
}

/**
 * POST /api/bookings
 * Creates a PENDING_PAYMENT hold: atomic stock reservation, optional coupon
 * usage hold, server-side totals and a 10-minute expiry.
 * Idempotent by Idempotency-Key header and by identical active pending holds.
 */
export async function createBooking({ user, body, idempotencyKey }) {
  const now = new Date();

  if (idempotencyKey) {
    const existing = await Booking.findOne({ userId: user._id, idempotencyKey });
    if (existing) return { booking: existing, created: false };
  }

  const event = await Event.findById(body.eventId);
  if (!event) throw ApiError.notFound('Event not found');
  if (event.status !== EVENT_STATUSES.PUBLISHED) {
    throw new ApiError(409, 'Event is not available for booking');
  }
  if (event.startDate <= now) {
    throw new ApiError(409, 'Event has already started');
  }

  const pricing = priceItems(event, body.items, now);

  // Duplicate protection: return an existing unexpired hold with identical items.
  const pending = await Booking.find({
    userId: user._id,
    eventId: event._id,
    status: BOOKING_STATUSES.PENDING_PAYMENT,
    expiresAt: { $gt: now },
  }).sort({ createdAt: -1 });
  const signature = itemsSignature(pricing.lines);
  const duplicate = pending.find(
    (booking) => !booking.paymentId && itemsSignature(booking.items) === signature
  );
  if (duplicate) return { booking: duplicate, created: false };

  // All-or-nothing atomic stock reservation with compensation on failure.
  const reserved = [];
  try {
    for (const line of pricing.lines) {
      const reservedOk = await reserveTier({
        eventId: event._id,
        ticketTypeId: line.ticketTypeId,
        quantity: line.quantity,
        now,
      });
      if (!reservedOk) {
        throw new ApiError(409, 'Tickets are sold out or not available', [
          { field: 'items', message: `${line.name} does not have enough tickets left` },
        ]);
      }
      reserved.push(line);
    }
  } catch (error) {
    await releaseItems(event._id, reserved);
    throw error;
  }

  let coupon = null;
  let discountAmount = 0;
  try {
    if (body.couponCode) {
      const result = await validateCouponForOrder({
        code: body.couponCode,
        event,
        subtotalAmount: pricing.subtotal,
        userId: user._id,
        now,
      });
      coupon = result.coupon;
      discountAmount = result.discountAmount;
      const held = await reserveCouponUsage(coupon._id);
      if (!held) throw new ApiError(409, 'Coupon usage limit reached');
    }
  } catch (error) {
    await releaseItems(event._id, reserved);
    throw error;
  }

  const { platformFeeAmount, totalAmount } = calculateTotals({
    subtotalAmount: pricing.subtotal,
    discountAmount,
  });

  let attendees;
  try {
    attendees = buildHoldAttendees(
      body.attendees,
      itemTotalQuantity(pricing.lines),
      user.name
    );
  } catch (error) {
    await releaseItems(event._id, reserved);
    if (coupon) await releaseCouponUsage(coupon._id);
    throw error;
  }

  const doc = {
    userId: user._id,
    eventId: event._id,
    organizerId: event.organizerId,
    eventSnapshot: buildEventSnapshot(event),
    items: pricing.lines,
    attendees,
    subtotalAmount: pricing.subtotal,
    discountAmount,
    platformFeeAmount,
    totalAmount,
    currency: pricing.currency,
    status: BOOKING_STATUSES.PENDING_PAYMENT,
    expiresAt: new Date(now.getTime() + env.HOLD_EXPIRY_MINUTES * 60 * 1000),
  };
  if (coupon) {
    doc.couponId = coupon._id;
    doc.couponCode = coupon.code;
    doc.couponUsageHeld = true;
  }
  if (idempotencyKey) doc.idempotencyKey = idempotencyKey;

  let booking;
  try {
    booking = await createBookingWithUniqueRef(doc);
  } catch (error) {
    await releaseItems(event._id, reserved);
    if (coupon) await releaseCouponUsage(coupon._id);
    if (idempotencyKey && isDuplicateKeyOn(error, 'idempotencyKey')) {
      const existing = await Booking.findOne({ userId: user._id, idempotencyKey });
      if (existing) return { booking: existing, created: false };
    }
    throw error;
  }

  return { booking, created: true };
}

/* -------------------------------------------------------------------------- */
/* Expiry and stock release                                                    */
/* -------------------------------------------------------------------------- */

async function releaseStockForBooking(booking, now) {
  if (!booking || booking.items.length === 0) return false;
  const event = await Event.findById(booking.eventId).select('status startDate').lean();
  if (!event) return false;
  // Stock is frozen for cancelled events and after the event has started.
  if (event.status === EVENT_STATUSES.CANCELLED) return false;
  if (event.startDate <= now) return false;
  await releaseItems(booking.eventId, booking.items);
  return true;
}

/**
 * Expire one pending booking if its hold has lapsed. The conditional status
 * update is the single winner guard, so stock and coupon usage are released
 * exactly once even with concurrent expiry/cancel/webhook calls.
 * Returns the pre-transition booking when this call won, otherwise null.
 */
export async function expireBookingById(bookingId, now = new Date()) {
  const previous = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      expiresAt: { $lte: now },
    },
    {
      $set: {
        status: BOOKING_STATUSES.EXPIRED,
        cancellationReason: BOOKING_CANCELLATION_REASONS.HOLD_EXPIRED,
        couponUsageHeld: false,
      },
    },
    { returnDocument: 'before' }
  );

  if (!previous) return null;

  await releaseStockForBooking(previous, now);
  if (previous.couponUsageHeld && previous.couponId) {
    await releaseCouponUsage(previous.couponId);
  }

  await notify({
    userId: previous.userId,
    type: NOTIFICATION_TYPES.BOOKING_EXPIRED,
    title: 'Reservation expired',
    message: `Your reservation ${previous.bookingRef} for ${previous.eventSnapshot?.title ?? 'an event'} expired before payment was completed.`,
    link: `/account/bookings/${previous.bookingRef}`,
    metadata: { bookingRef: previous.bookingRef, eventId: String(previous.eventId) },
  });

  return previous;
}

/** Lazily expire a booking whose hold has lapsed and return the fresh document. */
export async function expireBookingIfDue(booking, now = new Date()) {
  if (!booking) return booking;
  if (
    booking.status === BOOKING_STATUSES.PENDING_PAYMENT &&
    booking.expiresAt &&
    booking.expiresAt <= now
  ) {
    await expireBookingById(booking._id, now);
    return Booking.findById(booking._id);
  }
  return booking;
}

/** Release inventory for all unpaid holds whose expiry time has passed. */
export async function expireHolds({ now = new Date(), limit = 100 } = {}) {
  const due = await Booking.find({
    status: BOOKING_STATUSES.PENDING_PAYMENT,
    expiresAt: { $lte: now },
  })
    .select('_id')
    .sort({ expiresAt: 1 })
    .limit(limit)
    .lean();

  let expired = 0;
  for (const item of due) {
    const won = await expireBookingById(item._id, now);
    if (won) expired += 1;
  }
  return { checked: due.length, expired };
}

/* -------------------------------------------------------------------------- */
/* Read operations                                                             */
/* -------------------------------------------------------------------------- */

async function findBookingByRef(bookingRef) {
  const normalized = String(bookingRef || '').trim().toUpperCase();
  const booking = await Booking.findOne({ bookingRef: normalized });
  if (!booking) throw ApiError.notFound('Booking not found');
  return booking;
}

export async function getPaymentForBooking(booking) {
  if (booking.paymentId) {
    const paid = await Payment.findById(booking.paymentId);
    if (paid) return paid;
  }
  return Payment.findOne({ bookingId: booking._id }).sort({ createdAt: -1 });
}

async function isEventOrganizer(user, booking) {
  if (user.role !== USER_ROLES.ORGANIZER) return false;
  const organizer = await Organizer.findOne({
    userId: user._id,
    status: ORGANIZER_STATUSES.APPROVED,
  })
    .select('_id')
    .lean();
  return Boolean(organizer && String(organizer._id) === String(booking.organizerId));
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build the booking list filter for one user. Supports exact status, a view
 * filter (upcoming/completed/cancelled/pending) and text search on the booking
 * reference or the event title snapshot. The userId always comes from the
 * authenticated user, never from the query.
 */
export function buildUserBookingFilter(userId, query = {}, now = new Date()) {
  const conditions = [{ userId }];
  if (query.status) conditions.push({ status: query.status });

  switch (query.filter) {
    case 'upcoming':
      conditions.push({ status: BOOKING_STATUSES.CONFIRMED, 'eventSnapshot.endDate': { $gt: now } });
      break;
    case 'completed':
      conditions.push({ status: BOOKING_STATUSES.CONFIRMED, 'eventSnapshot.endDate': { $lte: now } });
      break;
    case 'cancelled':
      conditions.push({ status: BOOKING_STATUSES.CANCELLED });
      break;
    case 'pending':
      conditions.push({ status: BOOKING_STATUSES.PENDING_PAYMENT });
      break;
    default:
      break;
  }

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), 'i');
    conditions.push({
      $or: [{ bookingRef: pattern }, { 'eventSnapshot.title': pattern }],
    });
  }

  return conditions.length === 1 ? conditions[0] : { $and: conditions };
}

export async function listMyBookings({ user, query }) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 12;
  const filter = buildUserBookingFilter(user._id, query);

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Booking.countDocuments(filter),
  ]);

  return {
    bookings: bookings.map(serializeBookingSummary),
    meta: buildMeta({ page, limit, total }),
  };
}

export async function getBookingDetail({ user, bookingRef }) {
  const booking = await findBookingByRef(bookingRef);
  const isOwner = String(booking.userId) === String(user._id);
  const isAdmin = user.role === USER_ROLES.ADMIN;
  const isOrganizer = !isOwner && !isAdmin && (await isEventOrganizer(user, booking));

  if (!isOwner && !isAdmin && !isOrganizer) {
    throw ApiError.notFound('Booking not found');
  }

  const current = await expireBookingIfDue(booking);

  if (isOrganizer) {
    return { booking: serializeBookingDetail(current, { viewer: 'organizer' }) };
  }

  const payment = await getPaymentForBooking(current);
  return {
    booking: serializeBookingDetail(current, {
      viewer: isAdmin && !isOwner ? 'admin' : 'owner',
      payment,
    }),
  };
}

/** Ticket-facing event data with the complete venue address when available. */
function serializeTicketEvent(booking, event) {
  const base = serializeEvent(booking);
  const venue = event?.venue || {};
  return {
    ...base,
    venue: {
      name: base.venue?.name ?? venue.name ?? null,
      addressLine: venue.addressLine ?? null,
      city: base.venue?.city ?? venue.city ?? null,
      state: venue.state ?? null,
      country: venue.country ?? null,
    },
  };
}

function serializeTicketAttendee(attendee) {
  return {
    name: attendee.name ?? null,
    email: attendee.email ?? null,
    ticketCode: attendee.ticketCode,
  };
}

export async function getBookingTickets({ user, bookingRef }) {
  const booking = await findBookingByRef(bookingRef);
  if (String(booking.userId) !== String(user._id)) {
    throw ApiError.notFound('Booking not found');
  }

  const current = await expireBookingIfDue(booking);
  if (current.status !== BOOKING_STATUSES.CONFIRMED) {
    throw new ApiError(409, 'Tickets are available after payment is confirmed');
  }

  const [payment, event] = await Promise.all([
    getPaymentForBooking(current),
    Event.findById(current.eventId).select('venue').lean(),
  ]);

  const tickets = (current.attendees || [])
    .filter((attendee) => Boolean(attendee.ticketCode))
    .map(serializeTicketAttendee);

  return {
    bookingId: String(current._id),
    bookingRef: current.bookingRef,
    status: current.status,
    confirmedAt: current.confirmedAt ?? null,
    event: serializeTicketEvent(current, event),
    tickets,
    items: serializeItems(current.items),
    ticketCount: itemTotalQuantity(current.items),
    subtotalAmount: current.subtotalAmount,
    discountAmount: current.discountAmount,
    platformFeeAmount: current.platformFeeAmount,
    totalAmount: current.totalAmount,
    currency: current.currency,
    isDemoPayment: payment?.provider === PAYMENT_PROVIDERS.DEMO,
    payment: payment
      ? {
          _id: String(payment._id),
          status: payment.status,
          provider: payment.provider,
          isDemo: payment.provider === PAYMENT_PROVIDERS.DEMO,
          paymentMethod: payment.paymentMethod ?? null,
          amount: payment.amount,
          currency: payment.currency,
          paidAt: payment.paidAt ?? null,
        }
      : null,
  };
}

const TICKET_CODE_PATTERN = /^TKT-[A-Z0-9]{8}$/;

/**
 * Public ticket verification by ticket code (the reference encoded in the QR).
 * Only confirmed bookings with that exact ticket code are valid.
 */
export async function verifyTicketByCode({ ticketCode }) {
  const normalized = String(ticketCode || '').trim().toUpperCase();
  if (!TICKET_CODE_PATTERN.test(normalized)) {
    return { valid: false, ticketCode: normalized || null };
  }

  const booking = await Booking.findOne({
    status: BOOKING_STATUSES.CONFIRMED,
    'attendees.ticketCode': normalized,
  });
  if (!booking) return { valid: false, ticketCode: normalized };

  const attendee = (booking.attendees || []).find((item) => item.ticketCode === normalized);
  if (!attendee) return { valid: false, ticketCode: normalized };

  const [payment, event] = await Promise.all([
    getPaymentForBooking(booking),
    Event.findById(booking.eventId).select('venue').lean(),
  ]);

  return {
    valid: true,
    ticketCode: normalized,
    status: booking.status,
    bookingRef: booking.bookingRef,
    attendeeName: attendee.name ?? null,
    checkedInAt: attendee.checkedInAt ?? null,
    confirmedAt: booking.confirmedAt ?? null,
    ticketCount: itemTotalQuantity(booking.items),
    items: serializeItems(booking.items),
    event: serializeTicketEvent(booking, event),
    isDemoPayment: payment?.provider === PAYMENT_PROVIDERS.DEMO,
    payment: payment
      ? {
          status: payment.status,
          provider: payment.provider,
          isDemo: payment.provider === PAYMENT_PROVIDERS.DEMO,
          paymentMethod: payment.paymentMethod ?? null,
          amount: payment.amount,
          currency: payment.currency,
          paidAt: payment.paidAt ?? null,
        }
      : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Cancellation                                                                */
/* -------------------------------------------------------------------------- */

/**
 * POST /api/bookings/:bookingRef/cancel
 * - PENDING_PAYMENT: release stock + coupon usage -> CANCELLED.
 * - CONFIRMED before event start: -> CANCELLED, release stock (unless the event
 *   was cancelled), flag the successful payment as refundRequired.
 * - After event start, or terminal states: 409.
 */
export async function cancelBooking({ user, bookingRef }) {
  const now = new Date();
  const booking = await findBookingByRef(bookingRef);

  const isOwner = String(booking.userId) === String(user._id);
  const isAdmin = user.role === USER_ROLES.ADMIN;
  if (!isOwner && !isAdmin) {
    throw ApiError.notFound('Booking not found');
  }

  const reason =
    isAdmin && !isOwner
      ? BOOKING_CANCELLATION_REASONS.ADMIN_CANCELLED
      : BOOKING_CANCELLATION_REASONS.USER_CANCELLED;

  if (
    booking.status === BOOKING_STATUSES.PENDING_PAYMENT &&
    booking.expiresAt &&
    booking.expiresAt <= now
  ) {
    await expireBookingById(booking._id, now);
    throw new ApiError(409, 'Reservation has expired');
  }

  if (booking.status === BOOKING_STATUSES.PENDING_PAYMENT) {
    const previous = await Booking.findOneAndUpdate(
      { _id: booking._id, status: BOOKING_STATUSES.PENDING_PAYMENT },
      {
        $set: {
          status: BOOKING_STATUSES.CANCELLED,
          cancelledAt: now,
          cancellationReason: reason,
          couponUsageHeld: false,
        },
      },
      { returnDocument: 'before' }
    );
    if (!previous) throw new ApiError(409, 'Booking can no longer be cancelled');

    await releaseStockForBooking(previous, now);
    if (previous.couponUsageHeld && previous.couponId) {
      await releaseCouponUsage(previous.couponId);
    }

    const updated = await Booking.findById(booking._id);
    await notify({
      userId: updated.userId,
      type: NOTIFICATION_TYPES.BOOKING_CANCELLED,
      title: 'Booking cancelled',
      message: `Your booking ${updated.bookingRef} for ${updated.eventSnapshot?.title ?? 'an event'} was cancelled.`,
      link: `/account/bookings/${updated.bookingRef}`,
      metadata: { bookingRef: updated.bookingRef },
    });

    return { booking: updated, refundRequired: false };
  }

  if (booking.status === BOOKING_STATUSES.CONFIRMED) {
    const event = await Event.findById(booking.eventId).select('status startDate').lean();
    const eventCancelled = event?.status === EVENT_STATUSES.CANCELLED;
    if (event && !eventCancelled && event.startDate <= now) {
      throw new ApiError(409, 'Booking can no longer be cancelled after the event has started');
    }

    const previous = await Booking.findOneAndUpdate(
      { _id: booking._id, status: BOOKING_STATUSES.CONFIRMED },
      {
        $set: {
          status: BOOKING_STATUSES.CANCELLED,
          cancelledAt: now,
          cancellationReason: eventCancelled ? BOOKING_CANCELLATION_REASONS.EVENT_CANCELLED : reason,
        },
      },
      { returnDocument: 'before' }
    );
    if (!previous) throw new ApiError(409, 'Booking can no longer be cancelled');

    if (event && !eventCancelled && event.startDate > now) {
      await releaseItems(previous.eventId, previous.items);
    }

    const payment = await Payment.findOne({
      bookingId: previous._id,
      status: { $in: ['SUCCEEDED', 'PARTIALLY_REFUNDED'] },
    });
    let refundRequired = Boolean(payment);
    if (payment) {
      await Payment.updateOne({ _id: payment._id }, { $set: { refundRequired: true } });
      refundRequired = true;
    }

    const updated = await Booking.findById(booking._id);
    await notify({
      userId: updated.userId,
      type: NOTIFICATION_TYPES.BOOKING_CANCELLED,
      title: 'Booking cancelled',
      message: refundRequired
        ? `Your booking ${updated.bookingRef} was cancelled. A refund is pending.`
        : `Your booking ${updated.bookingRef} was cancelled.`,
      link: `/account/bookings/${updated.bookingRef}`,
      metadata: { bookingRef: updated.bookingRef, refundRequired },
    });

    return { booking: updated, refundRequired };
  }

  throw new ApiError(409, 'Booking can no longer be cancelled');
}

/* -------------------------------------------------------------------------- */
/* Ticket confirmation helpers (shared with payment.service)                   */
/* -------------------------------------------------------------------------- */

/** Build attendees with fresh unique ticket codes for a booking confirmation. */
export function buildTicketAttendees(booking) {
  const count = itemTotalQuantity(booking.items);
  const source = booking.attendees || [];
  const used = new Set();
  const attendees = [];

  for (let index = 0; index < count; index += 1) {
    const existing = source[index];
    let code;
    do {
      code = generateTicketCode();
    } while (used.has(code));
    used.add(code);

    const attendee = {
      name: existing?.name || source[0]?.name || 'Guest',
      ...(existing?.email ? { email: existing.email } : {}),
      ticketCode: code,
    };
    attendees.push(attendee);
  }

  return attendees;
}

/**
 * Conditional booking confirmation with ticket generation.
 * `filter` must include the expected status (and expiry condition); the
 * conditional update is the "confirm exactly once" guard. Retries on a rare
 * ticket code collision.
 */
export async function conditionalConfirm(
  bookingId,
  filter,
  setFields,
  now = new Date(),
  unsetFields = null
) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const booking = await Booking.findOne({ _id: bookingId, ...filter });
    if (!booking) return null;

    const attendees = buildTicketAttendees(booking);
    const update = {
      $set: {
        status: BOOKING_STATUSES.CONFIRMED,
        confirmedAt: now,
        attendees,
        ...setFields,
      },
    };
    if (unsetFields) update.$unset = unsetFields;

    try {
      const updated = await Booking.findOneAndUpdate({ _id: bookingId, ...filter }, update, {
        returnDocument: 'after',
      });
      return updated;
    } catch (error) {
      if (error?.code === 11000) {
        const keyText = JSON.stringify(error.keyPattern || error.keyValue || {});
        if (keyText.includes('ticketCode')) continue;
      }
      throw error;
    }
  }
  throw new Error('Could not generate unique ticket codes');
}

export async function notifyBookingConfirmed(booking) {
  await notify({
    userId: booking.userId,
    type: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
    title: 'Booking confirmed',
    message: `Your booking ${booking.bookingRef} for ${booking.eventSnapshot?.title ?? 'an event'} is confirmed.`,
    link: `/account/bookings/${booking.bookingRef}`,
    metadata: { bookingRef: booking.bookingRef, eventId: String(booking.eventId) },
  });
}
