const mongoose = require("mongoose");
const { text, documentWritesOnly } = require("./fields");

// A participant's report is the only thing that makes a conversation visible
// to admins, and even then only through an audit-logged review.
const schema = new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true },
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  reason: text(300, true),
  status: { type: String, enum: ["open", "resolved"], default: "open", required: true },
}, { timestamps: true, strict: "throw", autoIndex: false });
schema.index({ conversation: 1, reporter: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });
documentWritesOnly(schema);

module.exports = mongoose.models.ConversationReport || mongoose.model("ConversationReport", schema);
