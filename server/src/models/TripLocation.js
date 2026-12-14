const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: "Trip", required: true },
  latitude: { type: Number, min: -90, max: 90, required: true }, longitude: { type: Number, min: -180, max: 180, required: true },
  accuracy: { type: Number, min: 0, max: 10000, required: true }, heading: { type: Number, min: 0, max: 360, default: null },
  timestamp: { type: Date, required: true }, expiresAt: { type: Date, required: true },
}, { strict: "throw", autoIndex: false });
schema.index({ trip: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.models.TripLocation || mongoose.model("TripLocation", schema);
