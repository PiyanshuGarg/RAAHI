# RAAHI — Live tracking and in-app SOS

## Implementation
The existing Express/Mongoose backend and shared Socket.IO connection power private, per-booking trips. Booking remains confirmed during tracking; ending a trip completes that booking and enables its existing review workflow. Other bookings on the same ride remain independent. Existing overall ride completion also stops its active trips.

### New files
- `server/src/models/Trip.js`, `TripLocation.js`, `EmergencyIncident.js`
- `server/src/services/tracking.js`, `server/src/routes/tracking.routes.js`
- `server/scripts/create-tracking-indexes.js`, `server/test/tracking.test.js`
- `src/services/trackingService.ts`, `src/hooks/use-trip-tracking.ts`
- `src/components/trips/TrackingLink.tsx`
- `src/routes/trip.$bookingId.tsx`, `admin.sos-incidents.tsx`, `admin.active-trips.tsx`
- `src/test/tracking.test.ts`

### Updated files
- Server app mounting, realtime service, booking/ride cancellation and completion hooks.
- Notification model/templates and audit action enum; server package setup script.
- Existing MapPanel, dashboard, driver workspace, notification bell, notification types and admin navigation.
- Generated route tree, architecture documentation and roadmap.

## Models and additive indexes
- Trip: unique `{booking:1}`; `{status:1,startedAt:-1}`. Stores participants, lifecycle timestamps and first sharing timestamp.
- TripLocation: unique `{trip:1}`; TTL `{expiresAt:1}` with `expireAfterSeconds:0`. Stores one latest coordinate, accuracy, heading and timestamp; no breadcrumb history.
- EmergencyIncident: unique `{trip:1,reporter:1,clientId:1}`; `{status:1,createdAt:-1}`. Captures the latest fresh driver location at alert creation, reporter, reason and response timestamps.
- Automatic index creation remains disabled. No `syncIndexes`, index drops, destructive migrations or Atlas resets were performed.

## API endpoints
All endpoints require a real session; mutations retain existing cookie-origin protection.

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/trips/:bookingId` | Assigned passenger/driver |
| POST | `/api/trips/:bookingId/start` | Assigned driver, eligible confirmed booking |
| POST | `/api/trips/:bookingId/end` | Assigned driver, active trip |
| POST | `/api/trips/:bookingId/sos` | Active trip participant; clientId required |
| POST | `/api/trips/incidents/:id/cancel` | Original reporter; recorded reason required |
| GET | `/api/admin/sos-incidents` | Fresh backend-checked admin; audited |
| GET | `/api/admin/active-trips` | Fresh backend-checked admin; audited |
| PATCH | `/api/admin/sos-incidents/:id/acknowledge` | Admin; reason and audit |
| PATCH | `/api/admin/sos-incidents/:id/resolve` | Admin; reason and audit |

Admin lists support booking-reference search and pagination; incident lists also filter status. Active-trip overview excludes coordinates. SOS details display the captured incident location, not ongoing admin GPS surveillance. Admin list reads are audited before returning sensitive data; acknowledgements and resolutions append incident-specific audit entries.

## Socket.IO events
- `trip:subscribe` with bookingId: authenticated ownership and active-state check; joins a private trip room and returns snapshot.
- `trip:unsubscribe`: leaves tracking rooms.
- `trip:location`: driver-only GPS submission and participant delivery; every update checks ownership/state and each recipient is reauthorized before delivery.
- `trip:stopped`: stops sharing and removes markers on completion/cancellation.
- Existing chat events continue on the same authenticated connection.

GPS payload: latitude, longitude, accuracy, heading and numeric device timestamp. IDs identifying the driver/passenger are never trusted. Client sending is throttled; server validates coordinate bounds, timestamp freshness/order and implausible jumps. Browser permission is requested only after choosing Share my location. Permission denial, unavailable GPS and disconnected sockets surface clear states.

## Privacy and retention
- Latest GPS is overwritten per trip, hidden after two minutes without an update and assigned a two-minute TTL. MongoDB TTL deletion is asynchronous; application expiry checks hide stale records before physical deletion.
- Completion/cancellation explicitly deletes latest-location records and rejects further tracking. Browser geolocation watches are cleared when sharing stops, the trip ends or the screen unmounts.
- Completed/cancelled trips cannot rejoin active tracking rooms. Public ride endpoints do not return live GPS.
- Incident snapshots, lifecycle records and append-only audits are retained for safety review; no automatic incident-retention deadline is implemented. Operators must define a legal retention/deletion policy before production use. Incident coordinates remain sensitive even after live GPS is deleted.
- Emergency contact numbers entered on the trip screen are temporary, not saved to an account or automatically contacted.

## Notifications and safety
Trip start, first location sharing, SOS creation/cancellation and trip completion create deduplicated real notifications. SOS recipients are the assigned participants and backend admin accounts, never unrelated users. Duplicate alert IDs and concurrent open-alert attempts are deduplicated.

**SOS is an in-app alert only. RAAHI does not contact police, ambulance or external authorities.** Confirmation and status screens explicitly say this. The India 112 and trusted-contact links open a dialler; the person must place the call themselves. No SMS, dispatch or guaranteed staffed response is configured.

## Environment and safe Atlas setup
No new secrets or paid services are required. Existing settings remain:
- Server: `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN` and optional `PORT`.
- Frontend: `VITE_API_BASE_URL`, `VITE_USE_MOCK=false`; existing MapTiler map configuration and ORS routing configuration remain unchanged.

Use your existing local `server/.env` (never commit it), confirm that its Atlas database is the intended target, and take a normal backup before operational changes. From the project root run:

```sh
npm --prefix server ci
npm --prefix server run db:indexes:tracking
```

The script uses the existing sanitized database connection, calls `createIndexes()` only for the three tracking models, prints index names, disconnects and exits nonzero on failure. Existing notification indexes are still required. If an index conflicts with existing data, investigate rather than dropping indexes or clearing data. Deploy the existing Node server with WebSocket forwarding and HTTPS. Atlas transactions require a replica set; an unavailable transaction fails rather than falling back to unsafe mutations.

## Actual verification
- Complete backend suite: **168 passed, 0 failed**.
- Complete frontend suite: **108 passed, 0 failed; 16 files passed**.
- Preview build telemetry: **build OK** after changes.
- Signed-in browser check against an isolated temporary MongoDB replica set: real session-cookie login for driver, passenger and admin; driver start; browser geolocation delivery over Socket.IO; passenger map marker; SOS persistence after reload; admin captured-location detail, reason-required acknowledgement/resolution; driver completion; passenger sharing stops and marker disappears; completed status survives reload. No page errors occurred.
- Desktop 1280px and passenger 390px viewport checked; passenger screen had no horizontal overflow.
- Browser GPS coordinates were controlled through Playwright's device-location override for reproducibility, not production mock code. Temporary map tiles used OpenFreeMap; fixture route was honestly labelled sample. Live MapTiler/ORS routes and actual mobile-device GPS were not verified.
- Tests cover unrelated REST/socket access, spoofed driver updates, transition guards, stale/invalid/impossible GPS, single latest record, completion/cancellation cleanup, concurrent SOS duplicates, recipient isolation, admin reasons/audit, stale SOS snapshot exclusion and preservation of existing booking/chat/rating/notification tests.

## Manual deployment checks and limitations
1. Run additive indexes, start your configured server and confirm real session login over HTTPS.
2. Use a real verified driver and confirmed booking with an eligible departure; passenger must not have Start/End controls. Start is allowed from 30 minutes before departure.
3. Allow GPS only after Share my location; check another signed-in passenger device receives accurate location. Deny permission, disconnect and reconnect to verify honest unavailable states.
4. Confirm unrelated users cannot read the trip, subscribe or submit GPS.
5. Trigger SOS, inspect notifications and admin incident/audit records; cancel an accidental alert with a reason; acknowledge/resolve with reasons.
6. End or cancel the ride; confirm GPS disappears and reconnect/submission is refused. Check existing chat, bookings and reviews.
7. Verify provider route geometry, MapTiler tiles, real phone dialler and mobile layout on deployment.

Atlas and the user's deployed server were not accessed. The Atlas index setup remains an operator action. Background tabs, locked devices and mobile browser restrictions can pause geolocation; this is not native background tracking. Notification polling is not a guaranteed emergency-response channel. Socket rooms currently assume one Node server instance; multi-instance deployment needs a shared Socket.IO adapter. No external emergency integration, guaranteed dispatch, continuous location history or automated incident erasure was added.