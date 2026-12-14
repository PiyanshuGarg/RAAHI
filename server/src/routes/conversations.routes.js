const express = require("express");
const rateLimit = require("express-rate-limit");
const ApiError = require("../utils/ApiError");
const ConversationReport = require("../models/ConversationReport");
const { requireAuth } = require("../middleware/auth");
const chat = require("../services/chat");
const realtime = require("../services/realtime");

const router = express.Router();
const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(requireAuth);

const sendLimiter = rateLimit({
  windowMs: 60_000, limit: 40, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  handler: (_req, _res, next) => next(new ApiError(429, "You're sending messages too fast. Slow down a little.")),
});

// GET /api/conversations — the caller's own conversations, newest activity first.
router.get("/", asyncWrap(async (req, res) => {
  const conversations = await chat.listForUser(req.user._id);
  res.json({ conversations, unreadCount: conversations.reduce((s, c) => s + c.unreadCount, 0) });
}));

router.get("/unread-count", asyncWrap(async (req, res) => {
  res.json({ unreadCount: await chat.totalUnread(req.user._id) });
}));

// POST /api/conversations { bookingId } — open the booking's conversation.
router.post("/", asyncWrap(async (req, res) => {
  const conv = await chat.openForBooking(req.body?.bookingId, req.user);
  res.json({ conversation: await chat.serializeConversation(conv, req.user._id) });
}));

router.get("/:id", asyncWrap(async (req, res) => {
  const conv = await chat.loadForUser(req.params.id, req.user._id);
  res.json({ conversation: await chat.serializeConversation(conv, req.user._id) });
}));

// GET /api/conversations/:id/messages?before=<messageId>&limit=<=50
router.get("/:id/messages", asyncWrap(async (req, res) => {
  const { conversation, messages, hasMore, nextBefore } = await chat.listMessages(req.params.id, req.user._id, { before: req.query.before, limit: req.query.limit });
  res.json({ conversation: await chat.serializeConversation(conversation, req.user._id), messages, hasMore, nextBefore });
}));

router.post("/:id/messages", sendLimiter, asyncWrap(async (req, res) => {
  const { conv, message, created } = await chat.sendMessage(req.params.id, req.user, req.body?.text, req.body?.clientId);
  if (created) realtime.broadcastMessage(conv, message);
  res.status(created ? 201 : 200).json({ message: chat.serializeMessage(message, req.user._id) });
}));

router.patch("/:id/read", asyncWrap(async (req, res) => {
  const { conv, readAt } = await chat.markRead(req.params.id, req.user._id);
  realtime.broadcastRead(conv, req.user._id, readAt);
  res.json({ readAt: new Date(readAt).toISOString(), unreadCount: 0 });
}));

// POST /api/conversations/:id/report { reason } — one report per participant.
router.post("/:id/report", asyncWrap(async (req, res) => {
  const conv = await chat.loadForUser(req.params.id, req.user._id);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (reason.length < 10 || reason.length > 300) throw new ApiError(400, "Please describe the problem in 10–300 characters.");
  const existing = await ConversationReport.findOne({ conversation: conv._id, reporter: req.user._id });
  if (existing) return res.json({ reported: true, alreadyReported: true });
  try {
    await new ConversationReport({ conversation: conv._id, reporter: req.user._id, reason }).save();
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
  res.status(201).json({ reported: true });
}));

module.exports = router;
