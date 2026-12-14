const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Verification = require("../models/DriverVerification");
const AuditLog = require("../models/AuditLog");
const Notification = require("../models/Notification");
const BUCKET = "driverDocuments";
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const ACCESS_SECONDS = 60;
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });
const files = () => mongoose.connection.db.collection(`${BUCKET}.files`);
const audit = (actor, action, target, metadata = {}, session) => new AuditLog({ actor, action, target, metadata }).save(session ? { session } : undefined);

async function requireIndexes() {
  let indexes;
  try { indexes = await Verification.collection.indexes(); } catch { indexes = []; }
  if (!indexes.some(i => i.unique === true && Object.keys(i.key).length === 1 && i.key.driver === 1)) {
    throw new ApiError(503, "Verification setup is incomplete. Run npm run db:indexes:verification on the server before accepting applications.");
  }
}

async function transaction(fn) {
  const session = await mongoose.startSession();
  try { return await session.withTransaction(() => fn(session)); }
  catch (e) {
    if (e.code === 20 || e.codeName === "IllegalOperation") throw new ApiError(503, "Verification requires MongoDB transactions. Check your replica set configuration.");
    if (e.code === 11000 || e.name === "VersionError") throw new ApiError(409, "This application changed. Refresh and try again.");
    throw e;
  } finally { await session.endSession(); }
}

async function validateDocument(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_DOCUMENT_BYTES) throw new ApiError(413, "Each document must be between 1 byte and 5 MiB.");
  const { fileTypeFromBuffer } = await import("file-type");
  let detected;
  try { detected = await fileTypeFromBuffer(bytes); } catch { throw new ApiError(400, "Invalid document content."); }
  if (!["application/pdf", "image/jpeg", "image/png"].includes(detected?.mime)) throw new ApiError(400, "Upload a valid PDF, JPG or PNG document.");
  try {
    if (detected.mime === "application/pdf") {
      const { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef } = require("pdf-lib");
      const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false, throwOnInvalidObject: true });
      if (!pdf.getPageCount() || pdf.getPageCount() > 20) throw new Error("Page limit");
      // Reject active content, attachments and external actions, including compressed objects.
      const forbidden = new Set(["JS", "JavaScript", "OpenAction", "AA", "EmbeddedFiles", "EF", "Launch", "RichMedia", "XFA", "URI", "SubmitForm", "GoToR"]);
      const visited = new Set(); let count = 0;
      function inspect(object, depth = 0) {
        if (!object || visited.has(object)) return;
        if (++count > 100000 || depth > 100) throw new Error("PDF complexity");
        visited.add(object);
        if (object instanceof PDFRef) return inspect(pdf.context.lookup(object), depth + 1);
        if (object instanceof PDFName && forbidden.has(object.decodeText())) throw new Error("Active PDF");
        if (object instanceof PDFArray) for (const value of object.asArray()) inspect(value, depth + 1);
        const dict = object instanceof PDFDict ? object : object.dict;
        if (dict instanceof PDFDict) for (const [key, value] of dict.entries()) {
          if (forbidden.has(key.decodeText())) throw new Error("Active PDF");
          inspect(value, depth + 1);
        }
      }
      for (const [, object] of pdf.context.enumerateIndirectObjects()) inspect(object);
      bytes = Buffer.from(await pdf.save());
    } else {
      const sharp = require("sharp");
      const image = sharp(bytes, { limitInputPixels: 25000000, failOn: "warning" });
      bytes = detected.mime === "image/png" ? await image.png().toBuffer() : await image.jpeg().toBuffer();
    }
    if (bytes.length > MAX_DOCUMENT_BYTES) throw new Error("Normalized size");
  } catch { throw new ApiError(400, "Document is damaged, encrypted, too complex or contains unsupported active content."); }
  return { bytes, mime: detected.mime };
}

async function upload(owner, kind, bytes) {
  const valid = await validateDocument(bytes);
  const stream = bucket().openUploadStream(`${kind}-${new mongoose.Types.ObjectId()}`, {
    metadata: { owner, kind, mime: valid.mime, bound: false },
  });
  await new Promise((resolve, reject) => { stream.on("finish", resolve); stream.on("error", reject); stream.end(valid.bytes); });
  return { id: String(stream.id), kind, mime: valid.mime, size: valid.bytes.length };
}

async function authorizedFile(user, id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, "Document not found.");
  const file = await files().findOne({ _id: new mongoose.Types.ObjectId(id) });
  if (!file || (user.role !== "admin" && String(file.metadata.owner) !== String(user._id))) throw new ApiError(404, "Document not found.");
  // Admins only see files that were actually submitted, not abandoned drafts.
  if (user.role === "admin" && !file.metadata.bound) throw new ApiError(404, "Document not found.");
  return file;
}

function serialize(doc, driver) {
  if (!doc) return { id: null, status: "not_submitted", revisions: [] };
  return {
    id: String(doc._id), status: doc.status,
    ...(driver ? { driver: { id: String(driver._id), name: driver.name, email: driver.email, phone: driver.phone || null } } : {}),
    revisions: doc.revisions.map(r => ({ number: r.number, licence: String(r.licence), rc: String(r.rc), vehicle: r.vehicle,
      submittedAt: r.submittedAt, status: r.status, reviewedAt: r.reviewedAt || null,
      reviewedBy: r.reviewedBy ? String(r.reviewedBy) : null, rejectionReason: r.rejectionReason || null })),
  };
}

async function event(doc, actor, action, session) {
  const revision = doc.revisions.at(-1);
  await audit(actor, action, doc._id, { revision: revision.number }, session);
  const type = action;
  const title = { verification_submitted: "Verification submitted", verification_resubmitted: "Verification resubmitted", verification_approved: "Driver verification approved", verification_rejected: "Driver verification rejected" }[type];
  const message = revision.status === "approved" ? "Your documents were approved. You can now publish rides."
    : revision.status === "rejected" ? `Your application was rejected: ${revision.rejectionReason}`.slice(0, 500)
    : "Your driver documents are waiting for admin review.";
  await new Notification({ recipient: doc.driver, type, title, message, relatedVerification: doc._id,
    dedupeKey: `${type}:${doc._id}:${revision.number}:${doc.driver}` }).save({ session });
}

async function requireApproved(req, _res, next) {
  try {
    await requireIndexes();
    const verification = await Verification.findOne({ driver: req.user._id, status: "approved" });
    if (!verification) throw new ApiError(403, "Driver verification must be approved before you publish a ride. Visit Driver verification.");
    next();
  } catch (e) { next(e); }
}
module.exports = { Verification, bucket, files, BUCKET, MAX_DOCUMENT_BYTES, ACCESS_SECONDS, upload, authorizedFile, serialize, transaction, event, audit, requireApproved, requireIndexes };