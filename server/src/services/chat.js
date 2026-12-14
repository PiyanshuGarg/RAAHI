const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Booking = require("../models/Booking");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const { MAX_MESSAGE_LENGTH } = Message;

const PAGE_DEFAULT = 30;
const PAGE_MAX = 50;
const PARTY_FIELDS = "name avatar";

function toObjectId(value, label = "conversation") {
  if (typeof value !== "string" || !/^[a-f0-9]{24}$/i.test(value) || !mongoose.isValidObjectId(value)) {
    throw new ApiError(400, `Invalid ${label} ID.`);
  }
  return new mongoose.Types.ObjectId(value);
}

const same = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
const roleIn = (conv, userId) => (same(conv.passenger, userId) ? "passenger" : same(conv.driver, userId) ? "driver" : null);

/** New messages only on a confirmed booking of a ride that is still on. */
function canSendOn(booking, ride) {
  return booking?.status === "confirmed" && ride?.status !== "cancelled";
}

/** Strip control characters (keep newlines/tabs), trim, enforce length. */
function cleanText(raw) {
  if (typeof raw !== "string") throw new ApiError(400, "Message text is required.");
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\r\n?/g, "\n").trim();
  if (!text) throw new ApiError(400, "Message text is required.");
  if (text.length > MAX_MESSAGE_LENGTH) throw new ApiError(400, `Messages can be at most ${MAX_MESSAGE_LENGTH} characters.`);
  return text;
}

function cleanClientId(raw) {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(raw)) throw new ApiError(400, "Invalid client message ID.");
  return raw;
}

const populateConv = (q) => q
  .populate({ path: "ride", select: "origin destination date departure status" })
  .populate({ path: "booking", select: "status reference seats" })
  .populate({ path: "passenger", select: PARTY_FIELDS })
  .populate({ path: "driver", select: PARTY_FIELDS });

/**
 * Load a conversation the user participates in. Non-participants get 404 so
 * the existence of other people's conversations is never revealed.
 */
async function loadForUser(conversationId, userId) {
  const _id = toObjectId(conversationId);
  const conv = await populateConv(Conversation.findOne({ _id, $or: [{ passenger: userId }, { driver: userId }] }));
  if (!conv) throw new ApiError(404, "Conversation not found.");
  return conv;
}

const party = (u) => (u && u._id ? { id: String(u._id), name: u.name, avatar: u.avatar || "" } : null);

async function unreadFor(conv, userId) {
  const role = roleIn(conv, userId);
  const since = role === "driver" ? conv.driverLastReadAt : conv.passengerLastReadAt;
  return Message.countDocuments({ conversation: conv._id, sender: { $ne: userId }, createdAt: { $gt: since || new Date(0) } });
}

async function serializeConversation(conv, userId) {
  const role = roleIn(conv, userId);
  const ride = conv.ride && conv.ride._id ? conv.ride : null;
  const booking = conv.booking && conv.booking._id ? conv.booking : null;
  const otherReadAt = role === "driver" ? conv.passengerLastReadAt : conv.driverLastReadAt;
  return {
    id: String(conv._id),
    bookingId: String(booking ? booking._id : conv.booking),
    bookingStatus: booking?.status ?? null,
    bookingReference: booking?.reference ?? null,
    rideId: String(ride ? ride._id : conv.ride),
    ride: ride ? { origin: ride.origin?.name ?? "", destination: ride.destination?.name ?? "", date: ride.date, departure: ride.departure, status: ride.status } : null,
    myRole: role,
    passenger: party(conv.passenger),
    driver: party(conv.driver),
    lastMessage: conv.lastMessage?.at ? { text: conv.lastMessage.text, senderId: String(conv.lastMessage.sender), mine: same(conv.lastMessage.sender, userId), at: conv.lastMessage.at.toISOString() } : null,
    unreadCount: await unreadFor(conv, userId),
    otherLastReadAt: otherReadAt && otherReadAt.getTime() > 0 ? otherReadAt.toISOString() : null,
    canSend: canSendOn(booking, ride),
    updatedAt: new Date(conv.updatedAt).toISOString(),
  };
}

function serializeMessage(doc, userId) {
  return {
    id: String(doc._id),
    conversationId: String(doc.conversation),
    senderId: String(doc.sender),
    mine: userId ? same(doc.sender, userId) : undefined,
    text: doc.text,
    clientId: doc.clientId ?? null,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

/**
 * Get (or create, for confirmed bookings) the conversation for a booking.
 * Ownership comes from the stored booking; the client's booking ID is only a
 * lookup key. The unique booking index makes concurrent creation safe.
 */
async function openForBooking(bookingId, user) {
  const _id = toObjectId(bookingId, "booking");
  const booking = await Booking.findById(_id).populate({ path: "ride", select: "driver status" });
  if (!booking) throw new ApiError(404, "Booking not found.");
  const isPassenger = same(booking.passenger, user._id);
  const isDriver = same(booking.driver, user._id);
  if (!isPassenger && !isDriver) throw new ApiError(404, "Booking not found.");

  const existing = await Conversation.findOne({ booking: booking._id });
  if (existing) return loadForUser(String(existing._id), user._id);
  if (!canSendOn(booking, booking.ride)) {
    throw new ApiError(403, booking.status === "pending"
      ? "Chat opens once the driver accepts this booking."
      : "Chat isn't available for this booking.");
  }
  try {
    await new Conversation({ booking: booking._id, ride: booking.ride._id, passenger: booking.passenger, driver: booking.driver }).save();
  } catch (err) {
    if (err?.code !== 11000) throw err; // lost a creation race: use the winner
  }
  const conv = await Conversation.findOne({ booking: booking._id });
  return loadForUser(String(conv._id), user._id);
}

async function listForUser(userId, limit = 50) {
  const convs = await populateConv(Conversation.find({ $or: [{ passenger: userId }, { driver: userId }] })
    .sort({ updatedAt: -1, _id: -1 }).limit(Math.min(100, Math.max(1, limit))));
  return Promise.all(convs.map((c) => serializeConversation(c, userId)));
}

async function listMessages(conversationId, userId, { before, limit } = {}) {
  const conv = await loadForUser(conversationId, userId);
  const size = Math.min(PAGE_MAX, Math.max(1, Number.parseInt(limit, 10) || PAGE_DEFAULT));
  const filter = { conversation: conv._id };
  if (before !== undefined && before !== "") {
    const cursor = await Message.findOne({ _id: toObjectId(String(before), "message"), conversation: conv._id });
    if (!cursor) throw new ApiError(400, "Invalid pagination cursor.");
    filter.$or = [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }];
  }
  const docs = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(size + 1);
  const hasMore = docs.length > size;
  const page = docs.slice(0, size).reverse();
  return { conversation: conv, messages: page.map((m) => serializeMessage(m, userId)), hasMore, nextBefore: hasMore ? String(page[0]._id) : null };
}

/**
 * One unread "new message" notification per conversation per recipient: while
 * an earlier one is still unread, further messages don't add more.
 */
async function notifyRecipient(conv, message, sender) {
  const recipient = same(conv.passenger, sender._id) ? conv.driver._id ?? conv.driver : conv.passenger._id ?? conv.passenger;
  const bookingId = conv.booking._id ?? conv.booking;
  const pending = await Notification.findOne({ recipient, type: "message_received", relatedBooking: bookingId, isRead: false });
  if (pending) return null;
  const ride = conv.ride && conv.ride._id ? conv.ride : null;
  const route = ride ? `${ride.origin?.name} → ${ride.destination?.name}` : "your trip";
  try {
    return await new Notification({
      recipient, type: "message_received",
      title: `New message from ${String(sender.name || "your co-traveller").slice(0, 80)}`,
      message: `About ${route}: open the conversation to reply.`.slice(0, 500),
      relatedBooking: bookingId, relatedRide: ride?._id ?? conv.ride,
      dedupeKey: `message_received:${message._id}:${recipient}`,
    }).save();
  } catch (err) {
    if (err?.code === 11000) return null;
    throw err;
  }
}

/** Persist a message from the authenticated user. Sender is never client-supplied. */
async function sendMessage(conversationId, user, rawText, rawClientId) {
  const conv = await loadForUser(conversationId, user._id);
  const text = cleanText(rawText);
  const clientId = cleanClientId(rawClientId);
  if (!canSendOn(conv.booking, conv.ride)) throw new ApiError(403, "This conversation is closed. New messages can't be sent.");

  if (clientId) {
    const dup = await Message.findOne({ conversation: conv._id, sender: user._id, clientId });
    if (dup) return { conv, message: dup, created: false };
  }
  let message;
  try {
    message = await new Message({ conversation: conv._id, sender: user._id, text, ...(clientId ? { clientId } : {}) }).save();
  } catch (err) {
    if (err?.code === 11000 && clientId) {
      return { conv, message: await Message.findOne({ conversation: conv._id, sender: user._id, clientId }), created: false };
    }
    throw err;
  }
  const raw = await Conversation.findById(conv._id);
  raw.lastMessage = { text: text.slice(0, 200), sender: user._id, at: message.createdAt };
  // Sending implies the sender has seen everything up to now.
  if (roleIn(raw, user._id) === "driver") raw.driverLastReadAt = message.createdAt;
  else raw.passengerLastReadAt = message.createdAt;
  await raw.save();
  await notifyRecipient(conv, message, user);
  return { conv, message, created: true };
}

async function markRead(conversationId, userId) {
  const conv = await loadForUser(conversationId, userId);
  const raw = await Conversation.findById(conv._id);
  const latest = await Message.findOne({ conversation: conv._id }).sort({ createdAt: -1, _id: -1 });
  const readAt = latest ? latest.createdAt : new Date();
  const key = roleIn(raw, userId) === "driver" ? "driverLastReadAt" : "passengerLastReadAt";
  if (!raw[key] || raw[key] < readAt) { raw[key] = readAt; await raw.save(); }
  // Recipient-scoped native update, same convention as the notifications API.
  await Notification.collection.updateMany(
    { recipient: userId, type: "message_received", relatedBooking: raw.booking, isRead: false },
    { $set: { isRead: true, updatedAt: new Date() } },
  );
  return { conv, readAt: raw[key] };
}

async function totalUnread(userId) {
  const convs = await Conversation.find({ $or: [{ passenger: userId }, { driver: userId }] }).select("passenger driver passengerLastReadAt driverLastReadAt").limit(200);
  const counts = await Promise.all(convs.map((c) => unreadFor(c, userId)));
  return counts.reduce((s, n) => s + n, 0);
}

const participantIds = (conv) => [String(conv.passenger._id ?? conv.passenger), String(conv.driver._id ?? conv.driver)];

module.exports = {
  toObjectId, loadForUser, openForBooking, listForUser, listMessages, sendMessage, markRead, totalUnread,
  serializeConversation, serializeMessage, participantIds, roleIn, canSendOn, cleanText, PAGE_MAX,
};
