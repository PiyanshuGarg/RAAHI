const jwt = require("jsonwebtoken");
const env = require("../config/env");
const ApiError = require("./ApiError");

/** Sign a session token for a user id. Throws a clear config error without JWT_SECRET. */
function signToken(userId) {
  if (!env.jwtSecret) {
    throw new ApiError(500, "Authentication is not configured on the server (JWT_SECRET missing).");
  }
  return jwt.sign({ sub: String(userId) }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

/** Verify a token; returns the payload or null for any invalid/expired token. */
function verifyToken(token) {
  if (!token || !env.jwtSecret) return null;
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
    // Preserve existing session cookies, but never accept scoped document grants
    // as session credentials even though they share the signing root.
    if (typeof payload !== "object" || payload.purpose || payload.aud || payload.iss || payload.document) return null;
    return payload;
  } catch {
    return null; // expired or invalid — caller treats as unauthenticated
  }
}

module.exports = { signToken, verifyToken };
