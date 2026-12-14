const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-rides-read-suite-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const { signToken } = require("../src/utils/jwt");

let mongod;
let server;
let base;
const ORIGIN = { Origin: "http://localhost:8080" };

const get = (path, headers = {}) => fetch(`${base}${path}`, { headers: { ...ORIGIN, ...headers } });
const patch = (path, body, headers = {}) =>
  fetch(`${base}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
const post = (path, body, headers = {}) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ORIGIN, ...headers },
    body: JSON.stringify(body ?? {}),
  });

const bearer = (user) => ({ Authorization: `Bearer ${signToken(user._id)}` });

const CHANDIGARH = { id: "chandigarh", name: "Chandigarh", region: "Chandigarh, India", coords: [76.7794, 30.7333] };
const MANALI = { id: "manali", name: "Manali", region: "Himachal Pradesh, India", coords: [77.1887, 32.2396] };
const SHIMLA = { id: "shimla", name: "Shimla", region: "Himachal Pradesh, India", coords: [77.1734, 31.1048] };

const dayAfter = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

function makeRide(driver, overrides = {}) {
  return new Ride({
    driver: driver._id,
    type: "intercity",
    origin: CHANDIGARH,
    destination: MANALI,
    stops: [
      { location: CHANDIGARH, time: "08:30", kind: "pickup", note: "Sector 17" },
      { location: SHIMLA, time: "11:00", kind: "stop", note: "Shimla ISBT" },
      { location: MANALI, time: "14:00", kind: "dropoff", note: "Mall road" },
    ],
    date: dayAfter(2),
    departure: "08:30",
    route: { geometry: [CHANDIGARH.coords, MANALI.coords], distanceKm: 310, durationMin: 330, isSample: true },
    pricePerSeat: 650,
    seatsTotal: 3,
    seatsAvailable: 3,
    status: "scheduled",
    ...overrides,
  });
}

let driver;
let otherDriver;
let passenger;
let myRide;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri("raahi-rides-read-test"));
  await new Promise((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${server.address().port}`;

  driver = await new User({ name: "Main Driver", email: "main@example.com", password: "Str0ngPass", role: "driver" }).save();
  otherDriver = await new User({ name: "Other Driver", email: "other@example.com", password: "Str0ngPass", role: "driver" }).save();
  passenger = await new User({ name: "Rider", email: "rider@example.com", password: "Str0ngPass", role: "passenger" }).save();

  myRide = await makeRide(driver).save();
  await makeRide(otherDriver, { date: dayAfter(3) }).save(); // someone else's ride
  await makeRide(driver, { status: "cancelled", date: dayAfter(4) }).save(); // cancelled
  await makeRide(driver, { seatsAvailable: 0, date: dayAfter(5) }).save(); // full
  await makeRide(driver, { date: "2020-01-01", departure: "08:30" }).save(); // departed
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

// --- GET /api/rides/my ---

test("my rides: unauthenticated requests are rejected (401)", async () => {
  const res = await get("/api/rides/my");
  assert.equal(res.status, 401);
});

test("my rides: passengers are rejected (403)", async () => {
  const res = await get("/api/rides/my", bearer(passenger));
  assert.equal(res.status, 403);
});

test("my rides: returns only the signed-in driver's rides", async () => {
  const res = await get("/api/rides/my", bearer(driver));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.rides.length, 4); // scheduled + cancelled + full + departed
  assert.ok(body.rides.every((r) => r.driver.id === String(driver._id)));
  assert.ok(body.rides.every((r) => r.id && !r._id), "rides expose id, not _id");
});

test("my rides: status filter works and rejects unknown statuses", async () => {
  const res = await get("/api/rides/my?status=scheduled", bearer(driver));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.rides.length, 3);
  assert.ok(body.rides.every((r) => r.status === "scheduled"));

  const bad = await get("/api/rides/my?status=flying", bearer(driver));
  assert.equal(bad.status, 400);
});

// --- GET /api/rides (public explore) ---

test("public search: returns scheduled bookable rides only", async () => {
  const res = await get("/api/rides");
  assert.equal(res.status, 200);
  const body = await res.json();
  // main driver's scheduled ride + other driver's ride; cancelled, full and departed excluded
  assert.equal(body.total, 2);
  assert.ok(body.rides.every((r) => r.status === "scheduled" && r.seatsAvailable >= 1));
  assert.ok(body.rides.every((r) => r.date > "2020-01-02"));
});

test("public search: driver details are included without sensitive fields", async () => {
  const res = await get("/api/rides");
  const body = await res.json();
  const d = body.rides[0].driver;
  assert.equal(typeof d.name, "string");
  assert.equal(d.role, "driver");
  assert.ok(d.verified && typeof d.verified === "object");
  assert.equal(d.password, undefined);
  assert.equal(d.passwordReset, undefined);
  assert.equal(d.email, undefined);
});

test("public search: from/to match stops in order", async () => {
  const via = await get("/api/rides?from=Chandigarh&to=Shimla");
  assert.equal((await via.json()).total, 2);

  const mid = await get("/api/rides?from=Shimla&to=Manali");
  assert.equal((await mid.json()).total, 2);

  // Reverse order must not match: Shimla is never before Chandigarh.
  const backwards = await get("/api/rides?from=Shimla&to=Chandigarh");
  assert.equal((await backwards.json()).total, 0);

  const same = await get("/api/rides?from=Manali&to=Manali");
  assert.equal(same.status, 400);
});

test("public search: date, seats and type filters apply", async () => {
  const byDate = await get(`/api/rides?date=${dayAfter(3)}`);
  assert.equal((await byDate.json()).total, 1); // only the other driver's ride

  const tooManySeats = await get("/api/rides?seats=4");
  assert.equal((await tooManySeats.json()).total, 0);

  const local = await get("/api/rides?type=local");
  assert.equal((await local.json()).total, 0);

  const badDate = await get("/api/rides?date=next-friday");
  assert.equal(badDate.status, 400);
});

test("public search: pagination is honoured", async () => {
  const res = await get("/api/rides?limit=1&page=2");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.rides.length, 1);
  assert.equal(body.total, 2);
  assert.equal(body.page, 2);
  assert.equal(body.pages, 2);
});

// --- GET /api/rides/:id ---

test("ride detail: returns the ride, 404 for unknown or malformed ids", async () => {
  const ok = await get(`/api/rides/${myRide._id}`);
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.ride.id, String(myRide._id));
  assert.equal(body.ride.driver.name, "Main Driver");

  const missing = await get(`/api/rides/${new mongoose.Types.ObjectId()}`);
  assert.equal(missing.status, 404);

  const malformed = await get("/api/rides/not-an-id");
  assert.equal(malformed.status, 404);
});

// --- PATCH /api/rides/:id ---

test("edit: owner can update fare, seats and departure", async () => {
  const res = await patch(`/api/rides/${myRide._id}`, { pricePerSeat: 700, seatsAvailable: 2, departure: "09:00" }, bearer(driver));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ride.pricePerSeat, 700);
  assert.equal(body.ride.seatsAvailable, 2);
  assert.equal(body.ride.departure, "09:00");
});

test("edit: rejects invalid values and non-owners", async () => {
  const badSeats = await patch(`/api/rides/${myRide._id}`, { seatsAvailable: 99 }, bearer(driver));
  assert.equal(badSeats.status, 400);

  const notOwner = await patch(`/api/rides/${myRide._id}`, { pricePerSeat: 1 }, bearer(otherDriver));
  assert.equal(notOwner.status, 403);

  const anon = await patch(`/api/rides/${myRide._id}`, { pricePerSeat: 1 });
  assert.equal(anon.status, 401);

  const asPassenger = await patch(`/api/rides/${myRide._id}`, { pricePerSeat: 1 }, bearer(passenger));
  assert.equal(asPassenger.status, 403);
});

// --- POST /api/rides/:id/cancel ---

test("cancel: owner cancels and the ride leaves public search", async () => {
  const res = await post(`/api/rides/${myRide._id}/cancel`, {}, bearer(driver));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ride.status, "cancelled");

  const search = await get("/api/rides");
  const body = await search.json();
  assert.ok(body.rides.every((r) => r.id !== String(myRide._id)));

  // Idempotent: cancelling again is a no-op success.
  const again = await post(`/api/rides/${myRide._id}/cancel`, {}, bearer(driver));
  assert.equal(again.status, 200);
});

test("cancel: non-owners and passengers are rejected", async () => {
  const other = await makeRide(otherDriver, { date: dayAfter(6) }).save();
  const notOwner = await post(`/api/rides/${other._id}/cancel`, {}, bearer(driver));
  assert.equal(notOwner.status, 403);

  const asPassenger = await post(`/api/rides/${other._id}/cancel`, {}, bearer(passenger));
  assert.equal(asPassenger.status, 403);

  const anon = await post(`/api/rides/${other._id}/cancel`, {});
  assert.equal(anon.status, 401);
});
