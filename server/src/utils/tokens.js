import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const DURATION_PATTERN = /^(\d+)([smhd])$/;
const UNIT_MS = Object.freeze({
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
});

/**
 * Convert a duration string such as "15m", "12h" or "7d" to milliseconds.
 */
export function durationToMs(value, label = 'duration') {
  const match = DURATION_PATTERN.exec(String(value));
  if (!match) {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  return amount * UNIT_MS[match[2]];
}

/**
 * Sign a short-lived access JWT. Payload is { sub, role, tv }; role is a hint
 * only, and tv is the user's tokenVersion at issue time. Authorization always
 * reloads the user from the database and checks both role and tokenVersion.
 */
export function signAccessToken(user) {
  const tokenVersion = Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0;
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, tv: tokenVersion },
    env.JWT_ACCESS_SECRET,
    { algorithm: 'HS256', expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

/**
 * Verify signature, algorithm and expiration of an access JWT.
 * Throws jsonwebtoken errors (TokenExpiredError, JsonWebTokenError, ...).
 */
export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
}

/** Create an opaque random refresh token (48 random bytes, URL-safe). */
export function generateRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

/** SHA-256 hex digest used to store refresh tokens without keeping the raw value. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Expiry date for a newly issued refresh token. */
export function getRefreshExpiryDate(now = new Date()) {
  return new Date(
    now.getTime() + durationToMs(env.JWT_REFRESH_EXPIRES_IN, 'JWT_REFRESH_EXPIRES_IN')
  );
}

/**
 * Read the tokenVersion claim from a verified access-token payload.
 * Tokens created before tokenVersion existed have no `tv` claim and count as 0.
 * A non-integer `tv` claim is returned as null so callers can reject it.
 */
export function getTokenVersion(payload) {
  if (!payload || typeof payload !== 'object') return null;
  if (payload.tv === undefined) return 0;
  return Number.isInteger(payload.tv) && payload.tv >= 0 ? payload.tv : null;
}

/**
 * Secondary check kept as defense in depth: access tokens with an `iat` before
 * the passwordChangedAt second are rejected. The authoritative check is the
 * token version, because `iat` has only one-second precision.
 */
export function isTokenIssuedBeforePasswordChange(payload, passwordChangedAt) {
  if (!passwordChangedAt) return false;
  if (!payload || typeof payload.iat !== 'number') return false;
  const changedAtSeconds = Math.floor(new Date(passwordChangedAt).getTime() / 1000);
  return payload.iat < changedAtSeconds;
}
