import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { USER_ROLES } from '../src/config/constants.js';
import { User, Organizer } from '../src/models/index.js';
import { authenticate } from '../src/middleware/auth.js';
import { authorize, requireApprovedOrganizer } from '../src/middleware/authorize.js';
import { notFoundHandler } from '../src/middleware/notFound.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { sendResponse } from '../src/utils/sendResponse.js';
import { signAccessToken } from '../src/utils/tokens.js';
import { hashPassword } from '../src/utils/password.js';
import { startTestDb, stopTestDb, clearTestDb } from './helpers/db.js';

function buildTestApp() {
  const app = express();
  app.use(express.json());

  app.get(
    '/user-only',
    authenticate,
    authorize(USER_ROLES.USER),
    (req, res) => sendResponse(res, { data: { role: req.user.role } })
  );

  app.get(
    '/admin-only',
    authenticate,
    authorize(USER_ROLES.ADMIN),
    (req, res) => sendResponse(res, { data: { role: req.user.role } })
  );

  app.get(
    '/organizer-only',
    authenticate,
    authorize(USER_ROLES.ORGANIZER),
    requireApprovedOrganizer(),
    (req, res) =>
      sendResponse(res, { data: { organizerId: req.organizer._id, status: req.organizer.status } })
  );

  app.get(
    '/organizer-or-admin',
    authenticate,
    authorize(USER_ROLES.ORGANIZER, USER_ROLES.ADMIN),
    requireApprovedOrganizer({ allowAdmin: true }),
    (req, res) =>
      sendResponse(res, {
        data: { role: req.user.role, organizerId: req.organizer?._id ?? null },
      })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const app = buildTestApp();

async function createUser({ role = USER_ROLES.USER, isActive = true, name = 'Test User' } = {}) {
  const passwordHash = await hashPassword('Str0ngPass1');
  return User.create({
    name,
    email: `${role.toLowerCase()}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
    passwordHash,
    role,
    isActive,
  });
}

async function createOrganizer(userId, status = 'APPROVED') {
  return Organizer.create({
    userId,
    organizationName: 'Nova Live',
    slug: `nova-live-${Math.random().toString(16).slice(2, 10)}`,
    contactEmail: 'hello@novalive.example',
    contactPhone: '+91 98765 43210',
    status,
  });
}

function authHeader(user) {
  return `Bearer ${signAccessToken(user)}`;
}

describe('Role-based authorization middleware', () => {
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

  it('rejects guests on every protected route with 401', async () => {
    for (const path of ['/user-only', '/admin-only', '/organizer-only', '/organizer-or-admin']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ success: false, message: 'Authentication required' });
    }
  });

  it('allows a USER only on user routes and blocks admin and organizer routes', async () => {
    const user = await createUser();

    const allowed = await request(app).get('/user-only').set('Authorization', authHeader(user));
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.role).toBe('USER');

    for (const path of ['/admin-only', '/organizer-only', '/organizer-or-admin']) {
      const res = await request(app).get(path).set('Authorization', authHeader(user));
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    }
  });

  it('allows an ADMIN only on admin routes and on organizer routes that opt in', async () => {
    const admin = await createUser({ role: USER_ROLES.ADMIN });

    const adminRoute = await request(app).get('/admin-only').set('Authorization', authHeader(admin));
    expect(adminRoute.status).toBe(200);
    expect(adminRoute.body.data.role).toBe('ADMIN');

    const userRoute = await request(app).get('/user-only').set('Authorization', authHeader(admin));
    expect(userRoute.status).toBe(403);

    const organizerStrict = await request(app)
      .get('/organizer-only')
      .set('Authorization', authHeader(admin));
    expect(organizerStrict.status).toBe(403);
    expect(organizerStrict.body.message).toBe('You are not allowed to do this');

    const organizerAllowed = await request(app)
      .get('/organizer-or-admin')
      .set('Authorization', authHeader(admin));
    expect(organizerAllowed.status).toBe(200);
    expect(organizerAllowed.body.data).toEqual({ role: 'ADMIN', organizerId: null });
  });

  it('blocks an ORGANIZER role without an approved organizer profile', async () => {
    const organizerUser = await createUser({ role: USER_ROLES.ORGANIZER });

    const noProfile = await request(app)
      .get('/organizer-only')
      .set('Authorization', authHeader(organizerUser));
    expect(noProfile.status).toBe(403);
    expect(noProfile.body.message).toBe('Organizer account is not approved');

    for (const status of ['PENDING', 'REJECTED', 'SUSPENDED']) {
      await Organizer.deleteMany({ userId: organizerUser._id });
      await createOrganizer(organizerUser._id, status);

      const res = await request(app)
        .get('/organizer-only')
        .set('Authorization', authHeader(organizerUser));
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Organizer account is not approved');
    }
  });

  it('allows an approved organizer and attaches the organizer profile', async () => {
    const organizerUser = await createUser({ role: USER_ROLES.ORGANIZER });
    const organizer = await createOrganizer(organizerUser._id, 'APPROVED');

    const res = await request(app)
      .get('/organizer-only')
      .set('Authorization', authHeader(organizerUser));

    expect(res.status).toBe(200);
    expect(res.body.data.organizerId).toBe(String(organizer._id));
    expect(res.body.data.status).toBe('APPROVED');
  });

  it('uses the database role, not the role claim in the JWT', async () => {
    const user = await createUser({ role: USER_ROLES.USER });

    // Forged claim: role ADMIN, but database user is USER.
    const forged = jwt.sign(
      { sub: String(user._id), role: USER_ROLES.ADMIN },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '15m' }
    );
    const forgedAdmin = await request(app).get('/admin-only').set('Authorization', `Bearer ${forged}`);
    expect(forgedAdmin.status).toBe(403);

    // A stale claim cannot downgrade or upgrade a real database role change either.
    await User.updateOne({ _id: user._id }, { $set: { role: USER_ROLES.ADMIN } });
    const staleClaim = await request(app)
      .get('/admin-only')
      .set('Authorization', `Bearer ${signAccessToken(user)}`);
    expect(staleClaim.status).toBe(200);
    expect(staleClaim.body.data.role).toBe('ADMIN');
  });

  it('rejects a token with the old tokenVersion even when issued in the same second as the password change', async () => {
    const user = await createUser();
    const nowSeconds = Math.floor(Date.now() / 1000);

    // Same iat second as passwordChangedAt, old tokenVersion 0: must be rejected.
    const sameSecondOldToken = jwt.sign(
      { sub: String(user._id), role: USER_ROLES.USER, tv: 0, iat: nowSeconds, exp: nowSeconds + 900 },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256' }
    );
    // Token without a tv claim (legacy shape) also counts as version 0.
    const legacyToken = jwt.sign(
      { sub: String(user._id), role: USER_ROLES.USER, iat: nowSeconds, exp: nowSeconds + 900 },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256' }
    );
    await User.updateOne(
      { _id: user._id },
      { $set: { tokenVersion: 1, passwordChangedAt: new Date(nowSeconds * 1000) } }
    );

    for (const token of [sameSecondOldToken, legacyToken]) {
      const res = await request(app).get('/user-only').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ success: false, message: 'Invalid or expired token' });
    }

    const currentToken = jwt.sign(
      { sub: String(user._id), role: USER_ROLES.USER, tv: 1, iat: nowSeconds, exp: nowSeconds + 900 },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256' }
    );
    const allowed = await request(app).get('/user-only').set('Authorization', `Bearer ${currentToken}`);
    expect(allowed.status).toBe(200);
  });

  it('rejects a token with a non-integer tokenVersion claim', async () => {
    const user = await createUser();
    const nowSeconds = Math.floor(Date.now() / 1000);
    const badToken = jwt.sign(
      { sub: String(user._id), role: USER_ROLES.USER, tv: '1', iat: nowSeconds, exp: nowSeconds + 900 },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256' }
    );

    const res = await request(app).get('/user-only').set('Authorization', `Bearer ${badToken}`);
    expect(res.status).toBe(401);
  });

  it('rejects tokens issued before the last password change', async () => {
    const user = await createUser();
    const nowSeconds = Math.floor(Date.now() / 1000);
    const oldToken = jwt.sign(
      { sub: String(user._id), role: USER_ROLES.USER, iat: nowSeconds - 60, exp: nowSeconds + 900 },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256' }
    );
    await User.updateOne({ _id: user._id }, { $set: { passwordChangedAt: new Date() } });

    const res = await request(app).get('/user-only').set('Authorization', `Bearer ${oldToken}`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Invalid or expired token' });
  });

  it('rejects a deactivated account even with a valid token', async () => {
    const user = await createUser({ isActive: false });
    const res = await request(app).get('/user-only').set('Authorization', authHeader(user));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ success: false, message: 'Account is disabled' });
  });
});
