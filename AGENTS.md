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
- The backend lives in `server/` as plain CommonJS JavaScript with its own npm lockfile, Mongoose config in `server/src/config/`, and centralized error middleware; the frontend stays in demo mode until a later phase switches `VITE_USE_MOCK` — why: isolated foundation, one switch to go live.
- Every data call goes through `src/services/*`, each with a `mock` and `http` impl chosen by `src/lib/config.ts` — why: one switch to go live.
- Shared demo state lives in `src/store/demoStore.ts` (zustand, localStorage, skipHydration + `hydrateDemo()` in root) — why: avoid SSR hydration mismatch.
- Demo initialization renews only expired public fixtures matching their seed fields except date and absent from current/account booking history, preserving IDs — why: keep samples usable without rewriting user publications, edits or history.
- Search validation/matching lives in rideService and booking invariants live in demoStore, with in-flight account-scoped submit deduplication in bookingService — why: shared demo seats and account changes need one authoritative mutation path.
- Demo account snapshots are keyed by normalized email in the existing persisted store; logout controls share `useLogout` and auth services update that store — why: prevent stale identities and preserve account-specific state without competing sessions.
- Zustand selectors must return stable references (filter in `useMemo`, not in the selector) — why: new arrays cause infinite render loops.
- maplibre-gl is imported dynamically inside effects with `setWorkerUrl` — why: SSR safety and Vite worker loading.
- MapPanel uses a scoped unlayered absolute-position rule and ResizeObserver with instance-local cleanup — why: MapLibre's unlayered CSS overrides Tailwind positioning, and hidden maps must wait for nonzero dimensions.
- Routing uses TanStack Router file routes (React Router is not supported on this stack).
- Map tiles and place search use MapTiler via the public VITE_MAPTILER_API_KEY (src/lib/maptiler.ts); road routing for smart matching lives only in src/services/routingService.ts (ORS key or OSRM URL via VITE_*), with pure matching math in src/lib/routeMatch.ts and thresholds in src/lib/matchingConfig.ts — why: MapTiler has no directions API, and matching must never use invented geometry.
