const mongoose = require("mongoose");
const { documentWritesOnly } = require("./fields");
const schema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
  ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride", required: true },
  passenger: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  driver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["in_progress", "completed", "cancelled"], required: true },
  startedAt: { type: Date, required: true }, endedAt: Date, sharingStartedAt: Date,
}, { timestamps: true, strict: "throw", autoIndex: false });
schema.index({ booking: 1 }, { unique: true });
schema.index({ status: 1, startedAt: -1 });
documentWritesOnly(schema);
module.exports = mongoose.models.Trip || mongoose.model("Trip", schema);
