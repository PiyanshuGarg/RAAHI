const env = require("../config/env");

/** Centralized error handler — must be registered last. */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  const statusCode =
    err.statusCode || (err.name === "ValidationError" ? 400 : 500);
  const message =
    statusCode < 500 ? err.message : "Something went wrong on the server.";

  if (statusCode >= 500) console.error(err);

  res.status(statusCode).json({
    success: false,
    message,
    ...(env.nodeEnv === "development" && statusCode >= 500
      ? { stack: err.stack }
      : {}),
  });
}

module.exports = errorHandler;
