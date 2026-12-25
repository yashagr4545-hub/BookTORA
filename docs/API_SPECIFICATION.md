# BOOKTORA — REST API Specification (Phase 1)

> Base URL: `http://localhost:5000/api` (production: `https://<api-host>/api`).
> Phase 2 implemented `GET /api/health`. Phase 3 implemented the auth endpoints `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` and the user endpoints `GET /api/users/me`, `PATCH /api/users/me`, `PATCH /api/users/me/password`. Phase 5 implemented public event reads and booking/payment/ticket endpoints. Phase 6 implemented `GET /api/users/me/stats`, booking list `filter`/`q` query parameters and `/api/notifications/*`. Phase 7 implemented the `/api/admin/*` platform management and activity-log endpoints listed in §2.6. Remaining planned endpoints (reviews, organizer console APIs, `/api/admin/analytics/sales`, review moderation) are not implemented. See the implementation notes near the end of this document.

---

## 1. Conventions

### 1.1 Format
- JSON request and response bodies (`Content-Type: application/json`).
- Exception: `POST /api/payments/webhook` reads the **raw body** for Stripe signature verification.
- Dates are ISO 8601 UTC strings. Money is an integer in minor units plus a `currency` code.
- Resource identifiers in URLs are Mongo ObjectIds unless noted (`slug`, `bookingRef`).

### 1.2 Response envelope

Success:
```json
{
  "success": true,
  "message": "Booking created",
  "data": { },
  "meta": { "page": 1, "limit": 12, "total": 57, "totalPages": 5 }
}
```
`meta` appears on paginated lists only.

Error:
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [{ "field": "email", "message": "Invalid email address" }]
}
```

### 1.3 Status codes

| Code | Meaning |
|---|---|
| 200 | OK |
| 201 | Created |
| 204 | No content (rare; most deletes return 200 with a message) |
| 400 | Bad request / validation error |
| 401 | Missing, invalid or expired access token |
| 403 | Signed in but not allowed (role, approval status, not owner) |
| 404 | Resource not found (also used to hide existence from non-owners) |
| 409 | Conflict: sold out, duplicate, invalid state transition, coupon limit reached |
| 422 | Payment not possible (Stripe error surfaced in safe form) |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error |

### 1.4 Pagination, filtering, sorting
- Query params: `page` (default 1, min 1), `limit` (default 12, max 100), `sort` (whitelisted values per endpoint, e.g. `startDate`, `-startDate`, `price`, `-createdAt`, `rating`, `-rating`).
- Invalid query values return `400`, never `500`.
- Text search `q` is trimmed, max 100 chars.

### 1.5 Authentication and permissions
- Protected routes need `Authorization: Bearer <accessToken>`.
- Refresh token is an `HttpOnly` cookie set by login/register/refresh; it is not accepted from a JSON body.
- Permission labels:

| Label | Meaning |
|---|---|
| Public | No authentication |
| Guest only | No valid session (for register/login; optional) |
| Auth | Signed-in active user (any role) |
| Owner | Auth + resource ownership check |
| Organizer | Approved organizer (`role ORGANIZER` + organizer profile `APPROVED`) + ownership |
| Admin | `role ADMIN` |
| Webhook | Verified Stripe signature, no JWT |

### 1.6 Rate limits (planned)

| Scope | Limit |
|---|---|
| `POST /api/auth/register`, `/login`, `/forgot-password` | 10 requests / 15 min / IP |
| `POST /api/auth/refresh` | 60 requests / 15 min / IP |
| `POST /api/bookings`, `POST /api/payments/intents` | 20 requests / 10 min / user |
| `POST /api/coupons/validate` | 60 requests / 10 min / user |
| Global API | 300 requests / 15 min / IP |

---

## 2. Endpoint groups

### 2.1 `/api/auth` — Authentication

**Phase 3 status (implemented):** `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`. **Not implemented yet (deferred until an email provider is chosen):** `POST /forgot-password`, `POST /reset-password/:token`, `POST /verify-email`, `POST /resend-verification`.

Implementation details for the implemented routes:
- Refresh cookie name: `refreshToken`; attributes `HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Max-Age` = refresh lifetime, `Secure` when `COOKIE_SECURE=true` or `NODE_ENV=production`.
- Successful login message: `"Logged in"`. Successful refresh message: `"Token refreshed"`. Logout returns `data: null`.
- Access token: `HS256` JWT, payload `{ sub, role, tv }`, lifetime `JWT_ACCESS_EXPIRES_IN` (default 15m). `tv` is `User.tokenVersion` at issue time. Refresh token: 48 random bytes, stored only as SHA-256 hash, rotated on every refresh.
- Protected routes reject a valid token for a deactivated account with `403 "Account is disabled"`, and reject any token whose `tv` does not match the user's current `tokenVersion` with `401`. A password change increments `tokenVersion`, so all tokens issued before it are rejected immediately, even in the same second.
- Login rate limit is shared by `/register` and `/login` (10 requests / 15 min / IP); `/refresh` allows 60 requests / 15 min / IP.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Create a user account and start a session |
| POST | `/api/auth/login` | Public | Sign in, return access token, set refresh cookie |
| POST | `/api/auth/refresh` | Refresh cookie | Rotate refresh token, return new access token |
| POST | `/api/auth/logout` | Auth (or valid cookie) | Revoke refresh token, clear cookie |
| GET | `/api/auth/me` | Auth | Current user (safe fields + organizer status) |
| POST | `/api/auth/forgot-password` | Public | Request password reset. Always returns the same generic message |
| POST | `/api/auth/reset-password/:token` | Public | Set new password with reset token; revokes sessions |
| POST | `/api/auth/verify-email` | Public | Verify email with token |
| POST | `/api/auth/resend-verification` | Auth | Send new verification link (email delivery requires provider) |

**POST `/api/auth/register`**
```json
// Request
{ "name": "Aarav Sharma", "email": "aarav@example.com", "password": "Str0ngPass!" }
// 201 Response
{
  "success": true,
  "message": "Account created",
  "data": {
    "user": { "_id": "...", "name": "Aarav Sharma", "email": "aarav@example.com", "role": "USER", "isEmailVerified": false },
    "accessToken": "<jwt>"
  }
}
```
Sets refresh cookie. Role is always `USER`.

**POST `/api/auth/login`**
```json
// Request
{ "email": "aarav@example.com", "password": "Str0ngPass!" }
// 200 Response: same shape as register (accessToken + user), sets refresh cookie
```
Errors: `401` generic "Invalid email or password"; `403` "Account is disabled".

**POST `/api/auth/refresh`** → `{ "accessToken": "<jwt>", "user": { ... } }`. Missing/invalid cookie → `401`.

**POST `/api/auth/logout`** → `200 { "success": true, "message": "Logged out" }`, clears cookie.

**GET `/api/auth/me`** → `{ "user": { ..., "organizer": { "_id", "status", "slug", "organizationName" } | null } }`.

**POST `/api/auth/forgot-password`** — request `{ "email": "..." }`; response is always `200 { "success": true, "message": "If the email exists, a reset link has been sent" }`.

**POST `/api/auth/reset-password/:token`** — request `{ "password": "NewStr0ng!" }`. Invalid/expired token → `400`.

**Password rules (Zod):** min 8, max 72 characters, at least one letter and one number.

---

### 2.2 `/api/users` — Current user profile

**Phase 6 status:** all user endpoints below are implemented. Successful profile read message: `"Profile fetched"`; update message: `"Profile updated"`; password change message: `"Password changed. Please sign in again."` and the refresh cookie is cleared. A password change increments `User.tokenVersion` and removes the refresh session; every access token issued before the change is rejected immediately, including tokens issued in the same second. A new login or refresh issues a token with the new version. `GET /api/users/me/stats` message: `"Dashboard stats fetched"`.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/users/me` | Auth | Full own profile |
| PATCH | `/api/users/me` | Auth | Update name, phone, avatarUrl |
| PATCH | `/api/users/me/password` | Auth | Change password (requires current password) |
| GET | `/api/users/me/stats` | Auth | Own dashboard counts, profile completion and 5 recent bookings |

**GET `/api/users/me/stats`** — counts only the authenticated user's bookings. `upcomingEvents` = `CONFIRMED` with `eventSnapshot.endDate > now`; `completedEvents` = `CONFIRMED` with `eventSnapshot.endDate <= now`; `cancelledBookings` = `CANCELLED`; `pendingBookings` = `PENDING_PAYMENT`; `totalBookings` = all own bookings. `profileCompletion` checks 5 fields: name, email, phone, avatarUrl, isEmailVerified (new user = 2/5 = 40%).

```json
{
  "success": true,
  "message": "Dashboard stats fetched",
  "data": {
    "stats": {
      "totalBookings": 4,
      "upcomingEvents": 2,
      "completedEvents": 1,
      "cancelledBookings": 1,
      "pendingBookings": 1
    },
    "profileCompletion": {
      "completed": 3,
      "total": 5,
      "percent": 60,
      "missing": [{ "key": "phone", "label": "Phone number" }]
    },
    "recentBookings": [{ "bookingRef": "BT-ABC123", "status": "CONFIRMED" }]
  }
}
```

`recentBookings` contains up to 5 booking summaries sorted newest first, in the same shape as `GET /api/bookings/me` items.

**PATCH `/api/users/me`** — request: any subset of `{ "name", "phone", "avatarUrl" }` → `200 { "user": { ... } }`. Unknown keys (including `role`, `email`, `isActive`) are rejected/stripped.

**PATCH `/api/users/me/password`** — request `{ "currentPassword": "...", "newPassword": "..." }` → `200`. Clears refresh token (user must sign in again on other clients). Wrong current password → `400` or `401`.

---

### 2.3 `/api/events` — Events (public discovery + organizer management)

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/events` | Public | List/search published events |
| GET | `/api/events/featured` | Public | Featured upcoming published events (home page) |
| GET | `/api/events/categories` | Public | Published upcoming event counts per category (home page) |
| GET | `/api/events/:slug` | Public | Published event details with tiers and organizer summary |
| POST | `/api/events` | Organizer | Create a draft event |
| PATCH | `/api/events/:id` | Organizer (owner) / Admin | Update event or tiers according to status rules |
| DELETE | `/api/events/:id` | Organizer (owner) / Admin | Delete only DRAFT/REJECTED events with no bookings |
| POST | `/api/events/:id/submit` | Organizer (owner) | DRAFT/REJECTED → PENDING_REVIEW |
| POST | `/api/events/:id/cancel` | Organizer (owner) / Admin | Cancel a published event (reason required) |
| POST | `/api/events/:id/duplicate` | Organizer (owner) | Create a new DRAFT copy (optional, Phase 4 if time allows) |

**GET `/api/events`** query params:
`q`, `category`, `city`, `dateFrom`, `dateTo`, `priceMin`, `priceMax`, `free` (`true`), `sort` (`startDate`, `-startDate`, `price`, `-price`, `-rating`, `-createdAt`), `page`, `limit`.
Only `status: PUBLISHED` events are returned; `dateTo` in the past does not include cancelled events. Default sort `startDate` ascending; past events excluded unless `includePast=true` (not needed in Phase 1).

**GET `/api/events/categories`** returns only categories that have at least one published, upcoming event, in the standard category order, with counts derived from MongoDB. Response: `200 { "success": true, "message": "Event categories fetched", "data": [{ "category": "MUSIC", "count": 2 }], "meta": { "total": 3 } }`.

```json
// 200 Response (list item)
{
  "success": true,
  "message": "Events fetched",
  "data": [
    {
      "_id": "...",
      "title": "Sunburn Arena 2027",
      "slug": "sunburn-arena-2027",
      "category": "MUSIC",
      "coverImageUrl": "https://...",
      "venue": { "name": "Jio World Garden", "city": "Mumbai", "country": "India" },
      "startDate": "2027-01-16T14:30:00.000Z",
      "endDate": "2027-01-16T20:00:00.000Z",
      "timezone": "Asia/Kolkata",
      "minPrice": 149900,
      "maxPrice": 499900,
      "currency": "INR",
      "isSoldOut": false,
      "ratingAverage": 4.6,
      "ratingCount": 128,
      "organizer": { "organizationName": "Nova Live", "slug": "nova-live" }
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 57, "totalPages": 5 }
}
```

**GET `/api/events/:slug`** → event details: full description, gallery, venue with coordinates, organizer summary, `ticketTypes` (public fields: `_id`, `name`, `description`, `price`, `currency`, `maxPerBooking`, `salesStartAt`, `salesEndAt`, `isActive`, and computed `available = quantityTotal − quantitySold`; **`quantitySold` is not exposed**), `status`, dates. Non-published events return `404` for non-owners (admin can preview via `/api/admin/events/:id`).

**POST `/api/events`** (Organizer)
```json
{
  "title": "Sunburn Arena 2027",
  "description": "A full-day music experience ...",
  "category": "MUSIC",
  "tags": ["music", "festival"],
  "coverImageUrl": "https://...",
  "galleryImageUrls": [],
  "venue": { "name": "Jio World Garden", "addressLine": "BKC", "city": "Mumbai", "state": "Maharashtra", "country": "India" },
  "isOnline": false,
  "startDate": "2027-01-16T14:30:00.000Z",
  "endDate": "2027-01-16T20:00:00.000Z",
  "timezone": "Asia/Kolkata",
  "ticketTypes": [
    { "name": "General", "description": "Standard entry", "price": 149900, "quantityTotal": 500, "maxPerBooking": 6, "salesStartAt": "2026-12-22T00:00:00.000Z", "salesEndAt": "2027-01-15T18:29:00.000Z" }
  ]
}
```
→ `201 { "event": { ... } }` with `status: DRAFT`. `organizerId` is taken from the signed-in user's profile, never from the body.

**PATCH `/api/events/:id`** — same fields, all optional. Tier updates can include existing tier `_id` to update, new tiers without `_id`, and `isActive: false` to stop sales. Attempts to reduce `quantityTotal` below `quantitySold` → `409`. Disallowed changes on `PUBLISHED` events → `409` with a clear message.

**POST `/api/events/:id/submit`** → `200`, status `PENDING_REVIEW`. Validation: future start date, at least one tier, all tiers valid, dates in the future.

**POST `/api/events/:id/cancel`** — request `{ "reason": "..." }` → `200`. Side effects: all `CONFIRMED` bookings become `CANCELLED` with reason `EVENT_CANCELLED`, payment refunds flagged for admin processing, notifications sent, stock frozen.

---

### 2.4 `/api/bookings` — Bookings and ticket holds

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/bookings` | Auth | Create a `PENDING_PAYMENT` hold (reserves stock, applies coupon) |
| GET | `/api/bookings/me` | Auth | List own bookings (filter by `status`, view `filter`, search `q`, paginated) |
| GET | `/api/bookings/:bookingRef` | Owner / Admin / Event organizer | Booking details with tickets and payment summary |
| POST | `/api/bookings/:bookingRef/cancel` | Owner / Admin | Cancel a pending or confirmed booking |
| GET | `/api/bookings/:bookingRef/tickets` | Owner | Confirmed tickets with attendee ticket codes |

**POST `/api/bookings`**
Headers: `Idempotency-Key: <uuid>` (recommended, required by client).

```json
// Request
{
  "eventId": "665f...",
  "items": [{ "ticketTypeId": "665f...", "quantity": 2 }],
  "couponCode": "WELCOME10"
}
```

Server checks:
1. Event is `PUBLISHED`, start date is in the future.
2. Each tier exists, `isActive`, inside the sales window, quantity 1..`maxPerBooking`; the same `ticketTypeId` appears only once in `items`.
3. Atomic stock reservation per tier (all-or-nothing: if the second tier fails, the first is released).
4. Coupon validity + atomic usage hold.
5. Totals computed on the server.

```json
// 201 Response
{
  "success": true,
  "message": "Tickets reserved. Complete payment before the hold expires.",
  "data": {
    "booking": {
      "_id": "...",
      "bookingRef": "BT-7K3M9Q",
      "status": "PENDING_PAYMENT",
      "event": { "title": "Sunburn Arena 2027", "slug": "sunburn-arena-2027", "startDate": "...", "venue": { "name": "...", "city": "Mumbai" } },
      "items": [{ "ticketTypeId": "...", "name": "General", "unitPrice": 149900, "quantity": 2, "subtotal": 299800 }],
      "subtotalAmount": 299800,
      "discountAmount": 29980,
      "platformFeeAmount": 0,
      "totalAmount": 269820,
      "currency": "INR",
      "couponCode": "WELCOME10",
      "expiresAt": "2026-12-22T10:05:00.000Z"
    }
  }
}
```

Errors:
- `409` `"Tickets are sold out or not available"` (insufficient stock; details say which tier).
- `409` `"Coupon usage limit reached"`.
- `400` invalid coupon code or minimum order not met.
- `409` if the event already started.

**GET `/api/bookings/me`** — query `status`, `filter`, `q`, `page`, `limit`; sorted newest first. Returns booking summaries with event snapshot and total. Always scoped to the authenticated user. `filter` accepts `all`, `upcoming`, `completed`, `cancelled` or `pending`: `upcoming` = `CONFIRMED` with `eventSnapshot.endDate > now`; `completed` = `CONFIRMED` with `eventSnapshot.endDate <= now`; `cancelled` = `CANCELLED`; `pending` = `PENDING_PAYMENT`. `q` is 1–100 trimmed characters and matches booking reference or event title (case-insensitive, regex-escaped). Invalid query values → `400`.

**GET `/api/bookings/:bookingRef`** —
- Owner: full booking with `items`, `attendees` (only when confirmed), `payment` summary (`status`, `amount`, `paymentMethod`, `paidAt`), event snapshot.
- Organizer (of that event): guest name/email and items for check-in, no payment method details.
- Admin: full.
- Others: `404` (do not reveal that the booking exists).

**POST `/api/bookings/:bookingRef/cancel`**
- `PENDING_PAYMENT`: release stock and coupon usage → `CANCELLED`.
- `CONFIRMED` before event start: → `CANCELLED`; if paid, refund is required → `refundRequired: true` in response (admin processes or automatic Stripe refund in Phase 5). After event start → `409`.
- Event already `CANCELLED` → booking cancellation completed without stock release.

**Cancellation and hold expiry** — when a hold expires the booking becomes `EXPIRED` (set by the expiry job); the client sees this by polling `GET /api/bookings/:bookingRef`. The client must treat `PENDING_PAYMENT` with `expiresAt` in the past as expired.

---

### 2.5 `/api/payments` — Payments and refunds

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/payments/intents` | Auth (booking owner) | Create or reuse a Stripe PaymentIntent for a pending booking; returns `clientSecret` |
| POST | `/api/payments/webhook` | Webhook (Stripe signature) | Receive Stripe events; confirm/fail/refund payments |
| GET | `/api/payments/me` | Auth | Own payment history |
| GET | `/api/payments/:id` | Owner / Admin | Payment details |
| POST | `/api/payments/:id/refund` | Admin | Full refund for a succeeded payment |

**POST `/api/payments/intents`**
```json
// Request
{ "bookingId": "665f..." }
// 200 Response
{
  "success": true,
  "message": "Payment intent ready",
  "data": {
    "paymentId": "...",
    "clientSecret": "pi_..._secret_...",
    "publishableKey": "pk_test_...",   // or served from client env instead
    "amount": 269820,
    "currency": "INR"
  }
}
```
Rules:
- Booking must belong to the user, be `PENDING_PAYMENT`, and not expired (`409` otherwise).
- If a PaymentIntent already exists for this booking and is still usable, return the same `clientSecret` (no duplicate intents).
- Stripe idempotency key: `payment-intent-<bookingRef>-<attemptNumber>`.
- If `totalAmount === 0` (free event or 100% coupon): no Stripe intent. The booking is confirmed directly by the booking/payment service (server-side path, still stock-safe) and the response is `{ "free": true, "booking": { "status": "CONFIRMED", ... } }`.

**POST `/api/payments/webhook`**
- Raw body; header `Stripe-Signature` verified with `STRIPE_WEBHOOK_SECRET`. Invalid signature → `400`.
- Handled events:
  - `payment_intent.succeeded` → verify amount/currency match booking; if booking is still `PENDING_PAYMENT` and unexpired → `CONFIRMED`, generate ticket codes, create notification. If booking already `EXPIRED`/`CANCELLED` → try re-reserve stock; if not possible, mark payment `SUCCEEDED` with refund required + notification/admin alert.
  - `payment_intent.payment_failed` → payment `FAILED` with safe failure reason; booking stays `PENDING_PAYMENT` until expiry (user may retry with a new intent) or becomes `CANCELLED` on expiry.
  - `payment_intent.canceled` → payment `CANCELED`.
  - `charge.refunded` / `refund.updated` → sync refund status.
- Duplicate event IDs are ignored. Response: `200 { "received": true }` for handled or ignored events, `400` only for signature or malformed payload errors.

**POST `/api/payments/:id/refund`** — request `{ "reason": "Event cancelled by organizer" }` → `200` with updated payment. Already refunded → `409`. Stripe refund uses idempotency key `refund-<paymentId>-<uuid>` and amount = `payment.amount − payment.amountRefunded`.

---

### 2.6 `/api/admin` — Administration

All routes require a Bearer access token of an active user with role `ADMIN`. Every route is mounted under `/api/admin` with `authenticate` and `authorize(ADMIN)`.

| Method | Path | Status | Purpose |
|---|---|---|---|
| GET | `/api/admin/stats` | Implemented (Phase 7) | Overview counts, payment volume, refunds, net revenue, 30-day UTC zero-filled charts, distributions and recent activity |
| GET | `/api/admin/analytics/revenue` | Implemented (Phase 7) | Revenue buckets over time (`from`, `to`, `groupBy=day|week|month`, default `day`) |
| GET | `/api/admin/analytics/sales` | Not implemented | Tickets sold by event/category/city |
| GET | `/api/admin/users` | Implemented (Phase 7) | List users (`q`, `role`, `isActive`, pagination) |
| GET | `/api/admin/users/:id` | Implemented (Phase 7) | User details with organizer summary, booking count and booking history |
| PATCH | `/api/admin/users/:id` | Implemented (Phase 7) | Change role (`USER` ↔ `ADMIN`) or `isActive`; self and last-active-admin protection |
| GET | `/api/admin/organizers` | Implemented (Phase 7) | List organizer profiles (`status`, `q`, pagination) |
| GET | `/api/admin/organizers/:id` | Implemented (Phase 7) | Organizer details with its events |
| POST | `/api/admin/organizers/:id/approve` | Implemented (Phase 7) | `PENDING` → `APPROVED`; sets user role `ORGANIZER` unless admin |
| POST | `/api/admin/organizers/:id/reject` | Implemented (Phase 7) | `PENDING` → `REJECTED` with reason `{ "reason": "..." }` (3–500 chars) |
| POST | `/api/admin/organizers/:id/suspend` | Implemented (Phase 7) | `APPROVED` → `SUSPENDED` with reason |
| POST | `/api/admin/organizers/:id/restore` | Implemented (Phase 7) | `SUSPENDED` → `APPROVED`; ensures `ORGANIZER` role |
| GET | `/api/admin/events` | Implemented (Phase 7) | All events (`status`, `category`, `q`, `organizerId`, pagination) |
| GET | `/api/admin/events/:id` | Implemented (Phase 7) | Full event including draft content, ticket tiers and booking/payment statistics |
| POST | `/api/admin/events/:id/approve` | Implemented (Phase 7) | `PENDING_REVIEW` → `PUBLISHED` |
| POST | `/api/admin/events/:id/reject` | Implemented (Phase 7) | `PENDING_REVIEW` → `REJECTED` with reason (3–500 chars) |
| POST | `/api/admin/events/:id/unpublish` | Implemented (Phase 7) | `PUBLISHED` → `DRAFT`; blocked with `409` when `CONFIRMED` or `PENDING_PAYMENT` bookings exist; optional reason |
| PATCH | `/api/admin/events/:id/feature` | Implemented (Phase 7) | Set `isFeatured` `{ "isFeatured": true }` |
| DELETE | `/api/admin/events/:id` | Implemented (Phase 7) | Delete only `DRAFT` or `REJECTED` events with zero bookings; otherwise `409` |
| GET | `/api/admin/bookings` | Implemented (Phase 7) | All bookings (`status`, `paymentStatus`, `eventId`, `userId`, `q`, date range, pagination) with user and chosen payment summary |
| GET | `/api/admin/bookings/:bookingRef` | Implemented (Phase 7) | Booking detail with user, organizer, tickets, amounts and full payments/refunds array |
| GET | `/api/admin/payments` | Implemented (Phase 7) | All payments (`status`, `refundRequired`, `q`, date range, pagination) with booking/user summaries and `refundInProgress` |
| GET | `/api/admin/activity` | Implemented (Phase 7) | Admin activity log (`action`, `targetType`, pagination), newest first |
| POST | `/api/payments/:id/refund` | Implemented (Phase 5, reused in Phase 7 UI) | Admin full refund of the remaining amount; logs `REFUND_PROCESSED` on success |
| PATCH | `/api/admin/reviews/:id/visibility` | Not implemented | Hide or restore a review `{ "status": "HIDDEN" }` |

Notes:
- **Revenue rule:** only payments with status `SUCCEEDED`, `PARTIALLY_REFUNDED` or `REFUNDED` count. `totalPaymentVolume = Σ amount`, `totalRefunds = Σ amountRefunded`, `netRevenue = totalPaymentVolume − totalRefunds`. Pending, failed and canceled payments are excluded. Revenue buckets group by `paidAt` in UTC. Overview trend charts cover the last 30 UTC days and zero-fill days with no data.
- **Organizer counts:** `totalOrganizers` counts `APPROVED` organizer profiles; `pendingOrganizers` counts `PENDING` profiles.
- **User rules:** role changes accept only `USER` or `ADMIN` (`ORGANIZER` returns `400`). Changing the role of, or suspending, an `ORGANIZER` account returns `400`. Self role change and self suspension are blocked, and the last active administrator is protected with `409`. Suspension clears the refresh session. A no-op update returns the unchanged user.
- **Organizer rules:** transitions are restricted to the states listed above; invalid transitions return `409`/`400`. Actions notify the applicant and write activity entries.
- **Event rules:** unpublishing clears `isFeatured` and `publishedAt`; active bookings block it. Delete is restricted to `DRAFT`/`REJECTED` with zero bookings. Event actions notify the organizer and write activity entries.
- **Refunds:** the admin UI reuses `POST /api/payments/:id/refund`. The payment becomes `REFUNDED` only after Stripe confirms; a Stripe failure returns `502`, releases `refundInProgress` and writes no refund activity. Refund records include `createdBy`.
- **Activity log:** records the acting admin, action, target type/id and non-sensitive metadata only. Listing exposes the admin as `{ _id, name, email }`. Actions: `ORGANIZER_APPROVED`, `ORGANIZER_REJECTED`, `ORGANIZER_SUSPENDED`, `ORGANIZER_RESTORED`, `EVENT_APPROVED`, `EVENT_REJECTED`, `EVENT_UNPUBLISHED`, `EVENT_FEATURED`, `EVENT_UNFEATURED`, `EVENT_DELETED`, `USER_ROLE_CHANGED`, `USER_SUSPENDED`, `USER_REACTIVATED`, `REFUND_PROCESSED`.
- Admin user, booking and activity responses never include `passwordHash`, refresh/reset token fields, access tokens or card details.
- All admin mutations return the updated resource in `data` and use the standard response envelope.

---

### 2.7 `/api/organizers` — Organizer profiles and console

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/organizers/apply` | Auth (no existing profile) | Submit organizer application (`PENDING`) |
| GET | `/api/organizers` | Public | List approved organizers (`q`, pagination) |
| GET | `/api/organizers/:slug` | Public | Public organizer profile + published upcoming events |
| GET | `/api/organizers/me/profile` | Organizer or pending applicant | Own organizer profile and status |
| PATCH | `/api/organizers/me/profile` | Organizer or pending applicant | Update organization info (approved organizers: safe fields only) |
| GET | `/api/organizers/me/dashboard` | Organizer | Summary cards: upcoming events, tickets sold, revenue, pending payouts/maintenance info |
| GET | `/api/organizers/me/events` | Organizer | Own events (`status`, pagination) |
| GET | `/api/organizers/me/bookings` | Organizer | Bookings for own events (`eventId`, `status`, pagination) |
| GET | `/api/organizers/me/analytics` | Organizer | Own revenue and ticket sales over time |
| GET | `/api/organizers/me/reviews` | Organizer | Reviews for own events |

**POST `/api/organizers/apply`**
```json
{
  "organizationName": "Nova Live",
  "bio": "Independent music promoter ...",
  "logoUrl": "https://...",
  "website": "https://novalive.example",
  "contactEmail": "hello@novalive.example",
  "contactPhone": "+91 98765 43210"
}
```
→ `201 { "organizer": { ..., "status": "PENDING" } }`. One application per user (`409` on a second).

**PATCH `/api/organizers/me/profile`** — pending/rejected profiles can update all fields; rejected profiles reset to `PENDING` on update. Approved organizers can update bio, logo, website, organization name (slug stays stable unless admin changes it), contact details (contact changes may trigger admin review in a later iteration). Suspended organizers get `403`.

**Organizer view of bookings**: guest name and masked email (for privacy, `a***@example.com`) unless needed for entry management; Phase 4 decides the exact fields, but never payment credentials.

**Revenue visibility**: organizer revenue = Σ own `SUCCEEDED` payments − refunds; commission (if non-zero) is shown as a separate deduction.

---

### 2.8 `/api/reviews` — Reviews and moderation

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/reviews` | Public | Published reviews, filter by `eventId` (required), sort `-createdAt`/`-rating`, pagination |
| POST | `/api/reviews` | Auth (eligible booking owner) | Create review for a completed event |
| PATCH | `/api/reviews/:id` | Owner | Edit review (within 30 days, rating recalculation) |
| DELETE | `/api/reviews/:id` | Owner / Admin | Delete review (rating recalculation) |
| POST | `/api/reviews/:id/reply` | Organizer (event owner) | Create or update the organizer reply |
| DELETE | `/api/reviews/:id/reply` | Organizer (event owner) | Remove reply |

**POST `/api/reviews`**
```json
// Request
{ "bookingId": "...", "rating": 5, "title": "Great night", "comment": "Sound and organization were excellent." }
// 201 Response
{ "success": true, "message": "Review published", "data": { "review": { ... }, "eventRating": { "ratingAverage": 4.7, "ratingCount": 12 } } }
```
Errors: `403` no confirmed booking; `409` event not completed yet; `409` already reviewed.

Event listing rating filter/sort uses `ratingAverage` and `ratingCount`, kept in sync by the review service.

---

### 2.9 `/api/notifications` — In-app notifications

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/notifications/me` | Auth | Own notifications (`unreadOnly=true`, pagination), newest first |
| GET | `/api/notifications/me/unread-count` | Auth | `{ "count": 3 }` for the navbar badge |
| PATCH | `/api/notifications/me/read-all` | Auth | Mark all own notifications read |
| PATCH | `/api/notifications/:id/read` | Owner | Mark one notification read |
| DELETE | `/api/notifications/:id` | Owner | Delete one notification |

Response item:
```json
{
  "_id": "...",
  "type": "BOOKING_CONFIRMED",
  "title": "Your tickets are confirmed",
  "message": "2 tickets for Sunburn Arena 2027 are ready.",
  "link": "/account/bookings/BT-7K3M9Q",
  "isRead": false,
  "createdAt": "2026-12-22T10:02:11.000Z"
}
```
Non-owner access → `404`.

**Phase 6 implementation:** all five endpoints are implemented and require Bearer auth. Ownership is part of every query (`userId = req.user._id`), so a non-owner id returns `404 "Notification not found"`. `GET /api/notifications/me` returns `data` array + `meta` (query: `unreadOnly=true|false`, `page`, `limit`, default 12); message `"Notifications fetched"`. Unread count message `"Unread count fetched"` with `data: { count }`. Read-all message `"All notifications marked as read"` with `data: { modifiedCount }`. Read one message `"Notification marked as read"` with `data: { notification }`; already-read items keep their state and are refreshed. Delete message `"Notification deleted"` with `data: null`. Serializers omit `userId` and `metadata`; items include `readAt`.

---

### 2.10 `/api/coupons` — Coupons

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/coupons/validate` | Auth | Preview discount for a cart before creating a booking |
| POST | `/api/coupons` | Organizer (own events) / Admin | Create coupon |
| GET | `/api/coupons` | Organizer (own) / Admin | List coupons (`isActive`, `q`, pagination) |
| GET | `/api/coupons/:id` | Owner organizer / Admin | Coupon details with usage stats |
| PATCH | `/api/coupons/:id` | Owner organizer / Admin | Update description, limits, validity, `isActive` (not `code` or `usedCount`) |
| DELETE | `/api/coupons/:id` | Owner organizer / Admin | Deactivate (`isActive: false`); hard-delete only if never used |

**POST `/api/coupons/validate`**
```json
// Request
{ "code": "WELCOME10", "eventId": "...", "items": [{ "ticketTypeId": "...", "quantity": 2 }] }
// 200 Response
{ "success": true, "message": "Coupon applied", "data": { "coupon": { "code": "WELCOME10", "discountType": "PERCENT", "discountValue": 10 }, "subtotalAmount": 299800, "discountAmount": 29980, "totalAmount": 269820, "currency": "INR" } }
```
Invalid code → `400` with safe message (`"Coupon is invalid or expired"`). This endpoint never reserves usage; `POST /api/bookings` applies the coupon for real.

**POST `/api/coupons`**
```json
{
  "code": "WELCOME10",
  "description": "10% off up to ₹500",
  "discountType": "PERCENT",
  "discountValue": 10,
  "maxDiscountAmount": 50000,
  "minOrderAmount": 50000,
  "scope": "SELECTED_EVENTS",
  "applicableEventIds": ["..."],
  "maxTotalUses": 500,
  "maxUsesPerUser": 1,
  "validFrom": "2026-12-22T00:00:00.000Z",
  "validUntil": "2027-01-31T18:29:00.000Z"
}
```
→ `201 { "coupon": { ... } }`. `ownerType`/`organizerId` are set by the server from the caller. Duplicate code → `409`.

---

### 2.11 Health and operational endpoints

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/health` | Public | `200` when a real database ping succeeds, `503` otherwise (no secrets) |

**Implemented in Phase 2** with the standard envelope (`data.status` is `ok` or `unavailable`):

```json
// 200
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

When the database is not connected: `503` with `success: false`, `message: "Database is not connected"`, `data.status: "unavailable"` and `data.db: "disconnected"`.

---

## 3. Frontend ↔ API mapping

| Frontend area | API calls |
|---|---|
| Home | `GET /api/events/featured`, `GET /api/events?limit=...`, `GET /api/organizers` |
| Events browse | `GET /api/events` with filters |
| Event details | `GET /api/events/:slug`, `GET /api/reviews?eventId=...` |
| Auth | `register`, `login`, `refresh`, `logout`, `me`, `forgot/reset-password` |
| Checkout | `POST /api/bookings` → `POST /api/payments/intents` → Stripe confirm → poll `GET /api/bookings/:ref` |
| My bookings | `GET /api/bookings/me` (`filter`, `q`), `GET /api/bookings/:ref`, `GET /api/bookings/:ref/tickets`, `POST /api/bookings/:ref/cancel` |
| User dashboard | `GET /api/users/me/stats`, `GET /api/users/me`, `PATCH /api/users/me`, `PATCH /api/users/me/password` |
| Dashboard notifications | `GET /api/notifications/me`, `GET /api/notifications/me/unread-count`, `PATCH /api/notifications/me/read-all`, `PATCH /api/notifications/:id/read`, `DELETE /api/notifications/:id` |
| Review form | `POST /api/reviews`, `PATCH /api/reviews/:id` |
| Organizer console | `/api/organizers/me/*`, `/api/events` (CRUD), `/api/coupons` |
| Admin console | `GET /api/admin/stats`, `/api/admin/analytics/revenue`, `/api/admin/users` (`GET`, `GET /:id`, `PATCH /:id`), `/api/admin/organizers` (`GET`, `GET /:id`, `POST /:id/approve|reject|suspend|restore`), `/api/admin/events` (`GET`, `GET /:id`, `POST /:id/approve|reject|unpublish`, `PATCH /:id/feature`, `DELETE /:id`), `/api/admin/bookings` (`GET`, `GET /:bookingRef`), `/api/admin/payments`, `/api/admin/activity`, `POST /api/payments/:id/refund` |
| Navbar bell | `GET /api/notifications/me/unread-count`, `/api/notifications/me` |

---

## 4. Validation summary

| Input | Rule |
|---|---|
| Email | valid format, max 254, lowercased |
| Password | 8–72 chars, ≥1 letter, ≥1 number |
| ObjectId params | validated with Zod regex before Mongoose casts (`400` on invalid) |
| Event dates | `startDate > now`, `endDate > startDate`, ticketing windows inside bounds |
| Ticket quantity | integer 1..`maxPerBooking` |
| Rating | integer 1..5 |
| Coupon code | uppercase `A–Z0–9-`, 3–24 chars |
| Booking ref | `BT-[A-Z0-9]{6}` |
| Free-text fields | trimmed, max lengths from `DATABASE_SCHEMA.md` |
| Query params | typed Zod schemas with defaults; invalid values → `400` |
| Body | unknown keys stripped (Zod `.strip()` default); role, price, totals, status, `quantitySold` never accepted from clients |

---

## 5. API design rules

1. The server is the only source of truth for prices, discounts, totals, stock, roles and statuses.
2. Ownership is verified in the service layer on every owner-scoped route.
3. Financial or state-changing operations are conditional and idempotent where a retry is possible.
4. Errors are actionable and safe: no stack traces, no internal IDs that leak other users' data.
5. Nothing from this document is "done" until it is implemented and covered by at least one passing integration test.

---

## Phase 5 implementation notes

Implemented endpoints:
- `GET /api/events`, `GET /api/events/featured`, `GET /api/events/:slug` — public read-only event catalogue used by live-API checkout. List responses use the standard envelope with `data` array and `meta`; detail returns the event object in `data`.
- `POST /api/bookings` — requires `Authorization` and `Idempotency-Key`. Optional `attendees: [{ name?, email? }]` must match total ticket quantity; missing names default to the user name. Returns `201` for a new hold or `200` for an existing idempotent/duplicate hold, body `data.booking`.
- `GET /api/bookings/me` — `data` array of summaries plus `meta`.
- `GET /api/bookings/:bookingRef` — `data.booking`; owner sees `attendees` only when `CONFIRMED` and a `payment` summary. A `PENDING_PAYMENT` booking past `expiresAt` is expired on read.
- `POST /api/bookings/:bookingRef/cancel` — `data: { booking, refundRequired }`. Cancelling a paid CONFIRMED booking marks the successful payment `refundRequired: true`. Event-cancelled bookings release no stock (frozen).
- `GET /api/bookings/:bookingRef/tickets` — `409` unless CONFIRMED; returns `data: { bookingRef, status, event, tickets: [{ name, email, ticketCode }] }`.
- `POST /api/coupons/validate` — `data: { coupon: { code, discountType, discountValue }, subtotalAmount, discountAmount, platformFeeAmount, totalAmount, currency }`. Preview only; usage is reserved when the booking is created.
- `POST /api/payments/intents` — paid booking: `data: { paymentId, clientSecret, amount, currency }`; free booking (total 0): `data: { free: true, booking }`. Amounts are server-side booking totals in integer minor units (paise for INR).
- `POST /api/payments/webhook` — raw body + `Stripe-Signature`; returns `data: { received: true, duplicate?: true, ignored?: true }`. Duplicate event IDs return `duplicate: true`; unknown types return `ignored: true`.
- `GET /api/payments/me`, `GET /api/payments/:id` — payment history/details without internal fields.
- `POST /api/payments/:id/refund` (admin) — `data.payment`. Already refunded or refund in progress → `409`. Concurrent requests: one `200`, others `409`.

Webhook rules implemented:
- `payment_intent.succeeded` verifies `amount_received`/`amount` and `currency` against both Payment and Booking; a mismatch marks the payment FAILED and does not confirm.
- `payment_intent.payment_failed` / `canceled` / `processing` update payment status only; late failure/cancel events never downgrade a SUCCEEDED payment or CONFIRMED booking.
- `charge.refunded`, `refund.created`, `refund.updated` sync refund state; a fully refunded payment moves its CONFIRMED booking to REFUNDED only when it is the booking's `paymentId`.
- Late payment after expiry: re-reserve atomically and revive EXPIRED → CONFIRMED if possible; otherwise SUCCEEDED + `refundRequired: true`, no tickets, SYSTEM notification.

Rate limits: bookings `20 / 10 min / user`, payment intents `20 / 10 min / user`, coupon validation `60 / 10 min / user`. Error `502` is used when the payment provider cannot be reached; `409` for expired/duplicate/conflict states.

---

## Phase 7 implementation notes

Implemented endpoints (all under `/api/admin`, all guarded by `authenticate` + `authorize(ADMIN)`):
- `GET /api/admin/stats` — `data: { stats, charts, recentActivity, range, currency }`. `stats` has `totalUsers`, `totalOrganizers`, `pendingOrganizers`, `publishedEvents`, `pendingEvents`, `totalBookings`, `confirmedBookings`, `cancelledBookings`, `totalPaymentVolume`, `totalRefunds`, `netRevenue`, `completedPayments`. `charts` has `userRegistrations`, `bookings`, `revenue` (30 UTC days, zero-filled), `eventCategories`, `bookingStatuses`.
- `GET /api/admin/analytics/revenue` — `data: { groupBy, from, to, currency, buckets: [{ period, volume, refunds, revenue }], totals: { volume, refunds, revenue } }`.
- `GET /api/admin/users`, `GET /api/admin/users/:id`, `PATCH /api/admin/users/:id` — list with `data` array and `meta`; detail `data: { user, organizer, bookingCount, bookings }`; update returns `data.user` and logs `USER_ROLE_CHANGED`, `USER_SUSPENDED` or `USER_REACTIVATED`.
- `GET /api/admin/organizers`, `GET /api/admin/organizers/:id`, `POST /api/admin/organizers/:id/approve|reject|suspend|restore` — list/detail and transitions as described above; mutations return `data.organizer` and log the matching `ORGANIZER_*` action.
- `GET /api/admin/events`, `GET /api/admin/events/:id`, `POST /api/admin/events/:id/approve|reject|unpublish`, `PATCH /api/admin/events/:id/feature`, `DELETE /api/admin/events/:id` — detail returns `data: { event, stats }` with `bookingsByStatus`, `ticketsSold`, `paymentVolume`, `refunds`, `netRevenue`; mutations return `data.event` (delete returns success with no resource) and log `EVENT_*` actions.
- `GET /api/admin/bookings`, `GET /api/admin/bookings/:bookingRef` — list uses `data` array and `meta`; each item includes `user` and `payment`; detail returns `data.booking` with `user`, `organizer`, `payments` (including `refunds` and `refundInProgress`). Unknown reference returns `404`.
- `GET /api/admin/payments` — `data` array and `meta`; each payment includes `refundInProgress`, `refunds` with `createdBy`, a `booking` summary and a `user` brief.
- `GET /api/admin/activity` — `data` array and `meta`; filters `action` and `targetType`; invalid values return `400`.
- `POST /api/payments/:id/refund` — existing Phase 5 endpoint reused by the admin UI. On success the payment controller writes a `REFUND_PROCESSED` activity log entry. Stripe failures do not change the payment to `REFUNDED` and write no refund activity.

Not implemented in Phase 7:
- `GET /api/admin/analytics/sales`
- `PATCH /api/admin/reviews/:id/visibility` (reviews are not implemented)
- Event cancellation endpoint (`POST /api/events/:id/cancel`); events with active bookings cannot be unpublished.
- Partial refunds and a manual clear control for a stuck `Payment.refundInProgress` flag.

Tests: `server/tests/admin.test.js` (23 tests) covers authorization (401 guest, 403 user/organizer), stats and revenue rules, charts and recent activity, user management and last-admin protection, organizer transitions, event moderation/unpublish/delete safety, booking and payment oversight, refund reuse and Stripe failure, and activity logging. Full backend result: 16 files, 244 tests passed. Frontend admin tests: `client/src/pages/admin/Admin.test.tsx` (33 tests).
