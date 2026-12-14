const mongoose = require("mongoose");
const { text, documentWritesOnly } = require("./fields");
const schema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  action: { ...text(80, true), enum: ["admin_login", "admin_created", "admin_promoted", "verification_submitted", "verification_resubmitted", "document_reviewed", "verification_approved", "verification_rejected", "review_hidden", "review_restored", "conversation_reviewed", "conversation_report_resolved", "sos_triggered", "sos_cancel", "sos_acknowledge", "sos_resolve", "sos_accessed", "trips_accessed", "payments_accessed", "payment_refund"] },
  target: { type: mongoose.Schema.Types.ObjectId, required: true },
  metadata: { type: new mongoose.Schema({ revision: Number, documentKind: { type: String, enum: ["licence", "rc"] }, reason: { type: String, trim: true, maxlength: 300 } }, { _id: false, strict: "throw" }), default: () => ({}) },
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw", autoIndex: false });
schema.index({ createdAt: -1 });
schema.index({ action: 1, createdAt: -1 });
documentWritesOnly(schema);
schema.pre("save", function(next) { next(this.isNew ? undefined : new Error("Audit logs are append-only.")); });
for (const method of ["deleteOne", "deleteMany", "findOneAndDelete"]) schema.pre(method, function(next) { next(new Error("Audit logs cannot be deleted through the application.")); });
schema.pre("deleteOne", { document: true, query: false }, function(next) { next(new Error("Audit logs cannot be deleted through the application.")); });
module.exports = mongoose.models.AuditLog || mongoose.model("AuditLog", schema);