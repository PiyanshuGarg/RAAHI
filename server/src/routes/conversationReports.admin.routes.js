const express = require("express");
const ApiError = require("../utils/ApiError");
const AuditLog = require("../models/AuditLog");
const Conversation = require("../models/Conversation");
const ConversationReport = require("../models/ConversationReport");
const Message = require("../models/Message");
const { requireAdmin } = require("../middleware/auth");
const chat = require("../services/chat");

const router = express.Router();
const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const REVIEW_LIMIT = 200;

function reasonFrom(body) {
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 10 || reason.length > 300) throw new ApiError(400, "A moderation reason of 10–300 characters is required and is recorded in the audit log.");
  return reason;
}

const serializeReport = (r) => ({
  id: String(r._id),
  conversationId: String(r.conversation?._id ?? r.conversation),
  reason: r.reason, status: r.status,
  reporter: r.reporter?._id ? { id: String(r.reporter._id), name: r.reporter.name } : null,
  createdAt: new Date(r.createdAt).toISOString(),
});

// GET /api/admin/conversation-reports — report metadata only, never message text.
router.get("/conversation-reports", requireAdmin, asyncWrap(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = 20;
  const filter = ["open", "resolved"].includes(req.query.status) ? { status: req.query.status } : {};
  const [docs, total] = await Promise.all([
    ConversationReport.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
      .populate({ path: "reporter", select: "name" })
      .populate({ path: "conversation", select: "passenger driver ride", populate: [{ path: "passenger", select: "name" }, { path: "driver", select: "name" }, { path: "ride", select: "origin destination date" }] }),
    ConversationReport.countDocuments(filter),
  ]);
  const items = docs.map((r) => {
    const c = r.conversation;
    return {
      ...serializeReport(r),
      passenger: c?.passenger?._id ? { id: String(c.passenger._id), name: c.passenger.name } : null,
      driver: c?.driver?._id ? { id: String(c.driver._id), name: c.driver.name } : null,
      route: c?.ride?._id ? `${c.ride.origin?.name} → ${c.ride.destination?.name}` : null,
      date: c?.ride?.date ?? null,
    };
  });
  res.json({ items, page, limit, total });
}));

async function loadReport(id) {
  const report = await ConversationReport.findById(chat.toObjectId(id, "report"));
  if (!report) throw new ApiError(404, "Report not found.");
  return report;
}

// POST /api/admin/conversation-reports/:id/review { reason } — audit first, then reveal.
router.post("/conversation-reports/:id/review", requireAdmin, asyncWrap(async (req, res) => {
  const reason = reasonFrom(req.body);
  const report = await loadReport(req.params.id);
  const conv = await Conversation.findById(report.conversation);
  if (!conv) throw new ApiError(404, "Conversation not found.");
  await new AuditLog({ actor: req.user._id, action: "conversation_reviewed", target: conv._id, metadata: { reason } }).save();
  const docs = await Message.find({ conversation: conv._id }).sort({ createdAt: -1, _id: -1 }).limit(REVIEW_LIMIT);
  res.json({ report: serializeReport(report), messages: docs.reverse().map((m) => chat.serializeMessage(m)), passengerId: String(conv.passenger), driverId: String(conv.driver), truncated: docs.length === REVIEW_LIMIT });
}));

router.patch("/conversation-reports/:id/resolve", requireAdmin, asyncWrap(async (req, res) => {
  const reason = reasonFrom(req.body);
  const report = await loadReport(req.params.id);
  if (report.status !== "resolved") {
    report.status = "resolved";
    await report.save();
    await new AuditLog({ actor: req.user._id, action: "conversation_report_resolved", target: report.conversation, metadata: { reason } }).save();
  }
  res.json({ report: serializeReport(report) });
}));

module.exports = router;
