const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");

/** Reject with 503 when MongoDB isn't connected (readyState 1). */
function requireDatabase(_req, _res, next) {
  if (mongoose.connection.readyState === 1) return next();
  console.error("Request rejected: MongoDB is not connected (readyState=%d)", mongoose.connection.readyState);
  next(new ApiError(503, "The database is unavailable right now. Please try again shortly."));
}

module.exports = requireDatabase;
