import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';
import {
  User,
  Organizer,
  Event,
  Booking,
  Payment,
  Review,
  Notification,
  Coupon,
} from '../src/models/index.js';

const { ObjectId } = mongoose.Types;
const newId = () => new ObjectId();
const minute = 60 * 1000;
const hour = 60 * minute;
const day = 24 * hour;
const futureDate = (days = 7) => new Date(Date.now() + days * day);
const pastDate = (days = 1) => new Date(Date.now() - days * day);

let uniqueCounter = 0;
const uniq = () => {
  uniqueCounter += 1;
  return `${Date.now().toString(36)}${uniqueCounter}`;
};

function randomBookingRef() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `BT-${code}`;
}

async function captureError(promise, label) {
  let error;
  try {
    await promise;
  } catch (err) {
    error = err;
  }
  expect(error, `${label}: expected the operation to fail`).toBeDefined();
  return error;
}

async function expectValidationError(promise, expectedPath, label = 'validation') {
  const error = await captureError(promise, label);
  expect(error.name, `${label}: expected ValidationError, got ${error.name}: ${error.message}`).toBe(
    'ValidationError'
  );
  if (expectedPath) {
    expect(Object.keys(error.errors), `${label}: unexpected validation error paths`).toContain(
      expectedPath
    );
  }
  return error;
}

async function expectDuplicateKeyError(promise, label = 'duplicate key') {
  const error = await captureError(promise, label);
  expect(error.code, `${label}: expected duplicate key error 11000, got ${error.name}: ${error.message}`).toBe(11000);
  return error;
}

const makeUserData = (overrides = {}) => ({
  name: 'Aarav Sharma',
  email: `user-${uniq()}@example.com`,
  passwordHash: '$2b$12$abcdefghijklmnopqrstuvABCDEFGHIJKLMNOPQRSTUVWXYZ012345',
  ...overrides,
});

function makeEventData(organizerId = newId(), overrides = {}) {
  const startDate = futureDate(7);
  const endDate = new Date(startDate.getTime() + 3 * hour);
  return {
    organizerId,
    title: 'Sunburn Arena 2027',
    slug: `sunburn-arena-${uniq()}`,
    description: 'A full-day music experience with live performances and food stalls.',
    category: 'MUSIC',
    tags: ['music', 'festival'],
    coverImageUrl: 'https://cdn.example.com/events/cover.jpg',
    galleryImageUrls: ['https://cdn.example.com/events/gallery-1.jpg'],
    venue: {
      name: 'Jio World Garden',
      addressLine: 'BKC',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
    },
    isOnline: false,
    startDate,
    endDate,
    timezone: 'Asia/Kolkata',
    ticketTypes: [
      {
        name: 'General',
        description: 'Standard entry',
        price: 149900,
        quantityTotal: 500,
        maxPerBooking: 6,
        salesStartAt: pastDate(1),
        salesEndAt: new Date(startDate.getTime() - hour),
      },
    ],
    ...overrides,
  };
}

function makeBookingData(overrides = {}) {
  const startDate = futureDate(10);
  return {
    bookingRef: randomBookingRef(),
    userId: newId(),
    eventId: newId(),
    organizerId: newId(),
    eventSnapshot: {
      title: 'Sunburn Arena 2027',
      slug: 'sunburn-arena-2027',
      coverImageUrl: 'https://cdn.example.com/events/cover.jpg',
      startDate,
      endDate: new Date(startDate.getTime() + 3 * hour),
      venue: { name: 'Jio World Garden', city: 'Mumbai' },
      timezone: 'Asia/Kolkata',
    },
    items: [
      {
        ticketTypeId: newId(),
        name: 'General',
        unitPrice: 149900,
        quantity: 2,
        subtotal: 299800,
      },
    ],
    subtotalAmount: 299800,
    discountAmount: 29980,
    platformFeeAmount: 0,
    totalAmount: 269820,
    currency: 'INR',
    couponCode: 'WELCOME10',
    status: 'PENDING_PAYMENT',
    expiresAt: new Date(Date.now() + 10 * minute),
    ...overrides,
  };
}

function makePaymentData(overrides = {}) {
  return {
    bookingId: newId(),
    userId: newId(),
    organizerId: newId(),
    amount: 269820,
    currency: 'INR',
    ...overrides,
  };
}

function makeReviewData(overrides = {}) {
  return {
    eventId: newId(),
    organizerId: newId(),
    userId: newId(),
    bookingId: newId(),
    rating: 5,
    title: 'Great night',
    comment: 'Sound and organization were excellent.',
    ...overrides,
  };
}

function makeNotificationData(overrides = {}) {
  return {
    userId: newId(),
    type: 'BOOKING_CONFIRMED',
    title: 'Your tickets are confirmed',
    message: '2 tickets for Sunburn Arena 2027 are ready.',
    link: '/account/bookings/BT-7K3M9Q',
    ...overrides,
  };
}

function makeCouponData(createdBy = newId(), overrides = {}) {
  return {
    code: `SAVE-${uniq()}`.toUpperCase(),
    description: '10% off up to 500',
    ownerType: 'PLATFORM',
    createdBy,
    discountType: 'PERCENT',
    discountValue: 10,
    maxDiscountAmount: 50000,
    minOrderAmount: 0,
    scope: 'ALL_EVENTS',
    maxTotalUses: 500,
    maxUsesPerUser: 1,
    validFrom: pastDate(1),
    validUntil: futureDate(30),
    ...overrides,
  };
}

function findIndex(indexes, key) {
  const target = JSON.stringify(key);
  return indexes.find((index) => JSON.stringify(index.key) === target);
}

beforeAll(async () => {
  await startTestDb();
  await Promise.all([
    User.init(),
    Organizer.init(),
    Event.init(),
    Booking.init(),
    Payment.init(),
    Review.init(),
    Notification.init(),
    Coupon.init(),
  ]);
}, 180_000);

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

describe('User model', () => {
  it('creates a user with approved defaults and timestamps', async () => {
    const user = await User.create(makeUserData({ name: '  Aarav Sharma  ', email: ' Aarav@Example.COM ' }));

    expect(user.name).toBe('Aarav Sharma');
    expect(user.email).toBe('aarav@example.com');
    expect(user.role).toBe('USER');
    expect(user.isActive).toBe(true);
    expect(user.isEmailVerified).toBe(false);
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });

  it('hides secret fields by default', async () => {
    const user = await User.create(makeUserData());

    const found = await User.findById(user._id);
    expect(found.passwordHash).toBeUndefined();
    expect(found.refreshTokenHash).toBeUndefined();
    expect(found.passwordResetTokenHash).toBeUndefined();

    const withSecrets = await User.findById(user._id).select(
      '+passwordHash +refreshTokenHash +refreshTokenExpiresAt +passwordResetTokenHash +passwordResetExpiresAt'
    );
    expect(withSecrets.passwordHash).toBeDefined();
  });

  it('validates fields and enforces the unique email index', async () => {
    await expectValidationError(User.create(makeUserData({ name: 'A' })), 'name');
    await expectValidationError(User.create(makeUserData({ email: 'not-an-email' })), 'email');
    await expectValidationError(User.create(makeUserData({ phone: '123' })), 'phone');
    await expectValidationError(User.create(makeUserData({ avatarUrl: 'javascript:alert(1)' })), 'avatarUrl');
    await expectValidationError(User.create(makeUserData({ role: 'SUPERADMIN' })), 'role');

    const existing = await User.create(makeUserData({ email: 'same@example.com' }));
    expect(existing.email).toBe('same@example.com');
    await expectDuplicateKeyError(User.create(makeUserData({ email: 'SAME@example.com' })));
  });
});

describe('Organizer model', () => {
  const makeOrganizerData = (overrides = {}) => ({
    userId: newId(),
    organizationName: 'Nova Live',
    slug: `nova-live-${uniq()}`,
    bio: 'Independent music promoter',
    logoUrl: 'https://cdn.example.com/logos/nova.png',
    website: 'https://novalive.example.com',
    contactEmail: 'hello@novalive.example.com',
    contactPhone: '+919876543210',
    ...overrides,
  });

  it('creates an organizer profile with PENDING status by default', async () => {
    const organizer = await Organizer.create(makeOrganizerData({ slug: 'Nova-Live' }));

    expect(organizer.status).toBe('PENDING');
    expect(organizer.slug).toBe('nova-live');
    expect(organizer.commissionRate).toBe(0);
    expect(organizer.createdAt).toBeInstanceOf(Date);
  });

  it('validates required fields, URLs and enums', async () => {
    await expectValidationError(Organizer.create(makeOrganizerData({ contactEmail: 'bad' })), 'contactEmail');
    await expectValidationError(
      Organizer.create(makeOrganizerData({ website: 'ftp://novalive.example.com' })),
      'website'
    );
    await expectValidationError(Organizer.create(makeOrganizerData({ status: 'ACTIVE' })), 'status');
    await expectValidationError(Organizer.create(makeOrganizerData({ commissionRate: 150 })), 'commissionRate');
  });

  it('allows only one profile per user and unique slugs', async () => {
    const userId = newId();
    await Organizer.create(makeOrganizerData({ userId }));

    await expectDuplicateKeyError(Organizer.create(makeOrganizerData({ userId })));
    await Organizer.create(makeOrganizerData({ slug: 'fixed-slug' }));
    await expectDuplicateKeyError(Organizer.create(makeOrganizerData({ slug: 'fixed-slug' })));
    await Organizer.create(makeOrganizerData({ slug: 'other-slug' }));
    await expectDuplicateKeyError(Organizer.create(makeOrganizerData({ slug: 'other-slug' })));
  });
});

describe('Event model', () => {
  it('creates a draft event with embedded tiers and approved defaults', async () => {
    const event = await Event.create(makeEventData());

    expect(event.status).toBe('DRAFT');
    expect(event.isOnline).toBe(false);
    expect(event.isFeatured).toBe(false);
    expect(event.timezone).toBe('Asia/Kolkata');
    expect(event.ratingAverage).toBe(0);
    expect(event.ratingCount).toBe(0);
    expect(event.totalSold).toBe(0);
    expect(event.tags).toEqual(['music', 'festival']);
    expect(event.ticketTypes).toHaveLength(1);
    expect(event.ticketTypes[0]._id).toBeInstanceOf(ObjectId);
    expect(event.ticketTypes[0].currency).toBe('INR');
    expect(event.ticketTypes[0].quantitySold).toBe(0);
    expect(event.ticketTypes[0].maxPerBooking).toBe(6);
    expect(event.ticketTypes[0].isActive).toBe(true);
    expect(event.venue.city).toBe('Mumbai');
    expect(event.createdAt).toBeInstanceOf(Date);
  });

  it('allows a draft without ticket tiers but requires a tier before review', async () => {
    const draft = await Event.create(makeEventData(newId(), { ticketTypes: [] }));
    expect(draft.ticketTypes).toEqual([]);

    await expectValidationError(
      Event.create(makeEventData(newId(), { ticketTypes: [], status: 'PENDING_REVIEW' })),
      'ticketTypes'
    );
  });

  it('validates core fields and URLs', async () => {
    await expectValidationError(Event.create(makeEventData(newId(), { category: 'GAMING' })), 'category');
    await expectValidationError(Event.create(makeEventData(newId(), { title: 'Hi' })), 'title');
    await expectValidationError(Event.create(makeEventData(newId(), { description: 'Too short' })), 'description');
    await expectValidationError(
      Event.create(makeEventData(newId(), { coverImageUrl: 'not-a-url' })),
      'coverImageUrl'
    );
    await expectValidationError(
      Event.create(makeEventData(newId(), { galleryImageUrls: ['ok.com/no-scheme'] })),
      'galleryImageUrls'
    );
    await expectValidationError(
      Event.create(
        makeEventData(newId(), {
          tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'],
        })
      ),
      'tags'
    );
  });

  it('rejects endDate that is not after startDate', async () => {
    const startDate = futureDate(7);
    await expectValidationError(
      Event.create(makeEventData(newId(), { startDate, endDate: startDate })),
      'endDate'
    );
  });

  it('requires onlineUrl when the event is online', async () => {
    await expectValidationError(
      Event.create(makeEventData(newId(), { isOnline: true })),
      'onlineUrl'
    );

    const online = await Event.create(
      makeEventData(newId(), { isOnline: true, onlineUrl: 'https://stream.example.com/live' })
    );
    expect(online.onlineUrl).toBe('https://stream.example.com/live');
  });

  it('validates ticket tier rules', async () => {
    const base = makeEventData();
    const tier = base.ticketTypes[0];

    // Sales window checks
    await expectValidationError(
      Event.create(
        makeEventData(newId(), {
          ticketTypes: [{ ...tier, salesEndAt: new Date(base.startDate.getTime() + hour) }],
        })
      ),
      'ticketTypes.0.salesEndAt'
    );
    await expectValidationError(
      Event.create(
        makeEventData(newId(), {
          ticketTypes: [{ ...tier, salesStartAt: base.startDate, salesEndAt: new Date(base.startDate.getTime() - hour) }],
        })
      ),
      'ticketTypes.0.salesEndAt'
    );

    // Duplicate names inside one event (case-insensitive)
    await expectValidationError(
      Event.create(makeEventData(newId(), { ticketTypes: [tier, { ...tier, name: 'general' }] })),
      'ticketTypes.1.name'
    );

    // Mixed currencies
    await expectValidationError(
      Event.create(makeEventData(newId(), { ticketTypes: [tier, { ...tier, name: 'VIP', currency: 'USD' }] })),
      'ticketTypes.1.currency'
    );

    // Stock cannot exceed capacity
    await expectValidationError(
      Event.create(
        makeEventData(newId(), {
          ticketTypes: [{ ...tier, quantityTotal: 100, quantitySold: 150 }],
        })
      ),
      'ticketTypes.0.quantitySold'
    );

    // Money must be an integer in minor units
    await expectValidationError(
      Event.create(makeEventData(newId(), { ticketTypes: [{ ...tier, price: 149.5 }] })),
      'ticketTypes.0.price'
    );
    await expectValidationError(
      Event.create(makeEventData(newId(), { ticketTypes: [{ ...tier, price: -1 }] })),
      'ticketTypes.0.price'
    );

    // Free tier is allowed
    const freeEvent = await Event.create(
      makeEventData(newId(), { ticketTypes: [{ ...tier, name: 'Free Entry', price: 0 }] })
    );
    expect(freeEvent.ticketTypes[0].price).toBe(0);
  });

  it('enforces a unique slug', async () => {
    const slug = `unique-event-${uniq()}`;
    await Event.create(makeEventData(newId(), { slug }));
    await expectDuplicateKeyError(Event.create(makeEventData(newId(), { slug })));
  });
});

describe('Booking model', () => {
  it('creates a pending booking with snapshot, items and approved defaults', async () => {
    const booking = await Booking.create(makeBookingData({ bookingRef: 'bt-7k3m9q' }));

    expect(booking.bookingRef).toBe('BT-7K3M9Q');
    expect(booking.status).toBe('PENDING_PAYMENT');
    expect(booking.attendees).toEqual([]);
    expect(booking.couponUsageHeld).toBe(false);
    expect(booking.expiresAt).toBeInstanceOf(Date);
    expect(booking.eventSnapshot.title).toBe('Sunburn Arena 2027');
    expect(booking.items[0].subtotal).toBe(299800);
    expect(booking.createdAt).toBeInstanceOf(Date);
  });

  it('defaults discount and fee to zero and accepts a zero-total booking', async () => {
    const data = makeBookingData({
      discountAmount: undefined,
      platformFeeAmount: undefined,
      totalAmount: 299800,
      couponCode: undefined,
    });
    const booking = await Booking.create(data);

    expect(booking.discountAmount).toBe(0);
    expect(booking.platformFeeAmount).toBe(0);
    expect(booking.totalAmount).toBe(299800);

    const freeBooking = await Booking.create(
      makeBookingData({
        items: [{ ticketTypeId: newId(), name: 'Free Entry', unitPrice: 0, quantity: 1, subtotal: 0 }],
        subtotalAmount: 0,
        discountAmount: 0,
        platformFeeAmount: 0,
        totalAmount: 0,
      })
    );
    expect(freeBooking.totalAmount).toBe(0);
  });

  it('validates amounts, items, reference and expiry', async () => {
    await expectValidationError(Booking.create(makeBookingData({ totalAmount: 100 })), 'totalAmount');
    await expectValidationError(
      Booking.create(
        makeBookingData({
          discountAmount: 400000,
          totalAmount: 0,
        })
      ),
      'discountAmount'
    );
    await expectValidationError(Booking.create(makeBookingData({ expiresAt: undefined })), 'expiresAt');
    await expectValidationError(Booking.create(makeBookingData({ items: [] })), 'items');
    await expectValidationError(Booking.create(makeBookingData({ bookingRef: 'XX-123' })), 'bookingRef');
    await expectValidationError(Booking.create(makeBookingData({ status: 'PAID' })), 'status');
    await expectValidationError(Booking.create(makeBookingData({ idempotencyKey: 'short' })), 'idempotencyKey');

    const wrongItemSubtotal = makeBookingData();
    wrongItemSubtotal.items[0].subtotal = 1000;
    await expectValidationError(Booking.create(wrongItemSubtotal), 'items.0.subtotal');
  });

  it('enforces unique bookingRef and per-user idempotency keys', async () => {
    const first = await Booking.create(makeBookingData({ bookingRef: 'BT-AAAAAA' }));
    await expectDuplicateKeyError(Booking.create(makeBookingData({ bookingRef: 'BT-AAAAAA' })));

    const userId = newId();
    await Booking.create(makeBookingData({ userId, idempotencyKey: 'idem-key-0001' }));
    await expectDuplicateKeyError(
      Booking.create(makeBookingData({ userId, idempotencyKey: 'idem-key-0001' }))
    );

    // Same idempotency key for another user is allowed
    await Booking.create(makeBookingData({ userId: newId(), idempotencyKey: 'idem-key-0001' }));

    // Bookings without an idempotency key are not limited by the partial index
    const noKeyUser = newId();
    await Booking.create(makeBookingData({ userId: noKeyUser }));
    await Booking.create(makeBookingData({ userId: noKeyUser }));
    expect(first.bookingRef).toBe('BT-AAAAAA');
  });

  it('enforces globally unique attendee ticket codes when present', async () => {
    const withTicket = (bookingRef, ticketCode) =>
      makeBookingData({
        bookingRef,
        status: 'CONFIRMED',
        confirmedAt: new Date(),
        attendees: [{ name: 'Aarav Sharma', email: 'aarav@example.com', ticketCode }],
      });

    const confirmed = await Booking.create(withTicket('BT-TKT001', 'TKT-ABC123'));
    expect(confirmed.attendees[0].ticketCode).toBe('TKT-ABC123');

    await expectDuplicateKeyError(Booking.create(withTicket('BT-TKT002', 'TKT-ABC123')));
    await Booking.create(withTicket('BT-TKT003', 'TKT-XYZ789'));
  });
});

describe('Payment model', () => {
  it('creates a payment with approved defaults and hidden webhook ids', async () => {
    const payment = await Payment.create(makePaymentData());

    expect(payment.provider).toBe('STRIPE');
    expect(payment.status).toBe('REQUIRES_PAYMENT');
    expect(payment.amountRefunded).toBe(0);
    expect(payment.refunds).toEqual([]);
    expect(payment.currency).toBe('INR');
    expect(payment.createdAt).toBeInstanceOf(Date);

    const found = await Payment.findById(payment._id);
    expect(found.processedWebhookEventIds).toBeUndefined();

    const withWebhookIds = await Payment.findById(payment._id).select('+processedWebhookEventIds');
    expect(withWebhookIds.processedWebhookEventIds).toEqual([]);
  });

  it('validates amounts, enums and embedded refunds', async () => {
    await expectValidationError(
      Payment.create(makePaymentData({ amountRefunded: 300000 })),
      'amountRefunded'
    );
    await expectValidationError(Payment.create(makePaymentData({ status: 'PAID' })), 'status');
    await expectValidationError(Payment.create(makePaymentData({ provider: 'PAYPAL' })), 'provider');
    await expectValidationError(Payment.create(makePaymentData({ amount: 10.5 })), 'amount');

    const refunded = await Payment.create(
      makePaymentData({
        status: 'REFUNDED',
        amountRefunded: 269820,
        refunds: [
          {
            providerRefundId: 're_test_123',
            amount: 269820,
            reason: 'Event cancelled',
            status: 'SUCCEEDED',
            createdBy: newId(),
          },
        ],
      })
    );
    expect(refunded.refunds[0].providerRefundId).toBe('re_test_123');
    expect(refunded.amountRefunded).toBe(269820);

    await expectValidationError(
      Payment.create(
        makePaymentData({
          refunds: [{ providerRefundId: 're_1', amount: 269820, status: 'DONE' }],
        })
      ),
      'refunds.0.status'
    );
  });

  it('enforces the partial unique index on providerPaymentIntentId', async () => {
    await Payment.create(makePaymentData());
    await Payment.create(makePaymentData());

    await Payment.create(makePaymentData({ providerPaymentIntentId: 'pi_test_001' }));
    await expectDuplicateKeyError(
      Payment.create(makePaymentData({ providerPaymentIntentId: 'pi_test_001' }))
    );
    await Payment.create(makePaymentData({ providerPaymentIntentId: 'pi_test_002' }));
  });
});

describe('Review model', () => {
  it('creates a review with defaults and reply support', async () => {
    const review = await Review.create(makeReviewData());

    expect(review.status).toBe('PUBLISHED');
    expect(review.isEdited).toBe(false);
    expect(review.rating).toBe(5);
    expect(review.createdAt).toBeInstanceOf(Date);

    const replied = await Review.create(
      makeReviewData({
        organizerReply: { text: 'Thank you for joining us!' },
      })
    );
    expect(replied.organizerReply.text).toBe('Thank you for joining us!');
    expect(replied.organizerReply.repliedAt).toBeInstanceOf(Date);
  });

  it('validates rating, comment, reply and unique bookingId', async () => {
    await expectValidationError(Review.create(makeReviewData({ rating: 0 })), 'rating');
    await expectValidationError(Review.create(makeReviewData({ rating: 6 })), 'rating');
    await expectValidationError(Review.create(makeReviewData({ rating: 4.5 })), 'rating');
    await expectValidationError(Review.create(makeReviewData({ comment: 'hey' })), 'comment');
    await expectValidationError(Review.create(makeReviewData({ status: 'DELETED' })), 'status');
    await expectValidationError(
      Review.create(makeReviewData({ organizerReply: { text: 'ok' } })),
      'organizerReply.text'
    );

    const bookingId = newId();
    await Review.create(makeReviewData({ bookingId }));
    await expectDuplicateKeyError(Review.create(makeReviewData({ bookingId })));
  });
});

describe('Notification model', () => {
  it('creates an unread notification with defaults', async () => {
    const notification = await Notification.create(makeNotificationData());

    expect(notification.isRead).toBe(false);
    expect(notification.readAt).toBeUndefined();
    expect(notification.link).toBe('/account/bookings/BT-7K3M9Q');
    expect(notification.createdAt).toBeInstanceOf(Date);
  });

  it('validates type, title and message limits', async () => {
    await expectValidationError(Notification.create(makeNotificationData({ type: 'UNKNOWN' })), 'type');
    await expectValidationError(Notification.create(makeNotificationData({ title: 'x'.repeat(121) })), 'title');
    await expectValidationError(Notification.create(makeNotificationData({ message: 'x'.repeat(501) })), 'message');
  });

  it('accepts every approved notification type', async () => {
    const types = [
      'BOOKING_CONFIRMED',
      'BOOKING_CANCELLED',
      'BOOKING_EXPIRED',
      'PAYMENT_SUCCEEDED',
      'PAYMENT_FAILED',
      'REFUND_PROCESSED',
      'EVENT_CANCELLED',
      'EVENT_REMINDER',
      'EVENT_COMPLETED',
      'ORGANIZER_APPROVED',
      'ORGANIZER_REJECTED',
      'ORGANIZER_SUSPENDED',
      'EVENT_APPROVED',
      'EVENT_REJECTED',
      'REVIEW_REPLY',
      'SYSTEM',
    ];

    for (const type of types) {
      const notification = await Notification.create(makeNotificationData({ type }));
      expect(notification.type).toBe(type);
    }
  });
});

describe('Coupon model', () => {
  it('creates a platform percentage coupon with defaults', async () => {
    const coupon = await Coupon.create(
      makeCouponData(newId(), { code: ' welcome10 ', ownerType: undefined, scope: undefined })
    );

    expect(coupon.code).toBe('WELCOME10');
    expect(coupon.ownerType).toBe('PLATFORM');
    expect(coupon.organizerId).toBeNull();
    expect(coupon.scope).toBe('ALL_EVENTS');
    expect(coupon.minOrderAmount).toBe(0);
    expect(coupon.maxUsesPerUser).toBe(1);
    expect(coupon.usedCount).toBe(0);
    expect(coupon.isActive).toBe(true);
    expect(coupon.createdAt).toBeInstanceOf(Date);
  });

  it('supports fixed discounts and organizer-scoped coupons', async () => {
    const organizerId = newId();
    const fixed = await Coupon.create(
      makeCouponData(newId(), { discountType: 'FIXED', discountValue: 50000, maxDiscountAmount: undefined })
    );
    expect(fixed.discountType).toBe('FIXED');
    expect(fixed.discountValue).toBe(50000);

    const organizerCoupon = await Coupon.create(
      makeCouponData(newId(), {
        ownerType: 'ORGANIZER',
        organizerId,
        scope: 'SELECTED_EVENTS',
        applicableEventIds: [newId(), newId()],
        applicableCategories: ['MUSIC'],
        maxTotalUses: null,
      })
    );
    expect(organizerCoupon.ownerType).toBe('ORGANIZER');
    expect(organizerCoupon.organizerId.equals(organizerId)).toBe(true);
    expect(organizerCoupon.applicableEventIds).toHaveLength(2);
    expect(organizerCoupon.maxTotalUses).toBeNull();
  });

  it('validates discount rules, scope, organizer and validity dates', async () => {
    await expectValidationError(
      Coupon.create(makeCouponData(newId(), { maxDiscountAmount: undefined })),
      'maxDiscountAmount'
    );
    await expectValidationError(Coupon.create(makeCouponData(newId(), { discountValue: 91 })), 'discountValue');
    await expectValidationError(
      Coupon.create(makeCouponData(newId(), { discountType: 'FIXED', discountValue: 10_000_001 })),
      'discountValue'
    );
    await expectValidationError(Coupon.create(makeCouponData(newId(), { discountValue: 10.5 })), 'discountValue');
    await expectValidationError(
      Coupon.create(makeCouponData(newId(), { ownerType: 'ORGANIZER' })),
      'organizerId'
    );
    await expectValidationError(
      Coupon.create(makeCouponData(newId(), { scope: 'SELECTED_EVENTS' })),
      'scope'
    );
    await expectValidationError(
      Coupon.create(
        makeCouponData(newId(), {
          ownerType: 'ORGANIZER',
          organizerId: newId(),
          scope: 'SELECTED_EVENTS',
        })
      ),
      'applicableEventIds'
    );
    await expectValidationError(
      Coupon.create(makeCouponData(newId(), { validFrom: pastDate(1), validUntil: pastDate(5) })),
      'validUntil'
    );
    await expectValidationError(Coupon.create(makeCouponData(newId(), { maxTotalUses: 0 })), 'maxTotalUses');
    await expectValidationError(Coupon.create(makeCouponData(newId(), { maxTotalUses: 2, usedCount: 3 })), 'usedCount');
    await expectValidationError(Coupon.create(makeCouponData(newId(), { code: 'AB' })), 'code');
  });

  it('enforces a unique coupon code', async () => {
    const code = `ONCE-${uniq()}`.toUpperCase();
    await Coupon.create(makeCouponData(newId(), { code }));
    await expectDuplicateKeyError(Coupon.create(makeCouponData(newId(), { code })));
  });
});

describe('indexes', () => {
  it('creates the approved unique, partial and query indexes', async () => {
    const userIndexes = await User.collection.indexes();
    expect(findIndex(userIndexes, { email: 1 })?.unique).toBe(true);

    const organizerIndexes = await Organizer.collection.indexes();
    expect(findIndex(organizerIndexes, { userId: 1 })?.unique).toBe(true);
    expect(findIndex(organizerIndexes, { slug: 1 })?.unique).toBe(true);
    expect(findIndex(organizerIndexes, { status: 1 })).toBeDefined();

    const eventIndexes = await Event.collection.indexes();
    expect(findIndex(eventIndexes, { slug: 1 })?.unique).toBe(true);
    expect(findIndex(eventIndexes, { status: 1, startDate: 1 })).toBeDefined();
    expect(findIndex(eventIndexes, { organizerId: 1, status: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(eventIndexes, { category: 1, status: 1, startDate: 1 })).toBeDefined();
    expect(findIndex(eventIndexes, { 'venue.city': 1, status: 1, startDate: 1 })).toBeDefined();
    expect(eventIndexes.some((index) => index.key._fts === 'text')).toBe(true);
    expect(findIndex(eventIndexes, { isFeatured: 1, status: 1, startDate: 1 })).toBeDefined();

    const bookingIndexes = await Booking.collection.indexes();
    expect(findIndex(bookingIndexes, { bookingRef: 1 })?.unique).toBe(true);
    const idempotencyIndex = findIndex(bookingIndexes, { userId: 1, idempotencyKey: 1 });
    expect(idempotencyIndex?.unique).toBe(true);
    expect(idempotencyIndex?.partialFilterExpression).toEqual({ idempotencyKey: { $type: 'string' } });
    expect(findIndex(bookingIndexes, { userId: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(bookingIndexes, { eventId: 1, status: 1 })).toBeDefined();
    expect(findIndex(bookingIndexes, { organizerId: 1, createdAt: -1 })).toBeDefined();
    const expiryIndex = findIndex(bookingIndexes, { status: 1, expiresAt: 1 });
    expect(expiryIndex?.partialFilterExpression).toEqual({ status: 'PENDING_PAYMENT' });
    expect(findIndex(bookingIndexes, { paymentId: 1 })).toBeDefined();
    const ticketCodeIndex = findIndex(bookingIndexes, { 'attendees.ticketCode': 1 });
    expect(ticketCodeIndex?.unique).toBe(true);
    expect(findIndex(bookingIndexes, { createdAt: -1 })).toBeDefined();

    const paymentIndexes = await Payment.collection.indexes();
    const intentIndex = findIndex(paymentIndexes, { providerPaymentIntentId: 1 });
    expect(intentIndex?.unique).toBe(true);
    expect(intentIndex?.partialFilterExpression).toEqual({
      providerPaymentIntentId: { $type: 'string' },
    });
    expect(findIndex(paymentIndexes, { bookingId: 1, status: 1 })).toBeDefined();
    expect(findIndex(paymentIndexes, { userId: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(paymentIndexes, { organizerId: 1, status: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(paymentIndexes, { status: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(paymentIndexes, { 'refunds.providerRefundId': 1 })?.unique).toBe(true);

    const reviewIndexes = await Review.collection.indexes();
    expect(findIndex(reviewIndexes, { bookingId: 1 })?.unique).toBe(true);
    expect(findIndex(reviewIndexes, { eventId: 1, status: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(reviewIndexes, { userId: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(reviewIndexes, { organizerId: 1, status: 1 })).toBeDefined();

    const notificationIndexes = await Notification.collection.indexes();
    expect(findIndex(notificationIndexes, { userId: 1, isRead: 1, createdAt: -1 })).toBeDefined();
    expect(findIndex(notificationIndexes, { userId: 1, createdAt: -1 })).toBeDefined();

    const couponIndexes = await Coupon.collection.indexes();
    expect(findIndex(couponIndexes, { code: 1 })?.unique).toBe(true);
    expect(findIndex(couponIndexes, { organizerId: 1, isActive: 1 })).toBeDefined();
    expect(findIndex(couponIndexes, { isActive: 1, validFrom: 1, validUntil: 1 })).toBeDefined();
  });
});
