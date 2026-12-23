# BOOKTORA API Server

Express 5 REST API for BOOKTORA. Phase 2 delivered the backend foundation
(configuration, MongoDB connection, models, utilities, security middleware,
health endpoint). Phase 3 adds authentication, user profile management and
role-based authorization. Phase 5 adds public event reads, booking holds,
coupon validation, Stripe test-mode payments, webhooks, tickets and an admin
refund endpoint. Phase 6 adds user dashboard statistics, booking list view
filters/search and own-notification endpoints. Phase 7 adds the admin
platform management API (`/api/admin`), an append-only admin activity log,
user/organizer/event moderation, booking and payment oversight, and admin
refund activity logging. Phase 8 adds production deployment configuration,
refund crash recovery and Render production notes (see section 12 and
`docs/DEPLOYMENT_GUIDE.md`).

- Runtime: Node.js 20+ (developed on Node 26)
- Language: modern JavaScript, ES modules
- Database: MongoDB with Mongoose 9

## 1. Install

Run from the `server/` folder:

```bash
cd server
npm install
```

## 2. Environment variables

Copy the example file and fill in your values:

```bash
cp .env.example .env
```

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `test` or `production` |
| `PORT` | No | `5000` | API port |
| `CLIENT_URL` | No | `http://localhost:5173` | Only allowed CORS origin (no trailing slash). Outside production, the other loopback spelling (`localhost` vs `127.0.0.1`) with the same protocol and port is also allowed. |
| `MONGODB_URI` | **Yes** | – | `mongodb://` or `mongodb+srv://` connection string |
| `JWT_ACCESS_SECRET` | **Yes** | – | Random secret, at least 32 characters, signs access tokens |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` | Access token lifetime |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Refresh token and cookie lifetime |
| `COOKIE_SECURE` | No | `false` | Adds the `Secure` cookie flag locally; production always sets it |
| `COOKIE_SAME_SITE` | No | `lax` | Refresh cookie `SameSite`: `lax`, `strict` or `none`. `none` forces Secure and is for cross-site frontend/API setups |
| `BCRYPT_ROUNDS` | No | `12` | Password hash cost (4–15) |
| `LOG_LEVEL` | No | `debug` locally, `info` in production | `debug`, `info`, `warn` or `error` |
| `STRIPE_SECRET_KEY` | No | – | Stripe test secret key (Phase 5) |
| `STRIPE_WEBHOOK_SECRET` | No | – | Stripe webhook signing secret (Phase 5) |
| `HOLD_EXPIRY_MINUTES` | No | `10` | Payment hold lifetime for pending bookings |
| `PLATFORM_FEE_PERCENT` | No | `0` | Platform fee percent |
| `DEFAULT_CURRENCY` | No | `INR` | 3-letter currency code for money stored in minor units |
| `ADMIN_EMAIL` | No | – | Seed admin email (later phases) |
| `ADMIN_PASSWORD` | No | – | Seed admin password, 8+ characters (later phases) |

Generate a strong JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

There is no `JWT_REFRESH_SECRET`. Refresh tokens are opaque random strings, not
JWTs. Only their SHA-256 hash is stored in the database.

The server validates all variables at startup. If a required value is missing or
invalid, the process prints the field errors and exits with code 1. It does not
start listening without a working MongoDB connection.

## 3. Database setup

### Option A — Local MongoDB (Windows, macOS, Linux)

1. Install MongoDB Community Server 7 or newer from
   <https://www.mongodb.com/try/download/community> (or use Docker:
   `docker run -d --name booktora-mongo -p 27017:27017 mongo:7`).
2. Start the server (`mongod`). The default local URI is:
   `mongodb://127.0.0.1:27017/booktora`
3. Optional but recommended: run a single-node replica set. A replica set enables
   multi-document transactions in later phases (the design also works on a
   standalone server).

   ```bash
   mongod --replSet rs0 --dbpath "C:/data/booktora"
   # then in another terminal:
   mongosh --eval "rs.initiate()"
   ```

   Set `MONGODB_URI=mongodb://127.0.0.1:27017/booktora?replicaSet=rs0` when you
   use the replica set.
4. Put the URI in `server/.env` as `MONGODB_URI`.

### Option B — MongoDB Atlas

1. Create a free cluster at <https://www.mongodb.com/cloud/atlas>.
2. Create a database user (Database Access) with read/write access.
3. Allow your IP in Network Access (or the host IP of your API server).
4. Copy the connection string (Drivers → Node.js), add the database name
   `booktora` before the query string, and set it as `MONGODB_URI`:

   ```
   mongodb+srv://<user>:<password>@<cluster>.mongodb.net/booktora?retryWrites=true&w=majority
   ```

   URL-encode special characters in the password.

Collections and indexes are created automatically by Mongoose from the model
definitions on first use. No manual migration is needed.

### Development seed data

The public website shows only events that exist in MongoDB with status
`PUBLISHED` and a future `startDate`. A new local database has no events, so the
public pages show an empty state until data exists.

Seed a local development database with 15 realistic published events and two
approved organizer accounts:

```bash
cd server
npm run seed:dev
```

- Requires MongoDB to be running and `MONGODB_URI` in `server/.env`.
- Events are keyed by `slug`. Running the script again updates the same
events and does not create duplicates. Ticket tier ids and sold counts are kept.
- The script refuses to run when `NODE_ENV=production`, and refuses a non-local
  database unless `ALLOW_NON_LOCAL_SEED=true` is set. It never runs automatically
  with the server and never deletes data.
- Development organizer logins: `organizer@booktora.test` and
  `events@booktora.test`, password `OrganizerPass1234`.
- Cover images use remote Unsplash URLs and need internet access. The event card
  image fallback is used when an image cannot load.

If MongoDB is not installed as a service, start it before the server, for
example: `mongod --dbpath server/.data/db` (the `.data/` folder is ignored by
Git). Then start the API (`npm run dev`) and the client (`npm run dev`).

## 4. Development commands

Run from `server/`:

| Command | Purpose |
|---|---|
| `npm run dev` | Start the API with auto-restart (`node --watch`) |
| `npm start` | Start the API once |
| `npm test` | Run the test suite once (Vitest) |
| `npm run test:watch` | Run tests in watch mode |

After `npm run dev`, check the health endpoint:

```bash
curl http://127.0.0.1:5000/api/health
```

Healthy response (`200`):

```json
{
  "success": true,
  "message": "Service is healthy",
  "data": {
    "status": "ok",
    "db": "connected",
    "environment": "development",
    "timestamp": "2026-12-22T10:00:00.000Z",
    "uptime": 12.34
  }
}
```

When the database is not connected the endpoint returns `503` with
`data.status: "unavailable"` and `data.db: "disconnected"`.

## 5. Authentication (Phase 3)

### Tokens and cookies

- **Access token:** JWT signed with `HS256` and `JWT_ACCESS_SECRET`, lifetime
  `JWT_ACCESS_EXPIRES_IN` (default 15 minutes). Payload is `{ sub, role, tv }`,
  where `tv` is `User.tokenVersion` at issue time. The client sends it as
  `Authorization: Bearer <token>` and keeps it in memory.
- **Refresh token:** random opaque token (48 bytes). The API sends it in an
  `HttpOnly` cookie named `refreshToken` and stores only its SHA-256 hash in
  `User.refreshTokenHash` with `User.refreshTokenExpiresAt`.
- **Cookie settings:** `HttpOnly`, `SameSite` from `COOKIE_SAME_SITE` (default
  `Lax`), `Path=/api/auth`, `Max-Age` equal to the refresh lifetime (7 days),
  `Secure` when `COOKIE_SECURE=true`, `NODE_ENV=production` or
  `COOKIE_SAME_SITE=none`.
- **Rotation:** every successful `POST /api/auth/refresh` replaces the stored
  hash with a new one using a conditional update. The old token stops working
  at once. A missing, expired, unknown or already-rotated token returns `401`
  and clears the cookie.
- **Single session per user:** the schema stores one refresh hash per user, so
  a new login replaces the refresh token of the previous login.
- **Logout:** removes the stored refresh hash (matched by cookie hash, or by a
  valid access token when no cookie is sent) and clears the cookie.
- **Password change:** sets `passwordChangedAt`, atomically increments
  `User.tokenVersion`, clears the refresh session and clears the cookie. Every
  access token issued before the change has an older `tv` claim and is rejected
  immediately, including tokens issued in the same second. Refresh tokens issued
  before the change stop working because the hash is gone. Tokens without a `tv`
  claim count as version 0; a non-integer `tv` is rejected.
- No password, password hash, refresh token or refresh-token hash is returned in
  any API response. Passwords are hashed with bcrypt (`BCRYPT_ROUNDS`, default 12).

### Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Create a `USER` account, return safe user + access token, set refresh cookie |
| POST | `/api/auth/login` | Public | Sign in, return safe user + access token, set refresh cookie |
| POST | `/api/auth/refresh` | Refresh cookie | Rotate refresh token, return safe user + new access token |
| POST | `/api/auth/logout` | Cookie or access token | Revoke session and clear cookie |
| GET | `/api/auth/me` | Bearer | Current user plus `organizer` summary (`null` when no profile) |
| GET | `/api/users/me` | Bearer | Own profile |
| PATCH | `/api/users/me` | Bearer | Update `name`, `phone`, `avatarUrl` (unknown keys stripped) |
| PATCH | `/api/users/me/password` | Bearer | Change password with `currentPassword` and `newPassword` |
| GET | `/api/users/me/stats` | Bearer | Own dashboard counts, profile completion and recent 5 bookings (Phase 6) |
| GET | `/api/health` | Public | API status, database status, environment, timestamp, uptime |

Registration always creates role `USER`; a `role` field in the body is ignored.
The profile update endpoint strips `role`, `email`, `isActive` and any other
unknown key. Login returns the same `401 "Invalid email or password"` for a
wrong password and an unknown email. An inactive account gets
`403 "Account is disabled"` only after a correct password.

### Authorization middleware

- `authenticate` (`src/middleware/auth.js`): checks the Bearer token, reloads the
  user by `sub`, requires `isActive`, rejects tokens issued before
  `passwordChangedAt`, and sets `req.user` from the database.
- `authorize(...roles)` (`src/middleware/authorize.js`): allows only the listed
  roles. Roles are read from `req.user`, never from the token claim or body.
- `requireApprovedOrganizer({ allowAdmin })`: requires role `ORGANIZER` and an
  organizer profile with status `APPROVED`. Use `{ allowAdmin: true }` on routes
  where the approved permission matrix also allows admins.

### Rate limits

- `POST /api/auth/register` and `POST /api/auth/login`: 10 requests / 15 min / IP.
- `POST /api/auth/refresh`: 60 requests / 15 min / IP.
- Global API limit: 300 requests / 15 min / IP.
- Rate-limit counters are in memory per process and reset on restart.

### Not implemented in Phase 3

- `POST /api/auth/forgot-password` and `POST /api/auth/reset-password/:token`:
  deferred until an email provider is chosen (no safe way to deliver the token).
- `POST /api/auth/verify-email` and `POST /api/auth/resend-verification`: deferred
  for the same reason.
- Admin user-management endpoints: implemented in Phase 7 (`/api/admin/*`, admin role only).
- Email verification sending and password reset email delivery: deferred until an email provider is chosen.

## 6. Tests

```bash
npm test
```

- Runner: Vitest, with Supertest for HTTP tests.
- Database tests use `mongodb-memory-server`, a real MongoDB server in memory.
  The first run downloads the MongoDB binary (needs internet access) and caches it.
- Test environment variables are set in `tests/setup.js` (including a low
  `BCRYPT_ROUNDS=4` for speed); tests do not read your `.env`.

Test files:

| File | Covers |
|---|---|
| `tests/env.test.js` | Environment validation and defaults |
| `tests/db.test.js` | Connection success, failure and disconnection handling |
| `tests/server.test.js` | Entry point exits on bad config and failed DB connection |
| `tests/health.test.js` | `/api/health` with and without a database |
| `tests/app.test.js` | Security headers, CORS, body limits, rate limit, 404, error handler |
| `tests/validation.test.js` | Zod validation middleware |
| `tests/utils.test.js` | ApiError, response helper, catchAsync, pagination, logger |
| `tests/models.test.js` | The Phase 2 Mongoose models, validation, unique and compound indexes |
| `tests/token.test.js` | Token helpers, durations, `tv` claim, token version parsing, cookie options, safe user shape |
| `tests/auth.test.js` | Register, login, refresh rotation, replay, logout, profile update, password change (including same-second issuance and change), rate limit |
| `tests/authorization.test.js` | Role matrix, organizer approval check, forged role claim, inactive account, stale/missing/non-integer token version, old token after password change |
| `tests/events.test.js` | Public event list, featured, detail by slug, filters and 404 |
| `tests/booking.test.js` | Booking holds, pricing, coupons, idempotency, inventory limits, expiry, cancellation, ownership, rate limits |
| `tests/payment.test.js` | Payment intents, Stripe webhook signatures and idempotency, confirmation and tickets, late payments, refunds, concurrency guards, payment history |
| `tests/dashboard.test.js` | Dashboard stats and auth/ownership, profile completion, recent bookings, booking view filters/search/validation, notifications list/unread/count/mark read/read-all/delete/ownership |
| `tests/admin.test.js` | Phase 7 admin authorization, stats and revenue rules, charts, user management and last-admin protection, organizer transitions, event moderation/unpublish/delete, booking and payment oversight, refund reuse and Stripe failure, activity log |

## 7. Folder structure

```
server/
  src/
    config/        env.js, db.js, constants.js
    models/        User, Organizer, Event, Booking, Payment, Review, Notification, Coupon, AdminActivityLog
    controllers/   health, auth, user, notification, event, booking, payment, coupon, admin controllers
    services/      auth, user, notification, event, booking, payment, stripe, inventory, coupon, admin, activity
    routes/        index.js, health, auth, user, notification, event, booking, payment, paymentWebhook, coupon, admin
    middleware/    validate.js, errorHandler.js, notFound.js, rateLimit.js, auth.js, authorize.js
    validators/    common, auth, user, notification, event, booking, payment, coupon, admin validators
    utils/         ApiError.js, sendResponse.js, catchAsync.js, pagination.js, logger.js,
                   validators.js, tokens.js, cookies.js, password.js, safeUser.js, codes.js
    jobs/          expireHolds.job.js (releases expired booking holds)
    app.js         Express app factory (no listener)
    server.js      Entry point: env, DB connect, listen, graceful shutdown
  tests/           Vitest + Supertest tests and helpers
  .env.example
  vitest.config.js
  package.json
```

## 8. Response format and errors

Success: `{ "success": true, "message": "...", "data": ..., "meta"?: ... }`

Error: `{ "success": false, "message": "...", "errors"?: [{ "field": "...", "message": "..." }] }`

The central error handler maps validation errors to `400`, invalid identifiers
to `400`, duplicate keys to `409`, oversized bodies to `413`, rate limits to
`429`, JWT errors to `401`, and unexpected errors to `500` without internal
details or stack traces in production.

## 9. Booking, payments and tickets (Phase 5)

### Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/events` | Public | Published upcoming events (filters, sort, pagination) |
| GET | `/api/events/featured` | Public | Featured published events |
| GET | `/api/events/:slug` | Public | Public event detail with ticket tiers and `available` counts |
| POST | `/api/bookings` | Bearer + `Idempotency-Key` | Create a 10-minute hold; optional `attendees`, optional `couponCode` |
| GET | `/api/bookings/me` | Bearer | Own bookings (status filter, pagination) |
| GET | `/api/bookings/:bookingRef` | Bearer (owner/admin/organizer) | Booking detail; owner sees attendees only when CONFIRMED |
| POST | `/api/bookings/:bookingRef/cancel` | Bearer (owner/admin) | Cancel pending or confirmed booking; `refundRequired` flag |
| GET | `/api/bookings/:bookingRef/tickets` | Bearer (owner) | Ticket codes; `409` unless CONFIRMED |
| POST | `/api/coupons/validate` | Bearer | Coupon preview (no usage reserved) |
| POST | `/api/payments/intents` | Bearer (owner) | Create/reuse Stripe PaymentIntent, or confirm a free booking |
| POST | `/api/payments/webhook` | Stripe signature | Authoritative payment/refund events (raw body) |
| GET | `/api/payments/me` | Bearer | Own payment history |
| GET | `/api/payments/:id` | Bearer (owner/admin) | Payment detail |
| POST | `/api/payments/:id/refund` | Admin | Full refund of the remaining amount |

### Pricing and money

- All amounts are integers in minor units (paise for INR). Example: a ₹1,499 ticket is `149900` in the database and is sent to Stripe as `amount: 149900, currency: 'inr'`.
- The server calculates subtotal, coupon discount, platform fee (`PLATFORM_FEE_PERCENT`, default 0) and total. Client prices and totals are ignored.
- Stripe receives the server-side booking total and currency; the webhook verifies `amount_received`/`amount` and `currency` against both Payment and Booking before confirming.

### Inventory and expiry

- Holds reserve stock with one atomic conditional update on the Event document; no multi-document transactions are assumed, so standalone MongoDB is safe.
- Holds expire after `HOLD_EXPIRY_MINUTES` (default 10). `jobs/expireHolds.job.js` runs periodically; read endpoints also expire due holds lazily.
- Status changes are conditional updates, so expiry, cancellation and webhooks can release stock or issue tickets at most once.
- Cancelling a paid CONFIRMED booking releases stock (unless the event was cancelled and stock is frozen) and sets `refundRequired: true` on the payment for admin refund.

### Webhook and payment integrity

- The webhook route is mounted BEFORE `express.json()` and uses `express.raw`, so signature verification runs on the exact bytes Stripe signed.
- Event IDs are claimed on the Payment record (`processedWebhookEventIds`); duplicates are acknowledged with `duplicate: true`. Out-of-order failure/cancel events never downgrade a SUCCEEDED payment or CONFIRMED booking.
- Booking confirmation and ticket codes happen only inside the verified webhook (or the server-side free-booking path when total is 0). The frontend success from Stripe Elements is not proof of payment.
- Late payment after expiry: the server tries to atomically re-reserve stock and revive the EXPIRED booking. If stock is unavailable, the payment is marked SUCCEEDED with `refundRequired: true`, no tickets are issued, and a SYSTEM notification is sent. CANCELLED bookings are never revived.
- PaymentIntent attempts use Stripe idempotency key `payment-intent-<bookingRef>-<attemptNumber>` and a unique `Payment.idempotencyKey`, so concurrent intent requests store one attempt and return the same client secret.
- Admin refunds take an atomic `refundInProgress` claim before calling Stripe; concurrent refund requests get one `200` and one or more `409`. A Stripe error releases the claim so a retry can succeed. The claim stores `refundStartedAt` and `refundClaimId`: a claim older than 10 minutes is treated as stale after a crash and can be taken over. Before a retry that follows an earlier unfinished claim, the server lists the PaymentIntent's refunds at Stripe (`stripe.refunds.list`). If Stripe already has a live (non-failed, non-canceled) refund, the server records it and does not create a new refund. This covers outages longer than 24 hours, because Stripe expires idempotency keys after 24 hours. Within 24 hours the old key is still reused as a second guard. Refund webhooks return `409` only while a claim is active. The refund list update never stores the same Stripe refund id twice.
- Rate limits per user: bookings 20 / 10 min, payment intents 20 / 10 min, coupon validation 60 / 10 min.
- No card number or CVC is stored. Only a label such as `card: visa ****4242` is saved from Stripe webhook details.

### Stripe test-mode setup (manual)

1. Create or sign in to a Stripe account and switch to **Test mode**.
2. Copy the **Secret key** (`sk_test_...`) from Developers → API keys into `server/.env` as `STRIPE_SECRET_KEY`.
3. Copy the **Publishable key** (`pk_test_...`) into `client/.env` as `VITE_STRIPE_PUBLISHABLE_KEY`.
4. Webhook secret:
   - Local development with Stripe CLI:
     ```bash
     stripe listen --forward-to http://127.0.0.1:5000/api/payments/webhook
     ```
     Copy the printed `whsec_...` into `server/.env` as `STRIPE_WEBHOOK_SECRET`.
   - Or add an endpoint in Developers → Webhooks pointing to your public URL + `/api/payments/webhook`, subscribe to `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `payment_intent.processing`, `charge.refunded`, `refund.created`, `refund.updated`, then copy its signing secret.
5. Start MongoDB, then `npm run dev` in `server/` and `client/`. The client uses the live API only (sample mode was removed).
6. Pay with Stripe test card `4242 4242 4242 4242`, any future expiry, any CVC and any postal code.

Never commit real or test secret keys. `server/.env` and `client/.env` must not be committed.

### Environment variables added in Phase 5

- `STRIPE_SECRET_KEY` — Stripe test secret key (server only).
- `STRIPE_WEBHOOK_SECRET` — Stripe webhook signing secret (server only).
- `HOLD_EXPIRY_MINUTES` — hold lifetime, default 10.
- `PLATFORM_FEE_PERCENT` — platform fee percent, default 0.
- `DEFAULT_CURRENCY` — default INR.

### Tests added in Phase 5

`tests/events.test.js`, `tests/booking.test.js`, `tests/payment.test.js`. Stripe network calls are mocked; webhook signatures use real Stripe test signing. No real charges are made.

## 10. User dashboard (Phase 6)

### Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/users/me/stats` | Bearer | Own dashboard counts, profile completion, 5 recent bookings |
| GET | `/api/bookings/me` | Bearer | Now accepts `filter=all\|upcoming\|completed\|cancelled\|pending` and `q` (event title or booking reference) |
| GET | `/api/notifications/me` | Bearer | Own notifications (`unreadOnly=true`, pagination), newest first |
| GET | `/api/notifications/me/unread-count` | Bearer | `{ count }` of unread own notifications |
| PATCH | `/api/notifications/me/read-all` | Bearer | Mark all own notifications read; returns `{ modifiedCount }` |
| PATCH | `/api/notifications/:id/read` | Bearer (owner) | Mark one own notification read |
| DELETE | `/api/notifications/:id` | Bearer (owner) | Delete one own notification |

### Rules

- All dashboard data is scoped to `req.user._id` from the verified access token; no user id is accepted from the client.
- `GET /api/users/me/stats` returns `data: { stats, profileCompletion, recentBookings }`. `stats` has `totalBookings`, `upcomingEvents`, `completedEvents`, `cancelledBookings` and `pendingBookings`. `upcomingEvents` = `CONFIRMED` bookings whose `eventSnapshot.endDate` is after now; `completedEvents` = `CONFIRMED` with an end date at or before now. `profileCompletion` checks name, email, phone, avatarUrl and isEmailVerified (5 items, new user 40%). `recentBookings` has up to 5 newest summaries.
- Booking `filter=upcoming|completed|cancelled|pending` uses the same definitions as stats. `q` is trimmed, 1–100 characters, regex-escaped and case-insensitive; an empty `q` is ignored. Invalid values return `400`.
- Notification queries always include `userId`; another user's notification id returns `404 "Notification not found"`. Serializers omit `userId` and `metadata`. Messages: `Notifications fetched`, `Unread count fetched`, `All notifications marked as read`, `Notification marked as read`, `Notification deleted`.
- No database schema change was needed: `Notification` and the booking event snapshot fields already existed.

### Tests added in Phase 6

`tests/dashboard.test.js`: 14 tests covering guest access, stats empty and user-specific data, recent booking limit and order, booking filters and search, regex escaping, invalid query values, hidden other-user bookings, notification list/unread filter/pagination/count/mark read/read-all/delete, ownership `404` and validation errors.

Current backend test result (after Phase 7): 16 files, 244 tests passed, 0 failed.

## 11. Admin platform management (Phase 7)

### Endpoints

Every route below requires `Authorization: Bearer <token>` for an active user with role `ADMIN`. The whole router uses `authenticate, authorize(USER_ROLES.ADMIN)`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/stats` | Overview counts, payment volume, refunds, net revenue, 30-day UTC zero-filled charts, distributions and recent activity |
| GET | `/api/admin/analytics/revenue` | Revenue buckets (`from`, `to`, `groupBy=day\|week\|month`) |
| GET | `/api/admin/users` | Users list (`q`, `role`, `isActive`, pagination) |
| GET | `/api/admin/users/:id` | User details with organizer summary, booking count and bookings |
| PATCH | `/api/admin/users/:id` | Change role (`USER` ↔ `ADMIN`) or `isActive` |
| GET | `/api/admin/organizers` | Organizer profiles (`status`, `q`, pagination) |
| GET | `/api/admin/organizers/:id` | Organizer details with its events |
| POST | `/api/admin/organizers/:id/approve` | `PENDING` → `APPROVED`, grants `ORGANIZER` role |
| POST | `/api/admin/organizers/:id/reject` | `PENDING` → `REJECTED` with reason |
| POST | `/api/admin/organizers/:id/suspend` | `APPROVED` → `SUSPENDED` with reason |
| POST | `/api/admin/organizers/:id/restore` | `SUSPENDED` → `APPROVED` |
| GET | `/api/admin/events` | All events (`status`, `category`, `q`, `organizerId`, pagination) |
| GET | `/api/admin/events/:id` | Full event plus booking/payment statistics |
| POST | `/api/admin/events/:id/approve` | `PENDING_REVIEW` → `PUBLISHED` |
| POST | `/api/admin/events/:id/reject` | `PENDING_REVIEW` → `REJECTED` with reason |
| POST | `/api/admin/events/:id/unpublish` | `PUBLISHED` → `DRAFT`; `409` when active bookings exist |
| PATCH | `/api/admin/events/:id/feature` | Set `isFeatured` |
| DELETE | `/api/admin/events/:id` | Delete `DRAFT`/`REJECTED` event with zero bookings |
| GET | `/api/admin/bookings` | All bookings (`status`, `paymentStatus`, `eventId`, `userId`, `q`, date range, pagination) |
| GET | `/api/admin/bookings/:bookingRef` | Booking detail with user, organizer and payments/refunds |
| GET | `/api/admin/payments` | All payments (`status`, `refundRequired`, `q`, date range, pagination) |
| GET | `/api/admin/activity` | Admin activity log (`action`, `targetType`, pagination) |

Admin refunds reuse the existing `POST /api/payments/:id/refund` endpoint. Wiring added in `payment.controller.js`: after a successful refund, a `REFUND_PROCESSED` activity entry is written.

### Rules

- **Revenue:** only `SUCCEEDED`, `PARTIALLY_REFUNDED` and `REFUNDED` payments count. `totalPaymentVolume = Σ amount`, `totalRefunds = Σ amountRefunded`, `netRevenue = volume − refunds`. Pending, failed and canceled payments are excluded. Analytics group by `paidAt` in UTC.
- **Users:** role changes accept only `USER` or `ADMIN`. `ORGANIZER` accounts are managed by organizer approval/suspension. Self role change and self suspension are blocked; the last active administrator is protected with `409`. Suspension clears the refresh session. No password hash, token or reset field is returned.
- **Organizers:** approve only `PENDING`, reject only `PENDING` with a 3–500 character reason, suspend only `APPROVED` with a reason, restore only `SUSPENDED`. Every action notifies the applicant and writes an activity entry.
- **Events:** approve/reject only `PENDING_REVIEW`. Unpublish only `PUBLISHED` and only when no `CONFIRMED`/`PENDING_PAYMENT` bookings exist; it clears `isFeatured` and `publishedAt`. Delete only `DRAFT`/`REJECTED` with zero bookings. Feature toggling works on any event. Actions notify the organizer and write activity entries.
- **Refunds:** the Phase 5 service keeps its atomic `refundInProgress` claim and Stripe confirmation rules. A Stripe failure returns `502`, releases the claim and writes no refund activity; the payment never becomes `REFUNDED` before Stripe confirms.
- **Activity log:** new `AdminActivityLog` model (collection `adminactivitylogs`) stores `adminId`, `action`, `targetType`, `targetId`, `metadata` and timestamps. Logging never throws into the action flow. Listing joins the admin as `{ _id, name, email }`. Never stores passwords, hashes, tokens, payment secrets or card details.
- **Validation and errors:** Zod schemas in `validators/admin.validator.js`; invalid ids/queries return `400`; wrong states return `409`; unknown resources return `404`; all responses use the standard envelope.

### Files added in Phase 7

- `src/models/AdminActivityLog.js`
- `src/validators/admin.validator.js`
- `src/services/activity.service.js`, `src/services/admin.service.js`
- `src/controllers/admin.controller.js`
- `src/routes/admin.routes.js` (mounted at `/admin` in `src/routes/index.js`)
- `tests/admin.test.js`

### Tests added in Phase 7

`tests/admin.test.js`: 23 tests covering authorization (401 guest, 403 user/organizer), empty and populated stats, revenue grouping and exclusions, user management and last-admin protection, organizer transitions, event moderation/unpublish/delete safety, booking/payment oversight, refund reuse and Stripe failure, and the activity log. `stripe.service.createRefund` is mocked; no real charges are made.

Full backend test result (after Phase 8 review): 16 files, 252 tests passed, 0 failed. Phase 8 added tests for stale refund claim recovery, active claim blocking, stale-claim webhook handling, `COOKIE_SAME_SITE`, and `LOG_LEVEL`. The review added tests for refund reconciliation after an outage longer than 24 hours, retry when Stripe has only failed refunds, no duplicate when Stripe has a pending refund, and a failed Stripe refund list call.

## 12. Production deployment (Render)

BOOKTORA uses Render for the API, Vercel for the frontend, MongoDB Atlas for the
database and Stripe in TEST mode. Full manual steps are in
`docs/DEPLOYMENT_GUIDE.md`. Template files: `.env.example` (development) and
`.env.production.example` (production).

Render settings:

- Root directory: `server`
- Build command: `npm install`
- Start command: `npm start` (`node src/server.js`)
- Health check path: `/api/health`
- Runtime: Node 20 or newer

Production environment variables: `NODE_ENV=production`, `CLIENT_URL` (exact
frontend origin, no trailing slash), `MONGODB_URI`, `JWT_ACCESS_SECRET` (32+
characters), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DEFAULT_CURRENCY=INR`
and optionally `COOKIE_SAME_SITE`, `JWT_ACCESS_EXPIRES_IN`,
`JWT_REFRESH_EXPIRES_IN`, `BCRYPT_ROUNDS`, `HOLD_EXPIRY_MINUTES`,
`PLATFORM_FEE_PERCENT`, `COOKIE_SECURE`, `LOG_LEVEL`. Do not set `PORT`; Render
provides it.

Production behavior that is already built in:

- `trust proxy` 1 behind Render's proxy, so rate limits see the real client IP.
  Rate-limit counters are in memory per instance: keep one instance for the
  first deployment; if you run more than one, add a shared store (see
  `docs/DEPLOYMENT_GUIDE.md` section 4).
- Secure refresh cookie; choose `COOKIE_SAME_SITE=lax` for same-site subdomains
  on a custom domain (recommended) or `none` when frontend and API are on
  different sites (for example `vercel.app` and `onrender.com`). Third-party
  cookies can be blocked by browsers.
- Helmet headers, disabled `x-powered-by`, CORS restricted to `CLIENT_URL`.
- No stack traces or internal details in 5xx responses; logs never include
  bodies, tokens or secrets.
- Graceful shutdown on `SIGTERM`; server exits if MongoDB is unreachable.
- Stripe webhook URL: `https://<render-service>/api/payments/webhook` (raw body,
  signature verified). Subscribe to `payment_intent.succeeded`,
  `payment_intent.payment_failed`, `payment_intent.canceled`,
  `payment_intent.processing`, `charge.refunded`, `refund.created` and
  `refund.updated`.

Local production-mode check (Phase 8): a real `NODE_ENV=production` server
process against a disk-backed MongoDB passed 49/49 checks: health, Helmet,
CORS allow/deny, Secure HttpOnly cookies, sanitized errors, webhook signature
rejection, auth, persistence across server restart and database restart for all
9 collections, and key unique/partial indexes. MongoDB Atlas and Render were not
connected because no credentials were available in the workspace.
