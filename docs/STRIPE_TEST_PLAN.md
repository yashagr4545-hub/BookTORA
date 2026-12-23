# BOOKTORA — Stripe Test Mode Plan

Last updated: 2026-12-23

## Current status

No Stripe test credentials were available in this workspace. Nothing in this plan was run against Stripe yet. The code and configuration are ready for test mode. Live payments stay disabled.

Without `STRIPE_SECRET_KEY`, the server returns `502` from `POST /api/payments/intents` and from `POST /api/payments/:id/refund`. It never fakes a successful payment or refund.

## 1. Get Stripe TEST mode keys

Never use live keys. The server has no live mode switch; use only `sk_test_`, `pk_test_` and `whsec_` values.

1. Sign in to the Stripe Dashboard and switch to **Test mode**.
2. Open **Developers → API keys**.
3. Copy the **Secret key** (`sk_test_...`). Put it in `server/.env` as `STRIPE_SECRET_KEY`.
4. Copy the **Publishable key** (`pk_test_...`). Put it in `client/.env` as `VITE_STRIPE_PUBLISHABLE_KEY`.

## 2. Local webhook forwarding

The webhook route is `POST /api/payments/webhook`. It uses the raw request body and verifies the `Stripe-Signature` header. It must run on the server (port 5000).

Option A: Stripe CLI (recommended for local tests).

```bash
stripe login
stripe listen --forward-to http://127.0.0.1:5000/api/payments/webhook
```

Copy the printed `whsec_...` value into `server/.env` as `STRIPE_WEBHOOK_SECRET`.

Option B: Dashboard webhook endpoint.

1. **Developers → Webhooks → Add endpoint**.
2. Endpoint URL: `https://<public-api-url>/api/payments/webhook`.
3. Subscribe to: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `payment_intent.processing`, `charge.refunded`, `refund.created`, `refund.updated`.
4. Copy the signing secret into `server/.env` as `STRIPE_WEBHOOK_SECRET`.

## 3. Local `.env` values

`server/.env`:

```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
DEFAULT_CURRENCY=INR
```

`client/.env`:

```
VITE_API_URL=http://localhost:5000/api
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...
```

Restart the backend and the Vite dev server after changing these values. `client/.env` values are inlined at build time for production builds.

## 4. Manual checks (test mode only)

Use test cards from Stripe: `4242 4242 4242 4242` (success), `4000 0000 0000 0002` (decline), any future expiry, any CVC and any postal code.

### PaymentIntent and amount

- [ ] Reserve a paid ticket. `POST /api/bookings` returns a hold with `totalAmount` in paise (for example ₹900.00 = `90000`).
- [ ] `POST /api/payments/intents` returns `200` with `paymentId`, `clientSecret`, `amount` and `currency: "INR"`.
- [ ] In the Stripe Dashboard (Test mode), the PaymentIntent amount equals `booking.totalAmount` and currency is `inr`.
- [ ] Calling `POST /api/payments/intents` again for the same booking returns the same PaymentIntent (no duplicate).

### Checkout and payment

- [ ] The checkout page shows Stripe Elements (card form) and a `Pay ₹...` button.
- [ ] Pay with `4242 4242 4242 4242`. Stripe returns success in the browser.
- [ ] The booking is still pending until the webhook arrives. The page polls `GET /api/bookings/:ref` and shows Confirmed only after the server status is `CONFIRMED`.
- [ ] The Stripe CLI (or Dashboard webhook delivery) shows `200` for `payment_intent.succeeded`.
- [ ] Payment status becomes `SUCCEEDED`, `paidAt` is set, and ticket codes appear only now (My Bookings → booking details).
- [ ] Event tier `quantitySold` increased by the booked quantity.

### Failed payment

- [ ] Start a new booking and pay with `4000 0000 0000 0002`.
- [ ] The checkout shows the Stripe error and does not confirm.
- [ ] `payment_intent.payment_failed` webhook is delivered with `200`.
- [ ] Payment status becomes `FAILED`; the booking stays pending until it expires or is cancelled; no ticket codes exist.
- [ ] Retrying payment before the hold ends creates a new PaymentIntent attempt.

### Webhook signature and duplicates

- [ ] `POST /api/payments/webhook` with no `Stripe-Signature` returns `400`.
- [ ] A request with a bad signature returns `400`.
- [ ] Resend the same `payment_intent.succeeded` event from the Stripe CLI or Dashboard. The response is `200` with `duplicate: true`; no second confirmation, ticket or notification is created.
- [ ] An out-of-order failure event after a confirmed payment does not change the payment or booking.

### Inventory

- [ ] Before paying: tier `quantitySold` includes the held quantity; on hold expiry or cancel it returns to the previous value.
- [ ] After a confirmed payment: the sold count stays increased.
- [ ] Two users cannot buy more than the remaining stock.

### Full refund

- [ ] Sign in as an admin, open Admin → Bookings → the confirmed booking, click **Refund remaining**, enter a reason and confirm.
- [ ] `POST /api/payments/:id/refund` returns `200`; the Payment has one refund with a Stripe refund ID and status `SUCCEEDED`; `amountRefunded` equals the payment amount; payment status is `REFUNDED`; the booking status is `REFUNDED`.
- [ ] A second refund request returns `409` and creates no second Stripe refund.
- [ ] Refund webhooks (`charge.refunded`, `refund.created`, `refund.updated`) are delivered with `200` and keep one refund entry (no duplicate).
- [ ] The user gets a `REFUND_PROCESSED` notification.

### Refund recovery

- [ ] Simulate a failed Stripe call (for example a wrong `STRIPE_SECRET_KEY`). The refund returns `502`, the claim is released, the payment stays `SUCCEEDED`, and no refund is stored.
- [ ] Fix the key and retry. Stripe returns the original refund or creates exactly one refund; the payment ends with one refund entry.
- [ ] Optional: set `refundInProgress: true` and an old `refundStartedAt` (more than 10 minutes ago) on a paid test payment in MongoDB, then retry the refund. The server reuses `refundClaimId` and `stripeService.listRefunds` to avoid a second refund.

## 5. Automated tests that run without keys

These already pass with mocked Stripe calls and real Stripe test signing for webhooks:

- `server/tests/payment.test.js`: PaymentIntent creation, reuse, amount/currency checks, webhook signature verification, duplicate events, late payments, inventory, refunds, refund claim and recovery logic, refund webhooks.
- `server/tests/booking.test.js`: server totals in paise, holds, expiry, cancel and inventory release.
- `server/tests/admin.test.js`: admin refund endpoint with mocked Stripe and activity logging.

Run from `server/`: `npm test`.

## 6. What stays disabled

- Live Stripe payments. Do not add `sk_live_` or `pk_live_` keys.
- No real card data.
