const express = require("express");
const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const { requireAdmin } = require("../middleware/auth");
const User = require("../models/User");
const Ride = require("../models/Ride");
const Booking = require("../models/Booking");
const Verification = require("../models/DriverVerification");

const router = express.Router();
const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Every admin endpoint: valid session + role re-read from MongoDB === "admin".
router.use(requireAdmin);

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function paging(query) {
  const page = Math.max(1, Math.min(10_000, Number.parseInt(query.page, 10) || 1));
  const limit = Math.max(1, Math.min(50, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
function pick(value, allowed) {
  return typeof value === "string" && allowed.includes(value) ? value : undefined;
}
const safeUser = (u) => u && ({
  id: String(u._id), name: u.name, email: u.email, phone: u.phone || null, role: u.role,
  verified: u.verified || { email: false, phone: false, id: false },
  vehicle: u.vehicle ? { make: u.vehicle.make, model: u.vehicle.model, plate: u.vehicle.plate } : null,
  createdAt: u.createdAt,
});
const brief = (u) => (u && typeof u === "object" && u._id ? { id: String(u._id), name: u.name, email: u.email } : null);

// GET /api/admin/stats — real counts only. Verification counts are null until
// the verification model (next phase) exists; the UI shows "not available yet".
router.get("/stats", asyncWrap(async (_req, res) => {
  const [totalUsers, passengers, drivers, admins, totalRides, scheduledRides, totalBookings, pendingBookings] = await Promise.all([
    User.countDocuments({}), User.countDocuments({ role: "passenger" }), User.countDocuments({ role: "driver" }),
    User.countDocuments({ role: "admin" }), Ride.countDocuments({}), Ride.countDocuments({ status: "scheduled" }),
    Booking.countDocuments({}), Booking.countDocuments({ status: "pending" }),
  ]);
  res.json({
    success: true,
    stats: {
      totalUsers, passengers, drivers, admins, totalRides, scheduledRides, totalBookings, pendingBookings,
      verifications: { available: true,
        pending: await Verification.countDocuments({ status: "pending" }),
        approved: await Verification.countDocuments({ status: "approved" }),
        rejected: await Verification.countDocuments({ status: "rejected" }) },
    },
  });
}));

// GET /api/admin/users?q=&role=&page=&limit=
router.get("/users", asyncWrap(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = {};
  const role = pick(req.query.role, ["passenger", "driver", "admin"]);
  if (role) filter.role = role;
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  if (q) { const rx = new RegExp(escapeRegex(q), "i"); filter.$or = [{ name: rx }, { email: rx }]; }
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  res.json({ success: true, items: items.map(safeUser), page, limit, total });
}));

// GET /api/admin/rides?status=&q=&page=&limit=
router.get("/rides", asyncWrap(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = {};
  const status = pick(req.query.status, ["scheduled", "cancelled", "completed"]);
  if (status) filter.status = status;
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  if (q) { const rx = new RegExp(escapeRegex(q), "i"); filter.$or = [{ "origin.name": rx }, { "destination.name": rx }]; }
  const [items, total] = await Promise.all([
    Ride.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("driver", "name email").lean(),
    Ride.countDocuments(filter),
  ]);
  res.json({
    success: true, page, limit, total,
    items: items.map((r) => ({
      id: String(r._id), driver: brief(r.driver), from: r.origin?.name, to: r.destination?.name,
      date: r.date, departure: r.departure, pricePerSeat: r.pricePerSeat, seatsTotal: r.seatsTotal,
      seatsAvailable: r.seatsAvailable, status: r.status, createdAt: r.createdAt,
    })),
  });
}));

// GET /api/admin/bookings?status=&page=&limit=
router.get("/bookings", asyncWrap(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = {};
  const status = pick(req.query.status, ["pending", "confirmed", "rejected", "cancelled", "completed"]);
  if (status) filter.status = status;
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 40) : "";
  if (q) filter.reference = new RegExp(escapeRegex(q.toUpperCase()));
  const [items, total] = await Promise.all([
    Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate("passenger", "name email").populate("driver", "name email")
      .populate("ride", "origin.name destination.name date departure").lean(),
    Booking.countDocuments(filter),
  ]);
  res.json({
    success: true, page, limit, total,
    items: items.map((b) => ({
      id: String(b._id), reference: b.reference, passenger: brief(b.passenger), driver: brief(b.driver),
      ride: b.ride && b.ride._id ? { id: String(b.ride._id), from: b.ride.origin?.name, to: b.ride.destination?.name, date: b.ride.date, departure: b.ride.departure } : null,
      seats: b.seats, total: b.total, status: b.status, paymentStatus: b.paymentStatus, createdAt: b.createdAt,
    })),
  });
}));

router.get("/users/:id", asyncWrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "User not found.");
  const u = await User.findById(req.params.id).lean();
  if (!u) throw new ApiError(404, "User not found.");
  res.json({ success: true, user: safeUser(u) });
}));

module.exports = router;
