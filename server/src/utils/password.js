import bcrypt from 'bcrypt';
import { env } from '../config/env.js';

/**
 * Hash a plain-text password with bcrypt using the configured cost.
 */
export function hashPassword(password) {
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

/**
 * Compare a plain-text password with a stored bcrypt hash.
 */
export function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

/**
 * Valid bcrypt hash used only for timing equalization when an email does not
 * exist. Compare still runs so login latency does not clearly reveal account
 * existence. It never matches a real user password.
 */
export const DUMMY_PASSWORD_HASH =
  '$2b$12$GO9uNX3bqWIwciuRD5qVY.AM46Si41WVvq.qVHAuO4R/I/zgqhzPO';
