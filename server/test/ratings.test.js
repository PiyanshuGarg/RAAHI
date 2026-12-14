const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-ratings-suite-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const Booking = require("../src/models/Booking");
const Notification = require("../src/models/Notification");
const AuditLog = require("../src/models/AuditLog");
const Rating = require("../src/models/Rating");
const RatingReport = require("../src/models/RatingReport");
const { signToken } = require("../src/utils/jwt");

let replset, server, base, driver, otherDriver, alice, bob, adminUser;
const ORIGIN = { Origin: "http://localhost:8080" };
const auth = (u) => ({ Authorization: `Bearer ${signToken(u._id)}` });
const call = (method, path, user, body, extra = {}) => fetch(`${base}${path}`, {
  method, headers: { "Content-Type": "application/json", ...ORIGIN, ...(user ? auth(user) : {}), ...extra },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const json = async (res) => ({ status: res.status, body: await res.json() });
const CHD = { id: "chandigarh", name: "Chandigarh", region: "Chandigarh, India", coords: [76.7794, 30.7333] };
const LDH = { id: "ludhiana", name: "Ludhiana", region: "Punjab, India", coords: [75.8573, 30.901] };
const dayOffset = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
let refN = 0;

async function makeRide(owner, over = {}) {
  return new Ride({
    driver: owner._id, type: "intercity", origin: CHD, destination: LDH, date: dayOffset(-1), departure: "09:00",
    route: { geometry: [CHD.coords, LDH.coords], distanceKm: 100, durationMin: 120, isSample: true },
    pricePerSeat: 220, seatsTotal: 4, seatsAvailable: 3, status: "completed", ...over,
  }).save();
}
async function makeBooking(passenger, ride, status = "completed") {
  return new Booking({ reference: `RAH-T${++refN}`, ride: ride._id, passenger: passenger._id, driver: ride.driver, seats: 1, total: 220, status }).save();
}
const rate = (user, booking, rating = 5, comment) => call("POST", "/api/ratings", user, { bookingId: String(booking._id), rating, ...(comment !== undefined ? { comment } : {}) });

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(replset.getUri());
  await Promise.all([User, Ride, Booking, Notification, AuditLog, Rating, RatingReport].map((m) => m.createCollection()));
  await Promise.all([Rating.createIndexes(), RatingReport.createIndexes(), Notification.createIndexes()]);
  const mk = (name, email, role) => new User({ name, email, password: "Password123!", role }).save();
  [driver, otherDriver, alice, bob, adminUser] = await Promise.all([
    mk("Dev Driver", "dev@example.com", "driver"), mk("Other Driver", "other@example.com", "driver"),
    mk("Alice Sharma", "alice@example.com", "passenger"), mk("Bob", "bob@example.com", "passenger"), mk("Ada Admin", "ada@example.com", "admin"),
  ]);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await replset?.stop(); });
beforeEach(async () => {
  for (const m of [Booking, Ride, Rating, RatingReport, Notification]) await m.collection.deleteMany({});
  await User.collection.updateMany({}, { $set: { rating: 0, ratingCount: 0 } });
});

test("passenger reviews a completed booking; reviewer/reviewee come from the server", async () => {
  const ride = await makeRide(driver);
  const b = await makeBooking(alice, ride);
  const res = await call("POST", "/api/ratings", alice, { bookingId: String(b._id), rating: 4, comment: "  Smooth   drive ", reviewee: String(otherDriver._id), reviewer: String(bob._id) });
  const { status, body } = await json(res);
  assert.equal(status, 201);
  assert.equal(body.rating.rating, 4);
  assert.equal(body.rating.comment, "Smooth drive");
  assert.equal(body.rating.reviewerName, "Alice S.");
  assert.equal(JSON.stringify(body).includes("alice@example.com"), false);
  const saved = await Rating.findOne({ booking: b._id });
  assert.ok(saved.reviewer.equals(alice._id));
  assert.ok(saved.reviewee.equals(driver._id));
  assert.deepEqual(body.summary, { count: 1, average: 4, distribution: { 5: 0, 4: 1, 3: 0, 2: 0, 1: 0 } });
});

for (const status of ["pending", "confirmed", "cancelled", "rejected"]) {
  test(`passenger cannot review a ${status} booking`, async () => {
    const ride = await makeRide(driver, status === "confirmed" || status === "pending" ? { status: "scheduled", date: dayOffset(2) } : {});
    const b = await makeBooking(alice, ride, status);
    assert.equal((await rate(alice, b)).status, 409);
    assert.equal(await Rating.countDocuments({}), 0);
  });
}

test("a driver cannot review their own ride and another passenger's booking is not found", async () => {
  const ride = await makeRide(driver);
  const b = await makeBooking(alice, ride);
  assert.equal((await rate(driver, b)).status, 404);
  assert.equal((await rate(bob, b)).status, 404);
  assert.equal(await Rating.countDocuments({}), 0);
});

test("duplicate reviews are rejected", async () => {
  const b = await makeBooking(alice, await makeRide(driver));
  assert.equal((await rate(alice, b, 5)).status, 201);
  const dup = await json(await rate(alice, b, 1));
  assert.equal(dup.status, 409);
  assert.equal(await Rating.countDocuments({}), 1);
});

test("ratings outside 1–5 and non-integers are rejected", async () => {
  const b = await makeBooking(alice, await makeRide(driver));
  for (const r of [0, 6, 4.5, "5", null, -1]) assert.equal((await rate(alice, b, r)).status, 400, String(r));
  assert.equal(await Rating.countDocuments({}), 0);
});

test("empty comments are omitted; oversized or markup comments are rejected", async () => {
  const ride = await makeRide(driver);
  const b1 = await makeBooking(alice, ride);
  assert.equal((await rate(alice, b1, 5, "x".repeat(1001))).status, 400);
  assert.equal((await rate(alice, b1, 5, "<script>alert(1)</script>")).status, 400);
  assert.equal((await rate(alice, b1, 5, 42)).status, 400);
  const ok = await json(await rate(alice, b1, 5, "   \n  "));
  assert.equal(ok.status, 201);
  assert.equal(ok.body.rating.comment, "");
});

test("driver average and distribution are calculated exactly", async () => {
  const ride = await makeRide(driver);
  const people = [alice, bob];
  const extra = await Promise.all([1, 2, 3].map((i) => new User({ name: `P${i}`, email: `p${i}@example.com`, password: "Password123!", role: "passenger" }).save()));
  const scores = [5, 4, 4, 5, 3];
  const all = [...people, ...extra];
  for (let i = 0; i < scores.length; i++) assert.equal((await rate(all[i], await makeBooking(all[i], ride), scores[i])).status, 201);
  const { body } = await json(await call("GET", `/api/ratings/driver/${driver._id}/summary`));
  assert.deepEqual(body.summary, { count: 5, average: 4.2, distribution: { 5: 2, 4: 2, 3: 1, 2: 0, 1: 0 } });
  const u = await User.findById(driver._id);
  assert.equal(u.rating, 4.2);
  assert.equal(u.ratingCount, 5);
});

test("drivers with no reviews have an empty summary, not a default rating", async () => {
  const { body } = await json(await call("GET", `/api/ratings/driver/${otherDriver._id}/summary`));
  assert.deepEqual(body.summary, { count: 0, average: null, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } });
});

test("driver reviews paginate and sort", async () => {
  const ride = await makeRide(driver);
  const users = await Promise.all([0, 1, 2, 3, 4].map((i) => new User({ name: `Pg${i}`, email: `pg${i}@example.com`, password: "Password123!", role: "passenger" }).save()));
  for (let i = 0; i < 5; i++) await rate(users[i], await makeBooking(users[i], ride), i + 1);
  const p1 = (await json(await call("GET", `/api/ratings/driver/${driver._id}?page=1&limit=2&sort=highest`))).body;
  const p3 = (await json(await call("GET", `/api/ratings/driver/${driver._id}?page=3&limit=2&sort=highest`))).body;
  assert.deepEqual(p1.ratings.map((r) => r.rating), [5, 4]);
  assert.equal(p1.total, 5);
  assert.equal(p1.hasMore, true);
  assert.deepEqual(p3.ratings.map((r) => r.rating), [1]);
  assert.equal(p3.hasMore, false);
});

test("private endpoints require a session and cross-origin writes are blocked", async () => {
  const b = await makeBooking(alice, await makeRide(driver));
  assert.equal((await rate(null, b)).status, 401);
  assert.equal((await call("GET", "/api/ratings/my-reviews")).status, 401);
  assert.equal((await call("GET", `/api/ratings/booking/${b._id}`)).status, 401);
  assert.equal((await call("GET", `/api/ratings/booking/${b._id}`, bob)).status, 404);
  const evil = await fetch(`${base}/api/ratings`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example", Cookie: `raahi_token=${signToken(alice._id)}` }, body: JSON.stringify({ bookingId: String(b._id), rating: 5 }) });
  assert.equal(evil.status, 403);
  assert.equal(await Rating.countDocuments({}), 0);
});

test("booking review lookup reports eligibility and the existing review", async () => {
  const b = await makeBooking(alice, await makeRide(driver));
  assert.deepEqual((await json(await call("GET", `/api/ratings/booking/${b._id}`, alice))).body, { rating: null, eligible: true });
  await rate(alice, b, 5, "Great");
  const after2 = (await json(await call("GET", `/api/ratings/booking/${b._id}`, alice))).body;
  assert.equal(after2.eligible, false);
  assert.equal(after2.rating.comment, "Great");
});

test("concurrent submissions create exactly one review and correct aggregate", async () => {
  const b = await makeBooking(alice, await makeRide(driver));
  const results = await Promise.all(Array.from({ length: 6 }, () => rate(alice, b, 5).then((r) => r.status)));
  assert.equal(results.filter((s) => s === 201).length, 1);
  assert.ok(results.every((s) => s === 201 || s === 409), results.join(","));
  assert.equal(await Rating.countDocuments({}), 1);
  assert.equal(await Notification.countDocuments({ type: "review_received" }), 1);
  assert.equal((await User.findById(driver._id)).ratingCount, 1);
});

test("concurrent reviews from different passengers keep the aggregate consistent", async () => {
  const ride = await makeRide(driver);
  const [b1, b2] = [await makeBooking(alice, ride), await makeBooking(bob, ride)];
  const s = await Promise.all([rate(alice, b1, 5), rate(bob, b2, 2)]);
  assert.deepEqual(s.map((r) => r.status), [201, 201]);
  const u = await User.findById(driver._id);
  assert.equal(u.ratingCount, 2);
  assert.equal(u.rating, 3.5);
});

test("review notifications are created only after successful submission", async () => {
  const ride = await makeRide(driver);
  const pending = await makeBooking(alice, await makeRide(driver, { status: "scheduled", date: dayOffset(2) }), "pending");
  await rate(alice, pending, 5);
  assert.equal(await Notification.countDocuments({ type: "review_received" }), 0);
  const b = await makeBooking(alice, ride);
  await rate(alice, b, 5);
  await rate(alice, b, 5);
  const notes = await Notification.find({ type: "review_received" });
  assert.equal(notes.length, 1);
  assert.ok(notes[0].recipient.equals(driver._id));
});

test("admin moderation is protected; hide/restore keeps the record, updates aggregate and audits", async () => {
  const ride = await makeRide(driver);
  await rate(alice, await makeBooking(alice, ride), 1, "Bad words here");
  await rate(bob, await makeBooking(bob, ride), 5);
  const review = await Rating.findOne({ reviewer: alice._id });
  const path = `/api/admin/reviews/${review._id}/hide`;
  assert.equal((await call("PATCH", path, null, { reason: "Abusive" })).status, 401);
  assert.equal((await call("PATCH", path, alice, { reason: "Abusive" })).status, 403);
  assert.equal((await call("PATCH", path, driver, { reason: "Abusive" })).status, 403);
  assert.equal((await call("GET", "/api/admin/reviews", bob)).status, 403);
  assert.equal((await call("PATCH", path, adminUser, {})).status, 400);

  assert.equal((await call("PATCH", path, adminUser, { reason: "Abusive language" })).status, 200);
  const hidden = await Rating.findById(review._id);
  assert.equal(hidden.status, "hidden");
  assert.equal(hidden.rating, 1);
  assert.equal(hidden.comment, "Bad words here");
  assert.equal((await User.findById(driver._id)).rating, 5);
  const pub = (await json(await call("GET", `/api/ratings/driver/${driver._id}`))).body;
  assert.equal(pub.total, 1);
  assert.equal((await call("PATCH", path, adminUser, { reason: "again" })).status, 409);

  assert.equal((await call("PATCH", `/api/admin/reviews/${review._id}/restore`, adminUser, { reason: "Appeal accepted" })).status, 200);
  assert.equal((await User.findById(driver._id)).rating, 3);
  const logs = await AuditLog.find({ target: review._id }).sort({ createdAt: 1 });
  assert.deepEqual(logs.map((l) => [l.action, l.metadata.reason]), [["review_hidden", "Abusive language"], ["review_restored", "Appeal accepted"]]);
  const list = (await json(await call("GET", "/api/admin/reviews?q=bad", adminUser))).body;
  assert.equal(list.total, 1);
  assert.equal(list.items[0].moderation.length, 2);
});

test("users can report others' reviews once; reported filter shows them", async () => {
  const ride = await makeRide(driver);
  await rate(alice, await makeBooking(alice, ride), 2, "Meh");
  const review = await Rating.findOne({});
  assert.equal((await call("POST", `/api/ratings/${review._id}/report`, alice, { reason: "mine" })).status, 403);
  assert.equal((await call("POST", `/api/ratings/${review._id}/report`, driver, { reason: "Unfair review" })).status, 201);
  assert.equal((await call("POST", `/api/ratings/${review._id}/report`, driver, { reason: "Unfair review" })).status, 409);
  assert.equal((await Rating.findById(review._id)).reportCount, 1);
  const list = (await json(await call("GET", "/api/admin/reviews?status=reported", adminUser))).body;
  assert.equal(list.total, 1);
});

test("rides complete only by the owning driver after departure; confirmed bookings become reviewable", async () => {
  const future = await makeRide(driver, { status: "scheduled", date: dayOffset(2) });
  assert.equal((await call("POST", `/api/bookings/ride/${future._id}/complete`, driver)).status, 409);
  const past = await makeRide(driver, { status: "scheduled" });
  const confirmed = await makeBooking(alice, past, "confirmed");
  const cancelled = await makeBooking(bob, past, "cancelled");
  assert.equal((await call("POST", `/api/bookings/ride/${past._id}/complete`, otherDriver)).status, 404);
  assert.equal((await call("POST", `/api/bookings/ride/${past._id}/complete`, alice)).status, 403);
  const { status, body } = await json(await call("POST", `/api/bookings/ride/${past._id}/complete`, driver));
  assert.equal(status, 200);
  assert.equal(body.completedBookings, 1);
  assert.equal((await Booking.findById(confirmed._id)).status, "completed");
  assert.equal((await Booking.findById(cancelled._id)).status, "cancelled");
  assert.equal((await call("POST", `/api/bookings/ride/${past._id}/complete`, driver)).status, 409);
  assert.equal(await Notification.countDocuments({ type: "ride_completed", recipient: alice._id }), 1);
  assert.equal((await rate(alice, confirmed, 5)).status, 201);
  assert.equal((await rate(bob, cancelled, 5)).status, 409);
});

test("submission fails closed when the unique review index is missing", async () => {
  const b = await makeBooking(alice, await makeRide(driver));
  await Rating.collection.dropIndex("booking_1_reviewer_1");
  try { assert.equal((await rate(alice, b)).status, 503); }
  finally { await Rating.createIndexes(); }
});
