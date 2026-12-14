const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-bookings-suite-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const Booking = require("../src/models/Booking");
const { signToken } = require("../src/utils/jwt");

let replset, server, base, driver, otherDriver, alice, bob;
const ORIGIN = { Origin: "http://localhost:8080" };
const auth = (u) => ({ Authorization: `Bearer ${signToken(u._id)}` });
const call = (method, path, user, body) => fetch(`${base}${path}`, {
  method, headers: { "Content-Type": "application/json", ...ORIGIN, ...(user ? auth(user) : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const json = async (res) => ({ status: res.status, body: await res.json() });

const CHD = { id: "chandigarh", name: "Chandigarh", region: "Chandigarh, India", coords: [76.7794, 30.7333] };
const LDH = { id: "ludhiana", name: "Ludhiana", region: "Punjab, India", coords: [75.8573, 30.901] };
const dayAfter = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

async function makeRide(owner, over = {}) {
  return new Ride({
    driver: owner._id, type: "intercity", origin: CHD, destination: LDH, date: dayAfter(2), departure: "09:00",
    route: { geometry: [CHD.coords, LDH.coords], distanceKm: 100, durationMin: 120, isSample: true },
    pricePerSeat: 220, seatsTotal: 4, seatsAvailable: 4, status: "scheduled", ...over,
  }).save();
}
const book = (user, ride, seats = 1, extra = {}) => call("POST", "/api/bookings", user, { rideId: String(ride._id), seats, ...extra });
const seatsOf = async (ride) => (await Ride.findById(ride._id)).seatsAvailable;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(replset.getUri());
  await Promise.all([User, Ride, Booking].map((m) => m.createCollection()));
  const mk = (name, email, role) => new User({ name, email, password: "Password123!", role }).save();
  [driver, otherDriver, alice, bob] = await Promise.all([
    mk("Dev Driver", "dev@example.com", "driver"), mk("Other Driver", "other@example.com", "driver"),
    mk("Alice", "alice@example.com", "passenger"), mk("Bob", "bob@example.com", "passenger"),
  ]);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await replset?.stop(); });
beforeEach(async () => { await Booking.collection.deleteMany({}); await Ride.collection.deleteMany({}); });

test("passenger creates a pending booking with server-calculated price and no seat deduction", async () => {
  const ride = await makeRide(driver);
  const { status, body } = await json(await book(alice, ride, 2, { total: 1, price: 1, passenger: String(bob._id) }));
  assert.equal(status, 201);
  assert.equal(body.booking.status, "pending");
  assert.equal(body.booking.total, 440);
  assert.equal(body.booking.mine, true);
  assert.match(body.booking.reference, /^RAH-[A-F0-9]{10}$/);
  const saved = await Booking.findById(body.booking.id);
  assert.ok(saved.passenger.equals(alice._id));
  assert.ok(saved.driver.equals(driver._id));
  assert.equal(await seatsOf(ride), 4);
});

test("unauthenticated users cannot book", async () => {
  const ride = await makeRide(driver);
  assert.equal((await book(null, ride)).status, 401);
});

test("drivers cannot book (including their own ride)", async () => {
  const ride = await makeRide(driver);
  assert.equal((await book(driver, ride)).status, 403);
});

test("invalid seat counts and IDs are rejected", async () => {
  const ride = await makeRide(driver, { seatsAvailable: 2 });
  for (const seats of [0, -1, 1.5, "2", 7]) assert.equal((await book(alice, ride, seats)).status, 400, String(seats));
  assert.equal((await book(alice, ride, 3)).status, 409);
  assert.equal((await call("POST", "/api/bookings", alice, { rideId: "nope", seats: 1 })).status, 400);
  assert.equal((await call("PATCH", "/api/bookings/xyz/accept", driver)).status, 400);
});

test("duplicate active requests are prevented, including simultaneous ones", async () => {
  const ride = await makeRide(driver);
  const results = await Promise.all([book(alice, ride), book(alice, ride), book(alice, ride)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal(await Booking.countDocuments({ passenger: alice._id }), 1);
});

test("cancelled or departed rides cannot receive bookings", async () => {
  const cancelled = await makeRide(driver, { status: "cancelled" });
  assert.equal((await book(alice, cancelled)).status, 409);
  const past = await makeRide(driver, { date: dayAfter(-2) });
  assert.equal((await book(alice, past)).status, 409);
});

test("passengers cannot accept or reject; other drivers get 404", async () => {
  const ride = await makeRide(driver);
  const { body } = await json(await book(alice, ride));
  assert.equal((await call("PATCH", `/api/bookings/${body.booking.id}/accept`, alice)).status, 403);
  assert.equal((await call("PATCH", `/api/bookings/${body.booking.id}/reject`, bob)).status, 403);
  assert.equal((await call("PATCH", `/api/bookings/${body.booking.id}/accept`, otherDriver)).status, 404);
  assert.equal((await Booking.findById(body.booking.id)).status, "pending");
});

test("owner driver accepts: booking confirmed and exact seats deducted", async () => {
  const ride = await makeRide(driver);
  const { body } = await json(await book(alice, ride, 3));
  const res = await json(await call("PATCH", `/api/bookings/${body.booking.id}/accept`, driver));
  assert.equal(res.status, 200);
  assert.equal(res.body.booking.status, "confirmed");
  assert.equal(await seatsOf(ride), 1);
});

test("owner driver rejects: no seats consumed; rejected cannot be accepted later", async () => {
  const ride = await makeRide(driver);
  const { body } = await json(await book(alice, ride, 2));
  const res = await json(await call("PATCH", `/api/bookings/${body.booking.id}/reject`, driver));
  assert.equal(res.body.booking.status, "rejected");
  assert.equal(await seatsOf(ride), 4);
  assert.equal((await call("PATCH", `/api/bookings/${body.booking.id}/accept`, driver)).status, 409);
  assert.equal(await seatsOf(ride), 4);
  // A rejected request no longer blocks a fresh one.
  assert.equal((await book(alice, ride, 1)).status, 201);
});

test("two bookings competing for the last seats cannot both be confirmed", async () => {
  const ride = await makeRide(driver, { seatsAvailable: 2 });
  const a = (await json(await book(alice, ride, 2))).body.booking.id;
  const b = (await json(await book(bob, ride, 2))).body.booking.id;
  const results = await Promise.all([a, b].map((id) => call("PATCH", `/api/bookings/${id}/accept`, driver)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await seatsOf(ride), 0);
  assert.equal(await Booking.countDocuments({ status: "confirmed" }), 1);
});

test("simultaneous accepts of one booking confirm it once", async () => {
  const ride = await makeRide(driver);
  const id = (await json(await book(alice, ride, 2))).body.booking.id;
  const results = await Promise.all(Array.from({ length: 4 }, () => call("PATCH", `/api/bookings/${id}/accept`, driver)));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(await seatsOf(ride), 2);
});

test("passengers see only their own bookings; drivers only requests on their rides", async () => {
  const mine = await makeRide(driver);
  const theirs = await makeRide(otherDriver);
  await book(alice, mine); await book(bob, theirs);
  const aliceList = (await json(await call("GET", "/api/bookings/my", alice))).body.bookings;
  assert.equal(aliceList.length, 1);
  assert.equal(aliceList[0].rideSnapshot.driver.name, "Dev Driver");
  assert.equal(aliceList[0].rideSnapshot.driver.email, undefined);
  const reqs = (await json(await call("GET", "/api/bookings/driver/requests", driver))).body.bookings;
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].passenger.name, "Alice");
  for (const key of ["email", "password", "phone", "passwordReset"]) assert.equal(reqs[0].passenger[key], undefined);
  assert.equal((await call("GET", "/api/bookings/driver/requests", alice)).status, 403);
  assert.equal((await call("GET", "/api/bookings/my", null)).status, 401);
});

test("cancellation restores confirmed seats exactly once and only for the owner", async () => {
  const ride = await makeRide(driver);
  const id = (await json(await book(alice, ride, 2))).body.booking.id;
  await call("PATCH", `/api/bookings/${id}/accept`, driver);
  assert.equal(await seatsOf(ride), 2);
  assert.equal((await call("POST", `/api/bookings/${id}/cancel`, bob)).status, 404);
  const results = await Promise.all(Array.from({ length: 3 }, () => call("POST", `/api/bookings/${id}/cancel`, alice)));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(await seatsOf(ride), 4);
  assert.equal((await call("POST", `/api/bookings/${id}/cancel`, alice)).status, 409);
  assert.equal(await seatsOf(ride), 4);
});

test("cancelling a pending request does not change seats", async () => {
  const ride = await makeRide(driver);
  const id = (await json(await book(alice, ride, 2))).body.booking.id;
  assert.equal((await call("POST", `/api/bookings/${id}/cancel`, alice)).status, 200);
  assert.equal(await seatsOf(ride), 4);
});
