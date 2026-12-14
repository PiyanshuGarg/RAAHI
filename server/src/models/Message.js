const mongoose = require("mongoose");
const { documentWritesOnly } = require("./fields");

const MAX_MESSAGE_LENGTH = 2000;
const { ObjectId } = mongoose.Schema.Types;

// Text-only messages. The sender is always the authenticated user.
const messageSchema = new mongoose.Schema({
  conversation: { type: ObjectId, ref: "Conversation", required: true },
  sender: { type: ObjectId, ref: "User", required: true },
  text: { type: String, required: true, trim: true, minlength: 1, maxlength: MAX_MESSAGE_LENGTH },
  // Optional client-generated ID so retried sends never store a duplicate.
  clientId: { type: String, trim: true, maxlength: 64, match: /^[A-Za-z0-9_-]+$/ },
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw", autoIndex: false });

messageSchema.index({ conversation: 1, createdAt: -1, _id: -1 });
messageSchema.index({ conversation: 1, sender: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: "string" } } });
documentWritesOnly(messageSchema);

module.exports = mongoose.models.Message || mongoose.model("Message", messageSchema);
module.exports.MAX_MESSAGE_LENGTH = MAX_MESSAGE_LENGTH;
