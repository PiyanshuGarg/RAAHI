# RAAHI — Admin and driver verification phases 3–10

## Delivery

Implemented all remaining phases together without replacing the passenger site, admin shell, driver workspace, existing MongoDB configuration, ride management, route calculation, booking approval or notifications. Google login and mobile OTP remain postponed. Real API mode remains the default (`VITE_USE_MOCK=false`); verification has no demo approval fallback.

### What is implemented

- Separate driver verification records with `not_submitted`, `pending`, `approved`, `rejected` states and immutable previous submission/review history.
- `/driver/verification`: private licence and RC uploads, vehicle details, secure previews, submission, status, rejection reason and corrected resubmission.
- Admin verification queue: pending/approved/rejected filtering, driver search, pagination, profile and vehicle details, revision history, private previews, approve/reject with mandatory rejection reason.
- Real driver notifications on submission, resubmission, approval and rejection.
- Backend enforcement: only a driver with an approved MongoDB verification record can create a new ride, including direct HTTP requests. Existing rides and bookings are not cancelled or altered by this gate.
- Persistent append-only audit events for admin creation/promotion/login, submission/resubmission, document viewing and review decisions; functional searchable/paginated Audit Logs page.
- Development-only admin/driver setup and synthetic PDFs; no automatic verification approval or production bypass.

## Private GridFS storage and security

Uses the **existing `MONGODB_URI` database**, not a second database or service. Bucket: `driverDocuments`; collections: `driverDocuments.files` and `driverDocuments.chunks`.

- Maximum **5 MiB per file**; PDF, JPEG or PNG identified from actual bytes, not filename alone.
- Images are decoded and re-encoded to strip metadata; input pixel limits apply. PDFs are parsed, limited to 20 pages, and checked for active actions/embedded content with bounded traversal. Damaged, encrypted, active-content and overly complex documents are rejected.
- Drafts are owner-bound. Submission transaction binds newly uploaded licence and RC files to a revision; other users' files and previously bound files cannot be reused. Pending/approved applications cannot replace documents. Only rejected applications may resubmit.
- Admins can only inspect submitted documents, not abandoned drafts. Ordinary users can only read their own documents. No public permanent document URLs or delete/replace APIs are exposed.
- A signed access grant expires after **60 seconds** and also requires a fresh authenticated session, matching subject/document, issuer, audience and purpose. A document grant cannot be used as a login token. Responses use no-store, no-referrer, nosniff and sandbox headers. Browser object URLs are revoked when previews close.
- Submission and review status, notifications and audit writes are transactional. Review must identify the latest revision; concurrent decisions commit once. Missing required unique verification index fails closed with 503.
- Documents and verification references are excluded from public ride responses. User vehicle information is preserved, with application vehicle details stored separately.

There is no automatic draft cleanup job, document retention policy or antivirus service in this implementation. Abandoned drafts remain private and consume storage; consider an explicitly reviewed retention process before large-scale use. Validation is not a claim that identity documents are authentic: administrators must review them manually.

## Required configuration

Keep private values in ignored `server/.env`, never source files or frontend variables.

| Setting | Purpose |
|---|---|
| `MONGODB_URI` | Existing Atlas connection including the intended database name; transactions required |
| `JWT_SECRET` | Strong random signing secret; generate securely, never commit it |
| `CLIENT_ORIGIN` | Exact allowed frontend origin(s), comma-separated, for cookie-authenticated requests/CORS |
| `PORT` | API port, normally 4000 locally |
| `NODE_ENV` | `development` for isolated testing; `production` for deployment with HTTPS/secure cookies |
| `JWT_EXPIRES_IN` | Existing optional session lifetime, default `7d` |
| `VITE_API_BASE_URL` | Full API base including `/api`, no trailing slash; locally `http://localhost:4000/api` |
| `VITE_USE_MOCK` | Keep `false` for real integration |
| `VITE_MAPTILER_API_KEY` | Existing public map/geocoding key; needed for the normal Offer Ride place selection |
| `VITE_ORS_API_KEY` | Existing HeiGIT driving-route key; needed for a new ride's road route |

Existing optional map-style/self-hosted matching and provider/email settings are unchanged. No new GridFS credential, storage-provider account, Google setup or OTP configuration is required.

## Safe one-time Atlas setup

1. Take/confirm an Atlas backup and verify that `server/.env` targets the intended existing database. Check Atlas network access and the account's database/index permissions. Do not paste the URI into logs or chat.
2. Install the updated server dependencies with Node.js 22 LTS or newer (`file-type@22` requires a modern Node runtime).
3. Run from `server/`:

```bash
npm ci
npm run db:indexes:verification
```

This creates Notification, DriverVerification and AuditLog indexes using **`createIndexes()`**, then adds GridFS's filename/upload-date index and unique chunks `(files_id, n)` index. It never runs `syncIndexes()`, drops unrelated indexes, deletes records or resets the database. The separate `npm run db:indexes:notifications` command remains available but is redundant after successful verification setup.

If creation fails, the command exits non-zero. Previously created indexes may remain; fix connectivity/permissions or investigate duplicate data safely before rerunning. Do not blindly delete data. The application deliberately refuses submission/new publishing if the unique verification index is absent. No migration changes existing User, Ride or Booking documents, and existing drivers are **not auto-approved**.

For a real admin bootstrap, configure `ADMIN_EMAIL`, `ADMIN_PASSWORD`, optionally `ADMIN_NAME` and run `npm run admin:create`. Do not promote an existing ordinary account accidentally; `ADMIN_PROMOTE_EXISTING=true` is only for an intentional, reviewed promotion. Remove setup passwords after use.

## Development-only test workflow

Prefer an isolated test database for synthetic accounts/documents; retain the same connection mechanism. The application itself continues to use whatever database is explicitly configured.

Set `NODE_ENV=development`, `TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD`, `TEST_DRIVER_EMAIL`, `TEST_DRIVER_PASSWORD` and optional test names in ignored `server/.env`. Use separate account emails and strong passwords (12–128 characters including uppercase, lowercase and a number). No test credentials are embedded in code.

Run from `server/`:

```bash
npm run db:indexes:verification
npm run admin:create-test
npm run driver:create-test
npm run test:documents
npm run dev
```

The scripts refuse production. The driver script never approves the driver. Synthetic files are generated at `server/test-documents/licence.pdf` and `rc.pdf` and excluded from source control; never treat them as genuine identity evidence.

Set frontend configuration as above, start the frontend normally and follow this complete workflow:

1. Sign in normally as the test driver. Open `/driver/verification`, upload licence and RC, enter vehicle details and submit. Confirm Pending and that new publishing is blocked.
2. In a separate browser/session, sign in at `/admin/login` as test admin. Open Driver Verifications, locate the application and preview both files.
3. Reject it with a reason. Driver refreshes and sees the rejection reason/notification, then submits fresh corrected uploads. Old revision remains visible.
4. Admin reviews the latest revision and manually approves. Driver refreshes, sees Approved and the real approval notification.
5. Driver opens Offer Ride, selects actual places, waits for the configured ORS route, completes the existing wizard and publishes. Confirm the ride in My Rides and Explore. This step needs valid map/routing keys and the running API.
6. Request/accept/cancel a booking using a passenger account and verify seat restoration. Check audit history for document views, submission, rejection, resubmission and approval.
7. Check other-account/private-document denial and passenger/admin authorization. Never approve synthetic documents in production.

## Checks actually performed

| Check | Result |
|---|---|
| Backend suite using temporary replica-set MongoDB | **116 passed, 0 failed** |
| Frontend Vitest suite | **84 passed, 0 failed**, 13 test files |
| Backend syntax commands | `npm run check` and `npm run check:verification` passed |
| Dependency audit | `npm audit --omit=dev`: **0 vulnerabilities** |
| Automatic preview compilation | Latest observed log: **build OK** |
| TypeScript-only check | `bunx tsgo -b --noEmit`: passed with no errors |
| Audit metadata regression rerun | 17 verification tests passed, 0 failed |

Backend coverage includes owner/private document access, anonymous access, grant expiry/session separation, actual PDF/JPEG/PNG validation, nested active PDF actions, oversized uploads, missing unique index, forced passenger signup, admin authorization, mandatory rejection reasons, concurrent review, all publishing statuses/direct API enforcement, fresh resubmission/history, production refusal of test scripts and append-only audit protection. The integrated API flow approves a driver, persists a ride, requests/accepts/cancels a booking, checks seats and real notifications.

**Signed-in browser testing** used real Express HTTP responses and temporary MongoDB, with browser-local request forwarding only to connect the unconfigured preview to the isolated test server. No response fixtures or fake approvals were used. Confirmed: normal driver/admin login, upload and Pending, pending publishing block, both private previews, rejection reason requirement, saved rejection, fresh resubmission, manual approval, driver status and real bell notifications, entry to the existing Offer Ride wizard, audit rows, and a 390-pixel mobile verification page without horizontal overflow. Initial signed-out `/auth/me` 401 responses were expected. Fixed an audit-page crash caused by empty metadata missing from serialized records and reran the flow successfully.

**Not verified against actual Atlas or a published application.** A complete UI ride publication after live provider routing was not performed here because valid provider keys are absent; approved-driver ride insertion and booking continuation were verified through real HTTP APIs against temporary MongoDB. No live geocoding/routing success is claimed.

The platform runs compilation automatically; a separate manual production build was not invoked. TypeScript-only checking passed. Do not interpret preview compilation as an actual deployment/Atlas test.

## Remaining manual configuration

- Configure private Atlas/JWT values and allowed origins on your running Node server; allow Atlas access from its host.
- Execute the additive one-time index command and restart/deploy the updated Express server with its new dependencies.
- Set frontend API base, real-mode flag and valid existing map/routing keys; deploy frontend and server over a cookie-compatible HTTPS arrangement in production.
- Create/retain an admin securely and review each driver manually. Existing drivers need verification before new ride publishing, while their current rides/bookings remain intact.
- Repeat the workflow above against your actual Atlas environment. This was not done from the sandbox.

No existing RAAHI feature was intentionally removed; no database reset, unrelated index drop or automatic cancellation was implemented.

## New and modified source files

New:

```text
server/scripts/create-test-documents.js
server/scripts/create-test-driver.js
server/scripts/create-verification-indexes.js
server/src/models/AuditLog.js
server/src/models/DriverVerification.js
server/src/routes/verification.routes.js
server/src/services/verification.js
server/test/verification.test.js
src/components/verification/DocumentPreview.tsx
src/routes/driver_.verification.tsx
src/services/verificationService.ts
src/test/verification.test.ts
ADMIN_VERIFICATION_REPORT.md
```

Modified:

```text
.env.example
AGENTS.md
roadmap.md
server/.env.example
server/.gitignore
server/package.json
server/package-lock.json
server/src/app.js
server/src/models/Notification.js
server/src/routes/admin.routes.js
server/src/routes/auth.routes.js
server/src/routes/rides.routes.js
server/src/services/adminBootstrap.js
server/src/services/notifications.js
server/src/utils/jwt.js
server/test/admin.test.js
server/test/rides.test.js
src/components/layout/NotificationBell.tsx
src/lib/config.ts
src/routes/admin.audit-logs.tsx
src/routes/admin.driver-verifications.tsx
src/routes/driver.tsx
src/routes/offer-ride.tsx
src/services/notificationService.ts
src/test/setup.ts
```

`src/routeTree.gen.ts` was regenerated automatically for the new file route, not manually authored. Project memory records the standing manual-review/private-document preservation constraints separately.