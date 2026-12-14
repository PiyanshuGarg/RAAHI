# RAAHI Server (Phases 1–2 — foundation and models)

Isolated Express + MongoDB backend for RAAHI. The frontend keeps running in
demo mode and is **not** connected to this server yet.

## Run

```
cd server
npm install
cp .env.example .env   # fill in MONGODB_URI
npm run dev            # node --watch, default port 4000
```

## Endpoints

- `GET /api/health` — liveness + MongoDB connection state.

## Environment

See `.env.example`. `MONGODB_URI` is required; the server exits with a clear
error if it is missing or invalid. Credentials are never logged (the URI is
sanitized before any error output).

## Phase 2 models

Models are standalone CommonJS modules in `src/models/`; they are not mounted
on any API and importing them does not connect to MongoDB.

- **User:** required trimmed name, normalized valid email, password, passenger/
  driver role; optional phone/avatar/bio/vehicle; verification flags default false,
  rating 0–5, nonnegative integer trip count. Vehicle fields are required when a
  vehicle is supplied (integer year 1886–9999, 1–6 passenger seats). Reviews are
  not embedded. Password input must be 8–128 characters; assignment produces a
  randomly salted Node scrypt hash (`N=16384, r=8, p=1`, 64-byte output). Passwords
  are excluded from queries by default and removed by JSON/object transforms,
  including explicitly selected passwords. No login or password comparison API
  is implemented. Hash assignment is synchronous; rate limiting and async auth
  handling must be designed before enabling public signup.
- **Ride:** required User driver reference, type, embedded origin/destination,
  calendar-valid `YYYY-MM-DD` date, `HH:MM` departure, route, fare and seat counts.
  Stops validate location/time/kind/note. Locations use exactly two finite numbers
  within longitude ±180 and latitude ±90. Geometry remains the frontend's array
  of coordinate pairs (at least two), not GeoJSON. Fare/distance/duration are
  finite and nonnegative; seats are integers, total 1–6 and available 0–total.
  Preferences/status enums validate; sample and instant-booking flags default
  false. Past dates remain valid for historical records; future-departure rules
  belong in later publishing APIs.
- **Booking:** required normalized reference, Ride/User references, integer seats
  1–6 and finite nonnegative total; booking and payment status enums default
  pending. No booking controller, fare computation, idempotency or seat
  reservation is implemented. References alone do not prove referenced records
  exist; later services must enforce ownership, availability and existence.

All models use timestamps, strict unknown-field rejection, and validated
document `save()`. Query updates/replacements, `insertMany` and `bulkWrite` reject
in this phase so they cannot bypass password hashing or cross-field capacity
validation. Later booking services must deliberately introduce tested atomic
mutations; a document save is **not** concurrency-safe seat reservation.
Never send lean/raw users with explicitly selected passwords to API responses;
document transforms do not apply to lean queries or direct collection access.

### Index definitions (not applied to your database)

- User: unique `email`; `role`.
- Ride: `status/date/type`; `origin.id/destination.id/date/status/type`;
  `destination.id/date/status`; `stops.location.id/date/status`;
  `driver/date` (descending date).
- Booking: unique `reference`; `passenger/createdAt` (descending creation);
  `ride/status`.

`autoIndex` is disabled to avoid changing existing data/indexes on import or
connection. An approved deployment step must create these indexes later.
Unique is a database constraint, not a Mongoose validator; duplicate enforcement
will require the actual unique indexes and API duplicate-key handling. Tests
check definitions only and never connect to or write to Atlas.

### Tests

From the `server/` directory:

```sh
npm ci
npm test
npm run check
```

Tests use in-memory documents, a temporary local HTTP listener for `/api/health`,
and no MongoDB connection. They verify imports, required fields, enums, email
normalization, hash/redaction, index definitions, geometry, calendar dates,
integer/capacity constraints, blocked unsafe writes and health response.
The test listener therefore reports `db: disconnected`, not a live Atlas check.
No backend build command exists; `check` runs Node syntax checks.

### Secrets

`server/.gitignore` ignores `.env` and `.env.*` except `.env.example`.
Keep credentials in `server/.env`; never paste them into code or logs.
No credentials are required for model tests. Existing database connection/error
middleware is unchanged in this phase.

## Roadmap

Later phases (not implemented yet): auth/JWT, user CRUD, ride CRUD, booking APIs,
payments, chat. The frontend's `src/services/*` `http` implementations already
target these endpoints and will be switched on with `VITE_USE_MOCK=false` +
`VITE_API_BASE_URL=http://localhost:4000/api` once the API exists.
