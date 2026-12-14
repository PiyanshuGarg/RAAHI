const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Ride = require("../models/Ride");
const Booking = require("../models/Booking");
const { requireAuth, requireRole } = require("../middleware/auth");
const { notify } = require("../services/notifications");
const { helpers } = require("./rides.routes");

const { serializeRide, localNow, hasDeparted, DRIVER_PUBLIC_FIELDS } = helpers;
const router = express.Router();
const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Passenger fields a driver may see — never email, phone, password or tokens.
const PASSENGER_PUBLIC_FIELDS = "name avatar rating tripsCompleted verified createdAt";
const ACTIVE = ["pending", "confirmed"];

function serializePassenger(user) {
  if (!user || typeof user !== "object" || !user._id) return null;
  return {
    id: String(user._id), name: user.name, avatar: user.avatar || "",
    rating: user.rating ?? 0, tripsCompleted: user.tripsCompleted ?? 0,
    verified: { email: Boolean(user.verified?.email), phone: Boolean(user.verified?.phone), id: Boolean(user.verified?.id) },
  };
}

function serializeBooking(doc, viewerId) {
  const ride = doc.ride && doc.ride._id ? doc.ride : null;
  const passengerId = doc.passenger?._id ?? doc.passenger;
  return {
    id: String(doc._id),
    reference: doc.reference,
    rideId: String(ride ? ride._id : doc.ride),
    rideSnapshot: ride ? serializeRide(ride) : null,
    passengerName: doc.passenger?.name ?? "",
    passenger: serializePassenger(doc.passenger),
    seats: doc.seats,
    total: doc.total,
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    paymentMethod: doc.paymentMethod,
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
    mine: String(passengerId) === String(viewerId),
  };
}

const populateBooking = (query) =>
  query
    .populate({ path: "ride", populate: { path: "driver", select: DRIVER_PUBLIC_FIELDS } })
    .populate({ path: "passenger", select: PASSENGER_PUBLIC_FIELDS });

function objectId(value, label = "booking") {
  if (typeof value !== "string" || !mongoose.isValidObjectId(value) || !/^[a-f0-9]{24}$/i.test(value)) {
    throw new ApiError(400, `Invalid ${label} ID.`);
  }
  return new mongoose.Types.ObjectId(value);
}

const newReference = () => `RAH-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;

/**
 * Run fn inside a MongoDB transaction. withTransaction retries transient
 * errors (e.g. write conflicts between concurrent requests). Deployments
 * without transaction support get an explicit 503 — never an unsafe fallback.
 */
async function inTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (/Transaction numbers are only allowed|replica set|does not support transactions/i.test(String(err?.message))) {
      throw new ApiError(503, "Bookings need a MongoDB deployment that supports transactions (Atlas or a replica set).");
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

// Seat/status changes use conditional native-driver updates inside a
// transaction: the filter re-checks the invariant (status, seat count) at
// write time, so concurrent requests can never overbook or double-apply.
const now = () => new Date();

async function loadDriverBooking(req, session) {
  const id = objectId(req.params.id);
  const booking = await Booking.findById(id).session(session);
  if (!booking) throw new ApiError(404, "Booking not found.");
  const ride = await Ride.findById(booking.ride).session(session);
  // Same 404 for "not yours" to avoid revealing other drivers' bookings.
  if (!ride || !ride.driver.equals(req.user._id)) throw new ApiError(404, "Booking not found.");
  return { booking, ride };
}

async function respond(req, res, booking) {
  const fresh = await populateBooking(Booking.findById(booking._id));
  res.json({ booking: serializeBooking(fresh, req.user._id) });
}

// POST /api/bookings — passenger requests seats; status pending, seats untouched.
router.post("/", requireAuth, requireRole("passenger"), asyncWrap(async (req, res) => {
  const rideId = objectId(req.body?.rideId, "ride");
  const seats = req.body?.seats;
  const method = req.body?.paymentMethod;
  if (method !== undefined && !["online", "cash"].includes(method)) throw new ApiError(400, "Invalid payment method.");
  if (!Number.isInteger(seats) || seats < 1 || seats > 6) throw new ApiError(400, "Seats must be a whole number between 1 and 6.");

  const booking = await inTransaction(async (session) => {
    const ride = await Ride.findById(rideId).session(session);
    if (!ride) throw new ApiError(404, "Ride not found.");
    if (ride.driver.equals(req.user._id)) throw new ApiError(403, "You can't book your own ride.");
    if (ride.status === "cancelled") throw new ApiError(409, "This ride has been cancelled.");
    if (ride.status !== "scheduled" || hasDeparted(ride, localNow())) throw new ApiError(409, "This ride is no longer accepting bookings.");
    if (seats > ride.seatsAvailable) throw new ApiError(409, `Only ${ride.seatsAvailable} seat(s) left on this ride.`);

    // Touch the ride inside the transaction so concurrent requests for the
    // same ride write-conflict and retry, making the duplicate check below safe.
    const touched = await Ride.collection.updateOne(
      { _id: ride._id, status: "scheduled", seatsAvailable: { $gte: seats } },
      { $set: { updatedAt: now() } },
      { session },
    );
    if (touched.matchedCount !== 1) throw new ApiError(409, "Seats are no longer available on this ride.");

    const duplicate = await Booking.findOne({ ride: ride._id, passenger: req.user._id, status: { $in: ACTIVE } }).session(session);
    if (duplicate) throw new ApiError(409, "You already have an active booking request for this ride.");

    const doc = new Booking({
      reference: newReference(), ride: ride._id, passenger: req.user._id, driver: ride.driver,
      seats, total: seats * ride.pricePerSeat, status: "pending", paymentStatus: method === "cash" ? "cash_pending" : "pending",
      ...(method ? { paymentMethod: method } : {}),
    });
    await doc.save({ session });
    if (method) {
      const payments = require("../services/payments");
      const payment = await payments.createRecord(doc, method, session);
      if (method === "cash") await payments.notify(payment, "cash_selected", session);
    }
    // Same transaction: notifications exist only if the booking commits.
    await notify({ recipient: req.user._id, type: "booking_requested", ride, booking: doc, session });
    await notify({ recipient: ride.driver, type: "booking_request_received", ride, booking: doc, actorName: req.user.name, session });
    return doc;
  });
  const fresh = await populateBooking(Booking.findById(booking._id));
  res.status(201).json({ booking: serializeBooking(fresh, req.user._id), message: "Booking request sent — waiting for driver approval." });
}));

// GET /api/bookings/my — the signed-in user's own bookings only.
router.get("/my", requireAuth, asyncWrap(async (req, res) => {
  const docs = await populateBooking(Booking.find({ passenger: req.user._id }).sort({ createdAt: -1 }).limit(200));
  res.json({ bookings: docs.map((d) => serializeBooking(d, req.user._id)) });
}));

// GET /api/bookings/driver/requests — bookings on rides the driver owns.
router.get("/driver/requests", requireAuth, requireRole("driver"), asyncWrap(async (req, res) => {
  const rideIds = await Ride.find({ driver: req.user._id }).distinct("_id");
  const filter = { ride: { $in: rideIds } };
  const status = req.query.status;
  if (status !== undefined) {
    if (!["pending", "confirmed", "rejected", "cancelled", "completed"].includes(status)) throw new ApiError(400, "Unknown booking status.");
    filter.status = status;
  }
  const docs = await populateBooking(Booking.find(filter).sort({ createdAt: -1 }).limit(500));
  res.json({ bookings: docs.map((d) => serializeBooking(d, req.user._id)) });
}));

// PATCH /api/bookings/:id/accept — confirm and deduct seats atomically.
router.patch("/:id/accept", requireAuth, requireRole("driver"), asyncWrap(async (req, res) => {
  const booking = await inTransaction(async (session) => {
    const { booking, ride } = await loadDriverBooking(req, session);
    if (booking.status !== "pending") throw new ApiError(409, `This request is already ${booking.status}.`);
    if (booking.paymentMethod === "online" && booking.paymentStatus !== "paid") throw new ApiError(409, "Online payment must be verified before driver approval.");
    if (ride.status !== "scheduled" || hasDeparted(ride, localNow())) throw new ApiError(409, "This ride is no longer accepting bookings.");

    const seatUpdate = await Ride.collection.updateOne(
      { _id: ride._id, status: "scheduled", seatsAvailable: { $gte: booking.seats } },
      { $inc: { seatsAvailable: -booking.seats }, $set: { updatedAt: now() } },
      { session },
    );
    if (seatUpdate.modifiedCount !== 1) throw new ApiError(409, "Not enough seats left to accept this request.");

    const statusUpdate = await Booking.collection.updateOne(
      { _id: booking._id, status: "pending" },
      { $set: { status: "confirmed", updatedAt: now() } },
      { session },
    );
    if (statusUpdate.modifiedCount !== 1) throw new ApiError(409, "This request was already handled.");
    await notify({ recipient: booking.passenger, type: "booking_confirmed", ride, booking, session });
    return booking;
  });
  await respond(req, res, booking);
}));

// PATCH /api/bookings/:id/reject — no seat change.
router.patch("/:id/reject", requireAuth, requireRole("driver"), asyncWrap(async (req, res) => {
  const booking = await inTransaction(async (session) => {
    const { booking, ride } = await loadDriverBooking(req, session);
    if (booking.status !== "pending") throw new ApiError(409, `This request is already ${booking.status}.`);
    const update = await Booking.collection.updateOne(
      { _id: booking._id, status: "pending" },
      { $set: { status: "rejected", updatedAt: now() } },
      { session },
    );
    if (update.modifiedCount !== 1) throw new ApiError(409, "This request was already handled.");
    await require("../services/payments").bookingStopped(booking, session);
    await notify({ recipient: booking.passenger, type: "booking_rejected", ride, booking, session });
    return booking;
  });
  await respond(req, res, booking);
}));

// POST /api/bookings/:id/cancel — passenger cancels their own pending or
// confirmed booking before departure; confirmed seats are restored once.
router.post("/:id/cancel", requireAuth, asyncWrap(async (req, res) => {
  const id = objectId(req.params.id);
  const booking = await inTransaction(async (session) => {
    const booking = await Booking.findById(id).session(session);
    if (!booking || !booking.passenger.equals(req.user._id)) throw new ApiError(404, "Booking not found.");
    if (!ACTIVE.includes(booking.status)) throw new ApiError(409, `This booking is already ${booking.status}.`);
    const ride = await Ride.findById(booking.ride).session(session);
    if (ride && hasDeparted(ride, localNow())) throw new ApiError(409, "This ride has already departed.");

    const tracking = require("../services/tracking");
    if (await tracking.Trip.exists({ booking: booking._id, status: "in_progress" }).session(session)) throw new ApiError(409, "An active trip cannot be cancelled as a pre-departure booking.");
    const previous = booking.status;
    const update = await Booking.collection.updateOne(
      { _id: booking._id, status: previous },
      { $set: { status: "cancelled", updatedAt: now() } },
      { session },
    );
    if (update.modifiedCount !== 1) throw new ApiError(409, "This booking was already updated.");

    if (previous === "confirmed" && ride) {
      const restore = await Ride.collection.updateOne(
        { _id: ride._id, $expr: { $lte: [{ $add: ["$seatsAvailable", booking.seats] }, "$seatsTotal"] } },
        { $inc: { seatsAvailable: booking.seats }, $set: { updatedAt: now() } },
        { session },
      );
      if (restore.modifiedCount !== 1) throw new ApiError(409, "Could not restore seats for this booking.");
    }
    await require("../services/payments").bookingStopped(booking, session);
    await notify({ recipient: booking.passenger, type: "booking_cancelled", ride, booking, selfAction: true, session });
    const driverId = booking.driver || ride?.driver;
    if (driverId) await notify({ recipient: driverId, type: "booking_cancelled", ride, booking, actorName: req.user.name, session });
    return booking;
  });
  await respond(req, res, booking);
}));

// POST /api/bookings/ride/:rideId/complete — the ride's driver marks it completed,
// only after its departure time. Never automatic: time passing alone completes nothing.
// Confirmed bookings become completed (and therefore reviewable); others are untouched.
router.post("/ride/:rideId/complete", requireAuth, requireRole("driver"), asyncWrap(async (req, res) => {
  const rideId = objectId(req.params.rideId, "ride");
  const result = await inTransaction(async (session) => {
    const ride = await Ride.findById(rideId).session(session);
    if (!ride || !ride.driver.equals(req.user._id)) throw new ApiError(404, "Ride not found.");
    if (ride.status !== "scheduled") throw new ApiError(409, `This ride is already ${ride.status}.`);
    if (!hasDeparted(ride, localNow())) throw new ApiError(409, "You can mark a ride completed only after its departure time.");
    const updated = await Ride.collection.updateOne({ _id: ride._id, status: "scheduled" }, { $set: { status: "completed", updatedAt: now() } }, { session });
    if (updated.modifiedCount !== 1) throw new ApiError(409, "This ride was already updated.");
    const confirmed = await Booking.find({ ride: ride._id, status: "confirmed" }).session(session);
    if (confirmed.length) {
      await Booking.collection.updateMany({ _id: { $in: confirmed.map((b) => b._id) }, status: "confirmed" }, { $set: { status: "completed", updatedAt: now() } }, { session });
    }
    await require("../services/tracking").stopFor({ ride: ride._id }, "completed", session);
    for (const b of confirmed) await notify({ recipient: b.passenger, type: "ride_completed", ride, booking: b, session });
    return { completedBookings: confirmed.length };
  });
  const tracking = require("../services/tracking");
  const stopped = await tracking.Trip.find({ ride: rideId, status: "completed" });
  stopped.forEach((t) => tracking.stopRoom(String(t.booking)));
  const fresh = await Ride.findById(rideId).populate("driver", DRIVER_PUBLIC_FIELDS);
  res.json({ ride: serializeRide(fresh), completedBookings: result.completedBookings });
}));

module.exports = router;
