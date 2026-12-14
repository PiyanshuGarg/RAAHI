# Account and logout fix
- [x] Add desktop account dropdown and mobile profile/logout controls.
- [x] Reuse the current session and isolate demo account information when switching accounts.
- [x] Verify navigation, refresh, logout, account switching, and protected-page back navigation.

# Search and demo booking
- [x] Correct validation, exact-date matching, loading/retry and result consistency.
- [x] Correct fare, booking guards, shared availability and eligible cancellation.
- [x] Run regression tests and verify signed-in booking, cancellation and existing navigation.
# Smart route matching
- [x] Road routing service, matching math, Explore/map/ride-page integration, tests and browser check.

# Missing demo ride investigation
- [x] Inspect live shared state, persistence, account snapshots, eligibility, and routing configuration.
- [x] Reproduce expired persisted inventory in an isolated browser; run existing tests (47 passed).
- [x] Approved policy: refresh only untouched expired samples with existing IDs; preserve publications and all booking history.
- [x] Refresh unchanged expired public samples during initialization, preserving IDs and all booking/account history.
- [x] Browser-verify publishing ₹500/3-seat ride, My Rides, passenger switch, See All, direct search, refresh, booking and cancellation; regression tests pass.
- [ ] Live smart routing verification — blocked by missing valid routing configuration; provider simulations cover matching and outage preservation.

# Backend Phase 0/1 — Express + MongoDB foundation
- [x] Audit project structure, scripts, services, git status, ports.
- [x] Scaffold isolated `server/` (Express, Mongoose, dotenv, cors, centralized errors, GET /api/health).
- [x] Verify: missing/invalid MONGODB_URI fail clearly with sanitized logs; real MongoDB connects; health 200; 404 + CORS behavior.
- [x] Confirm frontend untouched: 52/52 tests, build OK, home + Explore verified in browser.
- [x] Later auth, ride and booking phases approved and implemented below.

# Backend Phase 2 — MongoDB models
- [x] Add User, Ride, Booking schemas, shared field validation and password protection.
- [x] Protect environment files from source control; document model indexes and write constraints.
- [x] Run offline model tests (15), backend syntax and health checks without modifying database data; 52 frontend regression tests pass.

# Backend Phase 3 — Real authentication (approved via upload)
- [x] Backend: JWT env config, auth middleware, HttpOnly cookie session, CSRF origin check, rate limiting.
- [x] Backend: POST /api/auth/register, /login, /logout, GET /me, /providers, /forgot-password, /reset-password, /google (config-gated).
- [x] Backend: User model password verify + reset-token fields (no model replacement).
- [x] Backend tests (32 pass: register/login/session/reset/rate-limit/role-forcing) with in-memory MongoDB.
- [x] Frontend: real auth service (session restore, forgot/reset, provider detection), reset-password route, demo mode preserved separately.
- [ ] Verify end-to-end in browser against the real backend — needs MONGODB_URI + JWT_SECRET in server/.env; unit/integration suites (53 frontend, 32 backend) pass.
- [x] Final acceptance report delivered in chat.

# Backend Phase 4.1 — Real driver ride publishing (approved via upload)
- [x] Backend: POST /api/rides (requireAuth + requireRole("driver"), full validation, driver from session only, validated document save).
- [x] Backend tests (10 pass: valid publish, no auth, passenger, missing origin/destination, bad fare/seats, past departure, forged driverId, MongoDB persistence) with in-memory MongoDB.
- [x] Frontend: rideService maps form → backend schema, Offer a Ride shows loading/backend errors, no fake local ride in real mode.
- [x] Frontend tests (56 pass) and build OK.
- [ ] Live insert into MongoDB Atlas — needs local server/.env (MONGODB_URI, JWT_SECRET) + VITE_API_BASE_URL; not verifiable from this sandbox.

# Backend Phase 4.2 — Real ride discovery & driver dashboard (approved via upload)
- [x] Backend: GET /api/rides/my (session driver only, status filter), GET /api/rides (public: scheduled/bookable/not-departed, from/to ordered-stop, date, seats, type filters, pagination, safe driver fields), GET /api/rides/:id, PATCH /api/rides/:id and POST /api/rides/:id/cancel (owner-only, validated saves).
- [x] Backend tests (14 new, 62 total pass) with in-memory MongoDB: ownership isolation, auth/role rejection, filters, pagination, no password/reset-token leakage, edit/cancel rules.
- [x] Frontend: driver dashboard loads real rides via GET /rides/my with honest empty states for bookings/earnings (not yet connected); Explore and ride detail use the real API in real mode; demo badges only in demo mode; ride cards tolerate missing vehicle/avatar.
- [x] Frontend tests (58 pass), typecheck and build OK.
- [ ] Live verification against MongoDB Atlas — needs local server/.env (MONGODB_URI, JWT_SECRET) + VITE_API_BASE_URL; not verifiable from this sandbox.

# Driver-approval bookings
- [x] Booking model: rejected status, driver ref, indexes.
- [x] Transactional booking API: request, driver requests, accept, reject, my bookings, cancel.
- [x] Ride page, My trips and driver workspace wired in real mode.
- [ ] Live check against the user's Atlas (needs their running server).

# Location autocomplete and road routing
- [x] Fix direct MapTiler search, independent selection and malformed/error states.
- [x] Use selected coordinates and actual ORS geometry in Offer Ride; preserve validated route data in publishing.
- [x] Verify old sample display and run frontend/backend regressions and browser checks (provider simulation, not live routing).
- [ ] Live geocoding, ORS route and Atlas publication — require valid provider keys and the user's running server.

# In-app notifications
- [x] Notification model, notify service, /api/notifications endpoints, event hooks in bookings and ride cancel.
- [x] Navbar bell with polling, list, mark read/all, empty/error/retry; refresh after booking actions.
- [x] Tests: 11 backend (temporary MongoDB), 3 frontend.
- [ ] Live check against the user's Atlas (needs their running server); run npm run db:indexes:notifications once to create indexes additively.

## Admin portal
- [x] Phase 1 — admin role, requireAdmin, separate admin login, bootstrap + dev test-admin scripts
- [x] Phase 2 — /admin console: overview stats, users, drivers, rides, bookings, settings
- [x] Phases 3–10 — verification model, private GridFS uploads/access, driver submission/history, admin review/queue, notifications and publish gate.
- [x] Development driver setup, additive index setup and sample documents.
- [x] Security/integration regressions: 116 backend tests, 84 frontend tests; signed-in temporary-database browser upload → rejection → resubmission → approval → notification → publish eligibility → audit history; mobile checked.
- [x] Consolidated report and one clean source ZIP.
- [ ] Actual Atlas verification and one-time indexes — requires the user's configured running server and Atlas access; not exercised here.

## Phase 11 — Ratings & reviews
- [x] Rating/RatingReport models, index script, driver ride completion, rating APIs, aggregation, notifications, admin moderation.
- [x] My Bookings Rate Driver, ride/driver/Explore ratings, review section; tests 137 backend / 95 frontend; browser flow on temporary database.
- [ ] Run `npm run db:indexes:ratings` against Atlas — requires the user's server and Atlas access.

# Live tracking and SOS
- [x] Secure trip lifecycle, latest-location storage, Socket.IO tracking and cancellation/completion cleanup.
- [x] Participant SOS, admin incidents/active trips, notifications and append-only audit.
- [x] Tracking map/screens, temporary emergency-contact calling and existing dashboard entry points.
- [x] Additive index script, full regressions (168 backend / 108 frontend), signed-in temporary-database browser verification and report.
- [ ] Atlas index setup and deployed real-device/provider checks — require the user's configured server, Atlas access and devices.

# Phase 15 — Razorpay online + cash
- [x] Secure payment records, Razorpay orders/verification/raw signed webhooks, cash collection and admin refunds.
- [x] Integrate booking selection, payment history, driver collection and admin management without changing seat allocation.
- [x] Full regression suites: 187 backend / 120 frontend pass; signed-in controlled-provider flows and corrected desktop/mobile admin layout verified; detailed setup report added.
- [ ] Actual Atlas index setup and Razorpay test/live account checks — require the user's deployed Express server, Atlas access and configured Razorpay account; no real provider transactions were performed here.
