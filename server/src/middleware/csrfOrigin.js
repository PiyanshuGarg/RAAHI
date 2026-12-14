const ApiError = require("../utils/ApiError");
const env = require("../config/env");

/**
 * CSRF protection for cookie-authenticated, state-changing requests.
 * Browsers always send an Origin header on cross-site POSTs; requiring it to
 * match an allowed frontend origin blocks classic CSRF for our JSON API.
 * Requests authenticated only via Authorization: Bearer (no cookie) are not
 * CSRF-able and skip the check.
 */
function csrfOriginCheck(req, _res, next) {
  const safe = ["GET", "HEAD", "OPTIONS"];
  if (safe.includes(req.method)) return next();
  const hasCookie = Boolean(req.cookies?.[env.authCookieName]);
  if (!hasCookie) return next(); // bearer-only clients are not ambient-auth
  const origin = req.headers.origin;
  if (!origin || !env.clientOrigins.includes(origin)) {
    return next(new ApiError(403, "Request origin is not allowed."));
  }
  next();
}

module.exports = csrfOriginCheck;
