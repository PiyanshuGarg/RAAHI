# RAAHI — Har Safar, Saath Saath.

Frontend for a ride-sharing & carpooling platform (college portfolio project).

## Run
```
bun install
cp .env.example .env
bun run dev
```

## Configuration (`.env`)
- `VITE_API_BASE_URL` — your Express API base URL.
- `VITE_USE_MOCK` — `true` (default) uses local demo data; `false` + an API URL uses the real backend.
- `VITE_MAP_STYLE_URL` — MapLibre style JSON (defaults to OpenFreeMap Positron, no key).

Never put secrets in `VITE_*` variables — they ship to the browser.

## Architecture
- `src/types` — models (User, Driver, Vehicle, Ride, Booking, Location, Route, Review, RidePreferences)
- `src/data` — demo seed data
- `src/store/demoStore.ts` — shared demo state (zustand, persisted to localStorage; this browser only)
- `src/lib/api.ts` — fetch client (Bearer token, JSON, errors)
- `src/services/*` — each exports an interface with a `mock` and `http` implementation, selected by config
- `src/services/mapService.ts` — geocoding / autocomplete / routing abstraction (proxy providers via your backend)
- `src/components`, `src/routes` — UI and pages (TanStack Router file routes)

## Expected backend endpoints
`POST /auth/login`, `POST /auth/register`, `POST /auth/logout`, `GET /rides`, `GET /rides/:id`, `POST /rides`,
`POST /bookings`, `POST /bookings/:id/cancel`, `GET /bookings/me`, `PATCH /users/me`,
`POST /driver/rides/:id/cancel`, `PATCH /driver/rides/:id`, `POST /driver/requests/:id`,
`GET /maps/autocomplete`, `GET /maps/geocode`, `POST /maps/route`.

Route lines are sample curves, not real road geometry. Authentication in mock mode is not secure.

## Authentication & route protection (demo)
- `src/lib/auth.ts` — demo auth adapter: `isAuthenticated`, `currentUser`, `userRole`, `requireAuth`, `requireRole`. Swap its internals for real session/JWT checks when the backend lands; keep the signatures.
- `src/components/auth/RequireAuth.tsx` — client-side guard wrapping `/dashboard`, `/driver`, `/offer-ride`, `/profile`. Guests are redirected to `/login?redirect=<original-url>` and returned after sign-in; `/driver` and `/offer-ride` additionally require the `driver` role.
- Booking actions on `/ride/:id` require a session; the ride id and seat count survive the login round-trip and nothing is booked automatically on login.

**Security warning:** these guards are UX only — anyone can edit localStorage. The Express backend MUST independently validate every protected booking, publishing, dashboard and role-specific request, and never trust a role sent by the frontend. Do not treat this as production-secure authentication until the backend is implemented and tested.

## Maps (MapTiler)
1. Create a key at https://cloud.maptiler.com/account/keys (restrict it to your domains).
2. Copy `.env.example` to `.env` and set `VITE_MAPTILER_API_KEY=your_key`, then restart `npm run dev`.
- Tiles + controls (zoom, compass, fullscreen, locate, scale) and real place search/reverse lookup use MapTiler.
- Without a key the map area shows a setup message; everything else keeps working.
- Road routing: MapTiler has no public directions API. Proxy a routing provider (OpenRouteService, Mapbox Directions, GraphHopper, OSRM) through your backend at `POST /maps/route`. Until then routes stay labelled "Sample route · not live".

## Smart route matching
Set `VITE_ORS_API_KEY` (OpenRouteService) or `VITE_OSRM_BASE_URL` (your OSRM server) in `.env`, then restart the dev server. Without one, Explore shows a notice and keeps normal search. Thresholds and score weights: `src/lib/matchingConfig.ts`.
