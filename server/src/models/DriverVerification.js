const mongoose = require("mongoose");
const { text, vehicleSchema, documentWritesOnly } = require("./fields");
const revisionSchema = new mongoose.Schema({
  number: { type: Number, required: true, min: 1 },
  licence: { type: mongoose.Schema.Types.ObjectId, required: true },
  rc: { type: mongoose.Schema.Types.ObjectId, required: true },
  vehicle: { type: vehicleSchema, required: true },
  submittedAt: { type: Date, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected"], required: true },
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  rejectionReason: text(1000),
}, { _id: false, strict: "throw" });
const schema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["not_submitted", "pending", "approved", "rejected"], default: "not_submitted", required: true },
  revisions: { type: [revisionSchema], default: [] },
}, { timestamps: true, strict: "throw", autoIndex: false, optimisticConcurrency: true });
schema.index({ driver: 1 }, { unique: true });
schema.index({ status: 1, updatedAt: -1 });
documentWritesOnly(schema);
module.exports = mongoose.models.DriverVerification || mongoose.model("DriverVerification", schema);