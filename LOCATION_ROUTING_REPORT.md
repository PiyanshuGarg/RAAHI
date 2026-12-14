# Location autocomplete and road routing

## Root causes
- Real-mode LocationInput awaited `/maps/autocomplete`, which the Express backend does not implement, before calling MapTiler. Rejection prevented MapTiler search; missing/malformed provider configuration was conflated with empty results.
- Offer Ride ignored selected geocoded objects and looked up names in a fixed demo list. It used sample geometry, and POST /api/rides always rebuilt a straight-line sample route.
- Neither `.env` nor `.env.local` nor the provider key environment variables were present in the sandbox. This does not establish your computer's configuration.

## Implemented
- Direct MapTiler geocoding: `https://api.maptiler.com/geocoding/{query}.json`, country=in, language=en, autocomplete=true, limit=6. Debounced 300ms, cancelled stale requests, 10-second timeout; distinct configuration, key, quota, network, invalid-response and empty-result states.
- Independent selected places preserve names, regions and validated `[longitude, latitude]`. Real search and Offer Ride require suggestions, not arbitrary text. Existing unconfigured demo discovery keeps labelled fixtures only.
- Offer Ride requests POST `https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson` with Authorization from VITE_ORS_API_KEY and JSON coordinates. Provider geometry is kept unchanged, distance converted metres → km and duration seconds → minutes. No sample/OSRM fallback in Offer Ride.
- Current matching math is unchanged. New ride publication includes optional origin/destination objects and route; existing API clients remain compatible. The server validates geometry/metrics/endpoints and saves through the existing Ride model. This is submitted provider output, not independently reverified by the server.
- Saved provider geometry is rendered as-is in MapLibre; existing historical samples stay labelled and unchanged. Fare, seats, dates, notes, preferences, ownership and booking mechanisms are preserved. Duration display rounds to whole minutes, not fractional HH:MM.

## Required configuration
- VITE_MAPTILER_API_KEY and VITE_ORS_API_KEY are missing here. No variable was renamed and no key was added to source control.
- Set these locally using your existing configuration, and restrict MapTiler usage to the intended website origins. VITE values are visible to browsers; do not use a private server credential as a VITE variable.
- Keep your existing VITE_API_BASE_URL and VITE_USE_MOCK=false for the real server. Existing Atlas/JWT configuration is unchanged. Restart your local website after environment changes; install the existing server dependencies and restart your local server for the updated publishing endpoint.

## Verification
- Initial regression reproduced the unwanted legacy autocomplete call; after changes the same check passes.
- Frontend tests cover all five requested city queries with simulated MapTiler responses, coordinates, country restriction, independent selection, debounce, invalid selection, errors, provider metric conversion and routing failures. No real MapTiler search or ORS response has been verified.
- Backend: 78 tests passed against temporary MongoDB, including authentication, driver reads/edits, booking transactions/concurrency, saved road geometry and public detail readback. Your Atlas was never accessed.
- Browser: signed-in local demo session, arbitrary text rejection, explicit missing-provider error, then simulated ORS response → all six steps → publication → ride detail metrics. No browser page errors. This is not live backend or provider verification.
- Map rendering against live MapTiler tiles remains unverified without a key. Existing mobile Explore horizontal overflow was observed and left outside this request. Browser sign-in button navigation was not verified; the wizard test used the existing demo auth service.
- Platform compilation checks report build OK; production build/typechecking are performed by the platform, not manually invoked.

## Exact files changed
- `.env.example`, `AGENTS.md`, `roadmap.md`, `LOCATION_ROUTING_REPORT.md`
- `src/lib/coordinates.ts`, `src/lib/maptiler.ts`, `src/lib/format.ts`
- `src/components/search/LocationInput.tsx`, `src/components/search/SearchPanel.tsx`
- `src/components/map/MapPanel.tsx`, `src/components/rides/RideCard.tsx`
- `src/routes/offer-ride.tsx`, `src/routes/ride.$rideId.tsx`
- `src/services/rideService.ts`, `src/services/routingService.ts`, `src/store/demoStore.ts`, `src/types/index.ts`
- `src/test/location-routing.test.tsx`, `src/test/ride-publish-payload.test.ts`, `src/test/route-matching.test.ts`
- `server/src/routes/rides.routes.js`, `server/test/rides.test.js`

## Still blocked
Actual Chandigarh → Ludhiana geocoding/road geometry and live Atlas publication need valid provider configuration and your running server. No live-routing success is claimed.