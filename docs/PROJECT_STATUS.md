# BOOKTORA — Project Status

Last updated: 2026-12-23

## Missing events fix

- **Root cause 1 — empty database:** local MongoDB was not running and the `booktora` database had no collections or events. No seed script existed, so a fresh local database could never show events on the public site.
- **Root cause 2 — dev CORS alias:** the BOOKTORA client dev server runs on `http://127.0.0.1:5173`, but `server/.env` sets `CLIENT_URL=http://localhost:5173`. The browser origin `127.0.0.1:5173` got `403` from CORS, so the page showed `Backend unavailable` and no events even when the API was running. `server/src/app.js` now accepts the other loopback spelling (`localhost` vs `127.0.0.1`) with the same protocol and port when `NODE_ENV` is not `production`. Production stays strict to the exact `CLIENT_URL` origin. Two tests were added in `server/tests/app.test.js`.
- **Seed script:** `server/scripts/seed-dev.js` (`npm run seed:dev` from `server/`). It creates 15 realistic `PUBLISHED` upcoming events across 10 categories, with two approved organizer accounts, INR ticket tiers in paise, available inventory, cities, venues and remote cover images. It uses real MongoDB persistence, upserts by slug (no duplicates on re-run, keeps tier ids and sold counts), never deletes data, refuses `NODE_ENV=production`, and refuses a non-local database unless `ALLOW_NON_LOCAL_SEED=true`.
- **Verified:** public API returned 15 events (featured, search, category, city, free filters and detail); browser at `http://127.0.0.1:5173` showed 9 home cards, `/events` 15 events over 2 pages with working category and search filters, detail pages with tiers, and events stayed after browser refresh. Empty state and no mock fallback remain.
- **Local dev data:** MongoDB runs from `server/.data/db` (gitignored) and the backend runs on port 5000. If stopped, run `mongod --dbpath server/.data/db` and `npm run dev` in `server/`.

## Phase 10 status — Stripe testing and browser QA

### Stripe test mode
- Inspected the existing Stripe code (`services/stripe.service.js`, `services/payment.service.js`, `controllers/payment.controller.js`, `routes/paymentWebhook.routes.js`, `client/src/components/checkout/PaymentStep.tsx`). No architecture change was made.
- Local env templates already hold `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `VITE_STRIPE_PUBLISHABLE_KEY`. `server/.env` now has empty `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` placeholders to fill. `client/.env` has `VITE_STRIPE_PUBLISHABLE_KEY=` empty.
- **No Stripe test credentials are available in this workspace** (no keys in env, no Stripe CLI). Therefore PaymentIntent creation, successful/failed payment, Elements checkout, webhook delivery, ticket generation after payment and full refund were **not** run against Stripe.
- Verified without keys: `POST /api/payments/intents` and `POST /api/payments/:id/refund` return `502` and never fake success; the admin refund dialog shows the error and the payment stays `SUCCEEDED`; a free booking confirms on the server with a ticket code; coupon preview, server totals in paise and hold/cancel inventory work in the browser and API.
- Manual test steps are in `docs/STRIPE_TEST_PLAN.md`.
- Automated tests cover Stripe logic with mocked Stripe calls and real signature verification: `server/tests/payment.test.js` and related suites (252 tests pass).

### Browser QA
- Desktop (1280px) and mobile (390px) checked in a real browser on the local app with MongoDB: landing, events list, event details, login, register, checkout (paid and free), dashboard, my bookings, booking details, notifications, admin overview, users, organizers, events, bookings, booking detail with refund dialog, payments and activity log.
- No broken images, no horizontal page overflow, no console errors other than the expected guest `401` refresh call and the intentional backend-down test.
- Empty states checked: no bookings for a new user, cancelled filter with clear action, no events for a search query, 404 page. Error states checked: wrong login password, empty attendee validation, coupon apply, payment provider `502`, admin refund `502`, backend down (`Backend unavailable` banner plus `Could not load events` with Try again, then recovery after Retry).
- **Fixed bug 1 — auth form validation:** `RegisterPage`/`LoginPage` used `noValidate` with no client check, so an empty submit sent a request and showed only `Validation failed`. The form now checks required fields and email format in the browser and lists the server field messages (for example password rules).
- **Note:** screenshots could not be captured because the browser window was not drawn. Page structure, layout overflow, images, text and network calls were checked through the browser DOM and logs.
- Minor observation, not changed: the public footer still shows `Log in` and `Sign up` when a user is signed in.

### Regression results
- Backend: 16 files, 252 tests passed.
- Frontend: 11 files, 98 tests passed.
- TypeScript: passed. Production build: passed.
- Auth refresh single-flight fix from the previous step was verified again in the browser (reload keeps the admin session).

## Frontend connected to the real backend (preview mode removed)

- **Preview/sample mode is removed.** `client/src/data/sampleEvents.ts`, `isSampleDataEnabled()` and all sample branches in `client/src/services/event.service.ts` are deleted. Every page (home, events list, event details, checkout) uses the real API only. There is no silent fallback to sample data. If the API fails, the page shows the API error.
- **Sample fixture is tests only.** The old 18-event fixture moved to `client/src/test/fixtures/events.ts`. Only test files import it.
- **API connection status banner.** `GET /api/health` is checked on public pages (`client/src/services/health.service.ts`, `client/src/components/layout/ApiConnectionStatus.tsx`). States: Connected, Backend unavailable, Database unavailable, Request failed. The banner has a Retry button. It shows no stack trace.
- **Environment.** `VITE_USE_SAMPLE_DATA=false` stays in `client/.env.example` and `client/.env.production.example` as a note only; the variable is no longer read by the code. `VITE_API_URL` and the Axios client (`withCredentials: true`, Bearer token, 401 refresh retry) are unchanged.
- **Module audit.** All modules use real endpoints: events (public list, featured, detail), auth (register, login, refresh, logout, me), dashboard (stats, profile, password, bookings, notifications), checkout (coupon validate, booking hold, payment intent, cancel), admin (overview, users, organizers, events, bookings, payments, refund, activity). No module uses mock or sample API responses in app code.
- **Missing or disabled features (not simulated):** no organizer console or event create/edit APIs; no admin seed script; no forgot-password or email; no partial refunds; no public reviews; no event-cancel endpoint; no `/api/admin/analytics/sales`. Stripe needs `STRIPE_SECRET_KEY` (test mode) and `STRIPE_WEBHOOK_SECRET`; without keys, `POST /api/payments/intents` returns `502` and never fakes success.
- **Local integration result:** a real disk-backed MongoDB 7.0.24 (port 27017), the real Express server (port 5000) and the Vite dev server (port 5174) ran together. An API integration script passed 46/46 checks: health, CORS allow/deny, events from MongoDB, full auth flow with cookie flags, dashboard, profile, coupon, booking hold with server totals and idempotency, inventory 50 → 48 → 50 on cancel, booking list/detail, PaymentIntent 502 without Stripe keys, notifications, admin 403 for non-admin and 200 on 8 admin endpoints, password change, frontend served. In the browser, the home page and the events page loaded real MongoDB events (2 events), the login page showed the Connected banner, admin login returned `200`, and `/admin` after a full reload showed real platform counts with one refresh call (`200`).
- **Auth fix found during browser testing:** under React StrictMode, the session restore called `/api/auth/refresh` twice with the same cookie. The server rotates the refresh token, so the second call got `401` and cleared the session. `auth.service.ts` now uses the single-flight `refreshAccessToken()` from `api.ts`. After login, reload on `/admin` keeps the session.
- **Not verified:** live Stripe test-mode payment, webhook and refund (no keys); organizer console (not built); browser visual review on other screens.
- **Test results after the change:** backend 16 files, 252 tests passed; frontend 11 files, 98 tests passed (including 5 new health banner tests); `tsc --noEmit` passed; production build passed.

## Phase 8 status — deployment and production readiness (prepared, not deployed)

Phase 8 configuration and local production verification are complete. **No live deployment was performed**: this workspace has no Git repository, no GitHub/Vercel/Render/MongoDB Atlas/Stripe credentials and no deployment CLI. All three services must be deployed manually with `docs/DEPLOYMENT_GUIDE.md`.

### Implemented and locally verified

- **Environment configuration:** `server/.env.example` updated (`COOKIE_SAME_SITE`, `LOG_LEVEL`, production notes, no `JWT_REFRESH_SECRET` because refresh tokens are opaque random strings). `client/.env.example` updated (`VITE_USE_SAMPLE_DATA=false` guidance). New templates: `server/.env.production.example`, `client/.env.production.example`. `.gitignore` files allow `*.env.example` templates but ignore real env files.
- **Production frontend config:** `client/src/lib/env.ts` now requires `VITE_API_URL` in production builds (no localhost fallback; the dev branch is removed from the production bundle). The API URL, not `localhost`, is inlined in the production build. `client/vercel.json` adds the SPA rewrite and security/cache headers.
- **Production backend config:** `NODE_ENV=production` enables trust proxy, Secure cookies, sanitized errors and info logging (existing behavior). Added `COOKIE_SAME_SITE` (`lax`/`strict`/`none`, default `lax`; `none` forces Secure) for the refresh cookie. Start command `npm start` works with production variables.
- **Refund crash recovery:** `Payment` gained `refundStartedAt` and `refundClaimId`. A refund claim older than 10 minutes is treated as stale and can be taken over. Refund webhooks are not blocked by stale claims. Admin payment responses only report an active claim. Before any retry that follows a previous unfinished claim, the server lists the PaymentIntent's refunds at Stripe (`stripe.refunds.list`) and records any live (non-failed, non-canceled) refund instead of creating a new one. This covers outages longer than 24 hours, after Stripe has expired the old idempotency key. The old key is still reused within its 24-hour window, but it is not the only guard. A failed Stripe lookup returns `502`, keeps no refund recorded and releases the claim for a later retry. A second refund request after the payment is refunded gets `409`.
- **Cross-origin authentication review (no code change needed):** `client/src/services/api.ts` sets `withCredentials: true` on the API client and the refresh client; no other HTTP client exists in `client/src`. Backend CORS allows credentials only for the exact `CLIENT_URL` origin and answers other origins with `403` (already tested in `app.test.js`). Refresh cookie attributes were checked in the local production run: `HttpOnly`, `Secure`, `SameSite` from `COOKIE_SAME_SITE`, `Path=/api/auth`. The recommended setup is custom domains on one parent domain with `COOKIE_SAME_SITE=lax`; default `*.vercel.app` + `*.onrender.com` needs `none` and is subject to third-party cookie blocking in Safari, Firefox, and Chrome/Edge cookie-blocking modes. Documented in `docs/DEPLOYMENT_GUIDE.md` sections 4 and 6.
- **Rate limiting:** limits use the in-memory `express-rate-limit` store. On one Render instance the documented limits apply. On two or more instances each instance counts separately, so effective limits can double and redeploys reset counters. The deployment guide recommends one instance for the first deployment and a shared store (managed Redis or MongoDB) only if multiple instances are added. No extra infrastructure was added.
- **Frontend performance:** route-level lazy loading for checkout, dashboard, account and admin pages (`React.lazy` + `Suspense` in `AppRoutes.tsx`). Vendor chunks split in `vite.config.ts` (`react`, `vendor`, `router`, `query`, `icons`, `stripe`). The previous single 790 kB bundle is gone; the largest chunk is `react` at about 210 kB (gzip 65 kB) and the entry chunk is about 98 kB (gzip 27 kB). The chunk-size warning no longer appears.
- **Docs:** new `docs/DEPLOYMENT_GUIDE.md`; updated `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT_ROADMAP.md`, `docs/PROJECT_STATUS.md`, `server/README.md`, `client/README.md`.

### Verification results (local)

- Backend tests (after final Phase 8 review): 16 files, 252 tests passed, 0 failed (`payment.test.js` 30 tests: 4 new refund reconciliation tests for >24-hour outage recovery, failed-refund retry, pending-refund no-duplicate and Stripe lookup failure).
- Frontend tests (before sample-mode removal): 11 files, 100 tests passed, 0 failed.
- TypeScript: `npx tsc --noEmit` passed.
- Production build: `npm run build` passed. Largest chunk about 210 kB; no chunk-size warning.
- Local production-mode check (real `NODE_ENV=production` server process against a disk-backed MongoDB): 49/49 checks passed:
  - Server starts with production env; `/api/health` returns `ok` and `db: connected`; `x-powered-by` hidden; Helmet headers present.
  - Refresh cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/auth`.
  - Allowed origin gets CORS headers; unknown origin gets `403`.
  - Unknown route returns sanitized `404`; malformed JSON returns `400` without a stack trace.
  - Webhook with no signature, invalid signature or wrong-secret signature returns `400`.
  - Register, login, admin auth (`401` guest, `403` non-admin) work.
  - Persistence after server restart: user login, events, event details, bookings, ticket code, payments, notifications, admin stats, admin lists, admin activity log and users.
  - Persistence after MongoDB restart from the same disk path: login, events, bookings/payments, admin activity and health.
  - All 9 collections contain persisted data; key unique and partial indexes exist (users email, events slug, organizers userId, bookings bookingRef and ticket code, payments payment intent/idempotency key/refund id, coupons code, reviews bookingId, notification and activity indexes).
- SPA nested route `/admin/users` returns `200 text/html` from a local preview of the production build; asset requests return `200`; `vercel.json` is valid JSON.
- `localhost` remains only inside third-party library defaults (`react-router` URL parsing and an axios fallback). No application API URL references localhost in a production build with `VITE_API_URL` set.

### Not verified / blocked

- **Blocked by missing credentials/access:** GitHub repository creation and push; MongoDB Atlas connection; Render backend deployment; Vercel frontend deployment; live Stripe test-mode PaymentIntent, webhook, refund and end-to-end browser flow on the deployed site.
- Browser visual and mobile review, console errors and real-device layout were not checked.
- MongoDB Atlas was not used. Persistence was verified locally with a disk-backed MongoDB test instance, not `mongodb-memory-server` in-memory mode. Production must use Atlas via `MONGODB_URI`.
- Existing limitation kept: no email provider, no admin seed script (promote the first admin in Atlas), no partial refunds, no live Stripe payments.

## Phase 7 status — complete (admin dashboard and platform management)

Implemented:
- Admin overview: real counts (users, approved organizers, pending organizer applications, published/pending events, bookings, confirmed/cancelled bookings), payment volume, refunds and net revenue (successful payments minus refunds; pending, failed and canceled payments excluded), 30-day UTC zero-filled charts (user registrations, bookings, net revenue), event category and booking status distributions and recent admin activity.
- Admin user management: list with search, role/status filters and pagination; user details with booking history and organizer summary; role change limited to `USER` ↔ `ADMIN`; suspend and reactivate. Self changes are blocked and the last active administrator is protected (HTTP 409). Suspension clears the refresh session. No password hash, token or reset field is returned.
- Organizer management: list with status/search filters; details with events; approve only from `PENDING` (grants `ORGANIZER` role), reject only from `PENDING` with a 3–500 character reason, suspend only from `APPROVED` with a reason, restore only from `SUSPENDED`. Actions notify the applicant and write activity entries.
- Event moderation: list with status/category/search filters; details with description, ticket tiers and booking/payment statistics; approve/reject only from `PENDING_REVIEW` (reject needs a reason); unpublish only from `PUBLISHED` and blocked with `409` when `CONFIRMED`/`PENDING_PAYMENT` bookings exist; feature/unfeature; delete only `DRAFT`/`REJECTED` events with zero bookings.
- Booking oversight: list with search and booking/payment status filters; detail with event, ticket tiers, attendee ticket codes, amounts, timeline, user, organizer, payment records and refund history.
- Payment and refund oversight: payment list with search, status and refund-required filters; refund uses `POST /api/payments/:id/refund` (atomic claim, Stripe confirmation, no premature `REFUNDED`). Successful refunds write `REFUND_PROCESSED`; Stripe failures return `502` and write no refund activity.
- Activity log: append-only `AdminActivityLog` model with acting admin, action, target type/id and non-sensitive metadata; listing with action/target filters, pagination and admin `{ _id, name, email }`.
- Dedicated admin UI under `AdminRoute` and `AdminLayout`: `/admin`, `/admin/users`, `/admin/users/:id`, `/admin/organizers`, `/admin/organizers/:id`, `/admin/events`, `/admin/events/:id`, `/admin/bookings`, `/admin/bookings/:bookingRef`, `/admin/payments`, `/admin/activity`. Guests go to login with a redirect; non-admins see Access denied.
- Backend: `/api/admin` router with `authenticate` + `authorize(ADMIN)` on every route, Zod validation, standard response envelope, admin service/controller/validator, activity service, `AdminActivityLog` model and `REFUND_PROCESSED` logging in the payment controller.

Phase 7 limitations kept:
- Admin pages do not exist for `/api/admin/analytics/sales` or review moderation because those endpoints are not implemented.
- The event-cancel endpoint is not implemented. Unpublishing events with active bookings is intentionally blocked.
- The activity log has no keyword search (action and target-type filters only).
- Organizer console and organizer dashboards are not started.

## Phase 6 status

Phase 6 (authenticated user dashboard) is intact: overview stats, profile editing, password change, booking filters/search, notifications and dashboard layout.

## Phase 5 status

Phase 5 (booking, checkout, Stripe test-mode payments, tickets) is intact. Existing limitations remain: no partial/automatic refunds, no live Stripe verification.

## Phase 4 status

Phase 4 public website is intact: landing page, event discovery, event details, image fallback. Sample data mode was removed later; see the top section.

## Phase 2/3 status

Backend foundation and authentication remain intact. The in-memory access token, HttpOnly refresh cookie, token versioning, profile update and password-change behavior are unchanged.

## Deployment status summary

| Item | Status |
|---|---|
| MongoDB Atlas | Configuration and docs ready; not connected or verified (no credentials) |
| Render backend | Config, start command, health check and env docs ready; not deployed (no credentials) |
| Vercel frontend | `vercel.json`, env docs and production build ready; not deployed (no credentials) |
| GitHub | `.gitignore` ready; workspace has no Git repository; not pushed (no credentials) |
| Stripe test mode | Code paths tested with mocks and real signature verification; live test-mode flow not verified (no keys) |
| Live Stripe payments | Not enabled, by instruction |

See `docs/DEPLOYMENT_GUIDE.md` for exact manual steps.
