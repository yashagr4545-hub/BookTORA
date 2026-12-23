import { BOOKING_STATUSES } from '../config/constants.js';
import { Booking, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { toSafeUser } from '../utils/safeUser.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { serializeBookingSummary } from './booking.service.js';

const EDITABLE_PROFILE_FIELDS = Object.freeze(['name', 'phone', 'avatarUrl']);

export async function getProfile(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  return toSafeUser(user);
}

export async function updateProfile(userId, updates) {
  const fields = {};
  for (const key of EDITABLE_PROFILE_FIELDS) {
    if (updates[key] !== undefined) {
      fields[key] = updates[key];
    }
  }

  if (Object.keys(fields).length === 0) {
    throw ApiError.badRequest('At least one field is required');
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: fields },
    { returnDocument: 'after', runValidators: true }
  );

  if (!user) {
    throw ApiError.notFound('User not found');
  }

  return toSafeUser(user);
}

const PROFILE_FIELDS = [
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone number' },
  { key: 'avatarUrl', label: 'Profile photo' },
  { key: 'isEmailVerified', label: 'Email verification' },
];

/** Profile completeness based on the fields the current schema supports. */
export function computeProfileCompletion(user) {
  const missing = PROFILE_FIELDS.filter(({ key }) => {
    const value = user[key];
    if (typeof value === 'boolean') return !value;
    return value === undefined || value === null || String(value).trim() === '';
  }).map(({ key, label }) => ({ key, label }));

  const total = PROFILE_FIELDS.length;
  const completed = total - missing.length;
  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
    missing,
  };
}

/**
 * User dashboard statistics. All counts come from the user's own booking
 * records. Upcoming/completed are CONFIRMED bookings split by the event end
 * date snapshot.
 */
export async function getDashboardStats(userId) {
  const now = new Date();
  const [user, totalBookings, upcomingEvents, completedEvents, cancelledBookings, pendingBookings, recent] =
    await Promise.all([
      User.findById(userId),
      Booking.countDocuments({ userId }),
      Booking.countDocuments({
        userId,
        status: BOOKING_STATUSES.CONFIRMED,
        'eventSnapshot.endDate': { $gt: now },
      }),
      Booking.countDocuments({
        userId,
        status: BOOKING_STATUSES.CONFIRMED,
        'eventSnapshot.endDate': { $lte: now },
      }),
      Booking.countDocuments({ userId, status: BOOKING_STATUSES.CANCELLED }),
      Booking.countDocuments({ userId, status: BOOKING_STATUSES.PENDING_PAYMENT }),
      Booking.find({ userId }).sort({ createdAt: -1 }).limit(5),
    ]);

  if (!user) {
    throw ApiError.notFound('User not found');
  }

  return {
    stats: {
      totalBookings,
      upcomingEvents,
      completedEvents,
      cancelledBookings,
      pendingBookings,
    },
    profileCompletion: computeProfileCompletion(user),
    recentBookings: recent.map(serializeBookingSummary),
  };
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  const matches = await verifyPassword(currentPassword, user.passwordHash);
  if (!matches) {
    throw ApiError.badRequest('Current password is incorrect');
  }

  const passwordHash = await hashPassword(newPassword);

  // Increment tokenVersion atomically so all access tokens issued before this
  // password change are rejected immediately, even within the same second.
  await User.updateOne(
    { _id: userId },
    {
      $set: { passwordHash, passwordChangedAt: new Date() },
      $inc: { tokenVersion: 1 },
      $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 },
    }
  );
}
