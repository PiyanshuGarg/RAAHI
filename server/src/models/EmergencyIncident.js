const mongoose = require("mongoose");
const { documentWritesOnly } = require("./fields");
const schema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: "Trip", required: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  clientId: { type: String, required: true, maxlength: 64, match: /^[A-Za-z0-9_-]{8,64}$/ },
  status: { type: String, enum: ["open", "acknowledged", "resolved", "cancelled"], default: "open" },
  location: { type: new mongoose.Schema({ latitude: Number, longitude: Number, accuracy: Number, timestamp: Date }, { _id: false }), default: undefined },
  reason: { type: String, trim: true, maxlength: 300 }, handledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, handledAt: Date,
}, { timestamps: true, strict: "throw", autoIndex: false });
schema.index({ trip: 1, reporter: 1, clientId: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });
documentWritesOnly(schema);
module.exports = mongoose.models.EmergencyIncident || mongoose.model("EmergencyIncident", schema);
