const mongoose = require("mongoose");
const { text, count, amount, documentWritesOnly } = require("./fields");
const bookingSchema = new mongoose.Schema({
  reference: { ...text(100, true), uppercase: true, match: /^[A-Z0-9-]+$/ },
  ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride", required: true },
  passenger: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  // Ride owner at request time; optional so pre-existing documents stay valid.
  driver: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  seats: count(1, 6), total: amount(),
  status: { type: String, enum: ["pending", "confirmed", "rejected", "cancelled", "completed"], default: "pending", required: true },
  paymentMethod: { type: String, enum: ["online", "cash"] },
  paymentStatus: { type: String, enum: ["pending", "processing", "paid", "failed", "cash_pending", "cash_collected", "refund_pending", "partially_refunded", "refunded"], default: "pending", required: true },
}, { timestamps: true, strict: "throw", autoIndex: false });
bookingSchema.index({ reference: 1 }, { unique: true });
bookingSchema.index({ passenger: 1, createdAt: -1 });
bookingSchema.index({ ride: 1, status: 1 });
bookingSchema.index({ ride: 1, passenger: 1, status: 1 });
bookingSchema.index({ driver: 1, status: 1, createdAt: -1 });
documentWritesOnly(bookingSchema);
module.exports = mongoose.models.Booking || mongoose.model("Booking", bookingSchema);