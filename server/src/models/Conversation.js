const mongoose = require("mongoose");
const { text, documentWritesOnly } = require("./fields");

const { ObjectId } = mongoose.Schema.Types;

// Exactly one conversation per booking (unique index). Participants are copied
// from the booking on the server and are never accepted from a client.
const conversationSchema = new mongoose.Schema({
  booking: { type: ObjectId, ref: "Booking", required: true },
  ride: { type: ObjectId, ref: "Ride", required: true },
  passenger: { type: ObjectId, ref: "User", required: true },
  driver: { type: ObjectId, ref: "User", required: true },
  lastMessage: {
    type: new mongoose.Schema({
      text: text(200, true),
      sender: { type: ObjectId, ref: "User", required: true },
      at: { type: Date, required: true },
    }, { _id: false, strict: "throw" }),
    default: undefined,
  },
  passengerLastReadAt: { type: Date, default: () => new Date(0) },
  driverLastReadAt: { type: Date, default: () => new Date(0) },
}, { timestamps: true, strict: "throw", autoIndex: false });

conversationSchema.index({ booking: 1 }, { unique: true });
conversationSchema.index({ passenger: 1, updatedAt: -1 });
conversationSchema.index({ driver: 1, updatedAt: -1 });
documentWritesOnly(conversationSchema);

module.exports = mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);
