const express = require("express");
const mongoose = require("mongoose");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const tracking = require("../services/tracking");
const AuditLog = require("../models/AuditLog");
const Booking = require("../models/Booking");
const ApiError = require("../utils/ApiError");
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const router = express.Router(), admin = express.Router();
router.use(requireAuth);
router.get("/:bookingId", wrap(async (req, res) => res.json(await tracking.snapshot(req.params.bookingId, req.user._id))));
router.post("/:bookingId/start", wrap(async (req, res) => res.json(await tracking.start(req.params.bookingId, req.user))));
router.post("/:bookingId/end", wrap(async (req, res) => res.json(await tracking.end(req.params.bookingId, req.user))));
router.post("/:bookingId/sos", wrap(async (req, res) => res.json({ incident: await tracking.sos(req.params.bookingId, req.user, req.body.clientId) })));
router.post("/incidents/:id/cancel", wrap(async (req, res) => res.json({ incident: await tracking.incidentAction(req.params.id, req.user, "cancel", req.body.reason) })));
admin.use(requireAdmin);
const paging = (req) => ({ page: Math.max(1, Math.min(10000, parseInt(req.query.page, 10) || 1)), limit: 20 });
async function searchBookings(q) {
  if (!q) return null;
  const safe = String(q).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return Booking.find({ reference: { $regex: safe, $options: "i" } }).distinct("_id");
}
admin.get("/sos-incidents", wrap(async (req, res) => {
  const { page, limit } = paging(req), filter = {};
  if (req.query.status) { if (!["open", "acknowledged", "resolved", "cancelled"].includes(req.query.status)) throw new ApiError(400, "Invalid incident status."); filter.status = req.query.status; }
  const ids = await searchBookings(req.query.q); if (ids) filter.booking = { $in: ids };
  await new AuditLog({ actor: req.user._id, action: "sos_accessed", target: req.user._id }).save();
  const [rows, total] = await Promise.all([tracking.Incident.find(filter).populate("reporter", "name").populate("booking", "reference").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), tracking.Incident.countDocuments(filter)]);
  res.json({ items: rows.map((i) => ({ ...tracking.incidentJSON(i), bookingId: String(i.booking?._id || i.booking), reference: i.booking?.reference || "—" })), total, page, limit });
}));
admin.get("/active-trips", wrap(async (req, res) => {
  const { page, limit } = paging(req), filter = { status: "in_progress" };
  const ids = await searchBookings(req.query.q); if (ids) filter.booking = { $in: ids };
  await new AuditLog({ actor: req.user._id, action: "trips_accessed", target: req.user._id }).save();
  const [rows, total] = await Promise.all([tracking.Trip.find(filter).populate("booking", "reference status").populate("ride", "origin destination status").populate("driver passenger", "name").sort({ startedAt: -1 }).skip((page-1)*limit).limit(limit), tracking.Trip.countDocuments(filter)]);
  // Overview intentionally never exposes live coordinates; SOS has its captured snapshot.
  res.json({ items: rows.map((t) => ({ id: String(t._id), reference: t.booking?.reference || "—", status: t.booking?.status === "confirmed" && t.ride?.status === "scheduled" ? t.status : "stopped", route: `${t.ride?.origin?.name || "—"} → ${t.ride?.destination?.name || "—"}`, driver: t.driver?.name, passenger: t.passenger?.name, startedAt: t.startedAt })), total, page, limit });
}));
for (const action of ["acknowledge", "resolve"]) admin.patch(`/sos-incidents/:id/${action}`, wrap(async (req, res) => res.json({ incident: await tracking.incidentAction(req.params.id, req.user, action, req.body.reason) })));
module.exports = { router, admin };
