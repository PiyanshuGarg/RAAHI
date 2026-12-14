<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Frontend only; no Lovable Cloud. Backend is the user's own Express + MongoDB — why: user owns the backend.
- The backend lives in `server/` as plain CommonJS JavaScript with its own npm lockfile, Mongoose config in `server/src/config/`, and centralized error middleware; real mode is the default, with mock data only when explicitly enabled — why: isolated server and no accidental mock fallback.
- Backend models share embedded field schemas in `server/src/models/fields.js`, hash passwords on assignment, disable automatic index creation and permit validated document saves only until atomic mutation services are approved — why: preserve tuple geometry, protect secrets and avoid unapproved database changes or validation bypasses.
- Rides API (`server/src/routes/rides.routes.js`): public GET /api/rides + /:id, driver-only GET /my, PATCH /:id, POST /:id/cancel; driver identity comes only from the session, serialization strips _id/sensitive user fields, and ride edits/cancels use validated document saves — why: passengers must never set ownership and model invariants must hold.
- Every data call goes through `src/services/*`, each with a `mock` and `http` impl chosen by `src/lib/config.ts` — why: one switch to go live.
- Shared demo state lives in `src/store/demoStore.ts` (zustand, localStorage, skipHydration + `hydrateDemo()` in root) — why: avoid SSR hydration mismatch.
- Demo initialization renews only expired public fixtures matching their seed fields except date and absent from current/account booking history, preserving IDs — why: keep samples usable without rewriting user publications, edits or history.
- Search validation/matching lives in rideService and booking invariants live in demoStore, with in-flight account-scoped submit deduplication in bookingService — why: shared demo seats and account changes need one authoritative mutation path.
- Demo account snapshots are keyed by normalized email in the existing persisted store; logout controls share `useLogout` and auth services update that store — why: prevent stale identities and preserve account-specific state without competing sessions.
- Zustand selectors must return stable references (filter in `useMemo`, not in the selector) — why: new arrays cause infinite render loops.
- maplibre-gl is imported dynamically inside effects with `setWorkerUrl` — why: SSR safety and Vite worker loading.
- MapPanel uses a scoped unlayered absolute-position rule and ResizeObserver with instance-local cleanup — why: MapLibre's unlayered CSS overrides Tailwind positioning, and hidden maps must wait for nonzero dimensions.
- Routing uses TanStack Router file routes (React Router is not supported on this stack).
- Map tiles and direct geocoding use MapTiler via VITE_MAPTILER_API_KEY; real autocomplete never calls legacy /maps endpoints or demo fixtures. Road routing lives in routingService.ts; Offer Ride requires selected locations and ORS output, with no estimate fallback. Optional route payloads are validated and saved as submitted provider output (not independently server-verified); historical clients keep labelled samples — why: preserve API compatibility without inventing driving data.
- Auth sessions use an HttpOnly JWT cookie (`raahi_token`) set by `server/src/routes/auth.routes.js`; the frontend never stores tokens — why: XSS-safe sessions with CSRF origin checks on cookie-authenticated mutations.
- Public signup always forces role `passenger` server-side; demo identities carry `demo: true` in the local store and never reach the backend — why: prevent privilege self-assignment and keep demo/real sessions separate.
- Email/password auth only succeeds through the real backend; mock mode rejects it, demo-account buttons appear only in dev mock mode, and real mode treats any local/demo identity as signed out — why: local stand-ins previously accepted any credentials.
- Notifications (`server/src/services/notifications.js`, `/api/notifications`): created only by backend events via `notify()` inside the booking transaction (ride cancel: after save), deduplicated by a per-event `dedupeKey`; the navbar bell polls unread count and only renders for real (non-demo) sessions — why: no fake or duplicate notifications, no real-time infra.
- Admin (`server/src/routes/admin.routes.js`, `/api/admin/*`): every route sits behind `requireAdmin` (session + role re-read from MongoDB); admins sign in via `POST /api/auth/admin/login` and are created only by backend scripts (`admin:create`, dev-only `admin:create-test`) through `services/adminBootstrap.js`; the `/admin` UI has no demo mode and its own chrome (root hides site nav on `/admin*`) — why: admin rights must never come from the frontend or public signup.
- Driver verification uses separate versioned records, validated document saves and MongoDB transactions with notifications/audit events; publishing checks approved status from MongoDB — why: prevent direct API bypass and preserve existing rides and user vehicle fields.

- Live tracking uses a separate per-booking Trip lifecycle while booking stays confirmed until completion; one TTL latest-location record, shared authenticated Socket.IO and transaction locks on booking/ride serialize lifecycle and GPS — why: preserve chat/booking contracts and stop private sharing on cancellation.

- Payments use separate integer-paise records with unique booking/order/payment IDs; provider I/O runs outside retried transactions, capture gates existing driver approval but never allocates seats, and ambiguous orders/refunds fail closed for reconciliation — why: prevent double charges and preserve the single booking lifecycle.
