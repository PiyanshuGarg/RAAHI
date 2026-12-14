/**
 * Shared, idempotent admin-account bootstrap. Backend-only — never imported by
 * HTTP routes. Credentials come from the caller (env vars), never hardcoded.
 */
const User = require("../models/User");
const { audit, transaction } = require("./verification");

function validate({ email, password, name }) {
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error("A valid admin email is required.");
  if (typeof password !== "string" || password.length < 12 || password.length > 128
    || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    throw new Error("Admin password must be 12–128 characters with uppercase, lowercase and a number.");
  }
  if (typeof name !== "string" || name.trim().length < 2) throw new Error("Admin name must be at least 2 characters.");
}

/**
 * Returns { status: "created" | "exists" }. Refuses to silently convert an
 * existing non-admin account unless promoteExisting is true.
 */
async function ensureAdmin({ email, password, name, promoteExisting = false }) {
  validate({ email, password, name });
  const normalized = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalized });
  if (existing) {
    if (existing.role === "admin") return { status: "exists", id: String(existing._id) };
    if (!promoteExisting) {
      throw new Error(`An account with this email already exists as "${existing.role}". Set ADMIN_PROMOTE_EXISTING=true to promote it deliberately.`);
    }
    existing.role = "admin";
    await transaction(async session => {
      await existing.save({ session });
      await audit(existing._id, "admin_promoted", existing._id, {}, session);
    });
    return { status: "promoted", id: String(existing._id) };
  }
  const user = new User({ email: normalized, password, name: name.trim(), role: "admin", verified: { email: true, phone: false, id: false } });
  await transaction(async session => {
    await user.save({ session });
    await audit(user._id, "admin_created", user._id, {}, session);
  });
  return { status: "created", id: String(user._id) };
}

module.exports = { ensureAdmin, validateAdminInput: validate };
