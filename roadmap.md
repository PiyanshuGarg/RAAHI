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
- [ ] Phase 2+ (auth/JWT, user/ride/booking CRUD) — not started, per plan.
