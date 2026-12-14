const mongoose = require("mongoose");
const { text, documentWritesOnly } = require("./fields");

// One report per (review, reporter); reports never change the review itself.
const reportSchema = new mongoose.Schema({
  rating: { type: mongoose.Schema.Types.ObjectId, ref: "Rating", required: true },
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  reason: text(300, true),
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw", autoIndex: false });
reportSchema.index({ rating: 1, reporter: 1 }, { unique: true });
documentWritesOnly(reportSchema);

module.exports = mongoose.models.RatingReport || mongoose.model("RatingReport", reportSchema);
