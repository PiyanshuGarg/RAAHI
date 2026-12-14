const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Rating = require("../models/Rating");
const RatingReport = require("../models/RatingReport");
const User = require("../models/User");

const MAX_COMMENT = 1000;

/** Trim, strip control characters, collapse whitespace; reject markup. Empty → undefined. */
function sanitizeComment(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ApiError(400, "Comment must be text.");
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return undefined;
  if (clean.length > MAX_COMMENT) throw new ApiError(400, `Comment must be ${MAX_COMMENT} characters or fewer.`);
  if (/[<>]/.test(clean)) throw new ApiError(400, "Comment can't contain < or > characters.");
  return clean;
}

function parseRating(value) {
  if (!Number.isInteger(value) || value < 1 || value > 5) throw new ApiError(400, "Rating must be a whole number from 1 to 5.");
  return value;
}

/** Exact integer aggregation over visible reviews — no floating drift. */
async function summaryFor(revieweeId, session) {
  const [row] = await Rating.aggregate([
    { $match: { reviewee: new mongoose.Types.ObjectId(String(revieweeId)), status: "visible" } },
    { $group: { _id: null, count: { $sum: 1 }, sum: { $sum: "$rating" },
      s1: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } }, s2: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
      s3: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } }, s4: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
      s5: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } } } },
  ]).session(session || null);
  const count = row?.count ?? 0;
  return {
    count,
    // Integer math: round(sum*10/count)/10 gives one decimal place deterministically.
    average: count ? Math.round((row.sum * 10) / count) / 10 : null,
    distribution: { 5: row?.s5 ?? 0, 4: row?.s4 ?? 0, 3: row?.s3 ?? 0, 2: row?.s2 ?? 0, 1: row?.s1 ?? 0 },
  };
}

/**
 * Lock the reviewee row first: concurrent review transactions for the same
 * driver write-conflict and retry, so the recomputed aggregate always sees
 * every committed review. Native update is the sanctioned atomic path.
 */
const lockReviewee = (revieweeId, session) =>
  User.collection.updateOne({ _id: revieweeId }, { $set: { updatedAt: new Date() } }, { session });

async function refreshAggregate(revieweeId, session) {
  const s = await summaryFor(revieweeId, session);
  await User.collection.updateOne({ _id: revieweeId }, { $set: { rating: s.average ?? 0, ratingCount: s.count } }, { session });
  return s;
}

async function transaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e?.code === 11000) throw new ApiError(409, "You have already reviewed this booking.");
    if (/Transaction numbers are only allowed|replica set|does not support transactions/i.test(String(e?.message)) || e?.code === 20) {
      throw new ApiError(503, "Reviews need a MongoDB deployment that supports transactions (Atlas or a replica set).");
    }
    throw e;
  } finally { await session.endSession(); }
}

/** Fail closed if the uniqueness index was never created (see db:indexes:ratings). */
async function requireRatingIndexes() {
  let indexes;
  try { indexes = await Rating.collection.indexes(); } catch { indexes = []; }
  const ok = indexes.some((i) => i.unique === true && JSON.stringify(i.key) === JSON.stringify({ booking: 1, reviewer: 1 }));
  if (!ok) throw new ApiError(503, "Review setup is incomplete. Run npm run db:indexes:ratings on the server first.");
}

/** Public display name: first name + last initial. Never email/phone. */
function publicName(user) {
  const parts = String(user?.name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "RAAHI traveller";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

function serializeRating(doc, { viewerId, admin = false } = {}) {
  const reviewer = doc.reviewer && doc.reviewer._id ? doc.reviewer : null;
  const ride = doc.ride && doc.ride._id ? doc.ride : null;
  const out = {
    id: String(doc._id),
    rating: doc.rating,
    comment: doc.comment || "",
    reviewerName: reviewer ? publicName(reviewer) : "RAAHI traveller",
    reviewerAvatar: reviewer?.avatar || "",
    ride: ride ? { id: String(ride._id), from: ride.origin?.name, to: ride.destination?.name, date: ride.date } : { id: String(doc.ride?._id ?? doc.ride) },
    revieweeId: String(doc.reviewee?._id ?? doc.reviewee),
    createdAt: new Date(doc.createdAt).toISOString(),
    mine: viewerId ? String(reviewer?._id ?? doc.reviewer) === String(viewerId) : false,
  };
  if (viewerId && out.mine) out.bookingId = String(doc.booking);
  if (admin) {
    Object.assign(out, {
      status: doc.status, reportCount: doc.reportCount, bookingId: String(doc.booking),
      reviewer: reviewer ? { id: String(reviewer._id), name: reviewer.name, email: reviewer.email } : null,
      reviewee: doc.reviewee && doc.reviewee._id ? { id: String(doc.reviewee._id), name: doc.reviewee.name, email: doc.reviewee.email } : null,
      moderation: (doc.moderation || []).map((m) => ({ action: m.action, reason: m.reason, at: new Date(m.at).toISOString() })),
    });
  }
  return out;
}

module.exports = { Rating, RatingReport, sanitizeComment, parseRating, summaryFor, lockReviewee, refreshAggregate, transaction, requireRatingIndexes, serializeRating, publicName, MAX_COMMENT };
