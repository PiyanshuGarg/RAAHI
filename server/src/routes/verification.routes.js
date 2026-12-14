const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const { requireAuth, requireRole, requireAdmin } = require("../middleware/auth");
const { vehicleSchema } = require("../models/fields");
const v = require("../services/verification");
const AuditLog = require("../models/AuditLog");
const User = require("../models/User");
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const driver = express.Router();
driver.use(requireAuth, requireRole("driver"));
driver.get("/", wrap(async (req, res) => res.json({ success: true, verification: v.serialize(await v.Verification.findOne({ driver: req.user._id })) })));
driver.post("/documents/:kind", rateLimit({ windowMs: 3600000, limit: 12, keyGenerator: req => String(req.user._id), standardHeaders: "draft-7", legacyHeaders: false }),
  express.raw({ type: "application/octet-stream", limit: v.MAX_DOCUMENT_BYTES }), wrap(async (req, res) => {
    if (!["licence", "rc"].includes(req.params.kind)) throw new ApiError(400, "Invalid document kind.");
    const current = await v.Verification.findOne({ driver: req.user._id });
    if (current && ["pending", "approved"].includes(current.status)) throw new ApiError(409, "Your application cannot be replaced while pending or approved.");
    res.status(201).json({ success: true, document: await v.upload(req.user._id, req.params.kind, req.body) });
  }));
driver.post("/submit", wrap(async (req, res) => {
  await v.requireIndexes();
  const { licence, rc, vehicle } = req.body || {};
  if (![licence, rc].every(mongoose.isValidObjectId) || licence === rc) throw new ApiError(400, "Upload both documents before submitting.");
  // Reuse the existing embedded vehicle validation; never mutate User.vehicle.
  const Vehicle = mongoose.models.VerificationVehicleValidation || mongoose.model("VerificationVehicleValidation", new mongoose.Schema({ vehicle: { type: vehicleSchema, required: true } }));
  const checked = new Vehicle({ vehicle }); await checked.validate();
  const result = await v.transaction(async session => {
    let doc = await v.Verification.findOne({ driver: req.user._id }).session(session);
    if (doc && !["not_submitted", "rejected"].includes(doc.status)) throw new ApiError(409, "This application is already pending or approved.");
    if (doc?.revisions.length >= 50) throw new ApiError(409, "Application revision limit reached. Contact the administrator.");
    for (const [id, kind] of [[licence, "licence"], [rc, "rc"]]) {
      const bound = await v.files().updateOne({ _id: new mongoose.Types.ObjectId(id), "metadata.owner": req.user._id, "metadata.kind": kind, "metadata.bound": false },
        { $set: { "metadata.bound": true } }, { session });
      if (bound.modifiedCount !== 1) throw new ApiError(400, "Use your own newly uploaded licence and RC documents.");
    }
    if (!doc) doc = new v.Verification({ driver: req.user._id });
    doc.revisions.push({ number: doc.revisions.length + 1, licence, rc, vehicle: checked.vehicle.toObject(), submittedAt: new Date(), status: "pending" });
    doc.status = "pending"; await doc.save({ session });
    await v.event(doc, req.user._id, doc.revisions.length === 1 ? "verification_submitted" : "verification_resubmitted", session);
    return doc;
  });
  res.status(201).json({ success: true, verification: v.serialize(result) });
}));

const documents = express.Router();
documents.use(requireAuth);
documents.post("/:id/access", wrap(async (req, res) => {
  await v.authorizedFile(req.user, req.params.id);
  if (!env.jwtSecret) throw new ApiError(503, "Document access is not configured.");
  const token = jwt.sign({ sub: String(req.user._id), document: req.params.id, purpose: "driver-document" }, env.jwtSecret,
    { expiresIn: v.ACCESS_SECONDS, audience: "raahi-document", issuer: "raahi" });
  res.set("Cache-Control", "no-store").json({ success: true, token, expiresIn: v.ACCESS_SECONDS });
}));
documents.get("/:id/content", wrap(async (req, res) => {
  let grant;
  try { grant = jwt.verify(req.query.access, env.jwtSecret, { audience: "raahi-document", issuer: "raahi", algorithms: ["HS256"] }); }
  catch { throw new ApiError(401, "Document access expired. Open the document again."); }
  if (grant.sub !== String(req.user._id) || grant.document !== req.params.id || grant.purpose !== "driver-document") throw new ApiError(403, "Document access is not allowed.");
  const file = await v.authorizedFile(req.user, req.params.id);
  if (req.user.role === "admin") await v.audit(req.user._id, "document_reviewed", file._id, { documentKind: file.metadata.kind });
  res.set({ "Content-Type": file.metadata.mime, "Content-Length": String(file.length), "Cache-Control": "private, no-store, max-age=0",
    "Content-Disposition": `inline; filename="${file.metadata.kind}.${file.metadata.mime === "application/pdf" ? "pdf" : file.metadata.mime === "image/png" ? "png" : "jpg"}"`,
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "sandbox" });
  const stream = v.bucket().openDownloadStream(file._id);
  stream.on("error", () => res.destroy()); res.on("close", () => stream.destroy()); stream.pipe(res);
}));

const admin = express.Router();
admin.use(requireAdmin);
const paging = q => { const page = Math.max(1, Math.min(10000, parseInt(q.page) || 1)); const limit = 20; return { page, limit, skip: (page - 1) * limit }; };
const regex = q => new RegExp(String(q).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
admin.get("/verifications", wrap(async (req, res) => {
  const { page, limit, skip } = paging(req.query); const filter = {};
  if (["pending", "approved", "rejected"].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.q) { const people = await User.find({ $or: [{ name: regex(req.query.q) }, { email: regex(req.query.q) }] }).select("_id").lean(); filter.driver = { $in: people.map(p => p._id) }; }
  const [items, total] = await Promise.all([v.Verification.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).populate("driver", "name email phone"), v.Verification.countDocuments(filter)]);
  res.json({ success: true, items: items.map(d => v.serialize(d, d.driver)), page, limit, total });
}));
admin.post("/verifications/:id/review", wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Application not found.");
  const { decision, reason, revision } = req.body || {};
  if (!["approved", "rejected"].includes(decision)) throw new ApiError(400, "Choose approve or reject.");
  if (decision === "rejected" && (typeof reason !== "string" || !reason.trim() || reason.trim().length > 1000)) throw new ApiError(400, "A rejection reason of 1–1000 characters is required.");
  const result = await v.transaction(async session => {
    const doc = await v.Verification.findById(req.params.id).session(session);
    if (!doc) throw new ApiError(404, "Application not found.");
    const current = doc.revisions.at(-1);
    if (doc.status !== "pending" || revision !== current?.number) throw new ApiError(409, "This application changed or was already reviewed. Refresh the queue.");
    if (String(doc.driver) === String(req.user._id)) throw new ApiError(403, "You cannot review your own application.");
    current.status = decision; current.reviewedAt = new Date(); current.reviewedBy = req.user._id;
    current.rejectionReason = decision === "rejected" ? reason.trim() : undefined;
    doc.status = decision; await doc.save({ session });
    await v.event(doc, req.user._id, `verification_${decision}`, session);
    return doc;
  });
  res.json({ success: true, verification: v.serialize(result) });
}));
admin.get("/audit-logs", wrap(async (req, res) => {
  const { page, limit, skip } = paging(req.query); const filter = {};
  if (req.query.q) filter.action = regex(req.query.q);
  const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("actor", "name email").lean(), AuditLog.countDocuments(filter)]);
  res.json({ success: true, page, limit, total, items: items.map(d => ({ id: String(d._id), actor: d.actor ? { name: d.actor.name, id: String(d.actor._id) } : null, action: d.action, target: String(d.target), createdAt: d.createdAt, metadata: d.metadata || {} })) });
}));
module.exports = { driver, documents, admin };