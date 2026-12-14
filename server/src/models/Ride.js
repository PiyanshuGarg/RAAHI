const mongoose = require("mongoose");
const { coordinates, dateString, timeString, text, count, amount, locationSchema, schemaOptions, documentWritesOnly } = require("./fields");
const stopSchema = new mongoose.Schema({
  location: { type: locationSchema, required: true },
  time: { type: String, required: true, validate: { validator: timeString, message: "Use HH:MM" } },
  kind: { type: String, required: true, enum: ["pickup", "stop", "dropoff"] }, note: text(500),
}, schemaOptions);
const routeSchema = new mongoose.Schema({
  geometry: { type: [[Number]], required: true, default: undefined, validate: { validator: (value) => Array.isArray(value) && value.length >= 2 && value.every(coordinates), message: "Route needs at least two valid [longitude, latitude] points" } },
  distanceKm: amount(), durationMin: amount(), isSample: { type: Boolean, default: false },
}, schemaOptions);
const preferencesSchema = new mongoose.Schema({
  pets: { type: Boolean, default: false }, smoking: { type: Boolean, default: false }, music: { type: Boolean, default: false },
  luggage: { type: String, enum: ["none", "small", "medium", "large"], default: "medium" },
  maxTwoInBack: { type: Boolean, default: false },
}, schemaOptions);
const rideSchema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  type: { type: String, required: true, enum: ["local", "intercity"] },
  origin: { type: locationSchema, required: true }, destination: { type: locationSchema, required: true },
  stops: { type: [stopSchema], default: () => [] },
  date: { type: String, required: true, validate: { validator: dateString, message: "Use a valid YYYY-MM-DD date" } },
  departure: { type: String, required: true, validate: { validator: timeString, message: "Use HH:MM" } },
  route: { type: routeSchema, required: true }, pricePerSeat: amount(),
  seatsTotal: count(1, 6),
  seatsAvailable: { ...count(0, 6), validate: [{ validator: Number.isInteger, message: "Seats must be an integer" }, { validator: function withinCapacity(value) { return value <= this.seatsTotal; }, message: "Available seats cannot exceed total seats" }] },
  preferences: { type: preferencesSchema, default: () => ({}) },
  status: { type: String, enum: ["scheduled", "cancelled", "completed"], default: "scheduled", required: true },
  instantBooking: { type: Boolean, default: false },
}, { timestamps: true, strict: "throw", autoIndex: false });
rideSchema.index({ status: 1, date: 1, type: 1 });
rideSchema.index({ "origin.id": 1, "destination.id": 1, date: 1, status: 1, type: 1 });
rideSchema.index({ "destination.id": 1, date: 1, status: 1 });
rideSchema.index({ "stops.location.id": 1, date: 1, status: 1 });
rideSchema.index({ driver: 1, date: -1 });
documentWritesOnly(rideSchema);
module.exports = mongoose.models.Ride || mongoose.model("Ride", rideSchema);