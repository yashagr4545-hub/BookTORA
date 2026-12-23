import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { User, Organizer } from '../src/models/index.js';
import { hashToken } from '../src/utils/tokens.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';

const openLimiter = () =>
  createRateLimiter({ windowMs: 60_000, limit: 10_000, message: 'Test limiter' });

// Use very high limits for functional tests; the real limits are tested separately below.
const app = createApp({
  authLimiters: { sensitiveLimiter: openLimiter(), refreshLimiter: openLimiter() },
});

let emailCounter = 0;
function uniqueEmail(prefix = 'user') {
  emailCounter += 1;
  return `${prefix}${emailCounter}@example.com`;
}

function getSetCookies(res) {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function findRefreshSetCookie(res) {
  return getSetCookies(res).find((line) => line.startsWith('refreshToken=')) ?? null;
}

function refreshCookiePair(res) {
  const line = findRefreshSetCookie(res);
  return line ? line.split(';')[0] : null;
}

function refreshCookieValue(res) {
  const pair = refreshCookiePair(res);
  return pair ? pair.slice('refreshToken='.length) : null;
}

async function registerUser(overrides = {}) {
  const payload = {
    name: 'Aarav Sharma',
    email: uniqueEmail(),
    password: 'Str0ngPass1',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/register').send(payload);
  return { res, payload };
}

async function loginUser(email, password) {
  return request(app).post('/api/auth/login').send({ email, password });
}

function expectNoSensitiveFields(res, rawRefreshToken = null) {
  const text = res.text;
  for (const key of [
    'passwordHash',
    'refreshTokenHash',
    'refreshTokenExpiresAt',
    'passwordResetTokenHash',
    'passwordResetExpiresAt',
  ]) {
    expect(text).not.toContain(key);
  }
  if (rawRefreshToken) {
    expect(text).not.toContain(rawRefreshToken);
  }
  if (res.body?.data?.user) {
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.user).not.toHaveProperty('refreshTokenHash');
    expect(res.body.data.user).not.toHaveProperty('refreshToken');
  }
}

describe('Phase 3 authentication', () => {
  beforeAll(async () => {
    await startTestDb();
    await Promise.all([User.init(), Organizer.init()]);
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  describe('POST /api/auth/register', () => {
    it('registers a user, returns a safe user and access token, and sets a secure refresh cookie', async () => {
      const { res, payload } = await registerUser({
        email: '  Aarav.User@Example.COM ',
        name: '  Aarav Sharma  ',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Account created');
      expect(res.body.data.accessToken).toEqual(expect.any(String));
      expect(res.body.data.user).toMatchObject({
        name: 'Aarav Sharma',
        email: 'aarav.user@example.com',
        role: 'USER',
        isActive: true,
        isEmailVerified: false,
      });
      expect(res.body.data.user.passwordHash).toBeUndefined();

      const setCookie = findRefreshSetCookie(res);
      expect(setCookie).toBeTruthy();
      expect(setCookie).toMatch(/HttpOnly/i);
      expect(setCookie).toMatch(/Path=\/api\/auth/);
      expect(setCookie).toMatch(/SameSite=Lax/i);
      expect(setCookie).toMatch(/Max-Age=604800/);
      expect(setCookie).not.toMatch(/Secure/i);

      const rawRefreshToken = refreshCookieValue(res);
      expect(rawRefreshToken).toBeTruthy();
      expectNoSensitiveFields(res, rawRefreshToken);

      const stored = await User.findOne({ email: 'aarav.user@example.com' }).select(
        '+passwordHash +refreshTokenHash +refreshTokenExpiresAt'
      );
      expect(stored).toBeTruthy();
      expect(stored.passwordHash).not.toBe(payload.password);
      expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(stored.refreshTokenHash).toBe(hashToken(rawRefreshToken));
      expect(stored.refreshTokenHash).not.toBe(rawRefreshToken);
      expect(stored.refreshTokenExpiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);
      expect(stored.role).toBe('USER');
      expect(stored.email).toBe('aarav.user@example.com');
    });

    it('ignores role, isActive and other injected fields in the registration body', async () => {
      const { res } = await registerUser({
        role: 'ADMIN',
        isActive: false,
        isEmailVerified: true,
        refreshTokenHash: 'attacker-controlled',
      });

      expect(res.status).toBe(201);
      expect(res.body.data.user.role).toBe('USER');
      expect(res.body.data.user.isActive).toBe(true);
      expect(res.body.data.user.isEmailVerified).toBe(false);

      const stored = await User.findOne({ email: res.body.data.user.email }).select('+refreshTokenHash');
      expect(stored.role).toBe('USER');
      expect(stored.isActive).toBe(true);
      expect(stored.refreshTokenHash).not.toBe('attacker-controlled');
    });

    it('rejects a duplicate email, including a different letter case', async () => {
      const first = await registerUser({ email: 'duplicate@example.com' });
      expect(first.res.status).toBe(201);

      const second = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Second User', email: '  DUPLICATE@Example.com ', password: 'Str0ngPass1' });

      expect(second.status).toBe(409);
      expect(second.body).toEqual({
        success: false,
        message: 'An account with this email already exists',
      });
      expect(await User.countDocuments({ email: 'duplicate@example.com' })).toBe(1);
    });

    it('rejects invalid registration data with field-level 400 errors', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'A', email: 'not-an-email', password: 'short' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          { field: 'name', message: 'Name must be at least 2 characters' },
          { field: 'email', message: 'Invalid email address' },
          { field: 'password', message: 'Password must be at least 8 characters' },
        ])
      );
      expect(await User.countDocuments()).toBe(0);
    });

    it('rejects a password without a number or letter', async () => {
      const noNumber = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Aarav', email: uniqueEmail(), password: 'onlyletters' });
      expect(noNumber.status).toBe(400);
      expect(noNumber.body.errors).toEqual(
        expect.arrayContaining([
          { field: 'password', message: 'Password must contain at least one letter and one number' },
        ])
      );

      const noLetter = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Aarav', email: uniqueEmail(), password: '1234567890' });
      expect(noLetter.status).toBe(400);
    });

    it('rejects an empty registration body', async () => {
      const res = await request(app).post('/api/auth/register').send({});
      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'name' }),
          expect.objectContaining({ field: 'email' }),
          expect.objectContaining({ field: 'password' }),
        ])
      );
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in with valid credentials and returns a fresh session', async () => {
      const { payload } = await registerUser();
      const before = await User.findOne({ email: payload.email });

      const res = await loginUser(payload.email.toUpperCase(), payload.password);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Logged in');
      expect(res.body.data.accessToken).toEqual(expect.any(String));
      expect(res.body.data.user.email).toBe(payload.email.toLowerCase());
      expectNoSensitiveFields(res, refreshCookieValue(res));

      const setCookie = findRefreshSetCookie(res);
      expect(setCookie).toMatch(/HttpOnly/i);
      expect(setCookie).toMatch(/Path=\/api\/auth/);

      const after = await User.findOne({ email: payload.email }).select('+refreshTokenHash');
      expect(after.lastLoginAt).toBeInstanceOf(Date);
      expect(after.refreshTokenHash).toBe(hashToken(refreshCookieValue(res)));
      expect(after.refreshTokenHash).not.toBe(before.refreshTokenHash);
    });

    it('returns the same generic message for a wrong password and an unknown account', async () => {
      const { payload } = await registerUser();

      const wrongPassword = await loginUser(payload.email, 'WrongPass123');
      const unknownAccount = await loginUser('nobody@example.com', 'WrongPass123');

      expect(wrongPassword.status).toBe(401);
      expect(unknownAccount.status).toBe(401);
      expect(wrongPassword.body).toEqual({ success: false, message: 'Invalid email or password' });
      expect(unknownAccount.body).toEqual({ success: false, message: 'Invalid email or password' });
      expect(findRefreshSetCookie(wrongPassword)).toBeNull();
      expect(findRefreshSetCookie(unknownAccount)).toBeNull();
    });

    it('blocks an inactive account with 403 only after a correct password', async () => {
      const { payload } = await registerUser();
      await User.updateOne({ email: payload.email }, { $set: { isActive: false } });

      const correct = await loginUser(payload.email, payload.password);
      expect(correct.status).toBe(403);
      expect(correct.body).toEqual({ success: false, message: 'Account is disabled' });
      expect(findRefreshSetCookie(correct)).toBeNull();

      const wrong = await loginUser(payload.email, 'WrongPass123');
      expect(wrong.status).toBe(401);
      expect(wrong.body).toEqual({ success: false, message: 'Invalid email or password' });
    });

    it('validates the login body', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'bad', password: '' });
      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'email' }),
          expect.objectContaining({ field: 'password' }),
        ])
      );
    });
  });

  describe('access token validation and protected routes', () => {
    it('returns the current user for a valid access token, with organizer null', async () => {
      const { res: registerRes } = await registerUser();
      const token = registerRes.body.data.accessToken;

      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe(registerRes.body.data.user.email);
      expect(res.body.data.user.role).toBe('USER');
      expect(res.body.data.user.organizer).toBeNull();
      expectNoSensitiveFields(res);
    });

    it('includes the organizer summary in /api/auth/me when a profile exists', async () => {
      const { res: registerRes } = await registerUser();
      const userId = registerRes.body.data.user._id;

      await Organizer.create({
        userId,
        organizationName: 'Nova Live',
        slug: 'nova-live',
        contactEmail: 'hello@novalive.example',
        contactPhone: '+91 98765 43210',
        status: 'PENDING',
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${registerRes.body.data.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.user.organizer).toMatchObject({
        organizationName: 'Nova Live',
        slug: 'nova-live',
        status: 'PENDING',
      });
    });

    it('rejects a missing, malformed or empty Authorization header with 401', async () => {
      for (const header of [undefined, 'Token abc', 'Bearer', 'Bearer   ']) {
        const req = request(app).get('/api/auth/me');
        if (header !== undefined) req.set('Authorization', header);
        const res = await req;
        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
      }
    });

    it('rejects an invalid, tampered, expired or wrong-secret access token with 401', async () => {
      const { res: registerRes } = await registerUser();
      const { _id, role } = registerRes.body.data.user;

      const expired = jwt.sign({ sub: _id, role }, env.JWT_ACCESS_SECRET, {
        algorithm: 'HS256',
        expiresIn: -10,
      });
      const wrongSecret = jwt.sign({ sub: _id, role }, 'another-secret-with-at-least-32-characters', {
        algorithm: 'HS256',
        expiresIn: '15m',
      });
      const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(
        JSON.stringify({ sub: _id, role: 'ADMIN', exp: Math.floor(Date.now() / 1000) + 900 })
      ).toString('base64url')}.`;
      const hs384 = jwt.sign({ sub: _id, role }, env.JWT_ACCESS_SECRET, {
        algorithm: 'HS384',
        expiresIn: '15m',
      });

      for (const token of ['not-a-jwt', `${registerRes.body.data.accessToken}tampered`, expired, wrongSecret, unsigned, hs384]) {
        const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ success: false, message: 'Invalid or expired token' });
      }
    });

    it('rejects a valid token for a deleted user with 401', async () => {
      const { res: registerRes } = await registerUser();
      await User.deleteOne({ _id: registerRes.body.data.user._id });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${registerRes.body.data.accessToken}`);

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ success: false, message: 'Invalid or expired token' });
    });

    it('rejects a valid token for a deactivated account with 403', async () => {
      const { res: registerRes } = await registerUser();
      await User.updateOne({ _id: registerRes.body.data.user._id }, { $set: { isActive: false } });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${registerRes.body.data.accessToken}`);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ success: false, message: 'Account is disabled' });
    });
  });

  describe('POST /api/auth/refresh (rotation)', () => {
    it('rotates the refresh token and invalidates the previous token', async () => {
      const { res: registerRes, payload } = await registerUser();
      const oldPair = refreshCookiePair(registerRes);
      const oldValue = refreshCookieValue(registerRes);

      const rotated = await request(app).post('/api/auth/refresh').set('Cookie', oldPair);

      expect(rotated.status).toBe(200);
      expect(rotated.body.message).toBe('Token refreshed');
      expect(rotated.body.data.accessToken).toEqual(expect.any(String));
      expect(rotated.body.data.user.email).toBe(payload.email.toLowerCase());

      const newPair = refreshCookiePair(rotated);
      const newValue = refreshCookieValue(rotated);
      expect(newPair).toBeTruthy();
      expect(newValue).not.toBe(oldValue);
      expect(newPair).not.toBe(oldPair);
      expectNoSensitiveFields(rotated, newValue);

      const stored = await User.findOne({ email: payload.email }).select('+refreshTokenHash');
      expect(stored.refreshTokenHash).toBe(hashToken(newValue));
      expect(stored.refreshTokenHash).not.toBe(hashToken(oldValue));

      const me = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${rotated.body.data.accessToken}`);
      expect(me.status).toBe(200);

      // Reusing the rotated (old) token fails.
      const replay = await request(app).post('/api/auth/refresh').set('Cookie', oldPair);
      expect(replay.status).toBe(401);
      expect(replay.body).toEqual({ success: false, message: 'Invalid or expired refresh token' });
    });

    it('rejects a missing, unknown or expired refresh cookie with 401', async () => {
      const missing = await request(app).post('/api/auth/refresh');
      expect(missing.status).toBe(401);
      expect(missing.body).toEqual({ success: false, message: 'Invalid or expired refresh token' });

      const unknown = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', 'refreshToken=not-a-real-token');
      expect(unknown.status).toBe(401);

      const { res: registerRes, payload } = await registerUser();
      const pair = refreshCookiePair(registerRes);
      await User.updateOne(
        { email: payload.email },
        { $set: { refreshTokenExpiresAt: new Date(Date.now() - 1000) } }
      );

      const expired = await request(app).post('/api/auth/refresh').set('Cookie', pair);
      expect(expired.status).toBe(401);
      expect(expired.body).toEqual({ success: false, message: 'Invalid or expired refresh token' });
      const cleared = findRefreshSetCookie(expired);
      expect(cleared).toMatch(/refreshToken=;/);
    });

    it('blocks refresh for a deactivated account and clears its stored session', async () => {
      const { res: registerRes, payload } = await registerUser();
      const pair = refreshCookiePair(registerRes);
      await User.updateOne({ email: payload.email }, { $set: { isActive: false } });

      const res = await request(app).post('/api/auth/refresh').set('Cookie', pair);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ success: false, message: 'Account is disabled' });

      const stored = await User.findOne({ email: payload.email }).select(
        '+refreshTokenHash +refreshTokenExpiresAt'
      );
      expect(stored.refreshTokenHash).toBeUndefined();
      expect(stored.refreshTokenExpiresAt).toBeUndefined();
    });

    it('rejects a refresh cookie that is not part of the JSON body', async () => {
      const { res: registerRes } = await registerUser();
      const value = refreshCookieValue(registerRes);

      const res = await request(app).post('/api/auth/refresh').send({ refreshToken: value });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears the cookie and invalidates the refresh session', async () => {
      const { res: registerRes, payload } = await registerUser();
      const pair = refreshCookiePair(registerRes);

      const res = await request(app).post('/api/auth/logout').set('Cookie', pair);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, message: 'Logged out', data: null });
      const cleared = findRefreshSetCookie(res);
      expect(cleared).toMatch(/refreshToken=;/);
      expect(cleared).toMatch(/Path=\/api\/auth/);

      const stored = await User.findOne({ email: payload.email }).select(
        '+refreshTokenHash +refreshTokenExpiresAt'
      );
      expect(stored.refreshTokenHash).toBeUndefined();
      expect(stored.refreshTokenExpiresAt).toBeUndefined();

      const refreshAfter = await request(app).post('/api/auth/refresh').set('Cookie', pair);
      expect(refreshAfter.status).toBe(401);
    });

    it('returns 200 without a cookie and does not touch other sessions', async () => {
      const { res: registerRes, payload } = await registerUser();
      const pair = refreshCookiePair(registerRes);

      const res = await request(app).post('/api/auth/logout').set('Cookie', 'refreshToken=bogus');
      expect(res.status).toBe(200);

      const stored = await User.findOne({ email: payload.email }).select('+refreshTokenHash');
      expect(stored.refreshTokenHash).toBe(hashToken(refreshCookieValue(registerRes)));

      const refreshStillWorks = await request(app).post('/api/auth/refresh').set('Cookie', pair);
      expect(refreshStillWorks.status).toBe(200);
    });

    it('revokes the user session when called with a valid access token and no cookie', async () => {
      const { res: registerRes, payload } = await registerUser();
      const token = registerRes.body.data.accessToken;
      const pair = refreshCookiePair(registerRes);

      const res = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);

      const refreshAfter = await request(app).post('/api/auth/refresh').set('Cookie', pair);
      expect(refreshAfter.status).toBe(401);

      const stored = await User.findOne({ email: payload.email }).select('+refreshTokenHash');
      expect(stored.refreshTokenHash).toBeUndefined();
    });
  });

  describe('/api/users/me', () => {
    it('requires authentication', async () => {
      expect((await request(app).get('/api/users/me')).status).toBe(401);
      expect((await request(app).patch('/api/users/me').send({ name: 'Nova' })).status).toBe(401);
      expect(
        (await request(app).patch('/api/users/me/password').send({ currentPassword: 'a', newPassword: 'Str0ngPass1' }))
          .status
      ).toBe(401);
    });

    it('returns the full own profile without sensitive fields', async () => {
      const { res: registerRes } = await registerUser();
      const token = registerRes.body.data.accessToken;

      const res = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Profile fetched');
      expect(res.body.data.user).toMatchObject({
        name: 'Aarav Sharma',
        email: registerRes.body.data.user.email,
        role: 'USER',
        phone: null,
        avatarUrl: null,
      });
      expectNoSensitiveFields(res);
    });

    it('updates name, phone and avatarUrl and persists them', async () => {
      const { res: registerRes } = await registerUser();
      const token = registerRes.body.data.accessToken;

      const res = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: '  Aarav S.  ',
          phone: '+919876543210',
          avatarUrl: 'https://cdn.example.com/avatar.png',
        });

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Profile updated');
      expect(res.body.data.user).toMatchObject({
        name: 'Aarav S.',
        phone: '+919876543210',
        avatarUrl: 'https://cdn.example.com/avatar.png',
      });
      expectNoSensitiveFields(res);

      const stored = await User.findById(registerRes.body.data.user._id);
      expect(stored.name).toBe('Aarav S.');
      expect(stored.phone).toBe('+919876543210');
    });

    it('strips role, email, isActive and password fields from profile updates', async () => {
      const { res: registerRes } = await registerUser();
      const token = registerRes.body.data.accessToken;
      const originalEmail = registerRes.body.data.user.email;

      const res = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Updated Name',
          role: 'ADMIN',
          email: 'hijack@example.com',
          isActive: false,
          passwordHash: 'x',
          refreshTokenHash: 'y',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.user.name).toBe('Updated Name');
      expect(res.body.data.user.role).toBe('USER');
      expect(res.body.data.user.email).toBe(originalEmail);
      expect(res.body.data.user.isActive).toBe(true);

      const stored = await User.findById(registerRes.body.data.user._id).select('+passwordHash');
      expect(stored.role).toBe('USER');
      expect(stored.email).toBe(originalEmail);
      expect(stored.isActive).toBe(true);
      expect(stored.passwordHash).not.toBe('x');
    });

    it('validates profile update input', async () => {
      const { res: registerRes } = await registerUser();
      const token = registerRes.body.data.accessToken;

      const empty = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'ADMIN' });
      expect(empty.status).toBe(400);

      const badPhone = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ phone: 'abc' });
      expect(badPhone.status).toBe(400);
      expect(badPhone.body.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'phone' })])
      );

      const badAvatar = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ avatarUrl: 'javascript:alert(1)' });
      expect(badAvatar.status).toBe(400);
      expect(badAvatar.body.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'avatarUrl' })])
      );

      const shortName = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'A' });
      expect(shortName.status).toBe(400);
    });
  });

  describe('PATCH /api/users/me/password', () => {
    it('rejects a wrong current password and keeps the old password usable', async () => {
      const { res: registerRes, payload } = await registerUser();
      const token = registerRes.body.data.accessToken;

      const res = await request(app)
        .patch('/api/users/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'WrongPass123', newPassword: 'NewStr0ngPass2' });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ success: false, message: 'Current password is incorrect' });

      const login = await loginUser(payload.email, payload.password);
      expect(login.status).toBe(200);
    });

    it('changes the password, revokes the refresh session, rejects the old password and old access token', async () => {
      const { res: registerRes, payload } = await registerUser();
      const token = registerRes.body.data.accessToken;
      const oldPair = refreshCookiePair(registerRes);

      const changed = await request(app)
        .patch('/api/users/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: payload.password, newPassword: 'NewStr0ngPass2' });

      expect(changed.status).toBe(200);
      expect(changed.body.message).toBe('Password changed. Please sign in again.');
      expect(findRefreshSetCookie(changed)).toMatch(/refreshToken=;/);

      const stored = await User.findOne({ email: payload.email }).select(
        '+passwordHash +refreshTokenHash +refreshTokenExpiresAt'
      );
      expect(stored.passwordChangedAt).toBeInstanceOf(Date);
      expect(stored.tokenVersion).toBe(1);
      expect(stored.refreshTokenHash).toBeUndefined();
      expect(stored.refreshTokenExpiresAt).toBeUndefined();
      expect(stored.passwordHash).not.toBe(registerRes.body.data.user.passwordHash);

      const oldRefresh = await request(app).post('/api/auth/refresh').set('Cookie', oldPair);
      expect(oldRefresh.status).toBe(401);

      const oldPasswordLogin = await loginUser(payload.email, payload.password);
      expect(oldPasswordLogin.status).toBe(401);
      expect(oldPasswordLogin.body).toEqual({ success: false, message: 'Invalid email or password' });

      const oldAccess = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(oldAccess.status).toBe(401);
      expect(oldAccess.body).toEqual({ success: false, message: 'Invalid or expired token' });

      const newLogin = await loginUser(payload.email, 'NewStr0ngPass2');
      expect(newLogin.status).toBe(200);
      expectNoSensitiveFields(newLogin, refreshCookieValue(newLogin));

      const newMe = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${newLogin.body.data.accessToken}`);
      expect(newMe.status).toBe(200);
    });

    it('rejects a token issued in the same second as a password change and accepts an immediate new login', async () => {
      const { res: registerRes, payload } = await registerUser();
      const oldToken = registerRes.body.data.accessToken;
      const oldClaims = jwt.decode(oldToken);
      expect(oldClaims.tv).toBe(0);
      expect(oldClaims.exp - oldClaims.iat).toBe(15 * 60);

      // No delay: the password change happens in the same second as registration.
      const changed = await request(app)
        .patch('/api/users/me/password')
        .set('Authorization', `Bearer ${oldToken}`)
        .send({ currentPassword: payload.password, newPassword: 'NewStr0ngPass2' });
      expect(changed.status).toBe(200);

      const stored = await User.findOne({ email: payload.email });
      expect(stored.tokenVersion).toBe(1);

      // The old token is rejected immediately, without waiting for the clock to pass.
      const oldAccess = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${oldToken}`);
      expect(oldAccess.status).toBe(401);
      expect(oldAccess.body).toEqual({ success: false, message: 'Invalid or expired token' });

      // A new login in the same second works and carries the new token version.
      const newLogin = await loginUser(payload.email, 'NewStr0ngPass2');
      expect(newLogin.status).toBe(200);
      const newClaims = jwt.decode(newLogin.body.data.accessToken);
      expect(newClaims.tv).toBe(1);
      expect(newClaims.exp - newClaims.iat).toBe(15 * 60);

      const newMe = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${newLogin.body.data.accessToken}`);
      expect(newMe.status).toBe(200);

      // Rotating the refresh cookie keeps the current token version.
      const refreshed = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', refreshCookiePair(newLogin));
      expect(refreshed.status).toBe(200);
      expect(jwt.decode(refreshed.body.data.accessToken).tv).toBe(1);
    });

    it('validates password change input', async () => {
      const { res: registerRes, payload } = await registerUser();
      const token = registerRes.body.data.accessToken;

      const weak = await request(app)
        .patch('/api/users/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: payload.password, newPassword: 'short' });

      expect(weak.status).toBe(400);
      expect(weak.body.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'newPassword' })])
      );
    });
  });

  describe('auth rate limiting', () => {
    it('returns 429 on the 11th sensitive auth request from the same IP', async () => {
      const limitedApp = createApp();

      for (let i = 0; i < 10; i += 1) {
        const res = await request(limitedApp).post('/api/auth/login').send({});
        expect(res.status).toBe(400);
      }

      const blocked = await request(limitedApp).post('/api/auth/login').send({});
      expect(blocked.status).toBe(429);
      expect(blocked.body).toEqual({
        success: false,
        message: 'Too many authentication attempts. Please try again later.',
      });
    });
  });
});
