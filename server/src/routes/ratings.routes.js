const express = require("express");
const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Booking = require("../models/Booking");
const Ride = require("../models/Ride");
const User = require("../models/User");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { notify } = require("../services/notifications");
const { audit } = require("../services/verification");
const R = require("../services/ratings");

const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const router = express.Router();
const admin = express.Router();

function objectId(value, label) {
  if (typeof value !== "string" || !/^[a-f0-9]{24}$/i.test(value)) throw new ApiError(400, `Invalid ${label} ID.`);
  return new mongoose.Types.ObjectId(value);
}
function paging(query, max = 20) {
  const page = Math.max(1, Math.min(10_000, Number.parseInt(query.page, 10) || 1));
  const limit = Math.max(1, Math.min(max, Number.parseInt(query.limit, 10) || 10));
  return { page, limit, skip: (page - 1) * limit };
}
const SORTS = { newest: { createdAt: -1, _id: -1 }, highest: { rating: -1, createdAt: -1 }, lowest: { rating: 1, createdAt: -1 } };
const REVIEWER_FIELDS = "name avatar";
const RIDE_FIELDS = "origin.name destination.name date";
function reason(value, label = "reason") {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < 3 || text.length > 300 || /[<>]/.test(text)) throw new ApiError(400, `Give a ${label} between 3 and 300 characters.`);
  return text;
}

// POST /api/ratings — passenger reviews the driver of their own completed booking.
// Only bookingId is trusted from the client; ride, reviewer and reviewee are derived.
router.post("/", requireAuth, asyncWrap(async (req, res) => {
  const bookingId = objectId(req.body?.bookingId, "booking");
  const rating = R.parseRating(req.body?.rating);
  const comment = R.sanitizeComment(req.body?.comment);
  await R.requireRatingIndexes();

  const saved = await R.transaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    // Same 404 for missing and not-yours so other bookings aren't revealed.
    if (!booking || !booking.passenger.equals(req.user._id)) throw new ApiError(404, "Booking not found.");
    if (booking.status !== "completed") throw new ApiError(409, "Only completed trips can be reviewed.");
    const ride = await Ride.findById(booking.ride).session(session);
    if (!ride || ride.status !== "completed") throw new ApiError(409, "Only completed trips can be reviewed.");
    if (booking.driver && !booking.driver.equals(ride.driver)) throw new ApiError(409, "This booking doesn't match the ride's driver.");
    if (ride.driver.equals(req.user._id)) throw new ApiError(403, "You can't review your own ride.");

    await R.lockReviewee(ride.driver, session);
    if (await R.Rating.findOne({ booking: booking._id, reviewer: req.user._id }).session(session)) {
      throw new ApiError(409, "You have already reviewed this booking.");
    }
    const doc = await new R.Rating({ booking: booking._id, ride: ride._id, reviewer: req.user._id, reviewee: ride.driver, rating, comment }).save({ session });
    const summary = await R.refreshAggregate(ride.driver, session);
    // Same transaction: the notification exists only if the review commits.
    await notify({ recipient: ride.driver, type: "review_received", ride, booking, actorName: R.publicName(req.user), session });
    return { id: doc._id, summary };
  });
  const fresh = await R.Rating.findById(saved.id).populate("reviewer", REVIEWER_FIELDS).populate("ride", RIDE_FIELDS);
  res.status(201).json({ rating: R.serializeRating(fresh, { viewerId: req.user._id }), summary: saved.summary, message: "Thanks — your review was submitted." });
}));

// GET /api/ratings/my-reviews — reviews the signed-in user wrote.
router.get("/my-reviews", requireAuth, asyncWrap(async (req, res) => {
  const docs = await R.Rating.find({ reviewer: req.user._id }).sort({ createdAt: -1 }).limit(200).populate("reviewer", REVIEWER_FIELDS).populate("ride", RIDE_FIELDS);
  res.json({ ratings: docs.map((d) => ({ ...R.serializeRating(d, { viewerId: req.user._id }), hidden: d.status === "hidden" })) });
}));

// GET /api/ratings/booking/:bookingId — the review for one of my bookings, plus eligibility.
router.get("/booking/:bookingId", requireAuth, asyncWrap(async (req, res) => {
  const id = objectId(req.params.bookingId, "booking");
  const booking = await Booking.findById(id);
  if (!booking || !booking.passenger.equals(req.user._id)) throw new ApiError(404, "Booking not found.");
  const doc = await R.Rating.findOne({ booking: id, reviewer: req.user._id }).populate("reviewer", REVIEWER_FIELDS).populate("ride", RIDE_FIELDS);
  res.json({ rating: doc ? R.serializeRating(doc, { viewerId: req.user._id }) : null, eligible: !doc && booking.status === "completed" });
}));

async function loadDriver(id) {
  const driverId = objectId(id, "driver");
  const exists = await User.exists({ _id: driverId });
  if (!exists) throw new ApiError(404, "Driver not found.");
  return driverId;
}

// GET /api/ratings/driver/:driverId/summary — public; visible reviews only.
router.get("/driver/:driverId/summary", asyncWrap(async (req, res) => {
  const driverId = await loadDriver(req.params.driverId);
  res.json({ summary: await R.summaryFor(driverId) });
}));

// GET /api/ratings/driver/:driverId?page=&limit=&sort=newest|highest|lowest — public.
router.get("/driver/:driverId", asyncWrap(async (req, res) => {
  const driverId = await loadDriver(req.params.driverId);
  const { page, limit, skip } = paging(req.query);
  const sort = SORTS[req.query.sort] || SORTS.newest;
  const filter = { reviewee: driverId, status: "visible" };
  const [docs, total] = await Promise.all([
    R.Rating.find(filter).sort(sort).skip(skip).limit(limit).populate("reviewer", REVIEWER_FIELDS).populate("ride", RIDE_FIELDS),
    R.Rating.countDocuments(filter),
  ]);
  res.json({ ratings: docs.map((d) => R.serializeRating(d)), page, limit, total, hasMore: skip + docs.length < total });
}));

// POST /api/ratings/:ratingId/report — flag for admin review; never changes the review.
router.post("/:ratingId/report", requireAuth, asyncWrap(async (req, res) => {
  const id = objectId(req.params.ratingId, "review");
  const why = reason(req.body?.reason);
  await R.transaction(async (session) => {
    const doc = await R.Rating.findById(id).session(session);
    if (!doc || doc.status !== "visible") throw new ApiError(404, "Review not found.");
    if (doc.reviewer.equals(req.user._id)) throw new ApiError(403, "You can't report your own review.");
    if (await R.RatingReport.findOne({ rating: id, reporter: req.user._id }).session(session)) throw new ApiError(409, "You already reported this review.");
    await new R.RatingReport({ rating: id, reporter: req.user._id, reason: why }).save({ session });
    await R.Rating.collection.updateOne({ _id: id }, { $inc: { reportCount: 1 }, $set: { updatedAt: new Date() } }, { session });
  }).catch((e) => { if (e.status === 409 && /already reviewed/.test(e.message)) throw new ApiError(409, "You already reported this review."); throw e; });
  res.status(201).json({ message: "Thanks — an admin will look at this review." });
}));

// ---- Admin moderation (/api/admin/reviews) ----
admin.use("/reviews", requireAdmin);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

admin.get("/reviews", asyncWrap(async (req, res) => {
  const { page, limit, skip } = paging(req.query, 50);
  const filter = {};
  if (req.query.status === "visible" || req.query.status === "hidden") filter.status = req.query.status;
  else if (req.query.status === "reported") filter.reportCount = { $gt: 0 };
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    const users = await User.find({ $or: [{ name: rx }, { email: rx }] }).limit(200).distinct("_id");
    filter.$or = [{ comment: rx }, { reviewer: { $in: users } }, { reviewee: { $in: users } }];
  }
  const sort = filter.reportCount ? { reportCount: -1, createdAt: -1 } : { createdAt: -1 };
  const [docs, total] = await Promise.all([
    R.Rating.find(filter).sort(sort).skip(skip).limit(limit).populate("reviewer", "name email avatar").populate("reviewee", "name email").populate("ride", RIDE_FIELDS),
    R.Rating.countDocuments(filter),
  ]);
  res.json({ items: docs.map((d) => R.serializeRating(d, { admin: true })), page, limit, total });
}));

admin.get("/reviews/:id/reports", asyncWrap(async (req, res) => {
  const id = objectId(req.params.id, "review");
  const reports = await R.RatingReport.find({ rating: id }).sort({ createdAt: -1 }).limit(100).populate("reporter", "name email");
  res.json({ reports: reports.map((r) => ({ id: String(r._id), reason: r.reason, reporter: r.reporter ? { id: String(r.reporter._id), name: r.reporter.name, email: r.reporter.email } : null, createdAt: new Date(r.createdAt).toISOString() })) });
}));

function moderate(action) {
  const from = action === "hidden" ? "visible" : "hidden";
  return asyncWrap(async (req, res) => {
    const id = objectId(req.params.id, "review");
    const why = reason(req.body?.reason);
    await R.transaction(async (session) => {
      const doc = await R.Rating.findById(id).session(session);
      if (!doc) throw new ApiError(404, "Review not found.");
      await R.lockReviewee(doc.reviewee, session);
      const at = new Date();
      // Conditional update: the original rating/comment are never touched.
      const r = await R.Rating.collection.updateOne(
        { _id: id, status: from },
        { $set: { status: action === "hidden" ? "hidden" : "visible", updatedAt: at }, $push: { moderation: { by: req.user._id, action, reason: why, at } } },
        { session },
      );
      if (r.modifiedCount !== 1) throw new ApiError(409, `This review is already ${action === "hidden" ? "hidden" : "visible"}.`);
      await R.refreshAggregate(doc.reviewee, session);
      await audit(req.user._id, action === "hidden" ? "review_hidden" : "review_restored", id, { reason: why }, session);
    });
    const fresh = await R.Rating.findById(id).populate("reviewer", "name email avatar").populate("reviewee", "name email").populate("ride", RIDE_FIELDS);
    res.json({ review: R.serializeRating(fresh, { admin: true }) });
  });
}
admin.patch("/reviews/:id/hide", moderate("hidden"));
admin.patch("/reviews/:id/restore", moderate("restored"));

module.exports = { public: router, admin };
