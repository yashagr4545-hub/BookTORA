# BOOKTORA — Client

Frontend for the BOOKTORA public website, authentication, checkout, bookings, the authenticated user dashboard and the admin dashboard. Deploys to Vercel (see `docs/DEPLOYMENT_GUIDE.md`).

## Phase 8 scope — production readiness

- `vercel.json`: SPA rewrite (all paths to `/index.html`) so nested routes work on refresh, plus security headers and long cache headers for hashed assets.
- Environment: production builds require `VITE_API_URL` (ending with `/api`). There is no localhost fallback in production code. Only `VITE_` values reach the browser; no secrets belong here.
- Templates: `.env.example` (development) and `.env.production.example` (Vercel).
- Performance: route-level lazy loading (`React.lazy` + `Suspense` in `src/routes/AppRoutes.tsx`) for checkout, dashboard, account and admin pages. Public pages and login/register stay in the initial bundle. Vite splits vendor code into `react`, `vendor`, `router`, `query`, `icons` and `stripe` chunks.
- Build result: largest chunk is `react` at about 210 kB (gzip about 65 kB); entry chunk about 98 kB (gzip about 27 kB). The previous 790 kB single bundle and the Vite chunk-size warning are gone.
- Production build has no localhost API URL; remaining `localhost` strings come only from third-party library defaults.
- Not deployed from this workspace: no Vercel account access. Follow `docs/DEPLOYMENT_GUIDE.md` section 5.

## Phase 7 scope — admin dashboard

- Standalone admin layout under `AdminRoute` and `AdminLayout`, outside the public layout. Guests go to `/login?redirect=...`; signed-in non-admins see an Access denied page. The backend still enforces the `ADMIN` role on every admin request.
- Navigation: Overview, Users, Organizers, Events, Bookings, Payments & Refunds, Activity Log and Back to Main Website. Desktop sidebar with a mobile menu.
- Overview: real counts, payment volume, refunds, net revenue, 30-day charts (user registrations, bookings, revenue), event category and booking status distributions, recent admin activity. Charts are custom CSS bar components; no chart library was added.
- Users: search, role/status filters, pagination; details with booking history and organizer summary; role change (`USER` ↔ `ADMIN`), suspend and reactivate with confirmation dialogs. Self controls are disabled.
- Organizers: status filters, search, pagination; details with submitted information and events; approve, reject with reason, suspend with reason and restore. Reason dialogs require at least 3 characters; the server accepts up to 500.
- Events: search, status/category filters, pagination; details with ticket tiers and sales statistics; approve, reject with reason, unpublish, feature/unfeature and delete (shown only for safe draft/rejected events).
- Bookings: search, booking/payment status filters, pagination; details with event, ticket tiers, ticket codes, amounts, timeline, user, organizer, payment records and refund history. Refund action calls `POST /api/payments/:id/refund` through `payment.service.ts`.
- Payments & Refunds: search, status filter, pagination, booking and user summaries.
- Activity Log: list with action/target filters and pagination.
- Loading skeletons, empty states and error states with retry on every admin page.

## Phase 6 scope — user dashboard

- Protected `/dashboard` layout with desktop sidebar and mobile menu (Overview, My Profile, My Bookings, Account Security, Notifications)
- Overview: welcome message with first name, real booking counts (total, upcoming, completed, cancelled, pending), profile completion bar and missing items, quick links, recent 5 bookings, empty/loading/error states with retry
- My Profile: view name/email/phone/avatarUrl and email verification status; edit name, phone and avatar image URL (no upload) with validation; success and error messages
- Account Security: change password through the existing API with validation; clears the in-memory session and returns to login with a success notice
- My Bookings: filters (All, Upcoming, Completed, Cancelled, Pending), debounced search by event name or booking reference, pagination, empty/error states, links to booking details
- Notifications: own notifications, unread-only filter, mark one/all read, delete with confirmation, pagination, empty/error states
- Existing booking details page reused; ticket codes and payment info stay as delivered in Phase 5. No QR code or ticket print/download.

## Phase 5 scope

- Public pages: landing, event discovery, event details (preserved from Phase 4)
- Login and register pages using the existing Phase 3 API
- Protected routes for checkout and account pages
- Checkout: event summary, tier, quantity, attendee form, coupon preview, server-price summary, reservation countdown
- Stripe Elements payment step (publishable key and client secret only; secret keys never exist here)
- Payment states: loading, reservation created, payment processing, success, failed, reservation expired, verification pending, booking unavailable
- My bookings and booking detail pages with ticket codes and cancellation

Booking success is shown only after the backend booking status becomes `CONFIRMED` (verified webhook). A successful Stripe Elements result alone shows "Payment verification pending" or "Verifying...".

## Routes

- `/` — home
- `/events`, `/events/:slug` — discovery and details (`Get tickets` goes to checkout)
- `/login`, `/register` — auth (redirect query supported, in-app paths only)
- `/checkout/:slug` — protected checkout
- `/dashboard` — protected dashboard overview
- `/dashboard/profile` — protected profile management
- `/dashboard/bookings` — protected booking history with filters and search
- `/dashboard/bookings/:bookingRef` — protected booking details, tickets and cancellation
- `/dashboard/security` — protected password change
- `/dashboard/notifications` — protected notifications list
- `/account/bookings` — redirects to `/dashboard/bookings`
- `/account/bookings/:bookingRef` — protected booking details for existing links
- `/admin` — admin-only overview
- `/admin/users`, `/admin/users/:id` — admin-only users list and details
- `/admin/organizers`, `/admin/organizers/:id` — admin-only organizers list and details
- `/admin/events`, `/admin/events/:id` — admin-only events moderation list and details
- `/admin/bookings`, `/admin/bookings/:bookingRef` — admin-only bookings list and details
- `/admin/payments` — admin-only payments and refunds
- `/admin/activity` — admin-only activity log

After a successful password change the app goes to `/login?notice=password-changed` and clears the in-memory session.

All events come from the real API. Preview/sample mode was removed. Public pages show an API connection banner from `GET /api/health` (Connected, Backend unavailable, Database unavailable, Request failed).

## Getting started

From the `client` folder:

- `npm run typecheck`
- `npm run build`
- `npm test`

Dev server: `npm run dev`.

## Environment

See `client/.env.example` (development) and `client/.env.production.example` (Vercel). Set production values in Vercel > Project > Settings > Environment Variables, then redeploy.

- `VITE_API_URL` — API base URL ending with `/api`. Required in production builds; default only in local development (`http://localhost:5000/api`).
- `VITE_STRIPE_PUBLISHABLE_KEY` — Stripe test publishable key (`pk_test_...`). Required for card payments.

Do not commit `.env` files. Only `*.example` templates belong in the repo. Never put Stripe secret keys, webhook secrets or backend values in client variables.

## Deployment (Vercel)

- Root directory: `client`
- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`
- Required env: `VITE_API_URL`, `VITE_STRIPE_PUBLISHABLE_KEY` (test mode)
- `vercel.json` provides the SPA rewrite and headers; no other dashboard rewrite is needed.

Recommended: custom domains on one parent domain, for example `booktora.example.com` (Vercel) and `api.booktora.example.com` (Render), with `COOKIE_SAME_SITE=lax`. The refresh cookie is then first-party.

If the frontend and API are on different sites (for example `*.vercel.app` and `*.onrender.com`), set `COOKIE_SAME_SITE=none` on the API. The refresh cookie is then third-party, and Safari, Firefox and Chrome/Edge cookie-blocking modes can block or drop it. Login still works for the current page session; only session restore after reload can fail. See `docs/DEPLOYMENT_GUIDE.md` sections 4 and 6.

All API calls, including token refresh, use the configured Axios instance in `src/services/api.ts` with `withCredentials: true`. No other HTTP client exists in the client code.

## Token handling

Access token and user stay in memory only (`src/lib/authToken.ts`). The client does not use `localStorage` or `sessionStorage` for tokens. The refresh token is an HttpOnly cookie sent by the API; the Axios interceptor retries one 401 after a single-flight refresh.

## Images

The project keeps a maximum of 8 reusable images. Event images use a CSS fallback when an image fails to load or is missing.

## Sample data

Sample/preview mode was removed. The client uses the real API only. The old event fixture is kept in `src/test/fixtures/events.ts` and is imported by tests only.

## Test results

- 11 test files passed
- 98 tests passed (includes the Phase 7 admin suite `src/pages/admin/Admin.test.tsx` with 33 tests, the Phase 6 dashboard suite, checkout, payment states, event details, auth routes, navbar, Phase 4 suites and the API connection banner tests)
- TypeScript check passed
- Production build passed; largest chunk about 210 kB; no chunk-size warning

Stripe Elements, admin services, payment refund service, dashboard services and booking/notification services are mocked in frontend tests. No real charges are made.

## Verification notes

- Local production preview: nested route `/admin/users` and asset requests returned `200`; `vercel.json` is valid JSON.
- Not verified: live Vercel deployment, browser visual review, real mobile device layout, console errors, and a live Stripe test-mode payment. Mobile menus and navigation were tested in jsdom.
- Manual verification after deployment needs Atlas, Render and Vercel configured as described in `docs/DEPLOYMENT_GUIDE.md`.

## Known limitations

- Live Stripe payments are not enabled.
- Refund processing is full-amount only; a live test-mode refund was not run.
- No admin UI exists for sales analytics or review moderation because those backend endpoints are not implemented.
- The activity log filters by action and target only; there is no keyword search.
- Organizer dashboard pages are not part of this client.
