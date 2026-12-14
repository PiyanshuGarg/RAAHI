const mongoose = require("mongoose");
const { text, documentWritesOnly } = require("./fields");

const TYPES = ["booking_requested", "booking_request_received", "booking_confirmed", "booking_rejected", "booking_cancelled", "ride_cancelled", "verification_submitted", "verification_resubmitted", "verification_approved", "verification_rejected", "ride_completed", "review_received", "message_received", "trip_started", "trip_completed", "location_sharing_started", "sos_triggered", "sos_cancelled", "payment_success", "payment_failed", "cash_selected", "cash_collected", "refund_initiated", "refund_completed", "refund_failed"];

// No auth secrets or contact details are ever stored here — only display text and IDs.
const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  type: { type: String, enum: TYPES, required: true },
  title: text(120, true),
  message: text(500, true),
  relatedBooking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking" },
  relatedRide: { type: mongoose.Schema.Types.ObjectId, ref: "Ride" },
  relatedVerification: { type: mongoose.Schema.Types.ObjectId, ref: "DriverVerification" },
  isRead: { type: Boolean, default: false, required: true },
  // One notification per (event, recipient): retried requests never duplicate.
  dedupeKey: text(200, true),
}, { timestamps: true, strict: "throw", autoIndex: false });

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true });
documentWritesOnly(notificationSchema);

module.exports = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
module.exports.TYPES = TYPES;
