# RAAHI Phase 12 — Real-Time Passenger and Driver Chat

## Models and indexes (`server/src/models/`)
- **Conversation**: booking, ride, passenger, driver, lastMessage, passengerLastReadAt, driverLastReadAt. Indexes: `{booking:1}` unique (one per booking), `{passenger:1,updatedAt:-1}`, `{driver:1,updatedAt:-1}`.
- **Message**: conversation, sender, text (1–2000, text only), optional clientId for safe retries, createdAt. Indexes: `{conversation:1,createdAt:-1,_id:-1}`, unique partial `{conversation,sender,clientId}`.
- **ConversationReport**: conversation, reporter, reason (10–300), status open/resolved; unique `{conversation,reporter}`.
- Notification type `message_received`; audit actions `conversation_reviewed`, `conversation_report_resolved`.
- Run once against Atlas: `cd server && npm run db:indexes:chat` (createIndexes only, never drops).

## Socket.IO
- Shares the Express HTTP server (`src/server.js`, `src/services/realtime.js`).
- Handshake auth: `raahi_token` HttpOnly cookie (Origin must match `CLIENT_ORIGIN`) or `auth.token`; user reloaded from MongoDB; socket joins only `user:<id>`.
- Client events: `message:send` (ack), `conversation:read`, `typing`. Server events: `message:new`, `conversation:read`, `typing`. Server-side participant checks; client-sent sender IDs ignored; per-socket rate limits; 16 KB payload cap. Clients refetch after reconnect.

## API (session required, CSRF origin check applies)
- `GET /api/conversations`, `GET /api/conversations/unread-count`
- `POST /api/conversations {bookingId}` (open/create)
- `GET /api/conversations/:id`, `GET /api/conversations/:id/messages?before=&limit=` (max 50)
- `POST /api/conversations/:id/messages {text, clientId?}` (40/min per user)
- `PATCH /api/conversations/:id/read`, `POST /api/conversations/:id/report {reason}`
- Admin: `GET /api/admin/conversation-reports`, `POST .../:id/review {reason}`, `PATCH .../:id/resolve {reason}`

## Security controls
- Participants come only from the stored booking; others get 404.
- New chats only for confirmed bookings (pending/rejected/cancelled → 403); completed/cancelled keep read-only history.
- Sender is always the session user; text cleaned and length-limited; pagination bounded.
- Notifications go to the other participant only, at most one unread per conversation, marked read when the chat is opened.
- Admins see report metadata only; reading messages needs a reason, audit-logged before messages are returned.

## Frontend
- `/messages`: conversation list (names, route, last message, unread badge), bubbles with timestamps and Sent/Seen, typing indicator, load earlier, retry failed sends, report dialog, loading/empty/error states, mobile list↔thread.
- Chat on confirmed trips, Chat history on completed trips, per-passenger chat on the driver page, header Messages icon with unread count, notification clicks open the chat, admin "Chat reports" page.
- Demo mode shows a "needs the RAAHI server" message; no fake messages.

## Test results
- Backend 152/152 passed (15 new in `test/chat.test.js`).
- Frontend 104/104 passed (9 new in `src/test/chat.test.tsx`); typecheck clean.
- Browser (temporary replica-set MongoDB, real mode): passenger desktop + driver 390px phone — typing, live delivery both ways, Seen receipt, persistence after reload, mobile back navigation; no page errors or horizontal overflow.

## Manual verification
1. `server/.env`: `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`; `npm run db:indexes:chat`; `npm run dev`.
2. Frontend: `VITE_API_BASE_URL=http://localhost:4000/api`, `VITE_USE_MOCK=false`.
3. Accept a booking as driver, open Chat from both accounts in two browsers.

## Environment variables
None new.

## Known limitations
Text only; no push/email; multiple server instances need a Socket.IO adapter (e.g. Redis); not tested on Atlas.
