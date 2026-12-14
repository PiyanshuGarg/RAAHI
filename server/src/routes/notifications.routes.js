const express = require("express");
const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Notification = require("../models/Notification");
const { requireAuth } = require("../middleware/auth");
const { serializeNotification } = require("../services/notifications");

const router = express.Router();
const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const unread = (userId) => Notification.countDocuments({ recipient: userId, isRead: false });

router.use(requireAuth);

// GET /api/notifications?page=&limit= — newest first, own notifications only.
router.get("/", asyncWrap(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const filter = { recipient: req.user._id };
  const [docs, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Notification.countDocuments(filter),
    unread(req.user._id),
  ]);
  res.json({ notifications: docs.map(serializeNotification), unreadCount, page, limit, total, hasMore: page * limit < total });
}));

router.get("/unread-count", asyncWrap(async (req, res) => {
  res.json({ unreadCount: await unread(req.user._id) });
}));

// Read flags are updated with recipient-scoped native updates (the model
// blocks query writes); the filter guarantees users only touch their own rows.
router.patch("/read-all", asyncWrap(async (req, res) => {
  const result = await Notification.collection.updateMany(
    { recipient: req.user._id, isRead: false },
    { $set: { isRead: true, updatedAt: new Date() } },
  );
  res.json({ updated: result.modifiedCount, unreadCount: 0 });
}));

router.patch("/:id/read", asyncWrap(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id) || !/^[a-f0-9]{24}$/i.test(id)) throw new ApiError(400, "Invalid notification ID.");
  const _id = new mongoose.Types.ObjectId(id);
  const result = await Notification.collection.updateOne(
    { _id, recipient: req.user._id },
    { $set: { isRead: true, updatedAt: new Date() } },
  );
  if (result.matchedCount !== 1) throw new ApiError(404, "Notification not found.");
  const doc = await Notification.findById(_id);
  res.json({ notification: serializeNotification(doc), unreadCount: await unread(req.user._id) });
}));

module.exports = router;
