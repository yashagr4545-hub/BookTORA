# BOOKTORA — Database Design (Phase 1)

> Target: MongoDB with Mongoose 9. No models were implemented in Phase 1. The 8 Phase 2 models are implemented in `server/src/models/`; Phase 7 added `AdminActivityLog` as the 9th model.
> All timestamps (`createdAt`, `updatedAt`) are added by Mongoose automatically and are not repeated below.

---

## 1. Conventions

- Collection names are plural, lowercase: `users`, `organizers`, `events`, `bookings`, `payments`, `reviews`, `notifications`, `coupons`, `adminactivitylogs`.
- References use `ObjectId` with `ref`.
- **Money is an integer in the smallest currency unit** (for example paise for INR, cents for USD). Field names end in `Amount` or `Price`. Default currency: `INR`.
- Dates are stored in UTC. Event start/end have a separate `timezone` string (IANA name) for display.
- Enums are uppercase snake case strings.
- Indexes listed are created from the schema definitions. Unique indexes are part of correctness, not only performance.

---

## 2. Entity relationships

```mermaid
erDiagram
    USER ||--o| ORGANIZER : "has profile"
    USER ||--o{ BOOKING : places
    USER ||--o{ REVIEW : writes
    USER ||--o{ NOTIFICATION : receives
    USER ||--o{ PAYMENT : makes
    ORGANIZER ||--o{ EVENT : owns
    ORGANIZER ||--o{ COUPON : creates
    EVENT ||--o{ BOOKING : receives
    EVENT ||--o{ REVIEW : has
    BOOKING ||--o| PAYMENT : "paid by (latest attempt)"
    BOOKING ||--o| REVIEW : "verifies"
    BOOKING }o--o| COUPON : applies
    USER ||--o{ ADMIN_ACTIVITY_LOG : "records as admin"
```

Key cardinalities:
- `User` → `Organizer` is 1 : 0..1. A user has at most one organizer profile.
- `Event` embeds `ticketTypes` (subdocuments) and `venue` (embedded object).
- `Booking` embeds `items` (ticket lines) and `attendees` (one per ticket, each with a unique ticket code).
- `Payment` is a separate collection: one booking can have several payment **attempts**, and exactly one `succeeded` payment.
- `Review` has a unique `bookingId`: only a confirmed, completed booking can be reviewed, and only once.

---

## 3. Models

### 3.1 User (`users`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `name` | String | required, trim, 2–80 chars |
| `email` | String | required, unique, lowercase, trim, valid email |
| `passwordHash` | String | required, `select: false`; bcrypt hash; never returned |
| `role` | String | enum `USER`, `ORGANIZER`, `ADMIN`; default `USER` |
| `phone` | String | optional, 7–15 digits with optional `+` |
| `avatarUrl` | String | optional, valid URL |
| `isEmailVerified` | Boolean | default `false` |
| `isActive` | Boolean | default `true`; `false` blocks login and API access |
| `refreshTokenHash` | String | `select: false`; SHA-256 of current refresh token |
| `refreshTokenExpiresAt` | Date | `select: false` |
| `passwordResetTokenHash` | String | `select: false`; SHA-256 of reset token |
| `passwordResetExpiresAt` | Date | `select: false` |
| `passwordChangedAt` | Date | set on password change; used as a secondary check for older JWTs |
| `tokenVersion` | Number | integer ≥ 0, default 0; incremented on each password change. Access JWTs carry it as `tv`; tokens with an older version are rejected immediately, including tokens issued in the same second |
| `lastLoginAt` | Date | updated on login |

**Indexes:** `{ email: 1 }` unique. (Reset token lookup uses the hash in a filtered query; optional index on `passwordResetExpiresAt` for cleanup.)

**Business rules**
- Email is the login identifier and is immutable after registration (safe default; change requires admin).
- A user cannot delete themselves in Phase 1 scope; admins deactivate accounts (`isActive: false`), which preserves booking and payment history.
- Role is never accepted from registration or profile update payloads.
- Role `ORGANIZER` is granted only together with an `APPROVED` organizer profile by admin action.
- Password policy: minimum 8 characters, at least one letter and one number (enforced by Zod).

---

### 3.2 Organizer (`organizers`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `userId` | ObjectId → User | required, unique |
| `organizationName` | String | required, trim, 2–100 chars |
| `slug` | String | required, unique, lowercase, URL-safe, generated from name |
| `bio` | String | optional, max 1000 chars |
| `logoUrl` | String | optional URL |
| `website` | String | optional, valid http(s) URL |
| `contactEmail` | String | required, valid email |
| `contactPhone` | String | required |
| `status` | String | enum `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`; default `PENDING` |
| `rejectionReason` | String | optional, max 500 chars |
| `commissionRate` | Number | 0–100 (percent), default 0; informational for Phase 1 payouts |
| `stripeAccountId` | String | optional, `select: false`; reserved for future Connect payouts |
| `approvedBy` | ObjectId → User | optional |
| `approvedAt` | Date | optional |

**Indexes:** `{ userId: 1 }` unique; `{ slug: 1 }` unique; `{ status: 1 }`.

**Business rules**
- One profile per user. Rejected users may edit and re-submit (status returns to `PENDING`); suspended profiles cannot create events or receive payouts.
- Only an `APPROVED` organizer can create, submit or manage events, view organizer sales, or create coupons.
- Public profile shows organization name, slug, bio, logo, website and published events only. Contact details are not exposed publicly except what the organizer puts in the bio.
- Approval sets `User.role = ORGANIZER`. Suspension keeps the role but blocks organizer endpoints (checked on every request). Rejection keeps role `USER`.
- Deleting organizers is not allowed; use `SUSPENDED`.

**State transitions**

```
PENDING → APPROVED | REJECTED
REJECTED → PENDING (re-submit)
APPROVED → SUSPENDED
SUSPENDED → APPROVED (admin restore)
```

---

### 3.3 Event (`events`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `organizerId` | ObjectId → Organizer | required, immutable |
| `title` | String | required, trim, 3–120 chars |
| `slug` | String | required, unique, generated from title (+ suffix if taken) |
| `description` | String | required, 20–10,000 chars |
| `category` | String | enum: `MUSIC`, `TECH`, `BUSINESS`, `SPORTS`, `ARTS`, `FOOD`, `COMEDY`, `EDUCATION`, `COMMUNITY`, `OTHER` |
| `tags` | [String] | up to 10, each lowercase, 2–24 chars |
| `coverImageUrl` | String | required, valid URL |
| `galleryImageUrls` | [String] | up to 6, valid URLs |
| `venue` | Object | embedded: `name` (required), `addressLine`, `city` (required), `state`, `country`, `latitude`, `longitude` |
| `isOnline` | Boolean | default `false` |
| `onlineUrl` | String | required when `isOnline` is true; hidden from public API before `PUBLISHED` |
| `startDate` | Date | required; must be in the future at submit time |
| `endDate` | Date | required; must be after `startDate` |
| `timezone` | String | required, IANA name, default `Asia/Kolkata` |
| `ticketTypes` | [TicketType] | required, at least 1 before submit |
| `status` | String | enum `DRAFT`, `PENDING_REVIEW`, `PUBLISHED`, `REJECTED`, `CANCELLED`, `COMPLETED`; default `DRAFT` |
| `rejectionReason` | String | optional |
| `publishedAt` | Date | set on publish |
| `cancelledAt` | Date | set on cancel |
| `cancellationReason` | String | optional |
| `isFeatured` | Boolean | admin flag for home page; default `false` |
| `ratingAverage` | Number | 0–5, denormalized from published reviews; default 0 |
| `ratingCount` | Number | default 0 |
| `totalSold` | Number | denormalized sum of `quantitySold` across tiers; default 0 (for reports) |

**Embedded TicketType**

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | tier identifier |
| `name` | String | required, 2–50 chars, unique within the event |
| `description` | String | optional, max 300 chars |
| `price` | Number | integer, min 0 (0 = free tier), max 10,000,000 |
| `currency` | String | 3-letter uppercase, default `INR`; all tiers in one event use the same currency |
| `quantityTotal` | Number | integer, min 1, max 100,000 |
| `quantitySold` | Number | integer, default 0; **never below 0 and never above `quantityTotal`** |
| `maxPerBooking` | Number | integer 1–10, default 6 |
| `salesStartAt` | Date | required; ≤ `salesEndAt` |
| `salesEndAt` | Date | required; ≤ `startDate` |
| `isActive` | Boolean | default `true` |

**Indexes**
- `{ slug: 1 }` unique
- `{ status: 1, startDate: 1 }` — public listing of published, upcoming events
- `{ organizerId: 1, status: 1, createdAt: -1 }` — organizer console
- `{ category: 1, status: 1, startDate: 1 }` — category browsing
- `{ 'venue.city': 1, status: 1, startDate: 1 }` — city browsing
- Text index `{ title: 'text', description: 'text', tags: 'text' }` — keyword search (MongoDB allows one text index per collection)
- `{ isFeatured: 1, status: 1, startDate: 1 }` — home page featured events

**Business rules**
- Status transitions:

```
DRAFT → PENDING_REVIEW (organizer submits; requires valid dates, ≥1 active tier, images)
PENDING_REVIEW → PUBLISHED (admin approves)
PENDING_REVIEW → REJECTED (admin, with reason)
REJECTED → DRAFT (organizer edits)
PUBLISHED → CANCELLED (organizer or admin; reason required; triggers booking cancellations + refunds)
PUBLISHED → COMPLETED (system/admin after endDate; enables reviews)
DRAFT | PENDING_REVIEW → CANCELLED (organizer withdraws)
```

- Published events are **not freely editable**. Organizer edits on a `PUBLISHED` event are allowed only for description, images, gallery, venue notes and tier `isActive` (stop sales). Changing title, dates, venue city, or prices requires admin re-approval: the event returns to `PENDING_REVIEW` (proposed change is saved as draft content; simpler rule for Phase 4: edits to those fields are blocked while published, organizer must contact admin). Exact UI is decided in Phase 4.
- A tier with `quantitySold > 0` cannot be deleted; it can only be deactivated.
- `quantityTotal` cannot be set below `quantitySold`.
- Events with confirmed bookings cannot be hard-deleted. Only `DRAFT` or `REJECTED` events with no bookings can be deleted; everything else is cancelled.
- `ratingAverage` and `ratingCount` are recalculated in the review service whenever a review is created, edited, deleted or hidden.
- Sales windows are enforced at booking time: `salesStartAt ≤ now ≤ salesEndAt`, `tier.isActive`, and event `PUBLISHED`.

---

### 3.4 Booking (`bookings`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `bookingRef` | String | required, unique; public identifier, e.g. `BT-7K3M9Q` (uppercase, no ambiguous characters) |
| `userId` | ObjectId → User | required |
| `eventId` | ObjectId → Event | required, immutable |
| `organizerId` | ObjectId → Organizer | required, denormalized from event for organizer queries |
| `eventSnapshot` | Object | title, slug, coverImageUrl, startDate, endDate, venue name/city, timezone at booking time (protects history from later edits) |
| `items` | [BookingItem] | required, at least 1 |
| `attendees` | [Attendee] | one per ticket, created on confirmation |
| `subtotalAmount` | Number | integer; Σ item subtotal |
| `discountAmount` | Number | integer; default 0; never > subtotal |
| `platformFeeAmount` | Number | integer; default 0 |
| `totalAmount` | Number | integer; `subtotal − discount + fee`, min 0 |
| `currency` | String | 3-letter |
| `couponId` | ObjectId → Coupon | optional |
| `couponCode` | String | optional, uppercase snapshot |
| `couponUsageHeld` | Boolean | default `false`; true while this booking holds one unit of `Coupon.usedCount`; makes release idempotent (see §3.8) |
| `status` | String | enum `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`, `EXPIRED`, `REFUNDED`; default `PENDING_PAYMENT` |
| `idempotencyKey` | String | optional, 8–64 chars (client UUID); unique per user |
| `paymentId` | ObjectId → Payment | optional; latest successful payment |
| `expiresAt` | Date | required for `PENDING_PAYMENT`; now + 10 minutes |
| `confirmedAt` | Date | set on confirmation |
| `cancelledAt` | Date | |
| `cancellationReason` | String | enum-like text: `USER_CANCELLED`, `EVENT_CANCELLED`, `HOLD_EXPIRED`, `PAYMENT_FAILED`, `ADMIN_CANCELLED` |
| `refundedAt` | Date | |

**Embedded BookingItem**

| Field | Type | Rules |
|---|---|---|
| `ticketTypeId` | ObjectId | references the Event tier `_id` |
| `name` | String | snapshot of tier name |
| `unitPrice` | Number | snapshot of tier price at hold time |
| `quantity` | Number | integer 1–`maxPerBooking` |
| `subtotal` | Number | `unitPrice × quantity` |

**Embedded Attendee** (created when the booking becomes `CONFIRMED`)

| Field | Type | Rules |
|---|---|---|
| `name` | String | optional at booking (defaults to user name), required on ticket display |
| `email` | String | optional |
| `ticketCode` | String | unique per ticket across the platform, e.g. `TKT-...`; used for check-in later |
| `checkedInAt` | Date | optional, for a future check-in feature |

**Indexes**
- `{ bookingRef: 1 }` unique
- `{ userId: 1, idempotencyKey: 1 }` unique, partial filter `{ idempotencyKey: { $type: 'string' } }` — duplicate booking prevention
- `{ userId: 1, createdAt: -1 }` — "My bookings"
- `{ eventId: 1, status: 1 }` — event sales reporting, validation of review eligibility
- `{ organizerId: 1, createdAt: -1 }` — organizer bookings
- `{ status: 1, expiresAt: 1 }` — expiry job query (partial on `PENDING_PAYMENT`)
- `{ paymentId: 1 }`
- `{ 'attendees.ticketCode': 1 }` unique, partial `{ 'attendees.ticketCode': { $exists: true } }`
- `{ createdAt: -1 }` — admin listing

**Business rules**
- Total is computed **only on the server** from DB tier prices and coupon rules.
- Every tier in `items` must belong to the event, be active, be inside its sales window, and quantity ≤ `maxPerBooking`.
- Status transitions:

```
PENDING_PAYMENT → CONFIRMED   (verified payment webhook; only if now < expiresAt; stock reserve still valid)
PENDING_PAYMENT → EXPIRED     (expiry job, or late webhook found an already expired hold)
PENDING_PAYMENT → CANCELLED   (user abandons; stock and coupon usage released)
CONFIRMED → CANCELLED         (user before event start, or event cancelled; triggers refund if paid)
CONFIRMED → REFUNDED          (admin refund completed)
```

- No transition out of `EXPIRED`, `CANCELLED` (except nothing) or `REFUNDED`.
- All transitions are conditional updates on `status` so concurrent webhook and expiry job cannot both win: `findOneAndUpdate({ _id, status: 'PENDING_PAYMENT', expiresAt: { $gt: now } }, { $set: { status: 'CONFIRMED' } })`.
- Users can cancel a `CONFIRMED` booking only before the event starts. Cancellation policy (refund percentage) is a platform setting; Phase 1 rule: full refund when cancelled at least 24 hours before start, and always full refund when the event is cancelled by the organizer/admin. Refund execution may be manual by admin in the first release.
- Changing or transferring tickets between users is not supported.
- A booking is for exactly one event. Buying tickets for two events creates two bookings.

**Duplicate booking prevention (layered)**
1. `Idempotency-Key` header plus unique index `{ userId, idempotencyKey }`. On `E11000`, the service returns the existing booking.
2. Before creating, the service checks for an existing `PENDING_PAYMENT` booking by the same user for the same event and identical items that has not expired and has no successful payment; if found, it is returned instead of creating a second hold.
3. PaymentIntent idempotency key is derived from `bookingRef`.
4. Webhook processing is idempotent via stored Stripe event IDs on `Payment`.
5. Confirmation uses a conditional status update.

---

### 3.5 Payment (`payments`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `bookingId` | ObjectId → Booking | required |
| `userId` | ObjectId → User | required |
| `organizerId` | ObjectId → Organizer | required (denormalized for organizer revenue) |
| `amount` | Number | integer, ≥ 0; must equal `booking.totalAmount` |
| `currency` | String | 3-letter |
| `provider` | String | enum `STRIPE`; default `STRIPE` |
| `providerPaymentIntentId` | String | unique when set (`pi_...`) |
| `providerChargeId` | String | optional (`ch_...`) |
| `clientSecret` | String | never stored; returned once from the intent endpoint |
| `paymentMethod` | String | optional summary such as `card: visa ****4242` from Stripe details |
| `status` | String | enum `REQUIRES_PAYMENT`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `CANCELED`, `REFUNDED`, `PARTIALLY_REFUNDED`; default `REQUIRES_PAYMENT` |
| `amountRefunded` | Number | integer, default 0 |
| `failureReason` | String | optional, from Stripe error code/message |
| `refunds` | [Refund] | embedded |
| `processedWebhookEventIds` | [String] | Stripe event IDs already applied; `select: false` |
| `paidAt` | Date | optional |
| `receiptUrl` | String | optional |

**Embedded Refund:** `providerRefundId` (String, unique per payment), `amount` (integer), `reason` (String), `status` (`PENDING`, `SUCCEEDED`, `FAILED`), `createdBy` (ObjectId → User), `createdAt`.

**Indexes**
- `{ providerPaymentIntentId: 1 }` unique, partial `{ providerPaymentIntentId: { $type: 'string' } }`
- `{ bookingId: 1, status: 1 }`
- `{ userId: 1, createdAt: -1 }`
- `{ organizerId: 1, status: 1, createdAt: -1 }` — organizer revenue
- `{ status: 1, createdAt: -1 }` — admin payments list
- `{ 'refunds.providerRefundId': 1 }` partial unique when present

**Business rules**
- One booking may have multiple Payment documents (failed attempt, then a new attempt), but **at most one** can reach `SUCCEEDED`. Confirmation is guarded by the booking's conditional status change; if two succeed for one booking (should not happen), the extra one is marked for refund.
- `amount` is copied from the booking; webhook checks `amount_received` and currency match before confirming.
- PaymentIntent creation and webhook handling are idempotent.
- Refund: admin only, full amount in the first release. `amountRefunded` cannot exceed `amount`. When `amountRefunded === amount`, status = `REFUNDED`. Refund triggers booking status change and notification.
- Webhook event IDs are recorded once; duplicate deliveries return `200` and change nothing.
- Raw card data never reaches the server. Only Stripe IDs and safe summaries are stored.

---

### 3.6 Review (`reviews`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `eventId` | ObjectId → Event | required |
| `organizerId` | ObjectId → Organizer | required, denormalized |
| `userId` | ObjectId → User | required |
| `bookingId` | ObjectId → Booking | required, unique |
| `rating` | Number | integer 1–5 |
| `title` | String | optional, 3–100 chars |
| `comment` | String | required, 5–2000 chars |
| `status` | String | enum `PUBLISHED`, `HIDDEN`; default `PUBLISHED` |
| `organizerReply` | Object | optional: `text` (5–1000 chars), `repliedAt` |
| `isEdited` | Boolean | default `false` |

**Indexes**
- `{ bookingId: 1 }` unique — one review per confirmed booking
- `{ eventId: 1, status: 1, createdAt: -1 }` — event reviews list
- `{ userId: 1, createdAt: -1 }` — user reviews
- `{ organizerId: 1, status: 1 }` — organizer reviews, hidden-review filters

**Business rules**
- Eligibility: the user must own a `CONFIRMED` booking for the event, the event must be `COMPLETED`, and no review may already exist for that booking.
- Only the review author can edit rating/title/comment (within 30 days of the event end; after that, read-only). Editing recalculates the event's rating.
- Organizer can post one reply to reviews on their own events, and can edit the reply.
- Hidden reviews (admin moderation) are excluded from public lists and from `ratingAverage` / `ratingCount`.
- Deleting a review removes it and recalculates the event rating.

---

### 3.7 Notification (`notifications`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `userId` | ObjectId → User | required (recipient) |
| `type` | String | enum `BOOKING_CONFIRMED`, `BOOKING_CANCELLED`, `BOOKING_EXPIRED`, `PAYMENT_SUCCEEDED`, `PAYMENT_FAILED`, `REFUND_PROCESSED`, `EVENT_CANCELLED`, `EVENT_REMINDER`, `EVENT_COMPLETED`, `ORGANIZER_APPROVED`, `ORGANIZER_REJECTED`, `ORGANIZER_SUSPENDED`, `EVENT_APPROVED`, `EVENT_REJECTED`, `REVIEW_REPLY`, `SYSTEM` |
| `title` | String | required, max 120 chars |
| `message` | String | required, max 500 chars |
| `link` | String | optional frontend path, e.g. `/account/bookings/BT-7K3M9Q` |
| `metadata` | Object | optional safe identifiers (`bookingRef`, `eventId`, ...) |
| `isRead` | Boolean | default `false` |
| `readAt` | Date | optional |

**Indexes**
- `{ userId: 1, isRead: 1, createdAt: -1 }` — bell list and unread count
- `{ userId: 1, createdAt: -1 }`
- Optional TTL index on `createdAt` (90 days) to be decided after launch; not enabled initially.

**Business rules**
- Notifications are created by the `notification.service` from domain events (booking confirmed/cancelled/expired, payment results, refunds, organizer approval/rejection, event approval/rejection/cancellation, review replies).
- A user can read and mark only their own notifications.
- Phase 1 scope: **in-app notifications only**. Email/SMS are not sent until a provider is chosen and integrated (see risks).
- Creation must never break the main operation: a notification failure is logged and does not roll back a booking or payment.

---

### 3.8 Coupon (`coupons`)

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `code` | String | required, unique, uppercase, trim, 3–24 chars (`A–Z`, `0–9`, `-`) |
| `description` | String | optional, max 200 chars |
| `ownerType` | String | enum `PLATFORM`, `ORGANIZER`; default `PLATFORM` |
| `organizerId` | ObjectId → Organizer | required when `ownerType = ORGANIZER`; null otherwise |
| `createdBy` | ObjectId → User | required (organizer or admin) |
| `discountType` | String | enum `PERCENT`, `FIXED` |
| `discountValue` | Number | integer; `PERCENT`: 1–90; `FIXED`: 1–10,000,000 (minor units) |
| `maxDiscountAmount` | Number | optional integer, required for `PERCENT`; cap per booking |
| `minOrderAmount` | Number | integer ≥ 0, default 0 (subtotal before discount) |
| `scope` | String | enum `ALL_EVENTS`, `SELECTED_EVENTS`; platform coupons are `ALL_EVENTS` |
| `applicableEventIds` | [ObjectId → Event] | required when `scope = SELECTED_EVENTS`; each must belong to organizer |
| `applicableCategories` | [String] | optional extra filter, from event category enum |
| `maxTotalUses` | Number | integer ≥ 1 or null for unlimited |
| `maxUsesPerUser` | Number | integer ≥ 1, default 1 |
| `usedCount` | Number | integer ≥ 0, default 0 |
| `validFrom` | Date | required |
| `validUntil` | Date | required, after `validFrom` |
| `isActive` | Boolean | default `true` |

**Indexes**
- `{ code: 1 }` unique
- `{ organizerId: 1, isActive: 1 }`
- `{ isActive: 1, validFrom: 1, validUntil: 1 }` — validity checks and admin list filters

**Business rules**
- Coupon validity at booking time: active, `validFrom ≤ now ≤ validUntil`, not expired by the time the event starts, subtotal ≥ `minOrderAmount`, event in scope, total and per-user limits not exceeded.
- **One coupon per booking.** Coupons do not stack with each other.
- Discount is computed only on the server: `PERCENT` = `min(floor(subtotal × value / 100), maxDiscountAmount)`; `FIXED` = `min(value, subtotal)`. Discount never makes total negative.
- Usage accounting is race-safe:
  - Hold creation conditionally increments `usedCount` only if `usedCount < maxTotalUses` (or no cap) in one atomic update.
  - Per-user limit is checked by counting the user's bookings with the same coupon in status `PENDING_PAYMENT` (not expired) or `CONFIRMED` (limit counts consumed bookings, not attempts).
  - Expired or cancelled unpaid bookings release usage (`$inc: -1`, guarded so it never goes below 0; store a `couponUsageHeld` flag on the booking to make release idempotent).
- Codes are compared uppercase. Deactivated coupons are never deleted if referenced by bookings; organizers/admins deactivate instead (`isActive: false`).
- Organizers can create coupons only for their own events and cannot create `PLATFORM` coupons.

### 3.9 AdminActivityLog (`adminactivitylogs`) — added in Phase 7

| Field | Type | Validation / rules |
|---|---|---|
| `_id` | ObjectId | |
| `adminId` | ObjectId | required, `ref: User`; the acting administrator |
| `action` | String | required, enum of the admin activity actions (see below) |
| `targetType` | String | required, enum `USER`, `ORGANIZER`, `EVENT`, `BOOKING`, `PAYMENT` |
| `targetId` | String | required, trim; string form of the target id or reference |
| `metadata` | Mixed | optional, non-sensitive details only (for example title, booking reference, amount, reason) |

**Indexes:** `{ createdAt: -1 }`; `{ adminId: 1, createdAt: -1 }`; `{ targetType: 1, targetId: 1 }`.

**Actions:** `ORGANIZER_APPROVED`, `ORGANIZER_REJECTED`, `ORGANIZER_SUSPENDED`, `ORGANIZER_RESTORED`, `EVENT_APPROVED`, `EVENT_REJECTED`, `EVENT_UNPUBLISHED`, `EVENT_FEATURED`, `EVENT_UNFEATURED`, `EVENT_DELETED`, `USER_ROLE_CHANGED`, `USER_SUSPENDED`, `USER_REACTIVATED`, `REFUND_PROCESSED`.

**Business rules**
- Append-only audit log written by `services/activity.service.js` after a successful admin action. Logging failure never breaks the action itself.
- Never stores passwords, password hashes, tokens, payment secrets or card details.
- Listing joins the acting admin and exposes only `{ _id, name, email }`.

---

## 4. Cross-model rules

### 4.1 Pricing (server-side only)

```
subtotal      = Σ (tier.price × qty)
discount      = coupon rule applied to subtotal (0 if no coupon)
platformFee   = configured (default 0 in Phase 1; field reserved)
total         = max(0, subtotal − discount + platformFee)
```

`BookingItem.unitPrice`, `Event` tier prices and `Coupon` rules at hold time are snapshots. Later organizer edits never change an existing booking's price.

### 4.2 Inventory consistency

- `ticketTypes.quantitySold` is the only stock counter. Confirmed tickets = `quantitySold − (tickets held by non-expired PENDING_PAYMENT bookings)` conceptually; the counter itself already includes holds. Releasing a hold decrements it.
- Reservations use atomic conditional updates (no read-modify-write).
- Confirmation does **not** increment stock again; the hold already did.
- Cancellation of a `CONFIRMED` booking and expiry/failed payment of a hold both release stock (`$inc: -qty`) exactly once, guarded by a booking status conditional update. If the event start date has passed, stock is not released (sales are over).
- Reconciliation: admin dashboard can compare `Σ confirmed tickets` with `quantitySold` to detect drift.

### 4.3 Transactions

- Preferred production MongoDB setup is a replica set (Atlas provides this), which allows multi-document transactions for hold creation, confirmation, cancellation and refund.
- The schema and service rules above are designed to be correct with atomic single-document operations plus compensation, so local standalone MongoDB works in development.
- Phase 5 may start with the non-transactional path and add transactions when a replica set is available; this choice is recorded in the code and tests.

### 4.4 Time and deletion

- All date comparisons use server time (UTC).
- Hard deletes are limited to: draft/rejected events without bookings, unreferenced coupons, own reviews (recalculated), coupons (if unused), and notifications (user can delete own). Everything financial is immutable history and is cancelled/refunded instead.

---

## 5. Seed data plan (for development only)

Development seed script (Phase 2+, never runs in production):
- 1 admin user, 2 approved organizers, 1 pending organizer, 2 normal users.
- 12–16 published events across categories/cities (some free, some paid), 2 pending-review events.
- 3 coupons (one platform, two organizer).
- A few confirmed/pending bookings and payments created through service functions where possible so invariants hold.
- Seed passwords come from environment variables, not hard-coded in source.

---

## Phase 5 schema notes

Booking:
- `attendees` are stored when the hold is created (one per ticket; name defaults to the user name, email optional). `ticketCode` is absent until the booking becomes CONFIRMED. The owner-facing detail endpoint exposes attendees only when CONFIRMED.
- Structure changes only through conditional updates on `status` (and `expiresAt` for expiry), which is the single-winner guard for stock release and ticket generation.

Payment:
- `providerPaymentIntentId` has a unique partial index (`$type: 'string'`).
- `idempotencyKey` (String, optional) holds the Stripe intent idempotency key `payment-intent-<bookingRef>-<attemptNumber>` and has a unique partial index. It prevents concurrent requests from storing two payment attempts for the same booking.
- `refundRequired` (Boolean, default `false`): true when money was captured but the booking cannot be confirmed (late payment after expiry with no stock, payment on a cancelled/expired booking, duplicate payment on an already-confirmed booking, or a paid cancellation). Surfaced on booking/payment responses; cleared when fully refunded.
- `refundInProgress` (Boolean, default `false`): short-lived atomic claim set before calling Stripe from the admin refund endpoint. Concurrent refund requests fail with `409`. Reset after success or Stripe error; if the process crashes mid-call, an operator must clear it.
- `processedWebhookEventIds` (not selected by default): Stripe event IDs already processed; claimed atomically with `$addToSet` guarded by `$ne` for idempotency.
- `refunds[].providerRefundId` has a unique partial index.
- Stored card data is limited to a display label such as `card: visa ****4242`; full card numbers and CVC are never stored.

---

## Phase 7 schema notes

- New model: `AdminActivityLog` (`adminactivitylogs`). It is the only schema addition in Phase 7; all other admin queries reuse existing collections and indexes.
- `AdminActivityLog.targetId` is a string so it can hold ObjectId strings (user, organizer, event, payment ids) and booking references.
- `Refund` entries inside `Payment.refunds` already have `createdBy`; the admin refund endpoint fills it with the acting admin id and logs `REFUND_PROCESSED` separately.
- Indexes for admin lists rely on existing fields: `Booking.bookingRef`, `User.email`, `Payment.status`, `Organizer.status`, `Event.status`/`category`/`organizerId`, and the new activity-log indexes above.
