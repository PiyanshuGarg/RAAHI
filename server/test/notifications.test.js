const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-notifications-suite";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const Booking = require("../src/models/Booking");
const Notification = require("../src/models/Notification");
const { signToken } = require("../src/utils/jwt");

let replset, server, base, driver, alice, bob;
const ORIGIN = { Origin: "http://localhost:8080" };
const call = (method, path, user, body) => fetch(`${base}${path}`, {
  method, headers: { "Content-Type": "application/json", ...ORIGIN, ...(user ? { Authorization: `Bearer ${signToken(user._id)}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const json = async (res) => ({ status: res.status, body: await res.json() });
const CHD = { id: "chandigarh", name: "Chandigarh", region: "Chandigarh, India", coords: [76.7794, 30.7333] };
const LDH = { id: "ludhiana", name: "Ludhiana", region: "Punjab, India", coords: [75.8573, 30.901] };
const dayAfter = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const makeRide = (over = {}) => new Ride({
  driver: driver._id, type: "intercity", origin: CHD, destination: LDH, date: dayAfter(2), departure: "09:00",
  route: { geometry: [CHD.coords, LDH.coords], distanceKm: 100, durationMin: 120, isSample: true },
  pricePerSeat: 220, seatsTotal: 4, seatsAvailable: 4, status: "scheduled", ...over,
}).save();
const book = async (user, ride, seats = 1) => json(await call("POST", "/api/bookings", user, { rideId: String(ride._id), seats }));
const typesFor = async (user) => (await Notification.find({ recipient: user._id }).sort({ createdAt: 1 })).map((n) => n.type);

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(replset.getUri());
  await Promise.all([User, Ride, Booking, Notification].map((m) => m.createCollection()));
  await Notification.syncIndexes();
  const mk = (name, email, role) => new User({ name, email, password: "Password123!", role }).save();
  [driver, alice, bob] = await Promise.all([mk("Dev Driver", "dev@example.com", "driver"), mk("Alice", "alice@example.com", "passenger"), mk("Bob", "bob@example.com", "passenger")]);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await replset?.stop(); });
beforeEach(async () => { await Promise.all([Booking, Ride, Notification].map((m) => m.collection.deleteMany({}))); });

test("booking request notifies passenger and driver", async () => {
  const ride = await makeRide();
  const { status, body } = await book(alice, ride);
  assert.equal(status, 201);
  assert.deepEqual(await typesFor(alice), ["booking_requested"]);
  assert.deepEqual(await typesFor(driver), ["booking_request_received"]);
  const n = await Notification.findOne({ recipient: driver._id });
  assert.equal(String(n.relatedBooking), body.booking.id);
  assert.equal(String(n.relatedRide), String(ride._id));
  assert.match(n.message, /Alice requested 1 seat/);
  assert.doesNotMatch(n.message, /alice@example\.com/);
});

test("accept notifies passenger with booking_confirmed", async () => {
  const ride = await makeRide();
  const { body } = await book(alice, ride);
  assert.equal((await call("PATCH", `/api/bookings/${body.booking.id}/accept`, driver)).status, 200);
  assert.deepEqual(await typesFor(alice), ["booking_requested", "booking_confirmed"]);
});

test("reject notifies passenger with booking_rejected", async () => {
  const ride = await makeRide();
  const { body } = await book(alice, ride);
  assert.equal((await call("PATCH", `/api/bookings/${body.booking.id}/reject`, driver)).status, 200);
  assert.deepEqual(await typesFor(alice), ["booking_requested", "booking_rejected"]);
});

test("passenger cancellation notifies passenger and driver", async () => {
  const ride = await makeRide();
  const { body } = await book(alice, ride);
  assert.equal((await call("POST", `/api/bookings/${body.booking.id}/cancel`, alice)).status, 200);
  assert.deepEqual(await typesFor(alice), ["booking_requested", "booking_cancelled"]);
  assert.deepEqual(await typesFor(driver), ["booking_request_received", "booking_cancelled"]);
});

test("driver ride cancellation notifies passengers with active bookings only", async () => {
  const ride = await makeRide();
  const a = await book(alice, ride);
  const b = await book(bob, ride);
  await call("PATCH", `/api/bookings/${b.body.booking.id}/reject`, driver);
  assert.equal((await call("POST", `/api/rides/${ride._id}/cancel`, driver)).status, 200);
  assert.equal((await call("POST", `/api/rides/${ride._id}/cancel`, driver)).status, 200); // retry
  assert.deepEqual(await typesFor(alice), ["booking_requested", "ride_cancelled"]);
  assert.deepEqual(await typesFor(bob), ["booking_requested", "booking_rejected"]);
  assert.ok(a.body.booking.id);
});

test("failed bookings create no notifications", async () => {
  const ride = await makeRide({ seatsAvailable: 1 });
  assert.equal((await book(alice, ride, 3)).status, 409);
  assert.equal((await book(driver, ride)).status, 403);
  const cancelled = await makeRide({ status: "cancelled" });
  assert.equal((await book(alice, cancelled)).status, 409);
  assert.equal(await Notification.countDocuments(), 0);
});

test("duplicate and repeated requests do not duplicate notifications", async () => {
  const ride = await makeRide();
  const results = await Promise.all([book(alice, ride), book(alice, ride), book(alice, ride)]);
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  const { body } = results.find((r) => r.status === 201);
  await call("PATCH", `/api/bookings/${body.booking.id}/accept`, driver);
  assert.equal((await call("PATCH", `/api/bookings/${body.booking.id}/accept`, driver)).status, 409);
  assert.deepEqual(await typesFor(alice), ["booking_requested", "booking_confirmed"]);
  assert.deepEqual(await typesFor(driver), ["booking_request_received"]);
});

test("list returns only own notifications, newest first, with unread count and pagination", async () => {
  const ride = await makeRide();
  const { body } = await book(alice, ride);
  await call("PATCH", `/api/bookings/${body.booking.id}/accept`, driver);
  await book(bob, ride);
  const res = await json(await call("GET", "/api/notifications?limit=1", alice));
  assert.equal(res.status, 200);
  assert.equal(res.body.unreadCount, 2);
  assert.equal(res.body.total, 2);
  assert.equal(res.body.hasMore, true);
  assert.equal(res.body.notifications[0].type, "booking_confirmed");
  const page2 = await json(await call("GET", "/api/notifications?limit=1&page=2", alice));
  assert.equal(page2.body.notifications[0].type, "booking_requested");
  assert.equal((await json(await call("GET", "/api/notifications/unread-count", bob))).body.unreadCount, 1);
  assert.equal((await json(await call("GET", "/api/notifications/unread-count", driver))).body.unreadCount, 2);
});

test("users cannot mark another user's notification as read", async () => {
  const ride = await makeRide();
  await book(alice, ride);
  const n = await Notification.findOne({ recipient: alice._id });
  assert.equal((await call("PATCH", `/api/notifications/${n._id}/read`, bob)).status, 404);
  assert.equal((await Notification.findById(n._id)).isRead, false);
  const ok = await json(await call("PATCH", `/api/notifications/${n._id}/read`, alice));
  assert.equal(ok.status, 200);
  assert.equal(ok.body.notification.isRead, true);
  assert.equal(ok.body.unreadCount, 0);
  assert.equal((await call("PATCH", "/api/notifications/bad/read", alice)).status, 400);
});

test("read-all affects only the authenticated user", async () => {
  const ride = await makeRide();
  await book(alice, ride);
  await book(bob, ride);
  const res = await json(await call("PATCH", "/api/notifications/read-all", alice));
  assert.equal(res.body.updated, 1);
  assert.equal(await Notification.countDocuments({ recipient: alice._id, isRead: false }), 0);
  assert.equal(await Notification.countDocuments({ recipient: bob._id, isRead: false }), 1);
  assert.equal(await Notification.countDocuments({ recipient: driver._id, isRead: false }), 2);
});

test("unauthenticated and cross-origin requests are rejected", async () => {
  for (const [m, p] of [["GET", "/api/notifications"], ["GET", "/api/notifications/unread-count"], ["PATCH", "/api/notifications/read-all"]]) {
    assert.equal((await call(m, p, null)).status, 401, p);
  }
  const res = await fetch(`${base}/api/notifications/read-all`, { method: "PATCH", headers: { Origin: "http://evil.example", Authorization: `Bearer ${signToken(alice._id)}` } });
  assert.equal(res.status, 403);
});
