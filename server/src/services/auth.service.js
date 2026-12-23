import { User, Organizer } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { toSafeUser } from '../utils/safeUser.js';
import { hashPassword, verifyPassword, DUMMY_PASSWORD_HASH } from '../utils/password.js';
import {
  generateRefreshToken,
  getRefreshExpiryDate,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from '../utils/tokens.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const INVALID_CREDENTIALS = 'Invalid email or password';
const INVALID_REFRESH = 'Invalid or expired refresh token';

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

/**
 * Create a session: new opaque refresh token (hashed in DB) and access JWT.
 */
async function issueSession(user, extraFields = {}) {
  const accessToken = signAccessToken(user);
  const refreshToken = generateRefreshToken();
  const refreshTokenHash = hashToken(refreshToken);
  const refreshTokenExpiresAt = getRefreshExpiryDate();

  await User.updateOne(
    { _id: user._id },
    { $set: { refreshTokenHash, refreshTokenExpiresAt, ...extraFields } }
  );

  return { accessToken, refreshToken };
}

export async function register({ name, email, password }) {
  const normalizedEmail = normalizeEmail(email);

  const existing = await User.exists({ email: normalizedEmail });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await hashPassword(password);

  let user;
  try {
    // Role always comes from the schema default (USER), never from the request.
    user = await User.create({ name, email: normalizedEmail, passwordHash });
  } catch (error) {
    if (error?.code === 11000) {
      throw ApiError.conflict('An account with this email already exists');
    }
    throw error;
  }

  const session = await issueSession(user);
  return { user: toSafeUser(user), ...session };
}

export async function login({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!user) {
    // Equalize timing so a missing account is not clearly faster than a wrong password.
    await verifyPassword(password, DUMMY_PASSWORD_HASH).catch(() => false);
    throw ApiError.unauthorized(INVALID_CREDENTIALS);
  }

  const passwordMatches = await verifyPassword(password, user.passwordHash);
  if (!passwordMatches) {
    throw ApiError.unauthorized(INVALID_CREDENTIALS);
  }

  // Account status is only revealed after a correct password.
  if (!user.isActive) {
    throw ApiError.forbidden('Account is disabled');
  }

  const now = new Date();
  const session = await issueSession(user, { lastLoginAt: now });
  user.lastLoginAt = now;

  return { user: toSafeUser(user), ...session };
}

/**
 * Validate a refresh cookie, rotate the token and return a new session.
 * The old token stops working immediately because the stored hash is replaced
 * with a conditional update on the old hash.
 */
export async function refresh(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw ApiError.unauthorized(INVALID_REFRESH);
  }

  const currentHash = hashToken(rawRefreshToken);
  const now = new Date();

  const user = await User.findOne({
    refreshTokenHash: currentHash,
    refreshTokenExpiresAt: { $gt: now },
  }).select('+refreshTokenHash +refreshTokenExpiresAt');

  if (!user) {
    throw ApiError.unauthorized(INVALID_REFRESH);
  }

  if (!user.isActive) {
    await User.updateOne(
      { _id: user._id },
      { $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 } }
    );
    throw ApiError.forbidden('Account is disabled');
  }

  const newRefreshToken = generateRefreshToken();
  const newHash = hashToken(newRefreshToken);
  const newExpiry = getRefreshExpiryDate();

  // Conditional update: only one concurrent refresh can win with this old hash.
  const updated = await User.findOneAndUpdate(
    {
      _id: user._id,
      refreshTokenHash: currentHash,
      refreshTokenExpiresAt: { $gt: now },
      isActive: true,
    },
    { $set: { refreshTokenHash: newHash, refreshTokenExpiresAt: newExpiry } },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw ApiError.unauthorized(INVALID_REFRESH);
  }

  return {
    user: toSafeUser(updated),
    accessToken: signAccessToken(updated),
    refreshToken: newRefreshToken,
  };
}

/**
 * Revoke the session identified by the refresh cookie. If no cookie is present,
 * a valid access token can identify the user whose session must be revoked.
 */
export async function logout({ rawRefreshToken, accessToken } = {}) {
  if (rawRefreshToken) {
    await User.updateOne(
      { refreshTokenHash: hashToken(rawRefreshToken) },
      { $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 } }
    );
    return;
  }

  if (accessToken) {
    try {
      const payload = verifyAccessToken(accessToken);
      if (typeof payload?.sub === 'string' && OBJECT_ID_PATTERN.test(payload.sub)) {
        await User.updateOne(
          { _id: payload.sub },
          { $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 } }
        );
      }
    } catch {
      // Invalid or expired access token: clearing the cookie is still safe.
    }
  }
}

export async function getCurrentUser(user) {
  const organizer = await Organizer.findOne({ userId: user._id })
    .select('_id status slug organizationName')
    .lean();

  return {
    ...toSafeUser(user),
    organizer: organizer
      ? {
          _id: organizer._id,
          status: organizer.status,
          slug: organizer.slug,
          organizationName: organizer.organizationName,
        }
      : null,
  };
}
