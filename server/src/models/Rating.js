const mongoose = require("mongoose");
const { text, count, documentWritesOnly } = require("./fields");

/**
 * One passenger review of the driver for one completed booking. Reviewer,
 * reviewee and ride are always derived on the server from the booking.
 * Original rating/comment are never edited; moderation only toggles status.
 */
const moderationSchema = new mongoose.Schema({
  by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, enum: ["hidden", "restored"], required: true },
  reason: text(300, true),
  at: { type: Date, required: true },
}, { _id: false, strict: "throw" });

const ratingSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
  ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride", required: true },
  reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  reviewee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  rating: count(1, 5),
  comment: text(1000),
  status: { type: String, enum: ["visible", "hidden"], default: "visible", required: true },
  reportCount: { ...count(0, Number.MAX_SAFE_INTEGER), default: 0 },
  moderation: { type: [moderationSchema], default: () => [] },
}, { timestamps: true, strict: "throw", autoIndex: false });

ratingSchema.index({ booking: 1, reviewer: 1 }, { unique: true });
ratingSchema.index({ reviewee: 1, status: 1, createdAt: -1 });
ratingSchema.index({ ride: 1, createdAt: -1 });
ratingSchema.index({ reviewer: 1, createdAt: -1 });
ratingSchema.index({ reportCount: -1, createdAt: -1 });
documentWritesOnly(ratingSchema);

module.exports = mongoose.models.Rating || mongoose.model("Rating", ratingSchema);
