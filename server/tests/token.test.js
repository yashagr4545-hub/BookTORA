import { describe, it, expect, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import {
  durationToMs,
  signAccessToken,
  verifyAccessToken,
  getTokenVersion,
  generateRefreshToken,
  hashToken,
  getRefreshExpiryDate,
  isTokenIssuedBeforePasswordChange,
} from '../src/utils/tokens.js';
import {
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  refreshCookieOptions,
} from '../src/utils/cookies.js';
import { toSafeUser } from '../src/utils/safeUser.js';

const originalEnv = {
  NODE_ENV: env.NODE_ENV,
  COOKIE_SECURE: env.COOKIE_SECURE,
  COOKIE_SAME_SITE: env.COOKIE_SAME_SITE,
};

afterEach(() => {
  env.NODE_ENV = originalEnv.NODE_ENV;
  env.COOKIE_SECURE = originalEnv.COOKIE_SECURE;
  env.COOKIE_SAME_SITE = originalEnv.COOKIE_SAME_SITE;
});

const fakeUser = { _id: { toString: () => '665f1a2b3c4d5e6f7a8b9c0d' }, role: 'USER', tokenVersion: 0 };

describe('durationToMs', () => {
  it('converts supported duration strings', () => {
    expect(durationToMs('15m')).toBe(15 * 60 * 1000);
    expect(durationToMs('7d')).toBe(7 * 24 * 60 * 60 * 1000);
    expect(durationToMs('12h')).toBe(12 * 60 * 60 * 1000);
    expect(durationToMs('30s')).toBe(30 * 1000);
  });

  it('rejects invalid or zero durations', () => {
    expect(() => durationToMs('15')).toThrow();
    expect(() => durationToMs('0d')).toThrow();
    expect(() => durationToMs('abc')).toThrow();
    expect(() => durationToMs('')).toThrow();
  });
});

describe('access tokens', () => {
  it('signs and verifies a token with sub and role claims', () => {
    const token = signAccessToken(fakeUser);
    const payload = verifyAccessToken(token);

    expect(payload.sub).toBe('665f1a2b3c4d5e6f7a8b9c0d');
    expect(payload.role).toBe('USER');
    expect(payload.tv).toBe(0);
    expect(payload.exp - payload.iat).toBe(15 * 60);
  });

  it('includes the current tokenVersion as tv and defaults to 0', () => {
    const versioned = verifyAccessToken(signAccessToken({ ...fakeUser, tokenVersion: 3 }));
    expect(versioned.tv).toBe(3);
    expect(versioned.exp - versioned.iat).toBe(15 * 60);

    const legacy = verifyAccessToken(signAccessToken(fakeUser));
    expect(legacy.tv).toBe(0);
  });

  it('rejects an expired token', () => {
    const token = jwt.sign({ sub: fakeUser._id.toString(), role: 'USER' }, env.JWT_ACCESS_SECRET, {
      algorithm: 'HS256',
      expiresIn: -5,
    });
    expect(() => verifyAccessToken(token)).toThrow();
  });

  it('rejects a token with a different algorithm or secret', () => {
    const hs384 = jwt.sign({ sub: fakeUser._id.toString(), role: 'USER' }, env.JWT_ACCESS_SECRET, {
      algorithm: 'HS384',
      expiresIn: '15m',
    });
    expect(() => verifyAccessToken(hs384)).toThrow();

    const wrongSecret = jwt.sign(
      { sub: fakeUser._id.toString(), role: 'USER' },
      'different-secret-with-at-least-32-characters',
      { algorithm: 'HS256', expiresIn: '15m' }
    );
    expect(() => verifyAccessToken(wrongSecret)).toThrow();
  });
});

describe('getTokenVersion', () => {
  it('reads the tv claim, treats a missing claim as 0 and rejects invalid values', () => {
    expect(getTokenVersion({ tv: 0 })).toBe(0);
    expect(getTokenVersion({ tv: 4 })).toBe(4);
    expect(getTokenVersion({})).toBe(0);
    expect(getTokenVersion({ tv: '1' })).toBeNull();
    expect(getTokenVersion({ tv: -1 })).toBeNull();
    expect(getTokenVersion({ tv: 1.5 })).toBeNull();
    expect(getTokenVersion(null)).toBeNull();
  });
});

describe('refresh tokens', () => {
  it('generates unique opaque tokens and stores only their SHA-256 hash', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();

    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(60);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(a);
    // Known SHA-256 test vector.
    expect(hashToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('sets refresh expiry about 7 days ahead', () => {
    const now = new Date('2026-12-22T10:00:00.000Z');
    expect(getRefreshExpiryDate(now).toISOString()).toBe('2026-12-29T10:00:00.000Z');
  });
});

describe('password change token check', () => {
  it('flags tokens issued before passwordChangedAt', () => {
    const changedAt = new Date('2026-12-22T10:00:10.000Z');
    const changedSeconds = Math.floor(changedAt.getTime() / 1000);

    expect(isTokenIssuedBeforePasswordChange({ iat: changedSeconds - 1 }, changedAt)).toBe(true);
    expect(isTokenIssuedBeforePasswordChange({ iat: changedSeconds }, changedAt)).toBe(false);
    expect(isTokenIssuedBeforePasswordChange({ iat: changedSeconds + 1 }, changedAt)).toBe(false);
    expect(isTokenIssuedBeforePasswordChange({ iat: 1 }, null)).toBe(false);
  });
});

describe('refresh cookie options', () => {
  it('uses secure cookie attributes and the /api/auth scope', () => {
    env.NODE_ENV = 'test';
    env.COOKIE_SECURE = false;

    expect(REFRESH_COOKIE_NAME).toBe('refreshToken');
    expect(REFRESH_COOKIE_PATH).toBe('/api/auth');
    expect(refreshCookieOptions()).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  });

  it('honours COOKIE_SECURE locally and always sets Secure in production', () => {
    env.NODE_ENV = 'development';
    env.COOKIE_SECURE = true;
    expect(refreshCookieOptions().secure).toBe(true);

    env.NODE_ENV = 'production';
    env.COOKIE_SECURE = false;
    expect(refreshCookieOptions().secure).toBe(true);
  });

  it('uses COOKIE_SAME_SITE and forces Secure for SameSite=None', () => {
    env.NODE_ENV = 'development';
    env.COOKIE_SECURE = false;
    env.COOKIE_SAME_SITE = 'none';

    const options = refreshCookieOptions();
    expect(options.sameSite).toBe('none');
    expect(options.secure).toBe(true);
  });
});

describe('toSafeUser', () => {
  it('keeps only public fields', () => {
    const user = {
      _id: 'id',
      name: 'Aarav',
      email: 'aarav@example.com',
      role: 'USER',
      phone: undefined,
      avatarUrl: undefined,
      isEmailVerified: false,
      isActive: true,
      lastLoginAt: null,
      passwordHash: 'secret-hash',
      refreshTokenHash: 'secret-refresh',
      passwordResetTokenHash: 'secret-reset',
    };

    const safe = toSafeUser(user);
    expect(safe).toMatchObject({
      _id: 'id',
      name: 'Aarav',
      email: 'aarav@example.com',
      role: 'USER',
      phone: null,
      avatarUrl: null,
    });
    expect(safe).not.toHaveProperty('passwordHash');
    expect(safe).not.toHaveProperty('refreshTokenHash');
    expect(safe).not.toHaveProperty('passwordResetTokenHash');
    expect(toSafeUser(null)).toBeNull();
  });
});
