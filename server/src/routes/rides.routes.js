const express = require("express");
const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Ride = require("../models/Ride");
const { requireAuth, requireRole } = require("../middleware/auth");
const { coordinates, dateString, timeString } = require("../models/fields");
const { requireApproved } = require("../services/verification");

const router = express.Router();

const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// --- Serialization ---

// Only fields a ride card / detail page may show. Password and reset-token
// fields are select:false on the model and never populated here.
const DRIVER_PUBLIC_FIELDS = "name avatar rating ratingCount tripsCompleted vehicle verified bio createdAt";

function serializeDriver(user) {
  if (!user || typeof user !== "object" || !user._id) return null;
  return {
    id: String(user._id),
    name: user.name,
    avatar: user.avatar || "",
    role: "driver",
    rating: user.rating ?? 0,
    ratingCount: user.ratingCount ?? 0,
    tripsCompleted: user.tripsCompleted ?? 0,
    verified: {
      email: Boolean(user.verified?.email),
      phone: Boolean(user.verified?.phone),
      id: Boolean(user.verified?.id),
    },
    vehicle: user.vehicle || undefined,
    bio: user.bio || undefined,
    memberSince: user.createdAt ? new Date(user.createdAt).toISOString().slice(0, 7) : "",
    reviews: [],
  };
}

/** Frontend rides use `id`; MongoDB documents carry `_id`. */
function serializeRide(doc) {
  const json = doc.toJSON();
  delete json._id;
  delete json.__v;
  return { ...json, id: String(doc._id), driver: serializeDriver(doc.driver) };
}

// --- Read helpers ---

const normalizeCity = (value) => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
const matchesCity = (location, query) =>
  normalizeCity(location?.name) === query || normalizeCity(location?.id) === query;

/** Server-local today/HH:MM, consistent with the POST departure validation. */
function localNow() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

const hasDeparted = (doc, now) => doc.date < now.date || (doc.date === now.date && doc.departure <= now.time);

/** Ordered-stop matching: pickup must come before drop-off along the route. */
function matchesRoute(doc, from, to) {
  const stops = doc.stops?.length
    ? doc.stops
    : [
        { location: doc.origin, kind: "pickup" },
        { location: doc.destination, kind: "dropoff" },
      ];
  const fromIndex = from ? stops.findIndex((s) => s.kind !== "dropoff" && matchesCity(s.location, from)) : 0;
  const toIndex = to ? stops.findIndex((s) => s.kind !== "pickup" && matchesCity(s.location, to)) : stops.length - 1;
  return fromIndex >= 0 && toIndex >= 0 && fromIndex < toIndex;
}

// --- Validation helpers (backend is the authority; the frontend also validates) ---

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

function validateLocation(value, field, errors) {
  if (!value || typeof value !== "object") {
    errors[field] = "Location is required.";
    return null;
  }
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const region = typeof value.region === "string" ? value.region.trim() : "";
  if (!id || id.length > 200) errors[field] = "Location id is required.";
  if (!name || name.length > 200) errors[field] = "Location name is required.";
  if (!region || region.length > 200) errors[field] = "Location region is required.";
  if (!coordinates(value.coords)) errors[field] = "Location coordinates must be [longitude, latitude] within valid bounds.";
  if (errors[field]) return null;
  return { id, name, region, coords: [value.coords[0], value.coords[1]] };
}

function validateRideBody(body) {
  const errors = {};
  const origin = validateLocation(body.origin, "origin", errors);
  const destination = validateLocation(body.destination, "destination", errors);
  if (origin && destination && origin.id === destination.id) {
    errors.destination = "Destination must differ from origin.";
  }

  // Optional additive payload: old clients retain explicitly sample routes.
  // Client-provided provider output is validated structurally, not independently verified server-side.
  let route;
  if (body.route !== undefined) {
    const r = body.route;
    if (!r || !Array.isArray(r.geometry) || r.geometry.length < 2 || r.geometry.length > 100000 || !r.geometry.every(coordinates) || !isFiniteNumber(r.distanceKm) || r.distanceKm <= 0 || !isFiniteNumber(r.durationMin) || r.durationMin <= 0 || r.isSample !== false) {
      errors.route = "Provide valid driving geometry, distance and duration.";
    } else if (origin && destination && (haversineKm(r.geometry[0], origin.coords) > 5 || haversineKm(r.geometry[r.geometry.length - 1], destination.coords) > 5)) {
      errors.route = "Driving route must connect the selected locations.";
    } else route = { geometry: r.geometry, distanceKm: r.distanceKm, durationMin: r.durationMin, isSample: false };
  }

  const date = typeof body.date === "string" ? body.date.trim() : "";
  if (!dateString(date)) errors.date = "Use a valid YYYY-MM-DD date.";
  const departure = typeof body.departure === "string" ? body.departure.trim() : "";
  if (!timeString(departure)) errors.departure = "Use a valid HH:MM departure time.";

  // Reject past departures (compared in the server's local timezone, same as the frontend).
  if (!errors.date && !errors.departure) {
    const when = new Date(`${date}T${departure}:00`);
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      errors.date = "Departure cannot be in the past.";
    }
  }

  const pricePerSeat = body.pricePerSeat;
  if (!isFiniteNumber(pricePerSeat) || pricePerSeat < 0 || pricePerSeat > 100000) {
    errors.pricePerSeat = "Fare must be a nonnegative amount.";
  }

  const seatsTotal = body.seatsTotal;
  if (!Number.isInteger(seatsTotal) || seatsTotal < 1 || seatsTotal > 6) {
    errors.seatsTotal = "Seats must be a whole number between 1 and 6.";
  }

  let type = "intercity";
  if (body.type !== undefined) {
    if (body.type === "local" || body.type === "intercity") type = body.type;
    else errors.type = "Ride type must be local or intercity.";
  }

  // Pickup/drop-off notes are required so passengers know where to meet.
  const note = (value, field, label) => {
    if (typeof value !== "string" || value.trim().length < 3) {
      errors[field] = `Describe the ${label} point (at least 3 characters).`;
      return "";
    }
    if (value.trim().length > 500) errors[field] = `Keep the ${label} note under 500 characters.`;
    return value.trim();
  };
  const pickupNote = note(body.pickupNote, "pickupNote", "pickup");
  const dropoffNote = note(body.dropoffNote, "dropoffNote", "drop-off");

  const preferences = {};
  if (body.preferences && typeof body.preferences === "object") {
    for (const key of ["pets", "smoking", "music", "maxTwoInBack"]) {
      if (typeof body.preferences[key] === "boolean") preferences[key] = body.preferences[key];
    }
    if (["none", "small", "medium", "large"].includes(body.preferences.luggage)) {
      preferences.luggage = body.preferences.luggage;
    }
  }

  if (Object.keys(errors).length) return { errors };
  return { origin, destination, date, departure, pricePerSeat, seatsTotal, type, pickupNote, dropoffNote, preferences, route };
}

/** Great-circle distance in km — sample estimate until road routing is added server-side. */
function haversineKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// POST /api/rides — publish a ride. Driver identity comes ONLY from the
// verified session (req.user); any driverId/userId/role in the body is ignored.
router.post(
  "/",
  requireAuth,
  requireRole("driver"),
  requireApproved,
  asyncWrap(async (req, res) => {
    const parsed = validateRideBody(req.body || {});
    if (parsed.errors) {
      const err = new ApiError(400, "Please fix the highlighted fields.");
      err.errors = parsed.errors;
      throw err;
    }

    const { origin, destination, date, departure, pricePerSeat, seatsTotal, type, pickupNote, dropoffNote, preferences, route } = parsed;

    const distanceKm = Math.round(haversineKm(origin.coords, destination.coords) * 10) / 10;
    const durationMin = Math.max(15, Math.round((distanceKm / 45) * 60)); // ~45 km/h sample estimate

    const ride = new Ride({
      driver: req.user._id, // never from the request body
      type,
      origin,
      destination,
      stops: [
        { location: origin, time: departure, kind: "pickup", note: pickupNote },
        { location: destination, time: departure, kind: "dropoff", note: dropoffNote },
      ],
      date,
      departure,
      route: route ?? {
        geometry: [origin.coords, destination.coords],
        distanceKm,
        durationMin,
        isSample: true,
      },
      pricePerSeat,
      seatsTotal,
      seatsAvailable: seatsTotal,
      preferences,
      status: "scheduled",
      instantBooking: false,
    });

    await ride.save(); // validated document save — query/bulk writes stay disabled

    res.status(201).json({ success: true, message: "Your ride is live.", ride: ride.toJSON() });
  }),
);

// GET /api/rides/my — the signed-in driver's own rides. The driver identity
// comes ONLY from the verified session; no driver id is accepted from the client.
router.get(
  "/my",
  requireAuth,
  requireRole("driver"),
  asyncWrap(async (req, res) => {
    const query = { driver: req.user._id };
    if (req.query.status !== undefined) {
      if (!["scheduled", "cancelled", "completed"].includes(req.query.status)) {
        throw new ApiError(400, "Unknown ride status.");
      }
      query.status = req.query.status;
    }
    const docs = await Ride.find(query)
      .populate("driver", DRIVER_PUBLIC_FIELDS)
      .sort({ date: -1, departure: -1, createdAt: -1 });
    res.json({ rides: docs.map(serializeRide) });
  }),
);

// GET /api/rides — public search. Scheduled, bookable rides only: cancelled,
// completed, full and already-departed rides are excluded.
router.get(
  "/",
  asyncWrap(async (req, res) => {
    const from = normalizeCity(req.query.from);
    const to = normalizeCity(req.query.to);
    if (from && to && from === to) throw new ApiError(400, "Destination must differ from origin.");

    const seats = Number(req.query.seats);
    const minSeats = Number.isInteger(seats) && seats >= 1 ? Math.min(seats, 6) : 1;
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit)) || 12));

    const query = { status: "scheduled", seatsAvailable: { $gte: minSeats } };
    if (req.query.date !== undefined && req.query.date !== "") {
      if (!dateString(req.query.date)) throw new ApiError(400, "Use a valid YYYY-MM-DD date.");
      query.date = req.query.date;
    }
    if (req.query.type !== undefined && req.query.type !== "") {
      if (req.query.type !== "local" && req.query.type !== "intercity") {
        throw new ApiError(400, "Ride type must be local or intercity.");
      }
      query.type = req.query.type;
    }

    const docs = await Ride.find(query)
      .populate("driver", DRIVER_PUBLIC_FIELDS)
      .sort({ date: 1, departure: 1 });

    // Past-departure and ordered-stop matching need server-local "now" and
    // stop order — applied after the database filters above.
    const now = localNow();
    const filtered = docs.filter((doc) => !hasDeparted(doc, now) && matchesRoute(doc, from || null, to || null));

    const total = filtered.length;
    const paged = filtered.slice((page - 1) * limit, page * limit);
    res.json({ rides: paged.map(serializeRide), total, page, limit, pages: Math.ceil(total / limit) });
  }),
);

// GET /api/rides/:id — public ride detail.
router.get(
  "/:id",
  asyncWrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "We couldn't find that ride.");
    const doc = await Ride.findById(req.params.id).populate("driver", DRIVER_PUBLIC_FIELDS);
    if (!doc) throw new ApiError(404, "We couldn't find that ride.");
    res.json({ ride: serializeRide(doc) });
  }),
);

// Shared loader for owner-only management operations.
async function loadOwnedRide(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "We couldn't find that ride.");
  const doc = await Ride.findById(req.params.id).populate("driver", DRIVER_PUBLIC_FIELDS);
  if (!doc) throw new ApiError(404, "We couldn't find that ride.");
  if (!doc.driver._id.equals(req.user._id)) throw new ApiError(403, "You can only manage your own rides.");
  return doc;
}

// PATCH /api/rides/:id — owner driver edits fare, available seats or departure.
// Validated document save; query/bulk writes stay disabled.
router.patch(
  "/:id",
  requireAuth,
  requireRole("driver"),
  asyncWrap(async (req, res) => {
    const doc = await loadOwnedRide(req);
    if (doc.status !== "scheduled") throw new ApiError(409, "Only scheduled rides can be edited.");

    const body = req.body || {};
    const errors = {};
    if (body.pricePerSeat !== undefined) {
      if (!isFiniteNumber(body.pricePerSeat) || body.pricePerSeat < 0 || body.pricePerSeat > 100000) {
        errors.pricePerSeat = "Fare must be a nonnegative amount.";
      } else doc.pricePerSeat = body.pricePerSeat;
    }
    if (body.seatsAvailable !== undefined) {
      if (!Number.isInteger(body.seatsAvailable) || body.seatsAvailable < 0 || body.seatsAvailable > doc.seatsTotal) {
        errors.seatsAvailable = `Seats must be a whole number between 0 and ${doc.seatsTotal}.`;
      } else doc.seatsAvailable = body.seatsAvailable;
    }
    if (body.departure !== undefined) {
      if (!timeString(body.departure)) errors.departure = "Use a valid HH:MM departure time.";
      else if (new Date(`${doc.date}T${body.departure}:00`).getTime() <= Date.now()) {
        errors.departure = "Departure cannot be in the past.";
      } else doc.departure = body.departure;
    }
    if (Object.keys(errors).length) {
      const err = new ApiError(400, "Please fix the highlighted fields.");
      err.errors = errors;
      throw err;
    }

    await doc.save();
    res.json({ success: true, ride: serializeRide(doc) });
  }),
);

// POST /api/rides/:id/cancel — owner driver cancels a scheduled ride.
router.post(
  "/:id/cancel",
  requireAuth,
  requireRole("driver"),
  asyncWrap(async (req, res) => {
    const doc = await loadOwnedRide(req);
    if (doc.status === "cancelled") return res.json({ success: true, ride: serializeRide(doc) });
    if (doc.status !== "scheduled") throw new ApiError(409, "This ride can no longer be cancelled.");
    doc.status = "cancelled";
    await doc.save();
    const tracking = require("../services/tracking");
    const stopped = await tracking.stopFor({ ride: doc._id }, "cancelled");
    stopped.forEach(tracking.stopRoom);
    // Only after the cancellation is saved: tell passengers with active bookings.
    const Booking = require("../models/Booking");
    const { notify } = require("../services/notifications");
    const active = await Booking.find({ ride: doc._id, status: { $in: ["pending", "confirmed"] } }).select("passenger seats");
    for (const booking of active) {
      await notify({ recipient: booking.passenger, type: "ride_cancelled", ride: doc, booking });
      const payments = require("../services/payments");
      await payments.transaction(session => payments.bookingStopped(booking, session));
    }
    res.json({ success: true, message: "Ride cancelled.", ride: serializeRide(doc) });
  }),
);

module.exports = router;
module.exports.helpers = { serializeRide, serializeDriver, localNow, hasDeparted, DRIVER_PUBLIC_FIELDS };
