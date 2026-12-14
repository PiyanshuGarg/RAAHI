const express = require("express");
const rateLimit = require("express-rate-limit");
const { randomBytes, createHash } = require("node:crypto");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const User = require("../models/User");
const { signToken } = require("../utils/jwt");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Consistent response envelope: { success, message, user? }. */
const ok = (res, status, message, extra = {}) => res.status(status).json({ success: true, message, ...extra });

/** Public-safe user shape — the model's toJSON transform already drops the password hash. */
const publicUser = (user) => user.toJSON();

function setSessionCookie(res, user) {
  const token = signToken(user._id);
  res.cookie(env.authCookieName, token, {
    httpOnly: true,
    sameSite: env.cookieSecure ? "none" : "lax",
    secure: env.cookieSecure,
    maxAge: 7 * 24 * 60 * 60 * 1000, // matches default JWT expiry
    path: "/",
  });
  return token;
}

// --- Rate limiting: slows credential stuffing without locking out real users ---
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many attempts. Please wait a few minutes and try again." },
});
const resetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many reset requests. Please try again later." },
});

// --- Validation helpers (backend is the authority; the frontend also validates) ---
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function validateRegistration(body) {
  const errors = {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";

  if (name.length < 2 || name.length > 120) errors.name = "Enter your full name (2–120 characters).";
  if (!EMAIL_RE.test(email) || email.length > 254) errors.email = "Enter a valid email address.";
  if (password.length < 8 || password.length > 128) errors.password = "Password must be 8–128 characters.";
  else if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    errors.password = "Password needs uppercase, lowercase and a number.";
  }
  if (phone && !/^\+?[\d ()-]{7,32}$/.test(phone)) errors.phone = "Enter a valid phone number.";
  return { errors, values: { name, email, password, phone: phone || undefined } };
}

// POST /api/auth/register — public signup. Role is ALWAYS passenger here;
// driver privileges come from a separate verified flow, never from the request body.
router.post("/register", authLimiter, asyncWrap(async (req, res) => {
  const { errors, values } = validateRegistration(req.body || {});
  if (Object.keys(errors).length) {
    throw Object.assign(new ApiError(400, "Please fix the highlighted fields."), { errors });
  }

  const exists = await User.findOne({ email: values.email });
  if (exists) throw new ApiError(409, "An account with this email already exists. Try signing in instead.");

  const user = new User({
    name: values.name,
    email: values.email,
    password: values.password, // hashed by the model setter — plaintext never persisted
    phone: values.phone,
    role: "passenger",
  });
  await user.save();

  setSessionCookie(res, user);
  ok(res, 201, "Welcome to RAAHI — your account is ready.", { user: publicUser(user) });
}));

// POST /api/auth/login — one generic error for unknown email AND wrong
// password so the endpoint cannot be used to enumerate accounts.
router.post("/login", authLimiter, asyncWrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    throw new ApiError(400, "Enter your email and password.");
  }
  const user = await User.findForLogin(email);
  if (!user || !user.verifyPassword(password)) {
    throw new ApiError(401, "Invalid email or password.");
  }
  setSessionCookie(res, user);
  ok(res, 200, "Signed in.", { user: publicUser(user) });
}));

// POST /api/auth/admin/login — separate admin sign-in. Same generic error for
// unknown email, wrong password AND non-admin accounts (no role enumeration).
router.post("/admin/login", authLimiter, asyncWrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    throw new ApiError(400, "Enter your email and password.");
  }
  const user = await User.findForLogin(email);
  if (!user || !user.verifyPassword(password) || user.role !== "admin") {
    throw new ApiError(401, "Invalid admin credentials.");
  }
  await require("../services/verification").audit(user._id, "admin_login", user._id);
  setSessionCookie(res, user);
  ok(res, 200, "Signed in to RAAHI Admin.", { user: publicUser(user) });
}));

// GET /api/auth/me — current session (used to restore login after refresh).
router.get("/me", requireAuth, asyncWrap(async (req, res) => {
  ok(res, 200, "Session active.", { user: publicUser(req.user) });
}));

// POST /api/auth/logout — clears the session cookie.
router.post("/logout", (_req, res) => {
  res.clearCookie(env.authCookieName, { httpOnly: true, sameSite: env.cookieSecure ? "none" : "lax", secure: env.cookieSecure, path: "/" });
  ok(res, 200, "Signed out.");
});

// GET /api/auth/providers — tells the frontend which optional sign-in methods
// are actually configured, so it never fakes an unavailable flow.
router.get("/providers", (_req, res) => {
  ok(res, 200, "Provider availability.", {
    providers: {
      email: true,
      google: env.googleConfigured,
      phone: env.smsConfigured,
      passwordResetEmail: env.smtpConfigured,
    },
  });
});

// POST /api/auth/forgot-password — issues a single-use, expiring reset token.
// The response never reveals whether the email exists (no account enumeration).
router.post("/forgot-password", resetLimiter, asyncWrap(async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email)) throw new ApiError(400, "Enter a valid email address.");

  if (!env.smtpConfigured) {
    // Honest failure — no email provider is configured, so nothing was sent.
    throw new ApiError(503, "Password reset email is not configured on this server yet. Please contact support to reset your password.");
  }

  const user = await User.findOne({ email }).select("+passwordReset");
  if (user) {
    const token = randomBytes(32).toString("hex");
    user.passwordReset = {
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + env.resetTokenTtlMin * 60 * 1000),
    };
    await user.save();
    await sendResetEmail(user.email, token); // token only ever travels by email
  }
  ok(res, 200, "If an account exists for that email, a reset link is on its way.");
}));

// POST /api/auth/reset-password — consumes the token exactly once.
router.post("/reset-password", resetLimiter, asyncWrap(async (req, res) => {
  const { token, password } = req.body || {};
  if (typeof token !== "string" || !token) throw new ApiError(400, "This reset link is invalid or has already been used.");
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new ApiError(400, "Password must be 8–128 characters.");
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const user = await User.findOne({ "passwordReset.tokenHash": tokenHash }).select("+passwordReset");
  if (!user || !user.passwordReset || user.passwordReset.expiresAt.getTime() < Date.now()) {
    throw new ApiError(400, "This reset link is invalid or has expired. Request a new one.");
  }

  user.password = password; // re-hashed by the model setter
  user.passwordReset = undefined; // single-use: invalidate immediately
  await user.save();

  setSessionCookie(res, user); // sign the user in with their new password
  ok(res, 200, "Your password has been updated.", { user: publicUser(user) });
}));

// POST /api/auth/google — verifies a Google ID token server-side.
router.post("/google", authLimiter, asyncWrap(async (req, res) => {
  if (!env.googleConfigured) {
    throw new ApiError(503, "Google sign-in is not configured on this server yet.");
  }
  const idToken = typeof req.body?.idToken === "string" ? req.body.idToken : "";
  if (!idToken) throw new ApiError(400, "Missing Google identity token.");

  const verified = await verifyGoogleIdToken(idToken);
  const email = verified.email.toLowerCase();

  let user = await User.findOne({ email });
  if (!user) {
    user = new User({
      name: verified.name || email.split("@")[0],
      email,
      // Random unusable password — the account is Google-only until a password is set.
      password: randomBytes(24).toString("hex") + "Aa1",
      role: "passenger",
      avatar: verified.picture,
      verified: { email: true, phone: false, id: false },
    });
    await user.save();
  }
  setSessionCookie(res, user);
  ok(res, 200, "Signed in with Google.", { user: publicUser(user) });
}));

/** Validate a Google ID token: issuer, audience and verified email. */
async function verifyGoogleIdToken(idToken) {
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  if (!res.ok) throw new ApiError(401, "Google sign-in failed. Please try again.");
  const claims = await res.json();
  const validIssuer = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!validIssuer || claims.aud !== env.googleClientId) {
    throw new ApiError(401, "Google sign-in failed. Please try again.");
  }
  if (claims.email_verified !== "true" || !claims.email) {
    throw new ApiError(401, "Your Google account email is not verified.");
  }
  return claims;
}

/** Send the reset email via SMTP. Loaded lazily so nodemailer stays optional. */
async function sendResetEmail(email, token) {
  const nodemailer = require("nodemailer");
  const transport = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: { user: env.smtp.user, pass: env.smtp.pass },
  });
  const base = env.clientOrigins[0] || "http://localhost:8080";
  const link = `${base}/reset-password?token=${token}`;
  await transport.sendMail({
    from: env.smtp.from,
    to: email,
    subject: "Reset your RAAHI password",
    text: `Reset your RAAHI password within ${env.resetTokenTtlMin} minutes: ${link}\n\nIf you didn't request this, ignore this email.`,
  });
}

module.exports = router;
