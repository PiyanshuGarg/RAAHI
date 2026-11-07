# RAAHI Server (Phase 1 — foundation)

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

## Roadmap

Later phases (not implemented yet): auth/JWT, user CRUD, ride CRUD, bookings,
payments, chat. The frontend's `src/services/*` `http` implementations already
target these endpoints and will be switched on with `VITE_USE_MOCK=false` +
`VITE_API_BASE_URL=http://localhost:4000/api` once the API exists.
