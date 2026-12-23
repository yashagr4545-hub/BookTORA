# ARCHITECTURE.md

Last updated: 2026-12-23

BOOKTORA uses Phase 4 public website work below the approved backend.

## High-level architecture

- Backend: JavaScript ESM service with JWT access tokens in memory only and a refresh token in an HttpOnly cookie with SHA-256 hashed storage.
- Money: integer minor units, default INR.
- Ticket types are embedded in Event. Booking and Payment are separate.
- Pending-payment hold: 10 minutes.
- Stripe webhooks are source of truth for payment state.
- Controllers are thin. Services own business rules.
- Zod validates all input.
- Admin approval is required for organizers and event publication.
- Existing API envelope and database schema are preserved.

## Frontend architecture

- Frontend: TypeScript + React.
- Centralized Axios client.
- Typed event service and typed API types.
- React Query for server-state caching.
- Public routes in Phase 4: landing, event discovery, event details. Phase 5 added protected checkout and booking routes; Phase 6 added the protected `/dashboard` layout.
- All event data comes from the real API. Sample/preview mode was removed. The old sample fixture lives only in `client/src/test/fixtures/events.ts` for tests.
- `GET /api/health` drives the `ApiConnectionStatus` banner in the public layout (Connected, Backend unavailable, Database unavailable, Request failed).
- `EventImage` provides a CSS fallback for failed or missing images.
- Token storage rule: no localStorage or sessionStorage usage in the client source.

## Phase 4 boundary

Phase 4 implements the public website only. It does not add:

- fake payment or booking
- new backend endpoints
- localStorage for tokens
- organizer dashboards

Preview/sample mode was removed after Phase 8. `VITE_USE_SAMPLE_DATA` is no longer read by the client. Every page uses the real API, and API errors are shown as errors with no fallback data.

## Images

Maximum 8 reusable images. Existing images are kept. No additional decorative images are generated for Phase 4.

## Phase 6 architecture (user dashboard)

- **Layers:** existing routes → controllers → services → models. `user.service.js` adds `getDashboardStats` and `computeProfileCompletion`; `booking.service.js` adds `buildUserBookingFilter` for `filter`/`q`; `notification.service.js` adds own-notification list, count, read and delete operations.
- **Ownership:** dashboard endpoints use only `req.user._id` from `authenticate`; no user id is accepted from query or body. Notification reads/updates/deletes include `userId` in the query and return `404` for other users' ids.
- **Booking view filters:** `upcoming` and `completed` split `CONFIRMED` bookings by `eventSnapshot.endDate` against the current time; `cancelled` and `pending` use status. Search escapes regex characters and matches booking reference or event title.
- **Dashboard frontend:** `DashboardLayout` is a nested protected route under `/dashboard` with a desktop sidebar and a mobile menu (`aria-expanded`, `aria-controls`, Escape close, close on route change). Pages: overview, profile, bookings list, booking details, security, notifications. `/account/bookings` redirects to `/dashboard/bookings`; `/account/bookings/:bookingRef` remains for old links.
- **State:** React Query keys `['dashboard','stats']`, `['profile','me']`, `['bookings','me',{filter,q,page}]` and `['notifications',{unreadOnly,page}]`. Profile updates refresh both the profile cache and the in-memory auth user via `AuthContext.updateUser`.
- **Password change:** uses the existing password endpoint. After success the client navigates to `/login?notice=password-changed` with route state; the login page clears the in-memory session on mount and shows a success notice, avoiding a route-guard redirect race.
- **No schema change:** Notification and Booking fields used by Phase 6 already existed.

## Phase 7 architecture (admin dashboard and platform management)

- **Layers:** `routes/admin.routes.js` → `controllers/admin.controller.js` → `services/admin.service.js` → existing models. `services/activity.service.js` owns the audit log; `models/AdminActivityLog.js` is the only new model. `validators/admin.validator.js` validates every admin query, param and body. Controllers stay thin and return the standard envelope.
- **Authorization:** every route in `/api/admin` passes `authenticate` and `authorize(USER_ROLES.ADMIN)`. Roles come from the reloaded database user, never from the token claim or body. The frontend `AdminRoute` guard is only a UI helper; the backend enforces access on every request.
- **Dashboard stats and revenue:** `getAdminStats` computes counts from User, Organizer, Event, Booking and Payment. Revenue counts only `SUCCEEDED`, `PARTIALLY_REFUNDED` and `REFUNDED` payments: `netRevenue = Σ amount − Σ amountRefunded`. Pending, failed and canceled payments are excluded. Trend charts cover the last 30 UTC days with zero-filled days. `getRevenueAnalytics` groups the same rule by day, week or month using `paidAt`.
- **User management:** role changes are limited to `USER` ↔ `ADMIN`; the `ORGANIZER` role is managed only by organizer approval/suspension. Self role change and self suspension are blocked. The last active administrator is protected with a `409` check and a guarded update. Suspension clears the user's refresh session so existing sign-in sessions stop refreshing. Passwords, hashes, refresh fields and reset fields are never serialized.
- **Organizer management:** approve only `PENDING → APPROVED` (grants `ORGANIZER` role unless the account is an admin), reject only `PENDING → REJECTED` with a 3–500 character reason, suspend only `APPROVED → SUSPENDED` with a reason, restore only `SUSPENDED → APPROVED`. Each action creates a notification, returns the updated organizer and writes an activity log entry.
- **Event moderation:** approve/reject only `PENDING_REVIEW`; reject needs a reason. `unpublish` moves `PUBLISHED → DRAFT` only when no `CONFIRMED` or `PENDING_PAYMENT` bookings exist (otherwise `409`); it clears `isFeatured` and `publishedAt`. Delete is allowed only for `DRAFT`/`REJECTED` events with zero bookings. Featured toggling is allowed on any event. Each action is logged.
- **Booking and payment oversight:** the admin booking list returns each booking's user summary and chosen payment. Booking detail reuses the existing `serializeBookingDetail` with the `admin` viewer, adds the full safe user, organizer summary and the full payments array with refunds and `refundInProgress`. Payment lists add the refund-in-progress flag, booking summary and user summary.
- **Refund reuse:** the admin UI calls the existing Phase 5 endpoint `POST /api/payments/:id/refund`. The backend keeps its atomic `refundInProgress` claim and Stripe confirmation rules. Only after a successful refund does the controller write a `REFUND_PROCESSED` activity entry. A Stripe failure releases the claim, returns `502` and writes no refund activity.
- **Activity log:** `logAdminActivity` is append-only and never throws into the action flow. It stores the acting admin, action, target type/id and non-sensitive metadata only. Listing joins the admin as `{ _id, name, email }` and supports `action`, `targetType` and pagination filters.
- **Frontend:** admin pages are a standalone layout under `<AdminRoute />` and `AdminLayout`, outside the public layout. Routes: `/admin` overview, `/admin/users`, `/admin/users/:id`, `/admin/organizers`, `/admin/organizers/:id`, `/admin/events`, `/admin/events/:id`, `/admin/bookings`, `/admin/bookings/:bookingRef`, `/admin/payments`, `/admin/activity`. Guests are redirected to login with a redirect param; signed-in non-admins see an Access denied page. Charts are custom CSS bar components (no chart library).
- **State:** React Query keys under `['admin', ...]`; mutations invalidate `['admin']`. `services/admin.service.ts` wraps the admin API and `services/payment.service.ts` adds the refund call.

## Phase 8 architecture (production deployment)

- **Deployment stack:** Vercel serves the Vite SPA (`client/`), Render runs the Express API (`server/`), MongoDB Atlas stores the data, Stripe stays in test mode and GitHub holds the source. Configuration and manual steps are in `docs/DEPLOYMENT_GUIDE.md`.
- **Frontend build:** `client/vercel.json` adds the SPA rewrite (all paths to `/index.html`) and security/cache headers. `client/src/lib/env.ts` requires `VITE_API_URL` in production builds and has no localhost fallback in production code. Route-level `React.lazy` + `Suspense` in `AppRoutes.tsx` split checkout, dashboard, account and admin pages; Vite `manualChunks` split vendor code into `react`, `vendor`, `router`, `query`, `icons` and `stripe`.
- **Backend production behavior:** `NODE_ENV=production` enables `trust proxy` 1 for Render, forces Secure refresh cookies, hides stack traces in error responses and logs at `info` level. `PORT` comes from Render. Helmet, CORS restricted to `CLIENT_URL`, rate limits, the 100 kB JSON limit and the raw-body webhook route are unchanged.
- **Refresh cookie across sites:** `COOKIE_SAME_SITE` controls `SameSite` for the refresh cookie (default `lax`). Same-site subdomains (recommended) keep `lax`; frontend and API on different sites (for example `vercel.app` and `onrender.com`) need `none`, which forces Secure. Access tokens stay in memory, so Bearer requests work in both layouts.
- **Refund crash recovery:** `Payment.refundStartedAt` and `Payment.refundClaimId` extend the Phase 5 refund claim. A claim older than 10 minutes is stale and can be taken over by a retry. The claim id is kept across retries, so the Stripe idempotency key is stable and Stripe returns the original refund instead of creating a second one. Refund webhooks are rejected with `409` only while a claim is active. The refund list update is guarded so a Stripe refund id is never stored twice. Admin responses report `refundInProgress` only for an active claim.
- **Restart safety:** hold expiry, inventory release, booking confirmation, webhook event claims and refund claims remain conditional database updates. A server restart does not duplicate inventory release, payment confirmation or refunds.
- **Data persistence:** Atlas stores all 9 collections. Mongoose builds indexes at startup; no migration step exists. `server/.env.production.example` and `client/.env.production.example` are templates only, and real env files remain ignored by Git.

## Security model

- Access tokens stay in memory only.
- Refresh token is stored in an HttpOnly cookie and hashed with SHA-256 for storage. In production the cookie is Secure; `SameSite` comes from `COOKIE_SAME_SITE` (default `lax`).
- All input is validated with Zod before it reaches business logic.
- Production error responses never include stack traces or internal details. CORS allows only `CLIENT_URL`. Stripe secret keys and webhook secrets exist only on the server.

## Data ownership

- The old Phase 4 sample data is gone. Event data is stored in MongoDB and served only by the backend.
- Real event persistence, booking, and payment are implemented in Phase 5 (below).

## Phase 5 architecture (booking, payments, tickets)

- **Layers:** routes → controllers → services → models. Business rules live in services; controllers only parse input and shape responses.
- **Inventory:** `services/inventory.service.js` reserves stock with one conditional `findOneAndUpdate` on the Event document (`$expr` + `$filter` + arrayFilters). Release uses a guarded decrement. No multi-document transactions are assumed, so standalone MongoDB is safe.
- **Bookings:** `services/booking.service.js` owns pricing, hold creation, expiry, cancellation and conditional confirmation. Status transitions are conditional updates on `status` (and `expiresAt`) so expiry, cancellation and webhooks can win at most once.
- **Payments:** `services/payment.service.js` creates/reuses Stripe PaymentIntents with server-side amount/currency. `Payment.idempotencyKey` (unique) stops concurrent requests from storing two attempts. `services/stripe.service.js` wraps the Stripe SDK so tests mock it and secret keys stay on the server.
- **Webhook:** `routes/paymentWebhook.routes.js` is mounted in `app.js` BEFORE `express.json()` and uses `express.raw`. Signature verification runs on the exact raw bytes. The verified event is the only authority for payment success. Processed event IDs are stored on the Payment (`processedWebhookEventIds`), claimed atomically for idempotency.
- **Late payments:** if a hold expired or was cancelled when the webhook succeeds, the service tries to atomically re-reserve stock and revive an EXPIRED booking; otherwise it marks the payment `SUCCEEDED` with `refundRequired: true` and never issues tickets. CANCELLED bookings are never revived.
- **Refunds:** `refundPayment` takes an atomic `refundInProgress` claim before calling Stripe so concurrent requests cannot double-refund. Refund webhooks sync status; only the payment that confirmed a booking can move it to REFUNDED.
- **Tickets:** codes are generated inside conditional confirmation (`buildTicketAttendees`) with a unique index; they exist only after CONFIRMED payment and are exposed only to the owner.
- **Expiry:** `jobs/expireHolds.job.js` runs on an interval (started in `server.js`) and calls `expireHolds()`. Read endpoints also lazily expire a due hold.
- **Frontend:** access token and user live in memory (`lib/authToken.ts`); refresh uses the HttpOnly cookie from Phase 3 through a single-flight interceptor. Protected routes guard checkout and account pages. `CheckoutPage` drives explicit phases and never shows confirmed from the Stripe client result alone; it polls the booking endpoint for CONFIRMED.
- **Security:** Zod validation, ownership checks in services, per-user rate limits (bookings 20/10 min, intents 20/10 min), no card/CVC storage, no secret keys in client code.
