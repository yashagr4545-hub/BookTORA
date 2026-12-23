import { env } from '../config/env.js';
import { durationToMs } from './tokens.js';

export const REFRESH_COOKIE_NAME = 'refreshToken';
export const REFRESH_COOKIE_PATH = '/api/auth';

/**
 * Environment-aware refresh cookie settings.
 * - httpOnly: JavaScript cannot read the token (protects against XSS theft).
 * - secure: required in production and controlled by COOKIE_SECURE locally.
 *   SameSite=None always forces Secure because browsers reject it otherwise.
 * - sameSite: COOKIE_SAME_SITE, default 'lax'. 'lax' works when the frontend
 *   and API share a site. 'none' is needed when they are on different sites.
 * - path=/api/auth: only auth endpoints receive the cookie.
 */
export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure:
      env.COOKIE_SECURE || env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
    sameSite: env.COOKIE_SAME_SITE,
    path: REFRESH_COOKIE_PATH,
    maxAge: durationToMs(env.JWT_REFRESH_EXPIRES_IN, 'JWT_REFRESH_EXPIRES_IN'),
  };
}

export function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, refreshCookieOptions());
}

export function clearRefreshCookie(res) {
  const { httpOnly, secure, sameSite, path } = refreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE_NAME, { httpOnly, secure, sameSite, path });
}

export function getRefreshCookie(req) {
  const value = req.cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : null;
}
