# BOOKTORA — Production Deployment Guide

Last updated: 2026-12-23

This guide covers deployment of BOOKTORA with the approved stack:

- Frontend: Vercel (React + Vite)
- Backend: Render (Express API)
- Database: MongoDB Atlas
- Payments: Stripe **TEST MODE only** (live payments are not authorized)
- Version control: GitHub

The repository contains only configuration and templates. **No real deployment was performed in this workspace** because GitHub, Vercel, Render, MongoDB Atlas and Stripe account access were not available. Follow the steps below to deploy.

Never commit `server/.env`, `client/.env` or any real credential. Only `*.example` files belong in the repository.

---

## 1. MongoDB Atlas setup

1. Create an Atlas account and an organization/project at <https://www.mongodb.com/cloud/atlas>.
2. Create a cluster (free M0 is enough to start). Pick a region close to your Render region.
3. **Database Access** → Add New Database User.
   - Authentication: password.
   - Role: `readWrite` on database `booktora` only (least privilege).
   - Use a long random password. Store it in a password manager, not in the repository.
4. **Network Access** → IP Access List.
   - Add your own IP address so you can inspect the database with `mongosh` or Atlas Data Explorer.
   - Add the backend host. Render does not give every service a fixed outbound IP. If your plan does not provide a fixed outbound IP, allow `0.0.0.0/0` and rely on the strong database user password. Restrict the list when your hosting plan provides fixed IPs.
5. **Database** → Connect → Drivers → Node.js. Copy the connection string and:
   - Add the database name `booktora` before the `?` query string.
   - URL-encode special characters in the password (`@` becomes `%40`, `#` becomes `%23`, and so on).
   - Example shape: `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/booktora?retryWrites=true&w=majority`
6. Set this value as `MONGODB_URI` in Render (and locally if you want to test against Atlas).

### Indexes and schema

- All 9 models (`User`, `Organizer`, `Event`, `Booking`, `Payment`, `Review`, `Notification`, `Coupon`, `AdminActivityLog`) are created automatically by Mongoose on first use.
- Mongoose `autoIndex` is enabled by default, so unique and compound indexes are built at startup. Check the Render logs for `MongoDB connected`.
- No migration tool is needed.
- **Do not delete or reset the database** during deployment. If an index build fails, fix the duplicate data that blocks the unique index; do not drop the collection.

### Persistence and connection safety

- The server refuses to start when MongoDB is unreachable (`server.js` awaits `connectDB()` and exits with code 1).
- `/api/health` pings the database and returns `503` when it is not connected.
- Connection events are logged (`connected`, `error`, `disconnected`, `reconnected`). The connection string, user name and password are never logged.
- Graceful shutdown (`SIGTERM`/`SIGINT`) stops the expiry job, closes the HTTP server and disconnects from MongoDB. Render sends `SIGTERM` during deploys and restarts.
- Restart safety: booking status transitions, stock release, webhook claims and refund claims are conditional database updates. A restart cannot release stock twice, confirm a payment twice or refund twice.

---

## 2. Stripe test-mode setup

Keep Stripe in **Test mode**. Do not enable live payments and do not use real card data.

1. Sign in to the Stripe Dashboard and switch to **Test mode**.
2. **Developers → API keys**:
   - Copy the **Secret key** (`sk_test_...`) → Render environment variable `STRIPE_SECRET_KEY`.
   - Copy the **Publishable key** (`pk_test_...`) → Vercel environment variable `VITE_STRIPE_PUBLISHABLE_KEY`.
   - Never put `sk_test_`, `sk_live_` or `whsec_` in a Vercel variable.
3. After the Render service has a URL, add the webhook:
   - **Developers → Webhooks → Add endpoint**.
   - Endpoint URL: `https://<your-render-service>.onrender.com/api/payments/webhook`
   - Subscribe to these events:
     - `payment_intent.succeeded`
     - `payment_intent.payment_failed`
     - `payment_intent.canceled`
     - `payment_intent.processing`
     - `charge.refunded`
     - `refund.created`
     - `refund.updated`
   - Copy the endpoint **Signing secret** (`whsec_...`) → Render environment variable `STRIPE_WEBHOOK_SECRET`.
4. Redeploy the Render service after adding the Stripe variables.

### How payments stay correct

- The browser calls `POST /api/payments/intents`. The server creates the PaymentIntent with the server-side booking amount in minor units (paise for INR) and currency `inr`.
- The webhook route `/api/payments/webhook` is mounted before `express.json()` and uses `express.raw()`. Signature verification runs on the exact request bytes.
- A booking is confirmed and ticket codes are generated only after a verified webhook (or the server-side free-booking path when the total is `0`). A successful Stripe Elements result alone does not confirm a booking.
- Stripe event IDs are stored on the Payment (`processedWebhookEventIds`) with an atomic claim. Duplicate delivery is acknowledged and ignored. Out-of-order failure events never downgrade a confirmed payment.
- Failed, canceled and expired payments do not generate tickets. A late successful payment for an expired hold is revived only when stock is still available; otherwise it is marked `SUCCEEDED` with `refundRequired: true` and no tickets.
- Refunds (`POST /api/payments/:id/refund`, admin only) take an atomic claim before calling Stripe. The claim has a stable Stripe idempotency key. A crashed request is recovered after 10 minutes with the same key, so Stripe returns the original refund instead of creating a second one. Refund webhooks sync the refund list and status.

Test cards: `4242 4242 4242 4242` (success), `4000 0000 0000 0002` (decline), any future expiry, any CVC and any postal code.

---

## 3. GitHub setup

The workspace does not contain a Git repository yet. From the project root:

```bash
git init
git branch -M main
git add .
git commit -m "Prepare BOOKTORA for production deployment"
git remote add origin https://github.com/<your-account>/<your-repo>.git
git push -u origin main
```

Before the first push, confirm that secrets are ignored:

```bash
git status --short
```

`server/.env`, `client/.env` and `*.env` files must not appear. The root and server `.gitignore` files ignore `node_modules/`, `.env`, `.env.*` (except `*.example`), `dist/`, `coverage/` and logs.

---

## 4. Render backend deployment

1. In Render: **New → Web Service** and connect the GitHub repository.
2. Settings:
   - **Name:** `booktora-api` (or your choice)
   - **Root Directory:** `server`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start` (runs `node src/server.js`)
   - **Health Check Path:** `/api/health`
   - **Auto-Deploy:** yes (on push to `main`)
   - **Region:** close to your Atlas cluster
3. Environment variables (Render → Environment):

| Variable | Value | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Enables trust proxy, Secure cookies, sanitized errors, info logging |
| `CLIENT_URL` | `https://<your-frontend-domain>` | Exact Vercel production origin, no trailing slash. This is the only allowed CORS origin |
| `MONGODB_URI` | `mongodb+srv://...` | Atlas connection string with the `booktora` database |
| `JWT_ACCESS_SECRET` | 64 random hex characters | At least 32 characters. Use a different value from development |
| `STRIPE_SECRET_KEY` | `sk_test_...` | Stripe test secret key |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` | Signing secret of the Render webhook endpoint |
| `DEFAULT_CURRENCY` | `INR` | All amounts are integer paise |
| `COOKIE_SAME_SITE` | `lax` or `none` | See the cookie section below |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Optional (default `15m`) |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Optional (default `7d`) |
| `BCRYPT_ROUNDS` | `12` | Optional (default `12`) |
| `HOLD_EXPIRY_MINUTES` | `10` | Optional (default `10`) |
| `PLATFORM_FEE_PERCENT` | `0` | Optional (default `0`) |
| `COOKIE_SECURE` | `true` | Optional; production always forces Secure |
| `LOG_LEVEL` | `info` | Optional (`debug`, `info`, `warn`, `error`) |

Do **not** set `PORT`; Render provides it and the server reads `PORT` from the environment.

There is no `JWT_REFRESH_SECRET`. Refresh tokens are opaque random strings, not JWTs. Only their SHA-256 hash is stored in the database. Do not add unused variables.

Generate the JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### What the backend already does in production

- `app.set('trust proxy', 1)` in production, so rate limits and client IPs work behind Render's proxy.
- Helmet security headers on all API responses; `x-powered-by` is disabled.
- CORS allows only `CLIENT_URL`, with credentials. Other origins get `403`.
- JSON body limit is 100 kB. The Stripe webhook uses a separate 1 MB raw parser.
- Rate limits: 300 requests / 15 min / IP for the API, 10 / 15 min / IP for register and login, 60 / 15 min / IP for refresh, and per-user limits for bookings, payment intents and coupon checks.
- Central error handler: 5xx responses return `{ success: false, message: "Internal server error" }` with no stack trace or internal detail in production. Request logs never include bodies, tokens or secrets.
- Graceful shutdown on `SIGTERM`.

### Cookies in production

The refresh cookie is named `refreshToken` and uses:

- `HttpOnly`
- `Secure` (always in production, and always when `SameSite=None`)
- `SameSite`: from `COOKIE_SAME_SITE` (default `Lax`)
- `Path=/api/auth`
- `Max-Age` = refresh token lifetime (default 7 days)

How the client sends it:

- The client Axios instance (`client/src/services/api.ts`) sets `withCredentials: true` on the main API client and on the refresh client. All API calls use this instance. The refresh call is `POST /api/auth/refresh`.
- The backend CORS config returns `Access-Control-Allow-Credentials: true` only for the exact `CLIENT_URL` origin. Other origins get `403` and no CORS allow header.
- Login and normal API calls use the in-memory Bearer access token. They work in every layout. Only session restore after a page reload needs the refresh cookie.

Recommended domain layout: custom domains on one parent domain.

- **Recommended:** put the frontend and API on subdomains of one domain, for example `https://booktora.example.com` (Vercel) and `https://api.booktora.example.com` (Render). The browser treats them as the same site, so keep `COOKIE_SAME_SITE=lax`. The cookie is then first-party and works even when a browser blocks third-party cookies.
- **Vercel + Render default domains** (`*.vercel.app` and `*.onrender.com`) are different sites. Set `COOKIE_SAME_SITE=none`. The cookie is then a third-party cookie.

Third-party cookie limits to know about (for the default-domain layout):

- Chrome and Edge block third-party cookies in some modes (for example Incognito, or when the user turns on "Block third-party cookies"). Safari blocks third-party cookies by default (Intelligent Tracking Prevention). Firefox blocks known trackers by default and can block all third-party cookies.
- Browsers also require `SameSite=None` cookies to be `Secure` and sent over HTTPS. The server enforces this.
- When a third-party cookie is blocked or dropped, login still works for the current page session (the access token is in memory), but a reload signs the user out because `/api/auth/refresh` gets no cookie.
- If reload sign-out is a problem for real users, move to the custom-domain layout above. That layout is the recommended production setup. Test reload sign-in in Chrome, Safari and Firefox after deployment.
- A CORS setting or cookie attribute cannot remove these browser limits. Only same-site hosting avoids them.

### Rate limits and multiple Render instances

Rate-limit counters use `express-rate-limit`'s default in-memory store (`server/src/middleware/rateLimit.js`).

What that means:

- Each Node process has its own counters. Counters reset when the instance restarts, redeploys, sleeps or scales down.
- On one Render instance (the recommended first deployment), limits are enforced as documented.
- With two or more instances, each instance counts separately behind Render's load balancer. A client can then make up to `instances × limit` requests before every instance blocks it. A deploy also briefly resets all counters.
- `trust proxy` 1 is already set in production, so each instance sees the real client IP. The issue is separate counters, not the client identity.

Recommendation:

- For the first deployment, keep one Render instance. Do not add Redis or another service. In-memory counters are enough for a single instance.
- If you later run more than one instance, switch to a shared store so all instances read the same counters. Options that work with `express-rate-limit`:
  - A managed Redis store, for example Upstash Redis with a rate-limit store such as `rate-limit-redis` (or `@upstash/ratelimit` on its own).
  - `rate-limit-mongo` using the existing MongoDB Atlas cluster.
- The change is limited to `createRateLimiter` and `createUserRateLimiter`: pass a `store` option built when a shared-store URL is set. Keep the in-memory store as the default when no URL is set. This was not added in Phase 8 because the first deployment is one instance.


### First deploy checks

- Render logs show `MongoDB connected` and `BOOKTORA API listening on port ...`.
- `curl https://<your-render-service>.onrender.com/api/health` returns `200` with `status: "ok"`, `db: "connected"`, `environment: "production"`.

---

## 5. Vercel frontend deployment

1. In Vercel: **Add New → Project** and import the GitHub repository.
2. Settings:
   - **Root Directory:** `client`
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build` (runs `tsc --noEmit && vite build`)
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`
3. Environment variables (Production scope):

| Variable | Value | Notes |
|---|---|---|
| `VITE_API_URL` | `https://<your-api-domain>/api` | Must end with `/api`, no trailing slash. In production builds the app throws a clear error if this is missing |
| `VITE_USE_SAMPLE_DATA` | `false` | Optional. Sample mode is removed; the code no longer reads this value |
| `VITE_STRIPE_PUBLISHABLE_KEY` | `pk_test_...` | Stripe test publishable key |

Only `VITE_` variables reach the browser. Never add `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `JWT_ACCESS_SECRET`, `MONGODB_URI` or any other server value here.

4. Redeploy after changing variables (Vite inlines them at build time).

### `client/vercel.json`

The repository includes `client/vercel.json`:

- SPA rewrite: all paths return `/index.html`, so nested routes such as `/events/<slug>`, `/dashboard/bookings`, `/admin/users/<id>` and `/checkout/<slug>` work on direct load or refresh.
- Security headers: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Long cache headers for hashed files in `/assets/`.

### Build output

- Route-level lazy loading splits checkout, the user dashboard and the admin console into their own chunks.
- Vendor code is split into `react`, `vendor`, `router`, `query`, `icons` and `stripe` chunks.
- After Phase 8, no chunk is larger than 500 kB (largest: `react` about 210 kB, gzip about 65 kB; entry `index` about 98 kB, gzip about 27 kB).

---

## 6. Domain configuration (recommended for production)

Use custom domains on one parent domain. This makes the refresh cookie first-party and avoids third-party cookie limits. Do this before you invite real users.

| Service | Example hostname | DNS record |
|---|---|---|
| Vercel frontend | `booktora.example.com` | `A` record `76.76.21.21` or the `CNAME` Vercel shows |
| Render API | `api.booktora.example.com` | `CNAME` to the hostname Render shows |

Steps:

1. **Vercel** → Project → Settings → Domains → add `booktora.example.com` (or your domain) and follow the DNS instructions.
2. **Render** → Web Service → Settings → Custom Domains → add `api.booktora.example.com` and create the shown CNAME record.
3. Set these values:
   - Render `CLIENT_URL` = `https://booktora.example.com`
   - Render `COOKIE_SAME_SITE` = `lax`
   - Vercel `VITE_API_URL` = `https://api.booktora.example.com/api`
   - Stripe webhook endpoint URL = `https://api.booktora.example.com/api/payments/webhook` (then update `STRIPE_WEBHOOK_SECRET` if Stripe shows a new secret).
4. Redeploy both services. Then sign in, reload the page and confirm the session is still active.

Keep the domain values as the single source of truth for CORS and cookies. `CLIENT_URL` must match the browser address exactly: scheme and host, no trailing slash.

If you must use the default `*.vercel.app` and `*.onrender.com` domains, set `COOKIE_SAME_SITE=none` and expect reload sign-out in browsers that block third-party cookies. See "Cookies in production" above.

---

## 7. Production verification checklist

Run these after both services are live.

### Backend

- [ ] `GET /api/health` returns `200`, `status: "ok"`, `db: "connected"`, `environment: "production"`.
- [ ] Unknown route returns `404` with no stack trace.
- [ ] A request with `Origin: https://evil.example` returns `403`.
- [ ] A preflight from the Vercel origin returns `204` with the CORS headers.
- [ ] `POST /api/payments/webhook` without a valid `Stripe-Signature` returns `400`.
- [ ] Render logs show no secrets, tokens or bodies.
- [ ] A server restart (Render manual deploy) keeps all data.

### Frontend

- [ ] Landing page loads at `/`.
- [ ] No request goes to `localhost` in the browser Network tab.
- [ ] `/events` lists real events (no sample data).
- [ ] `/events/<slug>` opens directly and after refresh.
- [ ] Register creates an account; login works; reload keeps the session (refresh cookie). Test reload in Chrome, Safari and Firefox (and on a phone).
- [ ] With custom domains: the `refreshToken` cookie shows `SameSite=Lax`, `Secure`, `HttpOnly` in browser developer tools. With default domains and `COOKIE_SAME_SITE=none`: it shows `SameSite=None`.
- [ ] `/checkout/<slug>` loads for a logged-in user.
- [ ] `/dashboard` loads with real counts.
- [ ] `/admin` loads for an admin and shows Access denied for a normal user.
- [ ] `/admin/users/<id>` and `/admin/bookings/<ref>` work after a hard refresh.

### End-to-end flow (Stripe test mode)

- [ ] Create a booking and reach the payment step.
- [ ] Pay with `4242 4242 4242 4242`.
- [ ] Stripe webhook shows a `200` delivery for `payment_intent.succeeded`.
- [ ] Booking becomes `CONFIRMED`; ticket code appears in My Bookings.
- [ ] A failed payment (`4000 0000 0000 0002`) does not create tickets.
- [ ] A repeated webhook delivery (resend from Stripe Dashboard) does not duplicate confirmation or tickets.
- [ ] Admin refund succeeds and the payment shows `REFUNDED`; the booking becomes `REFUNDED`.
- [ ] The refund webhook is delivered with `200`.

- [ ] Rate limit checks: repeated requests hit `429` as documented. These counters are per instance; use one Render instance unless a shared store is added (see section 4).

### Refund recovery (Stripe test mode, optional)

- [ ] Refund a test payment once. The payment shows one refund and status `REFUNDED`.
- [ ] A second refund request on the same payment returns `409` and creates no second Stripe refund.

### Persistence

- [ ] Restart the Render service. Login, events, bookings, payments, notifications and admin activity are still there.
- [ ] Do not delete or reset the Atlas database during deploys.

### Creating the first administrator

There is no seed script and no public endpoint grants the `ADMIN` role. After registering a normal account:

1. Open Atlas → Data Explorer → `booktora` → `users`.
2. Find your user document and set `role` to `"ADMIN"`.
3. Sign out and sign in again, then open `/admin`.

---

## 8. Operational notes

### Refund recovery

- A refund claim (`refundInProgress: true`) has `refundStartedAt`. After 10 minutes with no completion, the claim is treated as stale. A new admin refund request takes over the claim and reuses the stored `refundClaimId`, so the Stripe idempotency key is unchanged and Stripe returns the original refund rather than issuing a second one.
- Refund webhooks are not blocked by a stale claim.
- Admin payment responses report `refundInProgress` only while the claim is active.
- Manual recovery is normally not needed. If a payment stays in an unexpected state and the Stripe Dashboard shows no refund for it, clear the claim in Atlas: set `refundInProgress` to `false`, remove `refundStartedAt` and `refundClaimId`, then retry. If Stripe shows a refund, wait for the refund webhook or check the payment's `refunds` list before changing anything.

### Booking hold expiry job

- `jobs/expireHolds.job.js` runs every 30 seconds in the server process. Read endpoints also expire lapsed holds.
- Expiry uses a conditional status update, so running the job on more than one instance or during overlapping requests releases stock and coupon usage exactly once.

### Server restart behavior

- Pending holds keep their stored `expiresAt` and are expired by the job after restart.
- Confirmed bookings, payments, tickets, notifications and admin activity are stored in MongoDB Atlas.
- Paid webhooks are idempotent by Stripe event ID; refunds are idempotent by claim and Stripe idempotency key.

### Rate limits

- Counters are in memory per process. A restart resets them. If you scale to more than one Render instance, each instance keeps its own counters.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Browser shows a CORS error, API returns `403 "Origin is not allowed by CORS"` | `CLIENT_URL` does not match the frontend origin exactly | Set `CLIENT_URL` to the exact Vercel/custom origin, no trailing slash, then redeploy Render |
| Login works, but reload signs the user out | Refresh cookie blocked (cross-site on vercel.app → onrender.com with `SameSite=Lax`, or third-party cookie limits) | Use same-site subdomains with `COOKIE_SAME_SITE=lax`, or set `COOKIE_SAME_SITE=none` (requires HTTPS) |
| Render logs show `MongoDB connection error` or server exits at start | Atlas IP access list, wrong password or unencoded special characters | Add the host to Atlas Network Access, URL-encode the password, check the database name in `MONGODB_URI` |
| `/api/health` returns `503` | Database not connected | Check the Render logs and the Atlas cluster status |
| Stripe webhook returns `400` | Wrong `STRIPE_WEBHOOK_SECRET`, wrong endpoint URL or a proxy that changes the body | Use the signing secret of the exact Render endpoint; keep the raw-body route before `express.json()` (already done in `app.js`) |
| Payment stays unconfirmed after a test card succeeds | Webhook not configured or secret wrong | Check Stripe → Webhooks → delivery attempts; re-send the event |
| Refund returns `502` | Stripe request failed or keys are wrong | Check `STRIPE_SECRET_KEY`; the claim is released, retry is safe |
| Refund returns `409` | Refund already in progress, missing Stripe reference or payment state is not refundable | Wait for the active claim, or check the payment state |
| Vercel shows `404` on refresh for a nested route | Root directory or rewrite config wrong | Root directory `client`; `client/vercel.json` must be present in the deployed source |
| Page is blank with `VITE_API_URL is not set` | Production build has no `VITE_API_URL` | Add the variable in Vercel and redeploy |
| Public pages show "Backend unavailable" or "Database unavailable" | API or database is down | Check `/api/health` and the Render logs. Public pages show the API error and no sample data |
| `429 Too many requests` | Rate limit reached | Wait for the window to end, or raise limits in `server/src/middleware/rateLimit.js` and `routes/auth.routes.js` if traffic requires it |
| Render service is slow on the first request after idle | Free instance sleep and cold start | Upgrade the instance type if needed; nothing in the code changes |

---

## 10. Known limitations

- Live Stripe payments are not enabled and must not be enabled without explicit approval.
- Atlas, Render, Vercel and live Stripe test-mode flows are **not verified in this workspace** because no account credentials were available. They must be verified by following section 7 after deployment.
- The frontend is split for performance, but charts remain custom CSS bars; there is no chart library.
- No email provider is connected. Verification, password reset and reminder emails are not implemented.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` are reserved for a seed script that does not exist yet. Promote the first admin manually in Atlas.
- Partial refunds, organizer payouts, the organizer console, reviews moderation endpoints and event cancellation are not implemented.
- The Stripe refund is full-amount only.
