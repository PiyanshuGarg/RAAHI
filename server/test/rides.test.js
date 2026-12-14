const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-rides-suite-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const { signToken } = require("../src/utils/jwt");

let mongod;
let server;
let base;
const ORIGIN = { Origin: "http://localhost:8080" };

const post = (path, body, headers = {}) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ORIGIN, ...headers },
    body: JSON.stringify(body),
  });

const bearer = (user) => ({ Authorization: `Bearer ${signToken(user._id)}` });

const CHANDIGARH = { id: "chandigarh", name: "Chandigarh", region: "Chandigarh, India", coords: [76.7794, 30.7333] };
const MANALI = { id: "manali", name: "Manali", region: "Himachal Pradesh, India", coords: [77.1887, 32.2396] };

function tomorrow() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

const validRide = () => ({
  origin: CHANDIGARH,
  destination: MANALI,
  date: tomorrow(),
  departure: "08:30",
  pricePerSeat: 650,
  seatsTotal: 3,
  type: "intercity",
  pickupNote: "Sector 17 bus stand, gate 2",
  dropoffNote: "Manali mall road",
  preferences: { music: true, luggage: "medium" },
});

let driver;
let passenger;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri("raahi-rides-test"));
  await new Promise((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${server.address().port}`;

  driver = await new User({ name: "Test Driver", email: "driver@example.com", password: "Str0ngPass", role: "driver" }).save();
  // Existing publishing regression fixture represents an approved driver.
  await new (require("../src/models/DriverVerification"))({ driver: driver._id, status: "approved" }).save();
  await require("../src/models/DriverVerification").createIndexes();
  passenger = await new User({ name: "Test Passenger", email: "rider@example.com", password: "Str0ngPass", role: "passenger" }).save();
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test("publish: authenticated driver can publish a valid ride (201, real MongoDB id)", async () => {
  const res = await post("/api/rides", validRide(), bearer(driver));
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.ok(mongoose.isValidObjectId(body.ride._id), "ride carries its real MongoDB id");
  assert.equal(body.ride.origin.name, "Chandigarh");
  assert.equal(body.ride.destination.name, "Manali");
  assert.equal(body.ride.pricePerSeat, 650);
  assert.equal(body.ride.seatsTotal, 3);
  assert.equal(body.ride.seatsAvailable, 3);
  assert.equal(body.ride.status, "scheduled");
  assert.equal(String(body.ride.driver), String(driver._id));
});

test("publish: rejected without authentication (401)", async () => {
  const res = await post("/api/rides", validRide());
  assert.equal(res.status, 401);
});

test("publish: rejected for a passenger account (403)", async () => {
  const res = await post("/api/rides", validRide(), bearer(passenger));
  assert.equal(res.status, 403);
});

test("publish: missing origin rejected (400)", async () => {
  const body = validRide();
  delete body.origin;
  const res = await post("/api/rides", body, bearer(driver));
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.ok(json.errors.origin);
});

test("publish: missing destination rejected (400)", async () => {
  const body = validRide();
  delete body.destination;
  const res = await post("/api/rides", body, bearer(driver));
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.ok(json.errors.destination);
});

test("publish: invalid fare rejected (400)", async () => {
  for (const pricePerSeat of [-10, "abc", NaN]) {
    const res = await post("/api/rides", { ...validRide(), pricePerSeat }, bearer(driver));
    assert.equal(res.status, 400, `fare ${pricePerSeat} must be rejected`);
    const json = await res.json();
    assert.ok(json.errors.pricePerSeat);
  }
});

test("publish: invalid seat counts rejected (400)", async () => {
  for (const seatsTotal of [0, -1, 2.5, 7, "3"]) {
    const res = await post("/api/rides", { ...validRide(), seatsTotal }, bearer(driver));
    assert.equal(res.status, 400, `seats ${seatsTotal} must be rejected`);
    const json = await res.json();
    assert.ok(json.errors.seatsTotal);
  }
});

test("publish: past departure rejected (400)", async () => {
  const res = await post("/api/rides", { ...validRide(), date: "2020-01-01", departure: "08:00" }, bearer(driver));
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.ok(json.errors.date);
});

test("publish: forged driverId/userId/role in the body is ignored", async () => {
  const forged = {
    ...validRide(),
    driverId: String(passenger._id),
    userId: String(passenger._id),
    driver: String(passenger._id),
    role: "passenger",
  };
  const res = await post("/api/rides", forged, bearer(driver));
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(String(body.ride.driver), String(driver._id), "driver must come from the verified session");
});

test("publish: created ride is actually saved in MongoDB with validated fields", async () => {
  const res = await post("/api/rides", validRide(), bearer(driver));
  assert.equal(res.status, 201);
  const { ride } = await res.json();
  const saved = await Ride.findById(ride._id);
  assert.ok(saved, "ride exists in MongoDB");
  assert.equal(String(saved.driver), String(driver._id));
  assert.equal(saved.stops.length, 2);
  assert.equal(saved.stops[0].kind, "pickup");
  assert.equal(saved.stops[0].note, "Sector 17 bus stand, gate 2");
  assert.equal(saved.stops[1].kind, "dropoff");
  assert.equal(saved.route.isSample, true);
  assert.ok(saved.route.distanceKm > 0);
  assert.equal(saved.route.geometry.length, 2);
  assert.equal(saved.preferences.music, true);
});

test("publish: Chandigarh → Ludhiana, 4 seats at ₹220 via session cookie is saved", async () => {
  const ludhiana = { id: "ludhiana", name: "Ludhiana", region: "Punjab", coords: [75.8573, 30.901] };
  const cookie = `raahi_token=${signToken(driver._id)}`;
  const res = await post("/api/rides", { ...validRide(), destination: ludhiana, departure: "08:00", pricePerSeat: 220, seatsTotal: 4 }, { Cookie: cookie });
  assert.equal(res.status, 201);
  const { ride, message } = await res.json();
  assert.equal(message, "Your ride is live.");
  const saved = await Ride.findById(ride._id);
  assert.equal(saved.destination.name, "Ludhiana");
  assert.equal(saved.pricePerSeat, 220);
  assert.equal(saved.seatsAvailable, 4);
});

for (const [label, patch, field] of [
  ["empty pickup note", { pickupNote: "  " }, "pickupNote"],
  ["missing drop-off note", { dropoffNote: undefined }, "dropoffNote"],
  ["non-string pickup note", { pickupNote: 42 }, "pickupNote"],
  ["over-long drop-off note", { dropoffNote: "x".repeat(501) }, "dropoffNote"],
]) {
  test(`publish: rejects ${label} with a field message`, async () => {
    const before = await Ride.countDocuments();
    const res = await post("/api/rides", { ...validRide(), ...patch }, bearer(driver));
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.errors[field], `expected an error for ${field}`);
    assert.equal(await Ride.countDocuments(), before, "nothing saved");
  });
}

test("publish: answers 503 quickly when MongoDB is disconnected (no hanging request)", async () => {
  const uri = mongod.getUri("raahi-rides-test");
  await mongoose.disconnect();
  try {
    const started = Date.now();
    const res = await post("/api/rides", validRide(), bearer(driver));
    assert.equal(res.status, 503);
    assert.ok(Date.now() - started < 2000, "must not wait for Mongoose buffering");
  } finally {
    await mongoose.connect(uri);
  }
});

test("publish: preserves submitted road geometry and provider metrics through MongoDB and public detail", async () => {
  const body = validRide();
  body.route = { geometry: [CHANDIGARH.coords, [77.0, 31.5], MANALI.coords], distanceKm: 305.25, durationMin: 420.5, isSample: false };
  const res = await post("/api/rides", body, bearer(driver));
  assert.equal(res.status, 201);
  const { ride } = await res.json();
  const saved = await Ride.findById(ride._id);
  assert.deepEqual(saved.route.geometry.map((p) => Array.from(p)), body.route.geometry);
  assert.equal(saved.route.distanceKm, 305.25);
  assert.equal(saved.route.durationMin, 420.5);
  assert.equal(saved.route.isSample, false);
  assert.equal(saved.stops[0].note, body.pickupNote);
  const detail = await (await fetch(`${base}/api/rides/${ride._id}`)).json();
  assert.deepEqual(detail.ride.route, body.route);
});

test("publish: rejects malformed route output without saving", async () => {
  const count = await Ride.countDocuments();
  for (const route of [
    { geometry: [[200, 100], MANALI.coords], distanceKm: 305, durationMin: 420, isSample: false },
    { geometry: [CHANDIGARH.coords, MANALI.coords], distanceKm: null, durationMin: 420, isSample: false },
    { geometry: [[0, 0], [1, 1]], distanceKm: 305, durationMin: 420, isSample: false },
  ]) {
    const res = await post("/api/rides", { ...validRide(), route }, bearer(driver));
    assert.equal(res.status, 400);
    assert.ok((await res.json()).errors.route);
  }
  assert.equal(await Ride.countDocuments(), count);
});
