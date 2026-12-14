const { test } = require("node:test");
const assert = require("node:assert/strict");
const { scryptSync, timingSafeEqual } = require("node:crypto");
const mongoose = require("mongoose");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const Booking = require("../src/models/Booking");

const userData = () => ({ name: "Test User", email: " TEST@Example.com ", password: "not-a-real-password", role: "driver" });
const location = (id, coords) => ({ id, name: id, region: "Test", coords });
const rideData = () => ({
  driver: new mongoose.Types.ObjectId(), type: "intercity",
  origin: location("chandigarh", [76.7794, 30.7333]), destination: location("delhi", [77.209, 28.6139]),
  stops: [{ location: location("ambala", [76.78, 30.37]), time: "10:30", kind: "stop" }],
  date: "2028-02-29", departure: "09:00", route: { geometry: [[76.7794, 30.7333], [77.209, 28.6139]], distanceKm: 250, durationMin: 240, isSample: false },
  seatsTotal: 4, seatsAvailable: 3, pricePerSeat: 450,
});
const bookingData = () => ({ reference: "RAAHI-TEST-001", ride: new mongoose.Types.ObjectId(), passenger: new mongoose.Types.ObjectId(), seats: 2, total: 900 });
function invalid(Model, data, path) {
  const error = new Model(data).validateSync();
  assert.ok(error?.errors[path], `Expected ${Model.modelName}.${path} to fail`);
}

test("models compile, import without a database and validate complete documents", async () => {
  for (const [Model, data] of [[User, userData()], [Ride, rideData()], [Booking, bookingData()]]) {
    assert.equal(Model.schema.options.timestamps, true);
    assert.equal(Model.schema.options.autoIndex, false);
    await new Model(data).validate();
  }
  assert.equal(mongoose.connection.readyState, 0);
});
test("required fields are enforced for all three models", () => {
  for (const [Model, data, paths] of [
    [User, userData(), ["name", "email", "password"]],
    [Ride, rideData(), ["driver", "type", "origin", "destination", "date", "departure", "route", "seatsTotal", "seatsAvailable", "pricePerSeat"]],
    [Booking, bookingData(), ["reference", "ride", "passenger", "seats", "total"]],
  ]) for (const path of paths) { const input = { ...data }; delete input[path]; invalid(Model, input, path); }
});
test("emails normalize and email uniqueness is defined as an index", () => {
  assert.equal(new User(userData()).email, "test@example.com");
  assert.ok(User.schema.indexes().some(([keys, options]) => keys.email === 1 && options.unique === true));
  invalid(User, { ...userData(), email: "invalid" }, "email");
});
test("passwords are salted scrypt hashes and are excluded from serialized output", () => {
  const first = new User(userData()); const second = new User(userData());
  assert.notEqual(first.password, userData().password);
  assert.notEqual(first.password, second.password);
  const [, , , , salt, hash] = first.password.split("$");
  assert.ok(timingSafeEqual(scryptSync(userData().password, salt, 64), Buffer.from(hash, "hex")));
  assert.equal(User.schema.path("password").options.select, false);
  assert.equal(first.toJSON().password, undefined);
  assert.equal(first.toObject().password, undefined);
  assert.equal(User.hydrate({ ...userData(), password: first.password }).password, first.password);
  first.password = "a-new-test-password";
  assert.notEqual(first.password, second.password);
  for (const password of ["short", "a".repeat(129), null]) invalid(User, { ...userData(), password }, "password");
});
test("roles, ratings, trips and optional vehicle fields validate", () => {
  invalid(User, { ...userData(), role: "superuser" }, "role");
  for (const rating of [-1, 5.1, Infinity]) invalid(User, { ...userData(), rating }, "rating");
  invalid(User, { ...userData(), tripsCompleted: 1.5 }, "tripsCompleted");
  const vehicle = { make: "Tata", model: "Nexon", color: "White", year: 2024, plate: "TEST", seats: 4 };
  assert.equal(new User({ ...userData(), vehicle }).validateSync(), undefined);
  invalid(User, { ...userData(), vehicle: { ...vehicle, seats: 7 } }, "vehicle.seats");
  assert.equal(User.schema.path("reviews"), undefined);
});
test("ride dates are real calendar dates and times use HH:MM", () => {
  for (const date of ["2027-02-29", "2028-02-30", "2028-13-01", "2028-2-01"]) invalid(Ride, { ...rideData(), date }, "date");
  for (const departure of ["24:00", "12:60", "9:00"]) invalid(Ride, { ...rideData(), departure }, "departure");
  invalid(Ride, { ...rideData(), stops: [{ ...rideData().stops[0], time: "25:00" }] }, "stops.0.time");
});
test("coordinates retain frontend tuple format and reject malformed geometry", () => {
  const data = rideData(); assert.deepEqual(new Ride(data).toObject().route.geometry, data.route.geometry);
  for (const coords of [[181, 30], [77, 91], [77], [77, 30, 1], [Infinity, 30]]) invalid(Ride, { ...data, origin: { ...data.origin, coords } }, "origin.coords");
  for (const geometry of [[], [[77, 30]], [[77, 30], [181, 30]], [[77, 30], [77, 30, 1]]]) invalid(Ride, { ...data, route: { ...data.route, geometry } }, "route.geometry");
});
test("available seats stay between zero and total and counts are integral", () => {
  for (const seatsAvailable of [-1, 5, 1.5, Infinity]) invalid(Ride, { ...rideData(), seatsAvailable }, "seatsAvailable");
  for (const seatsTotal of [0, 7, 1.5]) invalid(Ride, { ...rideData(), seatsTotal }, "seatsTotal");
  assert.equal(new Ride({ ...rideData(), seatsAvailable: 0 }).validateSync(), undefined);
  const ride = new Ride(rideData()); ride.seatsTotal = 2;
  assert.ok(ride.validateSync()?.errors.seatsAvailable);
});
test("ride enums, prices and route measurements validate", () => {
  for (const [path, value] of [["type", "bus"], ["status", "live"], ["pricePerSeat", -1], ["pricePerSeat", Infinity]]) invalid(Ride, { ...rideData(), [path]: value }, path);
  invalid(Ride, { ...rideData(), preferences: { luggage: "huge" } }, "preferences.luggage");
  invalid(Ride, { ...rideData(), stops: [{ ...rideData().stops[0], kind: "invalid" }] }, "stops.0.kind");
  for (const path of ["distanceKm", "durationMin"]) invalid(Ride, { ...rideData(), route: { ...rideData().route, [path]: -1 } }, `route.${path}`);
});
test("booking references, enums, references, seat and total validations", () => {
  for (const seats of [0, -1, 1.5, 7]) invalid(Booking, { ...bookingData(), seats }, "seats");
  for (const total of [-1, Infinity]) invalid(Booking, { ...bookingData(), total }, "total");
  for (const [path, value] of [["status", "active"], ["paymentStatus", "settled"], ["ride", "invalid"], ["passenger", "invalid"], ["reference", "bad ref"]]) invalid(Booking, { ...bookingData(), [path]: value }, path);
  assert.equal(Booking.schema.path("ride").options.ref, "Ride");
  assert.equal(Booking.schema.path("passenger").options.ref, "User");
});
test("search, passenger, driver, ride and unique reference indexes are defined", () => {
  const rideIndexes = Ride.schema.indexes().map(([keys]) => keys);
  assert.ok(rideIndexes.some((keys) => keys.date === 1 && keys.status === 1 && keys.type === 1));
  assert.ok(rideIndexes.some((keys) => keys["origin.id"] === 1 && keys["destination.id"] === 1));
  assert.ok(rideIndexes.some((keys) => keys["stops.location.id"] === 1));
  const bookingIndexes = Booking.schema.indexes();
  assert.ok(bookingIndexes.some(([keys, options]) => keys.reference === 1 && options.unique === true));
  assert.ok(bookingIndexes.some(([keys]) => keys.passenger === 1));
  assert.ok(bookingIndexes.some(([keys]) => keys.ride === 1));
});
test("unknown fields cannot be silently persisted", () => {
  assert.throws(() => new User({ ...userData(), admin: true }), /strict mode/);
  invalid(Ride, { ...rideData(), origin: { ...rideData().origin, secret: true } }, "origin");
});
test("unsafe query, insertMany and bulk writes reject before reaching MongoDB", async () => {
  for (const Model of [User, Ride, Booking]) {
    for (const method of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace"]) {
      await assert.rejects(Model[method]({}, { $set: { status: "cancelled" } }).exec(), /validated document save/);
    }
    await assert.rejects(Model.insertMany([]), /validated document save/);
    await assert.rejects(Model.bulkWrite([]), /validated document save/);
  }
});
test("save cannot bypass validation with validateBeforeSave false", async () => {
  await assert.rejects(new Ride({ ...rideData(), seatsAvailable: 5 }).save({ validateBeforeSave: false }), /Available seats cannot exceed/);
});
test("health endpoint remains available without database writes", async () => {
  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.service, "raahi-server"); assert.equal(body.db, "disconnected");
    assert.equal(body.success, true);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});