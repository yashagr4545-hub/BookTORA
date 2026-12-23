# DEVELOPMENT_ROADMAP.md

Last updated: 2026-12-23

## Frontend connected to the real backend (preview mode removed)

- Removed `VITE_USE_SAMPLE_DATA` sample mode: deleted `client/src/data/sampleEvents.ts`, `isSampleDataEnabled()` and sample branches in `event.service.ts`. Event fixtures moved to `client/src/test/fixtures/events.ts` for tests only.
- Added `GET /api/health` service and `ApiConnectionStatus` banner with states Connected, Backend unavailable, Database unavailable, Request failed and a Retry button.
- Local integration with real MongoDB, Express and Vite: 46/46 API checks passed; browser home page showed real MongoDB events and the Connected banner.
- Tests after the change: backend 252 passed, frontend 98 passed, `tsc` passed, production build passed.
- Not verified: live Stripe test-mode payment/webhook/refund (no keys).

## Phase 8 — deployment and production readiness (prepared, not deployed)

Scope delivered:
- Production environment templates and documentation: `server/.env.example`, `server/.env.production.example`, `client/.env.example`, `client/.env.production.example`; real env files remain ignored by Git
- Backend production hardening: `COOKIE_SAME_SITE` for cross-site refresh cookies, `LOG_LEVEL` validation, production start and health settings documented for Render
- Refund crash recovery: stale refund claims recover after 10 minutes with a stable Stripe idempotency key; refund webhooks unblock after a stale claim; admin status flags only an active claim
- Vercel SPA configuration: `client/vercel.json` with rewrite, security headers and asset caching; production builds require `VITE_API_URL` and contain no localhost API URL
- Performance: route-level lazy loading for checkout, dashboard, account and admin pages; vendor chunk splitting. Largest chunk about 210 kB (was one 790 kB bundle); chunk-size warning removed
- `docs/DEPLOYMENT_GUIDE.md` covering MongoDB Atlas, Render, Vercel, Stripe test webhooks, domains, troubleshooting and the verification checklist

Verification in this session:
- Backend tests: 16 files, 248 tests passed, 0 failed
- Frontend tests: 11 files, 100 tests passed, 0 failed
- TypeScript typecheck: passed
- Production build: passed
- Local production-mode check: 49/49 checks passed (production startup, health, Helmet, CORS, Secure cookies, sanitized errors, webhook signature rejection, auth, persistence across server restart and database restart, all 9 collections, key unique/partial indexes)
- Local production preview: nested SPA route and assets return 200

Blocked by missing credentials or permissions (not verified):
- GitHub repository creation and push
- MongoDB Atlas connection and data persistence on Atlas
- Render backend deployment and URL
- Vercel frontend deployment and URL
- Live Stripe test-mode payment, webhook, refund and deployed end-to-end browser flow
- Browser visual/mobile review and console errors

Not changed: live Stripe payments stay disabled; existing database schemas and API contracts are preserved (the Payment model gained two additive refund-claim fields).

## Phase 7 — complete (admin dashboard and platform management)

Scope delivered:
- Admin overview with real platform counts, revenue (successful payments minus refunds; pending/failed excluded), 30-day UTC zero-filled charts, category and booking-status distribution and recent admin activity
- Admin user management: list/search/filter, details with booking history, role change (`USER` ↔ `ADMIN`), suspend and reactivate, self and last-active-admin protection
- Organizer management: list/filter, details with events, approve, reject with reason, suspend with reason, restore; approval grants the `ORGANIZER` role
- Event moderation: list/filter, details with ticket tiers and sales statistics, approve, reject with reason, unpublish (blocked when active bookings exist), feature/unfeature, delete draft/rejected events with no bookings
- Booking oversight: list/search/filter, full booking details with user, organizer, tickets, amounts, payment records and refund history
- Payment and refund oversight: list/search/filter, refund through the existing Phase 5 endpoint, Stripe failure leaves the payment unchanged
- Append-only `AdminActivityLog` audit trail with admin attribution and filters; all admin mutations write an entry
- Dedicated standalone admin UI under `AdminRoute`/`AdminLayout` with navy/violet design, responsive navigation and access control
- Tests and documentation updates

Verification in this session:
- Backend test suite: 16 files, 244 tests passed, 0 failed (including `tests/admin.test.js`, 23 tests)
- Frontend test suite: 11 files, 100 tests passed, 0 failed (including `src/pages/admin/Admin.test.tsx`, 33 tests)
- TypeScript typecheck: passed
- Production build: passed
- Backend startup check: passed against an in-memory MongoDB; `/api/health` returned `ok` with `db: connected`; 19/19 smoke checks passed (guest 401, user 403, admin 200, self/last-admin protection, user suspend/reactivate, activity logging, admin lists, booking 404, public endpoints)

Not in Phase 7 scope and not started: organizer console, reviews and review moderation, payouts, check-in/QR, `/api/admin/analytics/sales`, event cancellation endpoint, email delivery, persistent local MongoDB and live Stripe verification.

Not verified in this phase:
- Browser visual/mobile review, real device layout and console errors
- Real Stripe test-mode refund with user test keys and Stripe CLI/dashboard webhook (tests mock `stripe.service.createRefund`)
- Persistent local MongoDB (tests and smoke check use `mongodb-memory-server`)

## Phase 6 — complete (user dashboard)

Scope delivered:
- Authenticated user dashboard overview with welcome message, real booking counts (total, upcoming, completed, cancelled, pending), profile completion, quick navigation and recent booking activity
- My Profile: view/edit name, phone and avatar URL; read-only email with verification status; email never exposes sensitive data
- Account Security: password change using the existing API, validation, API error feedback, session clear and login notice
- My Bookings: reuse Phase 5 booking pages/APIs with view filters, search by event name or booking reference, pagination, empty/error/loading states, payment info, tickets and cancel rules
- Notifications: own notifications list, unread filter, mark one/all read, delete with confirmation, pagination
- Dashboard layout with desktop sidebar and mobile menu
- Backend additions: `GET /api/users/me/stats`, booking list `filter` and `q` query parameters, `/api/notifications/*` endpoints with ownership checks
- Tests and documentation updates

Verification in this session:
- Backend test suite: 15 files, 221 tests passed, 0 failed
- Frontend test suite: 10 files, 67 tests passed, 0 failed
- TypeScript typecheck: passed
- Production build: passed
- Backend startup check: passed (health, public events, guest 401s, authenticated stats/profile/bookings/notifications)

Not in Phase 6 scope and delivered in Phase 7: admin dashboard, platform management and event moderation UI. Organizer dashboard, payouts, check-in/QR, reviews and `/api/admin/analytics/sales` are still not started.

Not verified in this phase:
- Real Stripe test-mode flow with user test keys and Stripe CLI/dashboard webhook
- Persistent local MongoDB (tests use `mongodb-memory-server`)
- Browser visual/mobile review and console errors

## Phase 5 — complete (booking, checkout, Stripe test payments, tickets)

Scope delivered:
- Booking holds with 10-minute expiry, idempotency keys and duplicate-hold protection
- Atomic ticket inventory reserve/release (standalone MongoDB safe, no overselling)
- Server-side totals, coupons, platform fee (default 0), INR paise minor units
- Stripe test-mode PaymentIntents (server-side only), Payment records, payment history
- Raw-body webhook route with signature verification, event-ID idempotency and out-of-order safety
- Late-payment recovery (re-reserve stock or flag refund) and admin full-refund endpoint
- Ticket codes issued only after verified payment
- Frontend auth session (in-memory token), login/register, protected routes, checkout, payment states, My bookings, booking details
- Public read-only event endpoints (list, featured, detail by slug) for live-API checkout
- Tests and documentation updates

## Phase 4 — complete

Public website scope: landing page, event discovery, event details, image fallback behavior. The Phase 4 sample data mode was removed later; public pages now use the real API only.

## Current development instructions

- Frontend checks from `client`: `npm run typecheck`, `npm run build`, `npm test`
- Backend checks from `server`: `npm test`

## Known gaps

- Live Stripe test-mode and persistent MongoDB verification need local `.env` files and external services.
- `Payment.refundInProgress` can stay set after a crash during a refund call; an operator must clear it. The admin UI shows the flag and hides the refund button while it is set, but there is no manual clear control yet.
- Email verification sending and avatar upload are not implemented. Tickets have no QR code or print/download feature.
- Admin sales analytics (`/api/admin/analytics/sales`), review moderation (`PATCH /api/admin/reviews/:id/visibility`) and the event-cancel endpoint are not implemented.
- Admin activity log data cannot be filtered by keyword; only action, target type and pagination filters exist.
