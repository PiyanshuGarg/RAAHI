const ApiError = require("../utils/ApiError");
const env = require("../config/env");
const { verifyToken } = require("../utils/jwt");
const User = require("../models/User");

/**
 * Require an authenticated session. Accepts the HttpOnly session cookie
 * (preferred) or an Authorization: Bearer token (API clients).
 * Attaches the fresh MongoDB user document as req.user.
 */
async function requireAuth(req, _res, next) {
  try {
    const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const token = req.cookies?.[env.authCookieName] || bearer || null;
    const payload = verifyToken(token);
    if (!payload?.sub) throw new ApiError(401, "Please sign in to continue.");

    const user = await User.findById(payload.sub);
    if (!user) throw new ApiError(401, "This account no longer exists. Please sign in again.");

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Require a specific backend role — never trust a role sent by the client. */
function requireRole(role) {
  return (req, _res, next) => {
    if (!req.user) return next(new ApiError(401, "Please sign in to continue."));
    if (req.user.role !== role) return next(new ApiError(403, "This action requires a different account role."));
    next();
  };
}

/** Authenticated + backend-verified admin role. Use on every admin endpoint. */
const requireAdmin = [requireAuth, requireRole("admin")];

module.exports = { requireAuth, requireRole, requireAdmin };
