const { Server } = require("socket.io");
const env = require("../config/env");
const { verifyToken } = require("../utils/jwt");
const User = require("../models/User");
const chat = require("./chat");
const tracking = require("./tracking");
const tripRoom = (id) => `trip:${id}`;

let io = null;
const userRoom = (id) => `user:${id}`;

function readCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

/**
 * Socket handshake auth uses the same session as the REST API: the HttpOnly
 * cookie (browsers) or an auth.token bearer (API clients). Browser handshakes
 * must come from an allowed origin, mirroring the CSRF origin check.
 */
async function authenticate(socket, next) {
  try {
    const { headers, auth } = socket.handshake;
    const cookieToken = readCookie(headers.cookie, env.authCookieName);
    if (cookieToken && (!headers.origin || !env.clientOrigins.includes(headers.origin))) return next(new Error("origin_not_allowed"));
    const payload = verifyToken(cookieToken || (typeof auth?.token === "string" ? auth.token : null));
    if (!payload?.sub) return next(new Error("unauthorized"));
    const user = await User.findById(payload.sub).select("name role");
    if (!user) return next(new Error("unauthorized"));
    socket.data.user = user;
    next();
  } catch {
    next(new Error("unauthorized"));
  }
}

/** Tiny per-socket rate limiter: `max` events per `windowMs`. */
function limiter(max, windowMs) {
  let hits = [];
  return () => {
    const now = Date.now();
    hits = hits.filter((t) => now - t < windowMs);
    if (hits.length >= max) return false;
    hits.push(now);
    return true;
  };
}

const errorPayload = (err) => ({ ok: false, status: err?.statusCode || 500, error: err?.isOperational ? err.message : "Something went wrong." });

function init(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.clientOrigins, credentials: true },
    maxHttpBufferSize: 16 * 1024,
    serveClient: false,
  });
  io.use(authenticate);
  io.on("connection", (socket) => {
    const user = socket.data.user;
    socket.join(userRoom(user._id));
    const sendAllowed = limiter(20, 10_000);
    const typingAllowed = limiter(30, 10_000);
    const ack = (cb) => (typeof cb === "function" ? cb : () => {});

    const gpsAllowed = limiter(4, 10000);
    const subscribeAllowed = limiter(20, 10000);
    socket.on("trip:subscribe", async (payload, cb) => {
      if (!subscribeAllowed()) return ack(cb)({ ok: false, status: 429, error: "Too many tracking requests." });
      try {
        await tracking.loadActive(payload?.bookingId, user._id);
        const room = tripRoom(String(payload.bookingId));
        for (const joined of socket.rooms) if (joined.startsWith("trip:")) socket.leave(joined);
        await socket.join(room);
        // Recheck after joining to close the end/subscribe race.
        await tracking.loadActive(payload?.bookingId, user._id);
        ack(cb)({ ok: true, snapshot: await tracking.snapshot(payload.bookingId, user._id) });
      } catch (e) { if (payload?.bookingId) socket.leave(tripRoom(String(payload.bookingId))); ack(cb)(errorPayload(e)); }
    });
    socket.on("trip:unsubscribe", () => { for (const room of socket.rooms) if (room.startsWith("trip:")) socket.leave(room); });
    socket.on("trip:location", async (payload, cb) => {
      if (!gpsAllowed()) return ack(cb)({ ok: false, status: 429, error: "Location updates are too frequent." });
      try {
        const location = await tracking.updateLocation(payload?.bookingId, user, payload);
        // Re-authorize each recipient at delivery; no cross-booking user-room broadcasts.
        const peers = await io.in(tripRoom(String(payload.bookingId))).fetchSockets();
        for (const peer of peers) {
          try { await tracking.loadActive(payload.bookingId, peer.data.user._id); peer.emit("trip:location", { bookingId: String(payload.bookingId), location }); }
          catch { peer.leave(tripRoom(String(payload.bookingId))); }
        }
        ack(cb)({ ok: true });
      } catch (e) { ack(cb)(errorPayload(e)); }
    });

    socket.on("message:send", async (payload, cb) => {
      const reply = ack(cb);
      if (!sendAllowed()) return reply({ ok: false, status: 429, error: "You're sending messages too fast. Slow down a little." });
      try {
        const { conv, message, created } = await chat.sendMessage(payload?.conversationId, user, payload?.text, payload?.clientId);
        if (created) broadcastMessage(conv, message);
        reply({ ok: true, message: chat.serializeMessage(message, user._id) });
      } catch (err) { reply(errorPayload(err)); }
    });

    socket.on("conversation:read", async (payload, cb) => {
      const reply = ack(cb);
      try {
        const { conv, readAt } = await chat.markRead(payload?.conversationId, user._id);
        broadcastRead(conv, user._id, readAt);
        reply({ ok: true });
      } catch (err) { reply(errorPayload(err)); }
    });

    socket.on("typing", async (payload) => {
      if (!typingAllowed()) return;
      try {
        const conv = await chat.loadForUser(payload?.conversationId, user._id);
        if (!chat.canSendOn(conv.booking, conv.ride)) return;
        const other = chat.participantIds(conv).find((id) => id !== String(user._id));
        socket.to(userRoom(other)).emit("typing", { conversationId: String(conv._id), userId: String(user._id), typing: payload?.typing !== false });
      } catch { /* ignore unauthorized typing events */ }
    });
  });
  return io;
}

function broadcastMessage(conv, message) {
  if (!io) return;
  for (const id of chat.participantIds(conv)) {
    io.to(userRoom(id)).emit("message:new", { conversationId: String(conv._id), message: { ...chat.serializeMessage(message), mine: id === String(message.sender) } });
  }
}

function broadcastRead(conv, readerId, readAt) {
  if (!io) return;
  for (const id of chat.participantIds(conv)) {
    io.to(userRoom(id)).emit("conversation:read", { conversationId: String(conv._id), readerId: String(readerId), readAt: new Date(readAt).toISOString() });
  }
}

const close = () => new Promise((resolve) => (io ? io.close(() => { io = null; resolve(); }) : resolve()));

function stopTracking(bookingId) {
  if (!io) return;
  const room = tripRoom(bookingId);
  io.to(room).emit("trip:stopped", { bookingId });
  io.in(room).socketsLeave(room);
}
function paymentChanged(recipient) { if (io) io.to(userRoom(recipient)).emit("payment:changed"); }
module.exports = { paymentChanged, init, broadcastMessage, broadcastRead, stopTracking, close };
