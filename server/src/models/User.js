const mongoose = require("mongoose");
const { randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");
const { text, count, vehicleSchema, schemaOptions, documentWritesOnly } = require("./fields");

// Hash at assignment so even an unsaved document never holds plaintext.
// Hydration does not invoke setters, so loaded hashes are not rehashed.
function hashPassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) return undefined;
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(value, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$16384$8$1$${salt}$${hash}`;
}
function redactPassword(_document, result) { delete result.password; return result; }
const userSchema = new mongoose.Schema({
  name: text(120, true),
  email: { ...text(254, true), lowercase: true, validate: { validator: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), message: "A valid email is required" } },
  password: { type: String, required: [true, "Password must contain 8–128 characters"], select: false, set: hashPassword, validate: { validator: (value) => /^scrypt\$16384\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(value), message: "Password must be securely hashed" } },
  phone: { ...text(32), validate: { validator: (value) => !value || /^\+?[\d ()-]{7,32}$/.test(value), message: "Invalid phone number" } },
  avatar: text(2048), role: { type: String, enum: ["passenger", "driver", "admin"], required: true, default: "passenger" },
  bio: text(1000),
  verified: { type: new mongoose.Schema({ email: { type: Boolean, default: false }, phone: { type: Boolean, default: false }, id: { type: Boolean, default: false } }, schemaOptions), default: () => ({}) },
  rating: { type: Number, min: 0, max: 5, default: 0 },
  // Count of visible reviews; maintained with `rating` by services/ratings.js inside review transactions.
  ratingCount: { ...count(0, Number.MAX_SAFE_INTEGER, false), default: 0 },
  tripsCompleted: { ...count(0, Number.MAX_SAFE_INTEGER), default: 0 },
  vehicle: { type: vehicleSchema, default: undefined },
  // Single-use password reset state (Phase 3). Holds only a SHA-256 hash of
  // the emailed token — never the token itself. Cleared after use/expiry.
  passwordReset: {
    type: new mongoose.Schema({ tokenHash: text(128, true), expiresAt: { type: Date, required: true } }, schemaOptions),
    select: false,
    default: undefined,
  },
}, { timestamps: true, strict: "throw", autoIndex: false, toJSON: { transform: redactPassword }, toObject: { transform: redactPassword } });
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1 });

/** Verify a plaintext candidate against the stored scrypt hash (constant-time). */
userSchema.methods.verifyPassword = function verifyPassword(candidate) {
  if (typeof candidate !== "string" || typeof this.password !== "string") return false;
  const parts = this.password.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, salt, stored] = parts;
  const derived = scryptSync(candidate, salt, 64, { N: Number(n), r: Number(r), p: Number(p) });
  const expected = Buffer.from(stored, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
};

/** Fetch a user by email including the (normally excluded) password hash. */
userSchema.statics.findForLogin = function findForLogin(email) {
  return this.findOne({ email: String(email || "").trim().toLowerCase() }).select("+password");
};

documentWritesOnly(userSchema);
module.exports = mongoose.models.User || mongoose.model("User", userSchema);