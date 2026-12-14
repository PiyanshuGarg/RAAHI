# RAAHI — Phase 11 Ratings & Reviews: Implementation Report

## Ride completion (prerequisite)
Before this phase nothing ever marked a booking `completed`. Added a minimal, secure step:
`POST /api/bookings/ride/:rideId/complete` — driver role, ride owner only, ride must be `scheduled` and its departure time must have passed. Completion is **never automatic**. In one MongoDB transaction the ride becomes `completed`, its `confirmed` bookings become `completed` (pending/rejected/cancelled untouched), and each passenger gets a `ride_completed` notification. The driver workspace shows a **Mark completed** button only on departed scheduled rides.

## Files
Created: `server/src/models/Rating.js`, `server/src/models/RatingReport.js`, `server/src/services/ratings.js`, `server/src/routes/ratings.routes.js`, `server/scripts/create-rating-indexes.js`, `server/test/ratings.test.js`, `src/services/ratingService.ts`, `src/components/ratings/RatingBadge.tsx`, `src/components/ratings/RateDriver.tsx`, `src/components/ratings/DriverReviews.tsx`, `src/routes/admin.reviews.tsx`, `src/test/ratings.test.tsx`.
Modified: `server/src/app.js`, `server/src/models/User.js` (`ratingCount`), `server/src/models/Notification.js` (`ride_completed`, `review_received`), `server/src/models/AuditLog.js` (`review_hidden`, `review_restored`, `metadata.reason`), `server/src/services/notifications.js`, `server/src/routes/bookings.routes.js` (completion), `server/src/routes/rides.routes.js` (public `ratingCount`), `server/package.json`, `src/types/index.ts`, `src/services/authService.ts`, `src/services/driverService.ts`, `src/services/notificationService.ts`, `src/services/verificationService.ts`, `src/components/rides/RideCard.tsx`, `src/routes/ride.$rideId.tsx`, `src/routes/dashboard.tsx`, `src/routes/driver.tsx`, `src/components/admin/AdminShell.tsx`, `src/routes/admin.audit-logs.tsx`, `AGENTS.md`, `roadmap.md`.

## Database schema
**Rating**: `booking`, `ride`, `reviewer`, `reviewee` (ObjectId refs, required), `rating` (integer 1–5), `comment` (≤1000, optional), `status` (`visible|hidden`), `reportCount`, `moderation[]` (`by`, `action`, `reason`, `at`), timestamps. Indexes: unique `{booking, reviewer}`; `{reviewee, status, createdAt}`; `{ride, createdAt}`; `{reviewer, createdAt}`; `{reportCount, createdAt}`.
**RatingReport**: `rating`, `reporter`, `reason` (3–300); unique `{rating, reporter}`.
**User**: new `ratingCount` (default 0); existing `rating` now holds the real average (0 when none).

## API endpoints
| Method | Path | Access |
|---|---|---|
| POST | `/api/ratings` `{bookingId, rating, comment?}` | signed-in passenger owning a completed booking |
| GET | `/api/ratings/my-reviews` | signed-in |
| GET | `/api/ratings/booking/:bookingId` | booking's passenger → `{rating, eligible}` |
| GET | `/api/ratings/driver/:driverId?page&limit&sort=newest\|highest\|lowest` | public, visible only |
| GET | `/api/ratings/driver/:driverId/summary` | public → `{count, average, distribution}` |
| POST | `/api/ratings/:ratingId/report` `{reason}` | signed-in, not own review, once |
| POST | `/api/bookings/ride/:rideId/complete` | owning driver, after departure |
| GET | `/api/admin/reviews?status=visible\|hidden\|reported&q&page` | admin |
| GET | `/api/admin/reviews/:id/reports` | admin |
| PATCH | `/api/admin/reviews/:id/hide` / `restore` `{reason}` | admin |

Security: only `bookingId` is trusted from the client; ride/reviewer/reviewee come from the database. Not-your-booking returns 404. Comments are trimmed, control characters removed, `<`/`>` rejected, ≤1000 chars. All writes go through the existing CSRF Origin check and cookie/JWT auth. Public responses carry first name + last initial and avatar only — never email, phone or documents. Submission fails closed (503) if the unique index is missing.

## Aggregation & concurrency
Each review/moderation transaction first writes the driver's user row (so concurrent transactions write-conflict and retry), then recomputes count/sum/distribution with a MongoDB aggregation over visible reviews. Average = `round(sum×10 / count) / 10` (integer maths). Duplicate submissions are blocked by the in-transaction check plus the unique index (→ 409). The `review_received` notification is created in the same transaction with a dedupe key, so it exists only if the review commits.

## Index setup (Atlas)
From `server/` with your existing `.env`: `npm run db:indexes:ratings`. Uses `createIndexes()` only — never drops or modifies other indexes or data; safe to re-run. Also re-run `npm run db:indexes:notifications` (no new indexes, harmless).

## Frontend
- My Bookings → Past tab: completed bookings show **Rate Driver** (modal: driver, route, date, 1–5 stars, optional text, counter, loading/error, double-submit guard). Already reviewed → **Review submitted** with the review. Not shown for pending/rejected/cancelled.
- Explore cards: `★ 4.8 (26 reviews)` or **New driver**. Ride detail: rating links to the **Reviews** section (summary, distribution bars, cards, sort, load more, report). Driver workspace: own rating + “Your reviews”.
- Demo mode keeps its existing labelled demo profile values; real mode never shows a fake rating.

## Admin moderation
Admin → **Reviews**: search (text, reviewer, driver), filter visible/hidden/reported, hide/restore with required reason. Original rating/comment never change; moderation history is kept on the review and in Audit logs (reason shown).

## Test results (executed)
- Backend `npm test`: **137 passed, 0 failed** (21 new in `ratings.test.js`, temporary replica-set MongoDB).
- `npm run check`, `check:verification`, `check:ratings`: passed. `npm audit --omit=dev`: 0 vulnerabilities.
- Frontend `vitest run`: **95 passed, 0 failed, 14 files** (11 new).
- TypeScript (`tsgo -b --noEmit`): clean. Preview build: OK.
- Browser (temporary database, real mode): driver marked a departed ride completed → passenger (390 px mobile) rated 4★ with comment → “Review submitted” persisted after reload, button gone → ride page showed 4.0/5, 1 review, distribution and the card. No page errors.

## Environment variables
None new. Uses existing `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `VITE_API_BASE_URL`, `VITE_USE_MOCK=false`.

## Manual browser test
1. Run `npm run db:indexes:ratings`. 2. As a driver, publish a ride; as a passenger, request; driver accepts. 3. After departure time, driver clicks **Mark completed** in Driver workspace. 4. Passenger: My trips → Past → **Rate Driver**, submit. 5. Check driver’s bell, ride page Reviews, Explore card. 6. Admin → Reviews → Hide with reason → rating updates; Audit logs shows the action.

## Known limitations
- Not tested against your Atlas cluster.
- Only passengers rate drivers (driver→passenger ratings not in scope).
- Report button shows on every review for signed-in users; the server refuses reports on your own review (403).
- Existing users' `rating` values from before this phase are only replaced when the driver's first review/moderation recalculates; drivers with `ratingCount` 0 always display “No ratings yet / New driver”.
