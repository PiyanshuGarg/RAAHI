const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const { io: connectSocket } = require("socket.io-client");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-chat-suite-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const realtime = require("../src/services/realtime");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const Booking = require("../src/models/Booking");
const Conversation = require("../src/models/Conversation");
const Message = require("../src/models/Message");
const ConversationReport = require("../src/models/ConversationReport");
const Notification = require("../src/models/Notification");
const AuditLog = require("../src/models/AuditLog");
const { signToken } = require("../src/utils/jwt");

let replset, server, base, driver, otherDriver, alice, bob, admin;
const ORIGIN = "http://localhost:8080";
const call = (method, path, user, body) => fetch(`${base}${path}`, {
  method, headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(user ? { Authorization: `Bearer ${signToken(user._id)}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const json = async (res) => ({ status: res.status, body: await res.json() });

const CHD = { id: "chandigarh", name: "Chandigarh", region: "Chandigarh, India", coords: [76.7794, 30.7333] };
const LDH = { id: "ludhiana", name: "Ludhiana", region: "Punjab, India", coords: [75.8573, 30.901] };
const dayAfter = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
let seq = 0;

async function makeBooking(status = "confirmed", passenger = alice, owner = driver) {
  const ride = await new Ride({
    driver: owner._id, type: "intercity", origin: CHD, destination: LDH, date: dayAfter(2), departure: "09:00",
    route: { geometry: [CHD.coords, LDH.coords], distanceKm: 100, durationMin: 120, isSample: true },
    pricePerSeat: 220, seatsTotal: 4, seatsAvailable: 3, status: "scheduled",
  }).save();
  const booking = await new Booking({ ride: ride._id, passenger: passenger._id, driver: owner._id, seats: 1, total: 220, status, reference: `RAH-${String(++seq).padStart(10, "0")}` }).save();
  return { ride, booking };
}
const open = (user, booking) => call("POST", "/api/conversations", user, { bookingId: String(booking._id) });
const openId = async (user, booking) => (await json(await open(user, booking))).body.conversation.id;

function socketFor(user, opts = {}) {
  return connectSocket(base, { transports: ["websocket"], reconnection: false, forceNew: true, auth: user ? { token: signToken(user._id) } : {}, ...opts });
}
const connected = (s) => new Promise((resolve, reject) => { s.once("connect", resolve); s.once("connect_error", reject); });
const nextEvent = (s, ev, ms = 3000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), ms);
  s.once(ev, (p) => { clearTimeout(t); resolve(p); });
});

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(replset.getUri());
  for (const m of [User, Ride, Booking, Conversation, Message, ConversationReport, Notification, AuditLog]) { await m.createCollection(); await m.createIndexes(); }
  const mk = (name, email, role) => new User({ name, email, password: "Password123!", role }).save();
  [driver, otherDriver, alice, bob, admin] = await Promise.all([
    mk("Dev Driver", "dev@chat.test", "driver"), mk("Other Driver", "other@chat.test", "driver"),
    mk("Alice", "alice@chat.test", "passenger"), mk("Bob", "bob@chat.test", "passenger"), mk("Ada Admin", "admin@chat.test", "admin"),
  ]);
  server = http.createServer(app);
  realtime.init(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await realtime.close(); server?.close(); await mongoose.disconnect(); await replset?.stop(); });
beforeEach(async () => {
  for (const m of [Booking, Ride, Conversation, Message, ConversationReport, Notification]) await m.collection.deleteMany({});
});

test("passenger and driver open the same conversation for a confirmed booking; no duplicates", async () => {
  const { booking } = await makeBooking();
  const results = await Promise.all([open(alice, booking), open(driver, booking), open(alice, booking)].map(async (p) => json(await p)));
  for (const r of results) assert.equal(r.status, 200);
  const ids = new Set(results.map((r) => r.body.conversation.id));
  assert.equal(ids.size, 1);
  assert.equal(await Conversation.countDocuments({ booking: booking._id }), 1);
  assert.equal(results[0].body.conversation.myRole, "passenger");
  assert.equal(results[1].body.conversation.myRole, "driver");
  assert.equal(results[0].body.conversation.driver.name, "Dev Driver");
  assert.equal(results[0].body.conversation.ride.origin, "Chandigarh");
  assert.equal(results[0].body.conversation.canSend, true);
  assert.equal(results[0].body.conversation.passenger.email, undefined);
});

test("pending, rejected and cancelled bookings cannot start a chat", async () => {
  for (const status of ["pending", "rejected", "cancelled"]) {
    const { booking } = await makeBooking(status);
    assert.equal((await open(alice, booking)).status, 403, status);
    assert.equal((await open(driver, booking)).status, 403, status);
  }
  assert.equal(await Conversation.countDocuments({}), 0);
});

test("unrelated users get 404 and unauthenticated users get 401", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  assert.equal((await open(bob, booking)).status, 404);
  assert.equal((await open(otherDriver, booking)).status, 404);
  for (const u of [bob, otherDriver]) {
    assert.equal((await call("GET", `/api/conversations/${id}/messages`, u)).status, 404);
    assert.equal((await call("POST", `/api/conversations/${id}/messages`, u, { text: "hi" })).status, 404);
    assert.equal((await call("PATCH", `/api/conversations/${id}/read`, u)).status, 404);
    const list = await json(await call("GET", "/api/conversations", u));
    assert.equal(list.body.conversations.length, 0);
  }
  assert.equal((await call("GET", "/api/conversations", null)).status, 401);
  assert.equal((await call("GET", "/api/conversations/not-an-id/messages", alice)).status, 400);
});

test("messages persist with the session user as sender regardless of spoofed fields", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  const r = await json(await call("POST", `/api/conversations/${id}/messages`, alice, { text: "  Hi, where should I wait?  ", sender: String(driver._id), senderId: String(driver._id), conversation: "x" }));
  assert.equal(r.status, 201);
  assert.equal(r.body.message.senderId, String(alice._id));
  assert.equal(r.body.message.text, "Hi, where should I wait?");
  const saved = await Message.findById(r.body.message.id);
  assert.ok(saved.sender.equals(alice._id));
  assert.ok(saved.createdAt instanceof Date);
});

test("message text is validated: empty and over-limit messages are rejected", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  assert.equal((await call("POST", `/api/conversations/${id}/messages`, alice, { text: "   " })).status, 400);
  assert.equal((await call("POST", `/api/conversations/${id}/messages`, alice, { text: "x".repeat(2001) })).status, 400);
  assert.equal((await call("POST", `/api/conversations/${id}/messages`, alice, { text: 42 })).status, 400);
  assert.equal((await call("POST", `/api/conversations/${id}/messages`, alice, { text: "x".repeat(2000) })).status, 201);
});

test("retries with the same clientId store one message", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  const a = await json(await call("POST", `/api/conversations/${id}/messages`, alice, { text: "once", clientId: "abc-1" }));
  const b = await json(await call("POST", `/api/conversations/${id}/messages`, alice, { text: "once", clientId: "abc-1" }));
  assert.equal(a.status, 201); assert.equal(b.status, 200);
  assert.equal(a.body.message.id, b.body.message.id);
  assert.equal(await Message.countDocuments({ conversation: id }), 1);
});

test("unread counts, read receipts and notification marking work", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  for (const t of ["one", "two", "three"]) await call("POST", `/api/conversations/${id}/messages`, alice, { text: t });
  let d = (await json(await call("GET", "/api/conversations", driver))).body;
  assert.equal(d.conversations[0].unreadCount, 3);
  assert.equal(d.conversations[0].lastMessage.text, "three");
  assert.equal(d.unreadCount, 3);
  assert.equal((await json(await call("GET", "/api/conversations", alice))).body.conversations[0].unreadCount, 0);
  assert.equal((await json(await call("GET", "/api/conversations/unread-count", driver))).body.unreadCount, 3);

  let a = (await json(await call("GET", `/api/conversations/${id}/messages`, alice))).body;
  assert.equal(a.conversation.otherLastReadAt, null);
  assert.equal((await call("PATCH", `/api/conversations/${id}/read`, driver)).status, 200);
  d = (await json(await call("GET", "/api/conversations", driver))).body;
  assert.equal(d.conversations[0].unreadCount, 0);
  a = (await json(await call("GET", `/api/conversations/${id}/messages`, alice))).body;
  assert.ok(new Date(a.conversation.otherLastReadAt) >= new Date(a.messages.at(-1).createdAt));
  assert.equal(await Notification.countDocuments({ recipient: driver._id, type: "message_received", isRead: false }), 0);
});

test("one unread notification per conversation for the recipient, never for the sender", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  for (const t of ["a", "b", "c"]) await call("POST", `/api/conversations/${id}/messages`, alice, { text: t });
  assert.equal(await Notification.countDocuments({ recipient: driver._id, type: "message_received" }), 1);
  assert.equal(await Notification.countDocuments({ recipient: alice._id, type: "message_received" }), 0);
  const n = await Notification.findOne({ recipient: driver._id });
  assert.ok(n.relatedBooking.equals(booking._id));
  await call("PATCH", `/api/conversations/${id}/read`, driver);
  await call("POST", `/api/conversations/${id}/messages`, alice, { text: "d" });
  assert.equal(await Notification.countDocuments({ recipient: driver._id, type: "message_received" }), 2);
});

test("pagination returns bounded pages in order with a cursor", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  const conv = await Conversation.findById(id);
  const t0 = Date.now() - 100000;
  for (let i = 0; i < 75; i++) await new Message({ conversation: conv._id, sender: i % 2 ? driver._id : alice._id, text: `m${i}`, createdAt: new Date(t0 + i * 1000) }).save();
  const p1 = (await json(await call("GET", `/api/conversations/${id}/messages?limit=500`, alice))).body;
  assert.equal(p1.messages.length, 50);
  assert.equal(p1.messages.at(-1).text, "m74");
  assert.equal(p1.hasMore, true);
  const p2 = (await json(await call("GET", `/api/conversations/${id}/messages?limit=50&before=${p1.nextBefore}`, alice))).body;
  assert.equal(p2.messages.length, 25);
  assert.equal(p2.messages[0].text, "m0");
  assert.equal(p2.messages.at(-1).text, "m24");
  assert.equal(p2.hasMore, false);
  const def = (await json(await call("GET", `/api/conversations/${id}/messages`, alice))).body;
  assert.equal(def.messages.length, 30);
});

test("completed bookings keep history read-only; cancelled bookings block new messages", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  await call("POST", `/api/conversations/${id}/messages`, alice, { text: "see you" });
  for (const status of ["completed", "cancelled"]) {
    await Booking.collection.updateOne({ _id: booking._id }, { $set: { status } });
    const r = await json(await call("GET", `/api/conversations/${id}/messages`, alice));
    assert.equal(r.status, 200);
    assert.equal(r.body.messages.length, 1);
    assert.equal(r.body.conversation.canSend, false);
    assert.equal((await call("POST", `/api/conversations/${id}/messages`, alice, { text: "more" })).status, 403);
    assert.equal((await open(alice, booking)).status, 200, "existing history stays reachable");
  }
});

test("CSRF origin check applies to cookie-authenticated chat writes", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  const res = await fetch(`${base}/api/conversations/${id}/messages`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example", Cookie: `raahi_token=${signToken(alice._id)}` },
    body: JSON.stringify({ text: "csrf" }),
  });
  assert.equal(res.status, 403);
  assert.equal(await Message.countDocuments({}), 0);
});

test("socket connections require a valid session and an allowed origin", async () => {
  await assert.rejects(connected(socketFor(null)), /unauthorized/);
  await assert.rejects(connected(connectSocket(base, { transports: ["websocket"], reconnection: false, forceNew: true, auth: { token: "bad.token.value" } })), /unauthorized/);
  const evil = connectSocket(base, { transports: ["websocket"], reconnection: false, forceNew: true, extraHeaders: { Cookie: `raahi_token=${signToken(alice._id)}`, Origin: "https://evil.example" } });
  await assert.rejects(connected(evil), /origin_not_allowed/);
  const good = connectSocket(base, { transports: ["websocket"], reconnection: false, forceNew: true, extraHeaders: { Cookie: `raahi_token=${signToken(alice._id)}`, Origin: ORIGIN } });
  await connected(good);
  good.close();
});

test("real-time delivery, typing and read events reach only participants", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  const sa = socketFor(alice), sd = socketFor(driver), sb = socketFor(bob);
  await Promise.all([connected(sa), connected(sd), connected(sb)]);
  let bobGot = 0;
  sb.on("message:new", () => bobGot++); sb.on("typing", () => bobGot++);

  const typing = nextEvent(sd, "typing");
  sa.emit("typing", { conversationId: id, typing: true });
  assert.equal((await typing).userId, String(alice._id));

  const incoming = nextEvent(sd, "message:new");
  const ack = await new Promise((r) => sa.emit("message:send", { conversationId: id, text: "On my way", senderId: String(driver._id) }, r));
  assert.equal(ack.ok, true);
  const evt = await incoming;
  assert.equal(evt.message.text, "On my way");
  assert.equal(evt.message.senderId, String(alice._id));
  assert.equal(evt.message.mine, false);
  assert.equal(await Message.countDocuments({ conversation: id }), 1);

  const viaRest = nextEvent(sa, "message:new");
  await call("POST", `/api/conversations/${id}/messages`, driver, { text: "Great" });
  assert.equal((await viaRest).message.text, "Great");

  const read = nextEvent(sd, "conversation:read");
  await new Promise((r) => sa.emit("conversation:read", { conversationId: id }, r));
  assert.equal((await read).readerId, String(alice._id));

  const denied = await new Promise((r) => sb.emit("message:send", { conversationId: id, text: "intrude" }, r));
  assert.equal(denied.ok, false); assert.equal(denied.status, 404);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(bobGot, 0);
  for (const s of [sa, sd, sb]) s.close();
});

test("socket client can reconnect and keep receiving messages", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  const sd = connectSocket(base, { transports: ["websocket"], forceNew: true, reconnectionDelay: 50, auth: { token: signToken(driver._id) } });
  await connected(sd);
  sd.io.engine.close();
  await nextEvent(sd.io, "reconnect", 3000);
  const incoming = nextEvent(sd, "message:new");
  await call("POST", `/api/conversations/${id}/messages`, alice, { text: "after reconnect" });
  assert.equal((await incoming).message.text, "after reconnect");
  sd.close();
});

test("admins see report metadata only and must give an audited reason to review messages", async () => {
  const { booking } = await makeBooking();
  const id = await openId(alice, booking);
  await call("POST", `/api/conversations/${id}/messages`, driver, { text: "private detail" });
  assert.equal((await call("POST", `/api/conversations/${id}/report`, bob, { reason: "Not my chat at all" })).status, 404);
  assert.equal((await call("POST", `/api/conversations/${id}/report`, alice, { reason: "short" })).status, 400);
  assert.equal((await call("POST", `/api/conversations/${id}/report`, alice, { reason: "Driver was abusive in chat" })).status, 201);
  assert.equal((await call("POST", `/api/conversations/${id}/report`, alice, { reason: "Driver was abusive in chat" })).status, 200);

  assert.equal((await call("GET", "/api/admin/conversation-reports", alice)).status, 403);
  const list = await json(await call("GET", "/api/admin/conversation-reports", admin));
  assert.equal(list.body.total, 1);
  assert.doesNotMatch(JSON.stringify(list.body), /private detail/);
  const reportId = list.body.items[0].id;
  assert.equal((await call("POST", `/api/admin/conversation-reports/${reportId}/review`, admin, {})).status, 400);
  assert.equal(await AuditLog.countDocuments({ action: "conversation_reviewed" }), 0);
  const rev = await json(await call("POST", `/api/admin/conversation-reports/${reportId}/review`, admin, { reason: "Investigating abuse report" }));
  assert.equal(rev.status, 200);
  assert.equal(rev.body.messages[0].text, "private detail");
  const log = await AuditLog.findOne({ action: "conversation_reviewed" });
  assert.ok(log.actor.equals(admin._id)); assert.equal(String(log.target), id); assert.equal(log.metadata.reason, "Investigating abuse report");
  assert.equal((await call("PATCH", `/api/admin/conversation-reports/${reportId}/resolve`, admin, { reason: "Warned the driver by email" })).status, 200);
  assert.equal((await ConversationReport.findById(reportId)).status, "resolved");
});
