# Phase 15 — Razorpay online and cash payments

## 1. Implemented features

The existing Express/Mongoose backend, cookie authentication, booking workflow, UI styling, notifications, Socket.IO connection and admin console remain in use. No Lovable Cloud or second booking system was added.

- Real-account booking payment selection: online or cash. Unconfigured online payments are unavailable; cash does not require Razorpay.
- Server-priced INR orders, official Razorpay SDK signature verification plus payment fetch and amount/currency/order checks.
- Signed raw-body webhook processing, persisted event deduplication, captured-payment safeguards, and refund events. Order-only `order.paid` events fetch the captured payment instead of trusting the order state alone.
- Online capture never allocates seats or automatically bypasses driver approval. The existing acceptance transaction remains the only allocation path.
- Cash remains pending through booking/approval. Only the assigned driver can explicitly confirm collection after the booking has been marked completed; driver and timestamp are stored. Duplicate collection is rejected.
- Passenger payment-history tab, driver passenger-payments section, status filters, transaction details and downloadable text receipts. Cash receipts describe driver-confirmed collection, not a Razorpay transaction.
- Admin payment management with summary totals, participant/booking search, method/status/date filters, pagination, transaction inspection and eligible full refunds requiring a reason.
- Recipient-scoped payment notifications and Socket.IO refresh events, with transactional notification deduplication and audit-logged sensitive admin access/refunds.
- Demo bookings do not create financial records, claim verification, or simulate payment success.

## 2. Files created or modified

### Backend

New files:
- `server/src/models/Payment.js`, `PaymentEvent.js`
- `server/src/services/paymentProvider.js`, `payments.js`
- `server/src/routes/payments.routes.js`
- `server/scripts/create-payment-indexes.js`
- `server/test/payments.test.js`

Updated files:
- `server/src/app.js`
- `server/src/models/Booking.js`, `Notification.js`, `AuditLog.js`
- `server/src/routes/bookings.routes.js`, `rides.routes.js`
- `server/src/services/realtime.js`
- `server/package.json`, `package-lock.json`, `.env.example`

### Website

New files:
- `src/services/paymentService.ts`
- `src/components/payments/PaymentControls.tsx`, `PaymentHistory.tsx`
- `src/routes/admin.payments.tsx`
- `src/test/payments.test.tsx`

Updated files:
- `src/routes/ride.$rideId.tsx`, `dashboard.tsx`, `driver.tsx`
- `src/components/admin/AdminShell.tsx`, `src/components/layout/NotificationBell.tsx`
- `src/services/bookingService.ts`, `notificationService.ts`
- `src/types/index.ts`
- Generated `src/routeTree.gen.ts` (router-generated payment route entry)
- `AGENTS.md`, `roadmap.md` and this report

## 3. API endpoints

All ordinary payment endpoints use the existing session authentication and mutation-origin protections. Driver/admin rights are checked on the backend.

| Method | Endpoint | Access / purpose |
|---|---|---|
| GET | `/api/payments/config` | Authenticated; availability, mode and public checkout key ID only |
| GET | `/api/payments/my` | Own passenger or assigned-driver records; newest 500 |
| GET | `/api/payments/:id` | Related passenger/driver only |
| POST | `/api/payments/booking/:id/order` | Passenger owner; validated eligible booking, server total |
| POST | `/api/payments/booking/:id/verify` | Passenger owner; SDK signature verification and provider read |
| POST | `/api/payments/:id/cash-collected` | Assigned driver, completed booking, `confirmed: true` |
| POST | `/api/payments/webhook` | Raw-body Razorpay signature authentication, not browser session auth |
| GET | `/api/admin/payments` | Backend-checked admin; audit-logged list/search/filter |
| POST | `/api/admin/payments/:id/refund` | Backend-checked admin; eligible full refund with reason |

Existing booking creation accepts an optional `paymentMethod`. Existing accept/reject/cancel and driver completion endpoints are retained. Older records without payment methods remain compatible; no mass conversion was performed.

## 4. Database changes

`Payment` is separate from booking lifecycle state. It stores booking/passenger/driver references, method, status, integer-paise amount, INR currency, provider IDs, timestamps, cash confirmer, expiry/order claim, refund information and failure reason. No card numbers, CVVs or UPI PINs are stored.

Unique indexes protect booking, provider order and provider payment IDs. Additional history/status indexes support retrieval. `PaymentEvent` stores unique delivery ID/type/outcome for idempotency. `Booking` gains optional payment method and compatible payment-status values. Notifications/audit models gain payment event types.

Automatic index creation stays disabled. Missing required payment uniqueness indexes fail closed with a setup error. The new script uses **createIndexes(), never syncIndexes()**; it does not drop unrelated indexes.

## 5. State transitions and consistency

| Path | Transition / rule |
|---|---|
| Online request | `pending` payment; booking remains pending driver approval |
| Create order | `processing`; store a durable creation claim before provider I/O |
| Verified captured payment | `paid` if still eligible; booking remains pending until driver accepts |
| Failed attempt | `failed`; can retry the same persisted unpaid order while eligible |
| Late/expired/ineligible capture | `refund_pending`; never confirms booking or consumes seats |
| Cancel/reject paid booking | `refund_pending`; existing booking lifecycle/seat logic remains authoritative |
| Cash request and driver acceptance | `cash_pending`; never marked paid automatically |
| Driver confirms after completion | `cash_collected` with timestamp and driver ID |
| Admin full refund request | `refund_pending`, provider refund status pending |
| Provider confirms refund processing | `refunded`; original payment IDs retained |

MongoDB transactions lock the related booking, ride and payment rows to serialize financial/lifecycle changes. Provider I/O stays outside retried transactions. Captured/refunded terminal outcomes are not overwritten by older failed events. Paid records never revert to failed.

Online payment eligibility expires 15 minutes after the payment record is created. Expiry does not independently release seats: pending requests have not allocated seats. Ambiguous order creation or refund responses are blocked from automatic retries; account-side reconciliation is required, rather than risking another charge/refund.

## 6. Environment configuration

Only variable **names** were added to `server/.env.example`; actual `.env` secrets were not overwritten.

```dotenv
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
RAZORPAY_MODE=test
```

The SDK runs on the user's own Express server, as requested in the brief. Configure those server-only values securely on that host (or the ignored `server/.env` for local development). Do not put secrets in `VITE_` variables, source files, screenshots or chat. Only the public checkout key ID is returned to the browser. Existing `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, cookie/HTTPS configuration and frontend `VITE_API_BASE_URL` must already point to the same application. Use `VITE_USE_MOCK=false` for real-account payment flows.

Test keys enable test payments. Live keys do not enable transactions unless `RAZORPAY_MODE=live` is explicitly set. Never turn live mode on for automated tests.

## 7. Razorpay account and webhook setup

1. Create/sign in to your Razorpay account and select **Test Mode**.
2. In **Accounts & Settings → API Keys**, generate test credentials. Store them only in the Express server's environment. Keep the secret private.
3. Deploy your Express API over HTTPS. Your webhook is **`https://YOUR_ACTUAL_API_HOST/api/payments/webhook`**. Replace the host with your own backend host, not the Lovable frontend preview host. No real public API hostname was supplied, so an exact deployed URL cannot be confirmed here.
4. Open **Accounts & Settings → Webhooks → Add New Webhook**. Enter that API URL. Choose a strong webhook secret and configure the same value as `RAZORPAY_WEBHOOK_SECRET` on the server. This direct-SDK implementation verifies that secret; do not leave it blank.
5. Enable `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, and `refund.failed`.
6. Preserve the raw request body at this path; do not put a proxy/body transformer in front of signature validation. Exempt it from interactive website login, but retain the signature check.
7. Configure automatic capture in Razorpay for this implementation. Authorized-but-uncaptured payments are not considered paid. If using manual capture, perform and verify capture in Razorpay; no automatic manual-capture operation is implemented here.
8. Test and live modes require separate credentials/webhook configuration. Do not assume test webhook setup also covers live mode.

To test against the real Razorpay test account: use its documented test instruments, perform successful and failed Checkout attempts, close Checkout, retry the existing order, delay the frontend callback, replay webhook deliveries, and verify the payment history and driver-approval seat counts. Test cash request → driver acceptance → actual trip completion → explicit collection → passenger notification/receipt. Test cancellation/refund on the test account and wait for the provider-confirmed refund state.

For live mode, complete Razorpay's account/KYC and business onboarding, verify ride-sharing/payment-collection eligibility and enabled methods with Razorpay, confirm HTTPS/cookie/CORS settings and operational refund/reconciliation procedures, then explicitly set live credentials and `RAZORPAY_MODE=live`. No live mode was activated here.

## 8. Tests and verification actually performed

- **Backend: 187 passed, 0 failed, 0 skipped** across the complete server suite. This includes 19 payment tests with mocked provider calls and a temporary MongoDB replica set.
- **Frontend: 120 passed, 0 failed; 17 test files passed**, including 12 payment tests.
- Payment tests cover server fare (₹440 → 44000 paise), ownership/auth, invalid IDs, expiry/cancellation, SDK signatures, amount/currency/order mismatch, uncaptured rejection, driver-approval gating and exactly-once seats, concurrent verification/cancellation, webhook signatures/deduplication/order-only events, stale failure protection, late capture refunds, cash completion/ownership/duplicates, admin authorization/full refunds and private history.
- Complete suites retain existing authentication, verification, rides/bookings, chat, ratings, tracking and SOS regression coverage. No existing test was removed or weakened.
- Signed-in browser flow on a temporary database: cash request → driver approval → completion → explicit collection → passenger receipt download; controlled Checkout callback → real local signature/provider-response validation → paid record → driver approval; admin transaction filter. No actual Razorpay network transaction was involved.
- Screenshots revealed duplicated admin navigation; the new leaf page was corrected to reuse the existing parent shell. Fresh signed-in desktop/390px browser checks confirmed one shell, working cash filter and no horizontal overflow, with zero page errors.
- The latest preview compiler reports **build OK**. A separate manual TypeScript command/production build was not run because this environment delegates compilation/build validation to its managed harness; no claim of a separate command is made.
- After sandbox reset, an initial backend invocation failed because server dependencies were absent. They were restored; the final full backend run passed all 187 tests. Earlier missing-library issues were test-environment issues, not hidden passing runs.
- Source changes use environment lookups and synthetic local test fixtures, not actual provider credentials. No `.env` file was intentionally added/edited or committed.

**Not verified:** the user's Atlas database, real Razorpay test transactions, live transactions, deployed webhook delivery or real-device UPI return behavior.

## 9. Known limitations

- Collection/tracking only: no escrow, commissions, split settlements or automatic driver payouts. Online funds are collected through the configured Razorpay merchant account. Driver earnings summaries are not proof of a bank payout.
- Cash records represent driver-confirmed direct cash collection, not electronically verified receipt of money.
- Admin refunds are full refunds only. Partial-refund status is compatible with the schema/UI but no partial-refund operation is implemented.
- Ambiguous provider responses fail closed. There is no automated reconciliation worker or one-click retry for an ambiguous refund/order claim; an operator must inspect Razorpay and the associated record before correcting it. Do not clear claims/statuses blindly or issue another refund.
- If seats become unavailable before driver approval, captured money can require a refund; payment does not reserve an extra seat. The driver cannot accept an ineligible request.
- Unpaid expired requests are blocked, not automatically deleted. History retains the record. A production expiry/reconciliation worker is not part of this phase.
- Receipts are downloadable `.txt`, not tax invoices or PDFs. Passenger/driver history is capped at 500 newest records; admin lists are paginated.
- Maps and real provider routing were not part of this phase's payment tests. Existing sample labels remain unchanged.

## 10. Exact pending deployment steps

1. Install backend dependencies using the existing lockfile: `npm ci` from `server/`.
2. Confirm the existing Atlas URI targets the intended database and your account has additive index permissions; use your normal backup/change-control process. Do not use temporary test data on Atlas.
3. From `server/`, run `npm run db:indexes:payments` once against that configured database. Re-running creates declared indexes additively; conflicts return a non-zero exit code and need review, not index drops. Existing notification/booking and other feature indexes must also be installed through their established setup procedures.
4. Configure server test credentials/webhook secret and `RAZORPAY_MODE=test` securely. Restart/deploy the Express server so it reads them.
5. Point the frontend to this API in real mode and configure production cookie, HTTPS and allowed frontend origin settings.
6. Add the test-mode webhook at your actual deployed API URL; perform the real Razorpay test-account and cash journeys listed above and verify Atlas read-back.
7. Establish provider reconciliation/refund handling and obtain Razorpay onboarding approval before opting into live mode. None of these account/deployment actions were performed on your behalf.